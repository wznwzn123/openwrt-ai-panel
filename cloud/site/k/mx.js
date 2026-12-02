// 官网共用动效（12/02 用户勾的，照面板 design/motion-1202 的最低标准）：
// 跟手波纹、列表变化的过渡（留下的滑过去、变了的字旧的淡出新的淡入、新的淡入、没了的压在下面淡出、高度平滑）、
// 一段内容高度平滑展开收起、弹窗关的时候缩小淡出、页面进场。减少动态效果（系统设置或 data-motion="off"）时都不动
(() => {
	if (window.SMX) return;
	const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
	const EZ = 'cubic-bezier(.2,.7,.3,1)';
	const rect = (e) => e.getBoundingClientRect();
	const can = (e) => e && e.animate && !RM();
	const fadeIn = (e, i = 0, d0 = 0) => e.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: d0 + Math.min(i, 8) * 25, easing: 'ease-out', fill: 'backwards' });
	// 复制一份旧的放在原来的位置（不能点、读屏不读），淡出后删掉
	const ghost = (src, host, left, top, w, h, kf, dur) => {
		const g = src.cloneNode(true);
		g.removeAttribute('id'); g.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
		g.setAttribute('aria-hidden', 'true'); g.inert = true;
		Object.assign(g.style, { position: 'absolute', left: left + 'px', top: top + 'px', width: w + 'px', height: h == null ? '' : h + 'px', margin: '0', pointerEvents: 'none', zIndex: '-1', animation: 'none', boxSizing: 'border-box' });
		host.appendChild(g);
		g.animate(kf, { duration: dur, easing: 'ease-out', fill: 'forwards' }).onfinish = () => g.remove();
		return g;
	};
	const leaves = (e) => [...e.querySelectorAll('*')].filter((x) => !x.children.length && x.textContent.trim() && !x.closest('svg'));
	const numOf = (t) => { const m = /^(\D*?)(\d+)(\D*)$/.exec(t); return m ? { p: m[1], v: +m[2], s: m[3] } : null; };
	// 一个元素的字换掉：都是数字就滚过去（0.6 秒），不然旧字往上淡出、新字从下面淡入
	function text(el, v) {
		v = String(v);
		if (!el) return;
		const old = el.textContent;
		if (old === v) return;
		if (!can(el) || !old.trim() || !el.isConnected || !el.offsetParent) { el.textContent = v; return; }
		const a = numOf(old.trim()), b = numOf(v.trim());
		if (a && b && a.p === b.p && a.s === b.s) {
			const t0 = performance.now();
			const f = (t) => { const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 3); el.textContent = b.p + Math.round(a.v + (b.v - a.v) * e) + b.s; if (k < 1) requestAnimationFrame(f); else el.textContent = v; };
			return requestAnimationFrame(f);
		}
		const r = rect(el), host = el.offsetParent, hr = rect(host);
		if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
		const g = ghost(el, host, r.left - hr.left + host.scrollLeft - host.clientLeft, r.top - hr.top + host.scrollTop - host.clientTop, r.width, r.height, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-5px)' }], 160);
		g.style.zIndex = '1'; g.style.whiteSpace = 'nowrap';
		el.textContent = v;
		fadeIn(el, 0, 70);
	}
	// 列表变化：o.sel 选出要对的元素（默认直接子元素，可以带里面一层，比如分组里的每一行），o.key(e) 给每个一个不变的名字（没有名字的不参与）。
	// 里面一层的位移按它外面那个算（外面的已经在滑了，不重复滑）
	function morph(root, apply, o = {}) {
		if (!can(root) || !root.firstElementChild) { apply(); return; }
		const sel = o.sel || ':scope > *', key = o.key || ((e) => e.dataset.k || e.id || null);
		const list = () => { const m = new Map(); root.querySelectorAll(sel).forEach((e) => { const k = key(e); if (k != null && !m.has(k)) m.set(k, e); }); return m; };
		const up = (e, m) => { for (let q = e.parentElement; q && q !== root; q = q.parentElement) { const k = key(q); if (k != null && m.get(k) === q) return k; } return null; };
		const rr0 = rect(root), om = list(), old = new Map();
		om.forEach((e, k) => old.set(k, { e, r: rect(e), pk: up(e, om), lv: leaves(e).map((x) => ({ x, t: x.textContent, r: rect(x) })) }));
		apply();
		const rr = rect(root), now = list(), mv = new Map();
		if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
		root.style.isolation = 'isolate';
		if (Math.abs(rr.height - rr0.height) > 0.5) root.animate([{ height: rr0.height + 'px' }, { height: rr.height + 'px' }], { duration: 320, easing: EZ });
		let n = 0;
		now.forEach((e, k) => {
			const p = old.get(k), pk = up(e, now), base = pk && mv.get(pk) || [0, 0];
			if (!p) { mv.set(k, base); if (o.enter) o.enter(e, n++); else if (getComputedStyle(e).animationName === 'none') fadeIn(e, n++); else n++; return; }
			e.style.animation = 'none'; // 留下的不再重新弹一遍
			const r = rect(e), dx = (p.r.left - rr0.left) - (r.left - rr.left), dy = (p.r.top - rr0.top) - (r.top - rr.top);
			// 从屏幕外很远的地方挪过来的（比如搜索时从长列表下面跳到第一个）：不飞过来，原地淡入
			if (Math.abs(dy) > innerHeight * 0.8) { mv.set(k, [0, 0]); fadeIn(e, n++); return; }
			mv.set(k, [dx, dy]);
			const ex = dx - base[0], ey = dy - base[1];
			if (Math.abs(ex) > 0.5 || Math.abs(ey) > 0.5) e.animate([{ transform: `translate(${ex}px,${ey}px)` }, { transform: 'none' }], { duration: 400, easing: EZ });
			const kids = [...now.values()].some((c) => c !== e && e.contains(c));
			if (!kids && Math.abs(p.r.height - r.height) > 1) { const ov = e.style.overflow; e.style.overflow = 'hidden'; e.animate([{ height: p.r.height + 'px' }, { height: r.height + 'px' }], { duration: 320, easing: EZ }).onfinish = () => { e.style.overflow = ov; }; }
			// 同样结构里变了字的：数字滚过去，别的旧字淡出、新字淡入
			const lv = kids ? [] : leaves(e);
			if (lv.length && lv.length === p.lv.length) lv.forEach((x, i) => {
				const q = p.lv[i]; if (x.textContent === q.t) return;
				const na = numOf(q.t.trim()), nb = numOf(x.textContent.trim());
				if (na && nb && na.p === nb.p && na.s === nb.s) { const v = x.textContent; x.textContent = q.t; text(x, v); return; }
				if (getComputedStyle(e).position === 'static') e.style.position = 'relative';
				const g = ghost(q.x, e, q.r.left - p.r.left, q.r.top - p.r.top, q.r.width, q.r.height, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-5px)' }], 160);
				g.style.zIndex = '1'; g.style.whiteSpace = 'nowrap';
				fadeIn(x, 0, 70);
			});
		});
		// 没了的：放回原来的位置，压在下面淡出（它外面那个还在就放进去，外面那个也没了就只淡外面那个）
		old.forEach((p, k) => {
			if (now.has(k)) return;
			if (p.pk && !now.has(p.pk)) return;
			const host = p.pk ? now.get(p.pk) : root, hr = host === root ? rr0 : (() => { const q = old.get(p.pk); return q.r; })();
			if (host !== root) { if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; host.style.isolation = 'isolate'; }
			ghost(p.e, host, p.r.left - hr.left, p.r.top - hr.top, p.r.width, p.r.height, [{ opacity: 1 }, { opacity: 0 }], 250);
		});
	}
	// 一段内容展开收起（比如常见问题点开一条）：高度从旧的平滑变到新的，展开时里面的字从下面淡入
	function grow(el, apply, out) {
		if (!can(el)) { apply(); return; }
		// out：收起时要藏掉的那块，先复制一份留在原地淡出
		let og = null;
		if (out && out.offsetParent) { const r = rect(out), er = rect(el); if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; og = [out, r.left - er.left, r.top - er.top, r.width, r.height]; }
		const h0 = el.offsetHeight; apply(); const h1 = el.offsetHeight;
		if (og) { const g = ghost(og[0], el, og[1], og[2], og[3], og[4], [{ opacity: 1 }, { opacity: 0 }], 200); g.style.zIndex = '0'; g.hidden = false; }
		if (Math.abs(h1 - h0) < 1) return;
		const ov = el.style.overflow; el.style.overflow = 'hidden';
		el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 320, easing: EZ }).onfinish = () => { el.style.overflow = ov; };
	}
	// 弹窗关：里面的卡片缩小淡出、背后变暗的那层淡掉，再删掉（done 里做真正的关闭）
	function close(mask, done, box) {
		if (!mask || mask._closing) return;
		if (!can(mask)) { done(); return; }
		mask._closing = 1; mask.style.pointerEvents = 'none';
		box = box || mask.firstElementChild;
		if (box) box.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.95)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
		mask.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' }).onfinish = done;
	}
	// 页面进场：<main data-pgin> 里标题区先出来，下面的段落依次从下面淡入（每段隔 40 毫秒）
	const pgin = () => {
		if (RM()) return;
		document.querySelectorAll('[data-pgin]').forEach((m) => [...m.querySelectorAll(m.dataset.pgin || ':scope > *')].slice(0, 12).forEach((e, i) => e.animate && e.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 40, easing: EZ, fill: 'backwards' })));
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pgin); else pgin();
	// 跟手波纹：按下就从手指那里扩散，松开淡掉；按钮自己的圆角裁边
	const SEL = '.btn, button.btn, .lgbig, .nav__cta, [data-rip]';
	document.addEventListener('pointerdown', (ev) => {
		if (ev.button > 0 || RM()) return;
		const el = ev.target.closest && ev.target.closest(SEL);
		if (!el || el.disabled || !el.animate || el.closest('[data-norip]')) return;
		const r = rect(el), cs = getComputedStyle(el);
		if (cs.position === 'static') el.style.position = 'relative';
		let c = el.querySelector(':scope > .smx-rc');
		if (!c) { c = document.createElement('span'); c.className = 'smx-rc'; c.setAttribute('aria-hidden', 'true'); Object.assign(c.style, { position: 'absolute', inset: '0', overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none' }); el.appendChild(c); }
		const x = ev.clientX - r.left, y = ev.clientY - r.top, R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
		const d = document.createElement('span');
		Object.assign(d.style, { position: 'absolute', left: x - R + 'px', top: y - R + 'px', width: R * 2 + 'px', height: R * 2 + 'px', borderRadius: '50%', background: 'currentColor', opacity: '.14', transform: 'scale(0)', pointerEvents: 'none' });
		c.appendChild(d);
		const grow0 = d.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, easing: EZ, fill: 'forwards' });
		const end = () => { removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); const go = () => { d.animate([{ opacity: .14 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }).onfinish = () => d.remove(); }; if (grow0.playState === 'finished') go(); else grow0.onfinish = go; };
		addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
	}, { passive: true, capture: true });
	window.SMX = { morph, text, grow, close, fadeIn: (e, i, d) => can(e) && fadeIn(e, i, d) };
})();
