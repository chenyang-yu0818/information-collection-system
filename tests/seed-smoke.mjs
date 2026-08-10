import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const port = 4188;
const origin = `http://127.0.0.1:${port}`;
const dataDirectory = mkdtempSync(join(tmpdir(), "ics-seed-test-"));
const server = spawn(process.execPath, ["server.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dataDirectory,
    INITIAL_WORKSPACE_FILE: resolve("seed/initial-workspace.json")
  },
  stdio: ["ignore", "pipe", "pipe"]
});

let cookie = "";

async function request(path, options = {}) {
  const response = await fetch(`${origin}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {})
    }
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";", 1)[0];
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolveWait) => setTimeout(resolveWait, 50));
    }
  }
  throw new Error("Seed test server did not start.");
}

try {
  await waitForServer();
  let result = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "admin@example.com", password: "Admin@2026" })
  });
  assert.equal(result.response.status, 200);

  result = await request("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ current_password: "Admin@2026", new_password: "Admin@SeedTest1!", confirm_password: "Admin@SeedTest1!" })
  });
  assert.equal(result.response.status, 200);

  result = await request("/api/workspace");
  assert.equal(result.response.status, 200);
  assert.equal(result.body.data.customers.length, 0);
  assert.equal(result.body.data.cases.length, 0);
  assert.ok(result.body.data.sections.length >= 10);
  assert.deepEqual(
    result.body.data.caseTypes.map((item) => item.code).sort(),
    ["caq", "study_permit_k12", "study_permit_post_secondary"]
  );
  assert.ok(result.body.data.caseTypes.every((item) => item.intake_flow === "decision-rules"));
  assert.ok(result.body.data.caseTypes.every((item) => item.section_ids.length > 0));
  assert.equal(result.body.data.decisionRuleSets.filter((item) => item.is_published).length, 3);
  assert.ok(result.body.data.decisionQuestions.length > 20);

  const documentIds = new Set(result.body.data.documentTemplates.map((item) => item.id));
  const informationFieldKeys = new Set(result.body.data.sections.flatMap((section) => section.fields || []).map((field) => field.field_key));
  const questionIds = result.body.data.decisionQuestions.map((item) => item.id);
  assert.equal(new Set(questionIds).size, questionIds.length, "Decision question IDs must be unique across rule sets.");
  for (const ruleSet of result.body.data.decisionRuleSets) {
    const questions = result.body.data.decisionQuestions.filter((item) => item.rule_set_id === ruleSet.id);
    assert.ok(questions.length, `${ruleSet.id} must have questions.`);
    const generatedInformationKeys = questions
      .flatMap((question) => Object.values(question.effects || {}))
      .flatMap((effect) => effect.information_field_keys || []);
    assert.ok(generatedInformationKeys.length, `${ruleSet.id} must generate information fields.`);
    for (const question of questions) {
      for (const effect of Object.values(question.effects || {})) {
        for (const documentId of effect.document_ids || []) assert.ok(documentIds.has(documentId), `Missing document ${documentId}`);
        for (const fieldKey of effect.information_field_keys || []) assert.ok(informationFieldKeys.has(fieldKey), `Missing information field ${fieldKey}`);
      }
    }
  }
  ["doc-pal", "doc-national-id-translation", "doc-study-permit-bank-balance-proof"]
    .forEach((id) => assert.ok(documentIds.has(id), `Missing document template ${id}`));
  assert.equal(result.body.data.contentAssets.length, 0);
  assert.ok(result.body.data.documentTemplates.length >= 40);
  assert.ok(result.body.data.documentTemplates.every((documentItem) => documentItem.category_zh));

  console.log("Sanitized three-case-type first-deployment workspace smoke test passed.");
} finally {
  server.kill("SIGTERM");
  rmSync(dataDirectory, { recursive: true, force: true });
}
