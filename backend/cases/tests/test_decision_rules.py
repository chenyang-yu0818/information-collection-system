from django.core.exceptions import ValidationError
from django.test import TestCase

from cases.models import (
    AuditLog,
    Case,
    CaseType,
    Client,
    DecisionQuestion,
    DecisionRuleSet,
    DocumentCategory,
    DocumentTemplate,
    InformationCategory,
    InformationField,
    InformationSection,
    StaffUser,
    Tenant,
)
from cases.services.decision_rules import (
    create_rule_set_draft,
    evaluate_rule_set,
    publish_rule_set,
    validate_rule_set,
)


class DecisionRuleServiceTests(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name="测试公司", slug="test-company")
        self.other_tenant = Tenant.objects.create(name="另一公司", slug="other-company")
        self.actor = StaffUser.objects.create_user(
            username="admin@test.local",
            password="Temporary-Password-123!",
            tenant=self.tenant,
            role=StaffUser.Role.ADMIN,
        )
        self.case_type = CaseType.objects.create(tenant=self.tenant, code="caq", title="CAQ")
        self.document_category = DocumentCategory.objects.create(
            tenant=self.tenant, code="core", title="核心材料"
        )
        self.passport = DocumentTemplate.objects.create(
            tenant=self.tenant,
            category=self.document_category,
            code="passport",
            title="护照",
        )
        other_category = DocumentCategory.objects.create(
            tenant=self.other_tenant, code="core", title="核心材料"
        )
        DocumentTemplate.objects.create(
            tenant=self.other_tenant,
            category=other_category,
            code="other-private-document",
            title="其他公司材料",
        )
        information_category = InformationCategory.objects.create(
            tenant=self.tenant, code="personal", title="个人信息"
        )
        section = InformationSection.objects.create(
            tenant=self.tenant,
            category=information_category,
            code="personal-details",
            title="个人资料",
        )
        InformationField.objects.create(
            section=section,
            key="family_last_name",
            title="家庭成员姓氏",
        )

    def make_rule_set(self, version=1):
        return DecisionRuleSet.objects.create(
            tenant=self.tenant,
            case_type=self.case_type,
            name=f"CAQ 第 {version} 版",
            version=version,
            base_document_codes=["passport"],
            base_information_field_keys=[],
        )

    def test_duplicate_effects_are_deduplicated(self):
        rule_set = self.make_rule_set()
        DecisionQuestion.objects.create(
            rule_set=rule_set,
            key="needs_passport",
            title="是否需要护照？",
            answer_type="yes_no",
            document_effects={
                "Yes": {
                    "document_codes": ["passport", "passport"],
                    "information_field_keys": ["family_last_name", "family_last_name"],
                    "reason": "需要身份证明",
                }
            },
        )

        result = evaluate_rule_set(rule_set, {"needs_passport": "Yes"})

        self.assertEqual(result.document_codes, ["passport"])
        self.assertEqual(result.information_field_keys, ["family_last_name"])
        self.assertTrue(result.completed)

    def test_validation_rejects_missing_cycle_invalid_option_and_cross_tenant_document(self):
        rule_set = self.make_rule_set()
        first = DecisionQuestion.objects.create(
            rule_set=rule_set,
            key="first",
            title="第一个问题",
            answer_type="yes_no",
            visibility_rule={"key": "second", "value": "Maybe"},
            document_effects={"Yes": {"document_codes": ["other-private-document"]}},
        )
        DecisionQuestion.objects.create(
            rule_set=rule_set,
            key="second",
            title="第二个问题",
            answer_type="yes_no",
            visibility_rule={"key": "first", "value": "Yes"},
        )

        errors = validate_rule_set(rule_set)

        self.assertTrue(any("无效选项" in error for error in errors))
        self.assertTrue(any("循环依赖" in error for error in errors))
        self.assertTrue(any("不存在或不属于当前公司" in error for error in errors))
        first.visibility_rule = {"key": "missing", "value": "Yes"}
        first.save()
        self.assertTrue(any("不存在的问题" in error for error in validate_rule_set(rule_set)))

    def test_publish_writes_audit_and_locks_rule_set_and_questions(self):
        rule_set = self.make_rule_set()
        question = DecisionQuestion.objects.create(
            rule_set=rule_set,
            key="needs_passport",
            title="是否需要护照？",
            answer_type="yes_no",
            document_effects={"Yes": {"document_codes": ["passport"]}},
        )

        published = publish_rule_set(rule_set, self.actor)

        self.assertTrue(published.is_published)
        self.assertTrue(
            AuditLog.objects.filter(
                tenant=self.tenant,
                actor=self.actor,
                action="publish_decision_rule_set",
            ).exists()
        )
        published.name = "不允许修改"
        with self.assertRaises(ValidationError):
            published.save()
        question.title = "不允许修改问题"
        with self.assertRaises(ValidationError):
            question.save()

    def test_create_draft_clones_questions_into_next_version(self):
        rule_set = self.make_rule_set()
        DecisionQuestion.objects.create(
            rule_set=rule_set,
            key="needs_passport",
            title="是否需要护照？",
            answer_type="yes_no",
            document_effects={"Yes": {"document_codes": ["passport"]}},
        )
        publish_rule_set(rule_set, self.actor)

        draft = create_rule_set_draft(rule_set, self.actor)

        self.assertEqual(draft.version, 2)
        self.assertFalse(draft.is_published)
        self.assertEqual(draft.questions.get().key, "needs_passport")
        self.assertTrue(
            AuditLog.objects.filter(action="create_decision_rule_draft", entity_id=str(draft.id)).exists()
        )

    def test_new_publication_does_not_change_existing_case_snapshot(self):
        first = self.make_rule_set(version=1)
        DecisionQuestion.objects.create(
            rule_set=first,
            key="first_question",
            title="第一版问题",
            answer_type="yes_no",
        )
        publish_rule_set(first, self.actor)
        client = Client.objects.create(
            tenant=self.tenant,
            customer_code="C-001",
            display_name="测试客户",
        )
        case = Case.objects.create(
            tenant=self.tenant,
            case_number="CASE-001",
            client=client,
            case_type=self.case_type,
            assigned_consultant=self.actor,
            decision_rule_set=first,
            decision_rule_snapshot={"version": 1, "questions": ["first_question"]},
        )
        second = self.make_rule_set(version=2)
        DecisionQuestion.objects.create(
            rule_set=second,
            key="second_question",
            title="第二版问题",
            answer_type="yes_no",
        )

        publish_rule_set(second, self.actor)
        case.refresh_from_db()

        self.assertEqual(case.decision_rule_set_id, first.id)
        self.assertEqual(case.decision_rule_snapshot["version"], 1)
