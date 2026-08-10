export const CASE_TYPE_CODES = Object.freeze({
  CAQ: "caq",
  POST_SECONDARY: "study_permit_post_secondary",
  K12: "study_permit_k12"
});

const STUDY_PERMIT_BASE_INFORMATION_REFS = [
  "1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8",
  "2.1", "2.2", "3", "4.2", "4.3"
];

const CAQ_DOCUMENT_IDS = [
  "doc-passport",
  "doc-letter-of-acceptance",
  "doc-enrollment-letter",
  "doc-transcript",
  "doc-current-caq",
  "doc-tuition-receipt",
  "doc-insurance-caq-initial",
  "doc-insurance-caq-renewal",
  "doc-insurance-previous",
  "doc-sponsor-passport",
  "doc-sponsor-declaration-d09a",
  "doc-bank-statements-6m",
  "doc-gic",
  "doc-bank-letter-current-statement",
  "doc-relative-canada-status",
  "doc-relative-passport",
  "doc-relationship-proof",
  "doc-custodian-info-checklist",
  "doc-custodian-local-id",
  "doc-custodian-status-proof",
  "doc-custodian-police",
  "doc-custodian-other-adult-police",
  "doc-custodian-criminal-record",
  "doc-father-passport",
  "doc-mother-passport",
  "doc-father-canada-status",
  "doc-mother-canada-status",
  "doc-birth-certificate-translation",
  "doc-household-register-translation",
  "doc-non-accompanying-parent-proof"
];

const STUDY_PERMIT_DOCUMENT_IDS = [
  "doc-passport",
  "doc-photo",
  "doc-representative-form",
  "doc-current-status-proof",
  "doc-current-caq",
  "doc-pal",
  "doc-medical-receipt",
  "doc-police",
  "doc-birth-certificate-translation",
  "doc-national-id-translation",
  "doc-letter-of-acceptance",
  "doc-enrollment-letter",
  "doc-transcript",
  "doc-tuition-receipt",
  "doc-relative-canada-status",
  "doc-relative-passport",
  "doc-relationship-proof",
  "doc-custodian-status-proof",
  "doc-imm-5646",
  "doc-non-accompanying-parent-proof",
  "doc-father-passport",
  "doc-mother-passport",
  "doc-father-canada-status",
  "doc-mother-canada-status",
  "doc-sponsor-passport",
  "doc-study-permit-bank-balance-proof"
];

function documentTemplate(id, code, titleZh, descriptionZh, categoryZh, sortOrder, validityDays) {
  return {
    id,
    code,
    title_en: "",
    title_zh: titleZh,
    description_en: "",
    description_zh: descriptionZh,
    category_en: "",
    category_zh: categoryZh,
    is_required_default: true,
    is_reusable: true,
    client_can_provide: true,
    company_can_prepare: false,
    validity_days: validityDays,
    max_file_size_mb: 25,
    allowed_file_types: ["pdf", "jpg", "jpeg", "png", "doc", "docx"],
    is_active: true,
    sort_order: sortOrder
  };
}

export function studyPermitAdditionalDocumentCatalog() {
  return [
    documentTemplate("doc-pal", "pal", "院校 PAL", "上传院校签发的 PAL 文件。", "核心材料", 13.1, 365),
    documentTemplate("doc-national-id-translation", "national_id_translation", "身份证及翻译或公证", "上传身份证及所需的翻译或公证文件。", "核心材料", 13.2, 3650),
    documentTemplate("doc-study-permit-bank-balance-proof", "study_permit_bank_balance_proof", "银行存款证明", "提供能够覆盖学费及生活费的银行存款证明。", "财务材料", 21.1, 90)
  ];
}

function referenceMatches(sourceReference, requestedReference) {
  if (sourceReference === requestedReference) return true;
  return !requestedReference.includes(".") && sourceReference.startsWith(`${requestedReference}.`);
}

export function fieldKeysForSourceRefs(sections = [], references = []) {
  const requested = [...new Set(references.map(String))];
  return [...new Set(sections.flatMap((section) => (section.fields || [])
    .filter((field) => field.is_active !== false)
    .filter((field) => (field.source_refs || []).some((sourceReference) => requested.some((reference) => referenceMatches(String(sourceReference), reference))))
    .map((field) => field.field_key)))];
}

function sectionIdsForFieldKeys(sections, fieldKeys) {
  const selected = new Set(fieldKeys);
  return sections
    .filter((section) => (section.fields || []).some((field) => selected.has(field.field_key)))
    .map((section) => section.id);
}

function caseType(id, code, titleZh, sortOrder, sections, baseReferences, documentIds, baseDocumentIds = [], availableReferences = baseReferences) {
  const baseInformationFieldKeys = fieldKeysForSourceRefs(sections, baseReferences);
  const availableInformationFieldKeys = fieldKeysForSourceRefs(sections, [...availableReferences, "5", "A1.3", "A1.5", "A1.6"]);
  return {
    id,
    code,
    title_zh: titleZh,
    title_en: "",
    description_zh: "",
    description_en: "",
    section_ids: sectionIdsForFieldKeys(sections, availableInformationFieldKeys),
    document_ids: [...new Set(documentIds)],
    base_document_ids: [...new Set(baseDocumentIds)],
    base_information_field_keys: baseInformationFieldKeys,
    intake_flow: "decision-rules",
    current_rule_set_id: `rules-${code}-v1`,
    is_active: true,
    sort_order: sortOrder
  };
}

export function caseTypeCatalog(sections = []) {
  const caqInformationReferences = ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "2.1", "2.2", "3", "4.1", "4.2", "4.3", "5", "A1.1", "A1.2", "A1.3", "A1.4", "A1.5", "A1.6"];
  return [
    caseType("ct-caq", CASE_TYPE_CODES.CAQ, "CAQ", 1, sections, [], CAQ_DOCUMENT_IDS, ["doc-passport"], caqInformationReferences),
    caseType("ct-study-permit-post-secondary", CASE_TYPE_CODES.POST_SECONDARY, "Post-secondary 学签", 2, sections, STUDY_PERMIT_BASE_INFORMATION_REFS, STUDY_PERMIT_DOCUMENT_IDS, ["doc-study-permit-bank-balance-proof"]),
    caseType("ct-study-permit-k12", CASE_TYPE_CODES.K12, "加拿大高中/初中/小学学签", 3, sections, STUDY_PERMIT_BASE_INFORMATION_REFS, STUDY_PERMIT_DOCUMENT_IDS, ["doc-study-permit-bank-balance-proof"])
  ];
}

const yesNoOptions = [
  { value: "Yes", label_zh: "是" },
  { value: "No", label_zh: "否" }
];

function effect(documentIds = [], informationFieldKeys = [], reason = "") {
  return {
    document_ids: [...new Set(documentIds)],
    information_field_keys: [...new Set(informationFieldKeys)],
    reason
  };
}

function question(key, titleZh, type, sortOrder, extras = {}) {
  return {
    id: extras.id || `question-${key}`,
    key,
    title_zh: titleZh,
    title_en: "",
    help_zh: extras.help_zh || "",
    type,
    options: type === "yes_no" ? yesNoOptions : extras.options || [],
    required: extras.required !== false,
    sort_order: sortOrder,
    is_active: extras.is_active !== false,
    visibility_rule: extras.visibility_rule || {},
    effects: extras.effects || {}
  };
}

function infoKeys(sections, references) {
  return fieldKeysForSourceRefs(sections, references);
}

function sharedStudyPermitQuestions(sections, startingOrder = 10) {
  const familyKeys = infoKeys(sections, ["5"]);
  const sponsorKeys = infoKeys(sections, ["A1.3"]);
  return {
    relatives: [
      question("has_direct_relatives_canada", "申请人是否有直系亲属在加拿大？", "yes_no", startingOrder, {
        effects: {
          Yes: effect(
            ["doc-relative-canada-status", "doc-relative-passport", "doc-relationship-proof"],
            familyKeys,
            "有直系亲属在加拿大"
          )
        }
      }),
      question("relative_count", "有几位直系亲属在加拿大？", "number", startingOrder + 1, {
        visibility_rule: { key: "has_direct_relatives_canada", value: "Yes" }
      })
    ],
    medical: question("medical_last_12_months", "过去 12 个月内是否做过移民体检？", "yes_no", startingOrder + 2, {
      effects: { Yes: effect(["doc-medical-receipt"], [], "过去 12 个月内做过移民体检") }
    }),
    finance: [
      question("first_year_tuition", "第一年学费（CAD）", "number", startingOrder + 20, {
        help_zh: "系统按第一年学费加 2.5 万加币提示需要覆盖的资金。"
      }),
      question("tuition_paid", "是否已经缴纳学费并获得正式学费收据？", "yes_no", startingOrder + 21, {
        effects: { Yes: effect(["doc-tuition-receipt"], [], "已缴纳学费") }
      }),
      question("funds_owner", "存款证明在谁的名下？", "select", startingOrder + 22, {
        options: [
          { value: "Self", label_zh: "申请人本人" },
          { value: "Father", label_zh: "父亲" },
          { value: "Mother", label_zh: "母亲" },
          { value: "Other", label_zh: "其他资助人" }
        ],
        effects: {
          Father: effect(["doc-father-passport", "doc-birth-certificate-translation"], sponsorKeys, "资金在父亲名下"),
          Mother: effect(["doc-mother-passport", "doc-birth-certificate-translation"], sponsorKeys, "资金在母亲名下"),
          Other: effect(["doc-sponsor-passport", "doc-relationship-proof"], sponsorKeys, "资金在其他资助人名下")
        }
      })
    ]
  };
}

function postSecondaryRuleSet(sections) {
  const shared = sharedStudyPermitQuestions(sections, 30);
  return {
    id: `rules-${CASE_TYPE_CODES.POST_SECONDARY}-v1`,
    case_type_code: CASE_TYPE_CODES.POST_SECONDARY,
    name_zh: "Post-secondary 学签判断流程",
    version: 1,
    is_published: true,
    questions: [
      question("quebec_school", "申请人是否申请魁省院校学习签证？", "yes_no", 10, {
        effects: { Yes: effect(["doc-current-caq"], [], "申请魁省院校") }
      }),
      question("pal_issued", "院校是否颁发了 PAL？", "yes_no", 20, {
        effects: { Yes: effect(["doc-pal"], [], "院校已颁发 PAL") }
      }),
      ...shared.relatives,
      shared.medical,
      question("current_status", "申请人目前在加拿大持有哪种有效身份？", "select", 40, {
        options: [
          { value: "WorkPermit", label_zh: "有效工签" },
          { value: "StudyPermit", label_zh: "有效学签" }
        ],
        effects: {
          WorkPermit: effect(["doc-passport", "doc-photo", "doc-representative-form", "doc-current-status-proof", "doc-national-id-translation"], [], "当前持有有效工签"),
          StudyPermit: effect(["doc-passport", "doc-photo", "doc-representative-form", "doc-current-status-proof"], [], "当前持有有效学签")
        }
      }),
      question("owns_property", "申请人或配偶名下是否有房产？", "yes_no", 41, {
        visibility_rule: { key: "current_status", value: "WorkPermit" }
      }),
      question("study_situation", "请选择符合申请人目前学习情况的选项。", "select", 42, {
        options: [
          { value: "NewOrChanged", label_zh: "申请新的学校或更换专业" },
          { value: "Continue", label_zh: "继续在原专业学习" }
        ],
        visibility_rule: { key: "current_status", value: "StudyPermit" },
        effects: {
          NewOrChanged: effect(["doc-letter-of-acceptance", "doc-enrollment-letter", "doc-transcript"], [], "申请新学校或更换专业"),
          Continue: effect(["doc-enrollment-letter", "doc-transcript"], [], "继续在原专业学习")
        }
      }),
      question("outside_canada", "申请人目前是否在加拿大境外？", "yes_no", 43, {
        visibility_rule: { key: "current_status", value: "StudyPermit" },
        effects: {
          Yes: effect(["doc-police"], infoKeys(sections, ["5"]), "申请人目前在加拿大境外")
        }
      }),
      ...shared.finance
    ]
  };
}

function k12RuleSet(sections) {
  const shared = sharedStudyPermitQuestions(sections, 40);
  const parentKeys = infoKeys(sections, ["5.2", "5.3"]);
  return {
    id: `rules-${CASE_TYPE_CODES.K12}-v1`,
    case_type_code: CASE_TYPE_CODES.K12,
    name_zh: "加拿大中小学学签判断流程",
    version: 1,
    is_published: true,
    questions: [
      question("quebec_school", "申请人是否申请魁省院校学习签证？", "yes_no", 10, {
        effects: { Yes: effect(["doc-current-caq"], [], "申请魁省学校") }
      }),
      question("applicant_18_or_older", "申请人是否已满 18 岁？", "yes_no", 20),
      question("guardian_arrangement", "申请人在加拿大的监护安排是什么？", "select", 21, {
        options: [
          { value: "Father", label_zh: "父亲" },
          { value: "Mother", label_zh: "母亲" },
          { value: "Both", label_zh: "父母双方" },
          { value: "CanadianCustodian", label_zh: "具有加拿大身份的监护人" }
        ],
        visibility_rule: { key: "applicant_18_or_older", value: "No" },
        effects: {
          Father: effect(["doc-father-passport", "doc-mother-passport", "doc-father-canada-status"], parentKeys, "未成年申请人由父亲监护"),
          Mother: effect(["doc-father-passport", "doc-mother-passport", "doc-mother-canada-status"], parentKeys, "未成年申请人由母亲监护"),
          Both: effect(["doc-father-passport", "doc-mother-passport", "doc-father-canada-status", "doc-mother-canada-status"], parentKeys, "未成年申请人由父母双方监护"),
          CanadianCustodian: effect(["doc-father-passport", "doc-mother-passport", "doc-custodian-status-proof", "doc-imm-5646"], infoKeys(sections, ["A1.6"]), "未成年申请人由具有加拿大身份的监护人监护")
        }
      }),
      ...shared.relatives,
      shared.medical,
      question("current_status", "申请人目前在加拿大持有哪种有效身份？", "select", 50, {
        options: [{ value: "StudyPermit", label_zh: "有效学签" }],
        effects: {
          StudyPermit: effect(["doc-passport", "doc-photo", "doc-representative-form", "doc-current-status-proof"], [], "当前持有有效学签")
        }
      }),
      question("non_accompanying_parent", "是否有父母一方不陪同申请人？", "yes_no", 51, {
        visibility_rule: {
          all: [
            { key: "current_status", value: "StudyPermit" },
            { key: "applicant_18_or_older", value: "No" },
            { key: "guardian_arrangement", in: ["Father", "Mother"] }
          ]
        },
        effects: {
          Yes: effect(["doc-non-accompanying-parent-proof"], infoKeys(sections, ["A1.5"]), "父母一方不陪同未成年申请人")
        }
      }),
      question("study_situation", "请选择符合申请人目前学习情况的选项。", "select", 52, {
        options: [
          { value: "NewOrChanged", label_zh: "申请新的学校或更换专业" },
          { value: "Continue", label_zh: "继续在原专业学习" }
        ],
        visibility_rule: { key: "current_status", value: "StudyPermit" },
        effects: {
          NewOrChanged: effect(["doc-letter-of-acceptance", "doc-enrollment-letter", "doc-transcript"], [], "申请新学校或更换专业"),
          Continue: effect(["doc-enrollment-letter", "doc-transcript"], [], "继续在原专业学习")
        }
      }),
      question("outside_canada", "申请人目前是否在加拿大境外？", "yes_no", 53, {
        visibility_rule: { key: "current_status", value: "StudyPermit" },
        effects: {
          Yes: effect(["doc-police"], infoKeys(sections, ["5"]), "申请人目前在加拿大境外")
        }
      }),
      ...shared.finance
    ]
  };
}

function caqRuleSet(sections) {
  return {
    id: `rules-${CASE_TYPE_CODES.CAQ}-v1`,
    case_type_code: CASE_TYPE_CODES.CAQ,
    name_zh: "CAQ 判断流程",
    version: 1,
    is_published: true,
    questions: [
      question("first_caq_application", "这是客户第一次申请 CAQ 吗？", "yes_no", 10, {
        effects: {
          Yes: effect(["doc-letter-of-acceptance"], infoKeys(sections, ["1.1", "1.2", "A1.2"]), "首次申请 CAQ"),
          No: effect(["doc-enrollment-letter", "doc-transcript", "doc-current-caq", "doc-insurance-caq-renewal", "doc-insurance-previous"], infoKeys(sections, ["1.1", "1.2", "A1.1", "A1.2"]), "CAQ 续签")
        }
      }),
      question("country_is_simplified", "客户目前是否居住在导图列出的国家或地区？", "yes_no", 20, {
        visibility_rule: { key: "first_caq_application", value: "Yes" }
      }),
      question("currently_in_canada", "客户目前是否在加拿大？", "yes_no", 30, {
        visibility_rule: { key: "country_is_simplified", value: "Yes" },
        effects: { Yes: effect(["doc-insurance-caq-initial"], [], "首次申请且客户目前在加拿大") }
      }),
      question("changed_program_or_school", "本次续签是否更换了专业或学校？", "yes_no", 40, {
        visibility_rule: { key: "first_caq_application", value: "No" },
        effects: { Yes: effect(["doc-letter-of-acceptance"], [], "续签时更换专业或学校") }
      }),
      question("under_17", "申请人是否未满 17 周岁？", "yes_no", 50, {
        effects: { Yes: effect(["doc-father-passport", "doc-mother-passport", "doc-birth-certificate-translation"], [], "未成年申请人") }
      }),
      question("guardian_type", "申请人在加拿大由谁监护？", "select", 60, {
        options: [
          { value: "Father", label_zh: "父亲" },
          { value: "Mother", label_zh: "母亲" },
          { value: "Both", label_zh: "父母双方" },
          { value: "Other", label_zh: "其他监护人" }
        ],
        visibility_rule: { key: "under_17", value: "Yes" },
        effects: {
          Father: effect(["doc-father-canada-status"], infoKeys(sections, ["5.3", "5.6.1"]), "由父亲监护"),
          Mother: effect(["doc-mother-canada-status"], infoKeys(sections, ["5.2", "5.6.2"]), "由母亲监护"),
          Both: effect(["doc-father-canada-status", "doc-mother-canada-status"], infoKeys(sections, ["5.2", "5.3", "5.6.1", "5.6.2"]), "由父母双方监护"),
          Other: effect(["doc-custodian-local-id", "doc-custodian-status-proof", "doc-custodian-police", "doc-custodian-other-adult-police", "doc-custodian-criminal-record"], infoKeys(sections, ["A1.6"]), "由其他人员监护")
        }
      }),
      question("one_parent_only", "是否只有一位家长陪同未成年申请人在加拿大？", "yes_no", 70, {
        visibility_rule: { key: "under_17", value: "Yes" },
        effects: { Yes: effect(["doc-non-accompanying-parent-proof"], infoKeys(sections, ["A1.5"]), "只有一位家长陪同") }
      }),
      question("birth_name_matches_passport", "出生证明上的姓名与护照是否完全一致？", "yes_no", 80, {
        visibility_rule: { key: "under_17", value: "Yes" },
        effects: { No: effect(["doc-household-register-translation"], [], "出生证明姓名与护照不一致") }
      }),
      question("has_direct_relatives_canada", "客户是否有直系亲属目前在加拿大？", "yes_no", 90, {
        effects: { Yes: effect(["doc-relative-canada-status", "doc-relative-passport", "doc-relationship-proof"], infoKeys(sections, ["A1.4"]), "有直系亲属在加拿大") }
      }),
      question("first_year_tuition", "第一年学费（CAD）", "number", 100),
      question("canada_family_count", "本次需要覆盖生活费的家庭成员人数", "number", 110),
      question("funds_proof_type", "本案主要使用哪一种资金证明？", "select", 120, {
        options: [
          { value: "BankLetter", label_zh: "银行信及现有流水" },
          { value: "GIC", label_zh: "加拿大银行 GIC" },
          { value: "Statements6M", label_zh: "近 6 个月银行流水" }
        ],
        effects: {
          BankLetter: effect(["doc-bank-letter-current-statement"], [], "使用银行信及现有流水"),
          GIC: effect(["doc-gic"], [], "使用 GIC"),
          Statements6M: effect(["doc-bank-statements-6m"], [], "使用近 6 个月银行流水")
        }
      }),
      question("tuition_paid", "客户是否已经支付学费并有学校正式收据？", "yes_no", 130, {
        effects: { Yes: effect(["doc-tuition-receipt"], [], "客户已支付学费") }
      }),
      question("funds_owner", "资金证明在谁的名下？", "select", 140, {
        options: [
          { value: "Self", label_zh: "申请人本人" },
          { value: "Father", label_zh: "父亲" },
          { value: "Mother", label_zh: "母亲" },
          { value: "Other", label_zh: "其他资助人" }
        ],
        effects: {
          Father: effect(["doc-father-passport", "doc-sponsor-declaration-d09a"], infoKeys(sections, ["A1.3"]), "资金在父亲名下"),
          Mother: effect(["doc-mother-passport", "doc-sponsor-declaration-d09a"], infoKeys(sections, ["A1.3"]), "资金在母亲名下"),
          Other: effect(["doc-sponsor-passport", "doc-sponsor-declaration-d09a"], infoKeys(sections, ["A1.3"]), "资金在其他资助人名下")
        }
      })
    ]
  };
}

export function decisionRuleCatalog(sections = []) {
  return [caqRuleSet(sections), postSecondaryRuleSet(sections), k12RuleSet(sections)]
    .map((ruleSet) => ({
      ...ruleSet,
      questions: ruleSet.questions.map((item) => ({
        ...item,
        id: `question-${ruleSet.case_type_code}-${item.key}`
      }))
    }));
}

function migrateLegacyCaqQuestion(defaultQuestion, legacyQuestion) {
  if (!legacyQuestion) return defaultQuestion;
  const effects = { ...(defaultQuestion.effects || {}) };
  for (const [answer, legacyEffect] of Object.entries(legacyQuestion.document_rules || {})) {
    effects[answer] = {
      document_ids: [...(legacyEffect.document_ids || [])],
      information_field_keys: [...(legacyEffect.information_field_keys || [])],
      reason: legacyEffect.reason_zh || ""
    };
  }
  return {
    ...defaultQuestion,
    title_zh: legacyQuestion.title_zh || defaultQuestion.title_zh,
    help_zh: legacyQuestion.help_zh || defaultQuestion.help_zh,
    type: legacyQuestion.question_type || defaultQuestion.type,
    options: legacyQuestion.options_json?.length ? [...legacyQuestion.options_json] : defaultQuestion.options,
    required: legacyQuestion.required !== false,
    sort_order: legacyQuestion.sort_order ?? defaultQuestion.sort_order,
    is_active: legacyQuestion.is_active !== false,
    visibility_rule: legacyQuestion.condition_field
      ? { key: legacyQuestion.condition_field, value: legacyQuestion.condition_value }
      : defaultQuestion.visibility_rule,
    effects
  };
}

export function buildDecisionCollections(sections = [], legacyCaqQuestions = []) {
  const legacyByKey = new Map(legacyCaqQuestions.map((item) => [item.key, item]));
  const catalogs = decisionRuleCatalog(sections);
  const ruleSets = catalogs.map(({ questions, ...ruleSet }) => ({ ...ruleSet }));
  const questions = catalogs.flatMap((ruleSet) => ruleSet.questions.map((questionItem) => {
    const migrated = ruleSet.case_type_code === CASE_TYPE_CODES.CAQ
      ? migrateLegacyCaqQuestion(questionItem, legacyByKey.get(questionItem.key))
      : questionItem;
    return { ...migrated, rule_set_id: ruleSet.id };
  }));
  return { ruleSets, questions };
}
