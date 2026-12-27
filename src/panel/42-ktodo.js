/* ---------- 7.1.1 首页待办叠在一起（用户 12/27 选 B，演示 design/todo-1227/）----------
   首页 #kmHome 和 AI 对话 #kmAic 共用。几件待办叠成一摞，最要紧的在最前，后面的露出一条边；点空白处散开，再点收起；处理完往左收走，后面的补上来。
   tdDraw(放哪, [{ id, i 图标, c 颜色 b 蓝 r 红 w 橙 g 绿, t 标题, s: [一行行说明], b: [[data-ko 或 data-km, 值, 字, 是不是主按钮]], x: 忽略那个, tall: 按钮放下面 }])
   同一件（id 一样）只换变了的字，不重新进场。位置靠量高度算（绝对定位），离开这一页时量不到，回来由 ResizeObserver 再摆一次 */
const TD = {}, TD_E = 'cubic-bezier(.3,1.35,.5,1)', TD_P = ' pathLength="1"';
const tdSvg = (p, w) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const TD_I = {
	clock: `<circle cx="12" cy="12" r="8.4"${TD_P}/><path d="M12 7.2V12l3.2 2.1"${TD_P}/>`,
	cloud: `<path d="M7.4 18.4a4.3 4.3 0 0 1-.5-8.5 5.6 5.6 0 0 1 10.9 1 3.8 3.8 0 0 1-.6 7.5z"${TD_P}/>`,
	done: `<circle cx="12" cy="12" r="8.4"${TD_P}/><path d="M8.2 12.3l2.6 2.6 5-5.4"${TD_P}/>`,
	fail: `<circle cx="12" cy="12" r="8.4"${TD_P}/><path d="M12 7.6v5.2M12 16.2v.1"${TD_P}/>`,
	find: `<circle cx="10.8" cy="10.8" r="6.4"${TD_P}/><path d="M15.6 15.6l4.4 4.4"${TD_P}/>`,
	node: `<circle cx="12" cy="12" r="8.4"${TD_P}/><path d="M3.8 12h16.4M12 3.6c2.6 2.4 3.7 5.2 3.7 8.4s-1.1 6-3.7 8.4c-2.6-2.4-3.7-5.2-3.7-8.4s1.1-6 3.7-8.4z"${TD_P}/>`,
	flap: `<path d="M3.4 12.6h4l2.6-7 4.2 13 2.6-6h3.8"${TD_P}/>`,
	sub: `<rect x="4.4" y="5.6" width="15.2" height="14" rx="3"${TD_P}/><path d="M4.6 10.2h14.8M8.6 3.6v3.6M15.4 3.6v3.6"${TD_P}/>`,
	mem: `<rect x="6.2" y="6.2" width="11.6" height="11.6" rx="2.4"${TD_P}/><path d="M9.5 3.4v2.8M14.5 3.4v2.8M9.5 17.8v2.8M14.5 17.8v2.8M3.4 9.5h2.8M3.4 14.5h2.8M17.8 9.5h2.8M17.8 14.5h2.8"${TD_P}/>`,
	up: `<path d="M12 19.4V5.2M5.8 11.2L12 5l6.2 6.2"${TD_P}/>`,
	tip: `<path d="M8.6 15.4a5.9 5.9 0 1 1 6.8 0c-.6.5-.9 1.1-.9 1.8h-5c0-.7-.3-1.3-.9-1.8z"${TD_P}/><path d="M10.2 20.2h3.6"${TD_P}/>`
};
const TD_X = tdSvg('<path d="M6 6l12 12M18 6L6 18"/>', 2.2), TD_OK = tdSvg(`<path d="M5.5 12.6l4.2 4.2 8.8-9.2"${TD_P}/>`, 2.8);
const tdTx = (x) => `<b>${esc(x.t)}</b>${x.s.map((y) => `<span>${esc(y)}</span>`).join('')}`;
const tdBt = (x) => x.b.map(([a, v, t, p]) => `<button type="button" class="btn sm${p ? ' primary' : ''}" data-${a}="${v}">${t}</button>`).join('') + (x.x ? `<button type="button" class="tdx" data-${x.x[0]}="${x.x[1]}">${TD_X}<span>忽略</span></button>` : '');
const tdRows = (w) => [...w.children].filter((e) => e.classList.contains('tdc') && !e.classList.contains('bye'));
// 摆位置。quick：直接到位，不走过渡（第一次摆、转屏、回到这一页）
function tdPlace(box, quick) {
	const w = box && box.firstElementChild, S = box && TD[box.id]; if (!w || !w.offsetParent) return;
	const L = tdRows(w), n = L.length, open = S.open && n > 1; if (quick) { w.classList.add('nt'); box.style.transition = 'none'; }
	const H = L.map((e) => e.firstElementChild.offsetHeight), more = Math.min(n - 1, 2) * 8; let y = 0;
	L.forEach((e, i) => {
		const back = !open && i > 0;
		e.style.zIndex = 9 - Math.min(i, 8); e.classList.toggle('back', back); e.classList.toggle('deep', back && i > 2);
		e.style.setProperty('--n', back ? Math.min(i, 2) : 0);
		e.style.height = (open ? H[i] : H[0]) + 'px'; e.style.transform = open ? `translateY(${y}px)` : `translateY(${Math.min(i, 2) * 8}px) scale(${1 - Math.min(i, 2) * .05})`;
		y += H[i] + 8;
	});
	w.classList.toggle('many', n > 1); w.classList.toggle('open', open);
	const m = w.querySelector('.tdm'); m.hidden = n < 2; m.setAttribute('aria-expanded', open); m.setAttribute('aria-label', open ? '收起' : '还有 ' + (n - 1) + ' 件');
	const all = n ? (open ? y - 8 : H[0] + more) : 0; w.style.height = all + 'px'; box.style.height = all ? all + (parseFloat(getComputedStyle(w).marginBottom) || 0) + 'px' : '0px';
	S.w = box.offsetWidth; S.set = 1;
	if (quick) { void w.offsetHeight; w.classList.remove('nt'); box.style.transition = ''; }
}
function tdDraw(id, L) {
	const box = $(id), S = TD[id] || (TD[id] = { open: false, ids: [], hold: 0, w: 0, set: 0 }); if (!box || S.hold) return; // 按钮正在转圈、画勾：做完 tdRun 会再画一次
	let w = box.firstElementChild; if (!w && !L.length) { S.ids = []; return; }
	const fresh = !w; // 这一块刚建出来（换页、AI 对话重画）
	if (fresh) {
		w = document.createElement('div'); w.className = 'tds'; w.setAttribute('data-nomx', ''); w.innerHTML = '<button type="button" class="tdm" hidden></button>'; box.classList.add('tdb'); box.style.height = '0px'; box.appendChild(w); void box.offsetHeight; S.set = 0; // 先定住 0，不然高度没有起点，下面的卡片会一下子跳下去
		if (window.ResizeObserver) new ResizeObserver(() => { if (box.isConnected && box.offsetWidth && (box.offsetWidth !== S.w || !S.set)) tdPlace(box, true); }).observe(box); else { addEventListener('resize', () => tdPlace(box, true)); setInterval(() => { if (!S.set) tdPlace(box, true); }, 800); }
	}
	const was = S.ids, seen = w.offsetParent && !RM() && w.animate, old = new Map(tdRows(w).map((e) => [e.dataset.id, e])), neu = [];
	L.forEach((x, i) => {
		let e = old.get(x.id); const k = JSON.stringify([x.t, x.s]), kb = tdBt(x), tall = !!x.tall || x.b.length > 1 || (x.b.length > 0 && x.s.length > 1);
		if (e) old.delete(x.id);
		else {
			e = document.createElement('div'); e.className = 'tdc kmr'; e.dataset.id = x.id; e.innerHTML = `<div class="tdin"><div class="tdi">${tdSvg(TD_I[x.i])}</div><div class="kmt">${tdTx(x)}</div><div class="kmb">${kb}</div></div>`; e._k = k; e._b = kb; if (!was.includes(x.id)) { neu.push(e); e.classList.add('pen'); }
		}
		e.dataset.c = x.c; e.classList.toggle('tall', tall); e.classList.toggle('hasx', !!x.x);
		if (e._k !== k) { const t = e.querySelector('.kmt'); e._k = k; t.innerHTML = tdTx(x); if (seen) t.animate([{ opacity: .2 }, { opacity: 1 }], 250); }
		if (e._b !== kb) { e._b = kb; e.querySelector('.kmb').innerHTML = kb; }
		const at = tdRows(w)[i]; if (at !== e) w.insertBefore(e, at || w.querySelector('.tdm'));
	});
	// 没了的往左收走
	old.forEach((e) => { e.classList.add('bye'); if (!seen) return e.remove(); e.style.zIndex = 10; e.style.opacity = 0; e.style.transform += ' translateX(-56px)'; setTimeout(() => e.remove(), 440); });
	if (L.length < 2) S.open = false; S.ids = L.map((x) => x.id);
	const first = !was.length || fresh; tdPlace(box, first && !neu.length);
	if (!L.length) setTimeout(() => { if (!S.ids.length && box.firstElementChild === w) w.remove(); }, seen ? 460 : 0);
	if (!seen || !neu.length) return;
	// 进场：整摞从上面落下来（下面的卡片先让开 0.17 秒，两边的字不叠在一起）；已经有的时候只落新来的那张
	const go = (e, a, z) => e.animate([{ opacity: 0, transform: a }, { opacity: 1, transform: z }], { duration: 560, delay: first || S.open ? 170 : 0, easing: TD_E, fill: 'backwards' });
	if (first) go(w, 'translateY(-22px) scale(.95)', 'none'); else neu.forEach((e) => { if (!e.classList.contains('back')) go(e, e.style.transform + ' translateY(-22px) scale(.95)', e.style.transform); });
}
// 点空白处：散开、收起。按钮照旧由 data-ko、data-km 那两处管
document.addEventListener('click', (e) => {
	const w = e.target.closest('.tds.many'); if (!w || (e.target.closest('button,a') && !e.target.closest('.tdm'))) return;
	const box = w.parentElement, S = TD[box.id]; if (!S) return; S.open = !S.open;
	if (S.open) tdRows(w).slice(1).forEach((x) => { x.classList.remove('pen'); void x.offsetWidth; x.classList.add('pen'); }); // 后面那几张露出来时图标也一笔画出
	tdPlace(box);
});
// 点了按钮：转圈，做成了主按钮画一个勾再收走；这段时间那一摞不重画。没做成照旧弹原因、按钮变回来
const tdRun = (b, fn, tick) => busy(b, async () => {
	const box = b.closest('.tdb'), S = box && TD[box.id], put = (h, c) => { if (!b.isConnected) return; const n = b.cloneNode(false); n.style.width = b.offsetWidth + 'px'; n.removeAttribute('data-ko'); n.removeAttribute('data-km'); n.innerHTML = h; if (c) n.classList.add(c); b.replaceWith(n); }; // 换成替身：busy 收尾会把字放回原来那个按钮
	if (S) S.hold++;
	try { const r = await fn(); if (tick && b.isConnected && !RM()) { put(TD_OK, 'tdok'); await new Promise((ok) => setTimeout(ok, 640)); } else put(b.innerHTML); return r; } finally { if (S) S.hold--; kmDraw(); }
});
