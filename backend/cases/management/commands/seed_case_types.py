import json
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from cases.models import (
    CaseType,
    DecisionQuestion,
    DecisionRuleSet,
    DocumentCategory,
    DocumentTemplate,
    InformationCategory,
    InformationField,
    InformationSection,
    Tenant,
)
from cases.services.decision_rules import publish_rule_set


DOCUMENT_CATEGORY_CODES = {
    "核心材料": "core",
    "财务材料": "financial",
    "在加亲属材料": "canada-family",
    "公司准备材料": "company-prepared",
    "未成年申请人材料": "minor-applicant",
    "可选或如适用材料": "optional",
    "随行家庭成员材料": "accompanying-family",
}


class Command(BaseCommand):
    help = "为指定公司导入三种 Case Type、信息问题、材料和已发布判断规则。"

    def add_arguments(self, parser):
        parser.add_argument("--tenant", required=True, help="公司 slug")
        parser.add_argument("--file", type=Path, help="可选的目录 JSON 路径")

    @transaction.atomic
    def handle(self, *args, **options):
        tenant = self._tenant(options["tenant"])
        data = self._load_data(options.get("file"))
        sections = self._seed_information(tenant, data["sections"])
        document_codes = self._seed_documents(tenant, data["documentTemplates"])
        case_types = self._seed_case_types(tenant, data["caseTypes"], sections)
        self._seed_rules(tenant, data, case_types, document_codes)
        self.stdout.write(self.style.SUCCESS("三种 Case Type 配置已完成。"))

    def _tenant(self, slug):
        try:
            return Tenant.objects.get(slug=slug)
        except Tenant.DoesNotExist as error:
            raise CommandError(f"找不到公司：{slug}") from error

    def _load_data(self, path):
        catalog_path = path or Path(__file__).resolve().parents[4] / "seed" / "initial-workspace.json"
        if not catalog_path.exists():
            raise CommandError(f"找不到配置目录：{catalog_path}")
        return json.loads(catalog_path.read_text(encoding="utf-8"))

    def _seed_information(self, tenant, section_rows):
        sections = {}
        for row in section_rows:
            category, _ = InformationCategory.objects.update_or_create(
                tenant=tenant,
                code=row["category_code"],
                defaults={
                    "title": row["category_zh"],
                    "sort_order": row.get("category_sort_order", 0),
                    "is_enabled": True,
                },
            )
            section, _ = InformationSection.objects.update_or_create(
                tenant=tenant,
                code=row["code"],
                defaults={
                    "category": category,
                    "title": row.get("title_zh") or row.get("title_en") or row["code"],
                    "description": row.get("description_zh", ""),
                    "is_repeatable": row.get("is_repeatable", False),
                    "sort_order": row.get("sort_order", 0),
                    "is_enabled": row.get("is_active", True),
                },
            )
            sections[row["id"]] = section
            active_keys = set()
            for field_row in row.get("fields", []):
                active_keys.add(field_row["field_key"])
                InformationField.objects.update_or_create(
                    section=section,
                    key=field_row["field_key"],
                    defaults=self._field_defaults(field_row),
                )
            section.fields.exclude(key__in=active_keys).update(is_enabled=False)
        return sections

    def _field_defaults(self, row):
        condition = {}
        if row.get("condition_field"):
            condition = {"key": row["condition_field"], "value": row.get("condition_value", "")}
        return {
            "title": row.get("title_zh") or row.get("title_en") or row["field_key"],
            "help_text": row.get("help_zh", ""),
            "field_type": row.get("field_type", "text"),
            "is_required": row.get("is_required", True),
            "options": row.get("options_json", []),
            "condition": condition,
            "repeat_group_code": row.get("repeat_group", ""),
            "repeat_label": row.get("repeat_label_zh", ""),
            "repeat_max": row.get("repeat_max", 1),
            "sort_order": row.get("sort_order", 0),
            "is_enabled": row.get("is_active", True),
        }

    def _seed_documents(self, tenant, document_rows):
        document_codes = {}
        for row in document_rows:
            category_title = row["category_zh"]
            category, _ = DocumentCategory.objects.update_or_create(
                tenant=tenant,
                code=DOCUMENT_CATEGORY_CODES[category_title],
                defaults={"title": category_title, "is_enabled": True},
            )
            document, _ = DocumentTemplate.objects.update_or_create(
                tenant=tenant,
                code=row["code"],
                defaults={
                    "category": category,
                    "title": row.get("title_zh") or row.get("title_en") or row["code"],
                    "description": row.get("description_zh", ""),
                    "validity_days": row.get("validity_days"),
                    "is_reusable": row.get("is_reusable", False),
                    "default_source": self._document_source(row),
                    "sort_order": int(float(row.get("sort_order", 0)) * 10),
                    "is_enabled": row.get("is_active", True),
                },
            )
            document_codes[row["id"]] = document.code
        return document_codes

    def _document_source(self, row):
        if row.get("company_can_prepare") and not row.get("client_can_provide", True):
            return DocumentTemplate.DefaultSource.COMPANY
        return DocumentTemplate.DefaultSource.CLIENT

    def _seed_case_types(self, tenant, rows, sections):
        case_types = {}
        for row in rows:
            case_type, _ = CaseType.objects.update_or_create(
                tenant=tenant,
                code=row["code"],
                defaults={
                    "title": row.get("title_zh") or row.get("title_en") or row["code"],
                    "description": row.get("description_zh", ""),
                    "sort_order": row.get("sort_order", 0),
                    "is_enabled": row.get("is_active", True),
                },
            )
            case_type.sections.set(sections[section_id] for section_id in row.get("section_ids", []))
            case_types[row["code"]] = (case_type, row)
        return case_types

    def _seed_rules(self, tenant, data, case_types, document_codes):
        questions_by_rule = {}
        for question in data["decisionQuestions"]:
            questions_by_rule.setdefault(question["rule_set_id"], []).append(question)

        for row in data["decisionRuleSets"]:
            case_type, case_type_row = case_types[row["case_type_code"]]
            expected_questions = sorted(questions_by_rule[row["id"]], key=lambda item: item["sort_order"])
            base_documents = [document_codes[item] for item in case_type_row.get("base_document_ids", [])]
            base_information = case_type_row.get("base_information_field_keys", [])
            existing = DecisionRuleSet.objects.filter(
                tenant=tenant,
                case_type=case_type,
                version=row["version"],
            ).first()
            if existing and existing.is_published:
                if not self._published_matches(
                    existing,
                    row,
                    base_documents,
                    base_information,
                    expected_questions,
                    document_codes,
                ):
                    raise CommandError(f"{case_type.title} 第 {row['version']} 版已经发布且内容不同，请创建新版本。")
                if case_type.current_rule_set_id != existing.id:
                    case_type.current_rule_set = existing
                    case_type.save(update_fields=["current_rule_set", "updated_at"])
                continue

            rule_set = existing or DecisionRuleSet.objects.create(
                tenant=tenant,
                case_type=case_type,
                version=row["version"],
                name=row["name_zh"],
            )
            rule_set.name = row["name_zh"]
            rule_set.base_document_codes = base_documents
            rule_set.base_information_field_keys = base_information
            rule_set.save()
            active_keys = set()
            for question in expected_questions:
                active_keys.add(question["key"])
                DecisionQuestion.objects.update_or_create(
                    rule_set=rule_set,
                    key=question["key"],
                    defaults=self._question_defaults(question, document_codes),
                )
            rule_set.questions.exclude(key__in=active_keys).delete()
            try:
                publish_rule_set(rule_set, actor=None)
            except ValidationError as error:
                raise CommandError("；".join(error.messages)) from error

    def _question_defaults(self, row, document_codes):
        effects = {}
        for answer, effect in row.get("effects", {}).items():
            effects[answer] = {
                "document_codes": [document_codes[item] for item in effect.get("document_ids", [])],
                "information_field_keys": effect.get("information_field_keys", []),
                "reason": effect.get("reason", ""),
            }
        return {
            "title": row.get("title_zh") or row["key"],
            "help_text": row.get("help_zh", ""),
            "answer_type": row.get("type", "yes_no"),
            "options": row.get("options", []),
            "is_required": row.get("required", True),
            "visibility_rule": row.get("visibility_rule", {}),
            "document_effects": effects,
            "sort_order": row.get("sort_order", 0),
            "is_enabled": row.get("is_active", True),
        }

    def _published_matches(
        self,
        rule_set,
        row,
        base_documents,
        base_information,
        questions,
        document_codes,
    ):
        if rule_set.name != row["name_zh"]:
            return False
        if rule_set.base_document_codes != base_documents:
            return False
        if rule_set.base_information_field_keys != base_information:
            return False
        existing = list(rule_set.questions.order_by("sort_order", "created_at"))
        if len(existing) != len(questions):
            return False
        return all(
            self._question_payload(saved) == self._question_defaults(expected, document_codes)
            for saved, expected in zip(existing, questions, strict=True)
        )

    def _question_payload(self, question):
        return {
            "title": question.title,
            "help_text": question.help_text,
            "answer_type": question.answer_type,
            "options": question.options,
            "is_required": question.is_required,
            "visibility_rule": question.visibility_rule,
            "document_effects": question.document_effects,
            "sort_order": question.sort_order,
            "is_enabled": question.is_enabled,
        }
