from dataclasses import dataclass

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from cases.models import AuditLog, DocumentTemplate, InformationField


@dataclass(frozen=True)
class DecisionResult:
    document_codes: list[str]
    information_field_keys: list[str]
    reasons: dict[str, list[str]]
    missing_required_keys: list[str]

    @property
    def completed(self):
        return not self.missing_required_keys


def _matches(rule, answers):
    if not rule:
        return True
    if "all" in rule:
        return all(_matches(item, answers) for item in rule["all"])
    if "any" in rule:
        return any(_matches(item, answers) for item in rule["any"])
    actual = answers.get(rule.get("key"))
    if "in" in rule:
        return actual in rule["in"]
    if "not" in rule:
        return actual != rule["not"]
    return actual == rule.get("value")


def _condition_items(rule):
    if not rule:
        return []
    if "all" in rule:
        return [item for child in rule["all"] for item in _condition_items(child)]
    if "any" in rule:
        return [item for child in rule["any"] for item in _condition_items(child)]
    return [rule]


def _option_values(question):
    if question.answer_type == "yes_no":
        return {"Yes", "No"}
    if question.answer_type == "select":
        return {
            option if isinstance(option, str) else option.get("value")
            for option in question.options
        }
    return None


def _effect_values(question):
    effects = question.document_effects
    return effects if isinstance(effects, dict) else {}


def _has_cycle(question_by_key):
    visiting = set()
    visited = set()

    def visit(key):
        if key in visiting:
            return True
        if key in visited:
            return False
        visiting.add(key)
        question = question_by_key[key]
        for condition in _condition_items(question.visibility_rule):
            dependency = condition.get("key")
            if dependency in question_by_key and visit(dependency):
                return True
        visiting.remove(key)
        visited.add(key)
        return False

    return any(visit(key) for key in question_by_key)


def _unique(values):
    return list(dict.fromkeys(value for value in values if value))


def validate_rule_set(rule_set):
    errors = []
    if rule_set.tenant_id != rule_set.case_type.tenant_id:
        errors.append("判断流程与 Case 类型不属于同一公司。")
    questions = list(rule_set.questions.order_by("sort_order", "created_at"))
    question_by_key = {}
    for question in questions:
        if question.key in question_by_key:
            errors.append(f"判断问题 key“{question.key}”重复。")
        question_by_key[question.key] = question

    document_codes = list(rule_set.base_document_codes)
    information_keys = list(rule_set.base_information_field_keys)
    for question in questions:
        for condition in _condition_items(question.visibility_rule):
            parent = question_by_key.get(condition.get("key"))
            if not parent:
                errors.append(f"问题“{question.key}”引用了不存在的问题“{condition.get('key')}”。")
                continue
            legal_values = _option_values(parent)
            configured_values = condition.get("in", [condition.get("not", condition.get("value"))])
            if legal_values is not None and any(value not in legal_values for value in configured_values):
                errors.append(f"问题“{question.key}”的显示条件包含无效选项。")
        for effect in _effect_values(question).values():
            document_codes.extend(effect.get("document_codes", []))
            information_keys.extend(effect.get("information_field_keys", []))

    for code in _unique(document_codes):
        if not DocumentTemplate.objects.filter(tenant=rule_set.tenant, code=code, is_enabled=True).exists():
            errors.append(f"材料“{code}”不存在或不属于当前公司。")
    for key in _unique(information_keys):
        if not InformationField.objects.filter(section__tenant=rule_set.tenant, key=key, is_enabled=True).exists():
            errors.append(f"信息问题“{key}”不存在或不属于当前公司。")
    if question_by_key and _has_cycle(question_by_key):
        errors.append("判断问题的显示条件存在循环依赖。")
    return errors


def evaluate_rule_set(rule_set, answers):
    document_codes = list(rule_set.base_document_codes)
    information_keys = list(rule_set.base_information_field_keys)
    reasons = {}
    missing = []
    questions = rule_set.questions.filter(is_enabled=True).order_by("sort_order", "created_at")
    for question in questions:
        if not _matches(question.visibility_rule, answers):
            continue
        answer = answers.get(question.key)
        if question.is_required and answer in (None, ""):
            missing.append(question.key)
            continue
        effect = _effect_values(question).get(str(answer), {})
        effect_documents = effect.get("document_codes", [])
        effect_fields = effect.get("information_field_keys", [])
        document_codes.extend(effect_documents)
        information_keys.extend(effect_fields)
        reason = effect.get("reason")
        if reason:
            for identifier in [*effect_documents, *effect_fields]:
                reasons.setdefault(identifier, [])
                if reason not in reasons[identifier]:
                    reasons[identifier].append(reason)
    return DecisionResult(
        document_codes=_unique(document_codes),
        information_field_keys=_unique(information_keys),
        reasons=reasons,
        missing_required_keys=missing,
    )


@transaction.atomic
def create_rule_set_draft(source, actor):
    if not source.is_published:
        raise ValidationError("只能从已发布版本创建下一版草稿。")
    if actor and actor.tenant_id != source.tenant_id:
        raise ValidationError("不能复制其他公司的判断流程。")
    latest_version = source.case_type.decision_rule_sets.aggregate(value=Max("version"))["value"] or 0
    draft = type(source).objects.create(
        tenant=source.tenant,
        case_type=source.case_type,
        name=f"{source.case_type.title} 第 {latest_version + 1} 版",
        version=latest_version + 1,
        base_document_codes=list(source.base_document_codes),
        base_information_field_keys=list(source.base_information_field_keys),
    )
    for question in source.questions.order_by("sort_order", "created_at"):
        draft.questions.create(
            key=question.key,
            title=question.title,
            help_text=question.help_text,
            answer_type=question.answer_type,
            options=question.options,
            is_required=question.is_required,
            visibility_rule=question.visibility_rule,
            document_effects=question.document_effects,
            sort_order=question.sort_order,
            is_enabled=question.is_enabled,
        )
    AuditLog.objects.create(
        tenant=source.tenant,
        actor=actor,
        action="create_decision_rule_draft",
        entity_type="decision_rule_set",
        entity_id=str(draft.id),
        detail={"source_id": str(source.id), "version": draft.version},
    )
    return draft


@transaction.atomic
def publish_rule_set(rule_set, actor):
    errors = validate_rule_set(rule_set)
    if errors:
        raise ValidationError(errors)
    if rule_set.is_published:
        raise ValidationError("这个判断流程版本已经发布。")
    if actor and actor.tenant_id != rule_set.tenant_id:
        raise ValidationError("不能发布其他公司的判断流程。")
    rule_set.is_published = True
    rule_set.published_at = timezone.now()
    rule_set.save(update_fields=["is_published", "published_at", "updated_at"])
    rule_set.case_type.current_rule_set = rule_set
    rule_set.case_type.save(update_fields=["current_rule_set", "updated_at"])
    AuditLog.objects.create(
        tenant=rule_set.tenant,
        actor=actor,
        action="publish_decision_rule_set",
        entity_type="decision_rule_set",
        entity_id=str(rule_set.id),
        detail={"case_type": rule_set.case_type.code, "version": rule_set.version},
    )
    return rule_set
