/* ---------------- 7.1.1 第 36 项：液态弹窗（用户 12/26 05:05「可以了，就这样」；演示在内部仓库 design/popup-1226/弹窗-液态版.html）----------------
   所有 modal() 都走这里：点哪里就从哪里长出来，关的时候缩回去；手机和电脑都是居中的圆角卡片。
   大小用 clip-path 切、位置用 transform 走，不改宽高；动画结束就全部去掉，跟没动过一样（里面的代码不用知道）。
   真手机上试出来的规矩：动画中间不加减图层、不改 z-index；不做实时模糊，后面只压暗；换内容不要淡入淡出到发白 */
const LQ = { tap: null, box: null, shut: 0, tt: 0, cx: 0, cy: 0 };
addEventListener('pointerdown', (e) => {
	const t = e.target && e.target.closest ? e.target : null; if (!t) return;
	const el = t.closest('button,a,[role=button],label,.file,.mact') || t;
	LQ.tap = { el, t: performance.now(), m: el.closest('.modal') };
}, true);
// 关弹窗那一下点快了连着两下：第二下不能点到后面那一行（后面可能是「重启路由器」）
addEventListener('click', (e) => {
	if (e.isTrusted && LQ.shut && performance.now() - LQ.shut < 350 && Math.abs(e.clientX - LQ.cx) < 28 && Math.abs(e.clientY - LQ.cy) < 28 && (e.clientX || e.clientY)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
	LQ.lx = e.clientX; LQ.ly = e.clientY;
}, true);
// 弹簧走到哪：f 快慢（秒），z 越小冲得越多。回 [0–1 的一串]，每 16 毫秒一格
function lqSpring(f, z, ms) {
	const k = (6.283 / f) ** 2, c = 2 * z * 6.283 / f, n = Math.round(ms / 16), o = [0]; let x = 0, v = 0;
	for (let i = 1; i <= n; i++) { for (let j = 0; j < 8; j++) { v += (k * (1 - x) - c * v) * .002; x += v * .002; } o.push(x); }
	o[n] = 1; return o;
}
// 从 a 到 b 一路的样子，写成相对 base（盒子现在的位置）的 transform + clip-path。盒子只能切小、不能撑大，所以宽高最多到盒子自己
function lqFrames(a, b, ra, rb, s, base) {
	const mix = (x, y, p) => x + (y - x) * p;
	return s.map((p) => {
		const q = Math.min(1, Math.max(0, p)), w = Math.min(base.width, mix(a.width, b.width, q)), h = Math.min(base.height, mix(a.height, b.height, q));
		const x = mix(a.left + a.width / 2, b.left + b.width / 2, p) - w / 2, y = mix(a.top + a.height / 2, b.top + b.height / 2, p) - h / 2;
		return { transform: `translate(${(x - base.left).toFixed(1)}px,${(y - base.top).toFixed(1)}px)`, clipPath: `inset(0px ${(base.width - w).toFixed(1)}px ${(base.height - h).toFixed(1)}px 0px round ${mix(ra, rb, q).toFixed(1)}px)` };
	});
}
const lqOk = (b) => !!(b && b.animate && !RM() && !document.hidden && window.CSS && CSS.supports && CSS.supports('clip-path', 'inset(0 round 1px)'));
const lqRect = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });
const lqSee = (r) => r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
// 里面的内容淡入淡出（卡片底色一直是实心的，不会整张发白闪一下）
const lqKids = (b, kf, o) => { try { [...b.children].slice(0, 24).forEach((c) => c.animate(kf, o)); } catch (e) {} };
// 写明了从哪一行长出来的（列表会重画，每次现找）
const lqSrc = (m) => { try { return (m._from && m._from()) || null; } catch (e) { return null; } };
// 图标、名字从那一行直接长到标题的位置：[行里的, 弹窗里的]，字按字号比例缩。rev = 关的时候长回去
function lqShare(m, src, R0, Bx, s, ms, rev) {
	const b = m.firstElementChild; Bx = b.getBoundingClientRect(); (m._share || []).forEach(([p, q]) => {
		const f = src.querySelector(p), e = b.querySelector(q); if (!f || !e || !e.animate) return; const y = f.getBoundingClientRect(), x = e.getBoundingClientRect(); if (!y.width || !x.width) return;
		const k = f.children.length && f.querySelector('svg') && !f.textContent.trim() || f.classList.contains('img') ? y.height / x.height : parseFloat(getComputedStyle(f).fontSize) / parseFloat(getComputedStyle(e).fontSize), dx = y.left - R0.left - (x.left - Bx.left), dy = y.top - R0.top - (x.top - Bx.top) + (y.height - x.height * k) / 2;
		e.style.transformOrigin = '0 0'; e.animate(s.map((v) => { const p1 = rev ? 1 - v : v; return { transform: `translate(${(dx * (1 - p1)).toFixed(1)}px,${(dy * (1 - p1)).toFixed(1)}px) scale(${(k + (1 - k) * p1).toFixed(4)})` }; }), { duration: ms, easing: 'linear', fill: rev ? 'forwards' : 'backwards' });
	});
}
// 从哪长出来：刚点的那一行 / 按钮；点了上一个弹窗里的按钮、那个弹窗正在关，就从它变过来；自己弹出来的从顶上落下来
function lqFrom(m) {
	const t = LQ.tap, now = performance.now(), F = lqSrc(m);
	if (F) { const r = F.getBoundingClientRect(); if (lqSee(r)) return { r: lqRect(r), el: F, rad: Math.min(parseFloat(getComputedStyle(F).borderTopLeftRadius) || 0, r.height / 2) }; }
	if (t && now - t.t < 4000 && !(m.classList.contains('compact') && !t.m)) {
		if (t.m && (!t.m.isConnected || t.m.classList.contains('closing'))) { if (LQ.box && now - LQ.shut < 1500) return { r: LQ.box, el: null, rad: 30, old: 1 }; }
		else if (t.el.isConnected) { const r = t.el.getBoundingClientRect(); if (lqSee(r)) return { r: lqRect(r), el: t.el, rad: Math.min(parseFloat(getComputedStyle(t.el).borderTopLeftRadius) || 0, r.height / 2) }; }
	}
	return { r: { left: innerWidth / 2 - 80, top: -56, width: 160, height: 46 }, el: null, rad: 23, top: 1 };
}
function lqOpen(m) {
	const b = m.firstElementChild; m.classList.add('lq');
	const go = !!document.querySelector('.modal.lq.closing'); if (go) m.classList.add('lqs'); // 接着开的：后面已经是暗的，不再暗一次
	if (!lqOk(b)) return;
	const f = m._lq = lqFrom(m), B = lqRect(b.getBoundingClientRect()); if (!B.width || !B.height) return;
	if (go) document.querySelectorAll('.modal.lq.closing').forEach((x) => { x.classList.add('lqf'); if (x.firstElementChild) x.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }); });
	const D = 520; m.classList.add('lqgo');
	const sp = lqSpring(.4, .8, D); b._lqa = b.animate(lqFrames(f.r, B, f.rad, 30, sp, B), { duration: D, easing: 'linear', fill: 'backwards' });
	const shr = m._share && f.el && f.el === lqSrc(m); if (shr) lqShare(m, f.el, f.r, B, sp, D);
	lqKids(shr ? { children: $$('.lqh>.btn,.lqb,.lqft,[data-lqs]', b) } : b, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: .15 }, { offset: 1 }], { duration: 300, easing: 'ease-out', fill: 'backwards' });
	if (f.el) try { m._lqh = f.el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' }); } catch (e) {}
	b._lqa.onfinish = b._lqa.oncancel = () => m.classList.remove('lqgo');
	lqDrop(b);
}
// 最下面并排的两个按钮：像水珠一样从连着到分开
function lqDrop(b) {
	const g = b.querySelector(':scope>.btngrid:last-child,:scope>.cfoot>.btngrid:last-child'); if (!g || g.children.length !== 2) return;
	const [x, y] = g.children, R = x.getBoundingClientRect(), Q = y.getBoundingClientRect(), gap = Q.left - R.right; if (gap < 2 || gap > 30 || Math.abs(R.top - Q.top) > 4) return;
	const H = R.height / 2, s = lqSpring(.5, .5, 620);
	const mk = (d) => s.map((p) => { const r = (3 + (H - 3) * Math.min(1, Math.max(0, p))).toFixed(1), h = H.toFixed(1); return { transform: `translateX(${(d * gap / 2 * (1 - p)).toFixed(2)}px)`, borderRadius: d > 0 ? `${h}px ${r}px ${r}px ${h}px` : `${r}px ${h}px ${h}px ${r}px` }; });
	const o = { duration: 620, delay: 140, easing: 'linear', fill: 'backwards' }; x.animate(mk(1), o); y.animate(mk(-1), o);
}
// 关：从现在看到的样子缩回原来那里；紧接着出了提示的收进提示胶囊里；原来那一行已经不在的原地缩小淡掉
function lqClose(m) {
	const b = m.firstElementChild; LQ.shut = performance.now(); LQ.cx = LQ.lx || 0; LQ.cy = LQ.ly || 0;
	if (!m.classList.contains('lq')) return;
	if (!lqOk(b)) return lqGone(m);
	// 半路就关：现在露出来多大，就从多大开始
	const A = lqRect(b.getBoundingClientRect()), c = b._lqa && b._lqa.playState === 'running' ? /inset\(\S+ ([\d.]+)px ([\d.]+)px/.exec(getComputedStyle(b).clipPath) : null;
	if (c) { A.width -= +c[1]; A.height -= +c[2]; }
	LQ.box = A; const at = LQ.shut;
	requestAnimationFrame(() => {
		if (!m.isConnected || m.classList.contains('lqf')) return; // 紧接着开了别的弹窗：这个已经在淡掉
		b.classList.remove('drag', 'back'); if (b._lqa) b._lqa.cancel(); if (b._lqg) b._lqg.cancel(); b.style.transition = 'none'; b.style.transform = '';
		const B = lqRect(b.getBoundingClientRect()), f = m._lq || {}, t = $('toast'); let G = null, R = f.rad || 24, fade = false;
		if (LQ.tt >= at - 20 && !t.classList.contains('hidden')) { G = lqRect(t.getBoundingClientRect()); R = 23; t.classList.add('lqt'); fade = true; }
		else if ((f.el && f.el.isConnected || (f.el = lqSrc(m))) && lqSee(f.el.getBoundingClientRect())) G = lqRect(f.el.getBoundingClientRect());
		else if (f.top) G = f.r;
		if (!G) { G = { left: A.left + A.width * .06, top: A.top + A.height * .06, width: A.width * .88, height: A.height * .88 }; R = 30; fade = true; }
		const fr = lqFrames(A, G, 30, R, lqSpring(.28, 1, 256), B); fr.forEach((x, i) => { const p = i / (fr.length - 1); x.opacity = fade ? (p < .5 ? 1 : (2 - 2 * p).toFixed(2)) : p < .7 ? 1 : ((1 - p) / .3).toFixed(2); });
		b.animate(fr, { duration: 256, easing: 'linear', fill: 'forwards' });
		const shr = m._share && G && !fade && !m._pop && f.el === lqSrc(m); if (shr) lqShare(m, f.el, G, B, lqSpring(.28, 1, 256), 256, 1);
		lqKids(shr ? { children: $$('.lqh>.btn,.lqb,.lqft,[data-lqs]', b) } : b, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-out', fill: 'forwards' });
		// 原来那一行在缩到位时淡回来
		if (m._lqh) { m._lqh.cancel(); m._lqh = null; if (f.el && f.el.isConnected) f.el.animate([{ opacity: 0 }, { opacity: 0, offset: .65 }, { offset: 1 }], { duration: 300 }); }
	});
}
// 弹窗没了（包括直接 remove 的）：点的那一行一定要显示回来
function lqGone(m) { if (m._lqh) { m._lqh.cancel(); m._lqh = null; } }
/* 弹窗里的内容变高变矮（后读到的、展开收起的）：从原来那么高平滑到新的高度，不跳 */
function lqGrow(b) {
	if (!window.ResizeObserver) return; let t0 = b.offsetTop, h0 = b.offsetHeight;
	const ro = new ResizeObserver(() => {
		const m = b.parentElement; if (!b.isConnected || !m || m.classList.contains('closing')) return ro.disconnect();
		const h = b.offsetHeight, t = b.offsetTop, d = h - h0, y = t0 - t; h0 = h; t0 = t;
		// 里面那一块自己正在平滑变高（39-motion.js mxHeight）：卡片跟着它走就行，再叠一层会来回跳
		if (b._push || Math.abs(d) < 6 || (b.getAnimations && b.getAnimations({ subtree: true }).some((x) => x.playState === 'running' && x.effect && x.effect.target !== b && !x.effect.pseudoElement && x.effect.getKeyframes().some((k) => 'height' in k))) || !lqOk(b) || b.classList.contains('drag') || document.documentElement.classList.contains('kbon')) return;
		if (m.classList.contains('lqgo')) { // 还在长出来：改成长到新的大小，从现在的样子接着走
			const A = lqRect(b.getBoundingClientRect()), c = /inset\(\S+ ([\d.]+)px ([\d.]+)px/.exec(getComputedStyle(b).clipPath); if (c) { A.width -= +c[1]; A.height -= +c[2]; }
			const o = b._lqa; if (o) { o.onfinish = o.oncancel = null; o.cancel(); } const B = lqRect(b.getBoundingClientRect());
			b._lqa = b.animate(lqFrames(A, B, 30, 30, lqSpring(.36, .9, 380), B), { duration: 380, easing: 'linear' }); b._lqa.onfinish = b._lqa.oncancel = () => m.classList.remove('lqgo'); return;
		}
		if (b._lqg) b._lqg.cancel();
		b._lqg = b.animate(lqSpring(.36, .92, 340).map((p) => ({ transform: `translateY(${(y * (1 - p)).toFixed(1)}px)`, clipPath: `inset(-50px -50px ${d > 0 ? (d * (1 - p)).toFixed(1) : -50}px -50px round 30px)` })), { duration: 340, easing: 'linear' });
	}); ro.observe(b);
}
// 弹窗里输入过内容的：点外面、往下拖、返回键都不关（搜索框不算）
addEventListener('input', (e) => {
	const t = e.target, m = e.isTrusted && t.closest && t.closest('.modal'); if (!m || !/^(INPUT|TEXTAREA)$/.test(t.tagName) || /^(checkbox|radio|range|file|search)$/.test(t.type) || /搜索/.test(t.placeholder || '')) return;
	m.dataset.typed = '1';
}, true);
function lqNudge(m) { const b = m.firstElementChild; if (lqOk(b)) b.animate(lqSpring(.34, .3, 420).map((p) => ({ transform: `translateY(${(9 * (1 - p)).toFixed(1)}px)` })), { duration: 420, easing: 'linear' }); }
