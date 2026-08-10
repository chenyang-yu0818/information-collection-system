import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, normalize } from "node:path";
import pg from "pg";

const { Pool } = pg;

export function createStorage({ root }) {
  const dataDirectory = process.env.DATA_DIR
    ? normalize(process.env.DATA_DIR)
    : process.env.AUTH_DATA_DIR
      ? normalize(process.env.AUTH_DATA_DIR)
      : join(root, "data");
  const databaseUrl = String(process.env.DATABASE_URL || "").trim();
  const pool = databaseUrl
    ? new Pool({
      connectionString: databaseUrl,
      max: Number(process.env.DATABASE_POOL_SIZE || 5),
      ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: false } : undefined
    })
    : null;

  const fileFor = (key) => join(dataDirectory, `${key}.json`);

  function writeJsonAtomic(path, value) {
    mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
    const temporaryFile = `${path}.tmp`;
    writeFileSync(temporaryFile, JSON.stringify(value, null, 2), { mode: 0o600 });
    renameSync(temporaryFile, path);
  }

  async function initialize() {
    if (!pool) {
      mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
      return;
    }
    await pool.query(`
      create table if not exists ics_state (
        state_key text primary key,
        state_value jsonb not null,
        revision bigint not null default 1,
        updated_at timestamptz not null default now()
      )
    `);
  }

  async function get(key) {
    if (pool) {
      const result = await pool.query("select state_value, revision from ics_state where state_key = $1", [key]);
      if (!result.rows[0]) return null;
      return { data: result.rows[0].state_value, revision: Number(result.rows[0].revision) };
    }
    const path = fileFor(key);
    if (!existsSync(path)) return null;
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (parsed && typeof parsed === "object" && "data" in parsed && "revision" in parsed) return parsed;
    return { data: parsed, revision: 1 };
  }

  async function put(key, data, expectedRevision = null) {
    if (pool) {
      if (expectedRevision === null) {
        const result = await pool.query(`
          insert into ics_state (state_key, state_value, revision)
          values ($1, $2::jsonb, 1)
          on conflict (state_key) do update
          set state_value = excluded.state_value,
              revision = ics_state.revision + 1,
              updated_at = now()
          returning revision
        `, [key, JSON.stringify(data)]);
        return { ok: true, revision: Number(result.rows[0].revision) };
      }
      const result = await pool.query(`
        update ics_state
        set state_value = $1::jsonb, revision = revision + 1, updated_at = now()
        where state_key = $2 and revision = $3
        returning revision
      `, [JSON.stringify(data), key, expectedRevision]);
      if (result.rows[0]) return { ok: true, revision: Number(result.rows[0].revision) };
      if (expectedRevision === 0) {
        const inserted = await pool.query(`
          insert into ics_state (state_key, state_value, revision)
          values ($1, $2::jsonb, 1)
          on conflict (state_key) do nothing
          returning revision
        `, [key, JSON.stringify(data)]);
        if (inserted.rows[0]) return { ok: true, revision: Number(inserted.rows[0].revision) };
      }
      return { ok: false, conflict: true };
    }

    const current = await get(key);
    const currentRevision = current?.revision || 0;
    if (expectedRevision !== null && expectedRevision !== currentRevision) return { ok: false, conflict: true };
    const revision = currentRevision + 1;
    writeJsonAtomic(fileFor(key), { data, revision });
    return { ok: true, revision };
  }

  async function health() {
    if (!pool) return { ok: true, backend: "shared-file" };
    await pool.query("select 1");
    return { ok: true, backend: "postgresql" };
  }

  return {
    dataDirectory,
    backend: pool ? "postgresql" : "shared-file",
    initialize,
    get,
    put,
    health
  };
}
