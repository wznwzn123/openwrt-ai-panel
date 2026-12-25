// 7.1.1 第 36 项 液态弹窗：从点的那一行长出来、缩回去、收进提示胶囊；半路打断、连点两下不穿到后面、后读到的内容不跳
// node tests/panel/liquid.js [出图目录]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel');
const OUT = process.argv[2]; if (OUT) fs.mkdirSync(OUT, { recursive: true });
// 面板脚本包在一个函数里：在最后把要用的几个函数交到 window 上，只在测试里
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), CUT = SRC.lastIndexOf('})();\n</script>'), OPENED = SRC.slice(0, CUT) + ';Object.assign(window,{confirmBox,modal,moreSheet,promptBox,toast,toastHide,LQ,$});' + SRC.slice(CUT);
if (CUT < 0) throw new Error('找不到脚本结尾');
let n = 0, bad = 0; const ok = (t, c, note) => { n++; if (!c) { bad++; console.log('✗ ' + t + (note !== undefined ? '：' + note : '')); } };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const q = JSON.parse(b || '{}'); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: respond(q.method.replace(/^panel\//, ''), q.params || {}) })); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(p === 'index.html' ? OPENED : fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const VIS = () => { const b = document.querySelector('.modal:not(.closing)>.modalbox') || document.querySelector('.modal>.modalbox'); if (!b) return null; const r = b.getBoundingClientRect(), c = /inset\(\S+ ([\d.]+)px ([\d.]+)px/.exec(getComputedStyle(b).clipPath) || [0, 0, 0]; return { l: r.left, t: r.top, w: r.width - c[1], h: r.height - c[2], op: +getComputedStyle(b).opacity, an: b.getAnimations().length }; };
(async () => {
	await new Promise((r) => server.listen(8391, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 568, 0], [390, 844, 1], [430, 932, 0], [1280, 800, 0]]) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, ph = w < 900;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: ph, hasTouch: ph, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 1.5 }); const page = await ctx.newPage();
		page.on('pageerror', (e) => ok(T + '页面报错', 0, e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_tour', '9'); if (matchMedia('(prefers-color-scheme: dark)').matches) localStorage.setItem('rp_dark', '1'); });
		await page.goto('http://localhost:8391/panel/'); await W(2500); await page.evaluate(() => { document.querySelectorAll('.modal,.tour').forEach((x) => x.remove()); });
		const shot = async (x) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${w}-${x}.png`) }); };
		// 放三个测试按钮在页面里
		await page.evaluate(() => { const d = document.createElement('div'); d.id = 'lqt'; d.style.cssText = 'position:fixed;left:16px;right:16px;bottom:120px;z-index:50;display:grid;gap:8px'; d.innerHTML = '<button class="btn" id="qa" style="height:56px;border-radius:18px">客厅电视</button><button class="btn" id="qb" style="height:56px;border-radius:18px">后面的按钮</button>'; document.body.append(d); window.HIT = 0; window.RES = [];
			qb.onclick = () => { HIT++; }; qa.onclick = () => window.OPEN(); });
		const src = await page.evaluate(() => { const r = qa.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
		// 1 确认框：从按钮长出来
		await page.evaluate(() => { window.OPEN = () => confirmBox('重启路由器', '全家断网约 2 分钟', '重启', true).then((v) => { RES.push(v); if (v) toast('正在重启…'); }); });
		await page.evaluate(() => { window.LOG = []; const f = () => { const b = document.querySelector('.modal>.modalbox'); if (b) { const r = b.getBoundingClientRect(), c = /inset\(\S+ ([\d.]+)px ([\d.]+)px/.exec(getComputedStyle(b).clipPath) || [0, 0, 0]; LOG.push([Math.round(r.left), Math.round(r.top), Math.round(r.width - c[1]), Math.round(r.height - c[2])]); } if (LOG.length < 60) requestAnimationFrame(f); }; f(); });
		await page.click('#qa'); await W(900); let L = await page.evaluate(() => LOG), v = await page.evaluate(VIS);
		ok(T + '第一格就在点的那个按钮上', L[0] && Math.abs(L[0][1] - src.t) < 90 && L[0][3] < 160, JSON.stringify(L[0]) + ' ' + JSON.stringify(src));
		ok(T + '停在正中间', Math.abs(v.l + v.w / 2 - w / 2) < 2 && Math.abs(v.t + v.h / 2 - h / 2) < 12, JSON.stringify(v)); ok(T + '动完什么都不留', v.an === 0, v.an);
		ok(T + '一路没有跳的', L.every((x, i) => !i || Math.abs(x[1] - L[i - 1][1]) < h * .4), JSON.stringify(L.slice(0, 8)));
		ok(T + '原来那个按钮藏着', await page.evaluate(() => +getComputedStyle(qa).opacity === 0)); await shot('确认框');
		// 2 取消：缩回去，按钮回来
		await page.click('.modal [data-v="false"]'); await W(120); v = await page.evaluate(VIS); ok(T + '关的时候往回缩', !v || v.h < 200, JSON.stringify(v)); await W(420);
		ok(T + '关完没有弹窗、按钮回来了', await page.evaluate(() => !document.querySelector('.modal') && +getComputedStyle(qa).opacity === 1));
		// 3 确认：收进提示胶囊，后面马上能点
		await page.click('#qa'); await W(700); await page.click('.modal [data-v="true"]'); await W(110); await shot('收进胶囊'); await W(260);
		const t = await page.evaluate(() => { const r = $('toast').getBoundingClientRect(); return { on: !$('toast').classList.contains('hidden'), h: r.height, op: +getComputedStyle($('toast')).opacity }; }); await W(150); await shot('胶囊');
		await page.click('#qb'); ok(T + '出了提示，后面马上能点', await page.evaluate(() => HIT === 1)); ok(T + '胶囊在', t.on && t.h >= 44, JSON.stringify(t));
		await page.evaluate(() => toastHide()); await W(300);
		// 4 半路就关
		await page.click('#qa'); await W(90); await page.evaluate(() => document.querySelector('.modal')._close(null)); await W(500); ok(T + '半路关掉不留东西', await page.evaluate(() => !document.querySelector('.modal') && +getComputedStyle(qa).opacity === 1));
		// 5 连点两下：第二下不落到后面的按钮上
		await page.evaluate(() => { HIT = 0; window.OPEN = () => modal('<div class="sheethead"><h3>客厅电视</h3><button class="btn sm lqx" data-v="close">关闭</button></div><button class="mact" data-v="x" id="go"><i></i><span><b>查看连接</b></span></button><div style="height:60px"></div>', (m) => { const r = qb.getBoundingClientRect(), g = m.querySelector('#go'); setTimeout(() => { g.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:9`; }, 640); }); });
		await page.click('#qa'); await W(1500); const c = await page.evaluate(() => { const r = document.getElementById('go').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
		await page.mouse.click(...c); await W(60); await page.mouse.click(...c); await W(60); ok(T + '连点两下不穿过去', await page.evaluate(() => HIT === 0), await page.evaluate(() => HIT)); await W(500); await page.mouse.click(...c); ok(T + '过一会儿照常能点', await page.evaluate(() => HIT === 1));
		// 6 更多菜单、× 能关；点里面的接着开下一个
		await page.evaluate(() => { window.OPEN = async () => { const v = await moreSheet({ t: '客厅电视', sub: '192.168.1.23 在线' }, [{ t: '上网', items: [{ v: 'a', ic: '<path d="M12 6v6l4 2"/><circle cx="12" cy="12" r="9"/>', t: '暂停上网' }, { v: 'b', ic: '<path d="M4 18a8 8 0 1 1 16 0"/>', t: '限速', sub: '下载 20 Mbps' }] }, { items: [{ v: 'c', ic: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', t: '从列表删除', danger: true }] }]); RES.push(v); if (v === 'b') await promptBox('限速', '不限', '20'); }; });
		await page.click('#qa'); await W(800); await shot('更多');
		const x = await page.evaluate(() => { const b = document.querySelector('.lqx').getBoundingClientRect(); return [b.width, b.height]; }); ok(T + '右上角 × 是圆的', x[0] === 36 && x[1] === 36, x);
		await page.click('.modal [data-v="b"]'); await W(30); const s = await page.evaluate(() => [document.querySelectorAll('.modal').length, document.querySelector('.modal:not(.closing)') && document.querySelector('.modal:not(.closing)').classList.contains('lqs')]); ok(T + '接着开的不会亮一下', s[1] === true, JSON.stringify(s)); await W(700); await shot('输入');
		await page.keyboard.press('Escape'); await page.evaluate(() => { const m = document.querySelector('.modal'); m && m._close(null); }); await W(500);
		await page.click('#qa'); await W(700); await page.click('.lqx'); await W(500); ok(T + '× 关掉', await page.evaluate(() => !document.querySelector('.modal')));
		// 6b 输入过内容的：点外面不关，点取消才关；没输入过的照常
		await page.evaluate(() => { window.OPEN = () => promptBox('名称', '请输入名称', ''); }); await page.click('#qa'); await W(700); await page.keyboard.type('abc'); await page.mouse.click(w / 2, 8); await W(500);
		ok(T + '输入过的点外面不关', await page.evaluate(() => !!document.querySelector('.modal:not(.closing)'))); await page.click('.modal [data-v="false"]'); await W(500); ok(T + '点取消关掉', await page.evaluate(() => !document.querySelector('.modal')));
		await page.click('#qa'); await W(700); await page.mouse.click(w / 2, 8); await W(500); ok(T + '没输入过的点外面照常关', await page.evaluate(() => !document.querySelector('.modal')));
		// 6c 失败的提示带「重试」
		await page.evaluate(() => { window.RT = 0; toast('更新失败', true, { t: '重试', fn: () => { RT++; } }); }); await W(500); await shot('重试'); await page.click('#toast button'); await W(400); ok(T + '「重试」能点，点完收走', await page.evaluate(() => RT === 1 && $('toast').classList.contains('hidden')));
		await page.evaluate(() => { toast('已保存'); }); await W(300); ok(T + '下一条提示不带旧按钮', await page.evaluate(() => !document.querySelector('#toast button'))); await page.evaluate(() => toastHide()); await W(300);
		await page.evaluate(() => { window.OPEN = () => modal('<div class="sheethead"><h3>客厅电视</h3><button class="btn sm lqx" data-v="close">关闭</button></div><p>内容</p>'); });
		// 7 直接 remove 的、后读到内容的
		await page.click('#qa'); await W(700); await page.evaluate(() => document.querySelector('.modal').remove()); await W(100); ok(T + '直接去掉的，那个按钮也回来', await page.evaluate(() => +getComputedStyle(qa).opacity === 1));
		await page.evaluate(() => { window.OPEN = () => modal('<div class="sheethead"><h3>连接</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div id="bd">读取中…</div>', (m) => { setTimeout(() => { m.querySelector('#bd').innerHTML = '<div style="height:260px;background:var(--fill)">内容</div>'; }, 800); }); window.LOG = []; });
		await page.click('#qa'); await W(700); await page.evaluate(() => { LOG = []; const f = () => { const b = document.querySelector('.modal>.modalbox'); if (b) { const r = b.getBoundingClientRect(); LOG.push(Math.round(r.top)); } if (LOG.length < 40) requestAnimationFrame(f); }; f(); }); await W(800);
		L = await page.evaluate(() => LOG); ok(T + '内容读到了平滑变高', L.every((q, i) => !i || Math.abs(q - L[i - 1]) < 70), L.join(' '));
		await page.mouse.click(w / 2, 8); await W(500); ok(T + '点外面关掉', await page.evaluate(() => !document.querySelector('.modal')));
		// 8 自己弹出来的从顶上来；很长的里面滑
		await page.evaluate(() => { LQ.tap = null; modal('<h3>公告</h3><div class="cscroll">' + '<p>一行内容</p>'.repeat(60) + '</div><div class="cfoot"><div class="btngrid one"><button class="btn primary" data-v="1">知道了</button></div></div>', null, { compact: true }); }); await W(30); v = await page.evaluate(VIS); ok(T + '自己弹的从顶上来', v.t < h * .25, JSON.stringify(v)); await W(700); v = await page.evaluate(VIS); ok(T + '不超过屏幕 70%', v.h <= h * .7 + 1, v.h); await shot('公告'); await page.click('.modal [data-v="1"]'); await W(400);
		ok(T + '没有横向滚动', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await ctx.close();
	}
	console.log(`${n - bad}/${n}`); await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})();
