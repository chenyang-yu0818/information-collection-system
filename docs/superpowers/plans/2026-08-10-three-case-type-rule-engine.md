# Three Case Type Rule Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Post-secondary study permit and Canadian K-12 study permit flows beside CAQ, using one configurable question engine that generates both client information tasks and document requirements.

**Architecture:** Move decision evaluation out of CAQ-specific UI code into a pure data-driven JavaScript module used by the current compatibility SPA, while mirroring the same rule-set concepts in Django. Seed three Case Types from shared information/document catalogs, snapshot the selected rule version at Case creation, and keep existing CAQ Cases unchanged.

**Tech Stack:** Vanilla JavaScript ES modules, Node.js tests, JSON compatibility workspace, Django 6.x, Django ORM/admin/tests, PostgreSQL production target.

## Global Constraints

- Default and primary UI language is Simplified Chinese (`zh-CN` / `zh-hans`).
- Staff-entered configuration content is Chinese-first; English fields are optional.
- Only staff can create clients and Cases; clients use a unique Case Portal link.
- Do not add new domain behavior to `server.mjs` or `storage.mjs`.
- Do not switch Docker production traffic to Django until the parity checklist passes.
- Published decision versions are immutable; existing Cases retain their creation snapshot.
- The current scope contains only CAQ, Post-secondary study permit, and Canadian K-12 study permit.
- The future spouse-study-permit branch is not visible or selectable.
- Duplicate document effects produce one Case requirement.

---

## File Structure

- `src/case-intake-rules.js`: pure generic rule visibility, navigation, validation, and effect evaluation.
- `src/case-type-catalog.js`: three Case Type definitions and published question catalogs.
- `src/caq-intake.js`: retained CAQ compatibility exports backed by the generic evaluator.
- `src/app.js`: SPA migration, Case wizard, checklist review, Case snapshots, and generic configuration UI.
- `seed/initial-workspace.json`: deployment seed containing all three Case Types and rule sets.
- `tests/case-intake-rules.mjs`: unit tests for generic evaluation and all new branches.
- `tests/seed-smoke.mjs`: deployment smoke assertions for the three-type seed.
- `backend/cases/models.py`: neutral rule terminology and immutable publication helpers.
- `backend/cases/services/decision_rules.py`: Django rule validation, publication, and evaluation.
- `backend/cases/admin.py`: Case Type-scoped draft editing and publication actions.
- `backend/cases/management/commands/seed_case_types.py`: idempotent three-type catalog import.
- `backend/cases/migrations/0002_three_case_type_rules.py`: data migration for rule terminology and required seed structures.
- `backend/cases/tests/test_decision_rules.py`: Django validation, publication, snapshot, and tenant tests.
- `docs/acceptance-three-case-types.md`: manual desktop/mobile acceptance matrix.

---

### Task 1: Generic JavaScript Rule Evaluator

**Files:**
- Create: `src/case-intake-rules.js`
- Create: `tests/case-intake-rules.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: `visibleQuestions(ruleSet, answers) -> DecisionQuestion[]`
- Produces: `nextQuestion(ruleSet, answers, currentKey) -> DecisionQuestion | null`
- Produces: `evaluateRuleSet(ruleSet, caseType, answers) -> { documentIds, informationFieldKeys, reasons, completed, missingRequiredKeys }`
- Produces: `validateRuleSet(ruleSet, catalogs) -> { valid, errors }`

- [ ] **Step 1: Write failing evaluator tests**

```js
import assert from "node:assert/strict";
import { evaluateRuleSet, nextQuestion, validateRuleSet } from "../src/case-intake-rules.js";

const ruleSet = {
  questions: [
    { key: "in_quebec", type: "yes_no", required: true, effects: { Yes: { document_ids: ["doc-caq"] } } },
    { key: "outside_canada", type: "yes_no", required: true, visibility_rule: { key: "in_quebec", value: "Yes" }, effects: { Yes: { information_field_keys: ["family.last_name"] } } }
  ]
};
const result = evaluateRuleSet(ruleSet, { base_document_ids: ["doc-passport"], base_information_field_keys: ["personal.last_name"] }, { in_quebec: "Yes", outside_canada: "Yes" });
assert.deepEqual(result.documentIds.sort(), ["doc-caq", "doc-passport"]);
assert.deepEqual(result.informationFieldKeys.sort(), ["family.last_name", "personal.last_name"]);
assert.equal(result.completed, true);
assert.equal(nextQuestion(ruleSet, { in_quebec: "No" }, "in_quebec"), null);
assert.equal(validateRuleSet(ruleSet, { documentIds: new Set(["doc-caq"]), informationFieldKeys: new Set(["family.last_name"]) }).valid, true);
```

- [ ] **Step 2: Run the test and confirm the module is missing**

Run: `node tests/case-intake-rules.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/case-intake-rules.js`.

- [ ] **Step 3: Implement visibility, deduplication, completion, and validation**

```js
export function conditionMatches(rule = {}, answers = {}) {
  if (!rule || !Object.keys(rule).length) return true;
  if (Array.isArray(rule.all)) return rule.all.every((item) => conditionMatches(item, answers));
  if (Array.isArray(rule.any)) return rule.any.some((item) => conditionMatches(item, answers));
  const actual = answers[rule.key];
  if (Array.isArray(rule.in)) return rule.in.includes(actual);
  if (Object.hasOwn(rule, "not")) return actual !== rule.not;
  return actual === rule.value;
}

export function visibleQuestions(ruleSet, answers = {}) {
  return [...(ruleSet.questions || [])]
    .filter((question) => question.is_active !== false && conditionMatches(question.visibility_rule, answers))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}
```

Implement `evaluateRuleSet` with `Set` instances for document and field keys, merge reasons per requirement, and only mark visible required questions as missing. Implement cycle/reference checks in `validateRuleSet`.

- [ ] **Step 4: Run unit tests**

Run: `node tests/case-intake-rules.mjs`

Expected: PASS and prints `Generic case intake rules passed.`

- [ ] **Step 5: Register the test and commit**

Add `node tests/case-intake-rules.mjs` to `npm test` and `npm run check`.

```bash
git add src/case-intake-rules.js tests/case-intake-rules.mjs package.json
git commit -m "feat: add generic case intake evaluator"
```

---

### Task 2: Three Case Type and Question Catalogs

**Files:**
- Create: `src/case-type-catalog.js`
- Modify: `src/caq-intake.js`
- Modify: `tests/case-intake-rules.mjs`

**Interfaces:**
- Consumes: `evaluateRuleSet` from Task 1.
- Produces: `CASE_TYPE_CODES`, `caseTypeCatalog(sections, documents)`, `decisionRuleCatalog()`.
- Produces: `fieldKeysForSourceRefs(sections, refs) -> string[]`, where a whole-Section reference such as `3` selects every enabled field whose source reference starts with `3.`.
- Produces: stable codes `caq`, `study_permit_post_secondary`, and `study_permit_k12`.

- [ ] **Step 1: Add failing catalog assertions for all confirmed branches**

```js
const postSecondary = decisionRuleCatalog().find((item) => item.case_type_code === "study_permit_post_secondary");
const postSecondaryType = caseTypeCatalog([], []).find((item) => item.code === "study_permit_post_secondary");
const postResult = evaluateRuleSet(postSecondary, postSecondaryType, {
  quebec_school: "Yes", pal_issued: "Yes", has_direct_relatives_canada: "Yes",
  relative_count: 2, medical_last_12_months: "Yes", current_status: "StudyPermit",
  study_change: "NewOrChanged", outside_canada: "Yes", tuition_paid: "Yes", funds_owner: "Father"
});
["doc-caq", "doc-pal", "doc-relative-canada-status", "doc-medical-receipt", "doc-study-permit", "doc-tuition-receipt", "doc-father-passport", "doc-bank-balance-proof"]
  .forEach((id) => assert(postResult.documentIds.includes(id), `Missing ${id}`));
assert(postResult.informationFieldKeys.some((key) => key.startsWith("family.")));
```

Also assert:
- work-permit property answers add no documents and navigation continues;
- spouse-study-permit options are absent;
- K-12 minor branches generate the confirmed parent/custodian materials;
- outside Canada adds Section 5 field keys;
- `2.1–2.2`, Section 3, and `4.2–4.3` fields are always selected for both new types.

- [ ] **Step 2: Run tests and confirm missing catalog exports**

Run: `node tests/case-intake-rules.mjs`

Expected: FAIL because `src/case-type-catalog.js` does not exist.

- [ ] **Step 3: Implement stable Case Type definitions**

```js
export const CASE_TYPE_CODES = Object.freeze({
  CAQ: "caq",
  POST_SECONDARY: "study_permit_post_secondary",
  K12: "study_permit_k12"
});

const STUDY_PERMIT_BASE_INFORMATION_REFS = ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "2.1", "2.2", "3", "4.2", "4.3"];
```

Map source references to real field keys from `src/information-sections.js`; do not expose workbook reference numbers to clients. Exact references such as `2.1` select that reference, while a whole-Section reference such as `3` selects all enabled `3.*` fields. Create independent ordered question arrays for each Case Type using shared finance-question factories where wording and effects are identical.

- [ ] **Step 4: Convert CAQ exports into a compatibility wrapper**

Keep `CAQ_INTAKE_FLOW`, `caqFundsThreshold`, and `evaluateCaqIntake` exported so current imports remain valid. Internally call the generic evaluator with the published CAQ rule catalog and preserve the existing return shape (`documentIds`, `informationRefs`, `reasons`, `requiredFundsCad`).

- [ ] **Step 5: Run all rule tests and commit**

Run: `npm test`

Expected: all CAQ regression and three-type rule tests pass.

```bash
git add src/case-type-catalog.js src/caq-intake.js tests/case-intake-rules.mjs
git commit -m "feat: define three case type rule catalogs"
```

---

### Task 3: Compatibility Workspace Migration and Seed

**Files:**
- Modify: `src/app.js`
- Modify: `seed/initial-workspace.json`
- Modify: `tests/seed-smoke.mjs`

**Interfaces:**
- Consumes: `caseTypeCatalog` and `decisionRuleCatalog` from Task 2.
- Produces compatibility collections `decisionRuleSets` and `decisionQuestions`.
- Preserves legacy `caqQuestions` only as a one-time migration source.

- [ ] **Step 1: Add failing seed smoke assertions**

```js
assert.deepEqual(
  result.body.workspace.caseTypes.map((item) => item.code).sort(),
  ["caq", "study_permit_k12", "study_permit_post_secondary"]
);
assert.equal(result.body.workspace.decisionRuleSets.filter((item) => item.is_published).length, 3);
assert(result.body.workspace.documentTemplates.some((item) => item.code === "study_permit_bank_balance_proof"));
```

Also assert each rule set has questions and every referenced document/field exists.

- [ ] **Step 2: Run the seed smoke test and verify failure**

Run: `node tests/seed-smoke.mjs`

Expected: FAIL because the workspace contains only CAQ and `caqQuestions`.

- [ ] **Step 3: Implement non-destructive workspace migration**

Update `normalizeWorkspace(existingDb)` to:
- create missing `decisionRuleSets`/`decisionQuestions` collections;
- translate legacy CAQ questions only when no CAQ published rule set exists;
- insert the two new Case Types and missing bank-balance document template;
- never replace Case Type configuration edited by staff;
- never recalculate existing Case requirements;
- add missing rule snapshots only to newly created Cases.

Use code-based lookup rather than array position or hard-coded `ct-caq` selection.

- [ ] **Step 4: Regenerate the sanitized initial seed through the existing script**

Run: `node scripts/create-sanitized-seed.mjs`

Expected: `seed/initial-workspace.json` contains no real client data, three Case Types, three published rule sets, and shared document templates.

- [ ] **Step 5: Run seed and syntax checks, then commit**

Run: `npm run check && node tests/seed-smoke.mjs`

```bash
git add src/app.js seed/initial-workspace.json tests/seed-smoke.mjs
git commit -m "feat: seed three configurable case types"
```

---

### Task 4: Generic Consultant Case Wizard

**Files:**
- Modify: `src/app.js`
- Modify: `src/styles.css`
- Create: `tests/case-wizard-state.mjs`
- Modify: `package.json`

**Interfaces:**
- Consumes: `visibleQuestions`, `nextQuestion`, and `evaluateRuleSet` from Task 1.
- Produces: `buildCaseWizardState(caseTypeCode, answers, currentKey)` pure helper.
- Produces: submitted `intake_answers`, `decision_rule_set_id`, and `decision_rule_snapshot`.

- [ ] **Step 1: Write failing wizard-state tests**

```js
const state = buildCaseWizardState("study_permit_post_secondary", { current_status: "WorkPermit", owns_property: "No" }, "owns_property");
assert.notEqual(state.nextQuestion?.key, "spouse_study_permit");
assert.equal(state.summary.documentIds.includes("doc-property-proof"), false);
```

Test forward/back navigation, conditional question removal when an earlier answer changes, and completion only after all visible required questions are answered.

- [ ] **Step 2: Run the test and confirm missing helper**

Run: `node tests/case-wizard-state.mjs`

Expected: FAIL because `buildCaseWizardState` is not exported.

- [ ] **Step 3: Replace CAQ-only state and rendering**

Change `state.caqIntakeAnswers`, `state.selectedCaqQuestionId`, and `data-caq-*` names to neutral equivalents. Render:
- Case Type selector with three Chinese labels;
- one applicable consultant question at a time;
- Back/Next controls;
- answer summary;
- generated information and categorized document checklist;
- manual add/remove and source override controls.

Do not show English descriptions or technical keys.

- [ ] **Step 4: Save immutable Case snapshots**

At create time store:

```js
caseItem.intake_answers = structuredClone(answers);
caseItem.decision_rule_set_id = ruleSet.id;
caseItem.decision_rule_snapshot = structuredClone(ruleSet);
caseItem.generated_information_field_keys = [...recommendation.informationFieldKeys];
caseItem.generated_document_ids = [...recommendation.documentIds];
```

Build the final task rows from the staff-adjusted selections, not by recalculating after Case creation.

- [ ] **Step 5: Add compact responsive styles and run tests**

Keep question content below `32px`, body controls at `16px`, cards at `8px` radius or less, and ensure mobile controls stack without horizontal overflow.

Run: `npm test`

- [ ] **Step 6: Commit**

```bash
git add src/app.js src/styles.css tests/case-wizard-state.mjs package.json
git commit -m "feat: add generic three-type case wizard"
```

---

### Task 5: Generic Case Flow Configuration UI

**Files:**
- Modify: `src/app.js`
- Modify: `src/styles.css`
- Create: `tests/rule-admin.mjs`
- Modify: `package.json`

**Interfaces:**
- Consumes: `validateRuleSet` from Task 1.
- Produces: Case Type-scoped draft editing operations `createRuleDraft`, `saveDecisionQuestion`, `moveDecisionQuestion`, `publishRuleDraft`.

- [ ] **Step 1: Write failing configuration tests**

```js
const draft = createRuleDraft(publishedRuleSet);
assert.equal(draft.is_published, false);
assert.equal(draft.version, publishedRuleSet.version + 1);
const reordered = moveDecisionQuestion(draft.questions, draft.questions[2].id, -1);
assert.equal(reordered[1].id, draft.questions[2].id);
assert.throws(() => publishRuleDraft({ ...draft, questions: [{ key: "a", visibility_rule: { key: "missing", value: "Yes" } }] }), /不存在/);
```

- [ ] **Step 2: Run test and confirm missing operations**

Run: `node tests/rule-admin.mjs`

Expected: FAIL due to missing exports.

- [ ] **Step 3: Replace “CAQ 配置” with “Case 流程配置”**

The staff flow must:
1. select one of the three Case Types;
2. select one question instead of rendering all questions;
3. add/edit/delete/enable/disable/reorder questions;
4. define visibility by another question and answer;
5. select document effects by document category;
6. select information effects by information category and Section;
7. edit base information, base documents, and complete material library;
8. validate and publish an immutable numbered version.

- [ ] **Step 4: Implement draft/publish safeguards**

Block publication when `validateRuleSet` returns errors. Show each Chinese error beside the publish button. Existing published objects remain read-only; edits always clone to a draft.

- [ ] **Step 5: Run tests and commit**

Run: `npm test`

```bash
git add src/app.js src/styles.css tests/rule-admin.mjs package.json
git commit -m "feat: configure rules by case type"
```

---

### Task 6: Client Information and Document Task Integrity

**Files:**
- Modify: `src/app.js`
- Create: `tests/case-task-generation.mjs`
- Modify: `package.json`

**Interfaces:**
- Consumes Case snapshot fields from Task 4.
- Produces: `buildCaseTasks(caseType, recommendation, manualSelection)`.
- Guarantees: one information field and one document requirement per stable key/template.

- [ ] **Step 1: Write failing task-generation tests**

```js
const tasks = buildCaseTasks(caseType, {
  informationFieldKeys: ["family.last_name", "family.last_name"],
  documentIds: ["doc-passport", "doc-passport"]
}, { enabledInformationFieldKeys: ["family.last_name"], enabledDocumentIds: ["doc-passport"] });
assert.deepEqual(tasks.informationFieldKeys, ["family.last_name"]);
assert.deepEqual(tasks.documentIds, ["doc-passport"]);
```

Also test that consultant intake keys never appear in Portal forms, outside-Canada adds family fields, and replacing a file leaves one current client-visible attachment.

- [ ] **Step 2: Run test and verify failure**

Run: `node tests/case-task-generation.mjs`

Expected: FAIL because the helper is missing.

- [ ] **Step 3: Implement snapshot-driven Portal task generation**

Build Portal Sections from `generated_information_field_keys` and the Case's final enabled field keys. Hide empty Sections. Build document rows from final requirement records and group them by shared category. Never reevaluate the global rule set while rendering an existing Case.

- [ ] **Step 4: Preserve upload replacement behavior**

Keep one current file per requirement, replace the current pointer on re-upload, remove V1/V2 labels from client UI, and preserve replacement events in audit data.

- [ ] **Step 5: Run tests and commit**

Run: `npm test`

```bash
git add src/app.js tests/case-task-generation.mjs package.json
git commit -m "fix: generate deduplicated snapshot case tasks"
```

---

### Task 7: Django Rule Service, Publication, and Admin

**Files:**
- Modify: `backend/cases/models.py`
- Modify: `backend/cases/admin.py`
- Create: `backend/cases/services/__init__.py`
- Create: `backend/cases/services/decision_rules.py`
- Create: `backend/cases/tests/test_decision_rules.py`
- Create: `backend/cases/migrations/0002_three_case_type_rules.py`

**Interfaces:**
- Produces: `validate_rule_set(rule_set) -> list[str]`
- Produces: `evaluate_rule_set(rule_set, answers) -> DecisionResult`
- Produces: `publish_rule_set(rule_set, actor) -> DecisionRuleSet`
- Produces immutable published rule versions and `AuditLog` publication records.

- [ ] **Step 1: Write failing Django service tests**

```python
class DecisionRulePublicationTests(TestCase):
    def test_published_version_cannot_be_edited(self):
        rule_set = self.make_rule_set(is_published=True)
        rule_set.name = "changed"
        with self.assertRaises(ValidationError):
            rule_set.save()

    def test_duplicate_document_effects_are_deduplicated(self):
        result = evaluate_rule_set(self.make_rule_set_with_duplicate_effects(), {"quebec_school": "Yes"})
        self.assertEqual(result.document_codes, ["caq"])
```

Add tests for tenant ownership, circular dependencies, missing documents/fields, invalid options, audit logging, and old Case snapshot stability.

- [ ] **Step 2: Run tests and verify service import failure**

Run: `cd backend && python manage.py test cases.tests.test_decision_rules`

Expected: FAIL because `cases.services.decision_rules` does not exist.

- [ ] **Step 3: Implement neutral model terminology and service**

Change verbose names from `CAQ 判断流程版本/问题` to `Case 判断流程版本/问题`. Use `document_effects` JSON with this normalized shape:

```python
{
    "Yes": {
        "document_codes": ["caq"],
        "information_field_keys": ["family.last_name"],
        "reason": "申请魁省院校"
    }
}
```

Use `transaction.atomic()` for publication, clone drafts into a new version, set `published_at`, and create `AuditLog` entries.

- [ ] **Step 4: Add Case Type-scoped Django admin actions**

Provide filters for tenant, Case Type, published status, and enabled status. Add “创建下一版本草稿” and “验证并发布所选草稿” actions. Published questions are read-only.

- [ ] **Step 5: Create and verify migration**

Run: `cd backend && python manage.py makemigrations --check`

Expected: no missing migrations after `0002_three_case_type_rules.py` is added.

- [ ] **Step 6: Run Django tests and commit**

Run: `cd backend && python manage.py check && python manage.py test`

```bash
git add backend/cases/models.py backend/cases/admin.py backend/cases/services backend/cases/tests/test_decision_rules.py backend/cases/migrations/0002_three_case_type_rules.py
git commit -m "feat: add django decision rule publication service"
```

---

### Task 8: Idempotent Django Catalog Seed

**Files:**
- Create: `backend/cases/management/__init__.py`
- Create: `backend/cases/management/commands/__init__.py`
- Create: `backend/cases/management/commands/seed_case_types.py`
- Create: `backend/cases/tests/test_seed_case_types.py`
- Create: `backend/cases/fixtures/three_case_types.json`

**Interfaces:**
- Produces management command `python manage.py seed_case_types --tenant <slug>`.
- Consumes stable Case Type, document, Section, field, and rule codes from the compatibility catalog.

- [ ] **Step 1: Write failing idempotency test**

```python
call_command("seed_case_types", tenant="test-company")
call_command("seed_case_types", tenant="test-company")
self.assertEqual(CaseType.objects.filter(tenant=self.tenant).count(), 3)
self.assertEqual(DecisionRuleSet.objects.filter(tenant=self.tenant, is_published=True).count(), 3)
```

Assert all effects resolve to tenant-owned documents and fields.

- [ ] **Step 2: Run test and verify missing command**

Run: `cd backend && python manage.py test cases.tests.test_seed_case_types`

Expected: FAIL with `Unknown command: seed_case_types`.

- [ ] **Step 3: Implement code-based upsert import**

Use `update_or_create` for unpublished configuration and `get_or_create` for published version numbers. Refuse to overwrite an existing published rule set with different content; print a Chinese error directing staff to publish a new version.

- [ ] **Step 4: Run seed tests twice and commit**

Run: `cd backend && python manage.py test cases.tests.test_seed_case_types`

```bash
git add backend/cases/management backend/cases/fixtures/three_case_types.json backend/cases/tests/test_seed_case_types.py
git commit -m "feat: seed three django case type catalogs"
```

---

### Task 9: End-to-End Acceptance and Delivery Notes

**Files:**
- Create: `docs/acceptance-three-case-types.md`
- Modify: `README.md`
- Modify: `DELIVERY_README_CN.md`

**Interfaces:**
- Documents exact staff and client acceptance paths.
- Does not switch production traffic to Django.

- [ ] **Step 1: Write the acceptance matrix**

Include one table row per branch with columns: Case Type, answers, expected information categories, expected material codes, expected next question, and Portal verification. Include at minimum:
- CAQ initial and renewal;
- Post-secondary work permit/property/no effect;
- Post-secondary study permit/new school/outside Canada;
- K-12 minor/one parent;
- K-12 minor/Canadian custodian;
- shared finance father/mother/other;
- hidden spouse-study-permit branch.

- [ ] **Step 2: Run automated verification**

Run: `npm test`

Run: `cd backend && python manage.py check && python manage.py test`

Expected: all commands pass without warnings introduced by this feature.

- [ ] **Step 3: Start the compatibility application**

Run: `npm start`

Expected: server reports a local URL and `/api/health` returns HTTP 200.

- [ ] **Step 4: Exercise desktop and mobile flows in the browser**

At desktop `1440x900` and mobile `390x844`:
- sign in as staff;
- create each of the three Case Types from a test client;
- complete conditional questions;
- manually add/remove one information item and one material;
- create the Case and open its Portal;
- confirm no consultant intake question is repeated;
- upload by drag/drop and replace the same material;
- confirm no duplicate upload row appears;
- edit a draft question and publish a new version;
- confirm an old Case snapshot is unchanged.

Capture screenshots for the Case Type selector, question wizard, final checklist, and client Portal.

- [ ] **Step 5: Update delivery documentation**

State clearly that the active compatibility service now supports three Case Types, Django remains the migration target, and the spouse-study-permit flow, Google Drive, and AI review remain out of scope.

- [ ] **Step 6: Commit**

```bash
git add docs/acceptance-three-case-types.md README.md DELIVERY_README_CN.md
git commit -m "docs: add three case type acceptance guide"
```

---

## Final Verification

- [ ] Run `npm test`.
- [ ] Run `cd backend && python manage.py makemigrations --check`.
- [ ] Run `cd backend && python manage.py check`.
- [ ] Run `cd backend && python manage.py test`.
- [ ] Confirm `git diff --check` reports no whitespace errors.
- [ ] Confirm all three Case Types appear in the staff Case Type selector.
- [ ] Confirm all three published rule sets validate.
- [ ] Confirm existing CAQ Cases retain their saved checklist.
- [ ] Confirm no spouse-study-permit option is visible.
- [ ] Confirm document requirements and client information fields are deduplicated.
- [ ] Confirm desktop/mobile screenshots show no overflow or overlapping controls.
