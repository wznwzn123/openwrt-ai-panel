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
const SEG_SEL = '#aiTab,#aicSeg,#modeChips,#runChips,#stView,#apView,#wgSeg,#ofMode,.ustabs,.mp-useg,#logSeg,#logLevel,#ruSeg,#cfgSeg,#ndTool,#tfRange,#slSeg,#prSort,#cnChips,#wanMode,#lsLease,#wsBand,#guKeySeg,.kyseg,[data-k="proto"]';
function segPlace(box, now) {
	if (!box.isConnected) return;
	box.classList.add('segon');
	let t = box.querySelector(':scope>.segthumb');
	if (!t) { t = document.createElement('i'); t.className = 'segthumb'; t.setAttribute('aria-hidden', 'true'); box.prepend(t); now = true; }
	// 旁边多了、少了按钮，这一排会跟着变宽变窄（AI 助手右上角的时钟），白块也要跟着
	if (!box._ro && window.ResizeObserver) { box._w = box.offsetWidth; (box._ro = new ResizeObserver(() => { if (box.offsetWidth !== box._w) { box._w = box.offsetWidth; segPlace(box); } })).observe(box); }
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
const RIP_END = ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'mouseup', 'scroll'];
const RIP_SEL = '.axq,.kytk,.axsr>summary,.aurb:not(:disabled),.auwr,.aut,button.aitile,.aival,button.file,.file[role=button],.file[data-n],.pfrow,.strow,.stgrp,.kv[role=button],.mact,.qnn,.spcn,.splpvh,.splx,.tfrow,.dock button,.sidenav button,.wfgr';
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
		// 12/07 用户截图：苹果手机上滑动停下那一下按的，有时收不到 pointerup / pointercancel，波纹一直挂在那一行上。
		// 结束事件多听几个（触摸、鼠标、页面滚动），再加 1.2 秒兜底，只收一次
		let done = false, tm = 0;
		const up = () => {
			if (done) return; done = true; clearTimeout(tm);
			RIP_END.forEach((n) => removeEventListener(n, up, true));
			setTimeout(() => { w.classList.add('up'); setTimeout(() => w.remove(), 400); }, Math.max(0, 220 - (Date.now() - t0)));
		};
		RIP_END.forEach((n) => addEventListener(n, up, { capture: true, passive: true }));
		tm = setTimeout(up, 1200);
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
const SK = { mTop: ['mtop', 3, () => !MH.statsAt && !store.get('rp_mstats')], dvList: ['dev', 4], cnList: ['row', 7], stList: ['row', 7], apList: ['row', 7], tfBody: ['sec', 5], usBody: ['sec', 5], ntList: ['card', 2], wfBody: ['card', 2], meBox: ['card', 2], ofBody: ['card', 1], wdBody: ['card', 2], blBody: ['card', 2], dyCard: ['line', 2], pushCard: ['line', 2],
	// 12/01 整体检查补上的（用户「看哪里的动画没补到」）：打开时只写「读取中…」的页面
	ppList: ['row', 5], pfList: ['row', 4], myfbList: ['card', 2], stBody: ['card', 2], bkBody: ['card', 2], auCard: ['card', 2], wanSt: ['line', 2], wsSt: ['line', 2], lsBody: ['card', 2], xpBody: ['card', 2], splBody: ['card', 2], fwBody: ['card', 2], wgBody: ['card', 2], oaBody: ['card', 2], mvBody: ['card', 2], ssBody: ['card', 2] };
const skRow = () => '<div class="file skel"><div style="flex:1;min-width:0"><b class="sk">占位的名字一行</b><span class="sub sk" style="display:block;font-size:12.5px;margin-top:3px">占位的一行说明文字</span></div><span class="pill sk">占位</span></div>';
const skCard = () => '<section class="card skel"><b class="sk" style="font-size:17px">占位的标题</b><span class="sk" style="margin-top:10px">占位的一行说明文字比较长一些</span><span class="sk" style="margin-top:8px">占位的一行说明</span><span class="sk" style="margin-top:8px">占位的一行说明文字</span></section>';
const skDev = () => '<article class="card dvcard skel"><div class="dvtop"><span class="dvic sk"></span><div class="dvmain"><b class="dvname sk">占位的设备名</b><div class="sub dvaddr"><span class="sk">192.168.1.100</span></div><div class="sub sk" style="font-size:12px">已在线 3 小时</div></div><span class="pill sk">在线</span></div><div class="rowbtns"><span class="btn sm sk">暂停上网</span><span class="btn sm sk">更多</span></div></article>';
const SKH = {
	dev: (n) => skDev().repeat(n),
	row: (n) => skRow().repeat(n),
	sec: (n) => `<div class="sectitle skel"><b class="sk">今天的流量</b></div><section class="card list">${skRow().repeat(n)}</section>`,
	card: (n) => skCard().repeat(n),
	mtop: (n) => '<div class="mrow skel"><i class="sk" style="width:18px;height:18px;flex:none;display:block"></i><span class="sk">占位的设备名</span><em class="sk">000 MB</em></div>'.repeat(n),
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
		if (!el || !p.contains(el) || !skEmpty(el) || (SK[id][2] && !SK[id][2]())) continue;
		el._sk0 = el.innerHTML;
		MX.off++; el.innerHTML = SKH[SK[id][0]](SK[id][1]); MX.off--; // 放骨架这一下不算内容变化
		el.setAttribute('aria-busy', 'true');
		any = true;
	}
	try { if (!PCL[p.id.slice(2)] && sknAdd(p)) any = true; } catch (e) {} // 这次打开读到过的页不放（真的是「—」的不闪）
	clearTimeout(skT);
	if (any) skT = setTimeout(() => skOff(true), 12000);
}
// now：马上把还没换掉的骨架放回原样（读失败）；不带：只去掉 aria-busy
function skOff(now) {
	try { sknOff(); } catch (e) {}
	for (const id in SK) {
		const el = document.getElementById(id);
		if (!el || el._sk0 == null) continue;
		const left = el.querySelector(':scope>.skel, :scope>.card.list>.skel');
		if (left && !now) continue;
		// 读失败（12/02）：原来是「读取中…」的不放回去（顶上那条已经写了原因和「重试」），空着；页面自己写了出错原因的照旧
		if (left) { MX.off++; el.innerHTML = /^\s*<?[^<]*读取中…/.test(el._sk0 || '') || /^读取中…$/.test((el._sk0 || '').replace(/<[^>]+>/g, '').trim()) ? '' : el._sk0; MX.off--; }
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
	// 内容比整个屏幕还高三成的才算长（要在里面滚好一段）；差不多放得下的照旧整个弹出来，免得把下面的按钮藏起来。
	// 标了 data-hold 的（快捷操作这种，下面没有固定按钮）放不下就算长：矮屏先停在中间，不一下子顶到 90%（12/03 第 3 项）
	// 已经占到八成屏高的也先停中间：后面读到节点列表多半放不下，免得先弹到八九成再缩回 64%（录像里看着像弹了一下）
	const long = m.dataset.hold ? b.scrollHeight > b.clientHeight + 2 || H >= vh * 0.8 : b.scrollHeight >= vh * 1.3;
	if (!long || off < 60) return sheetGrow(b, !!m.dataset.hold);
	// 标了 data-hold 的：高度先定住，后读到的内容在里面滚，盒子不再变高（变高的那一下停在中间的弹窗会先往上冒一截再落回去）
	if (m.dataset.hold) b.style.height = Math.round(Math.min(vh * 0.9, Math.max(H, b.scrollHeight))) + 'px';
	b._dt = off;
	b.classList.add('dt', 'dthalf');
	b.style.transform = 'translateY(100%)';
	void b.offsetWidth;
	dtTo(b, off, true);
	dtWire(b);
}
/* 内容后来才读到的弹窗（先写「读取中…」）：高度变了从原来的位置滑过去，不跳一下。
   标了 data-hold 的（下面是一长串列表，比如快捷操作里的换节点）读完要顶到最高时，停在原来的高度（不低于 64% 屏高；原来就占八成以上的打开时已经停在 64%），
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
		// 弹窗已经顶到最高（高度不再变）、里面后读到的内容还在长、放不下了（矮屏的快捷操作读完节点）：停到中间（12/03 第 3 项）
		if (!d && hold && !touched && !b.scrollTop && b.scrollHeight > b.clientHeight + 2 && !b.classList.contains('drag') && !b.style.transform && !RM()) {
			const keep = Math.round(innerHeight * DT_H), off = h - keep;
			if (off >= 60) {
				const run = !!(b.getAnimations && b.getAnimations().some((a) => a.playState === 'running'));
				const vis = b.getBoundingClientRect().top;
				b.classList.add('dt');
				const nat = b.getBoundingClientRect().top;
				b._dt = off; b._dtK = keep;
				b.classList.add('dthalf');
				b.style.transform = `translateY(${run ? Math.round(vis - nat) : 0}px)`;
				void b.offsetWidth;
				dtTo(b, off, true);
				ro.disconnect();
				return dtWire(b);
			}
		}
		if (!d) return;
		h0 = h;
		if (b.classList.contains('drag') || b.style.transform || RM()) return;
		// 正在弹出来（弹出动画还在跑）：动画自己会走到新位置
		const run = !!(b.getAnimations && b.getAnimations().some((a) => a.playState === 'running'));
		if (hold && !touched && d > 0 && !b.scrollTop && b.scrollHeight > b.clientHeight + 2) {
			// 停在原来的高度（不低于 64%，用户 12/01）。矮屏上原来就占八成以上的，打开时 sheetFit 已经先停在 64% 了（12/03 第 3 项）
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
		// 高度变了从原来的位置滑过去。正在弹出来时以前不管（以为弹出动画会接着走），可弹出动画快结束时变高，就是一下子往上跳（12/03 录像：快捷操作读完节点跳了 118 像素）：
		// 能用 translate 属性的叠加在弹出动画上面一起滑，不能的照旧只在没在弹的时候滑
		if (Math.abs(d) >= 40 && b.animate && (IND || !run)) try { b.animate(IND ? [{ translate: `0 ${d}px` }, { translate: '0 0' }] : [{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' }); } catch (e) {}
	});
	ro.observe(b);
	// 里面的内容长了、盒子高度没变（已经顶到最高）也要知道
	if (hold) for (const c of b.children) ro.observe(c);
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
			// 高度变了（后读到的内容）：露出来的高度不变，同一帧里改位置、不走过渡（不然先往上冒一截再慢慢落回去，12/03 录像里看到的）；正在滑（刚弹出来）就让它接着滑到新位置
			if (o < 60) { ro.disconnect(); dtFull(b); } else if (o !== b._dt) { const mv = b.classList.contains('dtmv'), go = b.getAnimations && b.getAnimations().some((x) => x.playState === 'running'); if (!go) b.classList.remove('dtmv'); b._dt = o; b.style.transform = `translateY(${o}px)`; void b.offsetWidth; if (mv) b.classList.add('dtmv'); }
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
		// 12/02 19:03 用户截图：旧页面滚下去过时，钉住的旧页面会从新页面上面跟顶栏之间那一条（还有顶栏下面的圆角）露出来。
		// 新页面的底色往上多铺到顶栏后面（顶栏在最上层，盖住多铺的部分）
		const tb = $('topbar'), up = tb ? Math.max(0, Math.ceil(nw.getBoundingClientRect().top - tb.getBoundingClientRect().bottom)) + 30 : 0;
		const nbs = glass ? '' : `0 0 0 ${Math.max(g, up)}px var(--bg)`;
		old.classList.add('pgfx');
		Object.assign(old.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', minHeight: Math.max(0, vh - r.top) + 'px', boxShadow: bs, background: bg, zIndex: back ? 3 : 1 });
		Object.assign(nw.style, { position: 'relative', zIndex: back ? 1 : 3, minHeight: vh + 'px', boxShadow: nbs, background: bg });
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
const MX_ROW = '.aur,.aux,.auev,.auwr,.aut,.aukvr,.auhr,.aubanr,.card,.file,.kv,.sectitle,.subhd,.tfrow,.pfrow,.strow,.stgrp,.qnn,.spcn,.mact,.ntev,.devrow,.prrow,.qerow,.ownrow,.hero,.notice,.empty,.mgrp,.spltabs,.dvtile,.urow,.usdev,.wfgr,.kyar,.kysf,.kyh4,.lyrow';
const MX_KEYA = ['data-mac', 'data-key', 'data-k', 'data-id', 'data-n', 'data-node', 'data-name', 'data-dev', 'data-host', 'data-mgo', 'data-p', 'data-tag', 'data-g', 'data-pkg', 'data-ip'];
const MX_INL = /^(SPAN|SMALL|S|B|I|EM|STRONG|SUB|SUP|U|CODE|MARK|BR|TIME)$/;
const MX_NUM = /^(\D*?)(-?\d+(?:\.\d+)?)(\D*)$/;
const MX_NOROLL = /(端口|UDP|TCP|[vV#]|版本|编号|ID|:)\s*$/;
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
	// 端口、版本号、编号这种不是数量的不滚（UDP 51820 → 51999 一路数上去很怪），文字淡出淡入
	if (na && nb && na.p === nb.p && na.s === nb.s && na.v !== nb.v && !MX_NOROLL.test(nb.p) && mxRoll(el, na, nb)) return;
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
	// 动画偶尔有一帧停在 0 毫秒、还没盖上去，那一帧会先整个撑到新高度再缩回来（IP 检查弹窗十几次里跳一次，12/23 逐帧量出来的）：
	// 动画真的走起来之前用固定高度垫着，走起来了再拿掉
	root.style.height = h0 + 'px';
	const hv = root.style.height, rel = () => { if (root.style.height === hv) root.style.height = ''; };
	let n = 0; const tick = () => { if (an.currentTime > 0 || n++ > 8) rel(); else requestAnimationFrame(tick); };
	requestAnimationFrame(tick); setTimeout(rel, 260);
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
/* 12/02 第一次打开不空白：标题、标签照常显示，只有还没读到的数字（写着「—」的）和空着的曲线是流光骨架（.skn）；
   读到以后骨架原地淡出、数字从下面 5 像素淡入，同一批每个隔 25 毫秒（照 design/motion-1202/ 演示）。读完还是「—」的（真的没有）去掉骨架照旧写「—」 */
let sknN = 0, sknR = 0;
function sknAdd(pg) {
	let n = 0;
	pg.querySelectorAll('b[id], span[id], em[id], svg[id]').forEach((e) => {
		if (e._skn || e.closest('.hidden, .lyhide, [hidden], .modal')) return;
		const t = (D0T.get.call(e) || '').trim();
		if (e.tagName.toLowerCase() === 'svg' ? e.childElementCount || !e.classList.contains('mchart') : e.childElementCount || t !== '—') return;
		e._skn = 1; e.classList.add('skn'); n++;
	});
	return n;
}
function sknSet(el, v, d) {
	d.set.call(el, v);
	const t = (D0T.get.call(el) || '').trim();
	if (el.tagName.toLowerCase() === 'svg' ? !el.childElementCount : !t || t === '—' || t === '…') return;
	sknEnd(el, true);
}
function sknEnd(el, fade) {
	el._skn = 0; el.classList.remove('skn');
	if (!fade || RM() || !el.animate || !el.isConnected) return;
	const k = sknN++;
	if (!sknR) sknR = requestAnimationFrame(() => { sknN = 0; sknR = 0; });
	try { el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: Math.min(k, 8) * 25, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' }); } catch (e) {}
}
function sknOff() { document.querySelectorAll('.skn').forEach((e) => sknEnd(e, false)); }
/* 12/02 一样的内容不重画（流畅度）：页面隔几秒刷新一次、后台先读好的页进去后又读回同样的数据时，跟上次写进去的一模一样、
   而且写进去以后没被改过（再取一次 HTML 还是那时的样子），就不再整块重建（省掉重排和过渡的测量，换页滑动时不卡一下）。
   里面有输入框、开关、下拉框的不算（用户拨过的开关不在 HTML 里，有的地方靠重画把开关拨回去） */
const MX_FORM = /<(input|select|textarea|video|audio|iframe|canvas)\b/i;
function mxSame(el, v) {
	const h = el._mxH;
	if (h == null || typeof v !== 'string' || v !== h || v.length < 64 || v.length > 200000) return false;
	return D0H.get.call(el) === el._mxS;
}
function mxMark(el, v) {
	if (typeof v !== 'string' || v.length < 64 || v.length > 200000 || MX_FORM.test(v) || el.nodeType !== 1 || !el.closest('section.page')) { el._mxH = null; return; }
	el._mxH = v; el._mxS = D0H.get.call(el);
}
const D0H = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'), D0T = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
if (D0H && D0H.set && D0T && D0T.set && window.Element && Element.prototype.animate) {
	Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, enumerable: D0H.enumerable, get: D0H.get, set(v) { if (this.id) pcTouch(this); if (this._skn) return sknSet(this, v, D0H); if (mxSame(this, v)) return; if (mxOk(this)) try { mxPre(this); } catch (e) {} D0H.set.call(this, v); mxMark(this, v); } });
	Object.defineProperty(Node.prototype, 'textContent', { configurable: true, enumerable: D0T.enumerable, get: D0T.get, set(v) { if (this.nodeType === 1 && this.id) pcTouch(this); if (this._skn) return sknSet(this, v, D0T); if (this.nodeType === 1 && mxOk(this) && String(v) !== D0T.get.call(this)) try { mxPre(this); } catch (e) {} D0T.set.call(this, v); } });
}

/* ---------- 12/02 每页记住上次的数据 + 更新中蓝点 + 读失败写原因和「重试」（用户看演示定的）----------
   页面读成功以后，把这一页脚本写过内容的块（有 id 的）存进手机（localStorage rp_pc:<页>）；下次打开这一页（换页进来、关了 App 再开）
   新数据还没回来时先放上次的（标 data-stale、点不了），右上角蓝点闪着表示在更新，新数据回来按上面的过渡换掉。
   只存 PC_OK 里的页：敏感信息、日志、文件、配置和订阅、我的主页、Wi-Fi 这些不存；上网统计和连接只在这次打开时记住（页面本来就留着，不存手机，用户 01:53）。
   开了面板锁、托管版家里地址只放这次的（rp_once）都不存；退出登录清掉；存的时候带上这台手机钥匙的编号和账号角色，换了就不认 */
const PC_OK = new Set(['main', 'home', 'dev', 'traf', 'wd', 'proxy', 'apps', 'black', 'auto', 'notice', 'oaf', 'pf', 'split']);
const PCT = {}, PCL = {}, PCS = {};
// 面板换了版本（更新、补丁）也不认：页面结构可能变了
const pcWho = () => { try { return String(store.get('rp_dev') || '').split('.')[0] + '|' + ME_ROLE.role + '|' + (ME_ROLE.perms || []).join(',') + '|' + (document.querySelector('meta[name="panel-ver"]')?.content || ''); } catch (e) { return ''; } };
const pcLock = () => { try { return !!(JSON.parse(localStorage.getItem('rp_lock') || 'null') || {}).on; } catch (e) { return false; } };
function pcClear() { try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('rp_pc:')) localStorage.removeItem(k); } } catch (e) {} }
function pcOk(p) { if (!PC_OK.has(p) || ONCE()) return false; if (pcLock()) { pcClear(); return false; } return true; }
function pcTouch(el) { const pg = el.closest && el.closest('section.page'); if (pg) (PCT[pg.id] || (PCT[pg.id] = new Set())).add(el.id); if (el.hasAttribute('data-stale')) { el.removeAttribute('data-stale'); el.removeAttribute('inert'); } }
function pcSave(p, force) {
	if (!pcOk(p)) return;
	const now = Date.now(); if (!force && now - (PCS[p] || 0) < 15000) return; PCS[p] = now;
	const pg = document.getElementById('p-' + p), ids = PCT['p-' + p]; if (!pg || !ids || !ids.size) return;
	const els = [...ids].map((id) => document.getElementById(id)).filter((e) => e && pg.contains(e));
	const out = {}; let n = 0;
	for (const e of els) {
		if (els.some((o) => o !== e && o.contains(e))) continue; // 外面那块存了就够了
		if (e.querySelector('.skel, .mxg, input[type=password], textarea, [data-sens]') || e.closest('[data-nocache], .hidden')) continue;
		const h = D0H.get.call(e); if (!h || h.length > 120000) continue;
		out[e.id] = h; n += h.length;
	}
	if (!n || n > 300000) return;
	const v = JSON.stringify({ v: 1, at: now, who: pcWho(), ids: out });
	try { localStorage.setItem('rp_pc:' + p, v); } catch (e) { pcClear(); try { localStorage.setItem('rp_pc:' + p, v); } catch (x) {} }
}
// 这一块现在是空的 / 骨架 / 「读取中…」/「—」：可以先放上次的
const pcEmpty = (e) => !!e.querySelector('.skel') || (!e.firstElementChild && /^(|读取中…|—|正在读取…)$/.test((e.textContent || '').trim()));
function pcRestore(p) {
	if (PCL[p] || !pcOk(p) || (typeof LK !== 'undefined' && LK.on)) return false;
	let o = null; try { o = JSON.parse(localStorage.getItem('rp_pc:' + p) || 'null'); } catch (e) {}
	if (!o || o.v !== 1 || o.who !== pcWho() || Date.now() - o.at > 30 * 864e5) return false;
	const pg = document.getElementById('p-' + p); if (!pg) return false;
	let any = false;
	MX.off++;
	try {
		for (const id in o.ids) {
			const e = document.getElementById(id);
			if (!e || !pg.contains(e) || !pcEmpty(e)) continue;
			D0H.set.call(e, o.ids[id]); e.setAttribute('data-stale', ''); e.setAttribute('inert', ''); e.removeAttribute('aria-busy'); e._sk0 = null; any = true;
		}
	} finally { MX.off--; }
	return any;
}
// 读成功：去掉「上次的」标记，存一份
function pcFresh(p) {
	PCL[p] = 1;
	const pg = document.getElementById('p-' + p);
	if (pg) pg.querySelectorAll('[data-stale]').forEach((e) => { e.removeAttribute('data-stale'); e.removeAttribute('inert'); });
	try { pcSave(p); } catch (e) {}
}
addEventListener('visibilitychange', () => { if (document.hidden && typeof page === 'string' && PCL[page]) try { pcSave(page, true); } catch (e) {} });
// 12/02 点进去先弹出（用户看演示定的）：抽屉马上滑出来，里面先放骨架，数据回来换上（过渡照上面的 MX）；读失败写原因加「重试」，不用等数据回来才弹。
// title 是已经转义过的 HTML；get 返回数据；draw(box, 数据, 弹窗) 把内容画进 box
function sheetLoad(title, sk, get, draw, o = {}) {
	let mm = null, gone = false;
	const run = async () => {
		let r;
		try { r = await get(); } catch (e) {
			if (!gone && mm && mm.isConnected) mm.querySelector('.shbody').innerHTML = `<div class="empty">${esc(e.message || '读取失败')}<div style="margin-top:10px"><button class="btn sm" data-shretry>重试</button></div></div>`;
			return;
		}
		if (gone || !mm || !mm.isConnected) return;
		draw(mm.querySelector('.shbody'), r, mm);
	};
	const p = modal(`<div class="sheethead"><h3 class="ell">${title}</h3><button class="btn sm" data-v="close">${o.btn || '关闭'}</button></div><div class="shbody">${sk}</div>`, (m, close) => {
		mm = m; if (o.hold) m.dataset.hold = '1';
		m.addEventListener('click', (e) => { if (e.target.closest('[data-shretry]')) { m.querySelector('.shbody').innerHTML = sk; run(); } });
		if (o.wire) o.wire(m, close);
	});
	p.then(() => { gone = true; }, () => { gone = true; });
	run();
	return p;
}
// 12/02 按下去就读（用户看演示定的）：手指按下 50 毫秒还没动（不是在滑）就把要读的先发出去，松开、抽屉滑出来时数据已经在路上了。
// 只读的；3 秒内用不上就丢掉（30-core.js preRead）
const PRE_PG = { dev: [['black_state'], ['pause_list'], ['dev_own'], ['rl_get']], traf: [['traffic']], usage: [['usage_get', {}, 20000]], proxy: [['groups']], apps: [['app_list', {}, 30000]], black: [['black_state']] };
function preFor(t) {
	const nav = t.closest('#sidenav button[data-p], [data-mgo]');
	if (nav) {
		const p = nav.dataset.p || nav.dataset.mgo;
		if (!p || p === page || !canPage(p)) return;
		(PRE_PG[p] || []).forEach((a) => preRead(...a));
		if (p === 'conn') preRead('connections', { filter: $('cnFilter').value.trim() });
		return;
	}
	const u = t.closest('[data-usdev]');
	if (u) return preRead('usage_get', { mac: u.dataset.usdev }, 20000);
	const dv = t.closest('#dvList [data-i]');
	if (dv) { if (t.closest('[data-pause], [data-ren], [data-icon], [data-more], .dvin, button, a, input')) return; const d = devices[+dv.dataset.i]; if (d && d.ip) preRead('connections', { filter: d.ip }); return; }
	if (t.closest('#pgNode, #pgNodes')) { const a = pxAct(); if (a && a.kind === 'other') preRead('px_nodes', { id: a.id }, 20000); return; }
	if (t.closest('#mFb')) preRead('feedback_diag', {}, 15000);
}
{
	let pT = 0, pX = 0, pY = 0;
	const stop = () => { clearTimeout(pT); pT = 0; };
	document.addEventListener('pointerdown', (e) => {
		stop();
		if (e.button > 0 || !token || !e.target || !e.target.closest) return;
		const t = e.target; pX = e.clientX; pY = e.clientY;
		pT = setTimeout(() => { pT = 0; try { preFor(t); } catch (x) {} }, 50);
	}, { capture: true, passive: true });
	document.addEventListener('pointermove', (e) => { if (pT && Math.hypot(e.clientX - pX, e.clientY - pY) > 10) stop(); }, { capture: true, passive: true });
	document.addEventListener('pointercancel', stop, { capture: true, passive: true });
	// 50 毫秒内就松开了（很快的点按）：松开时马上读
	document.addEventListener('pointerup', (e) => { if (!pT) return; stop(); try { preFor(e.target); } catch (x) {} }, { capture: true, passive: true });
}
// 首页数据回来以后，趁空闲在后台把设备、上网统计、流量统计先读好（只读，12/02 用户定），第一次点进去就有数据，进去以后蓝点闪着再更新一次。
// 只做一次；子账号看不了的页、开了面板锁、托管版只放这次的、手机省流量模式不读
let preDone = 0;
function prePages() {
	if (preDone || !token || (typeof LK !== 'undefined' && LK.on) || document.hidden) return;
	try { if (navigator.connection && navigator.connection.saveData) return; } catch (e) {}
	preDone = 1;
	const list = ['dev', 'usage', 'traf'].filter((p) => LOAD[p] && canPage(p) && document.getElementById('p-' + p));
	const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 400));
	const next = () => {
		const p = list.shift();
		if (!p) return;
		if (page === p || PCL[p] || document.hidden || (typeof LK !== 'undefined' && LK.on)) return idle(next);
		Promise.resolve().then(() => LOAD[p](true)).then(() => { if (page !== p) { pcFresh(p); const pg = document.getElementById('p-' + p); if (pg) pg._pre = Date.now(); } }).catch(() => {}).then(() => setTimeout(() => idle(next), 300));
	};
	setTimeout(() => idle(next), 1200);
}
// 更新中的蓝点（顶栏下面右上角）：页面上已经有东西（不是骨架）、在读新数据时闪；很快读完的（0.15 秒内）不闪
let udN = 0, udT = 0;
function udOn() {
	udN++;
	clearTimeout(udT);
	udT = setTimeout(() => {
		if (!udN || document.querySelector('section.page.on .skel, section.page.on .skn')) return;
		let d = document.getElementById('udot');
		if (!d) { d = document.createElement('i'); d.id = 'udot'; d.setAttribute('aria-hidden', 'true'); document.body.appendChild(d); }
		d.classList.add('on');
	}, 150);
}
function udOff() { if (udN > 0) udN--; if (udN) return; clearTimeout(udT); const d = document.getElementById('udot'); if (d) d.classList.remove('on'); }
// 读失败：页面最上面滑出一条「连不上路由器」+ 原因 +「重试」（首页、概览自己有写，不放）；读成功收起来
function pgErrOn(e, p) {
	const pg = document.querySelector('section.page.on');
	if (!pg || pg.id !== 'p-' + p || /^p-(main|home|luci|lfull|chat|term)$/.test(pg.id)) return false;
	const has = !!(PCL[p] || pg.querySelector('[data-stale]'));
	const off = e instanceof OfflineError;
	// 有上次的数据：短原因 + 显示的是上次的数据；没有：完整原因（比如「隧道断开（Cloudflare 1033）…看门狗会在 1 分钟内自动重连」）
	const sub = has ? ((off && e.short ? e.short + ' ' : '') + '显示的是上次的数据') : (e.message || '');
	const html = `<div><b>${off ? '无法连接路由器' : '读取失败'}</b><span class="muted">${esc(sub).replace(/\n/g, '<br>')}</span></div><button class="btn sm" data-pgretry>重试</button>`;
	let b = pg.querySelector(':scope > .pgerr');
	if (b) { b.innerHTML = html; return true; }
	b = document.createElement('div'); b.className = 'card pgerr'; b.setAttribute('role', 'alert'); D0H.set.call(b, html);
	pg.prepend(b);
	if (!RM() && b.animate) { const h = b.offsetHeight; b.style.overflow = 'hidden'; b.animate([{ height: '0px', opacity: 0, marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' }, { height: h + 'px', opacity: 1 }], { duration: 320, easing: MXE }).onfinish = () => { b.style.overflow = ''; }; }
	return true;
}
function pgErrOff(p) {
	const pg = document.getElementById('p-' + p), b = pg && pg.querySelector(':scope > .pgerr');
	if (!b) return;
	if (RM() || !b.animate) return b.remove();
	b.style.overflow = 'hidden';
	b.animate([{ height: b.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' }], { duration: 280, easing: MXE, fill: 'forwards' }).onfinish = () => b.remove();
}
document.addEventListener('click', (e) => { const r = e.target.closest && e.target.closest('[data-pgretry]'); if (!r) return; const p = typeof page === 'string' ? page : ''; pgErrOff(p); try { S.state = null; } catch (x) {} refresh(); });
