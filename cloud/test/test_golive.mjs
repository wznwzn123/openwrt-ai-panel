// 第 41 项：1 月 1 日 00:00 整点换新内容（cloud/golive.js、site-old.js）。用假时间：零点前 1 毫秒看到旧的，零点整看到新的
// 12/28 起 7.1.1 先发尝鲜版：site-old.js 是空的，零点前就是新内容、带「测试中」，零点整「测试中」自己没了；7.1.1 零点前是预发布
// 用法：cd cloud; node test/test_golive.mjs
import { memStorage } from './load.mjs';
const T0 = Date.parse('2027-01-01T00:00:00+08:00');
process.env.GOLIVE_AT = String(T0);
const { load } = await import('./load.mjs');
const O = (await import('../site-old.js')).OLD, N = await import('../site.js'), G = await import('../golive.js');
const { FAQ_DEFAULT } = await import('../faq-default.js');
let pass = 0, bad = 0; const ok = (n, c, x) => { if (c) pass++; else { bad++; console.log('✗', n, x === undefined ? '' : x); } };
let now = T0 - 3600e3; Date.now = () => now;
// Cloudflare 的缓存：按 max-age 过期
const store = new Map();
globalThis.caches = { default: { async match(k) { const x = store.get(k.url); return x && x.till > now ? new Response(x.b) : undefined; }, async put(k, r) { store.set(k.url, { b: await r.text(), till: now + 1000 * +/max-age=(\d+)/.exec(r.headers.get('cache-control'))[1] }); }, async delete(k) { return store.delete(k.url); } } };
const R = (v, at, pre) => ({ tag_name: v, body: '最低版本：v6.3.0【强制更新】\nApp 最低版本：v6.0.2\n## 这个版本的更新\n- ' + v + ' 的一条', published_at: at, draft: false, prerelease: !!pre, assets: [{ name: 'router-panel.apk' }] });
// 尝鲜版转成正式版，GitHub 的发布时间不变（还是 12/28），官网要写零点
const TIMED = !!Object.keys(O.P).length; let pub = false, limited = false, calls = 0; const pcs = [];
globalThis.fetch = async (i) => {
	const u = new URL(typeof i === 'string' ? i : i.url), L = [...(pub ? [R('v7.1.1', TIMED ? '2026-12-31T16:00:00Z' : '2026-12-28T13:26:27Z'), R('hot-7.1.1-0', '2026-12-28T13:26:31Z', 1)] : [TIMED ? { ...R('v7.1.1', null), draft: true } : R('v7.1.1', '2026-12-28T13:00:00Z', 1)]), R('v6.4.0', '2026-12-24T00:00:00Z'), R('hot-6.4.0-4', '2026-12-24T15:00:00Z', 1)];
	if (u.hostname === 'api.github.com') { calls++; if (limited) return new Response('{}', { status: 403 }); return new Response(JSON.stringify(u.pathname.endsWith('/latest') ? L.find((x) => !x.draft && !x.prerelease) : L)); }
	if (u.pathname.endsWith('/releases/latest')) return new Response(null, { status: 302, headers: { location: 'https://github.com/x/y/releases/tag/' + (pub ? 'v7.1.1' : 'v6.4.0') } });
	if (u.pathname.endsWith('/latest/download/app-version.json')) return new Response(JSON.stringify({ version: pub ? '7.1.1' : '6.4.0', body: '## 这个版本的更新\n- 一条', force: false, at: '' }));
	if (/pc-version\.json$|OpenWrt-AI-Panel-Setup\.exe$/.test(u.pathname)) { const at = u.pathname.includes('/latest/') ? pub : u.pathname.includes('/v7.1.1/') ? pub || !TIMED : false; pcs.push(u.pathname.split('/releases/')[1]); return at ? new Response(/json$/.test(u.pathname) ? JSON.stringify({ info: JSON.stringify({ version: '7.1.1' }), sig: 's' }) : 'exe') : new Response('', { status: 404 }); }
	if (u.hostname === 'raw.githubusercontent.com') return new Response('## 这个版本的更新\n- 一条');
	return new Response('', { status: (pub || !/7\.1\.1/.test(u.pathname)) && /router-panel\.apk$/.test(u.pathname) ? 200 : 404 });
};
const mod = await load();
const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (C) => { const m = new Map(); return { idFromName: (n) => n, get(id) { if (!m.has(id)) m.set(id, new C({ storage: memStorage() }, env)); return m.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const get = async (p, h) => { const r = await mod.default.fetch(new Request('https://panel.example' + p, { headers: { 'accept-language': 'zh-CN', ...h } }), env); return { st: r.status, h: r.headers, t: await r.text() }; }, js = async (p, h) => { const x = await get(p, h); try { x.j = JSON.parse(x.t); } catch (e) { x.j = {}; } return x; };

ok('时间就是台北时间 1 月 1 日零点', G.GO.at === Date.UTC(2026, 11, 31, 16) && G.GO.ver === '7.1.1');
const PG = { '/': 'HOME', '/app': 'APP', '/privacy': 'PRIVACY', '/security': 'SECURITY', '/help': 'HELP', '/compat': 'COMPAT', '/notice': 'NOTICE', '/en/': 'HOME_EN', '/en/privacy': 'PRIVACY_EN', '/en/security': 'SECURITY_EN', '/en/help': 'HELP_EN', '/en/compat': 'COMPAT_EN', '/terms': 'TERMS', '/changelog': 'CHANGELOG', '/status': 'STATUS' };
const sum = (h) => (/script-src 'self' ([^;]*)/.exec(h.get('content-security-policy')) || [])[1] || '';
for (const [when, t] of [['零点前 1 毫秒', T0 - 1], ['零点整', T0]]) {
	now = t; const old = TIMED && t < T0, beta = t < T0;
	for (const [p, k] of Object.entries(PG)) {
		const x = await get(p), w = old && O.P[k] ? O.P[k] : N[k], c = old && O.P[k] ? O.CSP[k] : N.CSP_SCRIPTS[k];
		ok(when + ' ' + p, x.st === 200 && x.t === (old ? w : G.betaCut(w, !beta)), x.t.length + ' ' + w.length); ok(when + ' ' + p + ' 脚本放行的对得上', sum(x.h).startsWith(c));
		for (const m of new Set([...x.t.matchAll(/\/img\/([a-z0-9_-]+\.webp)/g)].map((y) => y[1]))) { const im = await get('/img/' + m); ok(when + ' ' + p + ' 图 ' + m, im.st === 200); }
	}
	for (const p of ['/pc', '/en/pc']) ok(when + ' 电脑版页面 ' + p + (old ? ' 当没有' : ' 能打开'), (await get(p)).st === (old ? 404 : 200)); ok(when + ' 首页和页脚提没提电脑版', (await get('/')).t.includes('href="/pc"') === !old && (await get('/privacy')).t.includes('电脑版（7.1.1 起）') === !old);
	ok(when + ' 首页有没有かぐや', (await get('/')).t.includes('かぐや') === !old);
	for (const p of ['/', '/help', '/privacy', '/security', '/en/', '/en/privacy']) if (old) ok(when + ' ' + p + ' 不提 7.1.1', !(await get(p)).t.includes('7.1.1'));
	if (!TIMED) { // 尝鲜期间的字
		for (const [p, re] of [['/', /class="betabar enter" href="\/help#beta-6"><span>7\.1\.1 测试中 <span class="nw">在「系统操作 → 帮助改进、尝鲜」申请<\/span>/], ['/en/', /class="betabar enter" href="\/en\/help#beta-6"><span>7\.1\.1 is in beta\. <span class="nw">See how to apply/], ['/pc', /<h1>电脑版<span class="pc-beta">测试版<\/span><\/h1>/], ['/en/pc', /<span class="pc-beta">Beta<\/span>/]]) { const x = (await get(p)).t; ok(when + ' ' + p + (beta ? ' 标测试中' : ' 不标测试中'), beta ? re.test(x) : !/class="(?:betabar|pc-beta)|is in beta|测试中/.test(x)); ok(when + ' ' + p + ' 没露出记号', !x.includes('BETA-->')); }
	}
	const f = await js('/api/help'), e = await js('/api/help?lang=en');
	ok(when + ' 常见问题条数', f.j.items.length === (old ? O.FAQ.ids.length : FAQ_DEFAULT.length) && e.j.items.length === f.j.items.length, f.j.items.length);
	ok(when + ' 常见问题提没提 7.1.1', JSON.stringify(f.j.items).includes('7.1.1') === !old); ok(when + ' 英文提没提 7.1.1', JSON.stringify(e.j.items).includes('7.1.1') === !old); ok(when + ' 英文都有', e.j.items.every((y) => y.lang === 'en'), e.j.items.filter((y) => y.lang !== 'en').map((y) => y.id).join());
	ok(when + ' 手机上留多久', f.h.get('cache-control') === (old ? 'public, max-age=0' : 'public, max-age=60'), f.h.get('cache-control'));
	const ad = await js('/api/admin/faq', { authorization: 'Bearer admin-key-1234567890' }); if (ad.st === 200) ok(when + ' 后台一直是新的', JSON.stringify(ad.j).includes('ky-why-711'));
}
const oldImg = Object.keys(O.IMG)[0]; if (oldImg) ok('零点后旧截图还能打开', (await get('/img/' + oldImg)).st === 200);

// 版本号、更新日志：零点前读到旧的，缓存不能跨过零点；GitHub 晚几秒公开也不会把旧的又存 10 分钟
const rv = grepRoute(); function grepRoute() { return '/api/router/version'; }
const see = async () => { const a = await js(rv), b = await js('/api/app/version'), c = await js('/api/changelog'), d = await js('/api/admin/versions', { authorization: 'Bearer admin-key-1234567890' }); return [a.j.version || a.j.ver, b.j.version, c.j.list && c.j.list[0].v, d.j.list && d.j.list[0].v].join(' '); };
for (const lim of [false, true]) {
	store.clear(); env.H = ns(mod.Hub); limited = lim; pub = false; const w = lim ? '接口被限流 ' : '';
	now = T0 - 5000; const s0 = await see(), adm = TIMED || lim ? '6.4.0' : '7.1.1'; ok(w + '零点前 5 秒还是 6.4.0（后台的版本列表里有尝鲜版）', s0.startsWith('6.4.0 6.4.0 v6.4.0 ' + adm), s0);
	ok(w + '草稿不会露出来', !(await js('/api/changelog')).t.includes('7.1.1'));
	const c0 = calls; now = T0 - 4000; await see(); ok(w + '零点前照样用缓存', lim || calls === c0, calls - c0);
	now = T0 + 500; await see(); // GitHub 还没公开，读到旧的
	pub = true; now = T0 + 4000; ok(w + '公开以后 4 秒内看到 7.1.1', (await see()) === '7.1.1 7.1.1 v7.1.1 7.1.1', await see());
	{ const a = await js(rv); ok(w + '面板「新版本」通知的时间也是零点', Date.parse(a.j.at) === T0, a.j.at); }
	const j = await js('/api/changelog'); ok(w + '更新日志的时间是零点整', j.j.list[0].at === T0, j.j.list[0].at);
	const c1 = calls; now = T0 + 60e3; await js(rv); await js('/api/app/version'); ok(w + '读到新的就恢复原来的缓存', lim || calls === c1);
}
ok('平常不受影响', G.goTtl('router-version', 600, { version: '7.1.1' }, T0 + 2 * 3600e3) === 600 && G.goTtl('ann-meta', 30, {}, T0 - 5000) === 30 && G.goTtl('router-version', 600, {}, T0 - 7200e3) === 600);
// 电脑版：正式版里还没有时用尝鲜版里的，转正式版以后用正式版的
if (!TIMED) for (const [p2, t, f] of [[false, T0 - 5000, 'download/v7.1.1/'], [true, T0 + 7200e3, 'latest/download/']]) {
	store.clear(); env.H = ns(mod.Hub); limited = false; pub = p2; now = t; pcs.length = 0; const a = await js('/api/pc/version'), x = await get('/app/pc-setup.exe');
	ok((p2 ? '转正式版以后' : '尝鲜期间') + ' 电脑版的版本和安装包拿得到，不带发布标签', a.st === 200 && a.j.version === '7.1.1' && a.j.sig === 's' && !('tag' in a.j) && x.st === 200 && x.t === 'exe', [a.st, a.t, x.st]); ok((p2 ? '转正式版以后' : '尝鲜期间') + ' 说明书和安装包从同一个发布拿', pcs.includes(f + 'pc-version.json') && pcs.some((y) => y === 'download/v7.1.1/OpenWrt-AI-Panel-Setup.exe'), pcs);
}
console.log(bad ? '没过 ' + bad : '全部通过', pass + '/' + (pass + bad)); process.exit(bad ? 1 : 0);
