import uuid

from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Tenant(TimestampedModel):
    class StorageProvider(models.TextChoices):
        LOCAL = "local", "本地存储"
        GOOGLE_DRIVE = "google_drive", "Google Drive"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=180)
    slug = models.SlugField(max_length=80, unique=True)
    default_language = models.CharField(max_length=12, default="zh-hans")
    storage_provider = models.CharField(
        max_length=32,
        choices=StorageProvider.choices,
        default=StorageProvider.LOCAL,
    )
    google_drive_folder_id = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "公司"
        verbose_name_plural = "公司"

    def __str__(self):
        return self.name


class StaffUser(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "admin", "管理员"
        MANAGER = "manager", "经理"
        CONSULTANT = "consultant", "顾问"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.PROTECT,
        related_name="staff_users",
        null=True,
        blank=True,
    )
    role = models.CharField(max_length=24, choices=Role.choices, default=Role.CONSULTANT)
    preferred_language = models.CharField(max_length=12, default="zh-hans")
    must_change_password = models.BooleanField(default=True)

    class Meta:
        verbose_name = "员工账户"
        verbose_name_plural = "员工账户"


class Client(TimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="clients")
    customer_code = models.CharField(max_length=40)
    display_name = models.CharField(max_length=180)
    legal_name = models.CharField(max_length=180, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=40, blank=True)
    preferred_language = models.CharField(max_length=12, default="zh-hans")

    class Meta:
        verbose_name = "客户"
        verbose_name_plural = "客户"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "customer_code"],
                name="unique_customer_code_per_tenant",
            )
        ]

    def __str__(self):
        return f"{self.customer_code} · {self.display_name}"


class OrderedConfigModel(TimestampedModel):
    sort_order = models.PositiveIntegerField(default=0)
    is_enabled = models.BooleanField(default=True)

    class Meta:
        abstract = True
        ordering = ["sort_order", "created_at"]


class InformationCategory(OrderedConfigModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="information_categories")
    code = models.SlugField(max_length=80)
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "信息分类"
        verbose_name_plural = "信息分类"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_information_category_per_tenant",
            )
        ]

    def __str__(self):
        return self.title


class InformationSection(OrderedConfigModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="information_sections")
    category = models.ForeignKey(
        InformationCategory,
        on_delete=models.PROTECT,
        related_name="sections",
    )
    code = models.SlugField(max_length=100)
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    is_repeatable = models.BooleanField(default=False)

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "信息 Section"
        verbose_name_plural = "信息 Sections"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_information_section_per_tenant",
            )
        ]

    def __str__(self):
        return self.title


class InformationField(OrderedConfigModel):
    class FieldType(models.TextChoices):
        TEXT = "text", "单行文字"
        TEXTAREA = "textarea", "多行文字"
        DATE = "date", "日期"
        NUMBER = "number", "数字"
        SELECT = "select", "下拉选择"
        YES_NO = "yes_no", "是/否"
        CHECKBOX = "checkbox", "复选框"
        FILE_REFERENCE = "file_reference", "文件引用"

    section = models.ForeignKey(InformationSection, on_delete=models.CASCADE, related_name="fields")
    key = models.SlugField(max_length=120)
    title = models.CharField(max_length=240)
    help_text = models.TextField(blank=True)
    field_type = models.CharField(max_length=32, choices=FieldType.choices, default=FieldType.TEXT)
    is_required = models.BooleanField(default=True)
    options = models.JSONField(default=list, blank=True)
    condition = models.JSONField(default=dict, blank=True)
    repeat_group_code = models.SlugField(max_length=100, blank=True)
    repeat_label = models.CharField(max_length=180, blank=True)
    repeat_max = models.PositiveSmallIntegerField(default=1)

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "信息问题"
        verbose_name_plural = "信息问题"
        constraints = [
            models.UniqueConstraint(
                fields=["section", "key"],
                name="unique_field_key_per_section",
            )
        ]

    def __str__(self):
        return self.title


class CaseType(OrderedConfigModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="case_types")
    code = models.SlugField(max_length=80)
    title = models.CharField(max_length=180, default="CAQ")
    description = models.TextField(blank=True)
    sections = models.ManyToManyField(InformationSection, blank=True, related_name="case_types")
    current_rule_set = models.ForeignKey(
        "DecisionRuleSet",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="current_for_case_types",
    )

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "Case 类型"
        verbose_name_plural = "Case 类型"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_case_type_per_tenant",
            )
        ]

    def __str__(self):
        return self.title


class Case(TimestampedModel):
    class Status(models.TextChoices):
        CREATED = "created", "已创建"
        WAITING_INFORMATION = "waiting_information", "等待客户填写"
        WAITING_DOCUMENTS = "waiting_documents", "等待客户材料"
        CLIENT_SUBMITTED = "client_submitted", "客户已提交"
        CONSULTANT_REVIEWING = "consultant_reviewing", "顾问审核中"
        NEED_REVISION = "need_revision", "需要修改"
        READY = "ready", "资料收集完成"
        COMPLETED = "completed", "已完成"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="cases")
    case_number = models.CharField(max_length=60)
    client = models.ForeignKey(Client, on_delete=models.PROTECT, related_name="cases")
    case_type = models.ForeignKey(CaseType, on_delete=models.PROTECT, related_name="cases")
    assigned_consultant = models.ForeignKey(
        StaffUser,
        on_delete=models.PROTECT,
        related_name="assigned_cases",
    )
    status = models.CharField(max_length=40, choices=Status.choices, default=Status.CREATED)
    portal_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    due_date = models.DateField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    decision_rule_set = models.ForeignKey(
        "DecisionRuleSet",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cases",
    )
    intake_answers = models.JSONField(default=dict, blank=True)
    decision_rule_snapshot = models.JSONField(default=dict, blank=True)
    generated_document_codes = models.JSONField(default=list, blank=True)
    document_codes = models.JSONField(default=list, blank=True)
    generated_information_field_keys = models.JSONField(default=list, blank=True)
    information_field_keys = models.JSONField(default=list, blank=True)

    class Meta:
        verbose_name = "Case"
        verbose_name_plural = "Cases"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "case_number"],
                name="unique_case_number_per_tenant",
            )
        ]

    def __str__(self):
        return self.case_number


class CaseInformationResponse(TimestampedModel):
    class Status(models.TextChoices):
        NOT_STARTED = "not_started", "未开始"
        IN_PROGRESS = "in_progress", "填写中"
        COMPLETED = "completed", "已完成"

    case = models.ForeignKey(Case, on_delete=models.CASCADE, related_name="information_responses")
    section = models.ForeignKey(InformationSection, on_delete=models.PROTECT)
    answers = models.JSONField(default=dict)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.NOT_STARTED)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Case 信息答案"
        verbose_name_plural = "Case 信息答案"
        constraints = [
            models.UniqueConstraint(
                fields=["case", "section"],
                name="unique_case_section_response",
            )
        ]


class DocumentCategory(OrderedConfigModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="document_categories")
    code = models.SlugField(max_length=80)
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "材料分类"
        verbose_name_plural = "材料分类"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_document_category_per_tenant",
            )
        ]

    def __str__(self):
        return self.title


class DocumentTemplate(OrderedConfigModel):
    class DefaultSource(models.TextChoices):
        CLIENT = "client", "客户提供"
        COMPANY = "company", "公司准备"

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="document_templates")
    category = models.ForeignKey(DocumentCategory, on_delete=models.PROTECT, related_name="documents")
    code = models.SlugField(max_length=100)
    title = models.CharField(max_length=220)
    description = models.TextField(blank=True)
    validity_days = models.PositiveIntegerField(null=True, blank=True)
    is_reusable = models.BooleanField(default=False)
    default_source = models.CharField(
        max_length=20,
        choices=DefaultSource.choices,
        default=DefaultSource.CLIENT,
    )

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "材料模板"
        verbose_name_plural = "材料模板"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_document_template_per_tenant",
            )
        ]

    def __str__(self):
        return self.title


class CaseDocumentRequirement(TimestampedModel):
    class Source(models.TextChoices):
        CLIENT = "client", "客户提供"
        COMPANY = "company", "公司准备"

    class Status(models.TextChoices):
        NOT_COMPLETED = "not_completed", "未完成"
        UPLOADED = "uploaded", "已上传"
        NEED_REVISION = "need_revision", "需要修改"
        APPROVED = "approved", "已通过"
        EXPIRED = "expired", "已过期"
        DISABLED = "disabled", "已停用"
        COMPANY_PREPARING = "company_preparing", "公司准备中"

    case = models.ForeignKey(Case, on_delete=models.CASCADE, related_name="document_requirements")
    template = models.ForeignKey(DocumentTemplate, on_delete=models.PROTECT)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.CLIENT)
    status = models.CharField(max_length=32, choices=Status.choices, default=Status.NOT_COMPLETED)
    is_required = models.BooleanField(default=True)
    disable_reason = models.TextField(blank=True)
    revision_note = models.TextField(blank=True)
    manager_override_reason = models.TextField(blank=True)
    due_date = models.DateField(null=True, blank=True)

    class Meta:
        verbose_name = "Case 材料要求"
        verbose_name_plural = "Case 材料要求"
        constraints = [
            models.UniqueConstraint(
                fields=["case", "template"],
                name="unique_document_requirement_per_case",
            )
        ]


def case_upload_path(instance, filename):
    return f"{instance.requirement.case.tenant_id}/{instance.requirement.case_id}/{instance.id}/{filename}"


class StoredFile(TimestampedModel):
    class ReviewStatus(models.TextChoices):
        PENDING = "pending", "待审核"
        NEED_REVISION = "need_revision", "需要修改"
        APPROVED = "approved", "已通过"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requirement = models.OneToOneField(
        CaseDocumentRequirement,
        on_delete=models.CASCADE,
        related_name="current_file",
    )
    file = models.FileField(upload_to=case_upload_path, blank=True)
    original_filename = models.CharField(max_length=255)
    normalized_filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120, blank=True)
    size_bytes = models.PositiveBigIntegerField(default=0)
    checksum_sha256 = models.CharField(max_length=64, blank=True)
    storage_provider = models.CharField(max_length=32, default=Tenant.StorageProvider.LOCAL)
    storage_path = models.CharField(max_length=600, blank=True)
    google_drive_file_id = models.CharField(max_length=255, blank=True)
    google_drive_folder_id = models.CharField(max_length=255, blank=True)
    uploaded_by_client = models.BooleanField(default=True)
    uploaded_by_staff = models.ForeignKey(
        StaffUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_case_files",
    )
    review_status = models.CharField(
        max_length=24,
        choices=ReviewStatus.choices,
        default=ReviewStatus.PENDING,
    )
    review_note = models.TextField(blank=True)
    ai_check_result = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "当前材料文件"
        verbose_name_plural = "当前材料文件"


class Guide(TimestampedModel):
    document = models.ForeignKey(DocumentTemplate, on_delete=models.CASCADE, related_name="guides")
    title = models.CharField(max_length=220)
    body = models.TextField(blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    is_enabled = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "created_at"]
        verbose_name = "材料指南"
        verbose_name_plural = "材料指南"


class GuideAsset(TimestampedModel):
    class AssetType(models.TextChoices):
        IMAGE = "image", "图片"
        PDF = "pdf", "PDF"
        VIDEO = "video", "视频"
        LINK = "link", "链接"

    guide = models.ForeignKey(Guide, on_delete=models.CASCADE, related_name="assets")
    title = models.CharField(max_length=220)
    asset_type = models.CharField(max_length=16, choices=AssetType.choices)
    file = models.FileField(upload_to="guide-assets/%Y/%m/", blank=True)
    external_url = models.URLField(max_length=1000, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "created_at"]
        verbose_name = "指南/样本附件"
        verbose_name_plural = "指南/样本附件"


class DecisionRuleSet(TimestampedModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="decision_rule_sets")
    case_type = models.ForeignKey(CaseType, on_delete=models.CASCADE, related_name="decision_rule_sets")
    name = models.CharField(max_length=180)
    version = models.PositiveIntegerField(default=1)
    base_document_codes = models.JSONField(default=list, blank=True)
    base_information_field_keys = models.JSONField(default=list, blank=True)
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Case 判断流程版本"
        verbose_name_plural = "Case 判断流程版本"
        constraints = [
            models.UniqueConstraint(
                fields=["case_type", "version"],
                name="unique_decision_rule_set_version",
            )
        ]

    def __str__(self):
        return f"{self.case_type.title} · 第 {self.version} 版"

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk, is_published=True).exists():
            raise ValidationError("已发布的判断流程版本不可修改，请创建下一版草稿。")
        return super().save(*args, **kwargs)


class DecisionQuestion(OrderedConfigModel):
    rule_set = models.ForeignKey(DecisionRuleSet, on_delete=models.CASCADE, related_name="questions")
    key = models.SlugField(max_length=120)
    title = models.CharField(max_length=300)
    help_text = models.TextField(blank=True)
    answer_type = models.CharField(max_length=32, default="yes_no")
    options = models.JSONField(default=list, blank=True)
    is_required = models.BooleanField(default=True)
    visibility_rule = models.JSONField(default=dict, blank=True)
    document_effects = models.JSONField(default=dict, blank=True)

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "Case 判断问题"
        verbose_name_plural = "Case 判断问题"
        constraints = [
            models.UniqueConstraint(
                fields=["rule_set", "key"],
                name="unique_decision_question_key",
            )
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if self.rule_set_id and DecisionRuleSet.objects.filter(pk=self.rule_set_id, is_published=True).exists():
            raise ValidationError("已发布版本中的判断问题不可修改。")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        if self.rule_set_id and DecisionRuleSet.objects.filter(pk=self.rule_set_id, is_published=True).exists():
            raise ValidationError("已发布版本中的判断问题不可删除。")
        return super().delete(*args, **kwargs)


class ReminderRule(OrderedConfigModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="reminder_rules")
    code = models.SlugField(max_length=100)
    title = models.CharField(max_length=220)
    trigger = models.CharField(max_length=80)
    offset_days = models.IntegerField(default=0)
    audience = models.CharField(max_length=20, default="consultant")
    message = models.TextField()

    class Meta(OrderedConfigModel.Meta):
        verbose_name = "提醒规则"
        verbose_name_plural = "提醒规则"
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code"],
                name="unique_reminder_rule_per_tenant",
            )
        ]


class Reminder(TimestampedModel):
    class Status(models.TextChoices):
        OPEN = "open", "待处理"
        COMPLETED = "completed", "已完成"
        DISMISSED = "dismissed", "已忽略"

    case = models.ForeignKey(Case, on_delete=models.CASCADE, related_name="reminders")
    rule = models.ForeignKey(ReminderRule, on_delete=models.SET_NULL, null=True, blank=True)
    audience = models.CharField(max_length=20)
    title = models.CharField(max_length=220)
    message = models.TextField()
    due_at = models.DateTimeField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["due_at"]
        verbose_name = "提醒"
        verbose_name_plural = "提醒"


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="audit_logs")
    actor = models.ForeignKey(
        StaffUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=80)
    entity_type = models.CharField(max_length=80)
    entity_id = models.CharField(max_length=80, blank=True)
    detail = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "审计日志"
        verbose_name_plural = "审计日志"
