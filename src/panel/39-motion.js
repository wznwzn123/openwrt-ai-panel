/* ---------- 6.0 动效（用户 11/26：所有动效都做好，尤其细节和弹窗） ----------
   样式在 10-style.css 最后「动效」那段；这里只做 CSS 自己做不到的：
   1. 换页时给新页面加 .pgin（前几块依次浮上来）
   2. 分段开关的白块滑到选中的那一项（.segthumb）
   3. 底部弹出的弹窗能往下拖关掉（拖过 1/4 高度或甩一下）
   4. 来新通知时铃铛摇一下
   系统开了「减少动态效果」时，这些都不做（白块直接放到位）
   #130（用户 12/01 照视频「12 个交互小技巧」）又加了：分段白块移动时像液体一样拉长、开关圆钮压扁回弹、滑块走过的一段变蓝、
   数字从旧值滚到新值（roll）、跟手波纹、星标撒点、等高骨架屏（skOn / skOff）、分段式底部抽屉（sheetFit） */
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// 认单独的 translate / scale 属性（Chrome 104、Safari 14.1 起）：位置用 translate，液态拉伸用 scale，两个互不影响（scale 叠在 transform 上会把位移也放大）
const IND = !!(window.CSS && CSS.supports && CSS.supports('translate', '1px') && CSS.supports('scale', '1'));
const SEG_SEL = '#modeChips,#runChips,#stView,#apView,#wgSeg,#ofMode,.ustabs,.mp-useg,#logSeg,#logLevel,#ruSeg,#cfgSeg,#ndTool,#tfRange,#slSeg,#prSort,#cnChips,#wanMode,#lsLease,#wsBand,[data-k="proto"]';
function segPlace(box, now) {
	if (!box.isConnected) return;
	box.classList.add('segon');
	let t = box.querySelector(':scope>.segthumb');
	if (!t) { t = document.createElement('i'); t.className = 'segthumb'; t.setAttribute('aria-hidden', 'true'); box.prepend(t); now = true; }
	const on = box.querySelector(':scope>.chip.on:not(.hidden)');
	if (!on || !box.offsetWidth) { t.style.opacity = '0'; return; }
	const bl = box.getBoundingClientRect().left, r = on.getBoundingClientRect(), x = r.left - bl - box.clientLeft, x0 = t._x;
	t.classList.toggle('now', !!now || RM() || t.style.opacity === '0');
	t.style.opacity = '1';
	t.style.width = r.width + 'px';
	if (IND) t.style.translate = `${x}px 0`; else t.style.transform = `translateX(${x}px)`;
	t._x = x;
	if (t.classList.contains('now')) requestAnimationFrame(() => t.classList.remove('now'));
	// #130 液态：路上拉宽压扁（走的路越长拉得越宽，最多 1.45 倍），到了先缩一下再弹回原样（位置不冲过头，长距离也不会盖到别的选项）；scale 单独属性老浏览器不认就只滑过去
	else if (x0 != null && Math.abs(x - x0) > 4 && t.animate && IND) {
		const k = Math.min(1.45, 1 + Math.abs(x - x0) / Math.max(40, r.width) * 0.3);
		try { t.animate([{ scale: '1 1' }, { scale: `${k} .88`, offset: 0.3 }, { scale: '.95 1.05', offset: 0.68 }, { scale: '1 1' }], { duration: 560, easing: 'ease-out' }); } catch (e) {}
	}
}
const segAll = (now) => document.querySelectorAll(SEG_SEL).forEach((b) => segPlace(b, now));
{
	let segQ = 0;
	const segSoon = (now) => { if (!segQ) segQ = requestAnimationFrame(() => { segQ = 0; segAll(now); }); };
	let bellN0 = 0;
	new MutationObserver((ms) => {
		let seg = false, segNew = false;
		for (const m of ms) {
			const t = m.target;
			if (m.type === 'attributes') {
				// 两页一起滑的那次（pgSlide）不再让里面几块浮上来，只有刚打开面板、不能滑的时候浮
				if (t.classList?.contains('page') && t.classList.contains('on') && !(m.oldValue || '').split(' ').includes('on') && t._noPgin) { t._noPgin = 0; segNew = true; }
				else if (t.classList?.contains('page') && t.classList.contains('on') && !(m.oldValue || '').split(' ').includes('on') && !RM()) {
					t.classList.remove('pgin'); void t.offsetWidth; t.classList.add('pgin');
					clearTimeout(t._pg); t._pg = setTimeout(() => t.classList.remove('pgin'), 700);
					segNew = true;
				}
				if (t.classList?.contains('chip') && t.parentElement?.matches?.(SEG_SEL)) seg = true;
			} else if (m.type === 'childList') {
				if (t.matches?.(SEG_SEL) || t.querySelector?.(SEG_SEL)) { seg = true; segNew = true; }
				if (t.id === 'bellN') {
					const n = +(t.textContent || 0) || 0;
					if (n > bellN0 && !RM()) { const b = $('bellBtn'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
					bellN0 = n;
				}
			}
		}
		if (seg) segSoon(segNew);
	}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
	addEventListener('resize', () => segSoon(true));
	setTimeout(() => segAll(true), 300);
}
/* 底部弹窗往下拖关掉：只在弹窗内容已经在最上面、手指往下拖时才算；锁住的弹窗（必须处理的）不能拖
   #130 分段式底部抽屉：停在中间（.dthalf）的弹窗手指一往上拖就展开到全屏（里面照常滚）；往下拖过露出部分的 1/4 或往下一甩关掉；
   全屏的长弹窗往下拖：拖过一半或用力甩关掉，拖过 60px 停回中间 */
{
	let box = null, y0 = 0, dy = 0, t0 = 0, base = 0, half = false;
	addEventListener('touchstart', (e) => {
		const b = e.target.closest?.('.modal:not(.compact) > .modalbox');
		box = null;
		if (!b || e.touches.length !== 1 || matchMedia('(min-width:761px)').matches) return;
		const m = b.parentElement;
		if (m.dataset.lock || m.classList.contains('closing') || RM()) return;
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
		half = b.classList.contains('dthalf');
		// 里面能滚的内容没滚到顶：不拖
		let s = e.target;
		while (s && s !== b) { if (s.scrollHeight > s.clientHeight + 2 && s.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(s).overflowY)) return; s = s.parentElement; }
		if (b.scrollTop > 0) return;
		box = b; y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); base = half ? b._dt || 0 : 0;
	}, { passive: true });
	addEventListener('touchmove', (e) => {
		if (!box) return;
		dy = e.touches[0].clientY - y0;
		if (half && dy < -6 && !box.classList.contains('drag')) { const b = box; box = null; return dtFull(b); }
		if (dy <= 0 && !box.classList.contains('drag')) return;
		if (!half && dy <= 0) { if (box.classList.contains('drag')) { box.classList.remove('drag'); box.style.transform = ''; } return; }
		if (!box.classList.contains('drag') && Math.abs(dy) < 4) return;
		box.classList.add('drag'); box.classList.remove('back', 'dtmv');
		let y = base + dy;
		if (y < 0) y = y * 0.25; // 拖过全屏：像橡皮筋一样只跟一点
		box.style.transform = `translateY(${y}px)`;
	}, { passive: true });
	addEventListener('touchend', () => {
		if (!box) return;
		const b = box, m = b.parentElement, v = dy / Math.max(1, Date.now() - t0);
		box = null;
		if (!b.classList.contains('drag')) return;
		b.classList.remove('drag');
		const shut = () => { b.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)'; b.style.transform = 'translateY(100%)'; if (m._close) m._close(null); else m.remove(); };
		if (half) {
			if (dy < -40) return dtTo(b, 0, false);
			if (dy > (b.offsetHeight - base) / 4 || (dy > 40 && v > 0.6)) return shut();
			return dtTo(b, base, true);
		}
		if (b._dt) {
			if (dy > b.offsetHeight / 2 || (dy > 40 && v > 0.9)) return shut();
			if (dy > 60) return dtTo(b, b._dt, true);
			return dtTo(b, 0, false);
		}
		if (dy > b.offsetHeight / 4 || (dy > 40 && v > 0.6)) shut();
		else {
			b.classList.add('back'); b.style.transform = '';
			setTimeout(() => b.classList.remove('back'), 340);
		}
	}, { passive: true });
}

/* ---------- #130 开关：点一下圆钮压扁再弹回（样式 .sw.swa）；滑块走过的一段变蓝（--p） ---------- */
addEventListener('change', (e) => {
	const w = e.target.closest?.('.sw');
	if (!w || RM()) return;
	w.classList.remove('swa'); void w.offsetWidth; w.classList.add('swa');
	clearTimeout(w._swa); w._swa = setTimeout(() => w.classList.remove('swa'), 520);
}, true);
const rangeP = (i) => { const lo = +i.min || 0, hi = +i.max || 100; i.style.setProperty('--p', ((+i.value - lo) / Math.max(1, hi - lo)) * 100 + '%'); };
addEventListener('input', (e) => { if (e.target.type === 'range') rangeP(e.target); }, true);

/* ---------- #130 数字滚动：从旧值滚到新值（.65s 先快后慢）。第一次显示、页面在后台、减少动态效果、值没变时直接写
   el：放数字的元素；v：数值（null 显示「—」）；fmt(v)：把数值变成要显示的 HTML（每一帧都调） ---------- */
function roll(el, v, fmt) {
	if (!el) return;
	if (v == null || v === '' || !isFinite(+v)) { cancelAnimationFrame(el._rq); el._rv = null; el.innerHTML = '—'; return; }
	const to = +v, from = el._rv;
	el._rv = to;
	cancelAnimationFrame(el._rq);
	if (from == null || from === to || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || !el.isConnected) { el.innerHTML = fmt(to); return; }
	const t0 = performance.now(), D = 650;
	const step = (t) => {
		const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
		el.innerHTML = fmt(k < 1 ? from + (to - from) * e : to);
		if (k < 1) el._rq = requestAnimationFrame(step);
	};
	el._rq = requestAnimationFrame(step);
}

/* ---------- #130 跟手波纹：列表行、底栏、侧边菜单、「更多」菜单按下时，从手指的位置扩散一圈浅色；松开（至少留 .22s）淡掉
   用自定义标签 x-rip 放进被按的元素里（不碰「最后一个 span」这类样式）；按着滑动页面时 pointercancel 马上淡掉 ---------- */
const RIP_R = (cs) => [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0);
const RIP_SEL = 'button.file,.file[role=button],.file[data-n],.pfrow,.strow,.stgrp,.kv[role=button],.mact,.qnn,.spcn,.tfrow,.dock button,.sidenav button';
if (window.PointerEvent) {
	document.documentElement.classList.add('rpl');
	addEventListener('pointerdown', (e) => {
		if (e.button !== 0 || !e.isPrimary || RM()) return;
		const el = e.target.closest?.(RIP_SEL);
		if (!el || el.disabled || el.closest('.skel')) return;
		const r = el.getBoundingClientRect();
		if (!r.width || !r.height) return;
		const cs = getComputedStyle(el);
		if (cs.position === 'static') el.classList.add('ripc');
		// 里面那层也用自定义标签 x-ri：用 <i> 会被「.mact i」「.sidenav button i」这类图标样式套上，变成一个灰色小方块（12/02）
		const w = document.createElement('x-rip'), i = document.createElement('x-ri');
		w.setAttribute('aria-hidden', 'true');
		// 12/02 用户截图「动效都只有一个方框」：列表行自己是直角、放在圆角卡片里，波纹照着直角画就是个方块。
		// 行自己没圆角时：贴着卡片角的那个角跟卡片一样圆，不贴的用 12px；左右往卡片内边距里放宽一点（不贴着字）
		let ex = 0;
		if (Math.max(...RIP_R(cs)) < 4) {
			let card = null;
			for (let q = el.parentElement, n = 0; q && n < 6; n++, q = q.parentElement) { const pc = getComputedStyle(q); if (Math.max(...RIP_R(pc)) >= 8 && (pc.backgroundColor !== 'rgba(0, 0, 0, 0)' || pc.boxShadow !== 'none')) { card = q; break; } }
			if (card) {
				const c = card.getBoundingClientRect(), cr = RIP_R(getComputedStyle(card)), gl = r.left - c.left, gr = c.right - r.right;
				if (gl > 7 && gr > 7) ex = Math.min(10, gl - 4, gr - 4);
				const T = Math.abs(r.top - c.top) < 2, B = Math.abs(r.bottom - c.bottom) < 2, Lt = gl - ex < 2, Rt = gr - ex < 2, small = Math.min(12, r.height / 2);
				w.style.cssText = `left:${-ex}px;right:${-ex}px;border-radius:${T && Lt ? cr[0] : small}px ${T && Rt ? cr[1] : small}px ${B && Rt ? cr[2] : small}px ${B && Lt ? cr[3] : small}px`;
			}
		}
		const x = e.clientX - r.left + ex, y = e.clientY - r.top, R = Math.hypot(Math.max(x, r.width + 2 * ex - x), Math.max(y, r.height - y));
		i.style.cssText = `left:${x - R}px;top:${y - R}px;width:${R * 2}px;height:${R * 2}px`;
		w.appendChild(i); el.appendChild(w);
		const t0 = Date.now();
		const up = () => {
			removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
			setTimeout(() => { w.classList.add('up'); setTimeout(() => w.remove(), 400); }, Math.max(0, 220 - (Date.now() - t0)));
		};
		addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
	}, { passive: true, capture: true });
}

/* ---------- #130 星标：点亮时弹一下、撒 6 个小点；flipRows 让换了位置的行从原来的地方滑过去（先记位置，重画后调返回的函数） ---------- */
function starPop(el) {
	if (!el || RM()) return;
	el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
	for (let k = 0; k < 6; k++) { const d = document.createElement('x-spk'); d.style.setProperty('--a', k * 60 + 'deg'); el.appendChild(d); setTimeout(() => d.remove(), 650); }
	setTimeout(() => el.classList.remove('pop'), 600);
}
function flipRows(box, sel, key) {
	const old = new Map();
	if (box && !RM()) box.querySelectorAll(sel).forEach((r) => old.set(key(r), r.getBoundingClientRect().top));
	return (nbox) => {
		if (!nbox || !old.size || !nbox.animate) return;
		let n = 0;
		nbox.querySelectorAll(sel).forEach((r) => {
			const t = old.get(key(r)); if (t == null || n > 60) return;
			const d = t - r.getBoundingClientRect().top;
			if (Math.abs(d) > 1) { n++; r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.6,.35,1)' }); }
		});
	};
}

/* ---------- #130 等高骨架屏：页面开始加载（refresh 不是静默的那次）时，这些地方要是空的或只写着「读取中…」，
   先放跟真实内容一样结构、一样高的灰块（用同样的 class，字透明），数据回来页面自己重画就换掉了；
   读失败马上放回原来的「读取中…」，12 秒还没换掉也放回去 ---------- */
const SK = { dvList: ['dev', 4], cnList: ['row', 7], stList: ['row', 7], apList: ['row', 7], tfBody: ['sec', 5], usBody: ['sec', 5], ntList: ['card', 2], wfBody: ['card', 2], meBox: ['card', 2], ofBody: ['card', 1], wdBody: ['card', 2], blBody: ['card', 2], dyCard: ['line', 2], pushCard: ['line', 2],
	// 12/01 整体检查补上的（用户「看哪里的动画没补到」）：打开时只写「读取中…」的页面
	ppList: ['row', 5], pfList: ['row', 4], myfbList: ['card', 2], stBody: ['card', 2], bkBody: ['card', 2], auCard: ['card', 2], wanSt: ['line', 2], wsSt: ['line', 2], lsBody: ['card', 2], xpBody: ['card', 2], splBody: ['card', 2], fwBody: ['card', 2], wgBody: ['card', 2], mvBody: ['card', 2], ssBody: ['card', 2] };
const skRow = () => '<div class="file skel"><div style="flex:1;min-width:0"><b class="sk">占位的名字一行</b><span class="sub sk" style="display:block;font-size:12.5px;margin-top:3px">占位的一行说明文字</span></div><span class="pill sk">占位</span></div>';
const skCard = () => '<section class="card skel"><b class="sk" style="font-size:17px">占位的标题</b><span class="sk" style="margin-top:10px">占位的一行说明文字比较长一些</span><span class="sk" style="margin-top:8px">占位的一行说明</span><span class="sk" style="margin-top:8px">占位的一行说明文字</span></section>';
const skDev = () => '<article class="card dvcard skel"><div class="dvtop"><span class="dvic sk"></span><div class="dvmain"><b class="dvname sk">占位的设备名</b><div class="sub dvaddr"><span class="sk">192.168.1.100</span></div><div class="sub sk" style="font-size:12px">已在线 3 小时</div></div><span class="pill sk">在线</span></div><div class="rowbtns"><span class="btn sm sk">暂停上网</span><span class="btn sm sk">更多</span></div></article>';
const SKH = {
	dev: (n) => skDev().repeat(n),
	row: (n) => skRow().repeat(n),
	sec: (n) => `<div class="sectitle skel"><b class="sk">今天的流量</b></div><section class="card list">${skRow().repeat(n)}</section>`,
	card: (n) => skCard().repeat(n),
	line: () => '<div class="skel"><span class="sk">占位的一行说明文字</span><span class="sk" style="margin-top:8px">占位的说明</span></div>'
};
const skEmpty = (el) => !el.querySelector('.skel') && (el.childElementCount === 0 ? !el.textContent.trim() : el.childElementCount === 1 && el.textContent.trim() === '读取中…');
let skT = 0;
function skOn() {
	const p = document.querySelector('.page.on');
	if (!p) return;
	let any = false;
	for (const id in SK) {
		const el = document.getElementById(id);
		if (!el || !p.contains(el) || !skEmpty(el)) continue;
		el._sk0 = el.innerHTML;
		MX.off++; el.innerHTML = SKH[SK[id][0]](SK[id][1]); MX.off--; // 放骨架这一下不算内容变化
		el.setAttribute('aria-busy', 'true');
		any = true;
	}
	clearTimeout(skT);
	if (any) skT = setTimeout(() => skOff(true), 12000);
}
// now：马上把还没换掉的骨架放回原样（读失败）；不带：只去掉 aria-busy
function skOff(now) {
	for (const id in SK) {
		const el = document.getElementById(id);
		if (!el || el._sk0 == null) continue;
		const left = el.querySelector(':scope>.skel, :scope>.card.list>.skel');
		if (left && !now) continue;
		if (left) { MX.off++; el.innerHTML = el._sk0; MX.off--; }
		el._sk0 = null; el.removeAttribute('aria-busy');
	}
}

/* ---------- #130 分段式底部抽屉（手机）：很长的弹窗（内容比整个屏幕还高三成）先停在 64% 屏高，往上拖到全屏，往下拖关掉；
   手指往上一拖、里面一滚、点输入框都展开；内容变短到放得下就直接全屏。电脑、居中小卡片、减少动态效果不做 ---------- */
const DT_H = 0.64;
function sheetFit(m) {
	if (!m || m.classList.contains('compact') || matchMedia('(min-width:761px)').matches || RM()) return;
	const b = m.querySelector(':scope>.modalbox');
	if (!b) return;
	const vh = innerHeight, H = b.offsetHeight, off = Math.round(H - vh * DT_H);
	// 内容比整个屏幕还高三成的才算长（要在里面滚好一段）；差不多放得下的照旧整个弹出来，免得把下面的按钮藏起来
	if (b.scrollHeight < vh * 1.3 || off < 60) return sheetGrow(b, !!m.dataset.hold);
	b._dt = off;
	b.classList.add('dt', 'dthalf');
	b.style.transform = 'translateY(100%)';
	void b.offsetWidth;
	dtTo(b, off, true);
	dtWire(b);
}
/* 内容后来才读到的弹窗（先写「读取中…」）：高度变了从原来的位置滑过去，不跳一下。
   标了 data-hold 的（下面是一长串列表，比如快捷操作里的换节点）读完要顶到最高时，停在原来的高度（不低于 64% 屏高），
   往上拖、在里面滑才展开（用户 12/01 16:28「节点读完了又自己成全屏了」）。手指碰过弹窗以后就不再自己停到中间 */
function sheetGrow(b, hold) {
	if (!window.ResizeObserver) return;
	let h0 = b.offsetHeight, touched = false;
	const t = () => { touched = true; };
	b.addEventListener('touchstart', t, { passive: true, once: true });
	b.addEventListener('wheel', t, { passive: true, once: true });
	const ro = new ResizeObserver(() => {
		const m = b.parentElement;
		if (!b.isConnected || !m || m.classList.contains('closing') || b.classList.contains('dt')) return ro.disconnect();
		const h = b.offsetHeight, d = h - h0;
		if (!d) return;
		h0 = h;
		if (b.classList.contains('drag') || b.style.transform || RM()) return;
		// 正在弹出来（弹出动画还在跑）：动画自己会走到新位置
		const run = !!(b.getAnimations && b.getAnimations().some((a) => a.playState === 'running'));
		if (hold && !touched && d > 0 && !b.scrollTop && b.scrollHeight > b.clientHeight + 2) {
			const keep = Math.max(h - d, Math.round(innerHeight * DT_H)), off = h - keep;
			if (off >= 60) {
				const vis = b.getBoundingClientRect().top;
				b.classList.add('dt'); // 停掉弹出动画，从现在看到的位置接着走
				const nat = b.getBoundingClientRect().top;
				b._dt = off; b._dtK = keep;
				b.classList.add('dthalf');
				b.style.transform = `translateY(${run ? Math.round(vis - nat) : d}px)`;
				void b.offsetWidth;
				dtTo(b, off, true);
				ro.disconnect();
				return dtWire(b);
			}
		}
		if (Math.abs(d) >= 40 && !run && b.animate) try { b.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' }); } catch (e) {}
	});
	ro.observe(b);
}
function dtWire(b) {
	// 点输入框、或者用键盘跳到藏在屏幕下面的按钮：展开
	b.addEventListener('focusin', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.getBoundingClientRect().bottom > innerHeight) dtFull(b); });
	b.addEventListener('wheel', (e) => { if (e.deltaY > 0) dtFull(b); }, { passive: true });
	// 里面滚了（手指、滚轮、跳到某一项；顶栏固定的弹窗是里面那一块在滚，所以在捕获阶段听）就展开
	b.addEventListener('scroll', (e) => { if ((e.target.scrollTop || 0) > 2) dtFull(b); }, { passive: true, capture: true });
	if (window.ResizeObserver) {
		const ro = new ResizeObserver(() => {
			if (!b.isConnected) return ro.disconnect();
			if (!b.classList.contains('dthalf') || b.classList.contains('drag')) return;
			const o = Math.round(b.offsetHeight - (b._dtK || innerHeight * DT_H));
			if (o < 60) { ro.disconnect(); dtFull(b); } else if (o !== b._dt) { b._dt = o; b.style.transform = `translateY(${o}px)`; }
		});
		ro.observe(b);
	}
}
function dtTo(b, y, half) {
	b.classList.add('dtmv');
	b.classList.toggle('dthalf', !!half);
	b.style.transform = y ? `translateY(${y}px)` : '';
	clearTimeout(b._dtT); b._dtT = setTimeout(() => b.classList.remove('dtmv'), 520);
}
const dtFull = (b) => { if (b._dt && b.classList.contains('dthalf')) dtTo(b, 0, false); };

/* ---------- 12/02 换页两页同时动（用户看第 6 版演示定的，design/motion-1202/ 是最低标准）----------
   往里走（侧边菜单换页、点进子页）：新页面实心底色从右边推进来 .36s，旧页面往左让开 28% 并变暗（brightness .75，不变透明，免得两页的字叠在一起）；
   返回反过来 .32s；缓动 cubic-bezier(.2,.7,.3,1)。毛玻璃主题不用实心底色，旧页面让开时淡出（用户 12/02 01:53）。
   旧页面先钉在原来的位置（position: fixed），新页面在原地（已经滚到顶）；做完把两页的样式都还原。
   减少动态效果、没有 Element.animate 的老浏览器、原版后台 / 完整后台 / 聊天 / 终端这几页直接换。
   用法：换页前 const f = pgSlide(旧, 新, 是不是返回)，换完（新页面 .on、滚到顶）再 f() */
const PG_E = 'cubic-bezier(.2,.7,.3,1)';
let pgEnd = null;
const pgFinish = () => { if (pgEnd) { const f = pgEnd; pgEnd = null; f(); } };
function pgSlide(old, nw, back) {
	pgFinish();
	if (!old || !nw || old === nw || RM() || !old.animate || document.hidden) return null;
	if ([old.id, nw.id].some((x) => /^p-(luci|lfull|chat|term)$/.test(x))) return null;
	const r = old.getBoundingClientRect();
	if (!r.height || !r.width) return null;
	return () => {
		const glass = document.documentElement.classList.contains('glass'), vh = innerHeight;
		// 页面两边留的空（手机上 16px）也铺上底色，免得旧页面从两边露出来
		const g = Math.max(0, Math.round(r.left - (parseFloat(getComputedStyle(document.body).paddingLeft) || 0)));
		const bs = glass ? '' : `${-g}px 0 0 0 var(--bg),${g}px 0 0 0 var(--bg)`, bg = glass ? '' : 'var(--bg)';
		old.classList.add('pgfx');
		Object.assign(old.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', minHeight: Math.max(0, vh - r.top) + 'px', boxShadow: bs, background: bg, zIndex: back ? 3 : 1 });
		Object.assign(nw.style, { position: 'relative', zIndex: back ? 1 : 3, minHeight: vh + 'px', boxShadow: bs, background: bg });
		const D = back ? 320 : 360, o = { duration: D, easing: PG_E, fill: 'both' };
		// 让开的那页：变暗（毛玻璃：淡出，走到 70% 时已经看不见）
		const dim = glass ? [{ transform: 'none', opacity: 1 }, { opacity: 0, offset: .7 }, { transform: 'translateX(-28%)', opacity: 0 }] : [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(-28%)', filter: 'brightness(.75)' }];
		const undim = glass ? [{ transform: 'translateX(-28%)', opacity: 0 }, { opacity: 0, offset: .3 }, { transform: 'none', opacity: 1 }] : [{ transform: 'translateX(-28%)', filter: 'brightness(.75)' }, { transform: 'none', filter: 'brightness(1)' }];
		const a1 = back ? old.animate(glass ? [{ transform: 'none', opacity: 1 }, { transform: 'translateX(100%)', opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateX(100%)' }], o) : nw.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], o);
		const a2 = back ? nw.animate(undim, o) : old.animate(dim, o);
		const end = () => {
			try { a1.cancel(); a2.cancel(); } catch (e) {}
			old.classList.remove('pgfx');
			['top', 'left', 'width', 'minHeight', 'boxShadow', 'background', 'zIndex'].forEach((k) => { old.style[k] = ''; });
			['position', 'zIndex', 'minHeight', 'boxShadow', 'background'].forEach((k) => { nw.style[k] = ''; });
		};
		pgEnd = end;
		const fin = () => { if (pgEnd === end) pgFinish(); };
		a1.onfinish = fin; setTimeout(fin, D + 250);
	};
}

/* ---------- 12/02 内容变化的过渡（用户「我的项目不喜欢太生硬」；design/motion-1202/ 两版演示是最低标准）----------
   页面（.page.on）和弹窗里，脚本用 innerHTML / textContent 换内容时自动加过渡，各页的代码不用改：
   - 数字从旧值滚到新值 .6s（单位、前后的字一样才滚，「3 小时 20 分」这种两个数的、IP、时间不滚）
   - 变了的字：旧的往上 5 像素淡出、新的从下面 5 像素淡入 .25s
   - 列表里换了位置的行滑过去 .4s；新行淡入；没了的行压在下面淡出（不盖在滑上来的内容上叠字）
   - 换内容的那一块高度从旧高度平滑变到新高度 .32s，下面的东西跟着平滑移过去
   - 骨架 / 「读取中…」换成内容：骨架原地淡出，内容从下面 5 像素淡入，每块隔 25 毫秒
   行怎么认：data-mac / data-n 这类属性，没有就找 MAC，再没有就用第一个粗体字（重名的按出现顺序）。
   不做：减少动态效果、页面在后台、自己会滚的数字（roll）、骨架放上去的那一下、终端 / 日志这类大块文字、标了 data-nomx 的 */
const MX = { off: 0, q: null };
const MXE = 'cubic-bezier(.2,.7,.3,1)';
const MX_ROW = '.card,.file,.kv,.sectitle,.subhd,.tfrow,.pfrow,.strow,.stgrp,.qnn,.spcn,.mact,.ntev,.devrow,.prrow,.qerow,.ownrow,.hero,.notice,.empty,.mgrp,.dvtile,.urow,.usdev';
const MX_KEYA = ['data-mac', 'data-key', 'data-k', 'data-id', 'data-n', 'data-node', 'data-name', 'data-dev', 'data-host', 'data-mgo', 'data-p', 'data-tag', 'data-g', 'data-pkg', 'data-ip'];
const MX_INL = /^(SPAN|SMALL|S|B|I|EM|STRONG|SUB|SUP|U|CODE|MARK|BR|TIME)$/;
const MX_NUM = /^(\D*?)(-?\d+(?:\.\d+)?)(\D*)$/;
function mxOk(el) {
	if (MX.off || el._rv !== undefined || el.nodeType !== 1 || !el.firstChild || !el.isConnected || !el.animate) return false;
	if (RM() || document.hidden) return false;
	if (!el.closest('section.page.on, .modal:not(.closing) > .modalbox')) return false;
	return !el.closest('[data-nomx], pre, textarea, svg, x-rip, .term, .skel, .modal.closing');
}
const mxCls = (el) => (typeof el.className === 'string' ? el.className.split(' ')[0] : '');
function mxKey(el) {
	for (const a of MX_KEYA) { const v = el.getAttribute(a); if (v) return a + '=' + v; }
	const t = el.textContent || '', m = /(?:[0-9a-f]{2}:){5}[0-9a-f]{2}/i.exec(t);
	if (m) return 'mac=' + m[0].toLowerCase();
	const h = el.querySelector('b,strong,.dvname,h3,h4,.name') || el.firstElementChild;
	return el.tagName + '.' + mxCls(el) + ':' + (h ? h.textContent : t.replace(/[\d.,:%]+/g, '#')).trim().replace(/\s+/g, ' ').slice(0, 40);
}
// 叶子：里面只有 span、small 这类行内的字（不含图标、按钮、输入框），字不长
function mxLeaf(el) {
	if (el.childElementCount === 0) return (el.textContent || '').length <= 80;
	if (!MX_INL.test(el.tagName) && el.childElementCount > 3) return false;
	for (const c of el.querySelectorAll('*')) if (!MX_INL.test(c.tagName) || c.childElementCount) return false;
	return (el.textContent || '').length <= 80;
}
const mxPath = (from, el) => { let p = '', e = el; while (e && e !== from) { let i = 0, s = e; while ((s = s.previousElementSibling)) i++; p = i + '.' + p; e = e.parentElement; } return p; };
function mxSnap(root) {
	const R = root.getBoundingClientRect(), s = { R, h: R.height, rows: new Map(), leaves: new Map(), n: 0 };
	s.sk = !!root.querySelector('.skel,.sk') || /^读取中/.test((root.textContent || '').trim());
	if (s.sk) { s.kids = [...root.childNodes]; return s; }
	const rk = new Map(), occ = {};
	for (const r of root.querySelectorAll(MX_ROW)) {
		if (s.n++ > 160) break;
		const c = r.parentElement, cp = c === root ? 'R' : mxPath(root, c), k0 = cp + '|' + mxKey(r), k = k0 + '#' + (occ[k0] = (occ[k0] || 0) + 1);
		const b = r.getBoundingClientRect(), cb = c.getBoundingClientRect();
		rk.set(r, k); s.rows.set(k, { el: r, cp, x: b.left - cb.left, y: b.top - cb.top, w: b.width, h: b.height, top: b.top, bottom: b.bottom });
	}
	let n = 0;
	const walk = (el) => {
		for (const c of el.children) {
			if (++n > 700) return;
			if (mxLeaf(c)) {
				const o = c.closest(MX_ROW), ok = o && root.contains(o) && rk.has(o) ? o : null;
				s.leaves.set((ok ? rk.get(ok) : 'R') + '>' + mxPath(ok || root, c), { el: c, t: c.textContent, r: c.getBoundingClientRect() });
			} else if (!/^(SVG|svg|IMG|INPUT|SELECT|TEXTAREA|BUTTON)$/.test(c.tagName) || c.childElementCount) walk(c);
		}
	};
	if (mxLeaf(root)) s.self = { t: root.textContent, html: D0H.get.call(root) }; else walk(root);
	return s;
}
const mxVis = (r) => r.bottom > -80 && r.top < innerHeight + 80;
function mxGhost(node, host, x, y, w, under, out, dur) {
	node.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); node.removeAttribute('id');
	node.setAttribute('aria-hidden', 'true'); node.setAttribute('inert', '');
	node.classList.add('mxg');
	Object.assign(node.style, { position: 'absolute', left: '0px', top: '0px', margin: '0', pointerEvents: 'none', zIndex: under ? '-1' : '', width: w ? w + 'px' : '' });
	if (under) { host._mxi = (host._mxi || 0) + 1; host.style.isolation = 'isolate'; }
	host.appendChild(node);
	const m = node.getBoundingClientRect();
	node.style.left = x - m.left + 'px'; node.style.top = y - m.top + 'px';
	const a = node.animate(out, { duration: dur, easing: 'ease-out', fill: 'forwards' });
	a.onfinish = a.oncancel = () => { node.remove(); if (under && !--host._mxi) host.style.isolation = ''; };
}
function mxRoll(el, a, b) {
	// 换掉含新数字的那个文字节点里的数字，每帧写一次
	const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let tn;
	while ((tn = w.nextNode())) if (tn.nodeValue.includes(b.raw)) break;
	if (!tn) return false;
	const v0 = tn.nodeValue, i = v0.indexOf(b.raw), pre = v0.slice(0, i), post = v0.slice(i + b.raw.length), t0 = performance.now();
	cancelAnimationFrame(el._mxr);
	const step = (t) => { const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 3); if (!tn.isConnected) return; tn.nodeValue = pre + (k < 1 ? (a.v + (b.v - a.v) * e).toFixed(b.d) : b.raw) + post; if (k < 1) el._mxr = requestAnimationFrame(step); };
	tn.nodeValue = pre + a.v.toFixed(b.d) + post; el._mxr = requestAnimationFrame(step);
	return true;
}
const mxN = (t) => { const m = MX_NUM.exec((t || '').trim()); return m ? { p: m[1], v: parseFloat(m[2]), raw: m[2], d: (m[2].split('.')[1] || '').length, s: m[3] } : null; };
function mxText(a, b, el, ghostHost) {
	const na = mxN(a.t), nb = mxN(b.t);
	if (na && nb && na.p === nb.p && na.s === nb.s && na.v !== nb.v && mxRoll(el, na, nb)) return;
	const r = el.getBoundingClientRect(), lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
	if (a.el && r.height < lh * 1.6 && a.t.trim()) mxGhost(a.el, ghostHost || el.parentElement, r.left, r.top, 0, false, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-5px)' }], 160);
	el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: a.el ? 70 : 0, easing: 'ease-out', fill: 'backwards' });
}
function mxHeight(root, h0, h1) {
	const cs = getComputedStyle(root);
	// 标了 data-hold 的弹窗（快捷操作换节点那种）高度由 sheetGrow 管，这里再动会让弹窗先往上跳再回来（motion 测试抓到的）
	if (/^(inline|contents|table)/.test(cs.display) || root.style.height || root.classList.contains('modalbox') || /fixed|sticky/.test(cs.position) || root.closest('.modal[data-hold]')) return;
	const cp = root.style.clipPath;
	if (h1 > h0) root.style.clipPath = 'inset(-40px -40px 0 -40px)';
	const an = root.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 320, easing: MXE });
	an.onfinish = an.oncancel = () => { root.style.clipPath = cp; };
}
function mxRun(root, A) {
	if (!root.isConnected) return;
	const B = mxSnap(root), Rn = B.R;
	if (Math.abs(B.h - A.h) > 2 && mxVis(Rn)) mxHeight(root, A.h, B.h);
	let st = 0;
	const enter = (el) => el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: Math.min(st++, 12) * 25, easing: 'ease-out', fill: 'backwards' });
	if (A.sk) { // 骨架原地淡出，内容从下面淡入
		if (B.sk || !mxVis(Rn)) return;
		const g = document.createElement('x-mxg'); A.kids.forEach((k) => g.appendChild(k));
		g.style.display = 'block';
		mxGhost(g, root, Rn.left, Rn.top, A.R.width, true, [{ opacity: 1 }, { opacity: 0 }], 200);
		[...root.children].filter((c) => c !== g).slice(0, 14).forEach(enter);
		return;
	}
	if (A.self) { // 换的就是一行字（textContent / 只有字的 innerHTML）
		if (B.self && A.self.t !== B.self.t && mxVis(Rn)) {
			const g = root.cloneNode(false); g.innerHTML = A.self.html;
			const cs = getComputedStyle(root);
			['font', 'color', 'letterSpacing', 'textAlign', 'whiteSpace'].forEach((k) => { g.style[k] = cs[k]; });
			mxText({ t: A.self.t, el: g }, { t: B.self.t }, root, root.parentElement);
		}
		return;
	}
	const cont = (cp) => (cp === 'R' ? root : cp.split('.').filter(Boolean).reduce((e, i) => (e && e.children[+i]) || null, root));
	B.rows.forEach((b, k) => {
		const a = A.rows.get(k);
		if (!a) { if (A.rows.size && mxVis(b)) enter(b.el); return; }
		const dy = a.y - b.y;
		if (Math.abs(dy) > 1 && (mxVis(b) || mxVis(a))) b.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: MXE });
	});
	A.rows.forEach((a, k) => {
		if (B.rows.has(k) || !mxVis(a)) return;
		// 外层的行也没了：跟着外层一起淡出就行
		for (const [k2] of A.rows) if (k2 !== k && !B.rows.has(k2) && A.rows.get(k2).el.contains(a.el)) return;
		const c = cont(a.cp); if (!c) return;
		const cb = c.getBoundingClientRect();
		mxGhost(a.el, c, cb.left + a.x, cb.top + a.y, a.w, true, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], 260);
	});
	B.leaves.forEach((b, k) => {
		const a = A.leaves.get(k);
		if (!a || a.t === b.t || !mxVis(b.r)) return;
		mxText(a, b, b.el);
	});
}
function mxFlush() {
	const q = MX.q; MX.q = null;
	if (q) q.forEach((A, el) => { try { mxRun(el, A); } catch (e) {} });
}
function mxPre(el) {
	if (!MX.q) { MX.q = new Map(); (window.queueMicrotask || ((f) => Promise.resolve().then(f)))(mxFlush); }
	for (const r of MX.q.keys()) { if (r === el || r.contains(el)) return; if (el.contains(r)) MX.q.delete(r); }
	if (MX.q.size >= 24) return;
	MX.q.set(el, mxSnap(el));
}
const D0H = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'), D0T = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
if (D0H && D0H.set && D0T && D0T.set && window.Element && Element.prototype.animate) {
	Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, enumerable: D0H.enumerable, get: D0H.get, set(v) { if (mxOk(this)) try { mxPre(this); } catch (e) {} D0H.set.call(this, v); } });
	Object.defineProperty(Node.prototype, 'textContent', { configurable: true, enumerable: D0T.enumerable, get: D0T.get, set(v) { if (this.nodeType === 1 && mxOk(this) && String(v) !== D0T.get.call(this)) try { mxPre(this); } catch (e) {} D0T.set.call(this, v); } });
}
