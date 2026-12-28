/* ---------- 7.1.1 侧边菜单跟手（用户 12/28 看过演示 design/side-1228 定的，手机那种窄屏）----------
   菜单、遮罩、后面的页面（顶栏、大标题、这一页、快捷栏往右让 22%）按同一根弹簧一起动：
   - 页面任何地方往右拖都能打开，拖的时候跟着手指，松手按速度接着走完；拖一点点弹回去
   - 点菜单：选中的底色先滑到点的那一项，菜单让开、新页面跟着从右边进来，一起动一起停（39-motion.js pgSlide 收 run）
   - 菜单项依次滑进来只有第一次打开时有；分组展开、收起，下面的平滑移开
   每一帧先算好交给 Element.animate，页面正在换、正在读数据也不会卡。
   减少动态效果、不认 translate 的老浏览器：照旧用 10-style.css 里的过渡，只认左边缘 */
const SD = { p: 0, mv: [], run: null, hold: false, drag: false, seen: false, ht: 0, nf: 0 };
const sdOk = () => IND && innerWidth < 900 && !RM() && !!document.body.animate;
const sdX = (p) => Math.max(0, p) * innerWidth * .22;
// 后面跟着让开的几块。原版后台、聊天这几页是钉在屏幕上的，所以一块块移，不移整个 main
const sdBack = () => [$('topbar'), $('udot'), $('ltb'), $('annBar'), document.querySelector('section.page.on'), $('dock')].filter((e) => e && e.getClientRects().length);
const sdT = (p) => (p === 1 ? 'none' : `translateX(${((p - 1) * 100).toFixed(3)}%)`);
function sdSet(p) {
	$('side').style.transform = sdT(p); $('scrim').style.opacity = Math.max(0, Math.min(1, p));
	for (const e of SD.mv) e.style.translate = sdX(p) + 'px 0';
}
// 现在走到哪（正在走的时候按动画的时间算），连同速度
function sdNow() {
	const R = SD.run; if (!R) return [SD.p, 0];
	const f = Math.max(0, Math.min(R.F.length - 1, ((R.an[0].currentTime || 0) - R.wait) * .06)), i = Math.min(R.F.length - 2, Math.floor(f));
	return [R.F[i] + (R.F[i + 1] - R.F[i]) * (f - i), (R.F[i + 1] - R.F[i]) * 60];
}
// 这个元素现在被菜单推开了多少（量位置时要减掉：换页、新手引导）
const sdShift = (el) => (SD.mv.some((m) => m.contains(el)) ? sdX(sdNow()[0]) : 0);
function sdStop() {
	const [p, v] = sdNow(), R = SD.run; SD.p = p; SD.run = null; sdSet(p);
	if (R) R.an.forEach((a) => { try { a.cancel(); } catch (e) {} });
	return v;
}
function sdReady() {
	$('side').classList.add('fx'); $('scrim').classList.add('fx'); document.body.classList.add('sdx');
	for (const e of sdBack()) if (!SD.mv.includes(e)) SD.mv.push(e);
}
function sdEnd(p) {
	SD.p = p; SD.drag = false;
	if (p) return sdSet(p);
	$('side').style.transform = $('scrim').style.opacity = ''; $('side').classList.remove('fx'); $('scrim').classList.remove('fx'); document.body.classList.remove('sdx');
	for (const e of SD.mv) e.style.translate = '';
	SD.mv = [];
}
function sdClear() { if (SD.run) { SD.run.an.forEach((a) => a.cancel()); SD.run = null; } SD.hold = false; sdEnd(0); }
// 弹簧从现在的位置走到 to：每秒 60 帧先算好，不冲过头
function sdFrames(to, v) {
	const F = [SD.p]; let p = SD.p, u = v || 0;
	for (let i = 0; i < 90 && (Math.abs(p - to) > .0015 || Math.abs(u) > .02); i++) { for (let k = 0; k < 8; k++) { u += (330 * (to - p) - 36 * u) / 480; p += u / 480; } F.push(Math.max(0, p)); }
	F.push(to); return { F, D: (F.length - 1) / .06 };
}
function sdPlay(R, to, wait) {
	sdReady();
	const o = { duration: R.D, delay: wait || 0, fill: 'both', easing: 'linear' }, run = Object.assign({ wait: wait || 0 }, R);
	run.an = [$('side').animate(R.F.map((p) => ({ transform: sdT(p) })), o), $('scrim').animate(R.F.map((p) => ({ opacity: Math.min(1, p) })), o), ...SD.mv.map((e) => e.animate(R.F.map((p) => ({ translate: sdX(p) + 'px 0' })), o))];
	SD.run = run; sdSet(to); // 底下先放好最后的样子，动画盖在上面，走完拿掉不会闪
	const fin = () => { if (SD.run !== run) return; SD.run = null; run.an.forEach((a) => { try { a.cancel(); } catch (e) {} }); sdEnd(to); };
	run.an[0].onfinish = fin; setTimeout(fin, run.wait + R.D + 250);
}
// sideOpen 叫的：on 打开还是收起，v 松手时的速度
function sdMove(on, v) {
	if (SD.hold && !on) return; // 正在换页，等新页面放好一起收（sdLeave）
	SD.hold = false;
	if (!sdOk()) { if (SD.p || SD.run) sdClear(); return; }
	if (!on && !SD.p && !SD.run) { if (SD.mv.length) sdEnd(0); return; }
	const u = sdStop(); sdPlay(sdFrames(on ? 1 : 0, v == null ? u : v), on ? 1 : 0);
}
/* 换页：菜单先停在原地等新页面放好（最多 0.7 秒），再跟新页面一起走 */
function sdHold() {
	if (!sdOk()) return false;
	sdStop(); sdReady(); SD.p = SD.p || 1; sdSet(SD.p); SD.hold = true;
	clearTimeout(SD.ht); SD.ht = setTimeout(() => { if (SD.hold) { SD.hold = false; sdMove(false); } }, 700);
	return true;
}
function sdLeave(wait) {
	if (!SD.hold) return null;
	SD.hold = false; clearTimeout(SD.ht);
	const R = sdFrames(0, 0), p0 = R.F[0] || 1; wait = Math.max(0, Math.round(wait));
	return { F: R.F.map((p) => p / p0), D: R.D, wait, o: { duration: R.D, delay: wait, fill: 'both', easing: 'linear' }, go: () => sdPlay(R, 0, wait) };
}
addEventListener('resize', () => { if (!SD.p && !SD.run) return; if (!sdOk()) sdClear(); else if (!SD.run) sdSet(SD.p); });
// 菜单项依次滑进来：这次打开面板后第一次点开时有，以后马上能点
function sdFirst() { if (SD.seen) return; SD.seen = true; SD.nf = performance.now(); $('side').classList.add('nf'); setTimeout(() => $('side').classList.remove('nf'), 700); }

/* ---------- 选中的底色滑过去：路上拉长一点，到了轻轻压扁再弹回 ---------- */
const sdOn = () => $$('#sidenav button[data-p].on').find((b) => b.offsetHeight) || null;
function sdMark(a) {
	const nav = $('sidenav'), b = sdOn();
	if (!b || a === b || !a.isConnected || !nav.animate || RM()) return false;
	const n = nav.getBoundingClientRect(), A = a.getBoundingClientRect(), B = b.getBoundingClientRect();
	const x = A.left + A.width / 2 - B.left - B.width / 2, y = A.top + A.height / 2 - B.top - B.height / 2, w = A.width / B.width, h = A.height / B.height, s = Math.min(.5, Math.abs(y) / 500);
	nav.querySelectorAll('.navth').forEach((e) => e.remove());
	const t = document.createElement('i'); t.className = 'navth'; t.setAttribute('aria-hidden', 'true');
	t.style.cssText = `left:${B.left - n.left}px;top:${B.top - n.top + nav.scrollTop}px;width:${B.width}px;height:${B.height}px`;
	nav.classList.add('mv'); nav.appendChild(t);
	const end = () => { if (!t.isConnected) return; t.remove(); if (!nav.querySelector('.navth')) nav.classList.remove('mv'); };
	t.animate([
		{ transform: `translate(${x}px,${y}px) scale(${w},${h})`, easing: 'cubic-bezier(.3,.1,.6,1)' },
		{ transform: `translate(${x / 2}px,${y / 2}px) scale(${(1 + w) / 2 * (1 - s * .06)},${(1 + h) / 2 * (1 + s)})`, offset: .42, easing: 'cubic-bezier(.2,.6,.3,1)' },
		{ transform: 'scale(1.012,.93)', offset: .78 }, { transform: 'none' }], { duration: 320 }).onfinish = end;
	setTimeout(end, 600);
	return true;
}

/* ---------- 分组展开、收起：高度平滑变，下面的跟着移，里面的淡入淡出 ---------- */
function navFold(box, on) {
	const g = box.querySelector(':scope>.ngb'), i = g && g.firstElementChild;
	if (!i || !g.animate || RM()) { box.classList.toggle('open', on); return on; }
	const h0 = g.offsetHeight; (g._an || []).forEach((a) => a.cancel());
	box.classList.toggle('open', on); g.classList.add('fold');
	const h1 = on ? g.offsetHeight : 0, E = 'cubic-bezier(.2,.7,.3,1)', D = on ? 300 : 260;
	const a = g.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: D, easing: E, fill: 'both' });
	const b = i.animate(on ? [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: on ? D : 200, easing: E, fill: 'both' });
	const an = g._an = [a, b], fin = () => { if (g._an !== an) return; g._an = null; g.classList.remove('fold'); an.forEach((x) => x.cancel()); };
	a.onfinish = fin; setTimeout(fin, D + 250);
	return on;
}

/* ---------- 手指 ----------
   从菜单进的页面和首页：任何地方往右拖打开。从别的页面点进来的（左上角是返回）：照旧只有左边缘右滑，是返回（12/07）。
   苹果手机在 Safari 浏览器里：左边缘归 Safari 自己的侧滑返回，面板不抢。输入框、滑块、快捷栏、能横着滚的（表格、代码、一排按钮）归它们自己 */
const SD_OWN = 'input,textarea,select,iframe,[contenteditable],.dock,.lqdl,.lqsl,.term';
function sdOwn(t) {
	for (let e = t; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
		if (e.matches(SD_OWN)) return true;
		const c = getComputedStyle(e);
		if (/auto|scroll/.test(c.overflowX) && (e.scrollWidth > e.clientWidth + 2 || !/pan-y/.test(c.touchAction))) return true;
	}
	return false;
}
{
	const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	const SOLO = (() => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })();
	const isOpen = () => $('side').classList.contains('open');
	const busy = () => SD.hold || !!document.querySelector('.modal,.tour,.axbig') || $('app').classList.contains('hidden') || document.body.classList.contains('locked') || (typeof LK !== 'undefined' && LK.on);
	let d = null;
	const lift = (v) => { // 松手：甩得快看方向，慢慢放看过没过一半
		const g = d; d = null; if (!g || !g.on) return;
		document.body.classList.remove('sdg'); SD.drag = false;
		const on = v == null ? g.open : v > 1.1 ? true : v < -1.1 ? false : SD.p > .45;
		sideOpen(on, v || 0);
	};
	addEventListener('touchstart', (e) => {
		if (d && d.on) return lift(); // 又放了一根手指：回原来的样子
		d = null; if (e.touches.length !== 1 || innerWidth >= 900) return;
		const t = e.touches[0], open = isOpen(), edge = t.clientX < 24 && !(e.target.closest && e.target.closest('.dock'));
		if (!open && ((IOS && !SOLO && t.clientX < 24) || busy())) return;
		d = { x0: t.clientX, y0: t.clientY, t0: e.timeStamp, t: e.target, open, edge, on: false };
	}, { passive: true });
	addEventListener('touchmove', (e) => {
		if (!d || d.no) return;
		const t = e.touches[0], dx = t.clientX - d.x0, dy = t.clientY - d.y0;
		if (!d.on) {
			if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
			// 竖着的、往反方向的、子页面、老办法的：这一下不跟手（左边缘的在松手时照旧认）
			if (Math.abs(dx) < Math.abs(dy) * 1.2 || (d.open ? dx > 0 : dx < 0) || !sdOk() || (!d.open && hsSub()) || sdOwn(d.t) || String(getSelection() || '')) { d.no = true; return; }
			d.on = SD.drag = true; sdStop(); sdReady(); document.body.classList.add('sdg');
			if (!d.open) { SD.seen = true; navMark(); if (window.sideSwShow) sideSwShow(); }
			d.p = SD.p; d.x = d.lx = d.x0 + (dx > 0 ? 10 : -10); d.lt = d.t0; d.v = 0; d.w = $('side').offsetWidth;
			$$('main x-rip, .top x-rip').forEach((x) => x.remove());
		}
		const dt = Math.max(1, e.timeStamp - d.lt), p = d.p + (t.clientX - d.x) / d.w;
		d.v = d.v * .5 + (t.clientX - d.lx) / dt * .5; d.lx = t.clientX; d.lt = e.timeStamp;
		SD.p = p > 1 ? 1 + (p - 1) * .12 : Math.max(0, p); sdSet(SD.p);
	}, { passive: true });
	addEventListener('touchend', (e) => {
		if (!d) return;
		if (d.on) return lift(e.timeStamp - d.lt > 90 ? 0 : d.v * 1000 / d.w);
		const c = e.changedTouches[0], dx = c.clientX - d.x0, dy = Math.abs(c.clientY - d.y0), g = d; d = null;
		if (dx > 60 && dy < 80 && g.edge && !isOpen()) { if (hsSub()) history.back(); else sideOpen(true); return; } // 12/07 点进来的返回，菜单进的开菜单
		if (dx < -60 && dy < 80 && g.open) sideOpen(false);
	}, { passive: true });
	addEventListener('touchcancel', () => { if (d && d.on) lift(); d = null; }, { passive: true });
}
