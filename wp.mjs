// WordPress connector (paid tier). Uses only the core REST API and an Application Password.
// Credentials are used per request and never stored by the server.
const clean = (s) => String(s || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').replace(/\b\d{2,}x\d{2,}\b/g, '').replace(/\s+/g, ' ').trim();

export function altFromMedia(m) {
    const t = clean(m.title?.rendered) || clean((m.source_url || '').split('/').pop());
    if (!t || t.length < 3 || /^(img|image|dsc|screenshot|untitled)\s*\d*$/i.test(t)) return '';
    return t.charAt(0).toUpperCase() + t.slice(1);
}

export function makeClient(site, user, appPassword, fetchImpl = fetch) {
    const base = site.replace(/\/+$/, '');
    const auth = 'Basic ' + Buffer.from(`${user}:${appPassword}`).toString('base64');
    async function api(path, opts = {}) {
        const r = await fetchImpl(`${base}/wp-json${path}`, { ...opts, headers: { Authorization: auth, 'Content-Type': 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(20000) });
        const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
        if (!r.ok) { const e = new Error(json?.message || `WordPress answered ${r.status}`); e.status = (r.status === 401 || r.status === 403) ? 422 : r.status; throw e; }
        return json;
    }
    return { api, base, fetchImpl };
}

export async function connect(c) {
    const me = await c.api('/wp/v2/users/me?context=edit');
    const caps = me.capabilities || {};
    const settings = await c.api('/wp/v2/settings').catch(() => null);
    return { ok: true, user: me.name, canEditMedia: !!caps.upload_files, canEditSettings: !!caps.manage_options, siteTitle: settings?.title ?? null, tagline: settings?.description ?? null };
}

// What can be applied automatically, with the exact before/after, so the user approves each one.
export async function plan(c, opts = {}) {
    const items = [];
    const seen = new Set();
    for (let page = 1; page <= 5; page++) {
        const media = await c.api(`/wp/v2/media?per_page=100&page=${page}&media_type=image&context=edit`).catch(() => []);
        if (!Array.isArray(media) || !media.length) break;
        for (const m of media) {
            if ((m.alt_text || '').trim() || seen.has(m.id)) continue;
            seen.add(m.id);
            const alt = altFromMedia(m);
            if (alt) items.push({ id: `alt:${m.id}`, kind: 'image_alt', label: `Alt text for image #${m.id}`, target: m.source_url, before: '', after: alt, note: 'Draft taken from the file title. Review before applying.' });
        }
        if (media.length < 100) break;
    }
    const s = await c.api('/wp/v2/settings').catch(() => null);
    if (s && opts.tagline && opts.tagline.trim() && opts.tagline.trim() !== (s.description || '')) items.push({ id: 'tagline', kind: 'tagline', label: 'Site tagline', before: s.description || '', after: opts.tagline.trim(), note: 'Used by many themes as the home page description.' });
    return items;
}


// ---- SEO plugin meta (Yoast / Rank Math): titles and meta descriptions, only where missing ----
const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8211;/g, '-').replace(/&#8212;/g, '-').replace(/&#8217;|&#039;/g, "'").replace(/\s+/g, ' ').trim();
export function readHead(html) {
    const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
    const d = /<meta[^>]+name=["']description["'][^>]*>/i.exec(html || '');
    let desc = ''; if (d) { const c = /content=["']([^"']*)["']/i.exec(d[0]); desc = c ? strip(c[1]) : ''; }
    return { title: t ? strip(t[1]) : '', desc };
}
export async function detectSeoPlugin(c) {
    // Real-site finding: Rank Math can be active without exposing its REST namespace, so ask the plugin list first (needs manage_options).
    const pl = await c.api('/wp/v2/plugins').catch(() => null);
    if (Array.isArray(pl)) {
        const on = pl.filter(p => (p.status === 'active' || p.status === 'network-active')).map(p => p.plugin);
        if (on.some(p => p.startsWith('seo-by-rank-math/'))) return 'rankmath';
        if (on.some(p => p.startsWith('wordpress-seo/'))) return 'yoast';
        return null;
    }
    const idx = await c.api('/').catch(() => null);
    const ns = idx?.namespaces || [];
    if (ns.includes('rankmath/v1')) return 'rankmath';
    if (ns.includes('yoast/v1')) return 'yoast';
    return null;
}
async function fetchPublic(c, url) {
    try { const r = await (c.fetchImpl || fetch)(url, { signal: AbortSignal.timeout(15000), headers: { 'Cache-Control': 'no-cache' } }); return r.ok ? await r.text() : ''; } catch { return ''; }
}
const FIELDS = { yoast: { title: '_yoast_wpseo_title', desc: '_yoast_wpseo_metadesc' }, rankmath: { title: 'rank_math_title', desc: 'rank_math_description' } };
async function writeMeta(c, plugin, type, id, field, value, viaCore) {
    const key = FIELDS[plugin][field];
    if (plugin === 'rankmath' && !viaCore) await c.api('/rankmath/v1/updateMeta', { method: 'POST', body: JSON.stringify({ objectID: id, objectType: 'post', meta: { [key]: value } }) });
    else await c.api(`/wp/v2/${type}/${id}`, { method: 'POST', body: JSON.stringify({ meta: { [key]: value } }) });
}
export async function planSeo(c, site) {
    const plugin = await detectSeoPlugin(c);
    if (!plugin) return { plugin: null, items: [], note: 'No Yoast or Rank Math detected through the REST API. Meta titles and descriptions stay manual.' };
    const items = [];
    for (const type of ['pages', 'posts']) {
        const list = await c.api(`/wp/v2/${type}?per_page=30&status=publish&context=edit&_fields=id,link,title,excerpt,content,meta`).catch(() => []);
        for (const p of Array.isArray(list) ? list : []) {
            const html = await fetchPublic(c, p.link); if (!html) continue;
            const h = readHead(html); const name = strip(p.title?.raw ?? p.title?.rendered);
            const ex = strip(p.excerpt?.raw) || strip(p.content?.raw);
            if (!h.desc && ex.length >= 50) items.push({ id: `desc:${type}:${p.id}`, kind: 'seo_desc', plugin, label: `Meta description: ${name || p.link}`, target: p.link, before: '', after: (ex.length > 155 ? ex.slice(0, 155).replace(/\s+\S*$/, '') : ex).trim(), note: 'Draft from the page excerpt. Edit before applying.' });
            if (!h.title) items.push({ id: `title:${type}:${p.id}`, kind: 'seo_title', plugin, label: `Meta title: ${name || p.link}`, target: p.link, before: '', after: name.slice(0, 60), note: 'Draft from the page title. Edit before applying.' });
        }
    }
    return { plugin, items };
}
async function applySeo(c, it) {
    const [, type, idStr] = String(it.id).split(':'); const id = Number(idStr);
    if (!['pages', 'posts'].includes(type) || !Number.isInteger(id)) throw new Error('bad id');
    const field = it.kind === 'seo_title' ? 'title' : 'desc';
    const plugin = await detectSeoPlugin(c);
    if (!plugin) throw new Error('No Yoast or Rank Math found');
    const post = await c.api(`/wp/v2/${type}/${id}?context=edit&_fields=id,link,meta`);
    const key = FIELDS[plugin][field];
    const viaCore = !!(post.meta && key in post.meta); // field exposed to REST (needs the one-time snippet on real sites)
    const stored = post.meta && typeof post.meta[key] === 'string' ? post.meta[key] : null;
    const html0 = await fetchPublic(c, post.link); const cur = readHead(html0)[field === 'title' ? 'title' : 'desc'];
    if ((stored && stored.trim()) || cur) throw new Error('Already has a value, skipped (we only fill empty fields)');
    const value = String(it.after || '').trim().slice(0, field === 'title' ? 70 : 170);
    if (!value) throw new Error('Empty text');
    await writeMeta(c, plugin, type, id, field, value, viaCore);
    const html1 = await fetchPublic(c, post.link); const after = readHead(html1)[field === 'title' ? 'title' : 'desc'];
    const verified = after.includes(value.slice(0, 40));
    // Verified by reading the public page back. If not visible we report it and roll back so nothing half-applied stays behind.
    if (!verified) {
        await writeMeta(c, plugin, type, id, field, stored || '', viaCore).catch(() => {});
        throw new Error('The write did not show up on the live page (the plugin does not accept this field over REST, or a cache is serving the old page). Rolled back. Paste it manually from the report.');
    }
    return { id: it.id, kind: it.kind, plugin, type, postId: id, field, before: stored || '', viaCore };
}

// Applies only the approved items. Returns a backup so every change can be undone.
export async function apply(c, approved) {
    const done = [], failed = [], backup = [];
    for (const it of approved) {
        try {
            if (it.kind === 'image_alt') {
                const id = Number(String(it.id).split(':')[1]);
                if (!Number.isInteger(id)) throw new Error('bad id');
                const cur = await c.api(`/wp/v2/media/${id}?context=edit`);
                if ((cur.alt_text || '').trim()) { failed.push({ id: it.id, error: 'Image already has alt text, skipped' }); continue; }
                await c.api(`/wp/v2/media/${id}`, { method: 'POST', body: JSON.stringify({ alt_text: String(it.after).slice(0, 200) }) });
                backup.push({ id: it.id, kind: it.kind, before: cur.alt_text || '' }); done.push(it.id);
            } else if (it.kind === 'tagline') {
                const cur = await c.api('/wp/v2/settings');
                await c.api('/wp/v2/settings', { method: 'POST', body: JSON.stringify({ description: String(it.after).slice(0, 200) }) });
                backup.push({ id: it.id, kind: it.kind, before: cur.description || '' }); done.push(it.id);
            } else if (it.kind === 'seo_desc' || it.kind === 'seo_title') {
                backup.push(await applySeo(c, it)); done.push(it.id);
            } else failed.push({ id: it.id, error: 'Not an auto-applicable fix' });
        } catch (e) { failed.push({ id: it.id, error: e.message }); }
    }
    return { done, failed, backup };
}

export async function undo(c, backup) {
    const restored = [], failed = [];
    for (const b of backup) {
        try {
            if (b.kind === 'image_alt') await c.api(`/wp/v2/media/${Number(String(b.id).split(':')[1])}`, { method: 'POST', body: JSON.stringify({ alt_text: b.before }) });
            else if (b.kind === 'tagline') await c.api('/wp/v2/settings', { method: 'POST', body: JSON.stringify({ description: b.before }) });
            else if (b.kind === 'seo_desc' || b.kind === 'seo_title') await writeMeta(c, b.plugin, b.type, b.postId, b.field, b.before, b.viaCore);
            restored.push(b.id);
        } catch (e) { failed.push({ id: b.id, error: e.message }); }
    }
    return { restored, failed };
}

export const FIX_MATRIX = [
    { fix: 'Image alt text (media library)', mode: 'auto', why: 'Core REST field, reversible, nothing else is touched. Draft text comes from the file title, so it is shown for approval first.' },
    { fix: 'Site tagline', mode: 'auto', why: 'Core setting, reversible. Text is chosen by the user.' },
    { fix: 'Missing meta title / description (Yoast, Rank Math)', mode: 'auto', why: 'Only fills EMPTY fields, drafts shown for approval, verified on the live page, rolled back if it does not show, one-click undo. Yoast does not officially accept writes over REST, so on some sites this will report failure and stay manual.' },
    { fix: 'Rewriting existing titles and descriptions', mode: 'manual', why: 'Overwriting copy that already exists is an editorial decision.' },
    { fix: 'Canonical, Open Graph, JSON-LD schema', mode: 'manual', why: 'Theme or SEO plugin templates. Wrong edits can break every page.' },
    { fix: 'robots.txt, sitemap.xml, llms.txt', mode: 'manual', why: 'Server files or plugin settings; a mistake can de-index the site.' },
    { fix: 'HTTPS redirect, caching, compression, render-blocking scripts', mode: 'manual', why: 'Server, CDN or caching-plugin configuration; can take the site down.' },
    { fix: 'Headings, thin content, link text', mode: 'manual', why: 'Editorial decisions about the real content.' },
    { fix: 'Accessibility labels and landmarks', mode: 'manual', why: 'Theme markup changes.' },
];

// One-time snippet the site owner adds (Code Snippets plugin or functions.php). Without it WordPress ignores writes to SEO plugin fields over REST.
export const REST_META_SNIPPET = `foreach (['page', 'post'] as $t) {
  foreach (['rank_math_title', 'rank_math_description', '_yoast_wpseo_title', '_yoast_wpseo_metadesc'] as $k) {
    register_post_meta($t, $k, ['show_in_rest' => true, 'single' => true, 'type' => 'string', 'auth_callback' => function () { return current_user_can('edit_posts'); }]);
  }
}`;
