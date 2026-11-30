// Storage: libSQL. Set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN in production (free Turso plan).
// Without them it falls back to a local file, which is wiped on every deploy on free hosting.
import { createClient } from '@libsql/client';
export const persistent = !!process.env.TURSO_DATABASE_URL;
export const db = createClient({ url: process.env.TURSO_DATABASE_URL || process.env.LOCAL_DB || 'file:./data.db', authToken: process.env.TURSO_AUTH_TOKEN });
export async function init() {
    await db.batch([
        `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free', created_at TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS audits (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, site TEXT NOT NULL, score INTEGER NOT NULL, summary TEXT NOT NULL, report TEXT NOT NULL, created_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS audits_user ON audits(user_id, created_at)`,
    ], 'write');
}
export const rows = async (sql, args = []) => (await db.execute({ sql, args })).rows.map(r => ({ ...r }));
export const one = async (sql, args = []) => (await rows(sql, args))[0] || null;
export const run = (sql, args = []) => db.execute({ sql, args });
