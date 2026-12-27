// 7.1.1 柔光曲线（用户 12/27 选 A）：首页和实时监控共用一份网速记录。多久问一次听路由器的（fast）；自己按最近 2 秒平均；
// 第一次从底线长出来、切回来一笔画过去；离开的空档压掉；离开、开弹窗就停；旧版路由器照旧 2 秒；减少动态效果不动。ONE=1 只跑 390 深色
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), PORT = 8411; fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = []; const ok = (n, c, x) => { results.push([n, !!c, x]); if (!c) problems.push(n + (x != null ? '：' + JSON.stringify(x).slice(0, 300) : '')); };
const W = (ms) => new Promise((r) => setTimeout(r, ms)), T0 = Date.now(), up = () => +((Date.now() - T0) / 1000 + 5000).toFixed(2);
let S; const reset = (o) => { S = { fast: true, old: false, off: false, calls: [], n: 0, rate: 250000, base: up() - 100, rb0: 1e9, ...o }; };
// 累计字节匀速涨：每秒 250 KB 下行 = 2 Mbps、25 KB 上行；fake 的 rx 故意给错，看面板是不是自己算
const live = () => { const t = up(); S.n++; return S.old ? { dev: 'eth1', rx: S.rate, tx: S.rate / 10 } : { dev: S.dev || 'eth1', rx: S.n > 1 ? 9e6 : null, tx: S.n > 1 ? 9e6 : null, rb: Math.round(S.rb0 + (t - S.base) * S.rate), tb: Math.round(1e8 + (t - S.base) * S.rate / 10), t, fast: S.fast }; };
const api = (m, p) => { S.calls.push([m, Date.now()]); if (m === 'live') return live(); if (m === 'mon') return { ...live(), load: [.42, .38, .31], cpus: 4, cpu: 20, conn: 1200, conn_max: 16384, mem: 60 }; if (m === 'cloud_info') return { enabled: false }; return mock.respond(m, p); };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x'), O = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { if (S.off) return O(530, 'error code: 1033'); const Y = JSON.parse(b || '{}'), one = (y) => { try { return { jsonrpc: '2.0', id: y.id, result: api(y.method.replace(/^panel\//, ''), y.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: y.id, error: { code: -32000, message: e.message } }; } }; return O(200, Array.isArray(Y) ? Y.map(one) : one(Y)); }
	if (u.pathname.startsWith('/cloud/')) return O(200, '{"ok":true,"subs":[]}');
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
	res.end(p === 'index.html' ? fs.readFileSync(f, 'utf8').replace(/const LVC\s*=\s*\[\]/, 'window.__T={get MH(){return MH},get MN(){return MN},get LVN(){return LVN},go:(p)=>go(p),confirmBox:(a,b)=>confirmBox(a,b)};const LVC=[]') : fs.readFileSync(f)); }); });
const N = (m, t0) => S.calls.filter((c) => c[0] === m && c[1] >= t0).length;
(async () => {
	await new Promise((r) => server.listen(PORT, r)); const browser = await chromium.launch(); let page, ctx;
	const open = async (w, h, dark, p, o = {}) => { if (ctx) await ctx.close(); ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block', reducedMotion: o.rm ? 'reduce' : 'no-preference' }); page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误：' + e.message)); await page.addInitScript(() => { for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_tour: '1', rp_tour6: '1', rp_tour64: '1', rp_tour711: '1', rp_kiask: '1', rp_axv: '1' })) localStorage.setItem(k, v); }); await page.goto(`http://localhost:${PORT}/panel/?p=${p || 'main'}`); await page.waitForFunction(() => window.__T, null, { timeout: 8000 }); };
	const st = () => page.evaluate(() => __T.MH.c.st()), clean = () => page.evaluate(() => document.querySelectorAll('.tour,.modal').forEach((e) => e.remove()));
	// 画布右边最亮的点在多高（0 底线 1 顶）
	const headY = () => page.evaluate(() => { const c = document.getElementById('mChart'), q = c.width / c.clientWidth, x = Math.round((c.clientWidth - 15 - 11) * q), d = c.getContext('2d').getImageData(x, 0, 1, c.height).data; let y = -1; for (let i = 0; i < c.height; i++) if (d[i * 4] > 240 && d[i * 4 + 1] > 240 && d[i * 4 + 3] > 240) { y = i / q; break; } return y < 0 ? null : 1 - (y - 9) / (c.clientHeight - 32); });
	for (const [w, h, dark] of process.env.ONE ? [[390, 844, true]] : [[390, 844, true], [320, 640, false], [430, 932, false], [1280, 800, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`;
		reset(); await open(w, h, dark); await page.waitForFunction(() => __T.MH.c.st().on, null, { timeout: 5000 });
		ok('第一次打开：数据没到就从底线开始画' + T, (await st()).kind === 'first', await st());
		await W(3200); await clean();
		ok('网速自己按累计字节算：2.0 Mbps / 200 Kbps（不是路由器给的那个数）' + T, /^2\.0<small>Mbps/.test(await page.innerHTML('#mRx')) && /^(200|199|201)<small>Kbps/.test(await page.innerHTML('#mTx')), [await page.innerHTML('#mRx'), await page.innerHTML('#mTx')]);
		ok('数据到了弹起来，亮点停在曲线上' + T, (await headY()) > .7, await headY());
		const t1 = Date.now(); await W(5000); const n1 = N('live', t1); ok('路由器说能每秒：5 秒问 4–5 次' + T, n1 >= 4 && n1 <= 6, n1);
		const s1 = await st(), p1 = s1.p; await W(1000); const s2 = await st(); ok('匀速往左走：1 秒走 1 秒' + T, Math.abs(s2.p - p1 - 1000) < 260, s2.p - p1);
		ok('播放比真实晚 1 到 2 秒' + T, s2.lag > 1000 && s2.lag < 2000, s2.lag);
		await page.screenshot({ path: path.join(SHOT, `live-main-${w}${dark ? '-dark' : ''}.png`) });
		ok('不横向滚动，画布贴着卡片的边' + T, await page.evaluate(() => { const c = document.getElementById('mChart').getBoundingClientRect(), k = document.getElementById('mLive').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && Math.abs(c.left - k.left) < 1.5 && Math.abs(c.right - k.right) < 1.5 && Math.abs(c.bottom - k.bottom) < 1.5; }));
		// 从首页进实时监控：接着同一份记录
		const n0 = (await st()).n; await page.evaluate(() => __T.go('mon')); await W(300);
		const mk = await page.evaluate(() => __T.MN.c.map((c) => c.st())); ok('进实时监控：网速接着首页的画，三张都在走' + T, mk[0].kind === 'back' && mk[0].n >= n0 && mk.every((x) => x.on), mk);
		ok('首页那张停了' + T, !(await st()).on);
		const t2 = Date.now(); await W(4000); const n2 = N('mon', t2); ok('实时监控也每秒问' + T, n2 >= 3 && n2 <= 5 && N('live', t2) === 0, [n2, N('live', t2)]);
		ok('数字：网速、负载、CPU、连接数' + T, /↓ 2\.0Mbps/.test(await page.textContent('#mnRx')) && /0\.42/.test(await page.textContent('#mnLoad')) && (await page.textContent('#mnCpu')) === 'CPU 20% · 4 核' && (await page.textContent('#mnConn')) === '1,200 / 16,384', [await page.textContent('#mnRx'), await page.textContent('#mnCpu'), await page.textContent('#mnConn')]);
		await page.screenshot({ path: path.join(SHOT, `live-mon-${w}${dark ? '-dark' : ''}.png`) });
		// 去别的页 7 秒再回来
		await page.evaluate(() => __T.go('dev')); const t3 = Date.now(); await W(7000); ok('离开以后不问，也不画' + T, N('live', t3) + N('mon', t3) === 0 && !(await page.evaluate(() => __T.MN.c.some((c) => c.st().on))), N('live', t3) + N('mon', t3));
		await page.evaluate(() => __T.go('main')); await W(60); ok('切回首页：一笔画过去（不是从头开始）' + T, (await st()).kind === 'back' && (await st()).on);
		await W(2500); const gap = await page.evaluate(() => { const a = __T.LVN.a.slice(2); return Math.max(...a.slice(1).map((x, i) => x.t - a[i].t)); }); ok('离开的空档压成 2 秒，不留一段平线' + T, gap <= 2100, gap);
		// 弹窗开着
		page.evaluate(() => { __T.confirmBox('测试', '测试'); }).catch(() => {}); await W(700); const p0 = (await st()).p, t4 = Date.now(); await W(2500); ok('弹窗开着：不问路由器，曲线停着' + T, N('live', t4) <= 1 && Math.abs((await st()).p - p0) < 50, [N('live', t4), (await st()).p - p0]); await clean();
		{ const tc = Date.now(); await W(1000); ok('弹窗一关马上去问，曲线不多停 2 秒' + T, N('live', tc) >= 1, S.calls.filter((c) => c[0] === 'live').slice(-2).map((c) => c[1] - tc)); }
		await W(1500); ok('弹窗关了接着走' + T, (await st()).p - p0 > 1500, (await st()).p - p0);
	}
	const T = '（390）';
	reset({ fast: false }); await open(390, 844, false); await W(3500); { const t = Date.now(); await W(6200); const n = N('live', t); ok('路由器说不行：照旧 2 秒' + T, n >= 2 && n <= 4, n); const s = await st(); ok('2 秒的播放晚一点，不断' + T, s.lag > 2000 && s.lag < 3200, s.lag); }
	reset({ old: true }); await open(390, 844, false); await W(3500); { const t = Date.now(); await W(6200); const n = N('live', t); ok('旧版路由器（没有新字段）：2 秒，用它给的网速' + T, n >= 2 && n <= 4 && /^2\.0<small>Mbps/.test(await page.innerHTML('#mRx')), [n, await page.innerHTML('#mRx')]); }
	reset(); await open(390, 844, false, 'main', { rm: true }); await W(4000); ok('减少动态效果：画好不动' + T, !(await st()).on && (await headY()) > .7, [await st(), await headY()]);
	// 换了上网口、路由器重启（累计归零）：不能算出负数或者吓人的大数
	reset(); await open(390, 844, false); await W(4000); await clean(); S.rb0 = 0; S.base = up(); { let bad = null; for (let i = 0; i < 14; i++) { await W(250); const v = await page.evaluate(() => __T.LVN.a[__T.LVN.a.length - 1].v[0]); if (v < 0 || v > 9.1e6) bad = v; } ok('累计归零（路由器重启、换上网口）：不出现负数和大数' + T, bad == null, bad); }
	// 刷新页面接着画
	await W(3500); await page.reload(); await page.waitForFunction(() => window.__T, null, { timeout: 8000 }); await W(900); ok('刷新页面：接着上次的画' + T, (await st()).kind === 'back' && (await st()).n > 5, await st());
	await W(1500); ok('接起来的地方没有台阶（两点之间至少隔 0.3 秒）' + T, await page.evaluate(() => __T.LVN.a.slice(2).every((x, i, a) => !i || x.t - a[i - 1].t > 300)), await page.evaluate(() => __T.LVN.a.slice(2).map((x, i, a) => i ? Math.round(x.t - a[i - 1].t) : 0)));
	S.off = true; await W(4000); S.off = false; await W(4000); ok('断过又通：顶栏改回在线，曲线接着走' + T, /在线/.test(await page.textContent('#statusPill')) && (await st()).on, await page.textContent('#statusPill'));
	{ const h = await page.evaluate(() => { const b = document.getElementById('mRx'), a = b.offsetHeight; b.innerHTML = '—'; b.classList.add('skn'); const r = b.getBoundingClientRect(), cs = getComputedStyle(b), z = r.height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom); b.classList.remove('skn'); return [a, z]; }); ok('骨架跟数字一样高，数字出来时曲线不会跳' + T, Math.abs(h[0] - h[1]) < 1.2, h); }
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[1] ? '' : '（' + JSON.stringify(r[2]) + '）')).join('\n')); console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`); if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - ')); process.exit(problems.length ? 1 : 0);
})();
