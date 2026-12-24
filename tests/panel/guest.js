// 6.0 第 15 项：访客 Wi-Fi——Wi-Fi 页下面的卡片：开 2 小时 / 1 天 / 7 天、第一次打开的倒数确认、二维码、延长、关掉、开不了说原因
// 12/03 第 6b 项：一直开启、定时关、密码（每次换新 / 固定）、共用限速、缺限速模块一键安装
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
		let p = u.pathname.replace(/^\/panel\//, '') || 'index.html';
		const f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
(async () => {
	await new Promise((r) => server.listen(8099, r));
	const browser = await chromium.launch();
	for (const [w, h, tag, dark] of [[390, 844, '手机', false], [320, 640, '小屏', true], [430, 932, '大屏', false]]) {
		WIFI.reset(); WIFI.wait = 0;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => problems.push(`[${tag}] 页面错误：` + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8099/panel/?p=wifi'); await page.waitForTimeout(2200);
		const card = page.locator('#wfGuest .wfg'), toastT = async () => (await page.textContent('#toast')) || '';
		const last = () => page.locator('.modal').last();
		ok(`[${tag}] Wi-Fi 页下面有访客 Wi-Fi：关着，四个按钮（含一直开启），密码、限速两行`, /访客 Wi-Fi/.test(await card.textContent()) && /关着/.test(await card.textContent()) && (await card.locator('button[data-gu]').allTextContents()).join() === '开启 2 小时,开启 1 天,开启 7 天,一直开启' && /密码每次开启更换/.test(await card.locator('[data-gu="key"]').textContent()) && /限速不限/.test(await card.locator('[data-gu="lim"]').textContent()));
		ok(`[${tag}] 按钮字不截断`, await card.locator('button[data-gu]').evaluateAll((bs) => bs.every((b) => b.scrollWidth <= b.clientWidth + 1)));
		ok(`[${tag}] 密码、限速两行：一行放得下，箭头在最右`, await card.locator('.wfgr').evaluateAll((rs) => rs.every((r) => { const c = r.querySelector('.chev').getBoundingClientRect(), b = r.getBoundingClientRect(), v = r.querySelector('.val').getBoundingClientRect(); return r.offsetHeight < 60 && c.right <= b.right + 1 && c.right > b.right - 8 && v.right <= c.left + 1; })));
		ok(`[${tag}] 不横向滚动`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		await card.screenshot({ path: path.join(SHOT, `guest-off-${w}${dark ? '-dark' : ''}.png`) });
		// 第一次打开
		await card.locator('[data-gu="2"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 第一次打开：说清楚会重新加载网络、90 秒内要点保留`, /第一次打开/.test(await last().textContent()) && /90 秒/.test(await last().textContent()) && /开启访客 Wi-Fi 2 小时/.test(await last().textContent()));
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 发了打开 2 小时`, JSON.stringify(WIFI.gsets[0]) === JSON.stringify({ on: true, hours: 2 }));
		const ng = page.locator('.modal[data-ng]');
		ok(`[${tag}] 倒数卡片问家里还能不能上网`, /访客网络已添加/.test(await ng.textContent()) && /秒后自动撤销/.test(await ng.textContent()) && /撤销/.test(await ng.locator('[data-back]').textContent()));
		await page.screenshot({ path: path.join(SHOT, `guest-confirm-${w}${dark ? '-dark' : ''}.png`) });
		await ng.locator('[data-keep]').click(); await page.waitForTimeout(1500);
		const qr = page.locator('.modal[data-guqr]');
		ok(`[${tag}] 点「保留」：提示已打开，接着出二维码`, /访客 Wi-Fi 已开启/.test(await toastT()) && (await qr.count()) === 1 && (await qr.locator('svg').count()) === 1, await toastT());
		const qt = await qr.textContent();
		ok(`[${tag}] 二维码下面有名字、密码、几点自动关`, /Home-Guest/.test(qt) && /k7m2-p9xw-4hr/.test(qt) && /(今天|明天) \d\d:\d\d/.test(qt), qt);
		const bx = await qr.locator('.modalbox').boundingBox();
		ok(`[${tag}] 二维码卡片不超过屏幕 70%`, bx && bx.height <= h * 0.7 + 1, JSON.stringify(bx));
		const kb = await qr.locator('[data-v="close"]').boundingBox();
		ok(`[${tag}] 「好了」按钮整个看得到`, kb && bx && kb.y + kb.height <= bx.y + bx.height + 1 && kb.y + kb.height <= h, JSON.stringify(kb));
		await page.screenshot({ path: path.join(SHOT, `guest-qr-${w}${dark ? '-dark' : ''}.png`) });
		await qr.locator('[data-v="close"]').click(); await page.waitForTimeout(800);
		const ct = await card.textContent();
		ok(`[${tag}] 卡片：开着、还剩多久、几台设备、名字和密码`, /开着/.test(ct) && /还剩 2 小时/.test(ct) && /无设备连接/.test(ct) && /Home-Guest/.test(ct) && /k7m2-p9xw-4hr/.test(ct), ct);
		ok(`[${tag}] 开着时的按钮：二维码、延长、关掉`, (await card.locator('button[data-gu]').allTextContents()).join() === '二维码,延长,关闭');
		await card.screenshot({ path: path.join(SHOT, `guest-on-${w}${dark ? '-dark' : ''}.png`) });
		// 延长
		await card.locator('[data-gu="ext"]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 延长：选多久，显示现在几点关`, /延长访客 Wi-Fi/.test(await last().textContent()) && /自动关/.test(await last().textContent()));
		await last().locator('[data-v="24"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 延长 1 天`, JSON.stringify(WIFI.gsets[1]) === JSON.stringify({ extend: 24 }) && /延长到/.test(await toastT()) && /还剩 1 天 2 小时/.test(await card.textContent()), await card.textContent());
		// 二维码按钮
		await card.locator('[data-gu="qr"]').click(); await page.waitForTimeout(600);
		ok(`[${tag}] 点「二维码」再看一次`, (await page.locator('.modal[data-guqr]').count()) === 1);
		await page.locator('.modal[data-guqr] [data-v="close"]').click(); await page.waitForTimeout(500);
		// 关掉
		await card.locator('[data-gu="off"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 关掉前确认（红色按钮）`, /关掉访客 Wi-Fi/.test(await last().textContent()) && (await last().locator('[data-v="true"].danger').count()) === 1);
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 关掉了`, JSON.stringify(WIFI.gsets[2]) === JSON.stringify({ on: false }) && /关着/.test(await card.textContent()) && /访客 Wi-Fi 已关闭/.test(await toastT()));
		// 再开：不是第一次，不用倒数确认，直接出二维码
		await card.locator('[data-gu="168"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 再开：只说 Wi-Fi 会断几秒、访客进不了家里`, /断开几秒/.test(await last().textContent()) && /不能访问家里的设备和路由器后台/.test(await last().textContent()) && !/第一次/.test(await last().textContent()));
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(1200);
		ok(`[${tag}] 再开：直接出二维码`, (await page.locator('.modal[data-ng]').count()) === 0 && (await page.locator('.modal[data-guqr]').count()) === 1 && WIFI.gsets[3].hours === 168);
		await page.locator('.modal[data-guqr] [data-v="close"]').click(); await page.waitForTimeout(500);
		// ---- 12/03 第 6b 项：限速 ----
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(700);
		ok(`[${tag}] 点「限速」：抽屉，下载上传两格，能用时没有提示`, /访客 Wi-Fi 限速/.test(await last().textContent()) && (await last().locator('[data-r]').count()) === 2 && (await last().locator('.gucap .notice').count()) === 0);
		await last().locator('[data-r="down"]').fill('20'); await last().locator('[data-r="up"]').fill('5');
		await page.screenshot({ path: path.join(SHOT, `guest-lim-${w}${dark ? '-dark' : ''}.png`) });
		await last().locator('[data-ok]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 保存限速：整个访客网络下载 20、上传 5 Mbps`, JSON.stringify(WIFI.gcfg.at(-1)) === JSON.stringify({ limit: { down: 20000, up: 5000 } }) && /下载 20 · 上传 5 Mbps/.test(await card.locator('[data-gu="lim"]').textContent()) && /已限速/.test(await toastT()), JSON.stringify(WIFI.gcfg));
		// ---- 密码 ----
		await card.locator('[data-gu="key"]').click(); await page.waitForTimeout(600);
		ok(`[${tag}] 点「密码」：每次换新选着、开着时按钮是「更换密码」、说清楚会断几秒`, /访客 Wi-Fi 密码/.test(await last().textContent()) && /on/.test(await last().locator('[data-m="0"]').getAttribute('class')) && (await last().locator('[data-ok]').textContent()) === '更换密码' && /断开几秒/.test(await last().textContent()) && await last().locator('.gukfx').evaluate((e) => e.classList.contains('hidden')));
		await last().locator('[data-m="1"]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 选「固定」：出输入框，按钮变「保存」`, !(await last().locator('.gukfx').evaluate((e) => e.classList.contains('hidden'))) && (await last().locator('[data-ok]').textContent()) === '保存');
		await last().locator('[data-k="key"]').fill('short'); await last().locator('[data-ok]').click(); await page.waitForTimeout(300);
		ok(`[${tag}] 不到 8 位：不发，说清楚`, /8 到 63 位/.test(await toastT()) && WIFI.gcfg.length === 1);
		await last().locator('[data-k="key"]').fill('Home-Pass-2024!'); await last().locator('[data-ok]').click(); await page.waitForTimeout(700);
		ok(`[${tag}] 跟家里 Wi-Fi 一样：路由器不让，抽屉还在`, /不能与家里 Wi-Fi 的密码相同/.test(await toastT()) && /访客 Wi-Fi 密码/.test(await last().textContent()), await toastT());
		await last().locator('[data-k="key"]').fill('Tea-Room-2026');
		await page.screenshot({ path: path.join(SHOT, `guest-key-${w}${dark ? '-dark' : ''}.png`) });
		await last().locator('[data-ok]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 保存固定密码：卡片显示新密码`, WIFI.gcfg.at(-1).key === 'Tea-Room-2026' && /Tea-Room-2026/.test(await card.locator('[data-gu="key"]').textContent()) && /已改为固定密码/.test(await toastT()));
		// ---- 一直开启 / 定时关 ----
		await card.locator('[data-gu="ext"]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 延长里有「一直开启」`, /一直开启/.test(await last().textContent()));
		await last().locator('[data-v="0"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 改成一直开启：卡片写一直开启，按钮变「定时关」`, JSON.stringify(WIFI.gsets.at(-1)) === JSON.stringify({ extend: 0 }) && /一直开启 · /.test(await card.textContent()) && (await card.locator('button[data-gu]').allTextContents()).join() === '二维码,定时关闭,关闭' && /已改为一直开启/.test(await toastT()));
		await card.screenshot({ path: path.join(SHOT, `guest-forever-${w}${dark ? '-dark' : ''}.png`) });
		await card.locator('[data-gu="ext"]').click(); await page.waitForTimeout(500);
		ok(`[${tag}] 定时关：几小时后关`, /定时关闭访客 Wi-Fi/.test(await last().textContent()) && /当前一直开启/.test(await last().textContent()) && /2 小时后关闭/.test(await last().textContent()));
		await last().locator('[data-v="2"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 改成 2 小时后关闭`, JSON.stringify(WIFI.gsets.at(-1)) === JSON.stringify({ extend: 2 }) && /还剩 2 小时/.test(await card.textContent()) && /改成 .* 自动关/.test(await toastT()), await toastT());
		// 关掉再开：固定密码还在；一直开启
		await card.locator('[data-gu="off"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 固定密码时关掉：说下次还是这个密码`, /下次开启时使用相同的密码/.test(await last().textContent()));
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 关着：卡片上看得到固定密码和限速`, /Tea-Room-2026/.test(await card.locator('[data-gu="key"]').textContent()) && /下载 20/.test(await card.locator('[data-gu="lim"]').textContent()));
		await card.locator('[data-gu="0"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 点「一直开启」：确认框写不会自动关`, /开启访客 Wi-Fi？/.test(await last().textContent()) && /不会自动关/.test(await last().textContent()));
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(1200);
		const q2 = page.locator('.modal[data-guqr]');
		ok(`[${tag}] 一直开启：发 hours 0，二维码下面写一直开启、还是固定密码`, WIFI.gsets.at(-1).hours === 0 && /一直开启/.test(await q2.textContent()) && /Tea-Room-2026/.test(await q2.textContent()));
		await q2.locator('[data-v="close"]').click(); await page.waitForTimeout(500);
		// 有频段没开起来
		WIFI.g.bands[1].up = false; WIFI.g.devs = 3;
		await page.reload(); await page.waitForTimeout(2200);
		ok(`[${tag}] 有频段没开起来：说清楚可能的原因`, /5G 上的访客 Wi-Fi 开启失败/.test(await card.textContent()) && /3 台设备已连接/.test(await card.textContent()));
		await card.locator('[data-gu="off"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 有设备连着时，关掉前说几台会断开`, /3 台设备会断开/.test(await last().textContent()));
		await last().locator('[data-v="false"]').click(); await page.waitForTimeout(300);
		// 第一次打开点「撤销」
		WIFI.reset();
		await page.reload(); await page.waitForTimeout(2200);
		await card.locator('[data-gu="24"]').click(); await page.waitForTimeout(400);
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(900);
		// 重新打开面板：卡片还在，还是问访客网络
		await page.reload(); await page.waitForTimeout(2500);
		ok(`[${tag}] 重新打开面板：还是问访客网络`, /访客网络已添加/.test(await page.locator('.modal[data-ng]').textContent()));
		await page.locator('.modal[data-ng] [data-back]').click(); await page.waitForTimeout(1500);
		ok(`[${tag}] 点「撤销」`, WIFI.calls.some((c) => c[0] === 'net_revert') && /正在撤销访客 Wi-Fi/.test(await toastT()) && (await page.locator('.modal[data-guqr]').count()) === 0, await toastT());
		// ---- 12/03 晚：设了限速但规则没加上：卡片写「没生效」；缺模块以外的原因在限速设置里说出来 ----
		WIFI.reset(); Object.assign(WIFI.g, { limit: { down: 10000, up: 5000 }, limit_bad: '防火墙没接受限速规则' });
		await page.reload(); await page.waitForTimeout(2200);
		const lbv = card.locator('[data-gu="lim"] .val');
		ok(`[${tag}] 规则没加上：卡片的限速写「没生效」（橙色）`, (await lbv.textContent()) === '没生效' && (await lbv.evaluate((e) => e.classList.contains('bad'))), await lbv.textContent());
		await card.screenshot({ path: path.join(SHOT, `guest-limbad-${w}${dark ? '-dark' : ''}.png`) });
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 规则没加上：限速设置里写原因`, /限速未生效 防火墙没接受限速规则/.test(await last().textContent()));
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400);
		// ---- 缺限速模块：一键安装（fw3 缺 iptables-mod-hashlimit）----
		WIFI.reset(); WIFI.gcaps = { ok: false, mode: 'ipt', why: '缺限速模块 iptables-mod-hashlimit', pkg: 'iptables-mod-hashlimit', warn: null };
		await page.reload(); await page.waitForTimeout(2200);
		await card.locator('[data-gu="lim"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 缺限速模块：写原因、给「安装限速模块」、不能保存`, /缺限速模块/.test(await last().textContent()) && (await last().locator('[data-inst]').count()) === 1 && await last().locator('[data-ok]').isDisabled());
		await page.screenshot({ path: path.join(SHOT, `guest-limmod-${w}${dark ? '-dark' : ''}.png`) });
		await last().locator('[data-inst]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 安装前确认`, /安装限速模块/.test(await last().textContent()) && /iptables-mod-hashlimit/.test(await last().textContent()));
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(3200);
		ok(`[${tag}] 装好：提示、提示条没了、能保存`, WIFI.inst[0] === 'iptables-mod-hashlimit' && /限速模块已安装/.test(await toastT()) && (await last().locator('.gucap .notice').count()) === 0 && !(await last().locator('[data-ok]').isDisabled()), await toastT());
		await last().locator('[data-v="close"]').click(); await page.waitForTimeout(500);
		// 开不了
		WIFI.reset(); Object.assign(WIFI.g, { can: false, why: '这台路由器的无线驱动（mtwifi）不支持在面板中添加访客 Wi-Fi' });
		await page.reload(); await page.waitForTimeout(2200);
		ok(`[${tag}] 开不了：说清楚原因，没有按钮`, /无线驱动（mtwifi）不支持/.test(await card.textContent()) && (await card.locator('[data-gu]').count()) === 0);
		await card.screenshot({ path: path.join(SHOT, `guest-cant-${w}${dark ? '-dark' : ''}.png`) });
		// 无无线：不显示访客卡片
		WIFI.reset(); WIFI.none = 'nocfg'; Object.assign(WIFI.g, { can: false, why: '路由器无无线' });
		await page.reload(); await page.waitForTimeout(2000);
		ok(`[${tag}] 无无线：只说一次，不再显示访客卡片`, (await page.locator('#wfGuest .wfg').count()) === 0);
		await ctx.close();
	}
	await browser.close(); server.close();
	let bad = 0;
	for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + note)); if (!c) bad++; }
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n${results.length - bad}/${results.length} 通过`);
	process.exit(bad || problems.length ? 1 : 0);
})();
