/* ---------- 7.1.1 柔光曲线（用户 12/27 选 A，演示 design/live-chart-1227/）----------
   首页「实时流量」和「实时监控」三张共用。画在 canvas 上：不过冲的圆滑曲线，下面一层渐变，最新的一点亮着，越旧越淡。
   - 按时间画：播放比真实晚一点（每秒问一次的晚约 1.3 秒），整条线匀速往左走，来了新数据不跳
   - 第一次打开：亮点从左到右划出底线，数据到了弹起来，从右边长；切回来：沿曲线一笔画过去，再浮出渐变
   - 隔很久没数据（去了别的页、手机锁屏）的空档压掉，不留一段假的平线
   - 只在这一页、前台、没弹窗、在屏幕里时才画；没有进场和弹起时降到 25 帧（卡的手机 16 帧）；减少动态效果时来一次数据画一次，不动 */
const LV_GAP = 5000, LV_KEEP = 195e3;
// 一条记录：a 是 [{ t 毫秒, v: [数, …], m: [斜率, …] }]；sh 压掉的空档一共挪了多少；nd 最近几次「要等多久才有下一个」；at 上次收到的时间
const lvSer = (o) => ({ a: [], sh: 0, nd: [], at: 0, ...o });
// 播放要晚多少才不会断：最近几次里等得第二久的（偶尔卡一次的不算），再多留一点
const lvLag = (s) => { const q = s.nd.slice().sort((a, b) => b - a); return Math.min(6000, (q.length > 2 ? q[1] : q.length ? q[0] : LVN.fast ? 1100 : 2100) + 250); };
function lvPush(s, t, v) {
	const now = performance.now(), a = s.a, l = a[a.length - 1];
	if (l) {
		t = Math.max(t, l.t + 40);
		if (t - l.t > LV_GAP) { const g = t - l.t - 2000; for (const p of a) p.t += g; s.sh += g; s.t0 += g; }
		else { s.nd.push(now - l.t); if (s.nd.length > 6) s.nd.shift(); }
	} else {
		// 第一个点：前面补两个，曲线从底线升上来（flat 的是连接数、负载这种不会从 0 开始的，前面照第一个数拉平）
		const g = lvLag(s), z = s.flat ? v : v.map(() => 0);
		if (s.flat) a.push({ t: t - LV_KEEP, v });
		else a.push({ t: t - LV_KEEP, v: z }, { t: t - g - 1800, v: z });
		a.push({ t: t - g, v }); s.t0 = t - g; s.hit = now;
	}
	a.push({ t, v }); s.at = now;
	while (a.length > 3 && a[1].t < t - LV_KEEP) a.shift();
}
/* 网速：首页和实时监控用同一份记录，从首页点进监控曲线接着画。
   新版路由器回累计字节 rb / tb 和开机秒数 t：自己按最近 2 秒平均算；旧版没有，照旧用它算好的 rx / tx */
const LVN = lvSer({ cum: [], off: null, fast: false });
function lvTime(r) {
	const now = performance.now();
	if (r.t == null) return now;
	const d = now - r.t * 1000;
	// 路由器的时间换成手机的：取来回最快的那次当准，每次放宽一点点（两边的钟走得不完全一样快）
	LVN.off = LVN.off == null || d < LVN.off || d - LVN.off > 30e3 ? d : Math.min(d, LVN.off + 8);
	return LVN.off + r.t * 1000;
}
function lvNet(r) {
	let rx = r.rx, tx = r.tx;
	LVN.fast = !!r.fast;
	const t = lvTime(r), c = LVN.cum;
	if (r.rb != null && r.t != null) {
		const l = c[c.length - 1];
		if (l && (r.dev !== l.dev || r.t < l.t || r.rb < l.rb || r.tb < l.tb)) c.length = 0; // 换了上网口、路由器重启过：从头算
		let p = null;
		for (let i = c.length - 1; i >= 0; i--) { p = c[i]; if (r.t - p.t >= 1.8) break; }
		const dt = p ? r.t - p.t : 0;
		if (dt >= 0.4 && dt <= 20) { rx = (r.rb - p.rb) / dt; tx = (r.tb - p.tb) / dt; }
		if (!c.length || r.t > c[c.length - 1].t) c.push({ dev: r.dev, t: r.t, rb: r.rb, tb: r.tb });
		if (c.length > 5) c.shift();
	}
	if (rx == null) return null;
	lvPush(LVN, t, [rx, tx]); lvSave();
	return { rx, tx, t };
}
// 刷新页面、下拉刷新后接着画：存在这个标签页里，1 分钟内有效（最多 3 秒存一次）
let lvSaved = 0;
function lvSave(now) {
	if (!LVN.a.length || (!now && Date.now() - lvSaved < 3000)) return;
	lvSaved = Date.now();
	const e = LVN.a[LVN.a.length - 1].t;
	try { sessionStorage.setItem('rp_mh', JSON.stringify({ v: 2, at: lvSaved, s: LVN.a.slice(-190).map((p) => [Math.round(e - p.t), Math.round(p.v[0]), Math.round(p.v[1])]) })); } catch (x) {}
}
function lvLoad() {
	if (LVN.a.length) return;
	try {
		const h = JSON.parse(sessionStorage.getItem('rp_mh') || 'null');
		if (!h || h.v !== 2 || !(Date.now() - h.at < 60e3) || h.s.length < 3) return;
		const e = performance.now() - (Date.now() - h.at); // 存的时候到现在过了多久也算上，不然接起来的地方有个台阶
		LVN.a = h.s.map((p) => ({ t: e - p[0], v: [p[1], p[2]] })); LVN.t0 = LVN.a[1].t; LVN.at = e;
	} catch (e) {}
}
addEventListener('pagehide', () => lvSave(true));
// 隔多久问下一次：路由器说能每秒的，从上一次问的时候算起 1 秒，来回慢的至少歇 0.25 秒；
// 走官网中转、手机开了省流量的照旧 2 秒。t0 是上一次问的时候
const lvWait = (t0) => (LVN.fast && !relayOn() && !(navigator.connection && navigator.connection.saveData) ? Math.max(250, 1000 - (performance.now() - t0)) : 2000);

const lvIO = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), lvOut = (x) => 1 - Math.pow(1 - x, 3), lvBack = (x) => (x >= 1 ? 1 : 1 + 2.1 * Math.pow(x - 1, 3) + 1.1 * Math.pow(x - 1, 2)), lvCl = (x) => Math.max(0, Math.min(1, x));
const lvA = (c, a) => { const m = c.match(/[\d.]+/g).map(Number), k = /^color\(/.test(c) ? m.slice(-3).map((x) => Math.round(x * 255)) : m; return `rgba(${k[0]},${k[1]},${k[2]},${a})`; };
/* 一张曲线。id：canvas；o.pg 在哪一页；o.s 记录；o.win 横着是多少毫秒；o.col 每条线的颜色（CSS 写法）；o.top(最大值) 刻度顶到多少；
   o.mark() 参考线在多少（没有回 null）；o.grid 要不要两条虚线格。返回 { go }：进了这一页、来了数据都调它，没在画就从进场开始 */
const LVC = [];
const lvGo = () => LVC.forEach((c) => c.go());
/* 所有曲线和网速数字用同一个循环，手机每秒只合成一份：进场和弹起时每帧都画，平时一秒 25 次（卡的手机 16 次）。
   不能一直要下一帧再自己跳过：要了就会合成一次，120 帧的手机很费电 */
const LVL = { rq: 0, nums: new Map(), low: document.documentElement.classList.contains('lowfx') };
function lvTick() { LVL.rq = requestAnimationFrame(lvFrame); }
function lvNext(ms) { if (!LVL.rq) { if (ms) LVL.rq = setTimeout(lvTick, ms); else lvTick(); } }
function lvFrame(t) {
	LVL.rq = 0;
	const hold = !!document.querySelector('.modal'); // 弹窗开着时不问路由器，曲线也停着
	let k = 0;
	for (const c of LVC) k = Math.max(k, c.step(t, hold));
	LVL.nums.forEach((n, el) => {
		const x = lvCl((t - n.t) / 620);
		n.now = x < 1 ? n.from + (n.to - n.from) * lvOut(x) : n.to; el.innerHTML = n.fmt(n.now);
		if (x >= 1) LVL.nums.delete(el); else k = Math.max(k, 1);
	});
	if (k) lvNext(k === 2 ? 0 : hold ? 150 : k < 1 ? 400 : LVL.low ? 50 : 26);
}
// 数字从旧值滚到新值，跟 roll()（39-motion.js）一样，只是不另开一个循环。第一次、曲线没在画、减少动态效果时直接写
function lvNum(el, v, fmt) {
	const o = LVL.nums.get(el), from = o ? o.now : el._rv;
	LVL.nums.delete(el);
	if (v == null || !isFinite(+v)) { el._rv = null; el.innerHTML = '—'; return; }
	el._rv = +v;
	if (from == null || from === +v || !LVL.rq || document.hidden || RM()) { el.innerHTML = fmt(+v); return; }
	LVL.nums.set(el, { from, now: from, to: +v, t: performance.now(), fmt });
}
function lvChart(id, o) {
	// PAD：画布比卡片内容两边各宽 15（10-style.css 的 .lvc，跟卡片内边距一样）
	const T0 = 760, T1 = 980, PAD = 15, low = LVL.low;
	let cv = null, g = null, C = null, on = false, last = 0, drawn = 0, p = 0, sh = 0, max = 0, win = 0, e0 = 0, kind = '', up = 0, seen = true, shown = true;
	const s = o.s;
	const colors = () => {
		// 换算成 rgb 来画：借画布自己的 color 属性读，读的时候关掉过渡（打开过渡读到的是旧颜色）
		const q = (c) => { cv.style.color = c; return getComputedStyle(cv).color; };
		cv.style.transition = 'none';
		C = { l: o.col.map(q), line: q('var(--line)'), mark: q('var(--warn)') };
		cv.removeAttribute('style');
	};
	const init = () => {
		cv = $(id); g = cv && cv.getContext && cv.getContext('2d'); if (!g) return false;
		new MutationObserver(() => { C = null; if (!on) paint(performance.now()); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
		matchMedia('(prefers-color-scheme:dark)').addEventListener?.('change', () => { C = null; });
		if (window.IntersectionObserver) new IntersectionObserver((l) => {
			const v = l[l.length - 1].isIntersecting, t = performance.now();
			if (!v && t - e0 < 400) shown = false;
			if (v && !seen && !shown) { e0 = t; shown = true; } // 刚进来时在屏幕外面的，划到了再进场
			seen = v;
		}).observe(cv);
		addEventListener('resize', () => { if (page === o.pg && !on) paint(performance.now()); });
		return true;
	};
	const live = () => page === o.pg && !document.hidden;
	const span = () => (s.flat ? o.win : Math.max(16e3, Math.min(o.win, p - (s.t0 || p) + 6000)));
	const goal = () => { let m = 0; for (let i = s.a.length - 1; i >= 0; i--) { const q = s.a[i]; for (const v of q.v) if (v > m) m = v; if (q.t < p - win) break; } return o.top(m); };
	// 每个点的斜率：前后两段都知道才定得准，新点来了以后慢慢转到新的斜率，已经画出来的那一段不会抖一下
	const slopes = (k) => {
		const a = s.a, n = a.length;
		for (let i = 0; i < n; i++) {
			const q = a[i]; q.m || (q.m = []);
			for (let j = 0; j < q.v.length; j++) {
				let m = 0;
				if (i && i < n - 1) {
					const h0 = q.t - a[i - 1].t, h1 = a[i + 1].t - q.t, d0 = (q.v[j] - a[i - 1].v[j]) / h0, d1 = (a[i + 1].v[j] - q.v[j]) / h1;
					if (d0 * d1 > 0) { const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; m = (w0 + w1) / (w0 / d0 + w1 / d1); }
				}
				q.m[j] = q.m[j] == null || k >= 1 ? m : q.m[j] + (m - q.m[j]) * k;
			}
		}
	};
	const paint = (t) => {
		const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
		if (!C) colors();
		const q = Math.min(window.devicePixelRatio || 1, low ? 2 : 3), pw = Math.round(W * q), ph = Math.round(H * q);
		if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
		g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, W, H); g.translate(PAD, 0);
		const a = s.a, still = RM(), w = W - PAD * 2, R = w - 11, top = 9, mid = H - 23, el = t - e0, first = kind === 'first';
		const rv = still ? 1 : lvIO(lvCl(el / (first ? T0 : T1))), amp = still || !first ? 1 : up ? lvBack(lvCl((t - up) / 760)) : 0, fa = still || first ? 1 : lvOut(lvCl((el - 420) / 900)), hx = R * rv;
		const X = (tt) => R - ((p - tt) / win) * R, Y = (v) => mid - (v / max) * (mid - top) * amp;
		g.lineCap = g.lineJoin = 'round'; g.lineWidth = 1;
		if (o.grid) {
			g.strokeStyle = C.line; g.setLineDash([2, 5]);
			for (const f of [.33, .66]) { const y = Math.round(top + (mid - top) * f) + .5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
		}
		const mv = o.mark ? o.mark() : null, my = mv != null && mv <= max ? mid - (mv / max) * (mid - top) : null;
		if (my != null) { g.strokeStyle = lvA(C.mark, .75 * rv); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, my); g.lineTo(w, my); g.stroke(); }
		g.setLineDash([]);
		// 从左边框外的一个点画到播放头右边的一个点，多的裁掉
		let i0 = 0, i1 = a.length - 1;
		while (i0 < i1 - 1 && a[i0 + 1].t < p - win) i0++;
		while (i1 > i0 + 1 && a[i1 - 1].t > p) i1--;
		const path = (j) => { g.beginPath(); g.moveTo(X(a[i0].t), Y(a[i0].v[j])); for (let i = i0; i < i1; i++) { const u = a[i], v = a[i + 1], h = (v.t - u.t) / 3; g.bezierCurveTo(X(u.t + h), Y(u.v[j] + u.m[j] * h), X(v.t - h), Y(v.v[j] - v.m[j] * h), X(v.t), Y(v.v[j])); } };
		const at = (j) => { // 亮点停在曲线的哪个高度
			if (a.length < 2) return mid;
			const tt = p - (1 - hx / R) * win; let i = i1 - 1; while (i > i0 && a[i].t > tt) i--;
			const u = a[i], v = a[i + 1], h = v.t - u.t, x = lvCl((tt - u.t) / h), y = 1 - x;
			return Y((1 + 2 * x) * y * y * u.v[j] + x * y * y * u.m[j] * h + x * x * (3 - 2 * x) * v.v[j] - x * x * y * v.m[j] * h);
		};
		const L = o.col.map((_, j) => [j, C.l[j], j ? .2 : .42, j ? 2 : 2.4]);
		g.save(); g.beginPath(); g.rect(-1, 0, hx + 1, H); g.clip();
		for (const [j, c, f, lw] of L) {
			if (a.length < 2) { g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); continue; }
			const gr = g.createLinearGradient(0, top, 0, mid); gr.addColorStop(0, lvA(c, f * fa)); gr.addColorStop(1, lvA(c, 0));
			path(j); g.lineTo(X(a[i1].t), mid); g.lineTo(X(a[i0].t), mid); g.closePath(); g.fillStyle = gr; g.fill();
			path(j); g.strokeStyle = c; g.lineWidth = lw; g.stroke();
		}
		g.restore();
		// 旧的往左淡出
		const k = g.createLinearGradient(0, 0, w * .26, 0); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(1, '#000');
		g.globalCompositeOperation = 'destination-in'; g.fillStyle = k; g.fillRect(-PAD, 0, W, H); g.globalCompositeOperation = 'source-over';
		for (const [j, c] of L.slice().reverse()) {
			const y = Math.min(at(j), mid), b = still ? .5 : (Math.sin((t + j * 400) / 520) + 1) / 2;
			if (rv < 1) { const G = g.createRadialGradient(hx, y, 0, hx, y, 26); G.addColorStop(0, lvA(c, .5)); G.addColorStop(1, lvA(c, 0)); g.fillStyle = G; g.fillRect(hx - 26, y - 26, 52, 52); }
			const dot = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(hx, y, r, 0, 7); g.fill(); };
			dot(6 + 3.5 * b, lvA(c, .16 + .1 * (1 - b))); dot(3.6, c); dot(1.4, '#fff');
		}
	};
	// 走一步。返回 0 停了，.5 在屏幕外面，1 平时，2 进场或弹起
	const step = (t, hold) => {
		if (!on) return 0;
		if (!live()) { on = false; return 0; } // 离开这一页就停，回来由 go 重新开始
		if (hold) { last = t; return 1; }
		const dt = Math.min(t - last, 600); last = t;
		if (sh !== s.sh) { p += s.sh - sh; sh = s.sh; }
		const a = s.a, n = a.length;
		if (n) {
			// 播放头：正常 1 倍速；落后了快一点追，快到头了慢下来等，都不跳
			const want = t - lvLag(s), nw = a[n - 1].t;
			if (!p) p = Math.min(want, nw);
			p += Math.max(0, Math.min(dt * Math.max(0, Math.min(2.5, 1 + (want - p) / 800)), (nw - p) * (1 - Math.exp(-dt / 250))));
			if (kind === 'first' && !up) { up = Math.max(t, e0 + T0); max = 0; }
		}
		const mx = goal(), wn = n ? span() : 16e3;
		max = max ? max + (mx - max) * (1 - Math.exp(-dt / 330)) : mx; win = win ? win + (wn - win) * (1 - Math.exp(-dt / 600)) : wn;
		if (!seen) return .5;
		slopes(1 - Math.exp(-(t - drawn) / 140)); drawn = t; paint(t);
		return t - e0 < 1500 || (up && t - up < 900) ? 2 : 1;
	};
	const c = {
		go() {
			if ((!cv && !init()) || !live()) return;
			const t = performance.now();
			if (RM()) { // 减少动态效果：画到最新的一点，不动
				const a = s.a; kind = 'back'; p = a.length ? a[a.length - 1].t : 0; sh = s.sh; win = a.length ? span() : 16e3; max = goal(); slopes(1); return paint(t);
			}
			if (on) return;
			const a = s.a, n = a.length;
			kind = n > 2 ? 'back' : 'first'; up = 0; shown = true; sh = s.sh; last = drawn = t; e0 = t + (pgEnd ? 160 : 0); // 换页滑进来时等它快停了再画
			p = n ? Math.min(a[n - 1].t, Math.max(t - lvLag(s), a[n - 1].t - 3000)) : 0; win = n ? span() : 16e3; max = goal();
			slopes(1); paint(t); on = true;
			if (LVL.rq) { cancelAnimationFrame(LVL.rq); clearTimeout(LVL.rq); LVL.rq = 0; } lvNext(0);
		},
		step,
		st: () => ({ on, kind, p, win, max, n: s.a.length, lag: lvLag(s) }) // 测试看状态用
	};
	LVC.push(c);
	return c;
}
// 回到前台：接着画（离开很久的从进场开始）
addEventListener('visibilitychange', () => { if (!document.hidden) lvGo(); });
