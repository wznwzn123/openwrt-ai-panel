// 后台「路由器」：每台「详细信息」（用户 11/30 12:01「要全部信息」、12:06「要有上线信息，是打开面板的时间」）和「更多」菜单（12:05「按钮太多了美观一下，记得不要丢东西」）
// 真浏览器打开：详细信息里每一块都在、心跳每一项、上线记录（打开面板的每一次）、不出现钥匙；「更多」里一个操作都不少；320 / 390 深色 / 430 / 电脑不重叠、不横向滚动
// 用法：node test/test_devdetail_ui.mjs [--shots 目录]
import './nonet.mjs';
import http from 'http';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url);
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (url === 'https://api.resend.com/emails') return new Response('{"id":"m"}');
	if (u.hostname === 'api.cloudflare.com') return new Response(JSON.stringify({ success: true, result: { id: 'x' }, errors: [] }));
	if (u.hostname === 'api.github.com' && u.pathname.endsWith('/releases/latest')) return new Response(JSON.stringify({ tag_name: 'v6.0.3', assets: [], body: '## 6.0.3\n- x', published_at: '2026-11-29T00:00:00Z' }));
	if (u.hostname === 'api.github.com') return new Response('[]');
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '', RESEND_API_KEY: 're', ADMIN_EMAIL: 'boss@x.com' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const server = http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: { ...req.headers, 'cf-connecting-ip': '127.0.0.' + (1 + Math.floor(Math.random() * 250)) }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8235, z));
const B = 'http://localhost:8235', ADM = { authorization: 'Bearer admin-key-1234567890' };
const api = async (p, body, hdr = {}) => (await realFetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();
const H = env.H.get('hub');
/* ---------- 准备：一台 v6.0.2 V6 的托管版，心跳报了各项；打开过两次面板；收到过一条通知；推了一个版本；写过备注 ---------- */
const inv = (await api('/api/admin/invites', { direct: true, max: 5, svc: 30, note: 'x' }, ADM)).invite.code;
const R1 = await api('/api/register', { invite: inv, name: '客厅 Kwrt', model: 'JDCloud RE-SS-01' });
const W1 = env.W.get('dev:' + R1.sub);
const rep = (pa) => ({ wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'down', ready: 1, up: 30 * 3600 + 5 * 60, mem: 312, slab: 41, tcause: '', ver: '6.0.2', ed: 'ai', lan: '', po: Math.floor(Date.now() / 1000) - pa, pa, hot: 6, px: 'openclash:1:1' });
await W1.beat('r', rep(7200)); // 两小时前打开过
await W1.beat('r', rep(300)); // 5 分钟前又打开（隔了 30 分钟以上：新的一次）
await W1.beat('r', rep(0)); // 一直开着：还是这一次
await W1.push({ title: '新设备连上了：iPhone', body: '在客厅', tag: 'dev', lvl: 'info' });
await H.setMeta('prerel', { tag: 'v6.0.4', ver: '6.0.4' });
await api('/api/admin/vpush', { sub: R1.sub, ch: 'stable', note: '修了覆写设置' }, ADM);
await api('/api/admin/devices/' + R1.sub + '/note', { note: '阿明家' }, ADM);
// 5.2.3 的老路由器：心跳不报打开面板的时间
const R2 = await api('/api/register', { invite: inv, name: '书房 iStoreOS', model: 'Hlink H28K' });
await env.W.get('dev:' + R2.sub).beat('r', { wan: 'ok', net: 'ok', dns: 'down', tun: 'ok', panel: 'ok', clash: 'ok', ready: 1, up: 600, mem: 200, ver: '5.2.3' });
// 已经是最新版本的（6.0.3）：「更多」里没有「提醒升级」
const R4 = await api('/api/register', { invite: inv, name: '卧室 OpenWrt', model: 'Redmi AX6000' });
await env.W.get('dev:' + R4.sub).beat('r', { ...rep(0), ver: '6.0.3' });
// 6.0.2 V8 起 DNS 不通时心跳带原因（用户 11/30 13:17「全部都要修复」）
const R3 = await api('/api/register', { invite: inv, name: '阳台 ImmortalWrt', model: 'Xiaomi AX3000T' });
await env.W.get('dev:' + R3.sub).beat('r', { ...rep(0), dns: 'down', dnsw: '本机超时 局域网地址超时 · 53 端口：dnsmasq · 转给的 7874 端口没有程序', hot: 8 });
const det = await api('/api/admin/devices/' + R1.sub + '/detail', null, ADM);
ok('[接口] 详细信息：官网记录、心跳、上线记录两次、推版本、操作记录', det.ok && det.d.sub === R1.sub && det.w && det.w.rep.mem === 312 && det.w.poh.length === 2 && det.vp && det.vp.ver === '6.0.3' && det.alog.length >= 1, JSON.stringify(det).slice(0, 400));
ok('[接口] 不给钥匙、推送地址、重装摘要', !JSON.stringify(det).includes(R1.rkey) && !('rr' in det.d) && !/endpoint/.test(JSON.stringify(det)));
const nod = await api('/api/admin/devices/' + R1.sub + '/detail');
ok('[接口] 不是管理员：不给', !nod.ok);
const DEV = {
	w320: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	'w390-dark': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, dark: true },
	w430: { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	w1280: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 },
};
const W = (ms) => new Promise((z) => setTimeout(z, ms));
const overlap = (p, sel) => p.evaluate((sel) => {
	const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0), bad = [];
	for (const e of els) { const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) bad.push('超出：' + (e.className || e.tagName).toString().slice(0, 30)); }
	for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
		const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a) || a.parentElement !== b.parentElement) continue;
		const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
		if (x.left < y.right - 2 && y.left < x.right - 2 && x.top < y.bottom - 2 && y.top < x.bottom - 2) bad.push((a.className || a.tagName).toString().slice(0, 24) + '×' + (b.className || b.tagName).toString().slice(0, 24));
	}
	return [...new Set(bad)].slice(0, 6).join('；');
}, sel);
const browser = await chromium.launch();
for (const [dn, dv] of Object.entries(DEV)) {
	const sfx = ' [' + dn + ']';
	const ctx = await browser.newContext({ ...dv, colorScheme: dv.dark ? 'dark' : 'light' });
	const page = await ctx.newPage(); const errs = [];
	page.on('pageerror', (e) => errs.push(e.message));
	const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/devdetail-${n}-${dn}.png` }); };
	try {
		await page.goto(B + '/admin'); await W(1200);
		await page.fill('input[type=password]', 'admin-key-1234567890'); await page.click('button[type=submit]'); await W(2000);
		await page.goto(B + '/admin#/devices'); await W(1600);
		const row = page.locator('.hub-row', { hasText: '客厅 Kwrt' });
		const acts = (await row.locator('.hub-row-acts').innerText()).replace(/\s+/g, ' ');
		ok('外面只留：加天数、详细信息、账号和权限、更多' + sfx, /加天数/.test(acts) && /详细信息/.test(acts) && /账号和权限/.test(acts) && /更多/.test(acts) && !/备注|封禁|保护|推版本|删除/.test(acts), acts);
		const o0 = await overlap(page, '.hub-row > *, .hub-row-acts > *, .hub-row-title > *'), sw0 = await page.evaluate(() => document.documentElement.scrollWidth);
		ok('列表：按钮不重叠、不横向滚动' + sfx, !o0 && sw0 <= dv.viewport.width + 1, o0 + ' 宽' + sw0);
		const lay = await row.locator('.hub-row-acts > .btn').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
		const rows = [...new Set(lay.map((x) => x[0]))].length;
		ok('列表：手机 320 排成两列等宽（两行），宽一点的一行放下' + sfx, dv.viewport.width <= 360 ? rows === 2 && Math.abs(lay[0][1] - lay[1][1]) <= 1 && Math.abs(lay[2][1] - lay[3][1]) <= 1 : rows === 1, JSON.stringify(lay));
		const pill = await row.locator('.mm-btn').evaluate((b) => { const c = getComputedStyle(b); return c.boxShadow !== 'none' || (c.borderStyle !== 'none' && parseFloat(c.borderWidth) > 0); });
		ok('「更多」看得出是按钮（跟旁边的按钮一样有边）' + sfx, pill);
		await row.scrollIntoViewIfNeeded(); await shot('row');
		// 「更多」：一个都不少
		await row.locator('.mm-btn').click(); await W(300);
		const mi = (await page.locator('.mm-pop .menu-item').allInnerTexts()).map((x) => x.trim());
		ok('「更多」里：备注、推版本、撤回推送、退回补丁、关掉升级提醒、保护、封禁、删除（一个都不少）' + sfx, ['备注', '推版本', '撤回推送', '退回补丁', '关掉升级提醒', '保护', '封禁', '删除'].every((x) => mi.includes(x)), mi.join('、'));
		const pr = await page.evaluate(() => { const r = document.querySelector('.mm-pop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
		ok('「更多」菜单在屏幕里' + sfx, pr);
		await shot('more');
		await page.keyboard.press('Escape'); await W(250);
		ok('按 Esc 关掉' + sfx, !(await page.locator('.mm-pop').count()));
		// 每台旧版本的「更多」里有「提醒升级」，只提醒这一台（用户 11/30 16:27）
		const r2 = page.locator('.hub-row', { hasText: '书房 iStoreOS' });
		await r2.scrollIntoViewIfNeeded(); await r2.locator('.mm-btn').click(); await W(300);
		const m2 = (await page.locator('.mm-pop .menu-item').allInnerTexts()).map((x) => x.trim());
		ok('5.2.3 的「更多」里有「提醒升级」' + sfx, m2.includes('提醒升级') && m2.includes('关掉升级提醒'), m2.join('、'));
		await page.locator('.mm-pop .menu-item', { hasText: '提醒升级' }).click(); await W(400);
		const cf = (await page.locator('[role=dialog]').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
		ok('确认框：标题写对象、正文写后果' + sfx, cf.includes('提醒「书房 iStoreOS」升级') && cf.includes('推送提醒并给主账号发邮件。12 小时内只提醒一次。'), cf.slice(0, 200));
		await shot('remind');
		await page.getByRole('button', { name: '提醒', exact: true }).click(); await W(1500);
		const toast = (await page.locator('.toast-msg').allInnerTexts()).join(' ');
		ok('提醒了这一台（第二次在 12 小时内：写没提醒的原因）' + sfx, dn === 'w320' ? toast.includes('已提醒「书房 iStoreOS」升级') : toast.includes('没提醒：12 小时内提醒过'), toast);
		const r4 = page.locator('.hub-row', { hasText: '卧室 OpenWrt' });
		await r4.scrollIntoViewIfNeeded(); await r4.locator('.mm-btn').click(); await W(300);
		const m4 = (await page.locator('.mm-pop .menu-item').allInnerTexts()).map((x) => x.trim());
		ok('已经是最新版本的：没有「提醒升级」' + sfx, !m4.includes('提醒升级') && m4.includes('备注'), m4.join('、'));
		await page.keyboard.press('Escape'); await W(250);
		// 详细信息
		await row.getByRole('button', { name: '详细信息' }).click(); await W(1500);
		const t = (await page.locator('.dd').innerText()).replace(/\s+/g, ' ');
		ok('详细信息：每一块都在' + sfx, ['基本', '托管服务', '心跳和状态', '上线记录（打开面板）', '账号', '版本和补丁', '云端备份', '状态记录', '发给手机的通知', '这台的记录', '后台操作记录'].every((x) => t.includes(x)), t.slice(0, 300));
		ok('基本：名称、编号、型号、邀请码、备注' + sfx, t.includes('客厅 Kwrt') && t.includes(R1.sub) && t.includes('JDCloud RE-SS-01') && t.includes(inv) && t.includes('阿明家'));
		ok('心跳：面板版本 v6.0.2 V6、AI 版、宽带外网正常、代理插件进程不通、开机 1 天 6 小时、内存 312 MB、OpenClash 在跑' + sfx, /v6\.0\.2 V6/.test(t) && /AI 版/.test(t) && /宽带 正常/.test(t) && /外网 正常/.test(t) && !/上网 正常/.test(t) && /代理插件进程 不通/.test(t) && /开机多久 1 天 6 小时/.test(t) && /可用内存 312 MB/.test(t) && /OpenClash 在跑/.test(t), t.slice(0, 600));
		ok('上线记录：两次（隔了 30 分钟以上算新的一次），最近一次写「用了 5 分钟」' + sfx, (await page.locator('.dd-sec', { hasText: '上线记录' }).locator('.dd-li').count()) === 2 && /用了 5 分钟/.test(t), t.slice(t.indexOf('上线记录'), t.indexOf('上线记录') + 160));
		ok('推版本、通知、操作记录' + sfx, /开发者推的版本 v6\.0\.3 · 等主人确认/.test(t) && t.includes('新设备连上了：iPhone') && /vpush/.test(t));
		ok('不出现路由器钥匙' + sfx, !(await page.content()).includes(R1.rkey));
		const o1 = await overlap(page, '.dd > *, .dd-kv > *, .dd-li > *'), sw1 = await page.evaluate(() => document.documentElement.scrollWidth);
		ok('详细信息：不重叠、不超出、不横向滚动' + sfx, !o1 && sw1 <= dv.viewport.width + 1, o1 + ' 宽' + sw1);
		await shot('detail');
		await page.locator('.dd-sec', { hasText: '心跳和状态' }).scrollIntoViewIfNeeded(); await shot('detail2');
		await page.locator('.dd-sec', { hasText: '上线记录' }).scrollIntoViewIfNeeded(); await shot('detail3');
		await page.locator('.drawer .icon-btn, .drawer [aria-label="关闭"]').first().click().catch(() => page.keyboard.press('Escape')); await W(500);
		await page.locator('.hub-row', { hasText: '书房 iStoreOS' }).getByRole('button', { name: '详细信息' }).click(); await W(1500);
		const t2 = (await page.locator('.dd').innerText()).replace(/\s+/g, ' ');
		ok('5.2.3 的老路由器：上线记录写「v5.2.3 的面板不报，6.0.1 起才有」，不写「没打开过」；DNS 有问题' + sfx, t2.includes('v5.2.3 的面板不报，6.0.1 起才有') && /最后打开面板 5\.x 不报/.test(t2) && !t2.includes('没打开过') && !t2.includes('没记录') && /DNS 不通|DNS 有问题/.test(t2), t2.slice(t2.indexOf('心跳和状态'), t2.indexOf('心跳和状态') + 400));
		await page.locator('.dd-sec', { hasText: '上线记录' }).scrollIntoViewIfNeeded(); await shot('old');
		await page.locator('.drawer .icon-btn, .drawer [aria-label="关闭"]').first().click().catch(() => page.keyboard.press('Escape')); await W(500);
		await page.locator('.hub-row', { hasText: '阳台 ImmortalWrt' }).getByRole('button', { name: '详细信息' }).click(); await W(1500);
		const t3 = (await page.locator('.dd').innerText()).replace(/\s+/g, ' ');
		ok('DNS 不通：写出原因（哪个程序、转给的端口）' + sfx, t3.includes('DNS 不通：本机超时 局域网地址超时 · 53 端口：dnsmasq · 转给的 7874 端口没有程序'), t3.slice(t3.indexOf('DNS'), t3.indexOf('DNS') + 120));
		await page.locator('.dd-sec', { hasText: '心跳和状态' }).scrollIntoViewIfNeeded(); await shot('dnsw');
		ok('页面没有脚本报错' + sfx, !errs.length, errs.join(' | '));
	} catch (e) { ok('没出意外' + sfx, false, e.message); }
	await ctx.close();
}
await browser.close(); server.close();
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 400))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
