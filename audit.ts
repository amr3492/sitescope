export type Sev = 'high' | 'medium' | 'low';
export interface Issue { sev: Sev; area: string; title: string; why: string; fix: string; page?: string }
export interface PageInfo { url: string; title: string; metaDesc: string; h1: string[]; words: number; images: number; noAlt: number; issues: Issue[]; ok: boolean }
export interface Report { site: string; when: string; pages: PageInfo[]; siteIssues: Issue[]; score: number; notes: string[]; cms?: string; lighthouse?: { performance: number; accessibility: number; seo: number; bestPractices: number; lcp?: string; cls?: string; tbt?: string; fcp?: string } }

const PROXY = 'https://api.allorigins.win/raw?url=';

export let fetcher: (u: string) => Promise<string | null> = async () => null;
export function setFetcher(f: (u: string) => Promise<string | null>) { fetcher = f; }
async function get(url: string): Promise<string | null> { return fetcher(url); }

export function normalize(input: string): string | null {
    let s = input.trim();
    if (!s) return null;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try { const u = new URL(s); if (!u.hostname.includes('.')) return null; u.hash = ''; return u.toString(); } catch { return null; }
}

const q = (d: Document, s: string) => d.querySelector(s);
const attr = (d: Document, s: string, a: string) => (q(d, s)?.getAttribute(a) || '').trim();
const esc = (s: string) => s.replace(/"/g, '&quot;');

function analyzePage(url: string, html: string, origin: string): { info: PageInfo; links: string[] } {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const issues: Issue[] = [];
    const add = (sev: Sev, area: string, title: string, why: string, fix: string) => issues.push({ sev, area, title, why, fix, page: url });
    const title = (d.title || '').trim();
    const desc = attr(d, 'meta[name="description"]', 'content');
    const h1s = Array.from(d.querySelectorAll('h1')).map(h => (h.textContent || '').trim()).filter(Boolean);
    const guess = h1s[0] || title || 'Your page topic';

    if (!title) add('high', 'Title', 'Missing title tag', 'The title is the main link text in Google results and a top ranking signal.', `<title>${guess} | Brand Name</title>`);
    else if (title.length < 30) add('medium', 'Title', `Title is short (${title.length} characters)`, 'Short titles waste space. Aim for 50 to 60 characters with the main keyword near the start.', `<title>${title} | add a keyword and your brand</title>`);
    else if (title.length > 60) add('low', 'Title', `Title is long (${title.length} characters)`, 'Google cuts titles around 60 characters, so the end is hidden.', `<title>${title.slice(0, 55).trim()}...</title>  <!-- shorten, keep the main keyword first -->`);

    if (!desc) add('high', 'Meta description', 'Missing meta description', 'Without it Google picks random text for the snippet, which lowers clicks.', `<meta name="description" content="${esc('One clear sentence, 140 to 155 characters, about ' + guess.toLowerCase() + ' and why to click.')}">`);
    else if (desc.length < 70) add('medium', 'Meta description', `Meta description is short (${desc.length})`, 'Use 140 to 155 characters to fill the snippet.', `<meta name="description" content="${esc(desc + ' Add benefits, a keyword and a call to action.')}">`);
    else if (desc.length > 160) add('low', 'Meta description', `Meta description is long (${desc.length})`, 'It will be cut in results after about 160 characters.', `<meta name="description" content="${esc(desc.slice(0, 150).trim())}...">`);

    if (h1s.length === 0) add('high', 'Headings', 'No H1 heading', 'Each page needs one H1 that states the topic.', `<h1>${guess}</h1>`);
    else if (h1s.length > 1) add('medium', 'Headings', `${h1s.length} H1 headings`, 'Use one H1 and turn the others into H2.', `<!-- keep: --> <h1>${h1s[0]}</h1>\n<!-- change the other ${h1s.length - 1} to --> <h2>...</h2>`);
    const levels = Array.from(d.querySelectorAll('h1,h2,h3,h4,h5,h6')).map(h => Number(h.tagName[1]));
    if (levels.some((l, i) => i > 0 && l - levels[i - 1] > 1)) add('low', 'Headings', 'Heading levels skip (for example H2 to H4)', 'A clean outline helps search engines and screen readers.', 'Use H2 under H1, H3 under H2, with no skipped levels.');

    const canon = attr(d, 'link[rel="canonical"]', 'href');
    if (!canon) add('medium', 'Canonical', 'No canonical link', 'Prevents duplicate-content issues from URL variations.', `<link rel="canonical" href="${url}">`);
    if (!attr(d, 'meta[name="viewport"]', 'content')) add('high', 'Mobile', 'Missing viewport meta tag', 'Google ranks by the mobile version. Without this the page is not mobile friendly.', '<meta name="viewport" content="width=device-width, initial-scale=1">');
    if (!d.documentElement.getAttribute('lang')) add('medium', 'Language', 'Missing lang attribute on <html>', 'Tells search engines and browsers the page language.', '<html lang="en">  <!-- use "ar" for Arabic pages -->');
    if (/noindex/i.test(attr(d, 'meta[name="robots"]', 'content'))) add('high', 'Indexing', 'Page is set to noindex', 'Google will not show this page in results.', '<!-- remove this tag if the page should rank --> <meta name="robots" content="noindex">');
    if (!attr(d, 'meta[property="og:title"]', 'content') || !attr(d, 'meta[property="og:image"]', 'content')) add('medium', 'Social', 'Open Graph tags missing or incomplete', 'Controls the preview when the page is shared on Facebook, WhatsApp and LinkedIn.', `<meta property="og:title" content="${esc(title || guess)}">\n<meta property="og:description" content="${esc(desc || 'Short description')}">\n<meta property="og:image" content="${origin}/path-to-1200x630-image.jpg">\n<meta property="og:url" content="${url}">\n<meta property="og:type" content="website">`);
    if (!attr(d, 'meta[name="twitter:card"]', 'content')) add('low', 'Social', 'No Twitter/X card tag', 'Gives a large image preview on X.', '<meta name="twitter:card" content="summary_large_image">');
    if (!q(d, 'script[type="application/ld+json"]')) add('low', 'Structured data', 'No JSON-LD structured data', 'Schema markup can unlock rich results.', `<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"Organization","name":"Brand Name","url":"${origin}","logo":"${origin}/logo.png"}\n</script>`);
    if (!q(d, 'link[rel~="icon"]')) add('low', 'Branding', 'No favicon declared', 'Favicons show in mobile search results.', '<link rel="icon" href="/favicon.ico">');

    const imgs = Array.from(d.querySelectorAll('img'));
    const noAlt = imgs.filter(i => !(i.getAttribute('alt') || '').trim());
    if (noAlt.length) add('medium', 'Images', `${noAlt.length} of ${imgs.length} images have no alt text`, 'Alt text helps image search and accessibility.', noAlt.slice(0, 6).map(i => `<img src="${(i.getAttribute('src') || '').slice(0, 80)}" alt="Describe what the image shows">`).join('\n'));
    const noDims = imgs.filter(i => !i.getAttribute('width') || !i.getAttribute('height'));
    if (imgs.length > 3 && noDims.length > imgs.length / 2) add('low', 'Performance', 'Most images have no width and height', 'Causes layout shift (CLS), a Core Web Vitals metric.', '<img src="..." alt="..." width="800" height="600" loading="lazy">');

    const text = (d.body?.textContent || '').replace(/\s+/g, ' ').trim();
    const words = text ? text.split(' ').length : 0;
    if (words < 300) add('medium', 'Content', `Thin content (about ${words} words)`, 'Pages under about 300 words rarely rank for competitive terms.', 'Add useful sections: what you offer, who it is for, FAQs, proof (reviews, numbers), and a clear call to action.');

    const anchors = Array.from(d.querySelectorAll('a[href]'));
    const emptyA = anchors.filter(a => !(a.textContent || '').trim() && !a.getAttribute('aria-label') && !a.querySelector('img[alt]:not([alt=""])'));
    if (emptyA.length) add('low', 'Links', `${emptyA.length} links have no text`, 'Anchor text tells Google what the target page is about.', '<a href="/page" aria-label="Describe the destination">...</a>');
    const generic = anchors.filter(a => /^(click here|here|read more|more|اضغط هنا)$/i.test((a.textContent || '').trim()));
    if (generic.length) add('low', 'Links', `${generic.length} links use generic text such as "read more"`, 'Descriptive anchors rank better.', '<a href="/services/web-design">Web design services in Cairo</a>');
    if (/^https:/.test(url) && /(src|href)=["']http:\/\//i.test(html)) add('medium', 'Security', 'Mixed content: http:// resources on an https page', 'Browsers can block them and show warnings.', 'Change every http:// resource URL to https://');
    if (/<(font|center|marquee)\b/i.test(html)) add('low', 'Code', 'Outdated HTML tags found (font, center or marquee)', 'Use CSS instead.', '/* replace with CSS */ .centered { text-align: center; }');


    // Performance (from the HTML itself)
    const kb = Math.round(html.length / 1024);
    if (kb > 300) add('medium', 'Performance', `Large HTML document (${kb} KB)`, 'Heavy HTML slows first render on mobile.', 'Remove inline scripts/styles and unused markup, enable gzip or brotli on the server.');
    const blocking = Array.from(d.querySelectorAll('head script[src]')).filter(x => !x.hasAttribute('async') && !x.hasAttribute('defer') && x.getAttribute('type') !== 'module');
    if (blocking.length) add('medium', 'Performance', `${blocking.length} render-blocking scripts in <head>`, 'They delay the first paint.', blocking.slice(0, 5).map(x => `<script src="${(x.getAttribute('src') || '').slice(0, 90)}" defer></script>`).join('\n'));
    const eager = imgs.slice(2).filter(i => i.getAttribute('loading') !== 'lazy');
    if (eager.length > 3) add('low', 'Performance', `${eager.length} below-the-fold images are not lazy-loaded`, 'Lazy loading saves bandwidth and speeds up the first view.', '<img src="..." alt="..." loading="lazy" decoding="async">');
    if (d.querySelectorAll('link[rel="stylesheet"]').length > 4) add('low', 'Performance', 'More than 4 separate CSS files', 'Each file is another request. Combine or inline critical CSS.', '<!-- merge the stylesheets into one minified file -->');
    // Accessibility
    const unl = Array.from(d.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')).filter(el => { const id = el.getAttribute('id'); return !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.closest('label') && !(id && d.querySelector(`label[for="${id}"]`)); });
    if (unl.length) add('medium', 'Accessibility', `${unl.length} form fields have no label`, 'Screen readers cannot announce them.', '<label for="email">Email</label>\n<input id="email" type="email" name="email">');
    const nb = Array.from(d.querySelectorAll('button')).filter(b => !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title'));
    if (nb.length) add('medium', 'Accessibility', `${nb.length} buttons have no accessible name`, 'Icon-only buttons need a text label.', '<button aria-label="Open menu">...</button>');
    if (!q(d, 'main, [role="main"]')) add('low', 'Accessibility', 'No <main> landmark', 'Landmarks let keyboard and screen-reader users jump to content.', '<main>\n  <!-- primary page content -->\n</main>');
    if (Array.from(d.querySelectorAll('iframe')).some(f => !f.getAttribute('title'))) add('low', 'Accessibility', 'iframes without a title', 'Give each iframe a descriptive title.', '<iframe src="..." title="Describe the embedded content"></iframe>');
    if (Array.from(d.querySelectorAll('[tabindex]')).some(e => Number(e.getAttribute('tabindex')) > 0)) add('low', 'Accessibility', 'Positive tabindex values used', 'They break the natural keyboard order.', 'Use tabindex="0" or remove it, and order the DOM logically.');
    // Structured data validity
    const ld = Array.from(d.querySelectorAll('script[type="application/ld+json"]'));
    ld.forEach(sc => { try { JSON.parse(sc.textContent || ''); } catch { add('high', 'Structured data', 'JSON-LD block has invalid JSON', 'Google ignores broken structured data.', 'Validate at https://validator.schema.org and fix the syntax (commas, quotes).'); } });
    if (!attr(d, 'link[rel="alternate"][hreflang]', 'hreflang') && /ar|en/.test(d.documentElement.getAttribute('lang') || '') && false) add('low', 'International', '', '', '');
    const links: string[] = [];
    for (const a of anchors) {
        try {
            const u = new URL(a.getAttribute('href')!, url);
            if (u.origin === origin && /^https?:$/.test(u.protocol) && !/\.(pdf|jpg|jpeg|png|gif|webp|svg|zip|mp4|css|js)$/i.test(u.pathname)) { u.hash = ''; links.push(u.toString()); }
        } catch { /* skip */ }
    }
    return { info: { url, title, metaDesc: desc, h1: h1s, words, images: imgs.length, noAlt: noAlt.length, issues, ok: true }, links };
}

export async function runAudit(input: string, progress: (m: string) => void, opts: { maxPages?: number } = {}): Promise<Report> {
    const start = normalize(input);
    if (!start) throw new Error('That does not look like a website address. Try example.com');
    const origin = new URL(start).origin;
    const notes: string[] = [];
    let lighthouse: Report['lighthouse'];
    let cms: string | undefined;
    const siteIssues: Issue[] = [];
    progress('Fetching the home page...');
    const home = await get(start);
    if (!home) throw new Error('Could not fetch that page after 2 tries. The site may block automated access, be slow, be down, or the address is wrong. Try the exact home page address, or run it again.');
    const pages: PageInfo[] = [];
    const first = analyzePage(start, home, origin);
    if (/wp-content|wp-includes|content="WordPress/i.test(home)) cms = 'WordPress'; else if (/cdn\.shopify\.com|Shopify\.theme/i.test(home)) cms = 'Shopify'; else if (/wixstatic|wix\.com/i.test(home)) cms = 'Wix';
    pages.push(first.info);
    const seen = new Set([start, start.replace(/\/$/, ''), start + '/']);
    let queue = Array.from(new Set(first.links));

    progress('Checking robots.txt and sitemap...');
    const [robots, sitemap] = await Promise.all([get(origin + '/robots.txt'), get(origin + '/sitemap.xml')]);
    const looksHtml = (s: string | null) => !!s && /<html|<!doctype/i.test(s.slice(0, 300));
    if (!robots || looksHtml(robots)) siteIssues.push({ sev: 'medium', area: 'Crawling', title: 'No robots.txt found', why: 'It tells crawlers what to skip and where your sitemap is.', fix: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml` });
    else {
        if (blocksAll(robots)) siteIssues.push({ sev: 'high', area: 'Crawling', title: 'robots.txt blocks the whole site', why: 'A "Disallow: /" line stops search engines from crawling anything.', fix: 'User-agent: *\nAllow: /' });
        if (!/sitemap:/i.test(robots)) siteIssues.push({ sev: 'low', area: 'Crawling', title: 'robots.txt does not point to a sitemap', why: 'Listing the sitemap helps crawlers find all pages.', fix: `Sitemap: ${origin}/sitemap.xml` });
    }
    if (!sitemap || looksHtml(sitemap) || !/<urlset|<sitemapindex/i.test(sitemap)) siteIssues.push({ sev: 'medium', area: 'Crawling', title: 'No sitemap.xml found', why: 'A sitemap lists the pages you want indexed. Submit it in Google Search Console.', fix: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n  <url><loc>${origin}/about</loc></url>\n</urlset>` });
    else {
        const locs = Array.from(sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)).map(m => m[1]).filter(u => { try { return new URL(u).origin === origin && !u.endsWith('.xml'); } catch { return false; } });
        notes.push(`Sitemap lists ${locs.length} page URLs.`);
        queue = Array.from(new Set([...queue, ...locs.slice(0, 20)]));
    }

    if (robots && !looksHtml(robots)) {
        const bots = ['GPTBot', 'ChatGPT-User', 'ClaudeBot', 'anthropic-ai', 'Google-Extended', 'PerplexityBot', 'CCBot', 'Bytespider'];
        const blockedBots = bots.filter(b => new RegExp(`user-agent:\\s*${b}[^]*?disallow:\\s*/\\s*(\\n|$)`, 'i').test(robots));
        notes.push(blockedBots.length ? `AI crawlers blocked in robots.txt: ${blockedBots.join(', ')}.` : 'AI crawlers (GPTBot, ClaudeBot, Google-Extended, PerplexityBot) are not blocked in robots.txt.');
        if (blockedBots.length) siteIssues.push({ sev: 'low', area: 'AI visibility', title: `robots.txt blocks AI crawlers (${blockedBots.length})`, why: 'Blocked bots cannot cite or recommend the site in AI answers. Keep this only if intentional.', fix: blockedBots.map(b => `User-agent: ${b}\nAllow: /`).join('\n\n') });
    }
    const llms = await get(origin + '/llms.txt');
    if (!llms || looksHtml(llms)) siteIssues.push({ sev: 'low', area: 'AI visibility', title: 'No llms.txt file', why: 'An emerging convention that points AI tools to your most important pages. Not a ranking factor yet, cheap to add.', fix: `# Brand Name\n> One-sentence description of the business.\n\n## Key pages\n- [Services](${origin}/services): what you offer\n- [About](${origin}/about): who you are\n- [Contact](${origin}/contact): how to reach you` });
    progress('Running Google PageSpeed (can take 20 seconds)...');
    try {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 45000);
        const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?key=${(globalThis as any).process?.env?.PSI_KEY || ''}&strategy=mobile&category=performance&category=accessibility&category=seo&category=best-practices&url=${encodeURIComponent(start)}`, { signal: ctl.signal });
        clearTimeout(tm);
        if (r.ok) {
            const j = await r.json(); const lh = j.lighthouseResult; const cat = lh.categories; const a = lh.audits;
            const sc = (k: string) => Math.round((cat[k]?.score ?? 0) * 100);
            lighthouse = { performance: sc('performance'), accessibility: sc('accessibility'), seo: sc('seo'), bestPractices: sc('best-practices'), lcp: a['largest-contentful-paint']?.displayValue, cls: a['cumulative-layout-shift']?.displayValue, tbt: a['total-blocking-time']?.displayValue, fcp: a['first-contentful-paint']?.displayValue };
            if (lighthouse.performance < 50) siteIssues.push({ sev: 'high', area: 'Performance', title: `Mobile speed score is ${lighthouse.performance}/100`, why: 'Slow pages lose rankings and visitors. LCP ' + lighthouse.lcp + ', total blocking time ' + lighthouse.tbt + '.', fix: 'Compress images (WebP/AVIF), defer JavaScript, enable caching and a CDN, remove unused CSS/JS. Open the full Lighthouse report: https://pagespeed.web.dev/analysis?url=' + encodeURIComponent(start) });
            else if (lighthouse.performance < 90) siteIssues.push({ sev: 'medium', area: 'Performance', title: `Mobile speed score is ${lighthouse.performance}/100`, why: 'Room to improve. LCP ' + lighthouse.lcp + ', CLS ' + lighthouse.cls + '.', fix: 'See details: https://pagespeed.web.dev/analysis?url=' + encodeURIComponent(start) });
        } else notes.push('Google PageSpeed did not respond (quota or error), so lab speed metrics are missing. HTML-level performance checks still ran.');
    } catch { notes.push('Google PageSpeed timed out, so lab speed metrics are missing. HTML-level performance checks still ran.'); }
    if (!start.startsWith('https://')) siteIssues.push({ sev: 'high', area: 'Security', title: 'Site is served over http, not https', why: 'HTTPS is a ranking signal and browsers mark http sites "Not secure".', fix: '# Apache .htaccess\nRewriteEngine On\nRewriteCond %{HTTPS} off\nRewriteRule ^(.*)$ https://%{HTTP_HOST}/$1 [R=301,L]' });

    const todo = queue.filter(u => !seen.has(u) && !seen.has(u.replace(/\/$/, ''))).slice(0, Math.max(0, (opts.maxPages ?? 8) - 1));
    for (let i = 0; i < todo.length; i++) {
        progress(`Analyzing page ${i + 2} of ${todo.length + 1}...`);
        seen.add(todo[i]);
        const h = await get(todo[i]);
        if (!h) { notes.push(`Could not fetch ${todo[i]}`); continue; }
        pages.push(analyzePage(todo[i], h, origin).info);
    }
    // duplicates across pages
    const dup = (key: 'title' | 'metaDesc', label: string, area: string) => {
        const m = new Map<string, PageInfo[]>();
        pages.forEach(p => { if (p[key]) m.set(p[key], [...(m.get(p[key]) || []), p]); });
        m.forEach((ps, v) => { if (ps.length > 1) siteIssues.push({ sev: 'medium', area, title: `${ps.length} pages share the same ${label}`, why: 'Each page needs its own, or Google cannot tell them apart.', fix: `Duplicate: "${v.slice(0, 80)}"\nPages:\n${ps.map(p => p.url).join('\n')}` }); });
    };
    dup('title', 'title', 'Title'); dup('metaDesc', 'meta description', 'Meta description');
    if (pages.length < 2) notes.push('Only one page could be analyzed. Internal links may be loaded by JavaScript, which this tool cannot see.');
    notes.push('Checks run on the HTML each page serves. Speed, backlinks and keyword rankings are not measured here.');

    const all = [...siteIssues, ...pages.flatMap(p => p.issues)];
    const pen = { high: 6, medium: 3, low: 1 } as const;
    const per = all.reduce((s, i) => s + pen[i.sev], 0) / pages.length;
    const score = Math.max(0, Math.min(100, Math.round(100 - per * 2.2)));
    return { site: origin, when: new Date().toISOString().slice(0, 10), pages, siteIssues, score, notes, lighthouse, cms };
}

export function allIssues(r: Report): Issue[] {
    const o = { high: 0, medium: 1, low: 2 };
    return [...r.siteIssues, ...r.pages.flatMap(p => p.issues)].sort((a, b) => o[a.sev] - o[b.sev]);
}

export function toMarkdown(r: Report): string {
    const gs = groupIssues(r); const ms = moduleScores(r);
    const c = (x: Sev) => gs.filter(g => g.sev === x).length;
    const L: string[] = [`# SEO Audit Report: ${r.site}`, '', `Date: ${r.when}`, `Pages analyzed: ${r.pages.length}`, `Overall health: ${r.score}/100`, ...(r.cms ? [`Platform detected: ${r.cms}`] : []), '', '## Executive summary', '', `- Critical: ${c('high')}`, `- Warnings: ${c('medium')}`, `- Info: ${c('low')}`, ...(r.lighthouse ? [`- Google Lighthouse (mobile): performance ${r.lighthouse.performance}, accessibility ${r.lighthouse.accessibility}, SEO ${r.lighthouse.seo}, best practices ${r.lighthouse.bestPractices}; LCP ${r.lighthouse.lcp}, CLS ${r.lighthouse.cls}, TBT ${r.lighthouse.tbt}`] : []), '', '## Module scores', '', '| Module | Score | Issues |', '|---|---|---|', ...ms.map(m => `| ${m.module} | ${m.score} | ${m.issues} |`), '', '## Top issues to fix first', '', ...gs.slice(0, 5).map((g, n) => `${n + 1}. [${SEV_LABEL[g.sev]}] ${g.title} (${g.module}, ${g.pages.length || 'site-wide'} pages)`), '', '## Pages crawled', '', ...r.pages.map(p => `- ${p.url}: "${p.title || 'no title'}", ${p.words} words, ${p.issues.length} issues`), '', '## Findings by module', ''];
    MODULES.forEach(mod => {
        const g = gs.filter(x => x.module === mod); if (!g.length) return;
        L.push(`### ${mod}`, '');
        g.forEach(x => L.push(`**[${SEV_LABEL[x.sev]}] ${x.title}**`, `- Where it goes: ${x.where}`, `- Affects: ${x.pages.length ? x.pages.join(', ') : 'whole site'}`, `- Why it matters: ${x.why}`, '- Fix:', '```', x.fix, '```', ''));
    });
    if (r.cms === 'WordPress') { L.push('## Optional: WordPress shortcuts', '', ...WP_PLUGINS.map(w => `- ${w[0]}: ${w[1]}`), ''); }
    L.push('## Scope', '', ...r.notes.map(n => `- ${n}`), '- Not measured: backlinks, keyword volumes, rank tracking (need paid data).');
    return L.join('\n');
}

export function toCompact(r: Report): unknown {
    return { site: r.site, score: r.score, lighthouse: r.lighthouse, pages: r.pages.map(p => p.url), issues: groupIssues(r).slice(0, 40).map(i => ({ s: i.sev, m: i.module, t: i.title, n: i.pages.length })) };
}


export const MODULES = ['Site health', 'Crawlability', 'Meta tags', 'Headings', 'Content', 'Images', 'Links', 'Performance', 'Security', 'Accessibility', 'Structured data', 'Social', 'AI visibility', 'Local SEO'] as const;
const MAP: Record<string, string> = { 'Title': 'Meta tags', 'Meta description': 'Meta tags', 'Branding': 'Meta tags', 'Headings': 'Headings', 'Canonical': 'Site health', 'Indexing': 'Site health', 'Language': 'Site health', 'Mobile': 'Site health', 'Code': 'Site health', 'Crawling': 'Crawlability', 'Social': 'Social', 'Structured data': 'Structured data', 'Images': 'Images', 'Content': 'Content', 'Links': 'Links', 'Performance': 'Performance', 'Security': 'Security', 'Accessibility': 'Accessibility', 'AI visibility': 'AI visibility' };
const WHERE: Record<string, string> = {
    'Meta tags': 'Inside <head> of the affected page template (any stack: HTML file, React Helmet / Next.js metadata, Laravel layout, Shopify theme.liquid, etc.)',
    'Headings': 'In the page body markup or CMS page editor',
    'Site health': 'Inside <head> (or the <html> tag) of the page template',
    'Crawlability': 'A file at the site root: https://yoursite.com/robots.txt or /sitemap.xml (upload via hosting, FTP or your framework public folder)',
    'Images': 'On each <img> tag in the page markup, or the alt field in your CMS media library',
    'Performance': 'Template <head>/script tags, plus server or CDN settings (gzip/brotli, cache headers)',
    'Security': 'Server or hosting config (redirects, HTTPS), and the resource URLs in your templates',
    'Accessibility': 'In the page markup next to the affected element',
    'Structured data': 'Before </head> or </body> of the page template, as a script tag',
    'Social': 'Inside <head> of the page template',
    'AI visibility': 'A file at the site root (robots.txt or /llms.txt)',
    'Links': 'On the affected <a> tags in page markup',
    'Content': 'The page copy, edited in your CMS or source files',
    'Local SEO': 'Page template head, plus your Google Business Profile',
};
export const SEV_LABEL: Record<Sev, string> = { high: 'Critical', medium: 'Warning', low: 'Info' };
export interface Group { where: string; key: string; sev: Sev; module: string; title: string; why: string; fix: string; pages: string[]; count: number }
export function groupIssues(r: Report): Group[] {
    const m = new Map<string, Group>();
    for (const i of [...r.siteIssues, ...r.pages.flatMap(p => p.issues)]) {
        const key = i.area + '|' + i.title.replace(/\d+/g, 'N');
        const g = m.get(key);
        if (g) { if (i.page && !g.pages.includes(i.page)) g.pages.push(i.page); }
        else m.set(key, { where: WHERE[MAP[i.area] || i.area] || 'In your page template or page source', key, sev: i.sev, module: MAP[i.area] || i.area, title: i.title.replace(/^\d+ /, 'Some ').replace(/\(\d+[^)]*\)/, '').trim(), why: i.why, fix: i.fix, pages: i.page ? [i.page] : [], count: 0 });
    }
    const o = { high: 0, medium: 1, low: 2 };
    const out = Array.from(m.values()); out.forEach(g => { g.count = g.pages.length; });
    return out.sort((a, b) => o[a.sev] - o[b.sev] || b.count - a.count);
}
export function moduleScores(r: Report): { module: string; score: number; issues: number }[] {
    const gs = groupIssues(r); const pen = { high: 30, medium: 12, low: 4 };
    const mods = MODULES.map(mod => { const g = gs.filter(x => x.module === mod); return { module: mod, score: Math.max(0, 100 - g.reduce((s, x) => s + pen[x.sev], 0)), issues: g.length }; });
    if (r.lighthouse) { const p = mods.find(x => x.module === 'Performance')!; p.score = r.lighthouse.performance; const a = mods.find(x => x.module === 'Accessibility')!; a.score = Math.min(a.score, r.lighthouse.accessibility); }
    return mods;
}
export const WP_PLUGINS = [
    ['Titles, meta descriptions, canonical, Open Graph, schema, sitemap.xml', 'Yoast SEO or Rank Math: set templates once and fix per page in the editor sidebar.'],
    ['Image alt text and compression, lazy loading', 'Edit alt in Media Library; ShortPixel or Imagify for WebP; WordPress lazy-loads images by default.'],
    ['Speed (render-blocking scripts, caching)', 'WP Rocket, LiteSpeed Cache or W3 Total Cache: enable defer JS, minify, page cache.'],
    ['robots.txt and noindex', 'Settings > Reading: untick "Discourage search engines". Yoast/Rank Math > Tools edits robots.txt.'],
    ['HTTPS redirect', 'Settings > General: use https URLs, then Really Simple SSL to force redirect.'],
];

// True only when the group that applies to every crawler ("User-agent: *") disallows the whole site.
export function blocksAll(robots: string): boolean {
    let applies = false, lastWasAgent = false;
    for (const raw of robots.split(/\r?\n/)) {
        const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
        const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
        const k = m[1].toLowerCase(), v = m[2].trim();
        if (k === 'user-agent') { if (!lastWasAgent) applies = false; if (v === '*') applies = true; lastWasAgent = true; continue; }
        lastWasAgent = false;
        if (applies && k === 'disallow' && v === '/') return true;
    }
    return false;
}
