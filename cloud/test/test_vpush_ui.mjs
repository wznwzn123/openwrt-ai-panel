// #96 后台「路由器」里给某一台推版本（用户 11/30 03:17 弹窗定）：真浏览器打开，「推版本」→ 选正式版 / 尝鲜版、写一句话 → 推送；
// 列表里标「推了 vX · 等主人确认」和那句话，能「撤回推送」；320 / 390 深色 / 430 / 电脑不重叠、不横向滚动。用法：node test/test_vpush_ui.mjs [--shots 目录]
import './nonet.mjs'; // 测试默认不许连外网（#113）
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
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: { ...req.headers, 'cf-connecting-ip': '127.0.0.' + (1 + Math.floor(Math.random() * 250)) }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8232, z));
const B = 'http://localhost:8232';
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const api = async (path, body, hdr = {}) => (await realFetch(B + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();
const H = env.H.get('hub'), S = H.ctx.storage;
/* ---------- 准备：一台 v6.0.2 的托管版（客厅 Kwrt）、一台在用尝鲜版 v6.0.4 的；最新正式版 v6.0.3，挑中的尝鲜版 v6.0.4 ---------- */
const inv = (await api('/api/admin/invites', { direct: true, max: 5, svc: 7, note: 'x' }, ADM)).invite.code;
const R1 = await api('/api/register', { invite: inv, name: '客厅 Kwrt', model: 'JDCloud AX1800 Pro' });
const R2 = await api('/api/register', { invite: inv, name: '书房', model: 'Xiaomi AX3000T' });
await env.W.get('dev:' + R1.sub).ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.2', hot: 5 } });
await env.W.get('dev:' + R2.sub).ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.4', hot: 0 } });
const R3 = await api('/api/register', { invite: inv, name: '老面板', model: 'Redmi AX6000' });
await env.W.get('dev:' + R3.sub).ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.2', hot: 4 } });
await H.setMeta('prerel', { tag: 'v6.0.4', ver: '6.0.4' });
ok('[准备] 两台都开通好了', R1.sub && R2.sub, JSON.stringify([R1.error, R2.error]));
const DEV = {
	w320: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	'w390-dark': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, dark: true },
	w430: { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
	w1280: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 },
};
const overlap = (p) => p.evaluate(() => {
	const sel = '.hub-row > *, .hub-row-acts > *, .hub-row-title > *, .modal-box > *, .modal button';
	const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0);
	const bad = [];
	for (const e of els) { const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) bad.push('超出：' + (e.className || e.tagName).toString().slice(0, 30)); }
	for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
		const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a) || a.parentElement !== b.parentElement) continue;
		const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
		if (x.left < y.right - 2 && y.left < x.right - 2 && x.top < y.bottom - 2 && y.top < x.bottom - 2) bad.push((a.className || a.tagName).toString().slice(0, 24) + '×' + (b.className || b.tagName).toString().slice(0, 24));
	}
	return [...new Set(bad)].slice(0, 6).join('；');
});
const W = (ms) => new Promise((z) => setTimeout(z, ms));
// 按钮收进「更多」以后（用户 11/30 12:05）：点这一行的「更多」，再点菜单里的那一项
const more = async (page, row, label) => { await row.locator('.mm-btn').click(); await new Promise((z) => setTimeout(z, 250)); await page.locator('.mm-pop .menu-item', { hasText: label }).first().click(); };
const browser = await chromium.launch();
for (const [dn, dv] of Object.entries(DEV)) {
	const sfx = ' [' + dn + ']';
	await S.delete('vp:' + R1.sub); await S.delete('vp:' + R2.sub); await S.delete('vp:' + R3.sub);
	const ctx = await browser.newContext({ ...dv, colorScheme: dv.dark ? 'dark' : 'light' });
	const page = await ctx.newPage(); const errs = [];
	page.on('pageerror', (e) => errs.push(e.message));
	const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/vpush-${n}-${dn}.png` }); };
	try {
		await page.goto(B + '/admin'); await W(1200);
		await page.fill('input[type=password]', 'admin-key-1234567890'); await page.click('button[type=submit]'); await W(2000);
		await page.goto(B + '/admin#/devices'); await W(1600);
		const row = page.locator('.hub-row', { hasText: '客厅 Kwrt' });
		await row.locator('.mm-btn').click(); await W(300);
		ok('路由器列表：每台「更多」里有「推版本」' + sfx, await page.locator('.mm-pop .menu-item', { hasText: '推版本' }).isVisible());
		await page.locator('.mm-pop .menu-item', { hasText: '推版本' }).click(); await W(500);
		const mt = (await page.textContent('.modal')) || '';
		ok('推版本：标题、现在的版本、主人点「装」才装、7 天作废、能写一句话；能选尝鲜版 v6.0.4（不勾推正式版 v6.0.3）' + sfx, /给「客厅 Kwrt」推版本/.test(mt) && /现在 v6\.0\.2/.test(mt) && /主人在面板里点「装」才装/.test(mt) && /7 天没点就作废/.test(mt) && /给主人看的一句话（选填）/.test(mt) && /推尝鲜版 v6\.0\.4（不勾推正式版 v6\.0\.3）/.test(mt), mt.slice(0, 300));
		const o1 = await overlap(page), sw1 = await page.evaluate(() => document.documentElement.scrollWidth);
		ok('推版本的框：不重叠、不超出、不横向滚动' + sfx, !o1 && sw1 <= dv.viewport.width + 1, o1 + ' 宽' + sw1);
		await page.locator('.modal textarea, .modal input[type=text], .modal input:not([type])').first().fill('修了你反馈的覆写设置问题');
		await page.locator('.modal').getByText(/推尝鲜版 v6\.0\.4/).click(); await W(200);
		ok('勾上「推尝鲜版」' + sfx, await page.locator('.modal input[type=checkbox]').isChecked());
		await shot('ask');
		await page.locator('.modal').getByRole('button', { name: '推送' }).click(); await W(1500);
		const vp = await S.get('vp:' + R1.sub);
		ok('推送：推的是尝鲜版 v6.0.4、带着那句话' + sfx, vp && vp.ch === 'beta' && vp.ver === '6.0.4' && vp.note === '修了你反馈的覆写设置问题' && vp.st === 'wait', JSON.stringify(vp));
		const txt = await page.textContent('.content');
		ok('列表里标「推了 v6.0.4 尝鲜版 · 等主人确认」和那句话、有「撤回推送」' + sfx, /推了 v6\.0\.4 尝鲜版 · 等主人确认/.test(txt) && /推送说明：修了你反馈的覆写设置问题/.test(txt) && await (async () => { await row.locator('.mm-btn').click(); await W(300); const v = await page.locator('.mm-pop .menu-item', { hasText: '撤回推送' }).isVisible(); await page.keyboard.press('Escape'); await W(200); return v; })(), txt.slice(0, 300));
		// 在用尝鲜版的那台：只能退回正式版
		await more(page, page.locator('.hub-row', { hasText: '书房' }), '推版本'); await W(500);
		const m2 = (await page.textContent('.modal')) || '';
		ok('在用尝鲜版的：只能推「退回正式版 v6.0.3」，没有勾选' + sfx, /推退回正式版 v6\.0\.3/.test(m2) && !(await page.locator('.modal input[type=checkbox]').count()), m2.slice(0, 200));
		await page.locator('.modal').getByRole('button', { name: '取消' }).click(); await W(400);
		const o2 = await overlap(page), sw2 = await page.evaluate(() => document.documentElement.scrollWidth);
		ok('列表排版不重叠、不超出、没有横向滚动' + sfx, !o2 && sw2 <= dv.viewport.width + 1, o2 + ' 宽' + sw2);
		await row.scrollIntoViewIfNeeded(); await shot('list');
		if (dn === 'w1280') {
			await more(page, row, '撤回推送'); await W(400);
			ok('撤回推送：确认框说清楚' + sfx, /主人打开面板不再看到 v6\.0\.4/.test(await page.textContent('.modal')));
			await page.locator('.modal').getByRole('button', { name: '撤回' }).click(); await W(1200);
			ok('撤回了：列表标「已撤回」' + sfx, (await S.get('vp:' + R1.sub)).st === 'cancel' && /推了 v6\.0\.4 尝鲜版 · 已撤回/.test(await page.textContent('.content')));
		}
		// 面板太旧（6.0.2-h4）：说清楚收不到卡片，没有尝鲜版可选
		await more(page, page.locator('.hub-row', { hasText: '老面板' }), '推版本'); await W(500);
		const m3 = (await page.textContent('.modal')) || '';
		ok('面板太旧的：写清楚收不到推送卡片，只能推正式版' + sfx, /现在 v6\.0\.2-h4/.test(m3) && /这台面板太旧，收不到推送卡片/.test(m3) && /推正式版 v6\.0\.3/.test(m3) && !(await page.locator('.modal input[type=checkbox]').count()), m3.slice(0, 260));
		await page.locator('.modal').getByRole('button', { name: '取消' }).click(); await W(400);
		// 一次推多台：给筛选出来的那些台
		const bb = page.getByRole('button', { name: /给这 \d+ 台推版本/ });
		ok('列表上面：「给这 3 台推版本」' + sfx, await bb.isVisible() && /给这 3 台推版本/.test(await bb.textContent()));
		const o3 = await overlap(page), sw3 = await page.evaluate(() => document.documentElement.scrollWidth);
		ok('那一行不重叠、不横向滚动' + sfx, !o3 && sw3 <= dv.viewport.width + 1, o3 + ' 宽' + sw3);
		await bb.scrollIntoViewIfNeeded(); await shot('batchbar');
		if (dn === 'w390-dark' || dn === 'w1280') {
			await bb.click(); await W(500);
			const m4 = (await page.textContent('.modal')) || '';
			ok('一次推多台的框：每种版本能推几台' + sfx, /给筛选出来的 3 台推版本/.test(m4) && /正式版 v6\.0\.3：能推 2 台/.test(m4) && /尝鲜版 v6\.0\.4：能推 1 台/.test(m4), m4.slice(0, 260));
			await shot('batchask');
			await page.locator('.modal').getByRole('button', { name: '推送' }).click(); await W(1500);
			const a1 = await S.get('vp:' + R1.sub), a3 = await S.get('vp:' + R3.sub);
			ok('推送：正式版 v6.0.3 推给能推的（替换掉刚才等确认的）' + sfx, a1 && a1.ver === '6.0.3' && a3 && a3.ver === '6.0.3', JSON.stringify([a1 && a1.ver, a3 && a3.ver]));
			// 装失败：后台写原因
			const f1 = await S.get('vp:' + R1.sub); f1.st = 'fail'; f1.why = '安装包下载不下来（官网和 GitHub 都试过）'; await S.put('vp:' + R1.sub, f1);
			await page.reload(); await W(1600);
			const t5 = await page.textContent('.content');
			ok('装失败：标「装失败」、写原因' + sfx, /推了 v6\.0\.3 · 装失败/.test(t5) && /没装成：安装包下载不下来/.test(t5), t5.slice(0, 300));
			await page.locator('.hub-row', { hasText: '客厅 Kwrt' }).scrollIntoViewIfNeeded(); await shot('fail');
		}
		ok('页面没有脚本报错' + sfx, !errs.length, errs.join(' | '));
	} catch (e) { ok('没出意外' + sfx, false, e.message); }
	await ctx.close();
}
await browser.close(); server.close();
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
