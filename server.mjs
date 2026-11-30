import http from 'node:http';
import { readFile } from 'node:fs/promises';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DOMParser } from 'linkedom';
import { runAudit, setFetcher, normalize } from './audit.mjs';
import * as wp from './wp.mjs';
import { init, persistent, rows, one, run } from './db.mjs';
import * as auth from './auth.mjs';
import { groupIssues, moduleScores } from './audit.mjs';

globalThis.DOMParser = DOMParser;
const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
// Paid gate flag. PAID_GATE=off unlocks everything (testing). Otherwise a valid code from PAID_CODES is required.
const GATE = (process.env.PAID_GATE || 'on').toLowerCase();
const CODES = (process.env.PAID_CODES || '').split(',').map(s => s.trim()).filter(Boolean);
export const PLANS = { free: { audits: 5, pages: 4, history: 10, wp: false }, pro: { audits: 60, pages: 8, history: 1000, wp: true } };
export const isPaid = (user) => GATE === 'off' || user?.plan === 'pro';

function privateIp(ip) {
    if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127); }
    const l = ip.toLowerCase(); return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('::ffff:');
}
export async function safeHost(url) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses are allowed');
    if (process.env.ALLOW_PRIVATE === '1') return;
    const addrs = net.isIP(u.hostname) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('That address is not allowed');
}
async function safeGet(url) {
    try {
        let cur = url;
        for (let hop = 0; hop < 5; hop++) {
            await safeHost(cur);
            const r = await fetch(cur, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SiteAuditBot/1.0)', Accept: 'text/html,application/xhtml+xml,text/plain,*/*' } });
            if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = new URL(r.headers.get('location'), cur).toString(); continue; }
            if (!r.ok) return null;
            const buf = await r.arrayBuffer();
            if (buf.byteLength > 3_000_000) return null;
            return new TextDecoder().decode(buf);
        }
    } catch { /* fall through */ }
    return null;
}
setFetcher(safeGet);

const hits = new Map();
function limited(key, max, ms = 3_600_000) { const now = Date.now(); const a = (hits.get(key) || []).filter(t => now - t < ms); a.push(now); hits.set(key, a); return a.length > max; }

const body = (req) => new Promise((res, rej) => { let d = ''; req.on('data', c => { d += c; if (d.length > 2_000_000) { rej(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { res(JSON.parse(d || '{}')); } catch { rej(new Error('bad json')); } }); });
const send = (res, code, obj, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(obj)); };
const STATIC = { '/': ['landing.html', 'text/html; charset=utf-8'], '/app': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/landing.js': ['landing.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/audit.mjs': ['../audit.mjs', 'text/javascript; charset=utf-8'] };
const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, plan: u.plan };
const setCookie = (req, token, clear) => `sid=${clear ? '' : encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; ${req.headers['x-forwarded-proto'] === 'https' ? 'Secure; ' : ''}Max-Age=${clear ? 0 : 30 * 86400}`;
const summaryOf = (r) => ({ high: groupIssues(r).filter(g => g.sev === 'high').length, medium: groupIssues(r).filter(g => g.sev === 'medium').length, low: groupIssues(r).filter(g => g.sev === 'low').length, pages: r.pages.length, modules: Object.fromEntries(moduleScores(r).map(m => [m.module, m.score])) });
const ERR = { bad_email: 'Enter a valid email address', bad_name: 'Enter your name', short_password: 'Password must be at least 8 characters', email_taken: 'This email already has an account' };

export const server = http.createServer(async (req, res) => {
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '';
    try {
        const u = new URL(req.url, 'http://x');
        if (req.method === 'GET' && STATIC[u.pathname]) { const [f, t] = STATIC[u.pathname]; res.writeHead(200, { 'Content-Type': t }); return res.end(await readFile(path.join(dir, 'public', f))); }
        if (req.method === 'GET' && u.pathname === '/healthz') return send(res, 200, { ok: true, persistent });
        const token = auth.cookie(req).sid;
        const user = await auth.userFromToken(token);
        if (req.method === 'GET' && u.pathname === '/api/me') return send(res, 200, { user: publicUser(user), plans: PLANS, gate: GATE, persistent, paid: isPaid(user), matrix: wp.FIX_MATRIX });
        if (req.method === 'GET' && u.pathname === '/api/audits') {
            if (!user) return send(res, 401, { error: 'login_required' });
            const list = await rows('SELECT id, site, score, summary, created_at FROM audits WHERE user_id = ? ORDER BY id DESC LIMIT 200', [user.id]);
            return send(res, 200, { audits: list.map(a => ({ ...a, summary: JSON.parse(a.summary) })) });
        }
        const m = u.pathname.match(/^\/api\/audits\/(\d+)$/);
        if (m && (req.method === 'GET' || req.method === 'DELETE')) {
            if (!user) return send(res, 401, { error: 'login_required' });
            const a = await one('SELECT id, site, score, report, created_at FROM audits WHERE id = ? AND user_id = ?', [Number(m[1]), user.id]);
            if (!a) return send(res, 404, { error: 'not found' });
            if (req.method === 'DELETE') { await run('DELETE FROM audits WHERE id = ? AND user_id = ?', [a.id, user.id]); return send(res, 200, { ok: true }); }
            return send(res, 200, { id: a.id, created_at: a.created_at, report: JSON.parse(a.report) });
        }
        if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
        const ct = String(req.headers['content-type'] || ''); if (!ct.includes('application/json')) return send(res, 415, { error: 'json only' });
        const b = await body(req);
        if (u.pathname === '/api/auth/signup' || u.pathname === '/api/auth/login') {
            if (limited(ip + 'auth', 20)) return send(res, 429, { error: 'Too many attempts. Try again later.' });
            let id;
            if (u.pathname.endsWith('signup')) id = await auth.signup(b.email, b.name, b.password);
            else { id = await auth.verify(b.email, b.password); if (!id) return send(res, 401, { error: 'Wrong email or password' }); }
            const t = await auth.startSession(id);
            return send(res, 200, { user: publicUser(await auth.userFromToken(t)) }, { 'Set-Cookie': setCookie(req, t) });
        }
        if (u.pathname === '/api/auth/logout') { if (token) await auth.endSession(token); return send(res, 200, { ok: true }, { 'Set-Cookie': setCookie(req, '', true) }); }
        if (u.pathname === '/api/plan/upgrade') {
            // Payment gate is a flag for now: a valid plan code switches the account to pro. No payment is taken.
            if (!user) return send(res, 401, { error: 'login_required' });
            if (limited(ip + 'code', 10)) return send(res, 429, { error: 'Too many attempts' });
            if (!CODES.includes(String(b.code || '').trim())) return send(res, 400, { error: 'Invalid plan code' });
            await run("UPDATE users SET plan = 'pro' WHERE id = ?", [user.id]);
            return send(res, 200, { user: publicUser(await auth.userFromToken(token)) });
        }
        if (u.pathname === '/api/audit') {
            const plan = PLANS[isPaid(user) ? 'pro' : 'free'];
            if (user) {
                const n = (await one("SELECT COUNT(*) c FROM audits WHERE user_id = ? AND created_at > ?", [user.id, new Date(Date.now() - 86_400_000).toISOString()])).c;
                if (Number(n) >= plan.audits) return send(res, 429, { error: 'daily_limit', message: `Daily limit of ${plan.audits} audits reached for your plan.` });
            } else if (limited(ip, 3)) return send(res, 429, { error: 'anon_limit', message: 'Create a free account to run more audits.' });
            const url = normalize(b.url || ''); if (!url) return send(res, 400, { error: 'Enter a valid website address' });
            try { await safeHost(url); } catch (e) { return send(res, 400, { error: e.message }); }
            let report; try { report = await runAudit(url, () => {}, { maxPages: plan.pages }); } catch (e) { return send(res, 502, { error: e.message }); }
            let id = null;
            if (user) {
                const r = await run('INSERT INTO audits (user_id, site, score, summary, report, created_at) VALUES (?,?,?,?,?,?)', [user.id, report.site, report.score, JSON.stringify(summaryOf(report)), JSON.stringify(report), new Date().toISOString()]);
                id = Number(r.lastInsertRowid);
                await run('DELETE FROM audits WHERE user_id = ? AND id NOT IN (SELECT id FROM audits WHERE user_id = ? ORDER BY id DESC LIMIT ?)', [user.id, user.id, plan.history]);
            }
            return send(res, 200, { id, report });
        }
        if (u.pathname.startsWith('/api/wp/')) {
            if (!user) return send(res, 401, { error: 'login_required' });
            if (!isPaid(user)) return send(res, 402, { error: 'paid_required', message: 'Connecting a site and applying fixes is part of the Pro plan.' });
            if (limited(ip + 'wp', 60)) return send(res, 429, { error: 'Too many requests' });
            const site = normalize(b.site || ''); if (!site || !b.user || !b.appPassword) return send(res, 400, { error: 'Site address, username and application password are required' });
            if (!site.startsWith('https://') && process.env.ALLOW_PRIVATE !== '1') return send(res, 400, { error: 'The site must use https so the password is not sent in clear text' });
            await safeHost(site);
            const c = wp.makeClient(new URL(site).origin, b.user, b.appPassword);
            if (u.pathname === '/api/wp/connect') return send(res, 200, await wp.connect(c));
            if (u.pathname === '/api/wp/plan') { await wp.connect(c); { const core = await wp.plan(c, { tagline: b.tagline }); const seo = await wp.planSeo(c).catch(() => ({ plugin: null, items: [] })); return send(res, 200, { items: [...core, ...seo.items], seoPlugin: seo.plugin }); } }
            if (u.pathname === '/api/wp/apply') { if (!Array.isArray(b.items) || !b.items.length) return send(res, 400, { error: 'Nothing approved' }); { const out = await wp.apply(c, b.items.slice(0, 200)); if (out.failed.some(f => /did not show up/.test(f.error))) out.snippet = wp.REST_META_SNIPPET; return send(res, 200, out); } }
            if (u.pathname === '/api/wp/undo') return send(res, 200, await wp.undo(c, Array.isArray(b.backup) ? b.backup : []));
        }
        send(res, 404, { error: 'not found' });
    } catch (e) { const st = e.status === 401 || e.status === 403 ? 401 : (e.status || 500); send(res, st, { error: ERR[e.message] || e.message || 'error' }); }
});
await init();
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, () => console.log('SEO audit listening on', PORT, persistent ? '(persistent db)' : '(LOCAL FILE DB: data resets on redeploy)'));
