/* ---------- 6.7 自己排布局（用户 12/24 定，效果图在内部仓库 design/layout-1224/）----------
   现在是什么样在 30-core.js 的 LY；这里管：把卡片放到该在的地方、「调整布局」弹窗、跟かぐや说一句就改、深色浅色。
   只动先后和藏不藏，不复制卡片（id 只有一个）；更新、到期、连不上那几条和菜单里的「系统操作」藏不了 */
const LY_N = { live: '实时流量', today: '今日流量', dev: '在线设备', fb: '反馈', net: '网络状态', px: '代理', stat: '连接和负载', pg: '代理插件', oc: 'OpenClash', quick: '快捷操作', nc: '网络检测', wan: '宽带', sys: '系统' };
const LY_PH = { live: 34, today: 34, dev: 24, fb: 18, net: 30, px: 38, stat: 20, pg: 28, oc: 28, quick: 32, nc: 38, wan: 22, sys: 22 }; // 小图里各多高
const lyEl = (id) => document.querySelector(`[data-lc="${id}"]`);
// 这台路由器上有没有这张卡片（没装代理插件就没有代理那几张）
function lyHas(id) { const a = pxAct(), k = a ? a.kind : 'none'; return id === 'px' ? k !== 'none' : id === 'oc' ? k === 'clash' : id === 'pg' ? k === 'other' : id === 'quick' ? quickShown() : true; }
const lySee = (n, p) => n[p].filter((x) => !n.hide.includes(x) && lyHas(x));
const lyCopy = () => JSON.parse(JSON.stringify(LY.n));
// 网络状态和代理挨着、都在概览：电脑上左右两张
function lyTwo() { const T = $('homeTop'); T.classList.toggle('two', !!pxAct() && ['netHero', 'pxCard'].every((x) => T.contains($(x)) && !$(x).classList.contains('lyhide'))); $('lyNone').classList.toggle('hidden', !!lySee(LY.n, 'home').length); }
function lyApply(anim) {
	const M = $('p-main'), H = $('p-home'), T = $('homeTop'), n = LY.n, pg = anim ? document.querySelector('#p-main.on, #p-home.on') : null;
	const was = new Map(); if (pg) pg.querySelectorAll('[data-lc]').forEach((e) => { if (e.offsetWidth) was.set(e.dataset.lc, 1); });
	const fl = pg ? flipRows(pg, '[data-lc]', (e) => e.dataset.lc) : null;
	LY_M.concat(LY_H).forEach((id) => lyEl(id).classList.toggle('lyhide', n.hide.includes(id)));
	const put = (box, l, end) => { // 已经是这个先后就不动（重新放一遍会打断里面的动画）
		const now = [...box.children].filter((e) => e.dataset.lc || e === T); if (now.length === l.length && now.every((e, i) => e === l[i])) return;
		l.forEach((e) => box.insertBefore(e, end));
	};
	const L = n.home.filter((x) => !n.hide.includes(x)), a = L.indexOf('net'), b = L.indexOf('px'), pair = a >= 0 && b >= 0 && Math.abs(a - b) === 1, out = [];
	n.home.forEach((x) => { if (x === 'net' || (pair && x === 'px')) { if (!out.includes(T)) out.push(T); } else out.push(lyEl(x)); });
	put(M, n.main.map(lyEl), $('lyEnd')); put(T, pair ? (a < b ? ['net', 'px'] : ['px', 'net']).map(lyEl) : n.home.includes('net') ? [lyEl('net')] : [], null);
	const E = $('lyNone'); if (!out.includes(T)) H.insertBefore(T, E); put(H, out, E); T.classList.toggle('lyhide', !T.querySelector('[data-lc]:not(.lyhide)')); lyTwo();
	if (fl) { fl(pg); if (!RM()) pg.querySelectorAll('[data-lc]').forEach((e) => { if (!was.has(e.dataset.lc) && e.offsetWidth && e.animate) e.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: MXE }); }); }
}
/* ---- 存 ---- */
const lyKeep = () => { if (LY.def) store.del('rp_lay'); else store.set('rp_lay', JSON.stringify({ w: lyWho(), l: LY.n })); };
// 换成新的样子：页面、菜单马上变；首页上新来的概览卡片马上读一次
function lyShow(l) {
	const o = LY.n, hm = lyHm(); lyPut(l); lyKeep(); lyApply(true);
	if (JSON.stringify([o.pin, o.nhide]) !== JSON.stringify([LY.n.pin, LY.n.nhide]) && !$('sideQ').value.trim()) renderNav();
	if ((page === 'main' && lyHm() && !hm) || (page === 'home' && lyOn('nc') && o.hide.includes('nc'))) lyLoad(0);
}
// 刚打开、第一次还在读的时候 refresh 会直接跳过：等它读完再读，不然搬来的卡片先是上次的
function lyLoad(n) { if (loading && n < 40) return setTimeout(() => lyLoad(n + 1), 200); refresh(true); }
async function lySave() { // 一个接一个存，只存最后的样子；没存上就退回路由器上的
	clearTimeout(LY.t); LY.t = 0; if (LY.sv) { LY.more = true; return LY.sv; }
	LY.sv = (async () => { do { LY.more = false; const r = await P('layout_set', Object.assign(LY.def ? { reset: true } : { l: LY.n }, { v: LY.v }), 15000), l = (r && r.l) || null;
		if (r && r.old) { LY.ok = lyNorm(l); LY.v = (l && l.v) || 0; throw new Error('布局已在其他位置修改 已更新 请重新点按'); } LY.v = (l && l.v) || 0; } while (LY.more); })();
	try { await LY.sv; } catch (e) { LY.more = false; LY.sv = null; LY.seq++; lyShow(LY.ok || null); if (LY.re) LY.re(); throw e; } LY.sv = null; LY.seq++; LY.ok = lyCopy();
}
// 改一次：先变样，再存。wait：连着点的时候等 0.5 秒一起存
function lySet(n, wait) { LY.seq++; lyShow(n); if (!wait) return lySave(); clearTimeout(LY.t); LY.t = setTimeout(() => lySave().catch(handleErr), 500); }
// 路由器上的样子（打开面板时、AI 改过、没存上）
function lyTake(l) { const n = lyNorm(l); LY.ok = n; LY.v = (l && l.v) || 0; LY.at = Date.now(); if (JSON.stringify(n) !== JSON.stringify(LY.n)) { lyShow(n); if (LY.re) LY.re(); } else lyKeep(); }
// 问一次路由器现在是什么样。正在存、还有没存的就不问（回来的可能是旧的）
async function lyPull(ms) { if (LY.sv || LY.t) return; const s = LY.seq; try { const r = await P('layout_get', {}, ms || 10000); if (s === LY.seq && !LY.sv && !LY.t) lyTake(r.l); } catch (e) {} }
// 面板一直开着时，别的手机、AI、官网改过的也要跟过来：切回面板、回首页和概览、打开「调整布局」时问
function lyFresh(gap) { if (!token || LK.on || document.hidden || (gap && !LY.at) || Date.now() - LY.at < gap) return; LY.at = Date.now(); lyPull(); }
const LY_PMAX = 30; // 跟路由器收的一样多（52-layout.uc lay_clean）

/* ---- 「调整布局」---- */
const LY_IC = { up: '<path d="M12 19V5M6 11l6-6 6 6"/>', dn: '<path d="M12 5v14M6 13l6 6 6-6"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>', off: '<path d="M4 4l16 16M10 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.8 3.5M6.5 7.3A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9"/>', go: '<path d="M5 12h14M13 6l6 6-6 6"/>' };
// 菜单里能排的：[编号, 名字, 图标, 哪一组]
function lyNavL() { const o = []; if (pxShow(NAV_AI)) o.push(['aic', NAV_AI.t, navIc('aic', ''), '']); for (const g of NAV) for (const it of g.items) if (!it.link && pxShow(it)) { const k = lyNavK(g, it), ik = Array.isArray(it) ? it[0] : it.p || g.g + '/' + it.t; o.push([k, Array.isArray(it) ? it[1] : it.t, navIc(ik, Array.isArray(it) ? it[2] : it.i), g.g]); } return o; }
const lyNavN = (k) => (lyNavL().find((x) => x[0] === k) || [0, k.replace(/^[kg]:/, '')])[1];
// 菜单里置顶的先后只算看得到的；看不到的（插件卸了）留着，装回来还在
function lyMove(L, seen, x, d) { const i = seen.indexOf(x), y = seen[i + d]; if (i < 0 || y == null) return false; const a = L.indexOf(x), b = L.indexOf(y); L[a] = y; L[b] = x; return true; }
function lyToMain(n, x, at) { n.home = n.home.filter((y) => y !== x); n.main = n.main.filter((y) => y !== x); if (at === 'bot') n.main.push(x); else n.main.unshift(x); n.hide = n.hide.filter((y) => y !== x); }
function lyToHome(n, x) { n.main = n.main.filter((y) => y !== x); const m = lyNorm({ main: n.main, home: n.home }); n.home = m.home; n.hide = n.hide.filter((y) => y !== x); }
function lySheet(tab) {
	let t = tab || 'main';
	const b = (k, x, nm, dis) => `<button type="button" class="lyb" data-ly="${k}" data-x="${esc(x)}" aria-label="${{ up: '上移', dn: '下移', eye: '隐藏', off: '显示' }[k]} ${esc(nm)}"${dis ? ' disabled' : ''}>${axSvg(LY_IC[k])}</button>`;
	const act = (k, x, s) => `<button type="button" class="btn sm" data-ly="${k}" data-x="${esc(x)}">${s}</button>`;
	const grip = '<span class="lygr" aria-hidden="true"><i></i><i></i><i></i></span>'; // 按住拖着排（lyDrag）；不会拖的、读屏的照旧用上移下移
	const row = (key, nm, h, off, ic, sub, dg) => `<div class="lyrow${off ? ' off' : ''}${dg ? ' dg' : ''}" data-key="${esc(key)}">${dg ? grip : ''}${ic || ''}<b><span class="ell">${esc(nm)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</b><span class="lyax">${h}</span></div>`;
	const cards = (p) => {
		const n = LY.n, on = lySee(n, p), hid = n[p].filter((x) => n.hide.includes(x) && lyHas(x));
		return on.map((x, i) => row(x, LY_N[x], b('up', x, LY_N[x], !i) + b('dn', x, LY_N[x], i === on.length - 1) + b('eye', x, LY_N[x]), 0, '', '', on.length > 1)).concat(hid.map((x) => row(x, LY_N[x], b('off', x, LY_N[x]), 1))).join('') || '<div class="empty">没有卡片</div>';
	};
	const html = () => {
		const n = LY.n; let h;
		if (t === 'main') { const l = n.home.filter(lyHas); h = `<section class="card kyc" data-key="c">${cards('main')}</section>${l.length ? `<h4 class="kyh4" data-key="h">概览中的卡片</h4><section class="card kyc" data-key="o">${l.map((x) => row(x, LY_N[x], act('in', x, '移到首页'))).join('')}</section>` : ''}`; }
		else if (t === 'home') { const l = n.main.filter((x) => LY_H.includes(x) && lyHas(x)); h = `<section class="card kyc" data-key="c">${cards('home')}</section>${l.length ? `<h4 class="kyh4" data-key="h">已移到首页</h4><section class="card kyc" data-key="o">${l.map((x) => row(x, LY_N[x], act('back', x, '移回概览'))).join('')}</section>` : ''}`; }
		else {
			const A = lyNavL(), P0 = n.pin.map((k) => A.find((x) => x[0] === k)).filter(Boolean), G = [];
			A.forEach((x) => { if (n.pin.includes(x[0])) return; let g = G.find((y) => y[0] === x[3]); if (!g) G.push(g = [x[3], []]); g[1].push(x); });
			h = (P0.length ? `<section class="card kyc" data-key="pin">${P0.map((x, i) => row(x[0], x[1], b('up', x[0], x[1], !i) + b('dn', x[0], x[1], i === P0.length - 1) + act('unpin', x[0], '取消置顶'), 0, x[2], '', P0.length > 1)).join('')}</section>` : '') + G.map(([g, l]) => (g ? `<h4 class="kyh4" data-key="h${esc(g)}">${esc(g)}</h4>` : '') + `<section class="card kyc" data-key="g${esc(g)}">${l.map((x) => (n.nhide.includes(x[0]) ? row(x[0], x[1], act('off', x[0], '显示'), 1, x[2]) : row(x[0], x[1], (x[0] === 'aic' ? '' : act('pin', x[0], '置顶')) + (x[0] === 'more' ? '' : b('eye', x[0], x[1])), 0, x[2]))).join('')}</section>`).join('');
		}
		return h + `<button class="btn" type="button" data-ly="reset" style="width:100%;margin-top:14px"${LY.def ? ' disabled' : ''}>恢复默认</button>`;
	};
	return modal(`<div class="sheethead"><h3>调整布局</h3><button class="btn sm" data-v="close">完成</button></div><div class="kyseg lyseg" style="--n:3">${[['main', '首页'], ['home', '概览'], ['nav', '菜单']].map(([k, s]) => `<button type="button" class="chip${k === t ? ' on' : ''}" data-lt="${k}">${s}</button>`).join('')}</div><div data-b>${html()}</div>`, (m) => {
		const B0 = m.querySelector('[data-b]'), box = m.querySelector('.modalbox'); LY.re = () => { if (S.on) S.re = 1; else B0.innerHTML = html(); }; const S = lyDrag(B0, box, (o) => { // 松手：新的先后
			const n = lyCopy(), L = t === 'nav' ? n.pin : n[t], at = o.map((x) => L.indexOf(x)).sort((a, c) => a - c); o.forEach((x, i) => { L[at[i]] = x; }); lySet(n, 1);
		}, () => { MX.off++; B0.innerHTML = html(); MX.off--; }); lyFresh(0);
		m.querySelector('.lyseg').onclick = (e) => { const x = e.target.closest('[data-lt]'); if (!x || x.dataset.lt === t) return; t = x.dataset.lt; m.querySelectorAll('[data-lt]').forEach((y) => y.classList.toggle('on', y === x)); B0.innerHTML = html(); box.scrollTop = 0; };
		B0.addEventListener('click', async (e) => {
			const y = e.target.closest('[data-ly]'); if (!y || y.disabled) return; const k = y.dataset.ly, x = y.dataset.x, n = lyCopy(), nav = t === 'nav', H = nav ? 'nhide' : 'hide';
			if (k === 'reset') { if (!(await confirmBox('恢复默认布局', '首页、概览、菜单恢复为默认布局', '恢复'))) return; lySet(null, 1); B0.innerHTML = html(); return toast('已恢复默认布局'); }
			if (k === 'up' || k === 'dn') { const L = nav ? n.pin : n[t], A = nav ? lyNavL().map((z) => z[0]) : null; if (!lyMove(L, nav ? L.filter((z) => A.includes(z)) : lySee(n, t), x, k === 'up' ? -1 : 1)) return; }
			else if (k === 'eye') n[H].push(x); else if (k === 'off') n[H] = n[H].filter((z) => z !== x);
			else if (k === 'in') lyToMain(n, x, 'bot'); else if (k === 'back') lyToHome(n, x);
			else if (k === 'pin') { if (n.pin.length >= LY_PMAX) return toast('最多置顶 ' + LY_PMAX + ' 个'); n.pin.push(x); } else if (k === 'unpin') n.pin = n.pin.filter((z) => z !== x);
			lySet(n, 1); B0.innerHTML = html();
		});
	}).then(() => { LY.re = null; if (LY.t) return lySave().catch(handleErr); });
}
/* 按住一行上下拖（用户 12/28 同意）：把手一碰就能拖，按住整行 0.25 秒也行；拖的那行浮起来跟着手指，别的让开，松手落到位。
   拖到弹窗上下边上自己滚。put(新的先后) 存，done() 落到位以后重画 */
function lyDrag(B, box, put, done) {
	const S = { on: false, re: 0 }; let g = null, hold = 0, raf = 0;
	const E = 'cubic-bezier(.2,.7,.3,1)', go = (e, y, ms) => { e.style.transition = ms ? `transform ${ms}ms ${E}` : 'none'; e.style.transform = y ? `translateY(${y}px)` : ''; };
	const stop = () => { clearTimeout(hold); hold = 0; };
	function lift() {
		stop(); if (!g || S.on || !g.r.isConnected) return;
		g.L = [...g.r.parentElement.querySelectorAll(':scope>.lyrow.dg')]; if (g.L.length < 2) return (g = null);
		S.on = true; g.i = g.to = g.L.indexOf(g.r); g.y0 = g.y1; g.s0 = box.scrollTop; g.b = g.L.map((e) => ({ t: e.offsetTop, h: e.offsetHeight }));
		g.r.classList.add('lyup'); B.classList.add('lyon'); try { lqBuzz(8); } catch (e) {} try { B.setPointerCapture(g.id); } catch (e) {}
		$$('x-rip', B).forEach((x) => x.remove()); raf = requestAnimationFrame(edge); move();
	}
	function move() {
		const b = g.b, me = b[g.i], n = b.length - 1, d = Math.max(b[0].t - me.t - 10, Math.min(b[n].t + b[n].h - me.t - me.h + 10, g.y - g.y0 + box.scrollTop - g.s0)), mid = me.t + me.h / 2 + d;
		g.d = d; g.r.style.transition = 'none'; g.r.style.transform = `translateY(${d}px) scale(1.02)`;
		let to = 0; b.forEach((x, i) => { if (i !== g.i && mid > x.t + x.h / 2) to++; });
		if (to === g.to) return; g.to = to; try { lqBuzz(3); } catch (e) {}
		g.L.forEach((e, i) => { if (i !== g.i) go(e, i > g.i && i <= to ? -me.h : i < g.i && i >= to ? me.h : 0, 240); });
	}
	function edge() { // 拖到上下边：弹窗自己滚
		if (!S.on) return; const r = box.getBoundingClientRect(), a = g.y - r.top - 70, z = r.bottom - 60 - g.y, v = a < 0 ? a : z < 0 ? -z : 0;
		if (v) { const s = box.scrollTop; box.scrollTop += Math.max(-9, Math.min(9, v / 6)); if (box.scrollTop !== s) move(); } raf = requestAnimationFrame(edge);
	}
	function drop(ok) {
		stop(); const q = g; g = null; if (!S.on) return; cancelAnimationFrame(raf);
		const b = q.b, to = ok ? q.to : q.i, me = b[q.i], y = to > q.i ? b[to].t + b[to].h - me.t - me.h : b[to].t - me.t;
		if (!ok) q.L.forEach((e, i) => { if (i !== q.i) go(e, 0, 200); });
		go(q.r, y, 200); q.r.classList.add('lydn');
		if (to !== q.i) { const o = q.L.map((e) => e.dataset.key); o.splice(to, 0, o.splice(q.i, 1)[0]); put(o); }
		setTimeout(() => { S.on = false; B.classList.remove('lyon'); if (to !== q.i || S.re) { S.re = 0; done(); } else q.L.forEach((e) => { e.style.transform = e.style.transition = ''; e.classList.remove('lyup', 'lydn'); }); }, RM() ? 0 : 210);
	}
	B.addEventListener('pointerdown', (e) => {
		if (g || S.on || e.button > 0 || !e.isPrimary) return; const r = e.target.closest('.lyrow.dg'); if (!r || e.target.closest('button')) return;
		g = { r, id: e.pointerId, y: e.clientY, x1: e.clientX, y1: e.clientY, m: e.pointerType === 'mouse' }; if (e.target.closest('.lygr') && !g.m) lift(); else if (!g.m) hold = setTimeout(lift, 250);
	});
	B.addEventListener('pointermove', (e) => {
		if (!g || e.pointerId !== g.id) return; g.y = e.clientY; if (S.on) return move();
		if (Math.hypot(e.clientX - g.x1, e.clientY - g.y1) > (g.m ? 4 : 9)) { if (g.m) lift(); else { stop(); g = null; } } // 手指先动了：是在滑页面
	});
	B.addEventListener('pointerup', (e) => { if (g && e.pointerId === g.id) drop(true); }); B.addEventListener('pointercancel', (e) => { if (g && e.pointerId === g.id) drop(false); });
	B.addEventListener('touchmove', (e) => { if (S.on && e.cancelable) e.preventDefault(); }, { passive: false }); // 拖着的时候弹窗不跟着滑、也不会被拖关
	B.addEventListener('contextmenu', (e) => { if (g || S.on) e.preventDefault(); });
	return S;
}
$('lyBtn').onclick = () => lySheet(); $('lyBtn2').onclick = () => lySheet('home');

/* ---- 跟かぐや说一句就改 ---- */
// 听懂话要知道的：菜单里有哪些、哪些藏着
const lyCtx = () => ({ nav: lyNavL().map((x) => [x[0], x[1]]), hid: LY.n.hide.concat(LY.n.nhide) });
const LY_AT = { bef: '上面', aft: '下面' };
// 照着改：回 { n, rows, ch }。rows 每件事一行；ch 真的变了
function lyDoOps(ops) {
	const n = lyCopy(), rows = [], add = (ok, t, s) => rows.push({ [ok ? 'ok' : 'bad']: 1, t, s });
	for (const o of ops) {
		if (o.op === 'reset') { const d = lyNorm(null); if (!o.w) Object.assign(n, d); else if (o.w === 'nav') { n.pin = []; n.nhide = []; } else { Object.assign(n, { main: d.main, home: d.home, hide: [] }); } add(1, { nav: '菜单', card: '首页、概览' }[o.w] || '首页、概览、菜单', '已恢复默认'); continue; }
		const g = {}, put = (s, t, bad) => { (g[(bad ? '!' : '') + s] = g[(bad ? '!' : '') + s] || []).push(t); };
		const cs = (o.c || []).filter((x) => { if (lyHas(x)) return true; put('这台没有', LY_N[x], 1); return false; }), seq = o.op === 'top' || o.op === 'aft' || (o.op === 'home' && o.at !== 'bot') ? cs.slice().reverse() : cs;
		const has = (x) => (n.main.includes(x) ? 'main' : 'home'), un = (x) => { n.hide = n.hide.filter((y) => y !== x); }, S = {};
		for (const x of seq) {
			const p = has(x), L = n[p], w = p === 'home' ? '概览' : '';
			if (o.op === 'top') { un(x); n[p] = [x].concat(L.filter((y) => y !== x)); S[x] = w + '最上面'; }
			else if (o.op === 'bot') { un(x); n[p] = L.filter((y) => y !== x).concat(x); S[x] = w + '最下面'; }
			else if (o.op === 'up' || o.op === 'dn') { un(x); S[x] = lyMove(L, lySee(n, p), x, o.op === 'up' ? -1 : 1) ? (o.op === 'up' ? '往上一格' : '往下一格') : o.op === 'up' ? '已经在最上面' : '已经在最下面'; }
			else if (o.op === 'hide') { S[x] = n.hide.includes(x) ? '本来就藏着' : '隐藏了'; if (!n.hide.includes(x)) n.hide.push(x); }
			else if (o.op === 'show') { S[x] = n.hide.includes(x) ? '显示了' : '本来就显示着'; un(x); }
			else if (o.op === 'home') { if (p === 'main' && !o.at) { S[x] = n.hide.includes(x) ? '在首页显示了' : '本来就在首页'; un(x); } else { lyToMain(n, x, o.at); S[x] = (p === 'main' ? '首页' : '移到首页') + (o.at === 'bot' ? '最下面' : '最上面'); } }
			else if (o.op === 'back') { if (LY_M.includes(x)) { S[x] = '!只能放首页'; } else if (p === 'home') S[x] = '本来就在概览'; else { lyToHome(n, x); S[x] = '移回概览'; } }
			else if (o.op === 'bef' || o.op === 'aft') {
				const q = has(o.to); if (x === o.to) continue; if (q === 'home' && LY_M.includes(x)) { S[x] = '!只能放首页'; continue; }
				un(x); un(o.to); n.main = n.main.filter((y) => y !== x); n.home = n.home.filter((y) => y !== x); n[q].splice(n[q].indexOf(o.to) + (o.op === 'aft' ? 1 : 0), 0, x); S[x] = '在' + LY_N[o.to] + LY_AT[o.op];
			}
		}
		cs.forEach((x) => { if (S[x]) put(S[x].replace(/^!/, ''), LY_N[x], S[x][0] === '!'); });
		const ns = o.op === 'pin' ? (o.n || []).slice().reverse() : o.n || [], R = {};
		for (const k of ns) {
			if (o.op === 'pin') { if (k === 'aic') { R[k] = '本来就在最上面'; n.nhide = n.nhide.filter((y) => y !== k); } else if (!n.pin.includes(k) && n.pin.length >= LY_PMAX) R[k] = '!最多置顶 ' + LY_PMAX + ' 个'; else { n.pin = [k].concat(n.pin.filter((y) => y !== k)); n.nhide = n.nhide.filter((y) => y !== k); R[k] = '菜单最上面'; } }
			else if (o.op === 'unpin') { R[k] = n.pin.includes(k) ? '不置顶了' : '未置顶'; n.pin = n.pin.filter((y) => y !== k); }
			else if (o.op === 'hide') { if (k === 'more') { R[k] = '!不能藏'; continue; } R[k] = n.nhide.includes(k) ? '本来就藏着' : '隐藏了'; n.pin = n.pin.filter((y) => y !== k); if (!n.nhide.includes(k)) n.nhide.push(k); }
			else if (o.op === 'show') { R[k] = n.nhide.includes(k) ? '显示了' : '本来就显示着'; n.nhide = n.nhide.filter((y) => y !== k); }
			else R[k] = '!是一整页 只能在菜单里置顶';
		}
		(o.n || []).forEach((k) => put(R[k].replace(/^!/, ''), lyNavN(k), R[k][0] === '!'));
		for (const s in g) add(s[0] !== '!', g[s].join('、'), s.replace(/^!/, ''));
	}
	return { n, rows, ch: JSON.stringify(n) !== JSON.stringify(LY.n) };
}
// 小图：左边原来，右边现在；动过的蓝色，藏掉的划线放最下面
function lyPic(a, z, ops) {
	const mv = new Set([].concat(...ops.map((o) => (o.op === 'reset' ? [] : o.c || [])))), p = JSON.stringify(lySee(a, 'main')) !== JSON.stringify(lySee(z, 'main')) ? 'main' : JSON.stringify(lySee(a, 'home')) !== JSON.stringify(lySee(z, 'home')) ? 'home' : ''; if (!p) return '';
	const A = lySee(a, p), Z = lySee(z, p), gone = A.filter((x) => z.hide.includes(x)), sum = (l) => l.reduce((s, x) => s + LY_PH[x] + 4, 0), H = Math.min(196, Math.max(136, sum(A), sum(Z) + gone.length * 22)), k = Math.min(1, H / Math.max(1, sum(A)), H / Math.max(1, sum(Z) + gone.length * 22));
	const hh = (x) => Math.max(14, Math.floor(LY_PH[x] * k)); return { h: H + 14, a: A.map((x) => [LY_N[x], hh(x)]), z: Z.map((x) => [LY_N[x], hh(x), mv.has(x) ? 1 : 0]).concat(gone.map((x) => [LY_N[x], 18, 2])) };
}
function lyPicEl(c, d) { // d 会存进对话记录（42-ktalk.js），刷新后照着画回来
	const box = (l, t) => { let g = 0; return `<div class="lmf"><div class="lms" style="height:${Math.min(400, +d.h || 0)}px">${l.map((x) => `<i${x[2] === 2 ? ` class="gone${g++ ? '' : ' g1'}"` : x[2] ? ' class="mv"' : ''} style="--h:${Math.min(200, +x[1] || 18)}px">${esc(x[0])}</i>`).join('')}</div><small>${t}</small></div>`; };
	c._y = d; c.insertAdjacentHTML('afterbegin', `<div class="lmp" aria-hidden="true">${box(d.a, '原来')}<span class="lmar">${axSvg(LY_IC.go)}</span>${box(d.z, '现在')}</div>`);
}
KY_DO.lay = async function (b, a) {
	const ops = a.ops || [];
	if (ops.some((o) => o.op === 'open')) { kyTx(b, '说出想修改的内容 如「在线设备放最上面」「不要今日流量」「分流置顶」'); return kyChips(b, [['调整布局', () => lySheet(), 1], LY.def ? null : ['恢复默认布局', () => kyRun([{ i: 'lay', ops: [{ op: 'reset' }] }])]]); }
	if (ops.some((o) => o.op === 'quick')) { kyTx(b, '选择快捷操作中显示的项目'); return kyChips(b, [['编辑快捷操作', () => quickEdit(), 1]]); }
	await lyPull(3000); // 先拿最新的再改
	const old = LY.def ? null : lyCopy(), was = lyCopy(), r = lyDoOps(ops); if (ops.every((o) => o.op === 'reset') && LY.def) return kyTx(b, '现在就是默认布局');
	if (!r.ch) { kyCard(b, r.rows); return kyChips(b, r.rows.some((x) => x.bad) ? [['调整布局', () => lySheet()]] : []); }
	await kyDo(b, '正在改', () => lySet(r.n));
	const x = kyDid({ i: 'lay', n: '改面板布局', un: [['@lay', old]] }), pic = lyPic(was, LY.n, ops), z = LY.n, card = z.main.join() !== was.main.join() || z.hide.join() !== was.hide.join() || z.home.join() !== was.home.join(), pg = JSON.stringify(lySee(was, 'main')) !== JSON.stringify(lySee(z, 'main')) ? 'main' : 'home';
	x.card = kyCard(b, r.rows, [kyUn(x), card ? kyGo('查看', pg) : innerWidth < 900 ? ['查看', () => sideOpen(true)] : null]); if (pic) { lyPicEl(x.card, pic); axDown(true); }
};
const lkPut = (k, v) => (v == null ? store.del(k) : store.set(k, v));
const lkDraw = () => skinSwap(() => { const d = store.get('rp_dark'); document.documentElement.classList.toggle('dark', d === '1' || (d == null && matchMedia('(prefers-color-scheme: dark)').matches)); themeLabel(); lookApply(); });
const lkBack = ([d, g]) => { lkPut('rp_dark', d); lkPut('rp_glass', g); lkDraw(); };
KY_DO.look = async function (b, a) {
	const R = document.documentElement, od = store.get('rp_dark'), og = store.get('rp_glass');
	const dk = R.classList.contains('dark'), N = { dark: '深色', light: '浅色', auto: '跟随系统', glass: '玻璃效果', plain: '简洁' }[a.w]; if (!N) return kyTx(b, '说「换成深色」「换成浅色」或者「跟随系统」');
	if (a.w === 'dark' ? dk && od === '1' : a.w === 'light' ? !dk && od === '0' : a.w === 'auto' ? od == null : LOOK.glass() === (a.w === 'glass')) return kyTx(b, '现在就是' + N);
	if (a.w === 'glass' || a.w === 'plain') store.set('rp_glass', a.w === 'glass' ? '1' : '0'); else lkPut('rp_dark', a.w === 'dark' ? '1' : a.w === 'light' ? '0' : null); lkDraw();
	const x = kyDid({ i: 'look', n: '切换到' + N, un: [['@look', [od, og]]] }); x.card = kyCard(b, [{ ok: 1, t: N, s: '这台手机' }], [kyUn(x), ['主题与背景', () => lookSettings()]]);
};
LY.ok = lyCopy(); lyApply();
