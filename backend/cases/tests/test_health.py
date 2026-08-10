from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from cases.models import Tenant


class HealthEndpointTests(TestCase):
    def test_health_reports_django_and_chinese_default(self):
        response = self.client.get(reverse("health"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["backend"], "django")
        self.assertEqual(response.json()["language"], "zh-hans")


class TenantAndStaffDefaultsTests(TestCase):
    def test_new_tenant_and_staff_default_to_chinese(self):
        tenant = Tenant.objects.create(name="测试公司", slug="test-company")
        staff = get_user_model().objects.create_user(
            username="consultant@example.com",
            email="consultant@example.com",
            password="Temporary-Password-123!",
            tenant=tenant,
        )

        self.assertEqual(tenant.default_language, "zh-hans")
        self.assertEqual(staff.preferred_language, "zh-hans")
        self.assertEqual(staff.role, "consultant")
        self.assertTrue(staff.must_change_password)
