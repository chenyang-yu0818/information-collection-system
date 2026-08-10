import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 4187;
const origin = `http://127.0.0.1:${port}`;
const authDirectory = mkdtempSync(join(tmpdir(), "ics-auth-test-"));
const server = spawn(process.execPath, ["server.mjs"], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port), AUTH_DATA_DIR: authDirectory },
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
      const result = await fetch(`${origin}/api/auth/session`);
      if (result.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error("Test server did not start.");
}

try {
  await waitForServer();

  let result = await request("/api/auth/session");
  assert.equal(result.body.authenticated, false);

  result = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "admin@example.com", password: "Admin@2026" })
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.user.role, "admin");
  assert.equal(result.body.user.must_change_password, true);
  assert.ok(cookie.includes("ics_staff_session="));

  result = await request("/api/staff-users");
  assert.equal(result.response.status, 403);
  assert.equal(result.body.code, "PASSWORD_CHANGE_REQUIRED");

  result = await request("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ current_password: "Admin@2026", new_password: "Admin@Test2026!", confirm_password: "Admin@Test2026!" })
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.user.must_change_password, false);

  result = await request("/api/staff-users");
  assert.equal(result.response.status, 200);
  assert.equal(result.body.users.length, 3);
  assert.equal("password_hash" in result.body.users[0], false);

  const now = new Date().toISOString();
  const workspace = {
    users: [],
    customers: [
      { id: "customer-1", customer_code: "C-001", display_name: "Portal Client", email: "portal@example.com", created_by: "u-consultant" },
      { id: "customer-2", customer_code: "C-002", display_name: "Manager Client", email: "manager@example.com", created_by: "u-manager" }
    ],
    caseTypes: [{ id: "type-1", code: "TEST", title_en: "Test Case", section_ids: [], document_ids: ["doc-1"], is_active: true }],
    sections: [],
    documentTemplates: [{ id: "doc-1", code: "PASSPORT", title_en: "Passport", allowed_file_types: ["pdf"], max_file_size_mb: 2, is_active: true }],
    guides: [],
    samples: [],
    contentAssets: [],
    caqQuestions: [],
    cases: [
      { id: "case-1", case_number: "CASE-1", customer_id: "customer-1", case_type_id: "type-1", assigned_consultant_id: "u-consultant", portal_token: "portal-test-token", portal_enabled: true, status: "Waiting for Documents", created_at: now, updated_at: now },
      { id: "case-2", case_number: "CASE-2", customer_id: "customer-2", case_type_id: "type-1", assigned_consultant_id: "u-manager", portal_token: "manager-test-token", portal_enabled: true, status: "Created", created_at: now, updated_at: now }
    ],
    caseInformationStatuses: [],
    informationSnapshots: [],
    documentRequirements: [{ id: "req-1", case_id: "case-1", document_template_id: "doc-1", source: "client", status: "Not Completed", final_file_version_id: null }],
    fileVersions: [],
    reminderRules: [],
    reminders: [],
    timelineEvents: [],
    auditLogs: [],
    settings: { company_name: "Test Workspace", portal_name: "Test Portal" }
  };

  result = await request("/api/workspace/bootstrap", {
    method: "POST",
    body: JSON.stringify({ data: workspace })
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.body.revision, 1);

  result = await request("/api/workspace");
  assert.equal(result.response.status, 200);
  assert.equal(result.body.data.cases.length, 2);

  const sampleContents = Buffer.from("sample-image-bytes");
  result = await request("/api/content-assets", {
    method: "POST",
    body: sampleContents,
    headers: {
      "Content-Type": "image/png",
      "X-Original-Filename": encodeURIComponent("passport-sample.png"),
      "X-Sample-Type": encodeURIComponent("image")
    }
  });
  assert.equal(result.response.status, 201);
  const contentAsset = result.body.asset;
  result = await request("/api/workspace", {
    method: "PATCH",
    body: JSON.stringify({ patch: { collections: { contentAssets: { upsert: [contentAsset], delete: [] } }, additional: {} } })
  });
  assert.equal(result.response.status, 200);
  let sampleDownload = await fetch(`${origin}/api/content-assets/${encodeURIComponent(contentAsset.id)}`, { headers: { Cookie: cookie } });
  assert.equal(sampleDownload.status, 200);
  assert.deepEqual(Buffer.from(await sampleDownload.arrayBuffer()), sampleContents);

  let portalResult = await request("/api/portal/portal-test-token/state");
  assert.equal(portalResult.response.status, 200);
  assert.equal(portalResult.body.data.cases.length, 1);
  assert.equal(portalResult.body.data.customers[0].id, "customer-1");
  sampleDownload = await fetch(`${origin}/api/content-assets/${encodeURIComponent(contentAsset.id)}?portal_token=portal-test-token`);
  assert.equal(sampleDownload.status, 200);

  const pdfContents = Buffer.from("%PDF-1.4\nInformation Collection System test file\n");
  result = await request("/api/portal/portal-test-token/files", {
    method: "POST",
    body: pdfContents,
    headers: {
      "Content-Type": "application/pdf",
      "X-Case-Id": encodeURIComponent("case-1"),
      "X-Requirement-Id": encodeURIComponent("req-1"),
      "X-Document-Template-Id": encodeURIComponent("doc-1"),
      "X-Original-Filename": encodeURIComponent("passport.pdf"),
      "X-Normalized-Filename": encodeURIComponent("C-001_Passport.pdf")
    }
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.body.file.storage_provider, "server");
  const uploadedFile = result.body.file;

  const portalData = portalResult.body.data;
  portalData.fileVersions.push(uploadedFile);
  portalData.documentRequirements[0].final_file_version_id = uploadedFile.id;
  portalData.documentRequirements[0].status = "Uploaded";
  portalResult = await request("/api/portal/portal-test-token/state", {
    method: "PUT",
    body: JSON.stringify({ data: portalData, revision: portalResult.body.revision })
  });
  assert.equal(portalResult.response.status, 200);
  assert.equal(portalResult.body.data.documentRequirements[0].status, "Uploaded");

  result = await request("/api/workspace", {
    method: "PATCH",
    body: JSON.stringify({ patch: { collections: {}, additional: {}, settings: { company_name: "Test Workspace", portal_name: "Test Portal", support_email: "support@example.com" } } })
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.data.settings.support_email, "support@example.com");
  assert.equal(result.body.data.documentRequirements[0].status, "Uploaded");

  let download = await fetch(`${origin}/api/portal/portal-test-token/files/${encodeURIComponent(uploadedFile.id)}`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfContents);

  download = await fetch(`${origin}/api/files/${encodeURIComponent(uploadedFile.id)}`, { headers: { Cookie: cookie } });
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfContents);

  const replacementContents = Buffer.from("%PDF-1.4\nReplacement current file\n");
  result = await request("/api/portal/portal-test-token/files", {
    method: "POST",
    body: replacementContents,
    headers: {
      "Content-Type": "application/pdf",
      "X-Case-Id": encodeURIComponent("case-1"),
      "X-Requirement-Id": encodeURIComponent("req-1"),
      "X-Document-Template-Id": encodeURIComponent("doc-1"),
      "X-Original-Filename": encodeURIComponent("passport-replacement.pdf"),
      "X-Normalized-Filename": encodeURIComponent("C-001_Passport.pdf")
    }
  });
  assert.equal(result.response.status, 201);
  const replacementFile = result.body.file;
  const replacementPortalData = portalResult.body.data;
  replacementPortalData.fileVersions = replacementPortalData.fileVersions.filter((item) => item.id !== uploadedFile.id);
  replacementPortalData.fileVersions.push(replacementFile);
  replacementPortalData.documentRequirements[0].final_file_version_id = replacementFile.id;
  portalResult = await request("/api/portal/portal-test-token/state", {
    method: "PUT",
    body: JSON.stringify({ data: replacementPortalData, revision: portalResult.body.revision })
  });
  assert.equal(portalResult.response.status, 200);
  assert.equal((await fetch(`${origin}/api/portal/portal-test-token/files/${encodeURIComponent(uploadedFile.id)}`)).status, 404);
  download = await fetch(`${origin}/api/portal/portal-test-token/files/${encodeURIComponent(replacementFile.id)}`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), replacementContents);

  result = await request("/api/staff-users", {
    method: "POST",
    body: JSON.stringify({ name: "Test Consultant", email: "test.consultant@example.com", role: "consultant", temporary_password: "Consultant@Test1!" })
  });
  assert.equal(result.response.status, 201);
  const testUserId = result.body.user.id;

  result = await request(`/api/staff-users/${encodeURIComponent(testUserId)}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "Test Consultant", email: "test.consultant@example.com", role: "consultant", is_active: false })
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.user.is_active, false);

  result = await request("/api/auth/logout", { method: "POST" });
  assert.equal(result.response.status, 200);

  result = await request("/api/staff-users");
  assert.equal(result.response.status, 401);

  const protectedFile = await fetch(`${origin}/data/staff-auth.json`);
  assert.equal(protectedFile.status, 404);

  cookie = "";
  result = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "emily@example.com", password: "Consultant@2026" })
  });
  assert.equal(result.response.status, 200);
  result = await request("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ current_password: "Consultant@2026", new_password: "Consultant@Test2026!", confirm_password: "Consultant@Test2026!" })
  });
  assert.equal(result.response.status, 200);
  result = await request("/api/workspace");
  assert.equal(result.response.status, 200);
  assert.equal(result.body.scope, "consultant");
  assert.deepEqual(result.body.data.cases.map((item) => item.id), ["case-1"]);
  assert.deepEqual(result.body.data.customers.map((item) => item.id), ["customer-1"]);

  console.log("Authentication, shared workspace, portal upload, and permission smoke test passed.");
} finally {
  server.kill("SIGTERM");
  rmSync(authDirectory, { recursive: true, force: true });
}
