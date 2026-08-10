import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = process.env.DEPLOYMENT_ORIGIN || "http://127.0.0.1:4173";
const temporaryPassword = process.env.ADMIN_TEMP_PASSWORD;
const permanentPassword = process.env.ADMIN_NEW_PASSWORD;

if (!temporaryPassword || !permanentPassword) {
  throw new Error("Set ADMIN_TEMP_PASSWORD and ADMIN_NEW_PASSWORD before running this script.");
}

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
  if (!response.ok) throw new Error(`${path}: ${body.error || response.statusText}`);
  return body;
}

const workspaceFile = process.env.WORKSPACE_FILE || "data/workspace.json";
const stored = JSON.parse(readFileSync(resolve(workspaceFile), "utf8"));
const workspace = stored.data || stored;

await request("/api/auth/login", {
  method: "POST",
  body: JSON.stringify({ email: "admin@example.com", password: temporaryPassword })
});

await request("/api/auth/change-password", {
  method: "POST",
  body: JSON.stringify({
    current_password: temporaryPassword,
    new_password: permanentPassword,
    confirm_password: permanentPassword
  })
});

const result = await request("/api/workspace/bootstrap", {
  method: "POST",
  body: JSON.stringify({ data: workspace })
});

console.log(`Deployment initialized at revision ${result.revision}.`);
