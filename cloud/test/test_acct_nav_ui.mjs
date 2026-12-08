// 12/03 官网账号页：调整布局时区块名字不写两遍、提示条不加说明；读账号时顶栏不写「登录」（有上次的数据马上显示头像，没有先放占位）；退出后顶栏换回「登录」
// 需要 Playwright：node test/test_acct_nav_ui.mjs [--shots 目录]
import http from 'http';
import fs from 'fs';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : ''; if (OUT) fs.mkdirSync(OUT, { recursive: true });
const DELAY = 1500;
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const mod = await load();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => { const u = new URL(typeof input === 'string' ? input : input.url); if (u.hostname === 'localhost') return realFetch(input, init); return new Response('{}'); };
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
let slow = false;
const server = http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	if (slow && /^\/api\/(account\/)?me\b/.test(req.url)) await new Promise((z) => setTimeout(z, DELAY));
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) h['set-cookie'] = sc;
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8141, z));
const B = 'http://localhost:8141', W = (ms) => new Promise((z) => setTimeout(z, ms));
const b = await chromium.launch();
const navOf = (p) => p.evaluate(() => { const a = document.getElementById('navLogin'); return { txt: a.textContent.trim(), me: a.classList.contains('nav__me'), wait: a.classList.contains('nav__wait'), trial: !!document.querySelector('.nav a.btn[href="/app#reg"]') }; });
for (const [w, h, dark] of [[1280, 860, 0], [390, 844, 1], [320, 640, 0]]) {
	const T = '［' + w + '］';
	const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
	const p = await c.newPage(); const errs = []; p.on('pageerror', (x) => errs.push(x.message)); p.on('dialog', (d) => d.accept());
	await p.goto(B + '/app#reg'); await W(800);
	await p.fill('#fReg [name=email]', 'n' + w + '@x.com'); await p.fill('#fReg [name=password]', 'pass-n' + w + '-1234'); await p.click('#fReg button.primary'); await W(1800);
	ok('登录后顶栏是头像和名字' + T, (await navOf(p)).me && !(await navOf(p)).wait);
	// 调整布局
	await p.evaluate(() => document.getElementById('layEdit').click()); await W(900);
	const lay = await p.evaluate(() => [...document.querySelectorAll('.blk .lay-tools')].map((t) => ({ b: t.querySelector('b').textContent, name: t.closest('.blk').dataset.name, h2: (t.closest('.blk').querySelector('h2') || {}).textContent, aria: [...t.querySelectorAll('button')].map((x) => x.getAttribute('aria-label') || '') })));
	ok('调整布局：工具条不写区块名字（区块自己的标题照旧，名字只出现一次）' + T, lay.length === 4 && lay.every((x) => x.b === '' && x.h2 === x.name), JSON.stringify(lay));
	ok('调整布局：按钮的读屏名字带上是哪一块' + T, lay.every((x) => x.aria.every((a) => a.includes(x.name))), JSON.stringify(lay.map((x) => x.aria)));
	ok('调整布局：提示条只有标题和按钮，不加说明', await p.evaluate(() => !document.querySelector('#layBar span') && /^调整布局/.test(document.getElementById('layBar').textContent.trim())));
	await p.evaluate(() => document.querySelector('.blk[data-blk="help"] [data-lh]').click()); await W(500);
	ok('调整布局：隐藏了的那块工具条写「已隐藏」' + T, await p.evaluate(() => document.querySelector('.blk[data-blk="help"] .lay-tools b').textContent === '已隐藏'));
	if (OUT) await p.screenshot({ path: `${OUT}/acctnav-lay-${w}.png` });
	await p.evaluate(() => document.querySelector('.blk[data-blk="help"] [data-lh]').click()); await W(300);
	await p.evaluate(() => document.getElementById('layDone').click()); await W(500);
	// 读账号时的顶栏
	slow = true;
	await p.evaluate(() => localStorage.removeItem('acct_pc')); await p.reload(); await W(600);
	let n = await navOf(p);
	ok('读账号中、没有上次的数据：顶栏是占位，不写「登录」' + T, n.wait && n.me && n.txt === '' && !n.trial, JSON.stringify(n));
	await W(DELAY + 900);
	n = await navOf(p);
	ok('读到账号：占位换成头像和名字' + T, n.me && !n.wait, JSON.stringify(n));
	await p.reload(); await W(500);
	n = await navOf(p);
	ok('读账号中、有上次的数据：顶栏马上显示上次的头像和名字' + T, n.me && !n.wait && n.txt.length > 0, JSON.stringify(n));
	await W(DELAY + 900); slow = false;
	ok('读完不留下占位的影子' + T, await p.evaluate(() => document.querySelectorAll('.nav .nav__wait').length === 0));
	// 12/08 用户截图：「我的路由器」出现一下就没了（账号里藏起来了）
	// 藏起来的板块：再打开时不能先在原位置闪一下
	const layHelp = async () => { await p.evaluate(() => document.getElementById('layEdit').click()); await W(600); await p.evaluate(() => document.querySelector('.blk[data-blk="help"] [data-lh]').click()); await W(300); await p.evaluate(() => document.getElementById('layDone').click()); await W(900); };
	await layHelp();
	slow = true; await p.reload(); await W(450);
	const hidNow = await p.evaluate(() => document.querySelector('.blk[data-blk="help"]').classList.contains('is-hidden'));
	await W(DELAY + 900); slow = false;
	const hidLater = await p.evaluate(() => document.querySelector('.blk[data-blk="help"]').classList.contains('is-hidden'));
	ok('藏起来的板块：再打开时不先闪出来，读完账号也还藏着' + T, hidNow && hidLater, JSON.stringify({ hidNow, hidLater }));
	await layHelp(); // 换回来
	// 「我的路由器」不让藏（用户弹窗）：没有眼睛按钮；以前存了藏起来的也照样显示
	await p.evaluate(() => document.getElementById('layEdit').click()); await W(600);
	ok('调整布局：「我的路由器」没有隐藏按钮，其他板块有' + T, await p.evaluate(() => !document.querySelector('.blk[data-blk="devs"] [data-lh]') && document.querySelectorAll('.blk [data-lh]').length === 3));
	await p.evaluate(() => document.getElementById('layDone').click()); await W(500);
	await p.evaluate(() => fetch('/api/account/profile', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layout: [{ id: 'add', w: 'full' }, { id: 'devs', w: 'full', hide: true }, { id: 'fb', w: 'half' }, { id: 'help', w: 'half' }] }) }));
	await p.reload(); await W(2600);
	ok('以前存了把「我的路由器」藏起来：照样显示' + T, await p.evaluate(() => { const b = document.querySelector('.blk[data-blk="devs"]'); return !b.classList.contains('is-hidden') && getComputedStyle(b).display !== 'none'; }));
	await p.evaluate(() => fetch('/api/account/profile', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layout: [] }) }));
	// 退出
	await p.evaluate(() => document.getElementById('outBtn').click()); await W(1500);
	n = await navOf(p);
	ok('退出：顶栏换回「登录」和「免费试用 7 天」' + T, !n.me && n.txt === '登录' && n.trial, JSON.stringify(n));
	// 再登录
	await p.evaluate(() => { location.hash = '#login'; }); await W(600);
	await p.evaluate(() => { const v = document.getElementById('vAuth'); const b2 = v.querySelector('[data-lgv="login"], [data-go="login"]'); if (b2) b2.click(); }); await W(500);
	if (await p.isVisible('#fLogin [name=email]')) {
		await p.fill('#fLogin [name=email]', 'n' + w + '@x.com'); await p.fill('#fLogin [name=password]', 'pass-n' + w + '-1234'); await p.click('#fLogin button.primary'); await W(2200);
		n = await navOf(p);
		ok('退出后再登录：顶栏又是头像、顶栏的注册按钮去掉' + T, n.me && !n.trial, JSON.stringify(n));
	}
	ok('没有页面错误' + T, !errs.length, errs.join(' | '));
	await c.close();
}
await b.close(); server.close();
let fail = 0;
for (const [nn, cc, note] of results) { console.log((cc ? '✓ ' : '✗ ') + nn + (cc || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!cc) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
