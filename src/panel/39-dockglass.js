/* ---------- 7.1.1 底部快捷栏的玻璃（用户 12/27 看过演示同意，design/dock-1227/）----------
   手指按住浮出一块放大的玻璃，滑到哪里松手就打开哪个，滑到外面松手不打开；鼠标经过就出现，按下变大；键盘 Tab 也跟着。
   玻璃里是同一排按钮的放大版，边缘用位移滤镜折射自己的内容，红绿蓝三层弯得差一点就有彩边；滑得越快弯得越多、拉得越长，按住不动只剩边上一点点，鼠标经过不加滤镜，字才清楚。
   三档：安卓和电脑（Chromium）全有；iPhone、Safari、Firefox 不折射，只放大和拉长；卡的手机（lowfx）、系统里开了「降低透明度」的也不折射。减少动态效果时没有玻璃，只变底色。
   位移图先抹匀再用、边缘那圈高光左上亮中间暗，这两处学自 xenitV1/liquid-glass-skill（MIT，许可证在内部仓库 .claude/skills/liquid-glass-skill/） */
if (window.PointerEvent && $('dock')) {
	const dock = $('dock'), root = document.documentElement, q = (m) => { try { return matchMedia(m).matches; } catch (e) { return false; } };
	const lens = document.createElement('div'); lens.className = 'dkz hidden'; lens.setAttribute('aria-hidden', 'true'); lens.setAttribute('data-nomx', '');
	lens.innerHTML = '<svg width="0" height="0"><filter id="dkfx" filterUnits="userSpaceOnUse" x="0" y="0" width="90" height="76" color-interpolation-filters="sRGB"><feImage x="0" y="0" width="90" height="76" preserveAspectRatio="none" result="m"/>'
		+ ['1 0 0 0 0 0 0 0 0 0 0 0 0 0 0', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0'].map((c, i) => `<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" values="${c} 0 0 0 1 0" result="c${i}"/>`).join('')
		+ '<feBlend in="c0" in2="c1" mode="screen" result="rg"/><feBlend in="rg" in2="c2" mode="screen" result="f"/><feColorMatrix in="m" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0" result="k"/><feGaussianBlur in="f" stdDeviation=".75" result="bf"/><feComposite in="bf" in2="k" operator="in" result="e"/><feMerge><feMergeNode in="f"/><feMergeNode in="e"/></feMerge></filter></svg>'
		+ '<div class="dkf"><div class="dkr"></div></div><div class="dks"></div>';
	dock.appendChild(lens);
	const Z = lens.querySelector('.dkf'), R = lens.querySelector('.dkr'), fx = lens.querySelector('filter'), fi = fx.querySelector('feImage'), dm = [...fx.querySelectorAll('feDisplacementMap')], bl = fx.querySelector('feGaussianBlur');
	// 折射只给 Chromium（iPhone 上的 Chrome 也是 Safari 内核，不算）
	const chr = /Chrome\/\d+/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|Firefox/.test(navigator.userAgent);
	const bend = () => chr && !root.classList.contains('lowfx') && !q('(prefers-reduced-transparency:reduce)');
	const btns = () => [...dock.children].filter((b) => b.dataset.d && !b.classList.contains('hidden'));
	let B = [], N = 1, W = 0, H = 0, bw = 0, map = '', dirty = true;
	const cx = (i) => 6 + bw * (i + .5), near = (x) => Math.max(0, Math.min(N - 1, Math.floor((x - 6) / bw)));
	// 位移图：中间不动，越靠边往里弯得越多。做一次一直用，大小变了由 feImage 拉伸
	const mkMap = () => {
		const w = 92, h = 76, bz = 17, k = 2, c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
		const g = c.getContext('2d'), im = g.createImageData(w * k, h * k), r = h / 2;
		for (let y = 0; y < h * k; y++) for (let x = 0; x < w * k; x++) {
			const X = (x + .5) / k - w / 2, Y = (y + .5) / k - h / 2, ax = Math.abs(X) - (w / 2 - r), ay = Math.abs(Y) - (h / 2 - r), mx = Math.max(ax, 0), my = Math.max(ay, 0), L = Math.hypot(mx, my), d = L + Math.min(Math.max(ax, ay), 0) - r;
			let nx = 0, ny = 0; if (L > 0) { nx = mx / L * Math.sign(X); ny = my / L * Math.sign(Y); } else if (ay > ax) ny = Math.sign(Y); else nx = Math.sign(X);
			const t = Math.max(0, Math.min(1, 1 + d / bz)), m = Math.pow(t, 2.3) * .86, i = (y * w * k + x) * 4;
			im.data[i] = 127.5 - nx * m * 127; im.data[i + 1] = 127.5 - ny * m * 127; im.data[i + 2] = 255 * Math.min(1, t * 2.6); im.data[i + 3] = 255;
		}
		g.putImageData(im, 0, 0);
		// 抹匀：圆头转弯的地方方向变得太急，直接用会挤出一个深色的结
		const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const p = o.getContext('2d'); p.fillStyle = '#808000'; p.fillRect(0, 0, o.width, o.height); if ('filter' in p) p.filter = `blur(${1.6 * k}px)`;
		p.drawImage(c, -4, -4, c.width + 8, c.height + 8); p.filter = 'none'; return o.toDataURL();
	};
	const size = () => {
		B = btns(); N = B.length || 1; W = dock.offsetWidth; H = dock.offsetHeight; bw = (W - 12) / N;
		if (dirty) { dirty = false; R.innerHTML = B.map((b) => `<span class="b${b.classList.contains('run') ? ' run' : ''}">${b.innerHTML.replace(/ id="[^"]*"/g, '')}</span>`).join(''); }
		R.style.width = W + 'px'; R.style.height = H + 'px'; if (!map && bend()) { map = mkMap(); fi.setAttribute('href', map); }
	};
	/* 弹簧：x 位置、w h 大小、p 按住多少、o 露出来多少、f 滑得多快 */
	const s = { x: 0, vx: 0, w: 0, vw: 0, h: 0, vh: 0, p: 0, vp: 0, o: 0, f: 0 }; let T = { x: 0, p: 0, o: 0 }, last = 0, raf = 0, mode = '', px = 0, hit = -1, bye = 0, full = false;
	const sp = (k, to, K, C, dt) => { const v = 'v' + k; s[v] += (-K * (s[k] - to) - C * s[v]) * dt; s[k] += s[v] * dt; };
	const paint = () => {
		const w = Math.max(20, s.w), h = Math.max(20, s.h), e = 1 + 1.5 * Math.max(0, s.p), xx = Math.max(w / 2 - e, Math.min(W - w / 2 + e, s.x)), p = Math.max(0, Math.min(1.15, s.p)), m = 1 + .05 * Math.min(1, s.o) + .15 * p, st = lens.style;
		st.opacity = s.o.toFixed(3); st.width = w.toFixed(1) + 'px'; st.height = h.toFixed(1) + 'px'; st.borderRadius = (Math.min(w, h) / 2).toFixed(1) + 'px'; st.transform = `translate(${(xx - w / 2).toFixed(2)}px,${((H - h) / 2).toFixed(2)}px)`;
		R.style.transform = `translate(${(w / 2 - xx * m).toFixed(2)}px,${(h / 2 - H / 2 * m).toFixed(2)}px) scale(${m.toFixed(4)})`;
		if (full) {
			for (const x of [fx, fi]) { x.setAttribute('width', w.toFixed(1)); x.setAttribute('height', h.toFixed(1)); }
			const S = (8 * p + 36 * s.f * Math.min(1, .4 + p)) * Math.min(1, s.o), F = S > 1.5 ? 'url(#dkfx)' : 'none'; if (Z.style.filter !== F) Z.style.filter = F;
			bl.setAttribute('stdDeviation', Math.min(.75, S * .03).toFixed(2)); dm.forEach((d, i) => d.setAttribute('scale', (S * (1 + i * .1)).toFixed(1)));
		} else if (Z.style.filter) Z.style.filter = '';
		dock.style.transform = p > .002 ? `translateX(calc(-50% + ${(mode === 'drag' ? (px - W / 2) / W * 3 * p : 0).toFixed(2)}px)) scale(${(1 + .022 * p).toFixed(4)})` : '';
	};
	const off = () => { s.o = s.p = s.vp = s.vx = s.f = 0; mode = ''; hit = -1; T.o = T.p = 0; clearTimeout(bye); paint(); lens.classList.add('hidden'); R.innerHTML = ''; dirty = true; };
	const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
	function step(t) {
		raf = 0; if (lens.classList.contains('hidden')) return;
		if (!dock.offsetWidth || root.classList.contains('kbon')) return off(); // 快捷栏藏起来了（对话页、原版后台、键盘）：玻璃一起收
		const n = 4, d = Math.min(.034, (t - last) / 1000 || .016) / n, drag = mode === 'drag'; last = t;
		for (let i = 0; i < n; i++) {
			sp('x', T.x, drag ? 620 : 360, drag ? 34 : 27, d); sp('p', T.p, 300, 24, d); const f = Math.min(1, Math.abs(s.vx) / 1100), g = Math.min(1, Math.abs(s.vx) / 900);
			sp('w', bw * (1 + .3 * s.p + .55 * f), 380, 24, d); sp('h', (H - 10 + 22 * s.p) * (1 - .17 * f), 380, 22, d); s.f += (g - s.f) * Math.min(1, d * (g > s.f ? 22 : 7)); s.o += (T.o - s.o) * Math.min(1, d * (T.o ? 26 : 11));
		}
		if (!T.o && s.o < .012 && Math.abs(s.p) < .02) return off();
		paint(); if (drag || !T.o || Math.abs(s.vx) > 1 || Math.abs(s.vw) > 1 || Math.abs(s.vh) > 1 || Math.abs(s.vp) > .01 || s.f > .01 || Math.abs(s.o - T.o) > .004 || Math.abs(s.x - T.x) > .2) kick();
	}
	const wake = (x) => { if (lens.classList.contains('hidden')) { full = bend(); lens.classList.remove('hidden'); size(); x = x(); s.x = x; s.vx = 0; s.w = bw * .72; s.h = (H - 10) * .72; s.vw = s.vh = 0; } if (!raf) last = performance.now(); kick(); };
	const lim = (x) => { const a = cx(0) - 4, b = cx(N - 1) + 4; return x < a ? a - (a - x) * .12 : x > b ? b + (x - b) * .12 : x; };
	const hover = (x) => { if (mode === 'drag' || RM()) return; clearTimeout(bye); if (lens.classList.contains('hidden')) size(); mode = 'hover'; const c = cx(near(x)); T = { x: c + (x - c) * .22, p: 0, o: 1 }; wake(() => c); };
	const leave = () => { if (mode === 'drag') return; mode = ''; hit = -1; T.p = T.o = 0; if (!lens.classList.contains('hidden')) kick(); };
	const down = (x) => { clearTimeout(bye); size(); mode = 'drag'; px = x; hit = near(x); if (RM()) return; T = { x: lim(x), p: 1, o: 1 }; wake(() => cx(hit)); };
	const move = (x, out) => { px = x; const i = near(x); if (i !== hit) { hit = i; if (!out && !RM()) try { navigator.vibrate && navigator.vibrate(4); } catch (e) {} } if (RM()) return; T.x = lim(x); T.p = out ? 0 : 1; T.o = out ? 0 : 1; kick(); };
	const up = (out, stay) => { const i = hit; mode = ''; T.p = 0; hit = -1; if (out) { T.o = 0; if (!lens.classList.contains('hidden')) kick(); return null; } if (!RM()) { T.x = cx(i); if (stay) mode = 'hover'; else bye = setTimeout(leave, 260); kick(); } return B[i]; };
	/* 手指和鼠标。松手由这里打开（滑过去的，浏览器不会给那个按钮发点击），随后浏览器自己发的那次点击吞掉，不会打开两次；键盘、读屏、脚本点的照旧走 32-home.js 的 onclick */
	let id = null, upAt = -1e9; const at = (e) => (e.clientX - dock.getBoundingClientRect().left) * (W ? W / dock.getBoundingClientRect().width : 1);
	const far = (e) => { const r = dock.getBoundingClientRect(); return e.clientY < r.top - 70 || e.clientY > r.bottom + 60; };
	dock.addEventListener('pointerdown', (e) => { if (e.button || id != null) return; id = e.pointerId; try { dock.setPointerCapture(id); } catch (x) {} W = dock.offsetWidth; down(at(e)); });
	dock.addEventListener('pointermove', (e) => { if (id === e.pointerId) move(at(e), far(e)); else if (e.pointerType === 'mouse' && id == null) { W = dock.offsetWidth; hover(at(e)); } });
	const end = (e, no) => {
		if (id !== e.pointerId) return; id = null; const r = dock.getBoundingClientRect(), inn = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom, ms = e.pointerType === 'mouse';
		const dbl = LQ.shut && performance.now() - LQ.shut < 350 && Math.abs(e.clientX - LQ.cx) < 28 && Math.abs(e.clientY - LQ.cy) < 28; // 关弹窗时连点的第二下落在快捷栏上：不算（39-liquid.js 拦的是浏览器自己发的点击，这里是自己调的，要自己拦）
		const b = up(no || dbl || far(e), ms && inn); if (ms && !inn) leave(); if (!no) upAt = performance.now(); if (b) { LQ.tap = { el: b, t: performance.now(), m: null }; b.click(); upAt = performance.now(); } /* 弹窗从松手的那个按钮长出来，不是按下的那个；点完再记一次：慢的手机打开弹窗可能就要半秒多 */
	};
	dock.addEventListener('pointerup', (e) => end(e)); dock.addEventListener('pointercancel', (e) => end(e, true)); dock.addEventListener('lostpointercapture', (e) => end(e, true));
	dock.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && id == null) leave(); });
	dock.addEventListener('click', (e) => { if (e.isTrusted && e.detail > 0 && performance.now() - upAt < 700) { e.stopPropagation(); e.preventDefault(); } }, true);
	dock.addEventListener('contextmenu', (e) => { if (id != null || e.pointerType === 'touch') e.preventDefault(); }); // 按久了不弹系统菜单
	dock.addEventListener('focusin', (e) => { const i = btns().indexOf(e.target.closest('[data-d]')); let v = false; try { v = e.target.matches(':focus-visible'); } catch (x) {} if (i >= 0 && v && !mode) { size(); hover(cx(i)); } });
	dock.addEventListener('focusout', () => { if (mode === 'hover') leave(); });
	// 按钮换了、「规则模式」的字变了、转圈开始了：玻璃里那份跟着变
	const mo = new MutationObserver(() => { dirty = true; if (!lens.classList.contains('hidden')) { size(); kick(); } });
	[...dock.children].forEach((b) => { if (b.dataset.d) mo.observe(b, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true }); });
	const hide = () => { if (!lens.classList.contains('hidden') && (!dock.offsetWidth || root.classList.contains('kbon'))) off(); };
	const mh = new MutationObserver(hide); mh.observe(document.body, { attributes: true, attributeFilter: ['class'] }); mh.observe(root, { attributes: true, attributeFilter: ['class'] });
	addEventListener('resize', () => { if (!lens.classList.contains('hidden')) off(); });
	window.__dk = () => ({ on: !lens.classList.contains('hidden'), o: s.o, p: s.p, x: s.x, w: s.w, h: s.h, f: s.f, full, fx: Z.style.filter }); // 测试看状态用
}
