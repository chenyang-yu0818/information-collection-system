import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { dirname, join, resolve } from "node:path";

const password = String(process.env.ADMIN_NEW_PASSWORD || "");
const email = String(process.env.ADMIN_EMAIL || "admin@example.com").trim().toLowerCase();
const dataDirectory = resolve(process.env.DATA_DIR || process.env.AUTH_DATA_DIR || "data");
const authPath = join(dataDirectory, "staff-auth.json");

function passwordError(value) {
  if (value.length < 10) return "Password must contain at least 10 characters.";
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) return "Password must contain upper- and lower-case letters.";
  if (!/\d/.test(value)) return "Password must contain a number.";
  if (!/[^A-Za-z0-9]/.test(value)) return "Password must contain a special character.";
  return "";
}

if (!password) throw new Error("Set ADMIN_NEW_PASSWORD before running this command.");
const validationError = passwordError(password);
if (validationError) throw new Error(validationError);
if (!existsSync(authPath)) throw new Error(`Staff account file not found: ${authPath}`);

const stored = JSON.parse(readFileSync(authPath, "utf8"));
const authStore = stored.data || stored;
const user = (authStore.users || []).find((item) => String(item.email || "").toLowerCase() === email && item.role === "admin");
if (!user) throw new Error(`Admin account not found: ${email}`);

const now = new Date().toISOString();
const salt = randomBytes(16).toString("hex");
user.password_salt = salt;
user.password_hash = scryptSync(password, salt, 64).toString("hex");
user.must_change_password = false;
user.updated_at = now;
authStore.audit = authStore.audit || [];
authStore.audit.unshift({
  id: randomUUID(),
  action: "local_admin_password_recovery",
  actor_id: user.id,
  target_id: user.id,
  summary: `Recovered the local password for ${user.name}.`,
  created_at: now
});
authStore.audit = authStore.audit.slice(0, 300);

const backupDirectory = join(dataDirectory, "backups");
mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
const backupPath = join(backupDirectory, `staff-auth-before-reset-${now.replaceAll(":", "-")}.json`);
copyFileSync(authPath, backupPath);

const output = stored.data
  ? { ...stored, data: authStore, revision: Number(stored.revision || 0) + 1 }
  : authStore;
const temporaryPath = `${authPath}.tmp`;
mkdirSync(dirname(authPath), { recursive: true, mode: 0o700 });
writeFileSync(temporaryPath, `${JSON.stringify(output, null, 2)}\n`, { mode: 0o600 });
renameSync(temporaryPath, authPath);

console.log(`Admin password reset for ${email}.`);
console.log(`Backup written to ${backupPath}.`);
