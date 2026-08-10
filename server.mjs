import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { basename, extname, join, normalize } from "node:path";
import { createStorage } from "./storage.mjs";

const root = process.cwd();
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const storage = createStorage({ root });
await storage.initialize();
const uploadDirectory = normalize(process.env.UPLOAD_DIR || join(storage.dataDirectory, "uploads"));
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 30 * 1024 * 1024);
await mkdir(uploadDirectory, { recursive: true, mode: 0o700 });
const sessionCookie = "ics_staff_session";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function passwordRecord(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return { password_salt: salt, password_hash: hash };
}

function verifyPassword(password, user) {
  if (!user?.password_salt || !user?.password_hash) return false;
  const stored = Buffer.from(user.password_hash, "hex");
  const candidate = scryptSync(password, user.password_salt, stored.length);
  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

function validatePassword(password) {
  if (String(password || "").length < 10) return "Password must contain at least 10 characters.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return "Password must contain upper- and lower-case letters.";
  if (!/\d/.test(password)) return "Password must contain a number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must contain a special character.";
  return "";
}

function seedUser(id, name, email, role, password) {
  const now = new Date().toISOString();
  return {
    id,
    name,
    email: email.toLowerCase(),
    role,
    is_active: true,
    must_change_password: true,
    last_login_at: null,
    created_at: now,
    updated_at: now,
    ...passwordRecord(password)
  };
}

function createInitialAuthStore() {
  return {
    users: [
      seedUser("u-admin", "系统管理员", "admin@example.com", "admin", process.env.BOOTSTRAP_ADMIN_PASSWORD || "Admin@2026"),
      seedUser("u-manager", "案件经理", "manager@example.com", "manager", process.env.BOOTSTRAP_MANAGER_PASSWORD || "Manager@2026"),
      seedUser("u-consultant", "Emily 顾问", "emily@example.com", "consultant", process.env.BOOTSTRAP_CONSULTANT_PASSWORD || "Consultant@2026")
    ],
    audit: []
  };
}

const storedAuth = await storage.get("staff-auth");
let authStore = storedAuth?.data || createInitialAuthStore();
if (!storedAuth) await storage.put("staff-auth", authStore, 0);
if (storedAuth) {
  const defaultNames = new Map([
    ["System Administrator", "系统管理员"],
    ["Case Manager", "案件经理"],
    ["Emily Consultant", "Emily 顾问"]
  ]);
  let changed = false;
  for (const user of authStore.users || []) {
    if (!defaultNames.has(user.name)) continue;
    user.name = defaultNames.get(user.name);
    user.updated_at = new Date().toISOString();
    changed = true;
  }
  if (changed) await storage.put("staff-auth", authStore);
}

const initialWorkspaceFile = String(process.env.INITIAL_WORKSPACE_FILE || "").trim();

async function saveAuthStore() {
  await storage.put("staff-auth", authStore);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    is_active: user.is_active,
    must_change_password: user.must_change_password,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    updated_at: user.updated_at
  };
}

function audit(action, actorId, targetId, summary) {
  authStore.audit = authStore.audit || [];
  authStore.audit.unshift({ id: randomUUID(), action, actor_id: actorId || null, target_id: targetId || null, summary, created_at: new Date().toISOString() });
  authStore.audit = authStore.audit.slice(0, 300);
}

function parseCookies(request) {
  return Object.fromEntries(String(request.headers.cookie || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf("=");
    return index === -1 ? [part, ""] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
  }));
}

function sessionForRequest(request) {
  const token = parseCookies(request)[sessionCookie];
  const session = token ? sessions.get(token) : null;
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = authStore.users.find((item) => item.id === session.user_id && item.is_active);
  if (!user) {
    sessions.delete(token);
    return null;
  }
  return { token, session, user };
}

function sessionCookieValue(request, token, maxAgeSeconds = Math.floor(sessionDurationMs / 1000)) {
  const forwardedProtocol = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = request.socket.encrypted || forwardedProtocol === "https";
  return `${sessionCookie}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  response.end(JSON.stringify(body));
}

function readJson(request, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) reject(new Error("Request body is too large."));
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    request.on("error", reject);
  });
}

function readBinary(request, maxBytes) {
  return new Promise((resolve, reject) => {
    const declaredLength = Number(request.headers["content-length"] || 0);
    if (declaredLength > maxBytes) {
      reject(Object.assign(new Error("File is larger than the allowed limit."), { status: 413 }));
      request.resume();
      return;
    }
    const chunks = [];
    let size = 0;
    let exceeded = false;
    request.on("data", (chunk) => {
      if (exceeded) return;
      size += chunk.length;
      if (size > maxBytes) {
        exceeded = true;
        reject(Object.assign(new Error("File is larger than the allowed limit."), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (!exceeded) resolve(Buffer.concat(chunks));
    });
    request.on("error", reject);
  });
}

function decodedHeader(request, name) {
  const value = String(request.headers[name] || "");
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function safeDisplayFilename(value, fallback = "document") {
  return basename(String(value || fallback).replace(/[\u0000-\u001f\u007f]/g, "")).slice(0, 180) || fallback;
}

function uploadLimitFor(documentTemplate) {
  const configured = Number(documentTemplate?.max_file_size_mb || 25) * 1024 * 1024;
  return Math.min(maxUploadBytes, configured);
}

function validateServerUpload(filename, documentTemplate) {
  const extension = extname(filename).slice(1).toLowerCase();
  const allowed = (documentTemplate?.allowed_file_types || ["pdf", "jpg", "jpeg", "png", "heic", "doc", "docx", "xls", "xlsx", "txt", "csv"])
    .map((item) => String(item).toLowerCase());
  if (!extension || !allowed.includes(extension)) return `File type .${extension || "unknown"} is not allowed. Accepted: ${allowed.join(", ")}.`;
  return "";
}

function expiryDate(validityDays) {
  if (!Number(validityDays)) return "";
  const date = new Date();
  date.setDate(date.getDate() + Number(validityDays));
  return date.toISOString().slice(0, 10);
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function invalidateUserSessions(userId) {
  for (const [token, session] of sessions.entries()) {
    if (session.user_id === userId) sessions.delete(token);
  }
}

function requireAuth(request, response, roles = []) {
  const auth = sessionForRequest(request);
  if (!auth) {
    sendJson(response, 401, { error: "Please sign in to continue." });
    return null;
  }
  if (roles.length && !roles.includes(auth.user.role)) {
    sendJson(response, 403, { error: "You do not have permission to perform this action." });
    return null;
  }
  if (auth.user.must_change_password && request.url !== "/api/auth/change-password" && request.url !== "/api/auth/logout") {
    sendJson(response, 403, { error: "You must change your temporary password before continuing.", code: "PASSWORD_CHANGE_REQUIRED" });
    return null;
  }
  return auth;
}

function loginKey(request, email) {
  return `${request.socket.remoteAddress || "local"}:${email}`;
}

function loginBlocked(key) {
  const record = loginAttempts.get(key);
  if (!record) return false;
  if (record.reset_at <= Date.now()) {
    loginAttempts.delete(key);
    return false;
  }
  return record.count >= 5;
}

function recordLoginFailure(key) {
  const current = loginAttempts.get(key);
  if (!current || current.reset_at <= Date.now()) loginAttempts.set(key, { count: 1, reset_at: Date.now() + 15 * 60 * 1000 });
  else current.count += 1;
}

const workspaceArrayKeys = [
  "users",
  "customers",
  "caseTypes",
  "sections",
  "documentTemplates",
  "guides",
  "samples",
  "contentAssets",
  "caqQuestions",
  "decisionRuleSets",
  "decisionQuestions",
  "cases",
  "caseInformationStatuses",
  "informationSnapshots",
  "documentRequirements",
  "fileVersions",
  "reminderRules",
  "reminders",
  "timelineEvents",
  "auditLogs"
];

function cloneValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeWorkspace(value) {
  const workspace = value && typeof value === "object" ? cloneValue(value) : {};
  for (const key of workspaceArrayKeys) {
    if (!Array.isArray(workspace[key])) workspace[key] = [];
  }
  workspace.users = authStore.users.map(publicUser);
  workspace.settings = workspace.settings && typeof workspace.settings === "object" ? workspace.settings : {};
  return workspace;
}

if (initialWorkspaceFile && !(await storage.get("workspace"))) {
  const initialPath = normalize(initialWorkspaceFile.startsWith("/") ? initialWorkspaceFile : join(root, initialWorkspaceFile));
  if (!existsSync(initialPath)) throw new Error(`Initial workspace file not found: ${initialPath}`);
  const parsed = JSON.parse(readFileSync(initialPath, "utf8"));
  const seeded = await storage.put("workspace", normalizeWorkspace(parsed.data || parsed), 0);
  if (!seeded.ok) throw new Error("The initial workspace could not be created.");
}

function caseScopedRows(workspace, caseIds, customerIds) {
  const scoped = normalizeWorkspace(workspace);
  scoped.customers = scoped.customers.filter((item) => customerIds.has(item.id));
  scoped.cases = scoped.cases.filter((item) => caseIds.has(item.id));
  scoped.caseInformationStatuses = scoped.caseInformationStatuses.filter((item) => caseIds.has(item.case_id));
  scoped.informationSnapshots = scoped.informationSnapshots.filter((item) => customerIds.has(item.customer_id));
  scoped.documentRequirements = scoped.documentRequirements.filter((item) => caseIds.has(item.case_id));
  scoped.fileVersions = scoped.fileVersions.filter((item) => customerIds.has(item.customer_id) || caseIds.has(item.case_id));
  scoped.reminders = scoped.reminders.filter((item) => caseIds.has(item.case_id));
  scoped.timelineEvents = scoped.timelineEvents.filter((item) => caseIds.has(item.case_id));
  scoped.auditLogs = scoped.auditLogs.filter((item) => caseIds.has(item.entity_id) || customerIds.has(item.entity_id));
  for (const key of Object.keys(scoped).filter((item) => item.startsWith("additional_"))) {
    const caseId = key.slice("additional_".length);
    if (!caseIds.has(caseId)) delete scoped[key];
  }
  return scoped;
}

function staffWorkspace(workspace, user) {
  const normalized = normalizeWorkspace(workspace);
  if (user.role !== "consultant") return normalized;
  const caseIds = new Set(normalized.cases.filter((item) => item.assigned_consultant_id === user.id).map((item) => item.id));
  const customerIds = new Set(normalized.cases.filter((item) => caseIds.has(item.id)).map((item) => item.customer_id));
  normalized.customers.filter((item) => item.created_by === user.id).forEach((item) => customerIds.add(item.id));
  return caseScopedRows(normalized, caseIds, customerIds);
}

function portalWorkspace(workspace, token) {
  const normalized = normalizeWorkspace(workspace);
  const entryCase = normalized.cases.find((item) => item.portal_token === token && item.portal_enabled !== false);
  if (!entryCase) return null;
  const customerIds = new Set([entryCase.customer_id]);
  const caseIds = new Set(normalized.cases.filter((item) => item.customer_id === entryCase.customer_id && item.portal_enabled !== false).map((item) => item.id));
  const scoped = caseScopedRows(normalized, caseIds, customerIds);
  scoped.auditLogs = [];
  return { data: scoped, entryCaseId: entryCase.id, customerId: entryCase.customer_id, caseIds };
}

function staffCanAccessFile(workspace, user, file) {
  if (["admin", "manager"].includes(user.role)) return true;
  const allowedCaseIds = new Set(workspace.cases.filter((item) => item.assigned_consultant_id === user.id).map((item) => item.id));
  if (allowedCaseIds.has(file.case_id)) return true;
  return workspace.documentRequirements.some((item) => allowedCaseIds.has(item.case_id) && item.final_file_version_id === file.id);
}

function portalCanAccessFile(scope, file) {
  if (file.customer_id !== scope.customerId) return false;
  return !file.case_id || scope.caseIds.has(file.case_id) || scope.data.documentRequirements.some((item) => item.final_file_version_id === file.id);
}

function sendStoredFile(response, file) {
  if (!file || file.storage_provider !== "server") {
    sendJson(response, 404, { error: "The uploaded file is not available on this server." });
    return;
  }
  const storedName = basename(String(file.storage_path || ""));
  const filePath = normalize(join(uploadDirectory, storedName));
  if (!storedName || !filePath.startsWith(uploadDirectory) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    sendJson(response, 404, { error: "The uploaded file could not be found." });
    return;
  }
  const downloadName = safeDisplayFilename(file.normalized_filename || file.original_filename);
  const asciiName = downloadName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  response.writeHead(200, {
    "Content-Type": file.mime_type || "application/octet-stream",
    "Content-Length": statSync(filePath).size,
    "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  });
  createReadStream(filePath).pipe(response);
}

function sendStoredAsset(response, asset) {
  if (!asset || asset.storage_provider !== "server") {
    sendJson(response, 404, { error: "Sample file not found." });
    return;
  }
  const storedName = basename(String(asset.storage_path || ""));
  const filePath = normalize(join(uploadDirectory, storedName));
  if (!storedName || !filePath.startsWith(uploadDirectory) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    sendJson(response, 404, { error: "Sample file not found." });
    return;
  }
  response.writeHead(200, {
    "Content-Type": asset.mime_type || "application/octet-stream",
    "Content-Length": statSync(filePath).size,
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(safeDisplayFilename(asset.original_filename, "sample"))}`,
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff"
  });
  createReadStream(filePath).pipe(response);
}

function removedServerPaths(beforeValue, afterValue) {
  const beforeWorkspace = normalizeWorkspace(beforeValue);
  const afterWorkspace = normalizeWorkspace(afterValue);
  const before = [
    ...beforeWorkspace.fileVersions.filter((item) => item.storage_provider === "server"),
    ...beforeWorkspace.contentAssets.filter((item) => item.storage_provider === "server")
  ];
  const retainedIds = new Set([
    ...afterWorkspace.fileVersions.map((item) => item.id),
    ...afterWorkspace.contentAssets.map((item) => item.id)
  ]);
  return before.filter((item) => !retainedIds.has(item.id)).map((item) => basename(String(item.storage_path || ""))).filter(Boolean);
}

async function deleteRemovedServerFiles(storedNames, workspace) {
  const normalized = normalizeWorkspace(workspace);
  const retained = new Set([
    ...normalized.fileVersions.filter((item) => item.storage_provider === "server"),
    ...normalized.contentAssets.filter((item) => item.storage_provider === "server")
  ].map((item) => basename(String(item.storage_path || ""))));
  await Promise.allSettled([...new Set(storedNames)].filter((name) => !retained.has(name)).map((name) => unlink(join(uploadDirectory, basename(name)))));
}

function replaceRows(current, incoming, key, allowed) {
  const kept = (current[key] || []).filter((item) => !allowed(item));
  const replacements = (incoming[key] || []).filter(allowed);
  current[key] = [...kept, ...replacements];
}

function mergeAdditionalCollections(current, incoming, allowedCaseIds) {
  const keys = new Set([
    ...Object.keys(current).filter((key) => key.startsWith("additional_")),
    ...Object.keys(incoming).filter((key) => key.startsWith("additional_"))
  ]);
  for (const key of keys) {
    const caseId = key.slice("additional_".length);
    if (allowedCaseIds.has(caseId)) current[key] = Array.isArray(incoming[key]) ? cloneValue(incoming[key]) : [];
  }
}

function mergeConsultantWorkspace(currentValue, incomingValue, user) {
  const current = normalizeWorkspace(currentValue);
  const incoming = normalizeWorkspace(incomingValue);
  const existingAllowedCases = new Set(current.cases.filter((item) => item.assigned_consultant_id === user.id).map((item) => item.id));
  const currentCaseIds = new Set(current.cases.map((item) => item.id));
  const acceptedCases = incoming.cases.filter((item) => existingAllowedCases.has(item.id) || (!currentCaseIds.has(item.id) && item.assigned_consultant_id === user.id));
  const allowedCaseIds = new Set(acceptedCases.map((item) => item.id));
  const allowedCustomerIds = new Set(acceptedCases.map((item) => item.customer_id));
  incoming.customers.filter((item) => item.created_by === user.id).forEach((item) => allowedCustomerIds.add(item.id));

  replaceRows(current, incoming, "customers", (item) => allowedCustomerIds.has(item.id));
  replaceRows(current, { cases: acceptedCases.map((item) => {
    const existing = current.cases.find((row) => row.id === item.id);
    return { ...item, assigned_consultant_id: existing?.assigned_consultant_id || user.id };
  }) }, "cases", (item) => allowedCaseIds.has(item.id));
  replaceRows(current, incoming, "caseInformationStatuses", (item) => allowedCaseIds.has(item.case_id));
  replaceRows(current, incoming, "informationSnapshots", (item) => allowedCustomerIds.has(item.customer_id));
  replaceRows(current, incoming, "documentRequirements", (item) => allowedCaseIds.has(item.case_id));
  replaceRows(current, incoming, "fileVersions", (item) => allowedCaseIds.has(item.case_id) || allowedCustomerIds.has(item.customer_id));
  replaceRows(current, incoming, "reminders", (item) => allowedCaseIds.has(item.case_id));
  replaceRows(current, incoming, "timelineEvents", (item) => allowedCaseIds.has(item.case_id));
  const auditById = new Map((current.auditLogs || []).map((item) => [item.id, item]));
  for (const item of (incoming.auditLogs || []).filter((row) => row.user_id === user.id)) auditById.set(item.id, item);
  current.auditLogs = [...auditById.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, 500);
  mergeAdditionalCollections(current, incoming, allowedCaseIds);
  current.users = authStore.users.map(publicUser);
  return current;
}

function mergePortalWorkspace(currentValue, incomingValue, token) {
  const current = normalizeWorkspace(currentValue);
  const incoming = normalizeWorkspace(incomingValue);
  const scope = portalWorkspace(current, token);
  if (!scope) return null;
  const allowedCaseIds = scope.caseIds;
  const customerId = scope.customerId;

  current.cases = current.cases.map((caseItem) => {
    if (!allowedCaseIds.has(caseItem.id)) return caseItem;
    const submitted = incoming.cases.find((item) => item.id === caseItem.id);
    if (!submitted) return caseItem;
    return { ...caseItem, status: submitted.status, updated_at: submitted.updated_at, client_submitted_at: submitted.client_submitted_at };
  });

  current.caseInformationStatuses = current.caseInformationStatuses.map((row) => {
    if (!allowedCaseIds.has(row.case_id)) return row;
    const submitted = incoming.caseInformationStatuses.find((item) => item.id === row.id);
    return submitted ? { ...row, snapshot_id: submitted.snapshot_id, status: submitted.status, reuse_decision: submitted.reuse_decision, updated_at: submitted.updated_at } : row;
  });

  const existingSnapshotIds = new Set(current.informationSnapshots.map((item) => item.id));
  const submittedSnapshots = incoming.informationSnapshots.filter((item) => item.customer_id === customerId);
  current.informationSnapshots = [
    ...current.informationSnapshots.filter((item) => item.customer_id !== customerId),
    ...submittedSnapshots.map((item) => ({ ...item, customer_id: customerId, created_by_client: existingSnapshotIds.has(item.id) ? item.created_by_client : true }))
  ];

  current.documentRequirements = current.documentRequirements.map((row) => {
    if (!allowedCaseIds.has(row.case_id)) return row;
    const submitted = incoming.documentRequirements.find((item) => item.id === row.id);
    if (!submitted) return row;
    return {
      ...row,
      status: submitted.status,
      revision_note: submitted.revision_note,
      final_file_version_id: submitted.final_file_version_id,
      reused_from_file_id: submitted.reused_from_file_id,
      updated_at: submitted.updated_at
    };
  });

  const existingFiles = new Map(current.fileVersions.map((item) => [item.id, item]));
  const submittedFiles = incoming.fileVersions.filter((item) => item.customer_id === customerId && (!item.case_id || allowedCaseIds.has(item.case_id))).map((item) => {
    const existing = existingFiles.get(item.id);
    if (existing) return { ...item, review_status: existing.review_status, approved_by: existing.approved_by, approved_at: existing.approved_at };
    return { ...item, customer_id: customerId, uploaded_by_type: "client", uploaded_by_user_id: null, review_status: "Uploaded", approved_by: null, approved_at: null };
  });
  current.fileVersions = [...current.fileVersions.filter((item) => item.customer_id !== customerId), ...submittedFiles];

  replaceRows(current, incoming, "reminders", (item) => allowedCaseIds.has(item.case_id));
  replaceRows(current, incoming, "timelineEvents", (item) => allowedCaseIds.has(item.case_id));
  mergeAdditionalCollections(current, incoming, allowedCaseIds);
  current.users = authStore.users.map(publicUser);
  return current;
}

function applyManagerWorkspacePatch(currentValue, patchValue) {
  const current = normalizeWorkspace(currentValue);
  const patch = patchValue && typeof patchValue === "object" ? patchValue : {};
  const collections = patch.collections && typeof patch.collections === "object" ? patch.collections : {};
  for (const [key, change] of Object.entries(collections)) {
    if (!workspaceArrayKeys.includes(key) || key === "users") continue;
    const removed = new Set(Array.isArray(change?.delete) ? change.delete.map(String) : []);
    const rowsById = new Map((current[key] || []).filter((item) => !removed.has(String(item.id))).map((item) => [String(item.id), item]));
    for (const item of Array.isArray(change?.upsert) ? change.upsert : []) {
      if (item?.id) rowsById.set(String(item.id), cloneValue(item));
    }
    current[key] = [...rowsById.values()];
  }
  if (patch.additional && typeof patch.additional === "object") {
    for (const [key, rows] of Object.entries(patch.additional)) {
      if (/^additional_[A-Za-z0-9-]+$/.test(key) && Array.isArray(rows)) current[key] = cloneValue(rows);
    }
  }
  if (patch.settings && typeof patch.settings === "object") current.settings = cloneValue(patch.settings);
  if (Array.isArray(patch.migrations)) current.migrations = cloneValue(patch.migrations);
  current.users = authStore.users.map(publicUser);
  return current;
}

async function mutateWorkspace(mutator) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const record = await storage.get("workspace");
    if (!record) return { missing: true };
    const next = mutator(record.data);
    if (!next) return { invalid: true };
    const saved = await storage.put("workspace", next, record.revision);
    if (saved.ok) return { data: next, revision: saved.revision };
  }
  return { conflict: true };
}

async function handleApi(request, response, url) {
  if (!sameOrigin(request)) {
    sendJson(response, 403, { error: "Cross-site request rejected." });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    const health = await storage.health();
    sendJson(response, 200, { ...health, service: "information-collection-system" });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/workspace") {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const record = await storage.get("workspace");
    if (!record) {
      sendJson(response, 404, { error: "The shared workspace has not been initialized.", code: "WORKSPACE_NOT_INITIALIZED" });
      return;
    }
    sendJson(response, 200, { data: staffWorkspace(record.data, auth.user), revision: record.revision, scope: auth.user.role });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/workspace/bootstrap") {
    const auth = requireAuth(request, response, ["admin"]);
    if (!auth) return;
    const existing = await storage.get("workspace");
    if (existing) {
      sendJson(response, 409, { error: "The shared workspace is already initialized." });
      return;
    }
    const body = await readJson(request, 12 * 1024 * 1024);
    const workspace = normalizeWorkspace(body.data);
    const saved = await storage.put("workspace", workspace, 0);
    if (!saved.ok) {
      sendJson(response, 409, { error: "Another administrator initialized the workspace first." });
      return;
    }
    sendJson(response, 201, { data: workspace, revision: saved.revision });
    return;
  }

  if (request.method === "PUT" && url.pathname === "/api/workspace") {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const body = await readJson(request, 12 * 1024 * 1024);
    if (auth.user.role === "consultant") {
      let removedPaths = [];
      const result = await mutateWorkspace((current) => {
        const next = mergeConsultantWorkspace(current, body.data, auth.user);
        removedPaths = removedServerPaths(current, next);
        return next;
      });
      if (result.missing) sendJson(response, 404, { error: "The shared workspace has not been initialized." });
      else if (result.conflict) sendJson(response, 409, { error: "The workspace changed while saving. Please refresh and try again.", code: "WORKSPACE_CONFLICT" });
      else {
        await deleteRemovedServerFiles(removedPaths, result.data);
        sendJson(response, 200, { data: staffWorkspace(result.data, auth.user), revision: result.revision });
      }
      return;
    }
    const workspace = normalizeWorkspace(body.data);
    const previous = await storage.get("workspace");
    const saved = await storage.put("workspace", workspace, Number(body.revision || 0));
    if (!saved.ok) {
      sendJson(response, 409, { error: "Another staff member saved changes first. Refresh before continuing.", code: "WORKSPACE_CONFLICT" });
      return;
    }
    await deleteRemovedServerFiles(removedServerPaths(previous?.data, workspace), workspace);
    sendJson(response, 200, { data: workspace, revision: saved.revision });
    return;
  }

  if (request.method === "PATCH" && url.pathname === "/api/workspace") {
    const auth = requireAuth(request, response, ["admin", "manager"]);
    if (!auth) return;
    const body = await readJson(request, 12 * 1024 * 1024);
    let removedPaths = [];
    const result = await mutateWorkspace((current) => {
      const next = applyManagerWorkspacePatch(current, body.patch);
      removedPaths = removedServerPaths(current, next);
      return next;
    });
    if (result.missing) sendJson(response, 404, { error: "The shared workspace has not been initialized." });
    else if (result.conflict) sendJson(response, 409, { error: "The workspace changed repeatedly while saving. Please try again.", code: "WORKSPACE_CONFLICT" });
    else {
      await deleteRemovedServerFiles(removedPaths, result.data);
      sendJson(response, 200, { data: staffWorkspace(result.data, auth.user), revision: result.revision });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/content-assets") {
    const auth = requireAuth(request, response, ["admin", "manager"]);
    if (!auth) return;
    const originalFilename = safeDisplayFilename(decodedHeader(request, "x-original-filename"), "sample");
    const sampleType = decodedHeader(request, "x-sample-type");
    const extension = extname(originalFilename).slice(1).toLowerCase();
    const allowedByType = {
      image: ["png", "jpg", "jpeg", "gif", "webp"],
      pdf: ["pdf"],
      video: ["mp4", "webm", "mov"]
    };
    if (!allowedByType[sampleType]?.includes(extension)) {
      sendJson(response, 400, { error: `该样本类型不支持 .${extension || "unknown"} 文件。` });
      return;
    }
    const fileBuffer = await readBinary(request, maxUploadBytes);
    if (!fileBuffer.length) {
      sendJson(response, 400, { error: "上传文件为空。" });
      return;
    }
    const assetId = `asset-${randomUUID()}`;
    const storedName = `${assetId}.${extension}`;
    await writeFile(join(uploadDirectory, storedName), fileBuffer, { mode: 0o600 });
    sendJson(response, 201, {
      asset: {
        id: assetId,
        original_filename: originalFilename,
        normalized_filename: originalFilename,
        mime_type: String(request.headers["content-type"] || "application/octet-stream").split(";")[0],
        file_size_bytes: fileBuffer.length,
        storage_provider: "server",
        storage_path: `uploads/${storedName}`,
        created_by: auth.user.id,
        created_at: new Date().toISOString()
      }
    });
    return;
  }

  const contentAssetMatch = url.pathname.match(/^\/api\/content-assets\/([^/]+)$/);
  if (request.method === "GET" && contentAssetMatch) {
    const record = await storage.get("workspace");
    const workspace = record ? normalizeWorkspace(record.data) : null;
    const asset = workspace?.contentAssets.find((item) => item.id === decodeURIComponent(contentAssetMatch[1]));
    const staffAuth = sessionForRequest(request);
    const portalToken = url.searchParams.get("portal_token") || "";
    const portalScope = workspace && portalToken ? portalWorkspace(workspace, portalToken) : null;
    if (!asset || (!staffAuth && !portalScope)) {
      sendJson(response, 404, { error: "Sample file not found." });
      return;
    }
    sendStoredAsset(response, asset);
    return;
  }

  const staffFileMatch = url.pathname.match(/^\/api\/files\/([^/]+)$/);
  if (request.method === "GET" && staffFileMatch) {
    const auth = requireAuth(request, response);
    if (!auth) return;
    const record = await storage.get("workspace");
    const workspace = record ? normalizeWorkspace(record.data) : null;
    const file = workspace?.fileVersions.find((item) => item.id === decodeURIComponent(staffFileMatch[1]));
    if (!workspace || !file || !staffCanAccessFile(workspace, auth.user, file)) {
      sendJson(response, 404, { error: "File not found." });
      return;
    }
    sendStoredFile(response, file);
    return;
  }

  const portalUploadMatch = url.pathname.match(/^\/api\/portal\/([^/]+)\/files$/);
  if (request.method === "POST" && portalUploadMatch) {
    const record = await storage.get("workspace");
    const token = decodeURIComponent(portalUploadMatch[1]);
    const scope = record ? portalWorkspace(record.data, token) : null;
    if (!record || !scope) {
      sendJson(response, 404, { error: "Invalid or expired portal link." });
      return;
    }
    const caseId = decodedHeader(request, "x-case-id");
    const requirementId = decodedHeader(request, "x-requirement-id");
    const additionalRowId = decodedHeader(request, "x-additional-row-id");
    const requestedDocumentTemplateId = decodedHeader(request, "x-document-template-id");
    if (!scope.caseIds.has(caseId)) {
      sendJson(response, 403, { error: "This portal link cannot upload to that case." });
      return;
    }
    const workspace = normalizeWorkspace(record.data);
    const requirement = requirementId ? workspace.documentRequirements.find((item) => item.id === requirementId && item.case_id === caseId) : null;
    if (requirementId && (!requirement || requirement.source !== "client" || requirement.status === "Disabled")) {
      sendJson(response, 400, { error: "This document is not available for client upload." });
      return;
    }
    const documentTemplateId = requirement?.document_template_id || requestedDocumentTemplateId || "additional_material";
    const documentTemplate = workspace.documentTemplates.find((item) => item.id === documentTemplateId);
    const originalFilename = safeDisplayFilename(decodedHeader(request, "x-original-filename"));
    const normalizedFilename = safeDisplayFilename(decodedHeader(request, "x-normalized-filename"), originalFilename);
    const validationError = validateServerUpload(originalFilename, documentTemplate);
    if (validationError) {
      sendJson(response, 400, { error: validationError });
      return;
    }
    const fileBuffer = await readBinary(request, uploadLimitFor(documentTemplate));
    if (!fileBuffer.length) {
      sendJson(response, 400, { error: "The selected file is empty." });
      return;
    }
    const fileId = `file-${randomUUID()}`;
    const storedName = `${fileId}${extname(originalFilename).toLowerCase()}`;
    await writeFile(join(uploadDirectory, storedName), fileBuffer, { mode: 0o600 });
    const file = {
      id: fileId,
      customer_id: scope.customerId,
      case_id: caseId,
      requirement_id: requirement?.id || null,
      additional_row_id: additionalRowId || null,
      document_template_id: documentTemplateId,
      version: 1,
      original_filename: originalFilename,
      normalized_filename: normalizedFilename,
      mime_type: String(request.headers["content-type"] || "application/octet-stream").split(";")[0],
      file_size_bytes: fileBuffer.length,
      storage_provider: "server",
      storage_path: `uploads/${storedName}`,
      google_drive_file_id: "",
      google_drive_folder_id: "",
      uploaded_by_type: "client",
      uploaded_by_user_id: null,
      uploaded_at: new Date().toISOString(),
      review_status: "Uploaded",
      review_note: "",
      approved_by: null,
      approved_at: null,
      expires_at: expiryDate(documentTemplate?.validity_days)
    };
    sendJson(response, 201, { file });
    return;
  }

  const portalFileMatch = url.pathname.match(/^\/api\/portal\/([^/]+)\/files\/([^/]+)$/);
  if (request.method === "GET" && portalFileMatch) {
    const record = await storage.get("workspace");
    const token = decodeURIComponent(portalFileMatch[1]);
    const scope = record ? portalWorkspace(record.data, token) : null;
    const file = record?.data?.fileVersions?.find((item) => item.id === decodeURIComponent(portalFileMatch[2]));
    if (!scope || !file || !portalCanAccessFile(scope, file)) {
      sendJson(response, 404, { error: "File not found." });
      return;
    }
    sendStoredFile(response, file);
    return;
  }

  const portalStateMatch = url.pathname.match(/^\/api\/portal\/([^/]+)\/state$/);
  if (request.method === "GET" && portalStateMatch) {
    const record = await storage.get("workspace");
    const token = decodeURIComponent(portalStateMatch[1]);
    const scoped = record ? portalWorkspace(record.data, token) : null;
    if (!record || !scoped) {
      sendJson(response, 404, { error: "Invalid or expired portal link." });
      return;
    }
    sendJson(response, 200, { data: scoped.data, revision: record.revision });
    return;
  }

  if (request.method === "PUT" && portalStateMatch) {
    const token = decodeURIComponent(portalStateMatch[1]);
    const body = await readJson(request, 12 * 1024 * 1024);
    let removedPaths = [];
    const result = await mutateWorkspace((current) => {
      const next = mergePortalWorkspace(current, body.data, token);
      removedPaths = next ? removedServerPaths(current, next) : [];
      return next;
    });
    if (result.missing || result.invalid) sendJson(response, 404, { error: "Invalid or expired portal link." });
    else if (result.conflict) sendJson(response, 409, { error: "The portal changed while saving. Please refresh and try again.", code: "WORKSPACE_CONFLICT" });
    else {
      await deleteRemovedServerFiles(removedPaths, result.data);
      sendJson(response, 200, { data: portalWorkspace(result.data, token).data, revision: result.revision });
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/auth/session") {
    const auth = sessionForRequest(request);
    sendJson(response, 200, { authenticated: Boolean(auth), user: publicUser(auth?.user) });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    const key = loginKey(request, email);
    if (loginBlocked(key)) {
      sendJson(response, 429, { error: "Too many unsuccessful attempts. Please try again in 15 minutes." });
      return;
    }
    const user = authStore.users.find((item) => item.email === email);
    if (!user || !user.is_active || !verifyPassword(String(body.password || ""), user)) {
      recordLoginFailure(key);
      sendJson(response, 401, { error: "Email or password is incorrect." });
      return;
    }
    loginAttempts.delete(key);
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, { user_id: user.id, created_at: Date.now(), expires_at: Date.now() + sessionDurationMs });
    user.last_login_at = new Date().toISOString();
    user.updated_at = user.last_login_at;
    audit("login", user.id, user.id, `${user.name} signed in.`);
    await saveAuthStore();
    sendJson(response, 200, { authenticated: true, user: publicUser(user) }, { "Set-Cookie": sessionCookieValue(request, token) });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/auth/logout") {
    const auth = sessionForRequest(request);
    if (auth) {
      sessions.delete(auth.token);
      audit("logout", auth.user.id, auth.user.id, `${auth.user.name} signed out.`);
      await saveAuthStore();
    }
    sendJson(response, 200, { ok: true }, { "Set-Cookie": sessionCookieValue(request, "", 0) });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/auth/change-password") {
    const auth = sessionForRequest(request);
    if (!auth) {
      sendJson(response, 401, { error: "Please sign in to continue." });
      return;
    }
    const body = await readJson(request);
    if (!verifyPassword(String(body.current_password || ""), auth.user)) {
      sendJson(response, 400, { error: "Current password is incorrect." });
      return;
    }
    const passwordError = validatePassword(String(body.new_password || ""));
    if (passwordError) {
      sendJson(response, 400, { error: passwordError });
      return;
    }
    if (body.new_password !== body.confirm_password) {
      sendJson(response, 400, { error: "New passwords do not match." });
      return;
    }
    if (verifyPassword(String(body.new_password), auth.user)) {
      sendJson(response, 400, { error: "Choose a password different from the current password." });
      return;
    }
    Object.assign(auth.user, passwordRecord(String(body.new_password)), { must_change_password: false, updated_at: new Date().toISOString() });
    audit("change_password", auth.user.id, auth.user.id, `${auth.user.name} changed their password.`);
    invalidateUserSessions(auth.user.id);
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, { user_id: auth.user.id, created_at: Date.now(), expires_at: Date.now() + sessionDurationMs });
    await saveAuthStore();
    sendJson(response, 200, { ok: true, user: publicUser(auth.user) }, { "Set-Cookie": sessionCookieValue(request, token) });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/staff-users") {
    const auth = requireAuth(request, response);
    if (!auth) return;
    sendJson(response, 200, { users: authStore.users.map(publicUser), audit: auth.user.role === "admin" ? (authStore.audit || []).slice(0, 50) : [] });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/staff-users") {
    const auth = requireAuth(request, response, ["admin"]);
    if (!auth) return;
    const body = await readJson(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const role = String(body.role || "consultant");
    const temporaryPassword = String(body.temporary_password || "");
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || !["admin", "manager", "consultant"].includes(role)) {
      sendJson(response, 400, { error: "Enter a valid name, email, and role." });
      return;
    }
    if (authStore.users.some((item) => item.email === email)) {
      sendJson(response, 409, { error: "An account already uses this email address." });
      return;
    }
    const passwordError = validatePassword(temporaryPassword);
    if (passwordError) {
      sendJson(response, 400, { error: passwordError });
      return;
    }
    const now = new Date().toISOString();
    const user = {
      id: `u-${randomUUID()}`,
      name,
      email,
      role,
      is_active: true,
      must_change_password: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
      ...passwordRecord(temporaryPassword)
    };
    authStore.users.push(user);
    audit("create_staff", auth.user.id, user.id, `Created ${role} account for ${name}.`);
    await saveAuthStore();
    sendJson(response, 201, { user: publicUser(user) });
    return;
  }

  const staffMatch = url.pathname.match(/^\/api\/staff-users\/([^/]+)$/);
  if (request.method === "PATCH" && staffMatch) {
    const auth = requireAuth(request, response, ["admin"]);
    if (!auth) return;
    const user = authStore.users.find((item) => item.id === decodeURIComponent(staffMatch[1]));
    if (!user) {
      sendJson(response, 404, { error: "Staff account not found." });
      return;
    }
    const body = await readJson(request);
    const name = String(body.name ?? user.name).trim();
    const email = String(body.email ?? user.email).trim().toLowerCase();
    const role = String(body.role ?? user.role);
    const isActive = body.is_active === undefined ? user.is_active : Boolean(body.is_active);
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || !["admin", "manager", "consultant"].includes(role)) {
      sendJson(response, 400, { error: "Enter a valid name, email, and role." });
      return;
    }
    if (authStore.users.some((item) => item.id !== user.id && item.email === email)) {
      sendJson(response, 409, { error: "An account already uses this email address." });
      return;
    }
    if (user.id === auth.user.id && (!isActive || role !== "admin")) {
      sendJson(response, 400, { error: "You cannot deactivate or remove the Admin role from your own account." });
      return;
    }
    const activeAdmins = authStore.users.filter((item) => item.is_active && item.role === "admin" && item.id !== user.id);
    if (user.role === "admin" && (!isActive || role !== "admin") && activeAdmins.length === 0) {
      sendJson(response, 400, { error: "At least one active Admin account is required." });
      return;
    }
    Object.assign(user, { name, email, role, is_active: isActive, updated_at: new Date().toISOString() });
    if (!isActive) invalidateUserSessions(user.id);
    audit("update_staff", auth.user.id, user.id, `Updated staff account for ${name}.`);
    await saveAuthStore();
    sendJson(response, 200, { user: publicUser(user) });
    return;
  }

  const resetMatch = url.pathname.match(/^\/api\/staff-users\/([^/]+)\/reset-password$/);
  if (request.method === "POST" && resetMatch) {
    const auth = requireAuth(request, response, ["admin"]);
    if (!auth) return;
    const user = authStore.users.find((item) => item.id === decodeURIComponent(resetMatch[1]));
    if (!user) {
      sendJson(response, 404, { error: "Staff account not found." });
      return;
    }
    const body = await readJson(request);
    const temporaryPassword = String(body.temporary_password || "");
    const passwordError = validatePassword(temporaryPassword);
    if (passwordError) {
      sendJson(response, 400, { error: passwordError });
      return;
    }
    Object.assign(user, passwordRecord(temporaryPassword), { must_change_password: true, updated_at: new Date().toISOString() });
    invalidateUserSessions(user.id);
    audit("reset_password", auth.user.id, user.id, `Reset the temporary password for ${user.name}.`);
    await saveAuthStore();
    sendJson(response, 200, { user: publicUser(user) });
    return;
  }

  sendJson(response, 404, { error: "API endpoint not found." });
}

function staticHeaders(contentType) {
  return {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; frame-src https:; media-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
  };
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }

    const requestPath = decodeURIComponent(url.pathname);
    const relativePath = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
    if (relativePath === "data" || relativePath.startsWith("data/") || relativePath === "uploads" || relativePath.startsWith("uploads/")) {
      response.writeHead(404, staticHeaders("text/plain; charset=utf-8"));
      response.end("Not found");
      return;
    }
    const filePath = normalize(join(root, relativePath));
    if (!filePath.startsWith(root) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404, staticHeaders("text/plain; charset=utf-8"));
      response.end("Not found");
      return;
    }
    response.writeHead(200, staticHeaders(mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream"));
    createReadStream(filePath).pipe(response);
  } catch (error) {
    if (!response.headersSent) sendJson(response, error.status || (error.message === "Request body is too large." ? 413 : 400), { error: error.message || "Request failed." });
    else response.end();
  }
}).listen(port, host, () => {
  console.log(`Information Collection System: http://${host}:${port} (${storage.backend})`);
});
