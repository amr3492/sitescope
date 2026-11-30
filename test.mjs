import http from 'node:http';
import assert from 'node:assert/strict';
process.env.ALLOW_PRIVATE = '1'; process.env.PAID_GATE = 'on'; process.env.PAID_CODES = 'secret1'; process.env.LOCAL_DB = 'file:/tmp/seo-test-' + Date.now() + '.db';
const { server } = await import('./server.mjs');
// mock target site
const media = { 7: { id: 7, alt_text: '', title: { rendered: 'hero-banner-2' }, source_url: 'http://x/hero-banner-2.jpg' }, 8: { id: 8, alt_text: 'has alt', title: { rendered: 'logo' }, source_url: 'http://x/logo.png' }, 9: { id: 9, alt_text: '', title: { rendered: 'IMG_1234' }, source_url: 'http://x/IMG_1234.jpg' } };
let tagline = 'Just another WordPress site';
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    const j = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html><head><title>Shop</title><script src="/wp-content/a.js"></script></head><body><h1>A</h1><h1>B</h1><img src="/a.jpg"><a href="/about">about</a></body></html>'); }
    if (req.url === '/about') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html><head><title>About us page for the shop</title></head><body><h1>About</h1></body></html>'); }
    if (!req.url.startsWith('/wp-json')) { res.writeHead(404); return res.end('no'); }
    if (req.headers.authorization !== 'Basic ' + Buffer.from('admin:pw pw').toString('base64')) return j({ message: 'bad creds' }, 401);
    if (req.url.startsWith('/wp-json/wp/v2/users/me')) return j({ name: 'Admin', capabilities: { upload_files: true, manage_options: true } });
    if (req.url.startsWith('/wp-json/wp/v2/settings')) { if (req.method === 'POST') tagline = JSON.parse(b).description; return j({ title: 'Shop', description: tagline }); }
    if (req.url.startsWith('/wp-json/wp/v2/media?')) return j(Object.values(media));
    const m = req.url.match(/\/wp-json\/wp\/v2\/media\/(\d+)/);
    if (m) { if (req.method === 'POST') media[m[1]].alt_text = JSON.parse(b).alt_text; return j(media[m[1]]); }
    j({}, 404);
  });
});
await new Promise(r => mock.listen(0, '127.0.0.1', r)); await new Promise(r => server.listen(0, '127.0.0.1', r));
const S = `http://127.0.0.1:${server.address().port}`, W = `http://127.0.0.1:${mock.address().port}`;
let cookie = '';
const post = (p, d, h = {}) => fetch(S + p, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie, ...h }, body: JSON.stringify(d) }).then(async r => { const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return [r.status, await r.json()]; });
const get = (p, method = 'GET') => fetch(S + p, { method, headers: { cookie } }).then(async r => [r.status, await r.json()]);
// anonymous audit works, not saved, rate limited
let [st, a1] = await post('/api/audit', { url: W }); assert.equal(st, 200); assert.equal(a1.id, null); assert.ok(a1.report.pages.length >= 2 && a1.report.pages.length <= 4);
assert.ok(a1.report.pages[0].issues.some(i => /2 H1/.test(i.title)));
process.env.ALLOW_PRIVATE = ''; [st] = await post('/api/audit', { url: 'http://127.0.0.1/' }); assert.equal(st, 400, 'SSRF blocked'); process.env.ALLOW_PRIVATE = '1';
// auth
[st] = await get('/api/audits'); assert.equal(st, 401);
[st] = await post('/api/auth/signup', { email: 'bad', name: 'A', password: 'longenough' }); assert.equal(st, 400);
[st] = await post('/api/auth/signup', { email: 'amr@example.com', name: 'Amr', password: 'short' }); assert.equal(st, 400);
[st] = await post('/api/auth/signup', { email: 'amr@example.com', name: 'Amr', password: 'longenough1' }); assert.equal(st, 200); assert.ok(cookie.startsWith('sid='));
const c1 = cookie; cookie = ''; [st] = await post('/api/auth/signup', { email: 'AMR@example.com', name: 'Dup', password: 'longenough1' }); assert.equal(st, 409);
[st] = await post('/api/auth/login', { email: 'amr@example.com', password: 'wrongpass1' }); assert.equal(st, 401);
[st] = await post('/api/auth/login', { email: 'amr@example.com', password: 'longenough1' }); assert.equal(st, 200);
let [, me] = await get('/api/me'); assert.equal(me.user.plan, 'free'); assert.ok(!JSON.stringify(me).includes('hash'));
// saved history, per user
[st, a1] = await post('/api/audit', { url: W }); assert.equal(st, 200); assert.ok(a1.id);
await post('/api/audit', { url: W });
let [, list] = await get('/api/audits'); assert.equal(list.audits.length, 2); assert.ok(list.audits[0].summary.modules['Meta tags'] !== undefined);
const [s5, one] = await get('/api/audits/' + a1.id); assert.equal(s5, 200); assert.equal(one.report.site, new URL(W).origin);
// another user cannot read it
const mine = cookie; cookie = ''; await post('/api/auth/signup', { email: 'other@example.com', name: 'O', password: 'longenough1' });
[st] = await get('/api/audits/' + a1.id); assert.equal(st, 404); [, list] = await get('/api/audits'); assert.equal(list.audits.length, 0);
// plan gate
const cred = { site: W, user: 'admin', appPassword: 'pw pw' };
[st] = await post('/api/wp/plan', cred); assert.equal(st, 402, 'free user locked');
[st] = await post('/api/plan/upgrade', { code: 'nope' }); assert.equal(st, 400);
[st] = await post('/api/plan/upgrade', { code: 'secret1' }); assert.equal(st, 200);
[st] = await post('/api/wp/plan', { ...cred, appPassword: 'wrong' }); assert.equal(st, 422, 'bad WP creds are not a login error');
let [s2, plan] = await post('/api/wp/plan', { ...cred, tagline: 'Fresh coffee in Cairo' }); assert.equal(s2, 200);
assert.deepEqual(plan.items.map(i => i.id).sort(), ['alt:7', 'tagline']);
const [s3, ap] = await post('/api/wp/apply', { ...cred, items: plan.items }); assert.equal(ap.done.length, 2);
assert.equal(media[7].alt_text, 'Hero banner 2'); assert.equal(tagline, 'Fresh coffee in Cairo'); assert.equal(media[8].alt_text, 'has alt');
const [, un] = await post('/api/wp/undo', { ...cred, backup: ap.backup }); assert.equal(un.restored.length, 2);
assert.equal(media[7].alt_text, ''); assert.equal(tagline, 'Just another WordPress site');
// delete + logout
cookie = mine; [st] = await get('/api/audits/' + a1.id, 'DELETE'); assert.equal(st, 200); [, list] = await get('/api/audits'); assert.equal(list.audits.length, 1);
await post('/api/auth/logout', {}); [st] = await get('/api/audits'); assert.equal(st, 401);
console.log('ALL TESTS PASS'); process.exit(0);
