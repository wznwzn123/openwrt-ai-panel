// 12/03 后台「记住」（用户：把浏览器从后台划掉，过段时间再开，要重新输密钥和两步验证码；有时候失灵有时候没）
// 真浏览器 + 本地官网（服务器时钟能往后拨），整个浏览器关掉再开当作「从后台划掉」：
// 勾了记住：过 13 小时、过一天再开都还登录着；31 天没打开才要验证码，而且只要验证码（密钥留着）；「换密钥」才删密钥；
// 设置里「让所有设备重新验证」以后这台也只要验证码；没勾记住：关掉再开要重新输密钥
// 用法：node test/test_admin_remember_ui.mjs [--shots 目录]
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let OFF = 0; const realNow = Date.now.bind(Date); Date.now = () => realNow() + OFF;
const mod = await load();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => { const u = new URL(typeof input === 'string' ? input : input.url); if (u.hostname === 'localhost') return realFetch(input, init); return new Response('{}'); };
const KEY = 'admin-key-1234567890-remember';
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: KEY, MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const server = http.createServer(async (rq, res) => {
	const chunks = []; for await (const c of rq) chunks.push(c);
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	const r = await mod.default.fetch(new Request('http://localhost' + rq.url, { method: rq.method, headers: { ...rq.headers, 'cf-connecting-ip': '127.0.0.1' }, body: ['GET', 'HEAD'].includes(rq.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8137, z));
const B = 'http://localhost:8137';
// 6 位验证码（cloud/totp.js 同一个算法）
const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; const out = []; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0'); for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const totp = (sec) => { OFF += 61e3; const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = crypto.createHmac('sha1', b32(sec)).update(m).digest(), o = h[19] & 15; return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0'); };
const api = async (p, b) => (await realFetch(B + '/api/admin/' + p, { method: 'POST', headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json' }, body: JSON.stringify(b || {}) })).json();
const sec = (await api('2fa/begin')).secret;
await api('2fa/enable', { code: totp(sec) });
const browser = await chromium.launch();
const errs = [];
// 每次「打开」：新起一个浏览器环境，带上上次关掉时手机上存的东西（localStorage）；sessionStorage 不带（划掉就没了）
let saved = { cookies: [], origins: [] };
const open = async (vp = { width: 390, height: 844 }, dark = false) => {
	const ctx = await browser.newContext({ viewport: vp, isMobile: vp.width < 700, hasTouch: vp.width < 700, colorScheme: dark ? 'dark' : 'light', storageState: saved });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errs.push(e.message));
	await page.goto(B + '/admin/'); await page.waitForTimeout(2600);
	return { ctx, page, close: async () => { saved = await ctx.storageState(); await ctx.close(); } };
};
const st = (page) => page.evaluate(() => ({ h: location.hash, k: !!localStorage.getItem('hub.adminKey'), s: !!localStorage.getItem('hub.adminSess') }));
try {
	// 第一次：输密钥、勾记住、再输验证码
	let o = await open(), p = o.page;
	await p.fill('input[type=password]', KEY);
	await p.locator('.login-options label').click();
	await p.locator('button[type=submit]').click(); await p.waitForTimeout(1200);
	await p.fill('.code-field input', totp(sec));
	await p.locator('button[type=submit]').click(); await p.waitForTimeout(3000);
	let s = await st(p);
	ok('勾记住登录：进到后台，密钥和通行证都存在这台设备上', /dashboard/.test(s.h) && s.k && s.s, JSON.stringify(s));
	await o.close();
	for (const [h, t] of [[13, '过 13 小时'], [24, '再过一天']]) {
		OFF += h * 3600e3; o = await open(); s = await st(o.page);
		ok(`勾了记住、划掉${t}再开：还登录着`, /dashboard/.test(s.h), JSON.stringify(s));
		await o.close();
	}
	// 31 天没打开：只要验证码
	OFF += 31 * 864e5; o = await open(); p = o.page; s = await st(p);
	const kept = await p.isVisible('.key-kept'), pw = await p.locator('input[type=password]').count(), sub = await p.textContent('.login-card-sub');
	ok('31 天没打开：回到登录页但密钥还在，只要输验证码', /login/.test(s.h) && s.k && !s.s && kept && pw === 0 && (await p.isVisible('.code-field input')) && /两步验证过期了/.test(sub), JSON.stringify({ s, kept, pw, sub }));
	ok('「记住」照上次的勾着', await p.locator('.login-options input').isChecked());
	ok('没有说「管理员密钥失效了」', !/密钥失效|密钥不对/.test(await p.textContent('body')));
	if (SHOTS) await p.screenshot({ path: `${SHOTS}/admrem-code-390.png` });
	await p.fill('.code-field input', totp(sec)); await p.locator('button[type=submit]').click(); await p.waitForTimeout(3000);
	s = await st(p);
	ok('输对验证码：直接进后台，还是记住的', /dashboard/.test(s.h) && s.k && s.s, JSON.stringify(s));
	// 让所有设备重新验证
	await p.goto(B + '/admin/#/settings'); await p.waitForTimeout(1800);
	const rv = p.locator('button', { hasText: '让所有设备重新验证' });
	ok('设置：两步验证里有「让所有设备重新验证」', await rv.count() === 1);
	if (SHOTS) { await rv.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/admrem-settings-390.png` }); }
	await rv.click(); await p.waitForTimeout(600);
	const dlg = p.locator('.ask-dialog, [role=dialog]').last();
	ok('先确认：写清楚这台也要重新输', /这台也是/.test(await dlg.textContent()));
	await dlg.locator('button', { hasText: '重新验证' }).last().click(); await p.waitForTimeout(2200);
	s = await st(p);
	ok('确认以后：这台回到只要验证码的登录页', /login/.test(s.h) && s.k && !s.s && await p.isVisible('.key-kept'), JSON.stringify(s));
	await p.fill('.code-field input', totp(sec)); await p.locator('button[type=submit]').click(); await p.waitForTimeout(3000);
	ok('输验证码又进来了', /dashboard/.test((await st(p)).h));
	await o.close();
	// 各宽度截图：只要验证码的登录页
	if (SHOTS) for (const [vp, dk, tag] of [[{ width: 320, height: 640 }, true, '320-dark'], [{ width: 430, height: 932 }, false, '430'], [{ width: 1280, height: 860 }, false, 'pc']]) {
		const sv = saved; OFF += 31 * 864e5;
		const x = await open(vp, dk);
		await x.page.screenshot({ path: `${SHOTS}/admrem-code-${tag}.png` });
		const ov = await x.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
		ok('只要验证码的登录页不横向滚动 ' + tag, ov);
		await x.ctx.close(); saved = sv;
	}
	// 记着的密钥本身不对了（换过 ADMIN_KEY）：输验证码时发现，删掉密钥、出密钥框
	OFF += 31 * 864e5; o = await open(); p = o.page;
	const realKey = env.ADMIN_KEY; env.ADMIN_KEY = 'admin-key-changed-0987654321';
	await p.fill('.code-field input', totp(sec)); await p.locator('button[type=submit]').click(); await p.waitForTimeout(1500);
	s = await st(p);
	ok('记着的密钥已经不对：删掉、出密钥框、写「管理员密钥不对」', !s.k && (await p.locator('input[type=password]').count()) === 1 && /管理员密钥不对/.test(await p.textContent('.login-error')), JSON.stringify(s));
	env.ADMIN_KEY = realKey; await o.close();
	// 重新勾记住登录一次，接着测「换密钥」
	o = await open(); p = o.page;
	await p.fill('input[type=password]', KEY); await p.locator('.login-options label').click();
	await p.locator('button[type=submit]').click(); await p.waitForTimeout(1200);
	await p.fill('.code-field input', totp(sec)); await p.locator('button[type=submit]').click(); await p.waitForTimeout(3000);
	await o.close();
	// 换密钥：删掉记住的密钥、出密钥框
	OFF += 31 * 864e5; o = await open(); p = o.page;
	await p.locator('.key-kept button').click();
	// ADM_FRAMES=目录：连拍点「换密钥」以后的样子（看高度平滑、密钥框淡入）
	if (process.env.ADM_FRAMES) { fs.mkdirSync(process.env.ADM_FRAMES, { recursive: true }); const bx = await p.locator('.login-card').boundingBox(); for (let i = 0; i < 10; i++) { await p.screenshot({ path: `${process.env.ADM_FRAMES}/f${i}.png`, clip: { x: 0, y: Math.max(0, bx.y - 10), width: 390, height: Math.min(844 - bx.y, bx.height + 60) } }); await p.waitForTimeout(30); } }
	await p.waitForTimeout(600);
	s = await st(p);
	ok('点「换密钥」：记住的密钥删掉，出密钥框', !s.k && (await p.locator('input[type=password]').count()) === 1 && !(await p.isVisible('.code-field')), JSON.stringify(s));
	// 不勾记住登录，划掉再开：要重新输密钥（照旧）
	await p.fill('input[type=password]', KEY);
	await p.locator('button[type=submit]').click(); await p.waitForTimeout(1200);
	await p.fill('.code-field input', totp(sec)); await p.locator('button[type=submit]').click(); await p.waitForTimeout(3000);
	s = await st(p);
	ok('不勾记住登录：进后台，手机上不存', /dashboard/.test(s.h) && !s.k && !s.s, JSON.stringify(s));
	await o.close();
	o = await open(); s = await st(o.page);
	ok('不勾记住、划掉再开：要重新输密钥', /login/.test(s.h) && (await o.page.locator('input[type=password]').count()) === 1, JSON.stringify(s));
	await o.close();
	ok('没有脚本报错', !errs.length, errs.join(' | '));
} catch (e) { ok('出错：' + e.stack, false); }
await browser.close(); server.close();
let bad = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + String(note).slice(0, 400))); if (!c) bad++; }
console.log(`\n${results.length - bad}/${results.length} 通过`);
process.exit(bad ? 1 : 0);
