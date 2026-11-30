import http from 'node:http'; import assert from 'node:assert/strict';
import { makeClient, planSeo, apply, undo, readHead } from './wp.mjs';
function mkSite(mode) { // mode: 'rankmath' | 'yoast-noreg' | 'yoast-reg' | 'none'
  const posts = { 1: { id: 1, link: '', title: { raw: 'About us' }, excerpt: { raw: 'We are a small family bakery in Cairo making fresh bread every morning since 1999.' }, meta: {} }, 2: { id: 2, link: '', title: { raw: 'Home' }, excerpt: { raw: 'short' }, meta: { rank_math_description: 'Existing' } } };
  const store = { 1: {}, 2: { desc: 'Existing', title: 'Home' } };
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => {
    const j = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const u = req.url;
    if (u.startsWith('/page/')) { const id = u.split('/')[2]; const s = store[id]; res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(`<html><head>${s.title ? `<title>${s.title}</title>` : ''}${s.desc ? `<meta name="description" content="${s.desc}">` : ''}</head></html>`); }
    if (u === '/wp-json/') return j({ namespaces: mode === 'rankmath' ? ['wp/v2', 'rankmath/v1'] : mode.startsWith('yoast') ? ['wp/v2', 'yoast/v1'] : ['wp/v2'] });
    if (u.startsWith('/wp-json/rankmath/v1/updateMeta')) { const d = JSON.parse(b); const m = d.meta; if ('rank_math_description' in m) store[d.objectID].desc = m.rank_math_description; if ('rank_math_title' in m) store[d.objectID].title = m.rank_math_title; return j({ slug: 'x' }); }
    let m = u.match(/\/wp-json\/wp\/v2\/pages\/(\d+)/);
    if (m) { if (req.method === 'POST' && mode === 'yoast-reg') { const k = JSON.parse(b).meta; if ('_yoast_wpseo_metadesc' in k) store[m[1]].desc = k._yoast_wpseo_metadesc; } return j({ ...posts[m[1]], meta: { _yoast_wpseo_metadesc: store[m[1]].desc || '' } }); }
    if (u.startsWith('/wp-json/wp/v2/pages?')) return j(Object.values(posts)); if (u.startsWith('/wp-json/wp/v2/posts?')) return j([]);
    j({}, 404); }); });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => { const base = `http://127.0.0.1:${srv.address().port}`; for (const p of Object.values(posts)) p.link = `${base}/page/${p.id}`; r({ srv, base, store }); }));
}
const cl = (base) => makeClient(base, 'a', 'b');
for (const mode of ['rankmath', 'yoast-reg', 'yoast-noreg']) {
  const { srv, base, store } = await mkSite(mode); const c = cl(base);
  const p = await planSeo(c); assert.equal(p.plugin, mode === 'rankmath' ? 'rankmath' : 'yoast');
  assert.deepEqual(p.items.map(i => i.id).sort(), ['desc:pages:1', 'title:pages:1'], 'only empty fields on page 1; page 2 untouched');
  const r = await apply(c, p.items);
  if (mode === 'yoast-noreg') { assert.equal(r.done.length, 1 - 1 + (store[1].title ? 1 : 0)); assert.ok(r.failed.some(f => /did not show up/.test(f.error)), 'unverified write is rolled back and reported'); }
  else { assert.ok(r.done.includes('desc:pages:1')); assert.match(store[1].desc, /family bakery/); }
  assert.equal(store[2].desc, 'Existing');
  const again = await apply(c, p.items); assert.equal(again.done.length, 0, 'second apply skips filled fields');
  const u = await undo(c, r.backup); assert.equal(u.failed.length, 0);
  assert.ok(!store[1].desc, mode + ' undo restores empty description');
  srv.close(); console.log(mode, 'ok', JSON.stringify({ done: r.done, failed: r.failed.map(f => f.id) }));
}
const none = await mkSite('none'); assert.equal((await planSeo(cl(none.base))).plugin, null); none.srv.close();
console.log('SEO META TESTS PASS'); process.exit(0);
