import { evaluateRuleSet } from "./case-intake-rules.js";
import { CASE_TYPE_CODES, caseTypeCatalog, decisionRuleCatalog } from "./case-type-catalog.js";
import { informationSectionCatalog } from "./information-sections.js";

export const CAQ_INTAKE_FLOW = "caq-workbook-2026-v1";

export const caqIntakeQuestions = [
  {
    key: "first_caq_application",
    label: "这是客户第一次申请 CAQ 吗？",
    type: "yes_no",
    required: true
  },
  {
    key: "country_is_simplified",
    label: "客户目前是否居住在导图列出的国家或地区？",
    help: "加拿大、奥地利、美国、法国、格陵兰、香港、留尼汪、摩纳哥、墨西哥、圣皮埃尔和密克隆。",
    type: "yes_no",
    required: true,
    condition: { key: "first_caq_application", value: "Yes" }
  },
  {
    key: "currently_in_canada",
    label: "客户目前是否在加拿大？",
    type: "yes_no",
    required: true,
    condition: { key: "country_is_simplified", value: "Yes" }
  },
  {
    key: "changed_program_or_school",
    label: "本次续签是否更换了专业或学校？",
    type: "yes_no",
    required: true,
    condition: { key: "first_caq_application", value: "No" }
  },
  {
    key: "under_17",
    label: "申请人是否未满 17 周岁？",
    type: "yes_no",
    required: true
  },
  {
    key: "guardian_type",
    label: "申请人在加拿大由谁监护？",
    type: "select",
    options: [
      ["Father", "父亲"],
      ["Mother", "母亲"],
      ["Both", "父母双方"],
      ["Other", "其他监护人"]
    ],
    required: true,
    condition: { key: "under_17", value: "Yes" }
  },
  {
    key: "one_parent_only",
    label: "是否只有一位家长陪同未成年申请人在加拿大？",
    type: "yes_no",
    required: true,
    condition: { key: "under_17", value: "Yes" }
  },
  {
    key: "birth_name_matches_passport",
    label: "出生证明上的姓名与护照是否完全一致？",
    type: "yes_no",
    required: true,
    condition: { key: "under_17", value: "Yes" }
  },
  {
    key: "has_direct_relatives_canada",
    label: "客户是否有直系亲属目前在加拿大？",
    type: "yes_no",
    required: true
  },
  {
    key: "first_year_tuition",
    label: "第一年学费（CAD）",
    type: "number",
    required: true
  },
  {
    key: "canada_family_count",
    label: "本次需要覆盖生活费的家庭成员人数",
    help: "包含申请人；至少填写 1。",
    type: "number",
    required: true,
    min: 1
  },
  {
    key: "funds_proof_type",
    label: "本案主要使用哪一种资金证明？",
    type: "select",
    options: [
      ["BankLetter", "银行信及现有流水"],
      ["GIC", "加拿大银行 GIC"],
      ["Statements6M", "近 6 个月银行流水"]
    ],
    required: true
  },
  {
    key: "tuition_paid",
    label: "客户是否已经支付学费并有学校正式收据？",
    type: "yes_no",
    required: true
  },
  {
    key: "funds_owner",
    label: "资金证明在谁的名下？",
    type: "select",
    options: [
      ["Self", "申请人本人"],
      ["Father", "父亲"],
      ["Mother", "母亲"],
      ["Other", "其他资助人"]
    ],
    required: true
  }
];

export const caqInformationReferenceRules = {
  first_caq_application: {
    Yes: ["1.1", "1.2", "A1.2"],
    No: ["1.1", "1.2", "A1.1", "A1.2"]
  },
  guardian_type: {
    Father: ["5.3", "5.6.1"],
    Mother: ["5.2", "5.6.2"],
    Both: ["5.2", "5.3", "5.6.1", "5.6.2"],
    Other: ["A1.6"]
  },
  one_parent_only: {
    Yes: ["A1.5"]
  },
  has_direct_relatives_canada: {
    Yes: ["A1.4"]
  },
  funds_owner: {
    Father: ["A1.3"],
    Mother: ["A1.3"],
    Other: ["A1.3"]
  }
};

const livingFunds = [0, 25000, 35000, 45000, 50000, 56000, 62000];

export function caqFundsThreshold(tuition, familyCount) {
  const count = Math.max(1, Number(familyCount || 1));
  const living = count <= 6 ? livingFunds[count] : livingFunds[6] + ((count - 6) * 5500);
  return Math.max(0, Number(tuition || 0)) + living;
}

export function evaluateCaqIntake(answers = {}) {
  const sections = informationSectionCatalog((key, titleEn, titleZh, fieldType, required, sortOrder, extras = {}) => ({
    field_key: key,
    title_en: titleEn,
    title_zh: titleZh,
    field_type: fieldType,
    is_required: required,
    is_active: true,
    sort_order: sortOrder,
    ...extras
  }));
  const caqType = caseTypeCatalog(sections).find((item) => item.code === CASE_TYPE_CODES.CAQ);
  const caqRuleSet = decisionRuleCatalog(sections).find((item) => item.case_type_code === CASE_TYPE_CODES.CAQ);
  const result = evaluateRuleSet(caqRuleSet, caqType, answers);
  const selectedFieldKeys = new Set(result.informationFieldKeys);
  const informationRefs = new Set(sections.flatMap((section) => (section.fields || [])
    .filter((field) => selectedFieldKeys.has(field.field_key))
    .flatMap((field) => field.source_refs || [])));
  const reasons = Object.fromEntries(Object.entries(result.reasons).map(([key, values]) => [key, values[0] || ""]));
  reasons["doc-passport"] ||= "CAQ 导图 1.1：所有申请都需要护照。";

  return {
    documentIds: result.documentIds,
    informationRefs: [...informationRefs],
    reasons,
    requiredFundsCad: caqFundsThreshold(answers.first_year_tuition, answers.canada_family_count)
  };
}
