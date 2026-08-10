import assert from "node:assert/strict";

import {
  createRuleDraft,
  moveDecisionQuestion,
  publishRuleDraft,
  saveDecisionQuestion
} from "../src/rule-admin.js";

const published = {
  id: "rules-caq-v1",
  case_type_code: "caq",
  version: 1,
  is_published: true,
  questions: [
    { id: "q-a", key: "a", title_zh: "问题 A", type: "yes_no", sort_order: 1, effects: {} },
    { id: "q-b", key: "b", title_zh: "问题 B", type: "yes_no", sort_order: 2, effects: {} },
    { id: "q-c", key: "c", title_zh: "问题 C", type: "yes_no", sort_order: 3, effects: {} }
  ]
};

const draft = createRuleDraft(published);
assert.equal(draft.is_published, false);
assert.equal(draft.version, 2);
assert.equal(draft.questions.length, 3);
assert.notEqual(draft.questions[0].id, published.questions[0].id);

const reordered = moveDecisionQuestion(draft.questions, draft.questions[2].id, -1);
assert.equal(reordered[1].key, "c");
assert.deepEqual(reordered.map((item) => item.sort_order), [1, 2, 3]);

const saved = saveDecisionQuestion(reordered, { ...reordered[1], title_zh: "更新后的问题 C" });
assert.equal(saved[1].title_zh, "更新后的问题 C");
assert.equal(reordered[1].title_zh, "问题 C");

assert.throws(() => publishRuleDraft({
  ...draft,
  questions: [{ key: "a", visibility_rule: { key: "missing", value: "Yes" }, effects: {} }]
}), /不存在/);

const released = publishRuleDraft(draft);
assert.equal(released.is_published, true);
assert.ok(released.published_at);

console.log("Decision rule admin operations passed.");
