// 12/06 修复面板（官网「我的路由器」，真浏览器）：改过几个、「修复面板」按钮、确认框、等路由器执行、正在修复、修好 / 没修好 / 没执行
// 需要 Playwright：node test/test_repair_ui.mjs [--shots 目录]
import http from 'http';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (u.hostname === 'api.cloudflare.com') { const R = (result) => new Response(JSON.stringify({ success: true, result, errors: [] })); if (m === 'POST' && u.pathname.endsWith('/cfd_tunnel')) return R({ id: 't' + Math.random(), token: 'tok' }); if (m === 'POST' && u.pathname.endsWith('/dns_records')) return R({ id: 'd' + Math.random() }); return R({}); }
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const S = () => env.H.get('hub').ctx.storage;
const server = http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) h['set-cookie'] = sc;
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8139, z));
const B = 'http://localhost:8139';
const api = async (path, body, hdr = {}) => (await realFetch(B + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const W = (ms) => new Promise((z) => setTimeout(z, ms));
const inv = (await api('/api/admin/invites', { direct: true, max: 9 }, ADM)).invite.code;
const browser = await chromium.launch();
for (const [w, h] of [[320, 700], [390, 844], [1280, 860]]) {
	const T = '［' + w + '］';
	const R = await api('/api/register', { invite: inv, name: 'Home', model: 'Xiaomi AX3000T' });
	const rep = (x) => env.W.get('dev:' + R.sub).ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.2.0', ed: 'ai', ...x } });
	await rep({ fc: 0 });
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900 });
	const page = await ctx.newPage(); const errs = []; page.on('pageerror', (x) => errs.push(x.message));
	await page.goto(B + '/app#reg'); await W(700);
	await page.fill('#fReg [name=email]', 'r' + w + '@x.com'); await page.fill('#fReg [name=password]', 'pass-r' + w + '-1234'); await page.click('#fReg button.primary'); await W(1500);
	if (!(await page.isVisible('#fBind [name=code]'))) await page.click('.oldpair summary');
	await page.fill('#fBind [name=code]', (await api('/api/pair/start', { sub: R.sub, rkey: R.rkey })).code); await page.click('#fBind button'); await W(1200);
	if (await page.isVisible('.mask')) { await page.click('.mask [data-x]'); await W(300); }
	await page.reload(); await W(1500);
	let card = page.locator(`[data-sub="${R.sub}"]`);
	ok('没改过：不显示「修复面板」按钮和那一行' + T, !(await card.locator('[data-rep]').count()) && !/面板文件被改过/.test(await card.textContent()));
	await rep({ fc: 3 }); await page.reload(); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`);
	ok('改过 3 个：写「面板文件被改过 3 个」，有「修复面板」按钮' + T, /面板文件被改过 3 个/.test(await card.textContent()) && await card.locator('[data-rep]').isVisible());
	ok('按钮一行放得下、不横向滚动' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
	if (SHOTS) await card.screenshot({ path: `${SHOTS}/rep-card-${w}.png` });
	await card.locator('[data-rep]').click(); await W(500);
	const mt = await page.locator('.mask').textContent();
	ok('确认框：修复哪台、换回哪个版本原版、改过的先存起来、设置保留、不会断网' + T, /修复「Home」的面板/.test(mt) && /v6\.2\.0 原版/.test(mt) && /modified/.test(mt) && /不会断网/.test(mt), mt);
	ok('确认框不超出屏幕' + T, await page.evaluate(() => { const r = document.querySelector('.mask .card').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }));
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/rep-confirm-${w}.png` });
	await page.click('.mask [data-ok]'); await W(1500);
	card = page.locator(`[data-sub="${R.sub}"]`);
	ok('点「开始修复」：提示 3 分钟内开始，卡片写「等路由器执行」' + T, /等路由器执行/.test(await card.textContent()), (await card.textContent()).slice(0, 300));
	const c = await env.W.get('dev:' + R.sub).getCfg();
	ok('指令记下了（心跳带回去）' + T, c.cmd && c.cmd.to === 'repair');
	if (SHOTS) await card.screenshot({ path: `${SHOTS}/rep-wait-${w}.png` });
	await rep({ fc: 3, rp: c.cmd.id + ':run' }); await page.reload(); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`);
	ok('路由器报开始了：写「正在修复面板」' + T, /正在修复面板：面板会断开一会儿/.test(await card.textContent()));
	await card.locator('[data-rep]').click(); await W(400);
	ok('正在修复时再点：不弹确认框，只提示' + T, !(await page.isVisible('.mask')));
	await rep({ fc: 3, rp: c.cmd.id + ':fail' }); await page.reload(); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`);
	ok('没修好：写清楚已经换回修复前的文件' + T, /面板没修好：已换回修复前的文件/.test(await card.textContent()));
	if (SHOTS) await card.screenshot({ path: `${SHOTS}/rep-fail-${w}.png` });
	await rep({ fc: 0, rp: c.cmd.id + ':ok' }); await page.reload(); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`);
	ok('修好了：按钮和那一行都没了' + T, !(await card.locator('[data-rep]').count()) && !/面板文件被改过|没修好/.test(await card.textContent()));
	// 6.7 恢复默认布局：自己改过才有按钮；点了等路由器执行；做完按钮没了、提示一句
	ok('没改过布局：没有「恢复默认布局」' + T, !(await card.locator('[data-lay]').count()));
	await rep({ fc: 1, ly: 'owner' }); await page.reload(); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`); ok('改过布局：有按钮，不横向滚动' + T, await card.locator('[data-lay]').isVisible() && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); if (SHOTS) await card.screenshot({ path: `${SHOTS}/lay-card-${w}.png` });
	await card.locator('[data-lay]').click(); await W(500); ok('确认框写清楚只恢复自己的' + T, /恢复「Home」的默认布局/.test(await page.textContent('.mask')) && /别人的不变/.test(await page.textContent('.mask'))); if (SHOTS) await page.screenshot({ path: `${SHOTS}/lay-confirm-${w}.png` });
	await page.click('.mask [data-ok]'); await W(1500); card = page.locator(`[data-sub="${R.sub}"]`); ok('点了：写等路由器执行，按钮先收起' + T, /正在恢复默认布局：等路由器执行/.test(await card.textContent()) && !(await card.locator('[data-lay]').count())); if (SHOTS) await card.screenshot({ path: `${SHOTS}/lay-wait-${w}.png` });
	{ const st = env.W.get('dev:' + R.sub).ctx.storage, c2 = await st.get('cfg'); ok('记下要恢复谁的' + T, c2.lyr && c2.lyr.uids.includes('owner')); delete c2.lyr; await st.put('cfg', c2); } await rep({ fc: 0, ly: '' }); await W(9500); card = page.locator(`[data-sub="${R.sub}"]`); ok('做完：自己刷新，那一行没了' + T, !/恢复默认布局/.test(await card.textContent()), (await card.textContent()).slice(0, 200));
	ok('没有页面错误' + T, !errs.length, errs.join('；'));
	await ctx.close();
}
await browser.close(); server.close();
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + note)); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
