import assert from "node:assert/strict";

import { buildCaseTasks, replaceCurrentRequirementFile } from "../src/case-task-generation.js";

const tasks = buildCaseTasks({
  information_field_keys: ["personal.last_name", "family.last_name", "family.last_name"],
  document_ids: ["doc-passport", "doc-photo", "doc-passport"]
}, {
  informationFieldKeys: ["family.last_name", "consultant.intake", "family.last_name"],
  documentIds: ["doc-passport", "doc-passport"]
}, {
  enabledInformationFieldKeys: ["family.last_name", "consultant.intake", "family.last_name"],
  enabledDocumentIds: ["doc-passport", "doc-passport"]
}, {
  excludedInformationKeys: new Set(["consultant.intake"])
});

assert.deepEqual(tasks.informationFieldKeys, ["family.last_name"]);
assert.deepEqual(tasks.documentIds, ["doc-passport"]);
assert.deepEqual(tasks.generatedInformationFieldKeys, ["family.last_name"]);
assert.deepEqual(tasks.generatedDocumentIds, ["doc-passport"]);

const existingFiles = [
  { id: "old-current", requirement_id: "req-1" },
  { id: "shared-approved", requirement_id: "req-1" },
  { id: "other", requirement_id: "req-2" }
];
const replacement = replaceCurrentRequirementFile(existingFiles, "req-1", { id: "new-current", requirement_id: "req-1" }, new Set(["shared-approved"]));
assert.deepEqual(replacement.map((item) => item.id), ["shared-approved", "other", "new-current"]);

console.log("Snapshot case task generation passed.");
