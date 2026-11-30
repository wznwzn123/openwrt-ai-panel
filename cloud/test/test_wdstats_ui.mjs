// 后台「看门狗统计」（用户 11/30 16:33「后台再加一个统计看门狗报告的各种类型问题，要详细。上面的任务再加个一键提醒」；16:36「还能点进去查看是哪个路由器报错」）
// 真浏览器：菜单里有、三个数、按类型分组、点开看原因 / 版本 / 型号 / 每台、点一台打开详细信息（有路由器报的问题）、每类一键提醒旧版本、按路由器；
// 路由器页顶上「提醒 N 台旧版本升级」；320 / 390 深色 / 430 / 电脑不重叠、不横向滚动
// 用法：node test/test_wdstats_ui.mjs [--shots 目录]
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
	if (u.hostname === 'localhost' && u.port === '8236') return realFetch(input, init);
	if (url === 'https://api.resend.com/emails') return new Response('{"id":"m"}');
	if (u.hostname === 'api.cloudflare.com') return new Response(JSON.stringify({ success: true, result: { id: 'x' }, errors: [] }));
	if (u.hostname === 'api.github.com' && u.pathname.endsWith('/releases/latest')) return new Response(JSON.stringify({ tag_name: 'v6.0.3', assets: [], body: '## 6.0.3\n- x', published_at: '2026-11-29T00:00:00Z' }));
	if (u.hostname === 'api.github.com') return new Response('[]');
	return new Response('', { status: 200 });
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
await new Promise((z) => server.listen(8236, z));
const B = 'http://localhost:8236', ADM = { authorization: 'Bearer admin-key-1234567890' };
const api = async (p, body, hdr = {}) => (await mod.default.fetch(new Request('http://localhost' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.9', ...hdr }, body: body ? JSON.stringify(body) : undefined }), env)).json();
const OK = { wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'ok', ready: 4, mem: 200 };
const bt = (R, rep) => mod.default.fetch(new Request('https://' + R.sub + '.localhost/cloud/beat/r/' + R.rkey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rep) }), env);
const nn = (R, b) => mod.default.fetch(new Request('https://' + R.sub + '.localhost/cloud/n/' + R.rkey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), env);
/* ---------- 准备：三台；书房那台 5.2.3 DNS 一直坏着；客厅 DNS 坏过一次、重启过、报过 DNS 和内存；卧室最新版、没问题 ---------- */
const realNow = Date.now; let T = realNow() - 3 * 3600e3; Date.now = () => T;
const inv = (await api('/api/admin/invites', { direct: true, max: 9, svc: 30, note: 'x' }, ADM)).invite.code;
const reg = (name, model) => api('/api/register', { invite: inv, name, model });
const A = await reg('客厅 Kwrt', 'JDCloud RE-SS-01'), S = await reg('书房 iStoreOS', 'Hlink H28K'), D = await reg('卧室 OpenWrt', 'Redmi AX6000');
// 客厅那台的主人账号（用户 11/30 16:55「必须看到路由器主人的账号」）；书房那台没绑账号
const HS = () => env.H.get('hub').ctx.storage;
const ua = 'u' + Math.random().toString(36).slice(2, 12);
await HS().put('u:' + ua, { email: 'aming@qq.com', created: T, devs: [] }); await HS().put('e:aming@qq.com', ua);
{ const d = await HS().get('d:' + A.sub); d.users = [ua]; d.owner = ua; await HS().put('d:' + A.sub, d); const u = await HS().get('u:' + ua); u.devs = [{ sub: A.sub, at: T }]; await HS().put('u:' + ua, u); }
await bt(A, { ...OK, up: 86400, ver: '6.0.2', hot: 8 }); await bt(S, { ...OK, up: 500, ver: '5.2.3' }); await bt(D, { ...OK, up: 900, ver: '6.0.3' });
T += 60e3; await bt(A, { ...OK, dns: 'down', dnsw: '本机超时 · 53 端口：dnsmasq', up: 86460, ver: '6.0.2', hot: 8 });
T += 10e3; await nn(A, { lvl: 'err', kind: 'dns', title: 'DNS 解析失败：外网是通的，dnsmasq 没回应', body: '本机超时 局域网地址超时 · 53 端口：dnsmasq\nNov 30 dnsmasq[1]: query[A] private.example' });
T += 600e3; await bt(A, { ...OK, up: 87060, ver: '6.0.2', hot: 8 });
T += 10e3; await nn(A, { lvl: 'ok', kind: 'dns', title: 'DNS 恢复正常（坏了 10 分钟）' });
T += 200e3; await bt(A, { ...OK, up: 30, ver: '6.0.2', hot: 8 });
T += 60e3; await nn(A, { lvl: 'warn', kind: 'mem', title: '内存快用完了（只剩 12MB），可能导致程序被系统杀掉' });
T += 60e3; await bt(S, { ...OK, dns: 'down', up: 9000, ver: '5.2.3' });
// 储藏室那台 40 天前就离线了、一直没回来（用户 11/30 18:0x：单独算一类，不算进这段时间「出过问题」）
const E = await reg('储藏室 OpenWrt', 'Newifi D2');
await bt(E, { ...OK, up: 100, ver: '6.0.3' });
{ const ws = env.W.get(env.W.idFromName('dev:' + E.sub)).ctx.storage, t40 = T - 40 * 864e5;
	await ws.put('s', { state: 'down', since: t40, key: '', msg: '路由器离线' }); await ws.put('ev', [{ t: t40, kind: 'cloud', st: 'down', key: '', msg: '路由器离线：可能断电，也可能家里断网', from: t40 / 1000 }]); }
Date.now = realNow;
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
// 卡片不能超出外面那块面板（以前按钮宽 100% 再加边框超出去了）
const inPanel = (p) => p.evaluate(() => { const bad = []; for (const e of document.querySelectorAll('.wd-dev, .wd-head, .wd-type')) { const pn = e.closest('.panel, section, .hub-stack'); if (!pn) continue; const a = e.getBoundingClientRect(), b = pn.getBoundingClientRect(); if (a.width && (a.right > b.right + 1 || a.left < b.left - 1)) bad.push((e.className || '').toString().slice(0, 20) + ' ' + Math.round(a.right) + '>' + Math.round(b.right)); } return bad.slice(0, 4).join('；'); });
const browser = await chromium.launch();
let first = true;
for (const [dn, dv] of Object.entries(DEV)) {
	const sfx = ' [' + dn + ']';
	const ctx = await browser.newContext({ ...dv, colorScheme: dv.dark ? 'dark' : 'light' });
	const page = await ctx.newPage(); const errs = [];
	page.on('pageerror', (e) => errs.push(e.message));
	const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/wdstats-${n}-${dn}.png` }); };
	const sw = () => page.evaluate(() => document.documentElement.scrollWidth);
	try {
		await page.goto(B + '/admin'); await W(1200);
		await page.fill('input[type=password]', 'admin-key-1234567890'); await page.click('button[type=submit]'); await W(2000);
		await page.goto(B + '/admin#/wdstats'); await W(2000);
		const t = (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
		ok('页面：标题、三个数（出过问题 2 / 4 台、5 次、现在还没好 1 个：40 天前就离线的不算）' + sfx, t.includes('看门狗统计') && /出过问题 2 \/ 4 台/.test(t) && /问题次数 5 次/.test(t) && /现在还没好 1 个/.test(t), t.slice(0, 300));
		ok('分组：官网按心跳判断、路由器自己报的、重启' + sfx, t.includes('官网按心跳判断') && t.includes('路由器自己报的') && t.includes('重启'));
		const dns = page.locator('.wd-type[data-k="p_dns"]');
		ok('DNS 有问题：没好 1、2 次、2 台（还没好的排最前）' + sfx, /没好 1/.test(await dns.innerText()) && /2 次/.test(await dns.innerText()) && /2 台/.test(await dns.innerText()) && (await page.locator('.wd-grp').first().locator('.wd-type').first().getAttribute('data-k')) === 'p_dns');
		const lo = page.locator('.wd-type[data-k="down_old"]'), lot = (await lo.innerText().catch(() => '')).replace(/\s+/g, ' ');
		ok('「离线超过 7 天」单独一类，排在官网判断的最后，只写几台和什么时候离线的' + sfx, lot.includes('离线超过 7 天') && lot.includes('1 台') && !lot.includes('没好') && !lot.includes(' 次') && lot.includes('最近一台 40 天前离线') && (await page.locator('.wd-grp').first().locator('.wd-type').last().getAttribute('data-k')) === 'down_old', lot);
		await lo.locator('.wd-head').click(); await W(400);
		const lob = (await lo.locator('.wd-body').innerText()).replace(/\s+/g, ' ');
		ok('点开：那台写型号、版本、40 天前离线' + sfx, lob.includes('储藏室 OpenWrt') && lob.includes('Newifi D2 · v6.0.3 · 40 天前离线') && !(await lo.locator('.wd-dev').innerText()).includes('没好'), lob.slice(0, 300));
		await lo.locator('.wd-body').scrollIntoViewIfNeeded(); await shot('old');
		await lo.locator('.wd-head').click(); await W(300);
		await page.evaluate(() => scrollTo(0, 0));
		const o0 = await overlap(page, '.wd-head > *, .wd-sum > *, .wd-sum-i > *'), s0 = await sw();
		ok('列表不重叠、不横向滚动' + sfx, !o0 && s0 <= dv.viewport.width + 1, o0 + ' 宽' + s0);
		await shot('list');
		await dns.locator('.wd-head').click(); await W(400);
		const b = (await dns.locator('.wd-body').innerText()).replace(/\s+/g, ' ');
		ok('点开：原因、版本（v6.0.2 V8、v5.2.3）、型号、两台路由器' + sfx, b.includes('原因') && b.includes('v6.0.2 V8 · 1 台') && b.includes('v5.2.3 · 1 台') && b.includes('Hlink H28K · 1 台') && (await dns.locator('.wd-dev').count()) === 2, b.slice(0, 400));
		ok('每台写主人账号（没绑的写没绑账号）' + sfx, (await dns.locator('.wd-dev', { hasText: '客厅 Kwrt' }).innerText()).includes('aming@qq.com') && (await dns.locator('.wd-dev', { hasText: '书房 iStoreOS' }).innerText()).includes('没绑账号'));
		ok('每类里一键提醒旧版本：提醒 2 台旧版本升级' + sfx, (await dns.getByRole('button', { name: '提醒 2 台旧版本升级' }).count()) === 1);
		const o1 = await overlap(page, '.wd-body > *, .wd-dev > *, .wd-why > *'), s1 = await sw();
		ok('点开后不重叠、不横向滚动' + sfx, !o1 && s1 <= dv.viewport.width + 1, o1 + ' 宽' + s1);
		const ip1 = await inPanel(page);
		ok('点开后卡片都在面板里' + sfx, !ip1, ip1);
		await dns.locator('.wd-body').scrollIntoViewIfNeeded(); await shot('open');
		// 一键提醒（第一次真的提醒，后面 12 小时内跳过）
		await dns.getByRole('button', { name: '提醒 2 台旧版本升级' }).click(); await W(400);
		const cf = (await page.locator('[role=dialog]').last().innerText()).replace(/\s+/g, ' ');
		ok('确认框：标题写几台、正文写哪一类和后果' + sfx, cf.includes('提醒 2 台旧版本升级') && cf.includes('「DNS 有问题」里的旧版本路由器'), cf.slice(0, 200));
		await page.getByRole('button', { name: '提醒', exact: true }).click(); await W(1500);
		const toast = (await page.locator('.toast-msg').allInnerTexts()).join(' ');
		ok('提醒结果' + sfx, first ? toast.includes('提醒了 2 台') : toast.includes('跳过 2 台'), toast);
		// 点一台：打开它的详细信息，看得到路由器报的问题
		await dns.locator('.wd-dev', { hasText: '客厅 Kwrt' }).click(); await W(1500);
		const d = (await page.locator('.dd').innerText()).replace(/\s+/g, ' ');
		ok('点一台：打开详细信息，有「路由器报的问题」和原因、重启' + sfx, d.includes('客厅 Kwrt') && d.includes('路由器报的问题') && d.includes('DNS 解析失败：外网是通的，dnsmasq 没回应') && d.includes('本机超时 局域网地址超时 · 53 端口：dnsmasq') && /重启（最近 1 次）/.test(d), d.slice(d.indexOf('路由器报的问题'), d.indexOf('路由器报的问题') + 300));
		const kv = (await page.locator('.dd-sec', { hasText: '基本' }).first().locator('dt').first().innerText()).trim();
		ok('详细信息第一行就是主人账号' + sfx, kv === '主人账号' && /主人账号 aming@qq\.com/.test(d), d.slice(0, 200));
		ok('不存日志：详细信息里没有日志里的网址' + sfx, !(await page.content()).includes('private.example'));
		await page.locator('.dd-sec', { hasText: '路由器报的问题' }).scrollIntoViewIfNeeded(); await shot('drawer');
		await page.locator('.drawer .icon-btn, .drawer [aria-label="关闭"]').first().click().catch(() => page.keyboard.press('Escape')); await W(500);
		// 按路由器
		await page.locator('.filterbar').first().getByText('按路由器').click(); await W(600);
		const pr = (await page.locator('.wd-per').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
		ok('按路由器：两台，还没好的（书房）在前，写出主人账号和哪些问题' + sfx, pr.length === 2 && pr[0].includes('书房 iStoreOS') && pr[0].includes('没好 1') && pr[0].includes('没绑账号') && pr[1].includes('aming@qq.com') && pr[1].includes('DNS 有问题') && pr[1].includes('重启'), pr.join(' | '));
		const o2 = await overlap(page, '.wd-per > *, .wd-dev-t > *'), s2 = await sw();
		ok('按路由器不重叠、不横向滚动' + sfx, !o2 && s2 <= dv.viewport.width + 1, o2 + ' 宽' + s2);
		const ip2 = await inPanel(page);
		ok('按路由器的卡片都在面板里' + sfx, !ip2, ip2);
		await shot('per');
		// 24 小时 / 30 天
		await page.getByRole('radio', { name: '30 天' }).click().catch(async () => page.getByText('30 天', { exact: true }).click()); await W(1200);
		ok('切到 30 天能读' + sfx, /出过问题 2 \/ 4 台/.test((await page.locator('.wd-sum').innerText()).replace(/\s+/g, ' ')));
		// 路由器页顶上：一键提醒全部旧版本
		await page.goto(B + '/admin#/devices'); await W(1600);
		const hb = page.getByRole('button', { name: '提醒 2 台旧版本升级' });
		ok('路由器页顶上：「提醒 2 台旧版本升级」' + sfx, (await hb.count()) === 1);
		await hb.click(); await W(400);
		const cf2 = (await page.locator('[role=dialog]').last().innerText()).replace(/\s+/g, ' ');
		ok('确认框写出是哪几台' + sfx, cf2.includes('提醒 2 台旧版本升级') && cf2.includes('客厅 Kwrt') && cf2.includes('书房 iStoreOS') && !cf2.includes('卧室 OpenWrt'), cf2.slice(0, 200));
		await shot('devices-remind');
		await page.getByRole('button', { name: '取消' }).click(); await W(300);
		const sw3 = await sw();
		ok('路由器页不横向滚动' + sfx, sw3 <= dv.viewport.width + 1, '宽' + sw3);
		// 菜单
		if (dv.viewport.width >= 1000) ok('左边菜单有「看门狗统计」' + sfx, (await page.locator('nav, aside').getByText('看门狗统计').count()) >= 1);
		ok('页面没有脚本报错' + sfx, !errs.length, errs.join(' | '));
	} catch (e) { ok('没出意外' + sfx, false, e.message); }
	first = false;
	await ctx.close();
}
await browser.close(); server.close();
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 400))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
