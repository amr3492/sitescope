import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { one, run } from './db.mjs';
const scrypt = promisify(crypto.scrypt);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const DAY = 86_400_000, SESSION_DAYS = 30;
export const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);

export async function signup(email, name, password) {
    email = String(email || '').trim().toLowerCase(); name = String(name || '').trim().slice(0, 80);
    if (!validEmail(email)) throw Object.assign(new Error('bad_email'), { status: 400 });
    if (!name) throw Object.assign(new Error('bad_name'), { status: 400 });
    if (String(password || '').length < 8) throw Object.assign(new Error('short_password'), { status: 400 });
    if (await one('SELECT id FROM users WHERE email = ?', [email])) throw Object.assign(new Error('email_taken'), { status: 409 });
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)).toString('hex');
    const r = await run('INSERT INTO users (email, name, salt, hash, plan, created_at) VALUES (?,?,?,?,?,?)', [email, name, salt, hash, 'free', new Date().toISOString()]);
    return Number(r.lastInsertRowid);
}
export async function verify(email, password) {
    const u = await one('SELECT * FROM users WHERE email = ?', [String(email || '').trim().toLowerCase()]);
    const salt = u?.salt || '00'.repeat(16);
    const h = (await scrypt(String(password || ''), salt, 64)); // always compute, so timing does not reveal accounts
    if (!u) return null;
    const ok = crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
    return ok ? u.id : null;
}
export async function startSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    await run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)', [sha(token), userId, Date.now() + SESSION_DAYS * DAY]);
    return token;
}
export async function userFromToken(token) {
    if (!token) return null;
    const s = await one('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?', [sha(token)]);
    if (!s) return null;
    if (s.expires_at < Date.now()) { await run('DELETE FROM sessions WHERE token_hash = ?', [sha(token)]); return null; }
    return one('SELECT id, email, name, plan, created_at FROM users WHERE id = ?', [s.user_id]);
}
export const endSession = (token) => run('DELETE FROM sessions WHERE token_hash = ?', [sha(token)]);
export const cookie = (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
