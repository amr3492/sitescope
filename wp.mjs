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
    return { api, base };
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
            restored.push(b.id);
        } catch (e) { failed.push({ id: b.id, error: e.message }); }
    }
    return { restored, failed };
}

export const FIX_MATRIX = [
    { fix: 'Image alt text (media library)', mode: 'auto', why: 'Core REST field, reversible, nothing else is touched. Draft text comes from the file title, so it is shown for approval first.' },
    { fix: 'Site tagline', mode: 'auto', why: 'Core setting, reversible. Text is chosen by the user.' },
    { fix: 'Meta title and description per page', mode: 'manual', why: 'Stored by the SEO plugin (Yoast, Rank Math), with different fields in each. Paste from the report.' },
    { fix: 'Canonical, Open Graph, JSON-LD schema', mode: 'manual', why: 'Theme or SEO plugin templates. Wrong edits can break every page.' },
    { fix: 'robots.txt, sitemap.xml, llms.txt', mode: 'manual', why: 'Server files or plugin settings; a mistake can de-index the site.' },
    { fix: 'HTTPS redirect, caching, compression, render-blocking scripts', mode: 'manual', why: 'Server, CDN or caching-plugin configuration; can take the site down.' },
    { fix: 'Headings, thin content, link text', mode: 'manual', why: 'Editorial decisions about the real content.' },
    { fix: 'Accessibility labels and landmarks', mode: 'manual', why: 'Theme markup changes.' },
];
