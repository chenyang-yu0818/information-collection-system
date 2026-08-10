import assert from "node:assert/strict";
import { caqFundsThreshold, evaluateCaqIntake } from "../src/caq-intake.js";

const initialInCanada = evaluateCaqIntake({
  first_caq_application: "Yes",
  country_is_simplified: "Yes",
  currently_in_canada: "Yes",
  under_17: "No",
  has_direct_relatives_canada: "No",
  first_year_tuition: "18000",
  canada_family_count: "1",
  funds_proof_type: "GIC",
  tuition_paid: "Yes",
  funds_owner: "Self"
});
assert(initialInCanada.documentIds.includes("doc-passport"));
assert(initialInCanada.documentIds.includes("doc-letter-of-acceptance"));
assert(initialInCanada.documentIds.includes("doc-insurance-caq-initial"));
assert(initialInCanada.documentIds.includes("doc-gic"));
assert(initialInCanada.documentIds.includes("doc-tuition-receipt"));
assert.deepEqual(new Set(initialInCanada.informationRefs), new Set(["1.1", "1.2", "A1.2"]));
assert.equal(initialInCanada.requiredFundsCad, 43000);

const minorRenewal = evaluateCaqIntake({
  first_caq_application: "No",
  changed_program_or_school: "Yes",
  under_17: "Yes",
  guardian_type: "Other",
  one_parent_only: "Yes",
  birth_name_matches_passport: "No",
  has_direct_relatives_canada: "Yes",
  first_year_tuition: "20000",
  canada_family_count: "7",
  funds_proof_type: "Statements6M",
  tuition_paid: "No",
  funds_owner: "Other"
});
[
  "doc-current-caq",
  "doc-letter-of-acceptance",
  "doc-insurance-caq-renewal",
  "doc-insurance-previous",
  "doc-custodian-local-id",
  "doc-custodian-police",
  "doc-custodian-other-adult-police",
  "doc-custodian-criminal-record",
  "doc-non-accompanying-parent-proof",
  "doc-household-register-translation",
  "doc-relative-canada-status",
  "doc-bank-statements-6m",
  "doc-sponsor-passport",
  "doc-sponsor-declaration-d09a"
].forEach((docId) => assert(minorRenewal.documentIds.includes(docId), `Missing ${docId}`));
[
  "1.1",
  "1.2",
  "A1.1",
  "A1.2",
  "A1.3",
  "A1.4",
  "A1.5",
  "A1.6"
].forEach((reference) => assert(minorRenewal.informationRefs.includes(reference), `Missing information reference ${reference}`));
assert.equal(caqFundsThreshold(20000, 7), 87500);

console.log("CAQ intake rules passed.");
