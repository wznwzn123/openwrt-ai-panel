// 测试加速模式（用户 12/02 22:5x 定）：动画都变成 1 毫秒，代码走的还是平时那条（不是「减少动态效果」那条）。
// 1 秒以下的 page.waitForTimeout(ms) 改成「动画停了、马上到点的定时器跑完了、请求都回来了，再等 2 帧」，最长还是 ms，不会比原来等得短到不该短。
// 1 秒以上的不动（等的是面板自己的定时器）。
// 关掉：PANEL_REAL=1（发正式版前用真动画再跑一遍全套）；查动画本身的测试（REAL 名单）一直用真动画。
const path = require('path');
const REAL = new Set(['toast', 'apps', 'liquid', 'lqsheet', 'hotui', 'menu', 'motion', 'motion-audit', 'rip-shots', 'smallfix', 'side', 'motion711']);
const me = path.basename(process.argv[1] || '', '.js');
const ON = process.env.PANEL_REAL !== '1' && !REAL.has(me);
// 用了 Playwright 假时钟（page.clock）的测试：定时器归假时钟管，不再包 setTimeout（两边一起包会无限递归）
let CLK = false;
try { CLK = /\.clock\./.test(require('fs').readFileSync(process.argv[1], 'utf8')); } catch (e) {}

// 注入到每个页面（含 iframe），在页面自己的脚本之前跑
const INIT = `(() => {
	if (window.__tfast) return; window.__tfast = 1;
	const css = '*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition-duration:1ms!important;transition-delay:0s!important}';
	try { const sh = new CSSStyleSheet(); sh.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; }
	catch (e) { const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); }; document.documentElement ? add() : document.addEventListener('DOMContentLoaded', add); }
	const oa = Element.prototype.animate;
	Element.prototype.animate = function (k, o) {
		if (typeof o === 'number') o = 1;
		else if (o && typeof o === 'object' && o.iterations !== Infinity) o = Object.assign({}, o, { duration: 1, delay: 0, endDelay: 0 });
		return oa.call(this, k, o);
	};
	// 记下还没到点的定时器（到点时间）和还没回来的请求
	const T = new Map(), st = window.setTimeout, ct = window.clearTimeout;
	if (!${CLK}) window.setTimeout = function (fn, d, ...a) {
		if (typeof fn !== 'function' || fn.name === 'lvTick') return st.call(window, fn, d, ...a); // 首页的曲线一直在走（42-live.js），不算在忙，不然每次都等满
		const h = st.call(window, function () { T.delete(h); return fn.apply(this, a); }, d);
		T.set(h, performance.now() + (+d || 0)); return h;
	};
	if (!${CLK}) window.clearTimeout = function (h) { T.delete(h); return ct.call(window, h); };
	// setInterval 也记下一次到点的时间（停在页面上的自动刷新这类）
	const I = new Map(), si = window.setInterval, ci = window.clearInterval;
	if (!${CLK}) window.setInterval = function (fn, d, ...a) {
		if (typeof fn !== 'function') return si.call(window, fn, d, ...a);
		const per = Math.max(+d || 0, 4), h = si.call(window, function () { const x = I.get(h); if (x) x.next = performance.now() + per; return fn.apply(this, a); }, d);
		I.set(h, { next: performance.now() + per }); return h;
	};
	if (!${CLK}) window.clearInterval = function (h) { I.delete(h); return ci.call(window, h); };
	// 用 requestAnimationFrame 一帧一帧画的（数字滚这类，不是 CSS 动画，加速不到）：还有没跑的就算在忙，等它画完
	const R = new Set(), orf = window.requestAnimationFrame, ocf = window.cancelAnimationFrame;
	if (!${CLK}) {
		window.requestAnimationFrame = function (cb) { if (cb.name === 'lvFrame') return orf.call(window, cb); const id = orf.call(window, (t) => { R.delete(id); return cb(t); }); R.add(id); return id; };
		window.cancelAnimationFrame = function (id) { R.delete(id); return ocf.call(window, id); };
	}
	let fly = 0;
	const of = window.fetch;
	if (of) window.fetch = function (...a) { fly++; let p; try { p = of.apply(this, a); } catch (e) { fly--; throw e; } return p.finally(() => { fly--; }); };
	const os = XMLHttpRequest.prototype.send;
	XMLHttpRequest.prototype.send = function (...a) { fly++; this.addEventListener('loadend', () => { fly--; }, { once: true }); try { return os.apply(this, a); } catch (e) { fly--; throw e; } };
	// 到 dl（performance.now 的时刻）为止还有事要做吗
	window.__tbusy = (dl) => {
		if (fly > 0 || R.size > 0) return true;
		for (const t of T.values()) if (t <= dl) return true;
		for (const x of I.values()) if (x.next <= dl) return true;
		for (const an of document.getAnimations()) {
			if (an.playState !== 'running') continue;
			const et = an.effect && an.effect.getComputedTiming ? an.effect.getComputedTiming().endTime : Infinity;
			if (isFinite(et)) return true;
		}
		for (const f of document.querySelectorAll('iframe')) {
			try { const w = f.contentWindow; if (!w) continue; if (w.document.readyState !== 'complete') return true; if (w.__tbusy && w.__tbusy(dl - performance.now() + w.performance.now())) return true; } catch (e) {}
		}
		return false;
	};
	window.__tsettle = (ms) => new Promise((res) => {
		const t0 = performance.now(), dl = t0 + ms;
		// 页面在后台时 requestAnimationFrame 不跑：50 毫秒兜底，不会卡住
		const raf = (f) => { let d = 0; const g = () => { if (!d) { d = 1; f(); } }; orf.call(window, g); st.call(window, g, 50); };
		const step = () => {
			if (performance.now() >= dl) return res('full');
			if (!window.__tbusy(dl)) return raf(() => raf(() => res('early')));
			st.call(window, step, 16);
		};
		step();
	});
})();`;

const done = new WeakSet();
async function ctx(c) {
	if (!ON || !c || done.has(c)) return c;
	done.add(c);
	try { await c.addInitScript(INIT); } catch (e) {}
	for (const p of c.pages()) page(p);
	c.on('page', page);
	return c;
}
function page(p) {
	// 假时钟的测试：面板的定时器看不到，等待照原样（只留动画加速）
	if (!ON || CLK || !p || p.__tfastW) return p;
	p.__tfastW = 1;
	const ow = p.waitForTimeout.bind(p);
	p.waitForTimeout = async (ms) => {
		if (!(ms > 0) || ms > 1000) return ow(ms);
		const t0 = Date.now();
		try {
			const r = await p.evaluate((m) => (window.__tsettle ? window.__tsettle(m) : 'none'), ms);
			if (r === 'none') return ow(ms);
		} catch (e) {
			const left = ms - (Date.now() - t0);
			if (left > 0) await ow(left);
		}
	};
	return p;
}
// 长等待（1 秒以上）想提前结束时显式用它：settle(page, 4000)。条件和上面一样（动画、到点的定时器和自动刷新、请求），最长 ms
// 真动画模式、假时钟的测试里就是原样等 ms
async function settle(p, ms) {
	if (!ON || CLK) return p.waitForTimeout(ms);
	const t0 = Date.now();
	try { const r = await p.evaluate((m) => (window.__tsettle ? window.__tsettle(m) : 'none'), ms); if (r === 'none') await new Promise((z) => setTimeout(z, ms)); }
	catch (e) { const left = ms - (Date.now() - t0); if (left > 0) await new Promise((z) => setTimeout(z, left)); }
}
module.exports = { ON, CLK, ctx, page, settle, INIT };
