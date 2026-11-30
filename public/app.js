import { groupIssues, moduleScores, toMarkdown, WP_PLUGINS } from '/audit.mjs';

const T = {
 ar: { dir: 'rtl', title: 'فحص السيو لأي موقع', sub: 'حط لينك الموقع، وخد تقرير بدرجات لكل موديول ومشاكل مرتبة بالخطورة، وكل مشكلة معاها الحل جاهز للنسخ ومكانه.', ph: 'example.com', go: 'افحص', busy: 'جاري الفحص... ممكن ياخد حوالي دقيقة', health: 'صحة الموقع', pages: 'صفحات', critical: 'حرجة', warning: 'تحذيرات', info: 'ملاحظات', mods: 'درجات الموديولات', top: 'أهم المشاكل للإصلاح الأول', crawled: 'الصفحات التي تم فحصها', copyFix: 'انسخ الحل', copied: 'تم النسخ', where: 'مكانه', affects: 'يؤثر على', whole: 'الموقع كله', pdf: 'تنزيل التقرير PDF', md: 'تنزيل Markdown', html: 'تنزيل HTML', lang: 'English', issues: 'مشكلة', limits: 'ما لا تقيسه الأداة', limitsTxt: 'الباك لينكس، حجم البحث عن الكلمات، وتتبع الترتيب (بيانات مدفوعة من Ahrefs وSemrush). الصفحات المبنية بالجافاسكربت فقط قد تظهر فارغة. الفحص حتى 8 صفحات في المرة.', paidT: 'النسخة المدفوعة: اربط موقع العميل وطبّق الإصلاحات', paidTxt: 'تدعم حاليًا مواقع ووردبريس. الأداة تعرض لك قبل وبعد كل تغيير، وتطبق اللي توافق عليه بس، وفيه زر تراجع. كلمة المرور بتتبعت للتطبيق لحظيًا ومش بتتخزن.', code: 'كود الاشتراك', site: 'رابط موقع ووردبريس', user: 'اسم المستخدم', appPw: 'Application Password', conn: 'اتصال', plan: 'اعرض التغييرات المتاحة', apply: 'طبّق المحدد', undo: 'تراجع عن آخر تطبيق', matrix: 'إيه اللي بيتطبق تلقائي وإيه يدوي', auto: 'تلقائي', manual: 'يدوي', tagline: 'نص جديد لوصف الموقع (اختياري)', none: 'مفيش تغييرات تلقائية متاحة حاليًا', locked: 'مقفول: محتاج كود الاشتراك', mkt: 'الموديول', sev: { high: 'حرج', medium: 'تحذير', low: 'ملاحظة' } },
 en: { dir: 'ltr', title: 'SEO audit for any website', sub: 'Paste a site address. Get a score per module and issues ranked by severity, each with a copy-paste fix and where it goes.', ph: 'example.com', go: 'Analyze', busy: 'Analyzing... this can take about a minute', health: 'Site health', pages: 'pages', critical: 'critical', warning: 'warnings', info: 'info', mods: 'Module scores', top: 'Top issues to fix first', crawled: 'Pages crawled', copyFix: 'Copy fix', copied: 'Copied', where: 'Where it goes', affects: 'Affects', whole: 'whole site', pdf: 'Download PDF report', md: 'Download Markdown', html: 'Download HTML', lang: 'العربية', issues: 'issues', limits: 'What this tool does not measure', limitsTxt: 'Backlinks, keyword volumes and rank tracking (paid data from Ahrefs and Semrush). JavaScript-only pages may look empty. Up to 8 pages per run.', paidT: 'Paid plan: connect a client site and apply fixes', paidTxt: 'WordPress sites for now. You see before and after for every change, only approved items are applied, and there is an undo. The password is sent for this request only and is never stored.', code: 'Plan code', site: 'WordPress site address', user: 'Username', appPw: 'Application Password', conn: 'Connect', plan: 'Show available changes', apply: 'Apply selected', undo: 'Undo last apply', matrix: 'What applies automatically and what stays manual', auto: 'Auto', manual: 'Manual', tagline: 'New site tagline (optional)', none: 'No automatic changes available right now', locked: 'Locked: plan code required', mkt: 'Module', sev: { high: 'Critical', medium: 'Warning', low: 'Info' } },
};
const MOD_AR = { 'Site health': 'صحة الموقع', Crawlability: 'الزحف والأرشفة', 'Meta tags': 'الوسوم الوصفية', Headings: 'العناوين', Content: 'المحتوى', Images: 'الصور', Links: 'الروابط', Performance: 'السرعة', Security: 'الأمان', Accessibility: 'سهولة الوصول', 'Structured data': 'البيانات المنظمة', Social: 'السوشيال', 'AI visibility': 'ظهور الذكاء الاصطناعي', 'Local SEO': 'السيو المحلي' };
// [pattern on English title, Arabic title, Arabic reason]
const AR = [
 [/^Missing title/, 'عنوان الصفحة (title) غير موجود', 'العنوان هو أهم نص يظهر في نتائج جوجل وعامل ترتيب رئيسي.'],
 [/^Title is short/, 'عنوان الصفحة قصير', 'استخدم 50 إلى 60 حرف مع الكلمة المفتاحية في البداية.'],
 [/^Title is long/, 'عنوان الصفحة طويل', 'جوجل يقص العنوان بعد حوالي 60 حرف.'],
 [/^Missing meta description/, 'وصف الميتا (meta description) غير موجود', 'من غيره جوجل يختار نص عشوائي وده بيقلل النقرات.'],
 [/^Meta description is short/, 'وصف الميتا قصير', 'استخدم 140 إلى 155 حرف.'],
 [/^Meta description is long/, 'وصف الميتا طويل', 'هيتقص بعد حوالي 160 حرف.'],
 [/^No H1/, 'مفيش عنوان H1', 'كل صفحة محتاجة H1 واحد يوضح الموضوع.'],
 [/H1 headings/, 'أكتر من H1 في الصفحة', 'استخدم H1 واحد وحوّل الباقي لـ H2.'],
 [/Heading levels skip/, 'مستويات العناوين متخطية', 'رتّب العناوين H2 تحت H1 ثم H3 بدون تخطي.'],
 [/^No canonical/, 'مفيش رابط canonical', 'يمنع مشاكل المحتوى المكرر.'],
 [/viewport/, 'وسم viewport غير موجود', 'جوجل يرتب حسب نسخة الموبايل، والصفحة من غيره غير متوافقة.'],
 [/lang attribute/, 'خاصية lang غير موجودة', 'تعرّف محركات البحث بلغة الصفحة.'],
 [/noindex/, 'الصفحة مضبوطة noindex', 'جوجل لن يعرضها في النتائج.'],
 [/Open Graph/, 'وسوم Open Graph ناقصة', 'تتحكم في شكل المشاركة على فيسبوك وواتساب ولينكدإن.'],
 [/Twitter/, 'وسم بطاقة تويتر/X غير موجود', 'يعطي معاينة بصورة كبيرة.'],
 [/JSON-LD structured data/, 'مفيش بيانات منظمة JSON-LD', 'تفتح نتائج غنية في جوجل.'],
 [/invalid JSON/, 'بلوك JSON-LD فيه خطأ', 'جوجل يتجاهل البيانات المكسورة.'],
 [/favicon/, 'الأيقونة (favicon) غير معرّفة', 'تظهر في نتائج البحث على الموبايل.'],
 [/alt text/, 'صور بدون نص بديل (alt)', 'النص البديل يساعد بحث الصور وسهولة الوصول.'],
 [/width and height/, 'معظم الصور بدون عرض وارتفاع', 'يسبب قفزة في التصميم (CLS).'],
 [/Thin content/, 'محتوى قليل', 'الصفحات أقل من 300 كلمة نادرًا ما تتصدر.'],
 [/links have no text/, 'روابط بدون نص', 'نص الرابط يوضح لجوجل محتوى الصفحة المستهدفة.'],
 [/generic text/, 'روابط بنص عام مثل "اقرأ المزيد"', 'النص الوصفي يحسن الترتيب.'],
 [/Mixed content/, 'محتوى مختلط http داخل صفحة https', 'المتصفح قد يحجبه ويعرض تحذير.'],
 [/Outdated HTML/, 'وسوم HTML قديمة', 'استخدم CSS بدلها.'],
 [/Large HTML/, 'ملف HTML كبير', 'يبطّئ العرض الأول على الموبايل.'],
 [/render-blocking/, 'سكربتات تعطل ظهور الصفحة', 'تؤخر أول عرض للصفحة.'],
 [/lazy-loaded/, 'صور بدون تحميل كسول', 'التحميل الكسول يوفر بيانات ويسرّع الصفحة.'],
 [/separate CSS/, 'ملفات CSS كثيرة', 'كل ملف طلب إضافي. ادمجها.'],
 [/form fields have no label/, 'حقول نموذج بدون label', 'قارئات الشاشة لا تستطيع قراءتها.'],
 [/buttons have no accessible name/, 'أزرار بدون اسم', 'الأزرار بأيقونة فقط تحتاج نص.'],
 [/main> landmark/, 'مفيش وسم <main>', 'يساعد المستخدمين على القفز للمحتوى.'],
 [/iframes without/, 'iframe بدون title', 'أعط كل iframe عنوانًا وصفيًا.'],
 [/tabindex/, 'استخدام tabindex موجب', 'يكسر ترتيب لوحة المفاتيح.'],
 [/No robots.txt/, 'ملف robots.txt غير موجود', 'يحدد للزواحف ما يتم تجاهله وأين الـ sitemap.'],
 [/blocks the whole site/, 'robots.txt يمنع الموقع كله', 'سطر Disallow: / يوقف الأرشفة تمامًا.'],
 [/does not point to a sitemap/, 'robots.txt لا يشير إلى sitemap', 'ذكر الـ sitemap يساعد الزواحف.'],
 [/No sitemap/, 'ملف sitemap.xml غير موجود', 'يعرّف جوجل بصفحاتك. ارفعه في Search Console.'],
 [/http, not https/, 'الموقع على http وليس https', 'HTTPS عامل ترتيب والمتصفحات تعرض "غير آمن".'],
 [/AI crawlers/, 'robots.txt يمنع زواحف الذكاء الاصطناعي', 'الزواحف المحجوبة لا تستطيع ذكر موقعك في إجابات الذكاء الاصطناعي.'],
 [/llms.txt/, 'ملف llms.txt غير موجود', 'يوجّه أدوات الذكاء الاصطناعي لأهم صفحاتك. إضافة رخيصة.'],
 [/share the same/, 'صفحات تشارك نفس العنوان/الوصف', 'كل صفحة تحتاج عنوانًا ووصفًا خاصًا بها.'],
 [/speed score/, 'درجة سرعة الموبايل منخفضة', 'الصفحات البطيئة تخسر ترتيبًا وزوارًا.'],
];
const WHERE_AR = { 'Meta tags': 'داخل <head> في قالب الصفحة (أي منصة: HTML أو React Helmet أو Next.js أو Laravel أو Shopify theme.liquid)', Headings: 'في كود الصفحة أو محرر المحتوى', 'Site health': 'داخل <head> أو وسم <html> في قالب الصفحة', Crawlability: 'ملف في جذر الموقع: /robots.txt أو /sitemap.xml (ارفعه من الاستضافة أو FTP)', Images: 'على وسم <img> في الصفحة أو حقل alt في مكتبة الوسائط', Performance: 'وسوم <head>/script في القالب، وإعدادات السيرفر أو CDN', Security: 'إعدادات السيرفر/الاستضافة وروابط الموارد في القوالب', Accessibility: 'في كود الصفحة بجانب العنصر المعني', 'Structured data': 'قبل </head> أو </body> في القالب كوسم script', Social: 'داخل <head> في قالب الصفحة', 'AI visibility': 'ملف في جذر الموقع (robots.txt أو /llms.txt)', Links: 'على وسوم <a> المعنية', Content: 'نص الصفحة من لوحة التحكم أو الملفات', 'Local SEO': 'قالب الصفحة وملف نشاطك على جوجل' };
const trIssue = (g, L) => { if (L === 'en') return { title: g.title, why: g.why }; const m = AR.find(a => a[0].test(g.title)); return m ? { title: m[1], why: m[2] } : { title: g.title, why: g.why }; };

const $ = (s, r = document) => r.querySelector(s);

const N = {
 ar: { dash: 'لوحة التحكم', newA: 'فحص جديد', hist: 'السجل', wpT: 'ووردبريس (Pro)', acct: 'الحساب', logout: 'خروج', login: 'دخول', signup: 'إنشاء حساب', email: 'الإيميل', name: 'الاسم', pw: 'كلمة السر (8 أحرف على الأقل)', haveAcc: 'عندك حساب؟', noAcc: 'مفيش حساب؟', welcome: 'أهلًا', total: 'إجمالي الفحوصات', avg: 'متوسط الدرجة', sites: 'المواقع', lastA: 'آخر فحص', empty: 'مفيش فحوصات لسه. ابدأ بأول فحص.', date: 'التاريخ', site: 'الموقع', score: 'الدرجة', change: 'التغيير', open: 'فتح', del: 'حذف', sure: 'تأكيد الحذف', plan: 'الخطة', free: 'مجانية', pro: 'Pro', upgrade: 'تفعيل Pro بكود', codeP: 'كود الاشتراك', activate: 'تفعيل', limits: 'حدود خطتك', perDay: 'فحص يوميًا', pagesPer: 'صفحات لكل فحص', histN: 'عدد الفحوصات المحفوظة', wpYes: 'ربط ووردبريس', payNote: 'الدفع الإلكتروني لسه مش مفعّل. Pro بيتفعل بكود.', ephemeral: 'تنبيه: قاعدة البيانات مؤقتة في هذا النشر، والسجل ممكن يتمسح عند التحديث.', worst: 'أضعف الموديولات في آخر فحص', trend: 'تطور الدرجة', needPro: 'الميزة دي في خطة Pro. فعّلها بكود من صفحة الحساب.', back: 'رجوع', saved: 'تم الحفظ في السجل', fixed: 'مشاكل اتصلحت', newer: 'مشاكل جديدة', vsPrev: 'مقارنة بالفحص السابق لنفس الموقع' },
 en: { dash: 'Dashboard', newA: 'New audit', hist: 'History', wpT: 'WordPress (Pro)', acct: 'Account', logout: 'Sign out', login: 'Sign in', signup: 'Create account', email: 'Email', name: 'Name', pw: 'Password (min 8 characters)', haveAcc: 'Have an account?', noAcc: 'No account?', welcome: 'Welcome', total: 'Total audits', avg: 'Average score', sites: 'Sites', lastA: 'Latest audit', empty: 'No audits yet. Run your first one.', date: 'Date', site: 'Site', score: 'Score', change: 'Change', open: 'Open', del: 'Delete', sure: 'Confirm delete', plan: 'Plan', free: 'Free', pro: 'Pro', upgrade: 'Unlock Pro with a code', codeP: 'Plan code', activate: 'Activate', limits: 'Your plan limits', perDay: 'audits per day', pagesPer: 'pages per audit', histN: 'saved audits', wpYes: 'WordPress connection', payNote: 'Online payment is not enabled yet. Pro is unlocked with a code.', ephemeral: 'Notice: the database is temporary in this deployment, so history may be wiped on redeploy.', worst: 'Weakest modules in the latest audit', trend: 'Score trend', needPro: 'This feature is on the Pro plan. Unlock it with a code on the Account page.', back: 'Back', saved: 'Saved to history', fixed: 'issues fixed', newer: 'new issues', vsPrev: 'Compared with the previous audit of this site' },
};
const n = () => N[L];
let L = localStorage.getItem('lang') || 'ar';
let me = null, meta = { plans: {}, matrix: [], persistent: true, gate: 'on' }, report = null, audits = [], wpItems = [], backup = null, status = '', msg = '', err = '', loading = false, viewId = null;
const t = () => T[L];
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const modName = (m) => (L === 'ar' ? MOD_AR[m] || m : m);
const fmt = (d) => new Date(d).toLocaleDateString(L === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });

async function api(method, url, data) {
  const r = await fetch(url, { method, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message || j.error || 'error'); e.status = r.status; throw e; } return j;
}
const post = (u, d) => api('POST', u, d || {});
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href); }

function reportHtml() {
  const gs = groupIssues(report), ms = moduleScores(report), c = (s) => gs.filter(g => g.sev === s).length, x = t();
  const card = (g, k) => { const i = trIssue(g, L); return `<div class="issue ${g.sev}"><div><span class="tag ${g.sev === 'high' ? 'hi' : g.sev === 'medium' ? 'md' : 'lo'}">${x.sev[g.sev]}</span><b>${esc(i.title)}</b></div><div class="mut">${esc(i.why)}</div><div class="mut"><b>${x.where}:</b> ${esc(L === 'ar' ? (WHERE_AR[g.module] || g.where) : g.where)}</div><div class="mut">${x.affects}: ${g.pages.length ? esc(g.pages.slice(0, 4).join(' , ')) + (g.pages.length > 4 ? ' ...' : '') : x.whole}</div><pre>${esc(g.fix)}</pre><button class="noprint" data-copy="${k}">${x.copyFix}</button></div>`; };
  const byMod = ms.map(m => { const g = gs.filter(q => q.module === m.module); return g.length ? `<h2>${esc(modName(m.module))} (${g.length})</h2>${g.map(q => card(q, gs.indexOf(q))).join('')}` : ''; }).join('');
  return `<div class="card"><div class="mut" dir="ltr">${esc(report.site)} · ${report.when}${report.cms ? ' · ' + report.cms : ''}</div><div><span class="score">${report.score}</span>/100 ${x.health} · ${report.pages.length} ${x.pages}</div><div class="counts"><span class="hi">${c('high')} ${x.critical}</span><span class="md">${c('medium')} ${x.warning}</span><span class="lo">${c('low')} ${x.info}</span></div>${report.lighthouse ? `<div class="mut">Lighthouse (mobile): ${report.lighthouse.performance} / ${report.lighthouse.accessibility} / ${report.lighthouse.seo} / ${report.lighthouse.bestPractices}</div>` : ''}
  <div class="row noprint" style="margin-top:10px"><button class="primary" id="pdf">${x.pdf}</button><button id="dmd">${x.md}</button><button id="dhtml">${x.html}</button></div></div>
  <h2>${x.mods}</h2><div class="mods">${ms.map(m => `<div class="mod ${m.score >= 90 ? 'a' : m.score >= 60 ? 'b' : 'c'}"><b>${m.score}</b>${esc(modName(m.module))}<div class="mut">${m.issues} ${x.issues}</div></div>`).join('')}</div>
  <h2>${x.top}</h2>${gs.slice(0, 5).map(g => card(g, gs.indexOf(g))).join('')}
  <h2>${x.crawled}</h2><div class="card">${report.pages.map(p => `<div class="pg"><a href="${esc(p.url)}" target="_blank" rel="noreferrer"><bdi>${esc(p.url)}</bdi></a><div class="mut">${esc(p.title || '-')} · ${p.words} · ${p.issues.length}</div></div>`).join('')}</div>
  ${byMod}<div class="card"><b>${x.limits}</b><div class="mut">${x.limitsTxt}</div></div>`;
}


function spark(vals) { if (vals.length < 2) return ''; const w = 110, h = 28, step = w / (vals.length - 1); const pts = vals.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`).join(' '); return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="#1f5eff" stroke-width="2" points="${pts}"/></svg>`; }
const prevOf = (a) => audits.find(x => x.site === a.site && x.id < a.id);

function viewDashboard() {
  const x = n(); const total = audits.length; const avg = total ? Math.round(audits.reduce((s, a) => s + a.score, 0) / total) : 0;
  const bySite = {}; audits.slice().reverse().forEach(a => (bySite[a.site] = bySite[a.site] || []).push(a));
  const last = audits[0]; const worst = last ? Object.entries(last.summary.modules).sort((a, b) => a[1] - b[1]).slice(0, 3) : [];
  return `<h2>${x.welcome}, ${esc(me.name)}</h2>${meta.persistent ? '' : `<div class="card err">${x.ephemeral}</div>`}
  <div class="stats"><div class="stat"><b>${total}</b>${x.total}</div><div class="stat"><b>${total ? avg : '-'}</b>${x.avg}</div><div class="stat"><b>${Object.keys(bySite).length}</b>${x.sites}</div><div class="stat"><b>${last ? last.score : '-'}</b>${x.lastA}</div></div>
  ${last ? `<h2>${x.worst}</h2><div class="mods">${worst.map(([m, s]) => `<div class="mod ${s >= 90 ? 'a' : s >= 60 ? 'b' : 'c'}"><b>${s}</b>${esc(modName(m))}</div>`).join('')}</div>` : ''}
  <h2>${x.sites}</h2>${total ? `<div class="card"><table class="tbl">${Object.entries(bySite).map(([s, l]) => { const a = l[l.length - 1]; const d = l.length > 1 ? a.score - l[l.length - 2].score : null; return `<tr><td dir="ltr"><a href="#/audit/${a.id}">${esc(s)}</a></td><td><b>${a.score}</b></td><td class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d === null ? '' : (d > 0 ? '+' : '') + d}</td><td>${spark(l.map(q => q.score))}</td><td class="mut">${fmt(a.created_at)}</td></tr>`; }).join('')}</table></div>` : `<div class="card mut">${x.empty}</div>`}
  <a class="btn primary" href="#/new">${x.newA}</a>`;
}
function viewNew() {
  const x = t(); const q = n();
  return `<h2>${q.newA}</h2><div class="card"><div class="row"><input id="url" placeholder="${x.ph}" value="${esc(window.__url || '')}"><button class="primary" id="go" ${loading ? 'disabled' : ''}>${loading ? x.busy : x.go}</button></div><div class="${err ? 'err' : 'mut'}">${esc(err || msg)}</div></div>`;
}
function viewAudit() {
  if (!report) return `<div class="card mut">...</div>`; const q = n(); const a = audits.find(z => z.id === viewId); const p = a && prevOf(a); let cmp = '';
  if (a && p) { const d = a.score - p.score; const f = (p.summary.high + p.summary.medium + p.summary.low) - (a.summary.high + a.summary.medium + a.summary.low); cmp = `<div class="card"><b>${q.vsPrev}</b> (${fmt(p.created_at)}): <span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' : ''}${d}</span> · ${f >= 0 ? f + ' ' + q.fixed : -f + ' ' + q.newer}</div>`; }
  return `<a href="#/history" class="noprint">← ${q.back}</a>${cmp}${reportHtml()}`;
}
function viewHistory() {
  const x = n(); if (!audits.length) return `<h2>${x.hist}</h2><div class="card mut">${x.empty}</div>`;
  return `<h2>${x.hist}</h2><div class="card"><table class="tbl"><tr><th>${x.date}</th><th>${x.site}</th><th>${x.score}</th><th></th></tr>${audits.map(a => `<tr><td>${fmt(a.created_at)}</td><td dir="ltr">${esc(a.site)}</td><td><b>${a.score}</b></td><td><a href="#/audit/${a.id}">${x.open}</a> · <a href="#" data-del="${a.id}">${x.del}</a></td></tr>`).join('')}</table></div>`;
}
function viewWp() {
  const q = n(); if (me.plan !== 'pro' && meta.gate !== 'off') return `<h2>${q.wpT}</h2><div class="card">${q.needPro} <a href="#/account">${q.acct}</a></div>` + wpMatrix();
  return `<h2>${q.wpT}</h2>` + paidHtml();
}
function wpMatrix() { const x = t(); return `<div class="card"><b>${x.matrix}</b><table class="tbl">${meta.matrix.map(m => `<tr><td>${esc(m.fix)}</td><td class="${m.mode}">${m.mode === 'auto' ? x.auto : x.manual}</td><td class="mut">${esc(m.why)}</td></tr>`).join('')}</table></div>`; }
function paidHtml() {
  const x = t();
  const items = wpItems.map((it, i) => `<tr><td><input type="checkbox" data-i="${i}" checked style="width:auto"></td><td>${esc(it.label)}<div class="mut" dir="ltr">${esc(it.target || '')}</div></td><td dir="ltr">${esc(it.before) || '-'}</td><td dir="ltr"><input data-edit="${i}" value="${esc(it.after)}"></td></tr>`).join('');
  return `<div class="card paid"><p class="mut">${x.paidTxt}</p>
  <div class="row"><input id="wpsite" placeholder="${x.site}" value="${esc(window.__wp?.site || '')}"><input id="wpuser" placeholder="${x.user}" value="${esc(window.__wp?.user || '')}"><input id="wppw" type="password" placeholder="${x.appPw}"></div>
  <div class="row" style="margin-top:8px"><input id="wptag" placeholder="${x.tagline}"><button id="wpplan">${x.plan}</button></div><div class="mut" id="wpstatus" style="white-space:pre-wrap" dir="ltr">${esc(status)}</div>
  ${wpItems.length ? `<table class="tbl"><tr><th></th><th>${n().site}</th><th>Before</th><th>After</th></tr>${items}</table><div class="row"><button class="primary" id="wpapply">${x.apply}</button>${backup ? `<button id="wpundo">${x.undo}</button>` : ''}</div>` : (backup ? `<button id="wpundo">${x.undo}</button>` : '')}</div>` + wpMatrix();
}
function viewAccount() {
  const x = n(), pl = meta.plans[me.plan === 'pro' || meta.gate === 'off' ? 'pro' : 'free'] || {};
  return `<h2>${x.acct}</h2><div class="card"><b>${esc(me.name)}</b> <span class="mut" dir="ltr">${esc(me.email)}</span><p>${x.plan}: <b>${me.plan === 'pro' ? x.pro : x.free}</b></p>
  <div class="mut">${x.limits}: ${pl.audits} ${x.perDay} · ${pl.pages} ${x.pagesPer} · ${pl.history} ${x.histN} · ${x.wpYes}: ${pl.wp ? '✓' : '✗'}</div></div>
  ${me.plan === 'pro' ? '' : `<div class="card paid"><b>${x.upgrade}</b><div class="row"><input id="code" type="password" placeholder="${x.codeP}"><button class="primary" id="activate">${x.activate}</button></div><div class="mut">${x.payNote}</div><div class="${err ? 'err' : 'mut'}">${esc(err)}</div></div>`}`;
}
function viewAuth(mode) {
  const x = n(), s = mode === 'signup';
  return `<div class="card" style="max-width:420px;margin:30px auto"><h2>${s ? x.signup : x.login}</h2>${s ? `<input id="aname" placeholder="${x.name}" autocomplete="name"><br><br>` : ''}<input id="aemail" type="email" placeholder="${x.email}" autocomplete="email"><br><br><input id="apw" type="password" placeholder="${x.pw}" autocomplete="${s ? 'new-password' : 'current-password'}" style="direction:ltr"><br><br>
  <button class="primary" id="asubmit">${s ? x.signup : x.login}</button><div class="err">${esc(err)}</div><p class="mut">${s ? x.haveAcc : x.noAcc} <a href="#/${s ? 'login' : 'signup'}">${s ? x.login : x.signup}</a></p></div>`;
}

async function refreshMe() { const j = await api('GET', '/api/me'); me = j.user; meta = j; }
async function refreshAudits() { audits = me ? (await api('GET', '/api/audits')).audits : []; }
const route = () => (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');

async function go() {
  err = ''; const [r, arg] = route();
  if (!me && !['login', 'signup'].includes(r)) { location.hash = '#/login'; return; }
  if (me && ['login', 'signup'].includes(r)) { location.hash = '#/dashboard'; return; }
  if (me && ['dashboard', 'history', 'audit'].includes(r)) await refreshAudits().catch(() => {});
  if (r === 'audit') { viewId = Number(arg); report = null; draw(); try { report = (await api('GET', '/api/audits/' + viewId)).report; } catch { location.hash = '#/history'; return; } }
  draw();
}
function draw() {
  const [r] = route(); const x = n(); document.documentElement.lang = L; document.documentElement.dir = t().dir;
  const views = { dashboard: viewDashboard, new: viewNew, audit: viewAudit, history: viewHistory, wp: viewWp, account: viewAccount, login: () => viewAuth('login'), signup: () => viewAuth('signup') };
  const nav = me ? `<div class="nav-app noprint"><b class="brand">SiteScope</b>${[['dashboard', x.dash], ['new', x.newA], ['history', x.hist], ['wp', x.wpT], ['account', x.acct]].map(([k, l]) => `<a href="#/${k}" class="${r === k ? 'on' : ''}">${l}</a>`).join('')}<span style="flex:1"></span><button id="lang">${t().lang}</button><button id="logout">${x.logout}</button></div>` : `<div class="nav-app noprint"><a href="/">SiteScope</a><span style="flex:1"></span><button id="lang">${t().lang}</button></div>`;
  $('#app').innerHTML = `<div class="wrap">${nav}${(views[r] || viewDashboard)()}</div>`;
  bind(r);
}
function bind(r) {
  const x = t();
  $('#lang').onclick = () => { L = L === 'ar' ? 'en' : 'ar'; localStorage.setItem('lang', L); draw(); };
  if ($('#logout')) $('#logout').onclick = async () => { await post('/api/auth/logout'); me = null; audits = []; location.hash = '#/login'; draw(); };
  if ($('#asubmit')) { const sub = async () => { try { const j = await post('/api/auth/' + r, { email: $('#aemail').value, name: $('#aname')?.value, password: $('#apw').value }); me = j.user; await refreshMe(); location.hash = '#/dashboard'; go(); } catch (e) { err = e.message; draw(); } }; $('#asubmit').onclick = sub; $('#apw').onkeydown = (e) => { if (e.key === 'Enter') sub(); }; }
  if (r === 'new') { const run = async () => { window.__url = $('#url').value; loading = true; msg = x.busy; draw(); try { const j = await post('/api/audit', { url: window.__url }); loading = false; msg = ''; location.hash = '#/audit/' + j.id; } catch (e) { loading = false; err = e.message; draw(); } }; $('#go').onclick = run; $('#url').onkeydown = (e) => { if (e.key === 'Enter') run(); }; }
  document.querySelectorAll('[data-del]').forEach(a => a.onclick = async (e) => { e.preventDefault(); if (a.dataset.sure) { await api('DELETE', '/api/audits/' + a.dataset.del); await refreshAudits(); draw(); } else { a.dataset.sure = '1'; a.textContent = n().sure; } });
  if (r === 'audit' && report) {
    const gs = groupIssues(report);
    document.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { await navigator.clipboard.writeText(gs[Number(b.dataset.copy)].fix); const o = b.textContent; b.textContent = x.copied; setTimeout(() => b.textContent = o, 1200); });
    $('#pdf').onclick = () => { document.title = 'SEO-' + new URL(report.site).hostname; window.print(); };
    $('#dmd').onclick = () => download('seo-report-' + new URL(report.site).hostname + '.md', toMarkdown(report), 'text/markdown');
    $('#dhtml').onclick = () => download('seo-report-' + new URL(report.site).hostname + '.html', `<!doctype html><html lang="${L}" dir="${x.dir}"><meta charset="utf-8"><title>SEO</title><style>body{font-family:system-ui,Arial;max-width:900px;margin:20px auto}pre{background:#f1f3f7;padding:8px;direction:ltr;white-space:pre-wrap}</style><body>${$('.wrap').innerHTML.replace(/<button[^>]*>.*?<\/button>/g, '')}</body></html>`, 'text/html');
  }
  if ($('#activate')) $('#activate').onclick = async () => { try { await post('/api/plan/upgrade', { code: $('#code').value }); await refreshMe(); err = ''; draw(); } catch (e) { err = e.message; draw(); } };
  const cred = () => ({ site: $('#wpsite').value, user: $('#wpuser').value, appPassword: $('#wppw').value });
  if ($('#wpplan')) $('#wpplan').onclick = async () => { try { $('#wpstatus').textContent = '...'; const c = await post('/api/wp/connect', cred()); const p = await post('/api/wp/plan', { ...cred(), tagline: $('#wptag').value }); wpItems = p.items; window.__wp = { site: $('#wpsite').value, user: $('#wpuser').value }; status = `${c.user}${c.canEditMedia ? '' : ' (no upload permission)'} · ${wpItems.length ? wpItems.length : n().none || x.none}`; draw(); } catch (e) { $('#wpstatus').textContent = e.message; $('#wpstatus').className = 'err'; } };
  if ($('#wpapply')) $('#wpapply').onclick = async () => { const chosen = [...document.querySelectorAll('[data-i]')].filter(c => c.checked).map(c => { const it = { ...wpItems[Number(c.dataset.i)] }; it.after = $(`[data-edit="${c.dataset.i}"]`).value; return it; }); try { const r2 = await post('/api/wp/apply', { ...cred(), items: chosen }); backup = r2.backup; status = `OK ${r2.done.length} / ✗ ${r2.failed.length}` + r2.failed.map(f => '\n' + f.id + ': ' + f.error).join('') + (r2.snippet ? '\n\nOne-time snippet to add on the WordPress site (Code Snippets plugin or functions.php), then run again:\n' + r2.snippet : ''); wpItems = wpItems.filter(i => !r2.done.includes(i.id)); draw(); } catch (e) { $('#wpstatus').textContent = e.message; $('#wpstatus').className = 'err'; } };
  if ($('#wpundo')) $('#wpundo').onclick = async () => { try { const r2 = await post('/api/wp/undo', { ...cred(), backup }); status = `↺ ${r2.restored.length}`; backup = null; draw(); } catch (e) { $('#wpstatus').textContent = e.message; } };
}
window.addEventListener('hashchange', go);
await refreshMe(); go();
