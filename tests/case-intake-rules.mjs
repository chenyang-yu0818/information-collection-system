import assert from "node:assert/strict";

import {
  conditionMatches,
  evaluateRuleSet,
  nextQuestion,
  validateRuleSet,
  visibleQuestions
} from "../src/case-intake-rules.js";
import {
  CASE_TYPE_CODES,
  buildDecisionCollections,
  caseTypeCatalog,
  decisionRuleCatalog,
  fieldKeysForSourceRefs
} from "../src/case-type-catalog.js";
import { informationSectionCatalog } from "../src/information-sections.js";

const ruleSet = {
  id: "rules-study-v1",
  questions: [
    {
      key: "in_quebec",
      type: "yes_no",
      required: true,
      sort_order: 10,
      effects: {
        Yes: {
          document_ids: ["doc-caq", "doc-caq"],
          information_field_keys: ["study.quebec_school"]
        }
      }
    },
    {
      key: "outside_canada",
      type: "yes_no",
      required: true,
      sort_order: 20,
      visibility_rule: { key: "in_quebec", value: "Yes" },
      effects: {
        Yes: {
          information_field_keys: ["family.last_name", "family.last_name"],
          reason: "境外申请需要家庭成员信息"
        }
      }
    },
    {
      key: "status_detail",
      type: "select",
      required: true,
      sort_order: 30,
      options: [
        { value: "StudyPermit", label_zh: "学签" },
        { value: "WorkPermit", label_zh: "工签" }
      ],
      visibility_rule: {
        any: [
          { key: "outside_canada", value: "No" },
          { key: "in_quebec", value: "No" }
        ]
      },
      effects: {}
    },
    {
      key: "disabled_question",
      type: "text",
      required: true,
      sort_order: 40,
      is_active: false
    }
  ]
};

assert.equal(conditionMatches({}, {}), true);
assert.equal(conditionMatches({ key: "status", in: ["StudyPermit", "WorkPermit"] }, { status: "StudyPermit" }), true);
assert.equal(conditionMatches({ key: "status", not: "Visitor" }, { status: "StudyPermit" }), true);
assert.equal(conditionMatches({ all: [{ key: "a", value: "Yes" }, { key: "b", value: "No" }] }, { a: "Yes", b: "No" }), true);

const firstVisible = visibleQuestions(ruleSet, { in_quebec: "Yes" });
assert.deepEqual(firstVisible.map((question) => question.key), ["in_quebec", "outside_canada"]);

const alternateVisible = visibleQuestions(ruleSet, { in_quebec: "No" });
assert.deepEqual(alternateVisible.map((question) => question.key), ["in_quebec", "status_detail"]);
assert.equal(nextQuestion(ruleSet, { in_quebec: "No" }, "in_quebec")?.key, "status_detail");
assert.equal(nextQuestion(ruleSet, { in_quebec: "Yes", outside_canada: "Yes" }, "outside_canada"), null);

const incomplete = evaluateRuleSet(
  ruleSet,
  {
    base_document_ids: ["doc-passport", "doc-passport"],
    base_information_field_keys: ["personal.last_name", "personal.last_name"]
  },
  { in_quebec: "Yes" }
);
assert.equal(incomplete.completed, false);
assert.deepEqual(incomplete.missingRequiredKeys, ["outside_canada"]);

const completed = evaluateRuleSet(
  ruleSet,
  {
    base_document_ids: ["doc-passport", "doc-passport"],
    base_information_field_keys: ["personal.last_name", "personal.last_name"]
  },
  { in_quebec: "Yes", outside_canada: "Yes" }
);
assert.deepEqual(completed.documentIds.sort(), ["doc-caq", "doc-passport"]);
assert.deepEqual(
  completed.informationFieldKeys.sort(),
  ["family.last_name", "personal.last_name", "study.quebec_school"]
);
assert.deepEqual(completed.reasons["family.last_name"], ["境外申请需要家庭成员信息"]);
assert.equal(completed.completed, true);
assert.deepEqual(completed.missingRequiredKeys, []);

const valid = validateRuleSet(ruleSet, {
  documentIds: new Set(["doc-caq"]),
  informationFieldKeys: new Set(["study.quebec_school", "family.last_name"])
});
assert.equal(valid.valid, true, valid.errors.join("\n"));

const invalid = validateRuleSet({
  questions: [
    {
      key: "first",
      type: "select",
      options: [{ value: "A", label_zh: "A" }],
      visibility_rule: { key: "second", value: "MissingOption" },
      effects: { A: { document_ids: ["doc-missing"] } }
    },
    {
      key: "second",
      type: "yes_no",
      visibility_rule: { key: "first", value: "A" },
      effects: { Yes: { information_field_keys: ["field.missing"] } }
    },
    { key: "second", type: "text" }
  ]
}, {
  documentIds: new Set(),
  informationFieldKeys: new Set()
});
assert.equal(invalid.valid, false);
assert(invalid.errors.some((error) => error.includes("重复")));
assert(invalid.errors.some((error) => error.includes("循环")));
assert(invalid.errors.some((error) => error.includes("选项")));
assert(invalid.errors.some((error) => error.includes("材料")));
assert(invalid.errors.some((error) => error.includes("信息问题")));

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

const federalBaseKeys = fieldKeysForSourceRefs(sections, [
  "1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8",
  "2.1", "2.2", "3", "4.2", "4.3"
]);
assert(federalBaseKeys.includes("last_name"));
assert(federalBaseKeys.includes("email"));
assert(federalBaseKeys.includes("education_from"));
assert(federalBaseKeys.includes("activity_1_from"));
assert(federalBaseKeys.includes("tb_contact"));
assert(federalBaseKeys.includes("original_entry_date"));
assert(federalBaseKeys.includes("study_school_name"));
assert(!federalBaseKeys.includes("visit_purpose"));

const caseTypes = caseTypeCatalog(sections);
assert.deepEqual(caseTypes.map((item) => item.code), [
  CASE_TYPE_CODES.CAQ,
  CASE_TYPE_CODES.POST_SECONDARY,
  CASE_TYPE_CODES.K12
]);

const ruleSets = decisionRuleCatalog(sections);
assert.equal(ruleSets.length, 3);

const migratedRules = buildDecisionCollections(sections, [{
  key: "first_caq_application",
  title_zh: "顾问自定义的 CAQ 首题",
  help_zh: "保留旧配置",
  question_type: "yes_no",
  options_json: [{ value: "Yes", label_zh: "是" }, { value: "No", label_zh: "否" }],
  required: true,
  sort_order: 1,
  is_active: true,
  document_rules: {
    Yes: { document_ids: ["doc-letter-of-acceptance"], information_field_keys: [], reason_zh: "保留旧材料规则" }
  }
}]);
assert.equal(migratedRules.ruleSets.length, 3);
assert.equal(new Set(migratedRules.questions.map((item) => item.id)).size, migratedRules.questions.length);
const migratedCaqFirst = migratedRules.questions.find((item) => item.rule_set_id === "rules-caq-v1" && item.key === "first_caq_application");
assert.equal(migratedCaqFirst.title_zh, "顾问自定义的 CAQ 首题");
assert.equal(migratedCaqFirst.effects.Yes.reason, "保留旧材料规则");

const postType = caseTypes.find((item) => item.code === CASE_TYPE_CODES.POST_SECONDARY);
const postRules = ruleSets.find((item) => item.case_type_code === CASE_TYPE_CODES.POST_SECONDARY);
assert(postType.base_information_field_keys.includes("last_name"));
assert(postType.base_information_field_keys.includes("study_school_name"));
assert(!postRules.questions.find((question) => question.key === "current_status").options.some((option) => option.value === "Visitor"));

const postStudyPermit = evaluateRuleSet(postRules, postType, {
  quebec_school: "Yes",
  pal_issued: "Yes",
  has_direct_relatives_canada: "Yes",
  relative_count: 2,
  medical_last_12_months: "Yes",
  current_status: "StudyPermit",
  study_situation: "NewOrChanged",
  outside_canada: "Yes",
  first_year_tuition: 18000,
  tuition_paid: "Yes",
  funds_owner: "Father"
});
[
  "doc-current-caq",
  "doc-pal",
  "doc-relative-canada-status",
  "doc-relative-passport",
  "doc-relationship-proof",
  "doc-medical-receipt",
  "doc-passport",
  "doc-photo",
  "doc-representative-form",
  "doc-current-status-proof",
  "doc-letter-of-acceptance",
  "doc-enrollment-letter",
  "doc-transcript",
  "doc-police",
  "doc-tuition-receipt",
  "doc-father-passport",
  "doc-birth-certificate-translation",
  "doc-study-permit-bank-balance-proof"
].forEach((id) => assert(postStudyPermit.documentIds.includes(id), `Post-secondary flow missing ${id}`));
assert(postStudyPermit.informationFieldKeys.includes("mother_last_name"));
assert(postStudyPermit.informationFieldKeys.includes("sponsor_last_name"));

const postWorkPermit = evaluateRuleSet(postRules, postType, {
  quebec_school: "No",
  pal_issued: "No",
  has_direct_relatives_canada: "No",
  medical_last_12_months: "No",
  current_status: "WorkPermit",
  owns_property: "Yes",
  first_year_tuition: 16000,
  tuition_paid: "No",
  funds_owner: "Self"
});
assert(postWorkPermit.documentIds.includes("doc-national-id-translation"));
assert(!postWorkPermit.documentIds.includes("doc-property-proof"));
assert.equal(nextQuestion(postRules, {
  quebec_school: "No",
  pal_issued: "No",
  has_direct_relatives_canada: "No",
  medical_last_12_months: "No",
  current_status: "WorkPermit",
  owns_property: "No"
}, "owns_property")?.key, "first_year_tuition");

const k12Type = caseTypes.find((item) => item.code === CASE_TYPE_CODES.K12);
const k12Rules = ruleSets.find((item) => item.case_type_code === CASE_TYPE_CODES.K12);
assert(!k12Rules.questions.find((question) => question.key === "current_status").options.some((option) => option.value === "Visitor"));

const k12MinorCustodian = evaluateRuleSet(k12Rules, k12Type, {
  quebec_school: "Yes",
  applicant_18_or_older: "No",
  guardian_arrangement: "CanadianCustodian",
  has_direct_relatives_canada: "No",
  medical_last_12_months: "No",
  current_status: "StudyPermit",
  study_situation: "Continue",
  outside_canada: "No",
  first_year_tuition: 12000,
  tuition_paid: "No",
  funds_owner: "Mother"
});
[
  "doc-father-passport",
  "doc-mother-passport",
  "doc-custodian-status-proof",
  "doc-imm-5646",
  "doc-enrollment-letter",
  "doc-transcript",
  "doc-birth-certificate-translation",
  "doc-study-permit-bank-balance-proof"
].forEach((id) => assert(k12MinorCustodian.documentIds.includes(id), `K-12 flow missing ${id}`));
assert(k12MinorCustodian.informationFieldKeys.includes("minor_custodian_plan"));

const k12Father = evaluateRuleSet(k12Rules, k12Type, {
  quebec_school: "No",
  applicant_18_or_older: "No",
  guardian_arrangement: "Father",
  has_direct_relatives_canada: "No",
  medical_last_12_months: "No",
  current_status: "StudyPermit",
  non_accompanying_parent: "Yes",
  study_situation: "Continue",
  outside_canada: "No",
  first_year_tuition: 10000,
  tuition_paid: "No",
  funds_owner: "Self"
});
assert(k12Father.documentIds.includes("doc-father-canada-status"));
assert(k12Father.documentIds.includes("doc-non-accompanying-parent-proof"));

const allDocumentIds = new Set(caseTypes.flatMap((item) => item.document_ids));
const allInformationFieldKeys = new Set(sections.flatMap((section) => section.fields.map((field) => field.field_key)));
ruleSets.forEach((configuredRuleSet) => {
  const result = validateRuleSet(configuredRuleSet, { documentIds: allDocumentIds, informationFieldKeys: allInformationFieldKeys });
  assert.equal(result.valid, true, `${configuredRuleSet.case_type_code}: ${result.errors.join("\n")}`);
});

console.log("Generic case intake rules passed.");
