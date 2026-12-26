/* ---------------- 7.1.1 第 36 项：几张专门的弹窗用的零件（演示在内部仓库 design/popup-1226/弹窗-液态版.html） ----------------
   · 一张弹窗里能一页页往里走：lqPush 新页从右边推进来、旧页往左让开变暗，lqPop 反过来（12/02 定的换页；不淡入淡出，中间不会发白）
   · 圆环（限速转盘、暂停时长、24 小时圈）lqRing，两个能自己填的格子 lqNf，快捷分段 lqChips
   · 一行一个的菜单按住能上下滑着选 */
const LQ_IC = {
	back: '<path d="M14.5 5.5L8 12l6.500 6.500"/>', pz: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>', sp: '<path d="M4.500 17a8.500 8.500 0 1 1 15 0M12 13.500l3.500-4"/>', pl: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.500 2M9 2.500h6"/>',
	px: '<path d="M4 11l16-7-7 16-2-7z"/>', cn: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>', ed: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', own: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
	link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>', node: '<path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>', up: '<path d="M12 19V6M6 11l6-6 6 6"/>', ck: '<path d="M5 12.500l4.600 4.500L19 7.500"/>', dn: '<path d="M6 9.500l6 6 6-6"/>', img: '<path d="M4 5h16v14H4zM20 15l-4.500-4.500L7 19"/><path d="M9 10h.01"/>', auto: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18.500 16.500v4M16.500 18.500h4"/>',
};
const lqX = '<button class="btn sm lqx" data-v="close">关闭</button>', lqBk = `<button class="lqbk" data-lqb aria-label="返回">${mIc(LQ_IC.back)}</button>`;
const lqClamp = (x, a, b) => Math.min(b, Math.max(a, x)), lqBuzz = (n) => { if (navigator.vibrate) try { navigator.vibrate(n); } catch (e) {} };
/* 弹簧：随时能改目标，速度接着走 */
class LqSp {
	constructor(x, f = .42, z = .8) { this.x = this.t = x; this.v = 0; this.set(f, z); }
	set(f, z) { this.k = (6.283 / f) ** 2; this.c = 2 * z * 6.283 / f; return this; }
	step(d) { if (RM()) { this.x = this.t; this.v = 0; return; } for (let i = 0; i < 4; i++) { this.v += (this.k * (this.t - this.x) - this.c * this.v) * d / 4; this.x += this.v * d / 4; } }
	still(e = .3) { return Math.abs(this.t - this.x) < e && Math.abs(this.v) < e * 12; }
}
const LQL = new Set(); let lqRaf = 0, lqLast = 0;
function lqTick(now) { const d = lqClamp((now - lqLast) / 1000, .001, .034); lqLast = now; LQL.forEach((f) => { if (f(d) === false) LQL.delete(f); }); lqRaf = LQL.size ? requestAnimationFrame(lqTick) : 0; }
function lqRun(f) { LQL.add(f); if (!lqRaf) { lqLast = performance.now(); lqRaf = requestAnimationFrame(lqTick); } }

/* ---------- 一页 ----------
   def：{ ic 图标路径, tile 整块图标的 HTML, t 标题, sub, body, foot, k 主色编号, on(页, 完成时叫, 弹窗) }。单独打开和从别的页推进来用同一份 */
const lqPgHtml = (o, back) => `<div class="sheethead lqh">${back ? lqBk : o.tile || (o.ic ? `<i class="lqi">${mIc(o.ic)}</i>` : '')}<div class="lqtx"><h3 class="ell">${esc(o.t)}</h3>${o.sub != null ? `<span class="muted ell" data-lqs>${esc(o.sub)}</span>` : ''}</div>${o.act || ''}${back || o.nox ? '' : lqX}</div>
	<div class="lqb">${o.body}</div>${o.foot ? `<div class="btngrid lqft${/<button/g.test(o.foot) && o.foot.match(/<button/g).length === 1 ? ' one' : ''}">${o.foot}</div>` : ''}`;
function lqMount(el, o, done, m) {
	if (o.k) el.style.setProperty('--k', `var(--lq${o.k})`);
	el.addEventListener('click', (e) => { if (e.target.closest('[data-lqb],[data-lqc]')) { e.stopPropagation(); done(); } });
	if (o.on) o.on(el, done, m); lqSlide(m);
}
const lqSheet = (o, opts) => modal(`<div class="lqpg">${lqPgHtml(o)}</div>`, (m, close) => { if (o.lock) m.dataset.typed = '1'; lqMount(m.querySelector('.lqpg'), o, () => close(null), m); }, { ...opts, cls: 'nar pgs' + (opts && opts.compact ? '' : ' free') });
// 换页：A 现在的大小 → 新页的大小，弹窗的边跟着走；两页一起动
function lqTurn(m, inn, out, fwd, end, A) {
	const b = m.firstElementChild; A = A || lqRect(b.getBoundingClientRect()); b._push = (b._push || 0) + 1; const id = b._push;
	const N = fwd ? inn : out, O = fwd ? out : inn; // N 从右边来的那页，O 左边那页
	if (!out.classList.contains('lqabs')) { out.style.height = out.offsetHeight + 'px'; out.classList.add('lqabs'); } inn.classList.remove('lqoff', 'lqabs'); inn.style.height = '';
	const B = lqRect(b.getBoundingClientRect()), fin = () => { b.style.height = ''; N.style.zIndex = O.style.zIndex = ''; inn.classList.remove('lqgrow'); if (sh) sh.remove(); end(); lqSlide(m); requestAnimationFrame(() => requestAnimationFrame(() => { if (b._push === id) b._push = 0; })); };
	let sh = null; if (!lqOk(b) || !B.height) return fin();
	const H = Math.max(A.height, B.height); b.style.height = H + 'px'; inn.classList.add('lqgrow'); if (!fwd) out.style.height = H + 'px';
	const S = lqRect(b.getBoundingClientRect()), D = 440, s = lqSpring(fwd ? .4 : .36, .92, D), o = { duration: D, easing: 'linear' }, w = S.width;
	O.style.zIndex = '1'; N.style.zIndex = '3'; sh = document.createElement('i'); sh.className = 'lqshade'; b.append(sh);
	const q = s.map((p) => fwd ? p : 1 - p); N.animate(q.map((p) => ({ transform: `translateX(${((1 - p) * w).toFixed(1)}px)` })), o); O.animate(q.map((p) => ({ transform: `translateX(${(-p * w * .28).toFixed(1)}px)` })), o); sh.animate(q.map((p) => ({ opacity: lqClamp(p, 0, 1).toFixed(3) })), o);
	if (b._lqa) b._lqa.cancel(); if (b._lqg) b._lqg.cancel();
	b._lqp = b.animate(lqFrames(A, B, 30, 30, s, S), o); let dn = 0; b._lqp.onfinish = b._lqp.oncancel = () => { if (dn) return; dn = 1; fin(); };
}
function lqSettle(b) { if (b._lqp && b._lqp.playState === 'running') b._lqp.finish(); b.getAnimations && b._lqp && b._lqp.onfinish && b._lqp.onfinish(); b._lqp = null; }
function lqPush(m, o) {
	const b = m.firstElementChild; lqSettle(b); const O = b.querySelector(':scope>.lqpg:not(.lqoff)'), N = document.createElement('div'); N.className = 'lqpg lqin'; N.innerHTML = lqPgHtml(o, true);
	const A = lqRect(b.getBoundingClientRect()); O.style.height = O.offsetHeight + 'px'; O.classList.add('lqabs'); b.append(N); // 先量好旧页和弹窗多大，再放新页（放进去以后会互相挤）
	document.activeElement && document.activeElement.blur && document.activeElement.blur(); b.scrollTop = 0; delete m.dataset.typed; const st = m._lqst = m._lqst || []; st.push({ O, N }); m._pop = () => lqPop(m);
	lqMount(N, o, () => lqPop(m), m); lqTurn(m, N, O, true, () => { O.classList.add('lqoff'); O.classList.remove('lqabs'); O.style.height = ''; }, A);
	return N;
}
function lqPop(m) {
	const b = m.firstElementChild, st = m._lqst || [], x = st.pop(); if (!x || m.classList.contains('closing')) return; lqSettle(b); if (!st.length) m._pop = null; delete m.dataset.typed;
	document.activeElement && document.activeElement.blur && document.activeElement.blur(); if (x.back) setTimeout(x.back, 90); lqTurn(m, x.O, x.N, false, () => x.N.remove());
}
// 文字变了：旧的往上淡出，新的从下面淡入（12/02 定的）
function lqTxt(el, t) { if (!el || el.textContent === t) return; if (RM() || !el.animate) { el.textContent = t; return; } el._lqt = t; el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-5px)' }], { duration: 120, easing: 'ease-in' }).onfinish = () => { el.textContent = el._lqt; el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' }); }; }
const lqShake = (el) => { lqBuzz(12); if (el.animate && !RM()) el.animate([{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' }); };

/* ---------- 菜单按住能上下滑着选：高亮跟着手指，松手就是选它（内容要滚动的弹窗不用，照旧滑动） ---------- */
function lqSlide(m) {
	const b = m && m.firstElementChild; if (!b || !m.classList.contains('nar')) return;
	requestAnimationFrame(() => $$('.mlist', b).forEach((l) => { const s = l.closest('.lqb') || b; l.classList.toggle('lqsl', s.scrollHeight <= s.clientHeight + 2 && !l.classList.contains('lqno')); }));
}
{
	let S = null, eat = 0;
	const rows = (b) => $$('.mlist.lqsl .mact', b).filter((x) => x.offsetParent), hit = (l, e) => l.find((x) => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom && e.clientX > r.left - 24 && e.clientX < r.right + 24; });
	const put = (el) => { const b = S.b; if (!S.hl) { S.hl = document.createElement('i'); S.hl.className = 'lqhl'; (el.closest('.lqb') || b).append(S.hl); } const p = S.hl.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect(), y = r.top - p.top + S.hl.parentElement.scrollTop; S.hl.style.cssText += `;left:${r.left - p.left}px;width:${r.width}px;height:${r.height}px`; if (!S.y) { S.y = new LqSp(y, .24, .86); } S.y.t = y; const s = S; lqRun((d) => { if (!s.hl) return false; s.y.step(d); s.hl.style.transform = `translateY(${s.y.x.toFixed(1)}px)`; return !s.y.still(.2); }); };
	const stop = () => { if (S && S.hl) { const h = S.hl; S.hl = null; h.style.opacity = 0; setTimeout(() => h.remove(), 180); } S = null; };
	addEventListener('pointerdown', (e) => { eat = 0; stop(); const a = !e.button && e.target.closest && e.target.closest('.modal:not(.closing) .mlist.lqsl .mact'); if (a) S = { id: e.pointerId, b: a.closest('.modalbox'), a, y0: e.clientY, l: null, on: a }; }, true);
	addEventListener('pointermove', (e) => { if (!S || e.pointerId !== S.id) return; if (!S.l) { if (Math.abs(e.clientY - S.y0) < 8) return; S.l = rows(S.b); $$('x-rip', S.a).forEach((x) => x.remove()); put(S.a); } const h = hit(S.l, e) || null; if (h === S.on) return; S.on = h; if (h) { put(h); S.hl.style.opacity = 1; lqBuzz(4); } else if (S.hl) S.hl.style.opacity = 0; }, true);
	addEventListener('pointerup', (e) => { if (!S || e.pointerId !== S.id) return; const s = S; stop(); if (s.l) { eat = performance.now() + 400; if (s.on && s.on.isConnected) setTimeout(() => s.on.click(), 0); } }, true);
	addEventListener('pointercancel', stop, true);
	addEventListener('click', (e) => { if (eat && e.isTrusted && performance.now() < eat) { eat = 0; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}

/* ---------- 圆环 ----------
   o：{ ticks 刻度, two 两头都能拖, arc 不满一圈的起止角度, get 现在在哪, text 中间的字, set(角度, 哪一头, 刚按下), move 整段拖, nudge 键盘 } */
const lqPT = (r, a) => { const q = (a - 90) * Math.PI / 180; return [110 + r * Math.cos(q), 110 + r * Math.sin(q)]; };
const lqAR = (r, a, b) => { const p = (t) => lqPT(r, t).map((x) => x.toFixed(2)).join(' '), d = b - a; return d >= 359.5 ? `M${p(a)}A${r} ${r} 0 1 1 ${p(a + 180)}A${r} ${r} 0 1 1 ${p(a + 359.99)}` : `M${p(a)}A${r} ${r} 0 ${d > 180 ? 1 : 0} 1 ${p(b)}`; };
const lqDial = (label, two, arc) => `<div class="lqdl${arc ? ' arc' : ''}" role="slider" tabindex="0" aria-label="${label}"><svg viewBox="0 0 220 220" aria-hidden="true"><g class="tg"></g><path class="tk"/><path class="va"/><circle class="kn k1" r="8"/>${two ? '<circle class="kn k2" r="8"/>' : ''}</svg><div class="dc"><b></b><span></span></div><div class="du"></div></div>`;
function lqRing(B, o) {
	const D = B.querySelector('.lqdl'), R = 98, q = (c) => D.querySelector(c), A = o.arc || [0, 360], a = new LqSp(A[0], .5, .72), b = new LqSp(A[0], .5, .72), kr = new LqSp(8, .26, .6); let h = '';
	for (const t of o.ticks) { const [x, y] = lqPT(80, t.a), [u, v] = lqPT(t.h ? 73.5 : 76, t.a); h += `<line class="ti${t.h ? ' h' : ''}" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/>`; if (t.t) { const [m, n] = lqPT(t.t.length > 2 ? 59 : 63, t.a); h += `<text x="${m}" y="${n}">${t.t}</text>`; } }
	q('.tg').innerHTML = h; q('.tk').setAttribute('d', lqAR(R, A[0], A[1]));
	const paint = () => { const s = o.two ? a.x : A[0], e = o.two ? (b.x <= a.x ? b.x + 360 : b.x) : Math.max(A[0] + .1, b.x); q('.va').setAttribute('d', lqAR(R, s, e)); const f = (k, t) => { const [x, y] = lqPT(R, t), c = q(k); c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', Math.max(4, kr.x)); }; f('.k1', e); if (o.two) f('.k2', s); };
	const loop = (d) => { if (!D.isConnected) return false; a.step(d); b.step(d); kr.step(d); paint(); return !(a.still(.05) && b.still(.05) && kr.still(.02)); }, go = () => lqRun(loop);
	const txt = () => { const [t, u, c, z] = o.text(), x = q('.dc b'), y = q('.dc span'); q('.du').textContent = z || ''; if (x.textContent !== t) x.textContent = t; x.className = c || ''; if (y.textContent !== u) y.textContent = u; D.setAttribute('aria-valuetext', t + ' ' + u); };
	const api = { sync(first) { const v = o.get(); if (o.two) { a.t = v[0]; b.t = v[1]; if (first) { a.x = v[0]; b.x = v[1]; } } else { b.t = v; if (first) b.x = v; } txt(); if (first) paint(); else go(); } };
	let id = null, w = 0, last = 0; const ang = (e) => { const r = D.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) * 180 / Math.PI; }, df = (x, y) => ((x - y + 540) % 360 + 360) % 360 - 180, md = (x) => (x % 360 + 360) % 360;
	D.addEventListener('pointerdown', (e) => {
		if (e.button) return; const r = D.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / r.width * 220; if (d < 58 || d > 126) return; // 中间和外面不算
		const f = document.activeElement; if (f && f.tagName === 'INPUT') f.blur();
		e.stopPropagation(); id = e.pointerId; try { D.setPointerCapture(id); } catch (x) {} last = ang(e); D.classList.add('hold');
		if (o.two) { const v = o.get(), x = Math.abs(df(last, v[0])), y = Math.abs(df(last, v[1])); w = Math.min(x, y) < 16 ? (x < y ? 0 : 1) : 2; if (w === 2 && md(last - v[0]) > md(v[1] - v[0])) w = x < y ? 0 : 1; if (w < 2) o.set(last, w); } else o.set(last, 0, 1);
		kr.t = 10.5; a.set(.2, .9); b.set(.2, .9); api.sync();
	});
	D.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const n = ang(e); if (o.two && w === 2) last += o.move(df(n, last)); else { last = n; if (o.set(n, w, 0)) lqBuzz(3); } api.sync(); });
	const up = (e) => { if (e.pointerId !== id) return; id = null; D.classList.remove('hold'); kr.t = 8; a.set(.5, .72); b.set(.5, .72); api.sync(); };
	D.addEventListener('pointerup', up); D.addEventListener('pointercancel', up);
	D.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); o.nudge(k); api.sync(); } });
	api.sync(1); return api;
}
/* ---------- 两个能自己填的格子：[名字, input 的属性, 单位]。时间的显示用一个 b 盖着（各家浏览器的时间框长得不一样） ---------- */
const lqNf = (l) => `<div class="lqnf">${l.map((x) => `<label><span>${x[0]}</span><div>${/type="time"/.test(x[1]) ? '<b></b>' : ''}<input ${x[1]} autocomplete="off">${x[2] ? `<em>${x[2]}</em>` : ''}</div></label>`).join('')}</div>`;
const lqMin = (t) => { const m = /^(\d+):(\d+)/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }, lqHm = (m) => { m = ((m % 1440) + 1440) % 1440; return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const lqDur = (m) => { const h = m / 60 | 0, n = m % 60; return (h ? h + ' 小时' : '') + (h && n ? ' ' : '') + (n || !h ? n + ' 分钟' : ''); }, lqDurS = (m) => (m > 60 && m % 60 ? lqDur(m).replace('分钟', '分') : lqDur(m)), lqNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function lqFields(B, up) {
	const l = $$('.lqnf label', B), i = l.map((x) => x.querySelector('input'));
	i.forEach((x, k) => {
		if (x.type === 'time') x.addEventListener('click', () => { try { x.showPicker(); } catch (e) {} }); else x.addEventListener('focus', () => setTimeout(() => { try { x.select(); } catch (e) {} }, 0));
		x.addEventListener('input', () => { l[k].classList.remove('er'); up(k, x.value); }); x.addEventListener('keydown', (e) => { if (e.key === 'Enter') x.blur(); });
	});
	return { l, i, ok: () => l.forEach((x) => x.classList.remove('er')), time: (k, t) => { i[k].value = t; l[k].querySelector('b').textContent = t || '—'; }, bad: (k) => { l[k].classList.add('er'); i[k].focus(); lqShake(l[k]); } };
}
const lqChips = (l) => `<div class="lqch"><i class="sb" style="width:calc((100% - 6px)/${l.length})"></i>${l.map((x) => `<button type="button">${x}</button>`).join('')}</div>`;
const lqChipOn = (B, i) => { const s = B.querySelector('.lqch .sb'); s.style.opacity = i < 0 ? 0 : 1; if (i >= 0) s.style.transform = `translateX(${i * 100}%)`; $$('.lqch button', B).forEach((x, k) => { x.classList.toggle('on', k === i); x.setAttribute('aria-pressed', k === i); }); };
