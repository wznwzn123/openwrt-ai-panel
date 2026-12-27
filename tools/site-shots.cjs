// 官网首页用的面板截图（演示数据）：用面板测试的模拟路由器（tests/panel/mock.js）加演示数据打开 src/www/panel，按 2 倍清晰度截图，
// 再转成 cloud/site/img/名字.webp（页面里写的宽高：pc 1600x1000、pcc 1400x875、m 720x1558；带 -d 的是深色）。
//   pc-main：电脑 1440x900 首页（首屏的笔记本）
//   pcc-dev / pcc-proxy / pcc-traf：1100x760 窗口，只截右边主内容区（16:10），功能那几块用
//   m-main / m-dev / m-proxy / m-traf：手机 390x844
// 改了面板界面以后重新生成：node tools/site-shots.cjs [png 输出目录]（要 Playwright 和 python3 的 Pillow；不给目录就截到临时目录、只留 webp）
//   m-ky / m-kyp：手机上跟かぐや说话（查原因的卡片；说一句弹出上网计划）。要模型：KYM_FILE=打好包的.kgn（不在公开仓库），没有就跳过这两张
//   手机的设备、节点两张带着弹窗：设备是「限速」，节点是「切换节点」（SHEET=0 不开弹窗）；电脑的不带
// 环境变量：PAGES=main,dev,proxy,traf,ky,kyp  SIZES=pc,pcc,m  SCHEMES=light,dark  LOG=1（打出每页调了哪些接口）
// 演示数据：首页「今日流量」、在线设备数、流量统计、设备页的数字互相对得上；首页实时流量先放 54 个点的历史
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const mock = require('../tests/panel/mock');
const ROOT = path.join(__dirname, '..', 'src', 'www', 'panel'), IMG = path.join(__dirname, '..', 'cloud', 'site', 'img');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'site-shots-'));
fs.mkdirSync(OUT, { recursive: true });
const now = () => Math.floor(Date.now() / 1000);
const KGN = process.env.KYM_FILE && fs.existsSync(process.env.KYM_FILE) ? fs.readFileSync(process.env.KYM_FILE) : null, SHA = KGN ? require('crypto').createHash('sha256').update(KGN).digest('hex') : '';
const DEVS = [
	{ ip: '192.168.1.23', mac: '3a:1f:9c:22:41:07', name: '爸爸的 iPhone', icon: 'phone', online: true, stats: { conns: 46, dl: 6.2e8, ul: 4.5e7, proxied: 9 } },
	{ ip: '192.168.1.31', mac: 'a4:5e:60:11:2b:9c', name: '客厅电视', icon: 'tv', online: true, since: now() - 8100, stats: { conns: 18, dl: 1.52e9, ul: 6.1e7, proxied: 6 } },
	{ ip: '192.168.1.42', mac: 'f0:18:98:3c:7d:21', name: '小明的平板', icon: 'tablet', online: true, since: now() - 2600, stats: { conns: 11, dl: 3.8e8, ul: 2.1e7, proxied: 0 } },
	{ ip: '192.168.1.10', mac: '00:11:32:8a:6e:3f', name: '群晖 NAS', icon: 'nas', online: true, since: now() - 86400 * 12, stats: { conns: 7, dl: 2.6e7, ul: 1.6e8, proxied: 0 } },
	{ ip: '192.168.1.55', mac: '7c:49:eb:0a:52:18', name: '书房电脑', icon: 'pc', online: true, since: now() - 14400, stats: { conns: 83, dl: 7.4e8, ul: 3.1e7, proxied: 21 } },
	{ ip: '192.168.1.66', mac: '5c:cf:7f:12:34:56', name: '客厅摄像头', online: true, since: now() - 86400 * 3 },
	{ ip: '192.168.1.77', mac: '64:90:c1:aa:03:5d', name: '扫地机器人', online: false },
];
// 流量统计（跟首页「今日流量」、设备页对得上）：每台设备每天 [代理上行, 代理下行, 直连上行, 直连下行]，单位 GB
const G = 1073741824;
const TODAY = { 'a4:5e:60:11:2b:9c': [0.05, 1.6, 0.02, 0.35], '3a:1f:9c:22:41:07': [0.12, 0.9, 0.03, 0.25], '7c:49:eb:0a:52:18': [0.04, 0.55, 0.02, 0.3], 'f0:18:98:3c:7d:21': [0.005, 0.05, 0.01, 0.42], '00:11:32:8a:6e:3f': [0, 0, 0.18, 0.03], '5c:cf:7f:12:34:56': [0, 0, 0.06, 0.004], router: [0.001, 0.02, 0, 0.005] };
const DAYF = [1, 1.35, 0.8, 1.7, 1.15, 0.9, 1.55, 1.25, 0.75, 1.4, 1.05, 1.8, 0.95, 1.2, 0.85, 1.6, 1.1, 1.3, 0.7, 1.45];
function tfData() {
	const cn = (t) => new Date(t + 8 * 3600e3).toISOString().slice(0, 10), today = cn(Date.now()), days = {};
	const sh = (n) => { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
	const day = (k) => { const o = {}; for (const [m, v] of Object.entries(TODAY)) { const f = m === 'f0:18:98:3c:7d:21' ? DAYF[(k + 7) % 20] : DAYF[k % 20]; o[m] = v.map((x) => Math.round(x * G * f * (k ? 1.9 : 1))); } return o; };
	for (let i = 0; i < 70; i++) days[sh(-i)] = day(i);
	const names = {}; for (const d of DEVS) names[d.mac] = d.name;
	return { days, names, today, at: Math.floor(new Date(today + 'T20:00:00+08:00').getTime() / 1000) };
}
const TF = tfData();
function homeStats() {
	const t = TF.days[TF.today], top = Object.entries(t).filter(([m]) => m !== 'router').map(([m, v]) => ({ id: m, name: TF.names[m], dl: v[1] + v[3], ul: v[0] + v[2] })).sort((a, b) => b.dl + b.ul - a.dl - a.ul).slice(0, 3);
	let dl = 0, ul = 0; for (const v of Object.values(t)) { dl += v[1] + v[3]; ul += v[0] + v[2]; }
	return { today: { day: TF.today, dl, ul, counting: true, top }, devices: { online: 6, wifi: 4, wired: 2, total: 7 } };
}
const NODES = [{ name: '自动选择', type: 'URLTest', group: true }, { name: '🇭🇰 香港 01 IPLC', type: 'Trojan', delay: 42 }, { name: '🇭🇰 香港 02', type: 'Trojan', delay: 58 }, { name: '🇯🇵 日本 01', type: 'Vmess', delay: 76 }, { name: '🇸🇬 新加坡 01', type: 'Trojan', delay: 92 }, { name: '🇺🇸 美国 01', type: 'Vless', delay: 168 }];
// 首页实时流量：先放 54 个点的历史（看起来像在看视频，平缓起伏），接口接着往下给
const LV = (i) => ({ rx: Math.round(4.1e6 + 7e5 * Math.sin(i / 7) + 3.2e5 * Math.sin(i / 2.3 + 1) + 1.5e5 * Math.sin(i * 1.9)), tx: Math.round(6.2e5 + 1.4e5 * Math.sin(i / 5 + .5) + 5e4 * Math.sin(i * 2.1)) });
const HIST = Array.from({ length: 54 }, (_, i) => LV(i));
let LVI = 54, KY = false, CL = 0;
// かぐや那两张：客厅电视在大量下载，其他都正常
const LOOK = { dev: { via: '5g', sig: -52, ip: 'ok', conns: 14, one: 0, oaf: 0, isnew: 0, same: 0 }, wan: { kind: 'pppoe', up: 1, h: 90, gw: 1, net: 1, err: '', port: 1000, mtu: 1492 }, px: { id: 'openclash', run: 1, min: 5000, busy: 0 }, sub: { fail: 0, h: 9 }, conn: { n: 120, mac: 'a4:5e:60:11:2b:9c', top: 31 }, sys: { fl: 40 } };
function kyDemo(m, p) {
	const n = now();
	switch (m) {
		case 'ky_model': return { l: KGN ? [{ s: SHA, z: KGN.length }] : [], hub: 'http://localhost:8303' };
		case 'ky_look': return { r: LOOK[p.k] };
		case 'kg_get': return { say: [], first: true, ai: true, av: null, me: null, cmds: {}, shell: true };
		case 'kg_faq': return { none: true };
		case 'aic_get': return { cur: null, list: [], cap: 1e6, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false };
		case 'live': return { rx: 11.8e6, tx: 4e4 };
		case 'speed_last': return { direct: { down: 100 } };
		case 'dev_live': return { src: null, t: 1 };
		case 'connections': CL++; return { total: 3, connections: [[1, 1.17e7], [0, 9e4], [4, 4e4]].map(([i, v]) => ({ id: 'c' + i, host: 'x', src: DEVS[i].ip, src_name: DEVS[i].name, dl: 1e6 + v * CL * 1.5, ul: 0, chain: [] })) };
		case 'site_check': return { sites: (p.sites || []).map((s) => ({ key: s.key, ok: true, code: 200, ms: 90 })) };
		case 'node_check': return { ok: true, delay: 42 };
		case 'wd': return { events: [], now: n, state: {} };
	}
	return null;
}
function demo(m, p) {
	const n = now();
	if (KY) { const r = kyDemo(m, p); if (r) return r; }
	switch (m) {
		case 'pause_list': return { devs: {}, now: n };
		case 'rl_get': return { devs: {}, caps: { ok: true } };
		case 'live': return { dev: 'pppoe-wan', ...LV(LVI++) };
		case 'home_stats': return homeStats();
		case 'devices': return { devices: DEVS.filter((d) => d.online) };
		case 'black_state': { const r = mock.respond(m, p); return { ...r, devices: DEVS }; }
		case 'groups': return { groups: [
			{ name: '节点选择', type: 'Selector', now: '🇭🇰 香港 01 IPLC', nodes: NODES },
			{ name: '自动选择', type: 'URLTest', now: '🇭🇰 香港 01 IPLC', nodes: NODES.slice(1) }] };
		case 'wd': case 'wd_check': { const r = mock.respond(m, p); return { ...r, events: [
			{ t: n - 1500, lvl: 'ok', kind: 'wan', msg: '宽带恢复：重新拨号成功（断了 18 秒）', detail: '原因：PPPoE 掉线，运营商那边断开了', from: n - 1518, to: n - 1500 },
			{ t: n - 1518, lvl: 'warn', kind: 'watchdog', msg: '宽带掉线，已自动重新拨号', detail: '', from: 0, to: 0 },
			{ t: n - 7200, lvl: 'ok', kind: 'clash', msg: '节点超时，已换到同地区的 🇭🇰 香港 02', detail: '🇭🇰 香港 01 IPLC 连续 3 次超时', from: 0, to: 0 },
			{ t: n - 86400, lvl: 'warn', kind: 'clash', msg: 'OpenClash 停止 2 次，都已自动重启', detail: '', from: 0, to: 0 },
			{ t: n - 3 * 86400, lvl: 'err', kind: 'boot', msg: '路由器意外重启：断电或拔了电源', detail: '期间大约断了 6 分钟', from: n - 3 * 86400 - 360, to: n - 3 * 86400 },
			{ t: n - 9 * 86400, lvl: 'info', kind: 'watchdog', msg: '看门狗已启动，开始记录断线原因', detail: '', from: 0, to: 0 }] }; }
		case 'traffic': return TF;
		case 'autosw': { const r = mock.respond(m, p); return { ...r, group: '节点选择', now: '🇭🇰 香港 01 IPLC', groups: ['节点选择'], hist: [{ t: n - 7200, from: '🇭🇰 香港 01 IPLC', to: '🇭🇰 香港 02', d: 38, same: true }], sub: { ...(r.sub || {}), name: '我的订阅' } }; }
		case 'overview': { const r = mock.respond(m, p); r.system = { ...r.system, model: 'Xiaomi AX3000T', firmware: 'ImmortalWrt 24.10' }; if (r.clash) r.clash.config = '/etc/openclash/config/home.yaml'; return r; }
	}
	return null;
}
let CALLS = null;
const srv = http.createServer((q, s) => { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => {
	const u = new URL(q.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const j = JSON.parse(b || '{}'); const m = String(j.method || '').replace(/^panel\//, ''); if (CALLS) CALLS.add(m); let r; try { const d = demo(m, j.params || {}); r = { result: d != null ? d : mock.respond(m, j.params || {}) }; } catch (e) { r = { error: { code: -1, message: e.message } }; } s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ jsonrpc: '2.0', id: j.id, ...r })); }
	if (KGN && u.pathname === '/dl/ky/' + SHA) { s.setHeader('content-type', 'application/octet-stream'); return s.end(KGN); }
	if (u.pathname.startsWith('/cloud/')) { s.setHeader('content-type', 'application/json'); return s.end('{"error":"x"}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
	s.setHeader('content-type', p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : 'text/javascript'); s.end(fs.readFileSync(f));
}); });
const SIZE = { pc: [1440, 900], pcc: [1100, 760], m: [390, 844] };
(async () => {
	await new Promise((z) => srv.listen(8303, z));
	const b = await chromium.launch();
	const jobs = (process.env.PAGES || 'main,dev,proxy,traf,ky,kyp').split(',').filter((x) => KGN || !/^ky/.test(x));
	const W = (ms) => new Promise((z) => setTimeout(z, ms));
	// 截图前要做的：打开弹窗、说一句话
	const ACT = {
		dev: async (p) => { await p.locator('#dvList [data-more]').nth(1).click(); await W(1500); await p.locator('.modal [data-t=rl]').click(); await W(900); await p.locator('.modal [data-r=down]').fill('30'); await p.evaluate(() => document.activeElement.blur()); await W(1200); },
		proxy: async (p) => { await p.locator('[data-d=quick]').first().click(); await W(1500); await p.getByText('切换节点', { exact: true }).last().click(); await W(2500); },
		ky: async (p) => { await kyOpen(p); await kySay(p, '视频一直转圈', 6000); },
		kyp: async (p) => { await kyOpen(p); await kySay(p, '小明的平板每天晚上 10 点到早上 7 点断网', 2500); },
	};
	const kyOpen = async (p) => { await p.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(6000); }, kySay = async (p, t, ms) => { await p.fill('#axText', t); await p.click('#axSend'); await W(ms); };
	const sizes = (process.env.SIZES || 'pc,pcc,m').split(',');
	const schemes = (process.env.SCHEMES || 'light,dark').split(',');
	for (const sch of schemes) for (const tag of sizes) for (const pg of jobs) {
		if (tag === 'pc' && pg !== 'main' && !process.env.ALLPC) continue;
		if (tag === 'pcc' && (pg === 'main' || /^ky/.test(pg)) && !process.env.ALLPC) continue;
		KY = /^ky/.test(pg); CL = 0;
		const [w, h] = SIZE[tag];
		const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 600, hasTouch: w < 600, colorScheme: sch, timezoneId: 'Asia/Shanghai', locale: 'zh-CN' });
		const p = await c.newPage(); p.on('pageerror', (e) => console.log('ERR', pg, tag, e.message));
		CALLS = new Set(); LVI = 54;
		await p.addInitScript((h) => { try { sessionStorage.setItem('rp_mh', JSON.stringify({ v: 2, at: Date.now(), s: h.map((x, i) => [(h.length - 1 - i) * 1500, x.rx, x.tx]) })); } catch (e) {} }, HIST); // 7.1.1 柔光曲线存的格式（42-live.js lvSave）：离现在多少毫秒、下行、上行
		await p.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour', '9'); localStorage.setItem('rp_host', '1'); localStorage.setItem('rp_bar_tip', '1'); for (const k of ['rp_ai', 'rp_aic1', 'rp_axv', 'rp_kimpq']) localStorage.setItem(k, '1'); });
		await p.goto('http://localhost:8303/panel/?p=' + (KY ? 'main' : pg)); await p.waitForTimeout(pg === 'main' ? 12000 : KY ? 2000 : 6500);
		if (ACT[pg] && tag === 'm' && process.env.SHEET !== '0') await ACT[pg](p);
		const f = `${OUT}/${tag}-${pg}${sch === 'dark' ? '-d' : ''}.png`;
		if (tag === 'pcc') {
			// 窄窗口只要右边主内容区（去掉侧边栏），16:10，之后缩到 1400x875
			const x = await p.evaluate(() => { const s = document.getElementById('side'); return s ? Math.round(s.getBoundingClientRect().right) : 0; });
			const cw = w - x; await p.screenshot({ path: f, clip: { x, y: 0, width: cw, height: Math.round(cw * 10 / 16) } });
		} else await p.screenshot({ path: f });
		const wp = path.join(IMG, path.basename(f, '.png') + '.webp'), sz = { pc: '1600x1000', pcc: '1400x875', m: '720x1558' }[tag];
		execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nw, h = map(int, sys.argv[3].split("x"))\nImage.open(sys.argv[1]).convert("RGB").resize((w, h), Image.LANCZOS).save(sys.argv[2], "WEBP", quality=80, method=6)', f, wp, sz]);
		console.log(path.basename(wp), fs.statSync(wp).size, 'bytes', process.env.LOG ? [...CALLS].join(' ') : '');
		await c.close();
	}
	await b.close(); srv.close();
	if (!process.argv[2]) fs.rmSync(OUT, { recursive: true, force: true });
	process.exit(0);
})();
