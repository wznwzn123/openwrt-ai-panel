// 官网共用动效（12/02 用户勾的，照面板 design/motion-1202 的最低标准）：
// 跟手波纹、列表变化的过渡（留下的滑过去、变了的字旧的淡出新的淡入、新的淡入、没了的压在下面淡出、高度平滑）、
// 一段内容高度平滑展开收起、弹窗关的时候缩小淡出、页面进场。减少动态效果（系统设置或 data-motion="off"）时都不动
// 17:2x 用户「太生硬 背景还有透明的」：复制出来淡出的旧内容（smx-g）不再被当成新内容再淡一遍；列表外框高度也平滑并裁掉外面的；
// 展开收起改成整条变高变矮（fold）；弹出的小菜单（pop）、手机菜单（sheet）、页面里换一屏（swap）、换页两页一起动（pagereveal）、往下滑分段淡入（data-reveal）
(() => {
	if (window.SMX) return;
	// 复制出来做过渡的旧内容（smx-g）不再播自己的进场动画（不然一复制出来就从透明开始，像闪了一下）
	try { const st = document.createElement('style'); st.textContent = '.smx-g,.smx-g *{animation:none!important;transition:none!important}'; (document.head || document.documentElement).appendChild(st); } catch (x) {}
	const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
	const EZ = 'cubic-bezier(.2,.7,.3,1)';
	const rect = (e) => e.getBoundingClientRect();
	const can = (e) => e && e.animate && !RM();
	// 按返回键回到这一页：页面照原样出来，不再重新进场一遍（首页大标题的进场看 html.nav-back）
	const BACK = (() => { try { const a = window.navigation && navigation.activation; if (a) return a.navigationType === 'traverse'; } catch (x) {} try { return performance.getEntriesByType('navigation')[0].type === 'back_forward'; } catch (x) { return false; } })();
	if (BACK) document.documentElement.classList.add('nav-back');
	const fadeIn = (e, i = 0, d0 = 0) => e.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: d0 + Math.min(i, 8) * 25, easing: 'ease-out', fill: 'backwards' });
	// 复制一份旧的放在原来的位置（不能点、读屏不读），淡出后删掉
	const ghost = (src, host, left, top, w, h, kf, dur) => {
		const g = src.cloneNode(true);
		g.removeAttribute('id'); g.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
		g.setAttribute('aria-hidden', 'true'); g.inert = true; g.classList.add('smx-g');
		Object.assign(g.style, { position: 'absolute', left: left + 'px', top: top + 'px', width: w + 'px', height: h == null ? '' : h + 'px', margin: '0', pointerEvents: 'none', zIndex: '-1', animation: 'none', boxSizing: 'border-box' });
		host.appendChild(g);
		g.animate(kf, { duration: dur, easing: 'ease-out', fill: 'forwards' }).onfinish = () => g.remove();
		return g;
	};
	const leaves = (e) => [...e.querySelectorAll('*')].filter((x) => !x.children.length && x.textContent.trim() && !x.closest('svg, .smx-g'));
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
		const list = () => { const m = new Map(); root.querySelectorAll(sel).forEach((e) => { if (e.closest('.smx-g')) return; const k = key(e); if (k != null && !m.has(k)) m.set(k, e); }); return m; };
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
			// 新出现的外框里面装着留下来的（比如分组列表换成搜索结果的一个列表）：外框直接出来，不淡入（不然留下的行跟着半透明，叠在旧的上面）
			if (!p && [...now.entries()].some(([k2, c]) => c !== e && e.contains(c) && old.has(k2))) { mv.set(k, base); e.style.animation = 'none'; return; }
			if (!p) { mv.set(k, base); if (o.enter) o.enter(e, n++); else if (getComputedStyle(e).animationName === 'none') fadeIn(e, n++, 60); else n++; return; }
			e.style.animation = 'none'; // 留下的不再重新弹一遍
			const r = rect(e), dx = (p.r.left - rr0.left) - (r.left - rr.left), dy = (p.r.top - rr0.top) - (r.top - rr.top);
			// 从屏幕外很远的地方挪过来的（比如搜索时从长列表下面跳到第一个）：不飞过来，原地淡入
			if (Math.abs(dy) > innerHeight * 0.8) { mv.set(k, [0, 0]); fadeIn(e, n++); return; }
			mv.set(k, [dx, dy]);
			const ex = dx - base[0], ey = dy - base[1];
			// 滑动的压在原地淡入的上面（淡入的半透明，不能盖在滑过来的上面叠字）
			if (Math.abs(ex) > 0.5 || Math.abs(ey) > 0.5) { const z = e.style.zIndex, ps = e.style.position; if (getComputedStyle(e).position === 'static') e.style.position = 'relative'; e.style.zIndex = '1'; e.animate([{ transform: `translate(${ex}px,${ey}px)` }, { transform: 'none' }], { duration: 400, easing: EZ }).onfinish = () => { e.style.zIndex = z; e.style.position = ps; }; }
			const kids = [...now.values()].some((c) => c !== e && e.contains(c));
			// 高度变了：从旧高度平滑变到新高度，外框裁掉里面滑出去、淡出的（不会露在卡片外面）
			if (Math.abs(p.r.height - r.height) > 1) { const ov = e.style.overflow; e.style.overflow = 'clip'; e.animate([{ height: p.r.height + 'px' }, { height: r.height + 'px' }], { duration: 320, easing: EZ }).onfinish = () => { e.style.overflow = ov; }; }
			// 同样结构里变了字的：数字滚过去，别的旧字淡出、新字淡入
			const lv = kids ? [] : leaves(e);
			// 结构一样（每段字的标签都对得上）才一段段换；不一样（比如搜索时加了高亮）就整段直接换，不叠字
			if (lv.length && lv.length === p.lv.length && lv.every((x, i) => x.tagName === p.lv[i].x.tagName)) lv.forEach((x, i) => {
				const q = p.lv[i]; if (x.textContent === q.t) return;
				const na = numOf(q.t.trim()), nb = numOf(x.textContent.trim());
				if (na && nb && na.p === nb.p && na.s === nb.s) { const v = x.textContent; x.textContent = q.t; text(x, v); return; }
				if (getComputedStyle(e).position === 'static') e.style.position = 'relative';
				// 旧字只留在这一行里（isolation），别的行滑过来时盖得住；换行的长字不复制（复制出来宽度对不上会叠在一起）
				if (q.r.height > parseFloat(getComputedStyle(x).fontSize || 16) * 2) { fadeIn(x, 0, 40); return; }
				e.style.isolation = 'isolate';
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
			ghost(p.e, host, p.r.left - hr.left, p.r.top - hr.top, p.r.width, p.r.height, [{ opacity: 1 }, { opacity: 0 }], 180);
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
		// 卡片往下沉一点、最后才淡掉（不在半透明的样子停留）；背后变暗的那层跟着淡掉
		if (box) box.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, offset: .72 }, { opacity: 0, transform: 'translateY(22px) scale(.96)' }], { duration: 210, easing: 'ease-in', fill: 'forwards' });
		const cs = getComputedStyle(mask), bf = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : null;
		mask.animate([Object.assign({ backgroundColor: cs.backgroundColor }, bf ? { backdropFilter: bf } : {}), Object.assign({ backgroundColor: 'rgba(0,0,0,0)' }, bf ? { backdropFilter: 'blur(0px)' } : {})], { duration: 220, easing: 'ease-out', fill: 'forwards' }).onfinish = done;
	}
	// 展开收起一条（常见问题这种）：整条的高度从旧的平滑变到新的、里面的东西不会冒到外面；展开时答案从上面一点淡入，收起时答案淡出后才藏起来。
	// 连着点也接得上：从现在动到一半的高度接着动
	function fold(box, part, open) {
		if (!box || !part) return;
		if (!can(box)) { part.hidden = !open; return; }
		const h0 = rect(box).height;
		box.getAnimations().forEach((x) => x.cancel()); part.getAnimations().forEach((x) => x.cancel());
		part.hidden = false;
		const full = box.offsetHeight, cs = getComputedStyle(part), ph = part.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
		const h1 = open ? full : full - ph;
		box.style.overflow = 'clip';
		part.animate(open ? [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1 }, { opacity: 0 }], { duration: open ? 260 : 160, delay: open ? 50 : 0, easing: 'ease-out', fill: open ? 'backwards' : 'forwards' });
		box.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: open ? 320 : 280, easing: EZ }).onfinish = () => {
			box.style.overflow = '';
			if (!open) { part.hidden = true; part.getAnimations().forEach((x) => x.cancel()); }
		};
	}
	// 弹出的小菜单（语言这种）：从按钮那边落下来，一开始就是实心的（不在半透明的样子停留）；关的时候往上收、很快淡掉再藏起来
	function pop(el, open) {
		if (!el) return;
		if (!can(el)) { el.hidden = !open; return; }
		el.getAnimations().forEach((x) => x.cancel());
		if (open) { el.hidden = false; el.animate([{ opacity: 0, transform: 'translateY(-8px) scale(.96)' }, { opacity: 1, offset: .3 }, { opacity: 1, transform: 'none' }], { duration: 240, easing: EZ }); return; }
		if (el.hidden) return;
		el.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, offset: .4 }, { opacity: 0, transform: 'translateY(-6px) scale(.97)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).onfinish = () => { el.hidden = true; el.getAnimations().forEach((x) => x.cancel()); };
	}
	// 手机上的菜单：实心的一块从顶栏下面往下展开（不是半透明淡入），里面的项依次从上面一点滑进；关的时候往上收回去再真正关掉。
	// apply 做真正的开关（加减 is-open），panel 是展开的那一块
	function sheet(nav, open, apply, panel) {
		// 顶栏的高度按关着时量（首页的菜单项在顶栏里面，开着时顶栏会变高）
		const bar = nav.querySelector('.nav__bar') || nav, barH = open || !nav._barH ? rect(bar).height : nav._barH;
		if (open) nav._barH = barH;
		const P = () => panel || nav;
		if (!can(nav)) { apply(); return; }
		const cut = () => { const r = rect(P()); return `inset(0 0 ${Math.max(0, r.height - Math.max(0, barH - r.top + rect(nav).top))}px 0)`; };
		P().getAnimations().forEach((x) => x.id === 'smx-sheet' && x.cancel());
		if (open) {
			apply();
			const a = P().animate([{ clipPath: cut() }, { clipPath: 'inset(0 0 0 0)' }], { duration: 340, easing: EZ }); a.id = 'smx-sheet';
			[...nav.querySelectorAll('.nav__item, .nav__actions > *')].filter((e) => e.offsetParent).slice(0, 12).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: 60 + i * 25, easing: EZ, fill: 'backwards' }));
			return;
		}
		if (nav._shut) return;
		nav._shut = 1; nav.style.pointerEvents = 'none';
		const a = P().animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: cut() }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }); a.id = 'smx-sheet';
		a.onfinish = () => { nav._shut = 0; nav.style.pointerEvents = ''; apply(); a.cancel(); };
	}
	// 页面里换一屏（账号页：登录 ↔ 我的主页 ↔ 账号设置）：跟换页一样两屏一起动。新的一屏实心底色从右边推进来，旧的往左让开并变暗；back 反过来。
	// oldEl 换之前看得见的那屏，apply 做真正的切换，newEl() 换完以后看得见的那屏
	function swap(oldEl, apply, newEl, back) {
		if (!can(document.body) || !oldEl || !oldEl.getClientRects().length) { apply(); return; }
		// 复制出来的旧一屏留着 id（样式按 id 写的，去掉会走样）；它放在 body 最后，按 id 找元素还是先找到原来的
		const r = rect(oldEl), g = oldEl.cloneNode(true);
		const oc = oldEl.querySelectorAll('canvas'); g.querySelectorAll('canvas').forEach((c, i) => { try { c.width = oc[i].width; c.height = oc[i].height; c.getContext('2d').drawImage(oc[i], 0, 0); } catch (x) {} });
		g.setAttribute('aria-hidden', 'true'); g.inert = true; g.classList.add('smx-g');
		const bg = getComputedStyle(document.body).backgroundColor;
		Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: Math.min(r.height, innerHeight - r.top) + 'px', overflow: 'hidden', margin: '0', zIndex: back ? '3' : '1', pointerEvents: 'none', background: bg, animation: 'none' });
		// 换完以后按 id 写的「藏起来」样式也会套到复制的这份上，所以把它原来的 display 钉住
		g.style.setProperty('display', getComputedStyle(oldEl).display, 'important');
		const sy = scrollY;
		apply();
		const n = newEl && newEl();
		document.body.appendChild(g);
		const root = document.documentElement, ox = root.style.overflowX; root.style.overflowX = 'clip';
		const D = 380, E = { duration: D, easing: EZ };
		if (back) g.animate([{ transform: 'none' }, { transform: 'translateX(100%)' }], { ...E, fill: 'forwards' });
		else g.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(-28%)', filter: 'brightness(.82)' }], { ...E, fill: 'forwards' });
		if (n) {
			const pz = n.style.position, zz = n.style.zIndex, bz = n.style.background;
			if (getComputedStyle(n).position === 'static') n.style.position = 'relative';
			n.style.zIndex = back ? '0' : '2'; n.style.background = bg;
			// 先删掉旧的那份再把新的一屏放回原来的层级（反过来的话旧的会在最上面闪一下）
			n.animate(back ? [{ transform: 'translateX(-28%)', filter: 'brightness(.82)' }, { transform: 'none', filter: 'brightness(1)' }] : [{ transform: 'translateX(100%)' }, { transform: 'none' }], E).onfinish = () => { g.remove(); root.style.overflowX = ox; n.style.position = pz; n.style.zIndex = zz; n.style.background = bz; };
		}
		setTimeout(() => { g.remove(); root.style.overflowX = ox; }, D + 30);
		return sy;
	}
	// 换页两页一起动（官网各页之间，浏览器支持的才有：安卓 Chrome、Edge，新版 Safari）：样式在 _kit_head、首页里（@view-transition）。
	// 这里只分前进和返回：按返回键回到上一页时新页从左边出来、旧页往右滑走
	// 换页被浏览器中途取消（比如新页面没开换页动画）时不报错
	const quiet = (vt) => { try { vt.ready.catch(() => {}); vt.finished.catch(() => {}); vt.updateCallbackDone.catch(() => {}); } catch (x) {} };
	// 去管理后台（单独的页面，没开换页动画）就不动，直接换
	addEventListener('pageswap', (e) => { const vt = e.viewTransition; if (!vt) return; quiet(vt); try { const u = e.activation && e.activation.entry && new URL(e.activation.entry.url); if (u && /^\/admin(\/|$)/.test(u.pathname)) vt.skipTransition(); } catch (x) {} });
	addEventListener('pagereveal', (e) => {
		const vt = e.viewTransition; if (!vt) return;
		quiet(vt);
		if (RM()) { vt.skipTransition(); return; }
		try { const a = window.navigation && navigation.activation; if (a && a.navigationType === 'traverse' && a.from && a.entry && a.from.index > a.entry.index && vt.types) vt.types.add('back'); } catch (x) {}
	});
	// 页面进场：<main data-pgin> 里标题区先出来，下面的段落依次从下面淡入（每段隔 40 毫秒）；只动第一屏看得到的，已经有自己进场的（data-moment）不重复
	const pgin = () => {
		if (RM() || BACK) return;
		document.querySelectorAll('[data-pgin]').forEach((m) => [...m.querySelectorAll(m.dataset.pgin || ':scope > *')].filter((e) => !e.closest('[data-moment]') && !e.matches('.pg-fx') && rect(e).top < innerHeight).slice(0, 12).forEach((e, i) => e.animate && e.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 40, easing: EZ, fill: 'backwards' })));
	};
	// 往下滑时分段淡入：<section data-reveal="选择器"> 滑进屏幕时里面的东西依次从下面淡入一次。打开时已经在屏幕上的不动；没有脚本、减少动态效果时照常显示
	const reveal = () => {
		if (RM() || BACK || !('IntersectionObserver' in window)) return;
		const show = (c) => { if (!c._rv) return; c._rv.forEach((e, i) => { e.style.opacity = ''; e.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: i * 70, easing: EZ, fill: 'backwards' }); }); c._rv = null; };
		const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); show(en.target); } }), { rootMargin: '0px 0px -12% 0px' });
		document.querySelectorAll('[data-reveal]').forEach((c) => {
			if (rect(c).top < innerHeight * 0.92) return;
			const items = [...c.querySelectorAll(c.dataset.reveal || ':scope > *')].filter((e) => !e.closest('.smx-g'));
			if (!items.length) return;
			items.forEach((e) => { e.style.opacity = '0'; });
			c._rv = items; io.observe(c);
		});
		addEventListener('beforeprint', () => document.querySelectorAll('[data-reveal]').forEach((c) => { if (c._rv) { c._rv.forEach((e) => { e.style.opacity = ''; }); c._rv = null; } }));
	};
	const boot = () => { pgin(); reveal(); };
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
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
	window.SMX = { morph, text, grow, close, fold, pop, sheet, swap, fadeIn: (e, i, d) => can(e) && fadeIn(e, i, d) };
})();
