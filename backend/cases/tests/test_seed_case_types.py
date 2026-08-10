import json
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from cases.models import (
    CaseType,
    DecisionQuestion,
    DecisionRuleSet,
    DocumentTemplate,
    InformationField,
    Tenant,
)
from cases.services.decision_rules import validate_rule_set


class SeedCaseTypesTests(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name="测试公司", slug="test-company")

    def test_command_is_idempotent_and_keeps_references_inside_tenant(self):
        call_command("seed_case_types", tenant=self.tenant.slug, verbosity=0)
        first_counts = self.catalog_counts()

        call_command("seed_case_types", tenant=self.tenant.slug, verbosity=0)

        self.assertEqual(self.catalog_counts(), first_counts)
        self.assertEqual(CaseType.objects.filter(tenant=self.tenant).count(), 3)
        self.assertEqual(
            DecisionRuleSet.objects.filter(tenant=self.tenant, is_published=True).count(),
            3,
        )
        for case_type in CaseType.objects.filter(tenant=self.tenant):
            self.assertIsNotNone(case_type.current_rule_set)
            self.assertTrue(case_type.sections.exists())
            self.assertEqual(validate_rule_set(case_type.current_rule_set), [])

    def catalog_counts(self):
        return {
            "case_types": CaseType.objects.filter(tenant=self.tenant).count(),
            "rule_sets": DecisionRuleSet.objects.filter(tenant=self.tenant).count(),
            "questions": DecisionQuestion.objects.filter(rule_set__tenant=self.tenant).count(),
            "documents": DocumentTemplate.objects.filter(tenant=self.tenant).count(),
            "fields": InformationField.objects.filter(section__tenant=self.tenant).count(),
        }

    def test_command_does_not_overwrite_a_published_version(self):
        call_command("seed_case_types", tenant=self.tenant.slug, verbosity=0)
        source = Path(__file__).resolve().parents[3] / "seed" / "initial-workspace.json"
        changed = json.loads(source.read_text(encoding="utf-8"))
        changed["decisionQuestions"][0]["title_zh"] = "不允许覆盖的标题"

        with TemporaryDirectory() as directory:
            changed_path = Path(directory) / "changed-catalog.json"
            changed_path.write_text(json.dumps(changed), encoding="utf-8")
            with self.assertRaises(CommandError):
                call_command(
                    "seed_case_types",
                    tenant=self.tenant.slug,
                    file=changed_path,
                    verbosity=0,
                )
