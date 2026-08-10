import assert from "node:assert/strict";

import {
  conditionMatches,
  evaluateRuleSet,
  nextQuestion,
  validateRuleSet,
  visibleQuestions
} from "../src/case-intake-rules.js";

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

console.log("Generic case intake rules passed.");
