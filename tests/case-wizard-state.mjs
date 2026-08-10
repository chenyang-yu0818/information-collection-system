import assert from "node:assert/strict";

import { buildCaseWizardState } from "../src/case-wizard-state.js";
import { CASE_TYPE_CODES, caseTypeCatalog, decisionRuleCatalog } from "../src/case-type-catalog.js";
import { informationSectionCatalog } from "../src/information-sections.js";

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
const caseType = caseTypeCatalog(sections).find((item) => item.code === CASE_TYPE_CODES.POST_SECONDARY);
const ruleSet = decisionRuleCatalog(sections).find((item) => item.case_type_code === CASE_TYPE_CODES.POST_SECONDARY);

let state = buildCaseWizardState(caseType, ruleSet, {
  current_status: "WorkPermit",
  owns_property: "No"
}, "owns_property");
assert.equal(state.nextQuestion?.key, "first_year_tuition");
assert.equal(state.summary.documentIds.includes("doc-property-proof"), false);

state = buildCaseWizardState(caseType, ruleSet, {
  current_status: "StudyPermit",
  study_situation: "Continue",
  outside_canada: "No",
  owns_property: "Yes"
}, "owns_property");
assert.equal(Object.hasOwn(state.answers, "owns_property"), false, "Hidden answers must be removed after an earlier answer changes.");
assert.equal(state.currentQuestion?.key, "quebec_school");

state = buildCaseWizardState(caseType, ruleSet, {}, "");
assert.equal(state.currentQuestion?.key, "quebec_school");
assert.equal(state.previousQuestion, null);
assert.equal(state.summary.completed, false);

const completeAnswers = {
  quebec_school: "No",
  pal_issued: "No",
  has_direct_relatives_canada: "No",
  medical_last_12_months: "No",
  current_status: "WorkPermit",
  owns_property: "No",
  first_year_tuition: 15000,
  tuition_paid: "No",
  funds_owner: "Self"
};
state = buildCaseWizardState(caseType, ruleSet, completeAnswers, "funds_owner");
assert.equal(state.summary.completed, true);
assert.equal(state.nextQuestion, null);
assert.equal(state.previousQuestion?.key, "tuition_paid");

console.log("Generic case wizard state passed.");
