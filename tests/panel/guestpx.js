// 12/04「访客和被限速设备进 OpenClash」（面板）：访客卡片「走代理」那一行——没装代理插件不显示、其他插件「暂不支持该功能」、
// OpenClash 没在运行写状态、还没设置写「未设置」点了问要不要重启 OpenClash、设置好了是开关（默认关 = 直连）；
// 打开访客 Wi-Fi 时 OpenClash 还没设置：确认框多一句、打开后一起设置；访客限速开着加速、还没设置：保存前问要不要重启
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WIFI } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const server = http.createServer((req, res) => {
	const u = new URL(req.url, 'http://x'); let b = '';
	req.on('data', (d) => (b += d));
	req.on('end', () => {
		const J = (o, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); return J(require('./mock').reply(body.id, body.method.replace(/^panel\//, ''), body.params || {})); }
		if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' }, 403);
		const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
const ON = () => Object.assign(WIFI.g, { on: true, until: 0, left: 0, forever: true, ssid: 'Home-Guest', key: 'k7m2-p9xw-4hr0', bands: [{ id: 'radio0', name: '2.4G', up: true }], devs: 1, net: '192.168.66.1' });
(async () => {
	await new Promise((r) => server.listen(8131, r));
	const browser = await chromium.launch();
	for (const [w, h, tag, dark] of [[390, 844, '手机', false], [320, 640, '小屏 深色', true], [430, 932, '大屏', false], [1280, 800, '电脑', false]]) {
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => problems.push(`[${tag}] 页面错误：` + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		const card = page.locator('#wfGuest .wfg'), last = () => page.locator('.modal').last(), toastT = async () => (await page.textContent('#toast')) || '';
		const go = async () => { await page.goto('http://localhost:8131/panel/?p=wifi'); await page.waitForTimeout(2200); };
		const sfx = `${w}${dark ? '-dark' : ''}`;
		// 没装代理插件：没有这一行
		WIFI.reset(); WIFI.g.px = { kind: 'none' }; ON();
		await go();
		ok(`[${tag}] 没装代理插件：没有「走代理」这一行`, (await card.count()) === 1 && !/走代理/.test(await card.textContent()));
		// 12/05 用户定：没装代理插件、开着 NSS 硬件加速：访客限速里只写「限不住速」，直接存，不问重启
		WIFI.gcaps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: '开着「NSS 硬件加速」：限不住速', oc: null };
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 没装代理插件开着 NSS：访客限速写「限不住速」，不提走代理`, /开着「NSS 硬件加速」：限不住速/.test(await last().textContent()) && !/走代理/.test(await last().textContent()), await last().textContent());
		ok(`[${tag}] 没装代理插件开着 NSS：提示一行放得下、不横向滚动`, await last().locator('.notice').evaluate((n) => n.offsetHeight < 50 && n.scrollWidth <= n.clientWidth + 1) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), String(await last().locator('.notice').evaluate((n) => n.offsetHeight)));
		await page.screenshot({ path: path.join(SHOT, `guestpx-noproxy-lim-${sfx}.png`) });
		await last().locator('[data-r="down"]').fill('10'); await last().locator('[data-ok]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 没装代理插件：访客限速直接存，不问重启、不设置`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ limit: { down: 10000, up: 0 } }) && WIFI.ocf.length === 0 && !/重启 OpenClash/.test(await page.locator('.modal').last().textContent().catch(() => '')), JSON.stringify(WIFI.gcfg));
		// 其他代理插件
		WIFI.reset(); WIFI.g.px = { kind: 'other', name: 'PassWall' }; ON();
		await go();
		const pr = card.locator('.fld.row').filter({ hasText: '走代理' });
		ok(`[${tag}] PassWall：「走代理 暂不支持该功能」，不能点`, (await pr.count()) === 1 && /暂不支持该功能/.test(await pr.textContent()) && !(await pr.getAttribute('data-gu')) && (await pr.locator('.chev').count()) === 0);
		ok(`[${tag}] 一行放得下、不横向滚动`, await pr.evaluate((r) => r.offsetHeight < 60) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		await card.screenshot({ path: path.join(SHOT, `guestpx-other-${sfx}.png`) });
		// OpenClash 没在跑
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: false, ready: false, live: false }; ON();
		await go();
		ok(`[${tag}] OpenClash 没在运行：写状态`, /OpenClash 没在运行/.test(await card.locator('.fld.row').filter({ hasText: '走代理' }).textContent()));
		// 还没设置：点了问要不要重启
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: true, ready: false, live: false }; ON();
		await go();
		const px = card.locator('[data-gu="px"]');
		ok(`[${tag}] 还没设置：「走代理 未设置」，带箭头能点`, (await px.count()) === 1 && /未设置/.test(await px.textContent()) && (await px.locator('.chev').count()) === 1);
		ok(`[${tag}] 四行都在、值和箭头在最右`, await card.locator('.wfgr').evaluateAll((rs) => rs.every((r) => { const c = r.querySelector('.chev'); if (!c) return true; const cb = c.getBoundingClientRect(), b = r.getBoundingClientRect(); return r.offsetHeight < 60 && cb.right <= b.right + 1 && cb.right > b.right - 8; })));
		await card.screenshot({ path: path.join(SHOT, `guestpx-unset-${sfx}.png`) });
		await px.click(); await page.waitForTimeout(500);
		const cf = await last().textContent();
		ok(`[${tag}] 点「未设置」：确认框标题「重启 OpenClash」，写代理断多久、以后要经过 OpenClash`, /重启 OpenClash/.test(cf) && /代理断 10 到 30 秒/.test(cf) && /卡住时这些设备会断网/.test(cf), cf);
		await page.screenshot({ path: path.join(SHOT, `guestpx-confirm-${sfx}.png`) });
		await last().locator('[data-v="false"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 取消：不设置`, WIFI.ocf.length === 0);
		await px.click(); await page.waitForTimeout(500);
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(700);
		ok(`[${tag}] 点「重启」：调 ocf_setup，提示正在重启`, WIFI.ocf.length === 1 && /正在重启 OpenClash/.test(await toastT()), await toastT());
		await page.waitForTimeout(4200);
		const sw = card.locator('[data-gupx]');
		ok(`[${tag}] 重启好了：提示，这一行变成开关（关着 = 直连）`, /OpenClash 已重启/.test(await toastT()) && (await sw.count()) === 1 && !(await sw.isChecked()), await toastT());
		ok(`[${tag}] 开关在最右`, await card.locator('.wfgsw').evaluate((r) => { const s = r.querySelector('.sw').getBoundingClientRect(), b = r.getBoundingClientRect(); return s.right <= b.right + 1 && s.right > b.right - 4 && r.offsetHeight < 60; }));
		await card.screenshot({ path: path.join(SHOT, `guestpx-on-${sfx}.png`) });
		// 打开开关
		await card.locator('.wfgsw .sw').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 打开「走代理」：发 proxy true，提示`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ proxy: true }) && /访客已走代理/.test(await toastT()) && await card.locator('[data-gupx]').isChecked(), JSON.stringify(WIFI.gcfg));
		// 点这一行别处也算点开关
		await card.locator('.wfgsw .lb').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 点这一行的字：关掉，提示直连`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ proxy: false }) && /访客已直连/.test(await toastT()) && !(await card.locator('[data-gupx]').isChecked()));
		// 打开访客 Wi-Fi 时还没设置：确认框多一句，打开后一起设置
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: true, ready: false, live: false }; Object.assign(WIFI.g, { net: '192.168.66.1' });
		await go();
		await card.locator('[data-gu="2"]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 打开访客 Wi-Fi：确认框多一句 OpenClash 会重启一次`, /OpenClash 会重启一次，代理断 10 到 30 秒/.test(await last().textContent()), await last().textContent());
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(1200);
		ok(`[${tag}] 打开后出二维码、一起设置（只问一次）`, (await page.locator('.modal[data-guqr]').count()) === 1 && WIFI.ocf.length === 1);
		await page.locator('.modal[data-guqr] [data-v="close"]').click(); await page.waitForTimeout(4200);
		ok(`[${tag}] 等 OpenClash 起来：变成开关`, (await card.locator('[data-gupx]').count()) === 1);
		// 访客限速：开着加速、还没设置：保存前问
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: true, ready: false, live: false }; ON();
		WIFI.gcaps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: '开着「NSS 硬件加速」：直连网站不能限速，走代理的能限速', oc: { run: true, ready: false, live: false } };
		await go();
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		await last().locator('[data-r="down"]').fill('10'); await last().locator('[data-ok]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 访客限速：还没设置先问重启 OpenClash`, /重启 OpenClash/.test(await last().textContent()));
		await last().locator('[data-v="false"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 取消：限速没存，限速设置还开着`, !WIFI.gcfg.length && /访客 Wi-Fi 限速/.test(await last().textContent()));
		await last().locator('[data-ok]').click(); await page.waitForTimeout(500);
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 点「重启」：存限速，再设置`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ limit: { down: 10000, up: 0 } }) && WIFI.ocf.length === 1, JSON.stringify(WIFI.gcfg));
		await page.waitForTimeout(4200);
		// 设置好了：不再问
		WIFI.gcaps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: null, oc: { run: true, ready: true, live: true } };
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 设置好了：限速里不再提示加速`, (await last().locator('.gucap .notice').count()) === 0);
		await last().locator('[data-r="down"]').fill('20'); await last().locator('[data-ok]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 设置好了：直接存，不问`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ limit: { down: 20000, up: 0 } }) && WIFI.ocf.length === 1);
		// 12/05 内存保护：还没设置、可用内存不到 60 MB：「走代理 内存不够」不能点；访客限速直接存，不问重启
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: true, ready: false, live: false, low: 55 }; ON();
		WIFI.gcaps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: '内存只剩 55 MB，只能限走代理的', oc: { run: true, ready: false, live: false, low: 55 } };
		await go();
		const lw = card.locator('.fld.row').filter({ hasText: '走代理' });
		ok(`[${tag}] 内存不够：「走代理 内存不够」，不能点`, (await lw.count()) === 1 && /内存不够/.test(await lw.textContent()) && !(await lw.getAttribute('data-gu')) && (await lw.locator('.chev').count()) === 0, await lw.textContent());
		ok(`[${tag}] 内存不够：一行放得下、不横向滚动`, await lw.evaluate((r) => r.offsetHeight < 60) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		await card.screenshot({ path: path.join(SHOT, `guestpx-lowmem-${sfx}.png`) });
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 内存不够：访客限速里写剩多少内存`, /内存只剩 55 MB，只能限走代理的/.test(await last().textContent()), await last().textContent());
		await page.screenshot({ path: path.join(SHOT, `guestpx-lowmem-lim-${sfx}.png`) });
		await last().locator('[data-r="down"]').fill('10'); await last().locator('[data-ok]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 内存不够：访客限速直接存，不问重启、不设置`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ limit: { down: 10000, up: 0 } }) && WIFI.ocf.length === 0, JSON.stringify(WIFI.gcfg));
		await ctx.close();
	}
	await browser.close(); server.close();
	let bad = 0;
	for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + note)); if (!c) bad++; }
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n${results.length - bad}/${results.length} 通过`);
	process.exit(bad || problems.length ? 1 : 0);
})();
