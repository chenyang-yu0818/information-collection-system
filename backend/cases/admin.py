from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import ValidationError

from .models import (
    AuditLog,
    Case,
    CaseDocumentRequirement,
    CaseInformationResponse,
    CaseType,
    Client,
    DecisionQuestion,
    DecisionRuleSet,
    DocumentCategory,
    DocumentTemplate,
    Guide,
    GuideAsset,
    InformationCategory,
    InformationField,
    InformationSection,
    Reminder,
    ReminderRule,
    StaffUser,
    StoredFile,
    Tenant,
)
from .services.decision_rules import create_rule_set_draft, publish_rule_set


@admin.register(StaffUser)
class StaffUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("公司权限", {"fields": ("tenant", "role", "preferred_language", "must_change_password")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("公司权限", {"fields": ("tenant", "role", "preferred_language", "must_change_password")}),
    )
    list_display = ("username", "email", "tenant", "role", "is_active")
    list_filter = ("tenant", "role", "is_active")


class InformationFieldInline(admin.TabularInline):
    model = InformationField
    extra = 0
    fields = ("sort_order", "title", "field_type", "is_required", "is_enabled")
    ordering = ("sort_order",)


@admin.register(InformationSection)
class InformationSectionAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "sort_order", "is_enabled")
    list_filter = ("tenant", "category", "is_enabled")
    search_fields = ("title", "code")
    inlines = [InformationFieldInline]


class GuideAssetInline(admin.TabularInline):
    model = GuideAsset
    extra = 0


@admin.register(Guide)
class GuideAdmin(admin.ModelAdmin):
    list_display = ("title", "document", "sort_order", "is_enabled")
    list_filter = ("document__tenant", "is_enabled")
    search_fields = ("title", "document__title")
    inlines = [GuideAssetInline]


class DecisionQuestionInline(admin.TabularInline):
    model = DecisionQuestion
    extra = 0
    fields = ("sort_order", "title", "answer_type", "is_required", "is_enabled")
    ordering = ("sort_order",)

    def has_change_permission(self, request, obj=None):
        return bool(not obj or not obj.is_published) and super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return bool(not obj or not obj.is_published) and super().has_delete_permission(request, obj)


@admin.register(DecisionRuleSet)
class DecisionRuleSetAdmin(admin.ModelAdmin):
    list_display = ("name", "case_type", "version", "is_published", "published_at")
    list_filter = ("tenant", "case_type", "is_published")
    search_fields = ("name", "case_type__title", "case_type__code")
    ordering = ("case_type", "-version")
    inlines = [DecisionQuestionInline]
    actions = ("create_next_draft", "publish_selected_drafts")

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if request.user.is_superuser or not request.user.tenant_id:
            return queryset
        return queryset.filter(tenant=request.user.tenant)

    def get_readonly_fields(self, request, obj=None):
        if obj and obj.is_published:
            return tuple(field.name for field in obj._meta.fields)
        return ()

    def has_delete_permission(self, request, obj=None):
        if obj and obj.is_published:
            return False
        return super().has_delete_permission(request, obj)

    @admin.action(description="从已发布版本创建下一版草稿")
    def create_next_draft(self, request, queryset):
        created = 0
        for rule_set in queryset:
            try:
                create_rule_set_draft(rule_set, request.user)
                created += 1
            except ValidationError as error:
                self.message_user(request, "; ".join(error.messages), level=messages.ERROR)
        if created:
            self.message_user(request, f"已创建 {created} 个下一版草稿。")

    @admin.action(description="验证并发布所选草稿")
    def publish_selected_drafts(self, request, queryset):
        published = 0
        for rule_set in queryset:
            try:
                publish_rule_set(rule_set, request.user)
                published += 1
            except ValidationError as error:
                self.message_user(request, "; ".join(error.messages), level=messages.ERROR)
        if published:
            self.message_user(request, f"已发布 {published} 个判断流程版本。")


@admin.register(DecisionQuestion)
class DecisionQuestionAdmin(admin.ModelAdmin):
    list_display = ("title", "rule_set", "sort_order", "answer_type", "is_enabled")
    list_filter = ("rule_set__tenant", "rule_set__case_type", "rule_set__is_published", "is_enabled")
    search_fields = ("title", "key", "rule_set__name")
    ordering = ("rule_set", "sort_order")

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if request.user.is_superuser or not request.user.tenant_id:
            return queryset
        return queryset.filter(rule_set__tenant=request.user.tenant)

    def get_readonly_fields(self, request, obj=None):
        if obj and obj.rule_set.is_published:
            return tuple(field.name for field in obj._meta.fields)
        return ()

    def has_delete_permission(self, request, obj=None):
        if obj and obj.rule_set.is_published:
            return False
        return super().has_delete_permission(request, obj)


@admin.register(Case)
class CaseAdmin(admin.ModelAdmin):
    list_display = ("case_number", "client", "case_type", "assigned_consultant", "status", "updated_at")
    list_filter = ("tenant", "case_type", "status", "assigned_consultant")
    search_fields = ("case_number", "client__display_name", "client__customer_code")


@admin.register(DocumentTemplate)
class DocumentTemplateAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "default_source", "is_reusable", "sort_order", "is_enabled")
    list_filter = ("tenant", "category", "default_source", "is_enabled")
    search_fields = ("title", "code", "description")


admin.site.register(Tenant)
admin.site.register(Client)
admin.site.register(InformationCategory)
admin.site.register(CaseType)
admin.site.register(CaseInformationResponse)
admin.site.register(DocumentCategory)
admin.site.register(CaseDocumentRequirement)
admin.site.register(StoredFile)
admin.site.register(ReminderRule)
admin.site.register(Reminder)
admin.site.register(AuditLog)

admin.site.site_header = "信息收集与案件管理系统"
admin.site.site_title = "系统管理"
admin.site.index_title = "配置与案件管理"
