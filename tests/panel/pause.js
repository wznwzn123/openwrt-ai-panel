// 设备页：暂停上网（暂停多久、一直暂停、每天定时、恢复）
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { respond, PZ } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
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
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
const MAC = 'aa:bb:cc:dd:ee:ff';
(async () => {
	await new Promise((r) => server.listen(8096, r));
	const browser = await chromium.launch();
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
	await page.goto('http://localhost:8096/panel/?p=dev'); await page.waitForTimeout(2500);
	const card = () => page.locator('#dvList [data-i="0"]');
	ok('设备卡片有「暂停」按钮', (await card().locator('[data-pause]').count()) === 1 && (await card().locator('[data-pause]').textContent()) === '暂停上网');
	ok('没有暂停的设备时，不显示暂停列表', (await page.textContent('#pzBox')).trim() === '');
	ok('读不到 MAC 的设备没法暂停：卡片上不放「暂停上网」，只有「更多」', (await page.locator('#dvList [data-i="2"] [data-pause]').count()) === 0 && (await page.locator('#dvList [data-i="2"] [data-more]').count()) === 1);

	// 打开暂停面板
	await card().locator('[data-pause]').click(); await page.waitForTimeout(500);
	const box = () => page.textContent('.modalbox');
	ok('暂停面板：标题、几个时长、一直暂停、每天定时', /暂停上网iPhone/.test(await page.textContent('.lqtx')) && /30 分钟/.test(await box()) && /一直暂停/.test(await box()) && /每天定时断网/.test(await box()));
	ok('说明暂停的影响（会断开现有连接、自己的手机面板也会打不开）', /正在使用的连接立即断开/.test(await box()) && /面板也无法打开/.test(await box()));
	await page.screenshot({ path: path.join(__dirname, 'shots', 'pause-01-sheet.png') });
	await page.click('.modal [data-ok]'); await page.waitForTimeout(700); // 一打开就是 1 小时
	const c1 = PZ.calls[PZ.calls.length - 1];
	const dUntil = c1.until - Math.floor(Date.now() / 1000);
	ok('暂停 1 小时：发给路由器的是 1 小时后的时间', c1.mac === MAC && dUntil > 3500 && dUntil <= 3600 && c1.name === 'iPhone', JSON.stringify(c1));
	ok('暂停完弹窗关掉', (await page.locator('.modal').count()) === 0); await card().locator('[data-pause]').click(); await page.waitForTimeout(600);
	ok('暂停后面板里显示「暂停中」和「立即恢复」', /暂停中/.test(await box()) && (await page.locator('[data-pz="resume"]').count()) === 1);
	ok('提示几点自动恢复', /自动恢复/.test(await page.textContent('#toast')) || /自动恢复/.test(await box()));
	// 加定时
	await page.fill('[data-from]', '22:30'); await page.fill('[data-to]', '06:45');
	await page.click('[data-pz="add"]'); await page.waitForTimeout(600);
	const c2 = PZ.calls[PZ.calls.length - 1];
	ok('添加每天定时：22:30–06:45', JSON.stringify(c2.sched) === JSON.stringify([{ from: '22:30', to: '06:45' }]));
	ok('跨夜的定时标「第二天」', /22:30–06:45（第二天）/.test(await box()));
	await page.fill('[data-from]', '22:30'); await page.fill('[data-to]', '06:45');
	await page.click('[data-pz="add"]'); await page.waitForTimeout(400);
	ok('同一条定时不能重复加', /定时已存在/.test(await page.textContent('#toast')) && PZ.calls.length === 2);
	await page.fill('[data-from]', '12:00'); await page.fill('[data-to]', '12:00');
	await page.click('[data-pz="add"]'); await page.waitForTimeout(400);
	ok('开始和结束一样时提示', /开始和结束时间不能相同/.test(await page.textContent('#toast')));
	await page.screenshot({ path: path.join(__dirname, 'shots', 'pause-02-on.png') });
	// 关掉面板，看设备卡片和顶部列表
	await page.click('.lqx'); await page.waitForTimeout(800);
	ok('设备卡片显示「已暂停」和恢复时间、定时', (await card().locator('.pill').first().textContent()) === '已暂停' && /自动恢复/.test(await card().textContent()) && /每天 22:30–06:45 断网/.test(await card().textContent()));
	ok('顶部列出暂停中的设备', /暂停 \/ 定时断网/.test(await page.textContent('#pzBox')) && /1 台暂停中/.test(await page.textContent('#pzBox')));
	await page.screenshot({ path: path.join(__dirname, 'shots', 'pause-03-list.png') });
	// 一直暂停
	await card().locator('[data-pause]').click(); await page.waitForTimeout(500);
	await page.locator('.lqch button').nth(3).click(); await page.click('.modal [data-ok]'); await page.waitForTimeout(700); await card().locator('[data-pause]').click(); await page.waitForTimeout(600);
	ok('一直暂停：显示直到手动恢复', /直到手动恢复/.test(await box()));
	// 恢复
	await page.click('[data-pz="resume"]'); await page.waitForTimeout(600);
	ok('立即恢复', PZ.calls[PZ.calls.length - 1].resume === true && !PZ.devs[MAC].until && /已恢复上网/.test(await page.textContent('#toast')));
	// 删除定时 → 列表里没有了
	await page.click('[data-pzdel="0"]'); await page.waitForTimeout(600);
	ok('删除定时后这台设备不再有暂停设置', !PZ.devs[MAC]);
	await page.click('.lqx'); await page.waitForTimeout(800);
	ok('卡片恢复「在线」、顶部列表消失', (await card().locator('.pill').first().textContent()) === '在线' && (await page.textContent('#pzBox')).trim() === '');
	// 正在定时断网时间里（没有临时暂停）
	PZ.schedOn = true;
	PZ.devs[MAC] = { name: 'iPhone', sched: [{ from: '00:00', to: '23:59' }], on: true };
	await page.reload(); await page.waitForTimeout(2500);
	ok('定时断网时间里：卡片显示已暂停，并注明现在就在这个时间里', (await card().locator('.pill').first().textContent()) === '已暂停' && /（当前在此时段内）/.test(await card().textContent()));
	await card().locator('[data-pause]').click(); await page.waitForTimeout(500);
	ok('定时断网时间里：面板说明要恢复得删掉定时', /请删除下方对应的定时/.test(await box()));
	// 6.0 第 2 项：推送「新设备连上了」里点「暂停它上网」→ 面板打开设备页、弹出这台设备的暂停设置（选多久才生效，不会直接断网）
	{
		delete PZ.devs[MAC]; PZ.schedOn = false;
		const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const p2 = await c2.newPage(); p2.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await p2.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await p2.goto('http://localhost:8096/panel/?p=dev&ask=pause&mac=' + MAC); await p2.waitForTimeout(3500);
		ok('[推送按钮] 打开设备页，弹出这台设备（iPhone）的暂停设置', (await p2.textContent('#pageTitle')) === '设备' && /iPhone/.test(await p2.textContent('.modal')) && /30 分钟/.test(await p2.textContent('.modal')));
		ok('[推送按钮] 只是打开设置，没有直接暂停（要自己选多久）', !PZ.devs[MAC] || !PZ.devs[MAC].until);
		ok('[推送按钮] 地址栏里的参数去掉了（刷新不会再弹）', !/ask=/.test(p2.url()));
		await p2.goto('http://localhost:8096/panel/?p=dev&ask=pause&mac=x;rm'); await p2.waitForTimeout(3000);
		ok('[推送按钮] MAC 不对：不弹', (await p2.locator('.modal').count()) === 0);
		await c2.close();
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - '));
	process.exit(problems.length ? 1 : 0);
})();
