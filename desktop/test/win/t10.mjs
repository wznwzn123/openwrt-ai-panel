// 官网上的名字、在家直接连路由器、鼠标停在托盘图标上显示网速。node win/t10.mjs
import { Pc, W, win, ok, until, get, click, shot, tidy, wipe, trayIcon, closeBrowsers, done, DATA } from './kit.mjs'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
await win('res', 1440, 900); tidy(); await wipe(); for (const k of ['pc', 'landown', 'fake', 'wgone', 'down']) await get('/__t?' + k + '=');
const log = async () => (await get('/__t?log=1')).j, clean = (s) => s.evaluate(() => { for (const k of ['rp_tour', 'rp_tour6', 'rp_tour64', 'rp_tour711', 'rp_kiask', 'rp_axv']) localStorage.setItem(k, '1'); document.querySelectorAll('.tour,.modal').forEach((e) => e.remove()); }).catch(() => {});
let pc = await Pc.start(), h = await pc.home(), s, w; await h.click('[data-a=hub]'); s = await pc.site(/hub\.test\/app/); await until(async () => /ok=/.test(await s.getAttribute('#apGo', 'href') || ''), 15000); const href = await s.getAttribute('#apGo', 'href');
const reg = await get('/api/account/register', { body: { email: 'pc10@example.com', password: 'pass-demo-1234' } }), ck = (reg.h['set-cookie'] || []).map((x) => x.split(';')[0]).join('; '); await get('/api/account/app_ok', { cookie: ck, body: { code: /ok=([a-z2-9]{8})/.exec(href)[1], ok: true } });
await until(() => s.locator('[data-open]').first().isVisible(), 15000); await W(800);
/* —— 从官网点进来：写官网上的名字 —— */
await log(); await s.locator('[data-open]').first().click(); await until(() => /k7m3p9xa\.hub\.test\/panel/.test(s.url()), 15000); await until(() => s.locator('#mLive').isVisible(), 15000); await clean(s); await W(700); w = await pc.main();
ok('从官网点进来：窗口写官网上的名字', w.t === '家里 - OpenWrt AI Panel', w.t); const L = JSON.parse(await h.evaluate(() => App.routers())); ok('路由器列表里也是官网上的名字，不是网址', L.length === 1 && L[0].name === '家里' && L[0].url === 'https://k7m3p9xa.hub.test/panel/', L);
/* —— 在家直接连 —— */
const lan = []; await until(async () => { lan.push(...(await log())); return lan.some((x) => /^lan \/cgi-bin\/mcp\/pass .* PC$/.test(x)); }, 20000); const li = lan.filter((x) => /^lan /.test(x)); console.log('  家里', li.slice(0, 4));
ok('在家：先核对是不是这台路由器，再直接连', /^lan \/cgi-bin\/mcp\/lan panel\/lan_hi PC$/.test(li[0] || '') && li.some((x) => /mcp\/pass panel\//.test(x)), li.slice(0, 4)); ok('只有只读的走家里', !li.some((x) => /_set|_new|_del|restart|reboot|tools\/call/.test(x)), li.filter((x) => /_set|_new/.test(x)));
await until(async () => { lan.push(...(await log())); return lan.includes('widget_new'); }, 15000); ok('打开面板后要了一把只能看网速的钥匙，只要一把', lan.filter((x) => x === 'widget_new').length === 1); await W(700);
ok('钥匙存在电脑上，第一页和硬盘上都看不到', !(await h.evaluate(() => App.routers())).includes('wwww') && !fs.readFileSync(path.join(DATA, 'routers.dat')).includes('wwww')); await clean(s); await W(500); await shot('a0-面板', await pc.main());
await get('/__t?landown=1'); await log(); await W(6000); const d1 = await log(); ok('家里地址连不上：马上改走隧道，面板照常', d1.some((x) => /^k7m3p9xa\.hub\.test \/cgi-bin\/mcp\/pass PC$/.test(x)) && await s.locator('#mLive').isVisible(), d1.slice(0, 8)); await get('/__t?landown=');
/* —— 托盘网速 —— */
let t = await trayIcon(); ok('托盘图标在', !!t); if (t) {
	await win('move', t.x - 200, t.y - 300); await W(800); await log(); ok('平时一次都不问网速', !(await (W(4000), log())).includes('widget'));
	const hover = async () => { for (let i = 14; i >= 0; i--) { await win('move', t.x - i * 5, t.y - i * 6); await W(30); } for (let i = 0; i < 6; i++) { await win('move', t.x + (i % 2), t.y); await W(60); } await win('move', t.x, t.y); }; await hover(); const tip = await until(async () => { const x = await win('tips'); return /Mbps/.test(x) && x; }, 9000); console.log('  提示', tip);
	ok('鼠标停在托盘图标上：写名字和网速', /家里 \/ ↓ 8\.5 Mbps {1,2}↑ 455 Kbps/.test(tip || ''), tip || (await win('tips'))); await W(1600); await shot('a1-托盘网速', { x: t.x - 330, y: t.y - 130, w: 420, hh: 140 }); await shot('a1-托盘网速整屏');
	await log(); await W(6000); const n = (await log()).filter((x) => x === 'widget').length; ok('停着的时候每 2.5 秒刷新一次', n >= 1 && n <= 4, n);
	await win('move', t.x - 300, t.y - 400); await W(3500); await log(); await W(5000); ok('移开以后不问了，图标变回名字', !(await log()).includes('widget') && /OpenWrt AI Panel/.test(await win('tips')) && !/Mbps/.test(await win('tips')), await win('tips'));
	// 在「已登录的设备」里移除了：不显示，也不会自己再要一把
	await get('/__t?wgone=1'); await hover(); await W(4000); ok('钥匙被移除：只写程序名字', !/Mbps/.test(await win('tips')), await win('tips')); await win('move', t.x - 300, t.y - 400); await get('/__t?wgone='); await W(3500);
	await log(); await s.reload(); await until(() => s.locator('#mLive').isVisible(), 15000); await W(9000); ok('移除以后重新打开面板：不再要', !(await log()).includes('widget_new')); await hover(); await W(3500); ok('也不再问网速', !(await log()).includes('widget')); await win('move', t.x - 300, t.y - 400);
}
/* —— 冒充的路由器 —— */
await get('/__t?fake=1'); await log(); await s.reload(); await until(() => s.locator('#mLive').isVisible(), 15000); await W(6000); const f = await log(); ok('同一个地址换成别的路由器：核对不过，一个请求都不给它', f.some((x) => /lan_hi/.test(x)) && !f.some((x) => /^lan \/cgi-bin\/mcp\/pass/.test(x)), f.filter((x) => /^lan /.test(x)).slice(0, 5)); await get('/__t?fake=');
const lf = path.join(DATA, 'log.txt'), lg = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : ''; ok('程序没有记下出错', lg === '', lg.slice(0, 600)); closeBrowsers(); await pc.kill(); await done();
