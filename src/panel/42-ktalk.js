/* ---------------- 6.7 对话记录：刷新、换手机，跟かぐや、跟 AI 说过的话都还在 ----------------
 * 一份 = 一问一答：{ c 哪段对话, k 'k' かぐや | 'a' AI, at 秒, n 排在第几条 AI 后面 | i 从第几条开始, x 内容, s 云端编号 }
 *   s：0 = 还没存上去；-1 = 只存这台（自建版、没登录官网账号、关了开关）；> 0 = 云端第几号
 * かぐや的话从页面上整理出来，说完 5 秒、切走的时候交给路由器（src/mcp/53-talk.uc）去掉密码、加密、上传；AI 的话路由器自己存，这里只取回来。
 * 手机里留一份，打开先显示它。开了面板锁、家里地址只放这次的不留在手机里，只靠云端。
 * 撤销要做的步骤只存这台手机，不上传；刷新后 10 分钟内还能撤 */
const TK = { u: null, on: null, s: 0, p: [], c: '', first: 0, nw: false, rd: false, busy: false, again: false, timer: 0, err: 0 };
const TK_K = 'rp_talk', TK_MAX = 200, TK_UN = 600;
const tkKeep = () => !ONCE() && !pcLock();
const tkId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
const tkCid = () => { TK.nw = false; return AX.cid || TK.c || (TK.c = tkId()); };
const tkLocal = () => TK.p.forEach((p) => { if (p.s > 0) p.s = -1; }); // 关了云端：手机里的留着，不再算云端的
const tkSort = () => TK.p.sort((a, b) => a.at - b.at || (a.s > 0 ? a.s : 1e12) - (b.s > 0 ? b.s : 1e12));
function tkRead() { // 手机里存的。刚登录、还不知道是哪个账号时先不读；换了账号就不要了
	if (TK.rd || !store.get('rp_role')) return; TK.rd = true; TK.u = lyWho(); let d = null; try { d = JSON.parse(store.get(TK_K) || 'null'); } catch (e) {}
	if (!tkKeep() || !d || !Array.isArray(d.p) || d.u !== TK.u) { store.del(TK_K); return; }
	Object.assign(TK, { s: d.s || 0, first: d.first || 0, nw: !!d.nw, on: d.on == null ? null : d.on, p: d.p.filter((x) => x && typeof x.c === 'string' && Array.isArray(x.x)).concat(TK.p) });
}
function tkSave() {
	const old = Date.now() / 1000 - 30 * 86400; TK.p = TK.p.filter((x) => x.at > old).slice(-TK_MAX); if (!TK.rd) return; if (!tkKeep()) return store.del(TK_K);
	for (let l = TK.p; ; l = l.slice(Math.ceil(l.length / 3))) { try { const t = JSON.stringify({ u: TK.u, s: TK.s, first: TK.first, nw: TK.nw, on: TK.on, p: l }); if (t.length > 900000 && l.length > 1) continue; localStorage.setItem(TK_K, t); return; } catch (e) { if (l.length < 2) return; } }
}
function tkWipe() { // 退出登录、换了账号：页面上的也清掉
	clearTimeout(TK.timer); Object.assign(TK, { u: null, on: null, s: 0, p: [], c: '', first: 0, nw: false, rd: false, again: false }); store.del(TK_K); kmWipe(); koWipe();
	KY.l = []; KY.did = []; KY.note = []; KY.last = null; AX.d = null; axNew(true); const b = $('axList'); if (b) b.textContent = ''; Object.assign(TK, { p: [], c: '' });
}
function tkRole() { // 认出是哪个账号以后（42-proc.js 的 loadRole）
	if (TK.rd && TK.u !== lyWho()) tkWipe();
	if (page === 'aic' && !TK.rd) loadAi().catch(() => {});
}

/* ---- 页面上的 → 存得下来的 ---- */
const TK_SEC = '（密码已隐藏）', tkT = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
const tkL = (e) => { // 分行的字：页面没显示着也要分得开，所以不用 innerText
	const c = e.cloneNode(true); c.querySelectorAll('button,svg').forEach((x) => x.remove()); c.querySelectorAll('li').forEach((x) => x.prepend(x.dataset.n ? x.dataset.n + '. ' : '- ')); c.querySelectorAll('b').forEach((x) => { if (x.closest('p,li')) x.textContent = '**' + x.textContent + '**'; });
	c.querySelectorAll('br,p,li,h4,div,small').forEach((x) => x.after('\n')); return c.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
};
const tkHide = (t) => sbHide(t).replace(/(密码|口令|password|passwd)((?:是|为|改成|设成|换成|改为|设为|[：:=*` "「“])*)([!-~]{4,})/gi, '$1$2' + TK_SEC);
function tkOne(e) {
	const c = e.classList, has = (x) => c.contains(x), q = (s) => e.querySelector(s); if (has('kygo')) return null;
	if (has('kysay')) return { s: tkHide(tkL(e)) };
	if (has('kyst')) return has('ok') ? { d: tkT(e) } : q('.bad') ? { b: tkT(e) } : null;
	if (has('kyh')) return { h: tkT(e) };
	if (has('axer')) return { e: tkT(q('b')), d: tkT(q('.muted')) };
	if (has('axok')) { const p = e.querySelectorAll('.kyp'); return { q: tkT(q('h4')), v: has('off') && p.length ? tkT(p[p.length - 1]) : '', ...(p.length > (has('off') ? 1 : 0) ? { w: tkT(p[0]) } : {}) }; }
	if (has('kynw') && e._nw) return { nw: e._nw.l, h2: e._nw.t, ...(e._nw.bad ? { m: e._nw.bad } : {}) };
	if (has('kykb')) return { k: tkT(q('h4')), s: tkL(q('.kbx')).slice(0, 4000), ...(q('.kysrc') ? { m: tkT(q('.kysrc')) } : {}), ...(e.dataset.sec ? { z: e.dataset.sec } : {}) };
	const g = [...e.querySelectorAll('[data-p],[data-q]')].map((b) => (b.dataset.p ? [tkT(b), b.dataset.p] : [tkT(b), '', b.dataset.q]));
	if (has('kych')) { const l = [...e.querySelectorAll('.btn')]; return l.length && l.every((b) => b.disabled) ? { c: l.map(tkT), i: l.findIndex((b) => b.classList.contains('primary')) } : g.length ? { g } : null; }
	const L = [...e.querySelectorAll('.kyl')], sec = e.dataset.sec || q('[data-sec]');
	if (has('kycd') && L.length) {
		const o = q('.kyout'), m = q('.kysrc');
		return { r: L.map((l) => { const i = l.querySelector('i.ok,i.bad,i.gone'), v = l.querySelector('.kyv'), b = l.querySelector('.kybar i'), t = tkT(l.querySelector('.kyt b')), h = v && (v.dataset.sec || (sec && v.classList.contains('mono')) || (/密码/.test(t) && v.classList.contains('mono'))); return [i ? i.className : '', t, tkT(l.querySelector('.kyt small')), h ? TK_SEC : tkT(v), b ? parseFloat(b.style.width) / 100 : null, v && v.classList.contains('mono') ? 1 : 0]; }),
			...(e._y ? { y: e._y } : {}), ...(has('off') ? { off: 1 } : {}), ...(o && !sec ? { o: tkHide(o.textContent).slice(0, 3000) } : {}), ...(m ? { m: tkT(m) } : {}), ...(g.length ? { g } : {}) };
	}
	if (sec) return { s: '（内容未保存）' };
	if (has('kyout')) return { o: tkHide(e.textContent).slice(0, 3000) };
	const t = tkL(e); return t ? { s: tkHide(t).slice(0, 2000), ...(has('kysrc') ? { m: 1 } : {}) } : null;
}
// 还没整理过的一问一答：她还在做、还在等回答的先不动（force：要换一段了，做到哪存到哪）
function tkGrab(force) {
	if (!force && (KY.busy || KY.pend || AX.busy)) return false; const G = []; let g = null;
	for (const e of KY.l) { if (e.tk) { g = null; continue; } if (!g || e.el.classList.contains('me')) G.push(g = []); g.push(e); }
	for (const l of G) {
		const x = [], un = [];
		for (const e of l) {
			if (e.el.classList.contains('me')) { x.push({ u: tkHide(tkT(e.el)) || '图片' }); continue; }
			for (const k of e.el.querySelector('.kyb').children) { const o = tkOne(k); if (!o) continue; const z = KY.did.find((d) => d.card === k); if (z && !z.off && z.un.length) un.push({ r: x.length, i: z.i, dev: z.dev, n: z.n, un: z.un, until: z.until, t: Math.floor(z.t / 1000) }); x.push(o); }
		}
		if (!x.length) continue; const p = { c: tkCid(), k: 'k', n: l[0].at, at: Math.floor(l[0].ts / 1000), x, s: TK.on === false ? -1 : 0, raw: 1, ...(un.length ? { un } : {}) };
		l.forEach((e) => { e.tk = p; }); TK.p.push(p);
	}
	return G.length > 0;
}
function tkUndone(x) { // 撤销过的：存着的那份也改，不然刷新后又能撤一次
	for (const p of TK.p) { const z = (p.un || []).find((y) => y.un === x.un); if (!z) continue; p.un = p.un.filter((y) => y !== z); const o = p.x[z.r]; if (o && o.r) { o.off = 1; const l = o.r.filter((y) => y[0] === 'ok'); (l.length ? l : o.r.slice(0, 1)).forEach((y) => { if (y[0]) y[0] = 'gone'; y[3] = '已撤销'; }); } return tkSave(); }
}

/* ---- 存得下来的 → 页面上的（只当字放进去，不当网页代码）---- */
const tkGo = (l) => (Array.isArray(l) ? l : []).map((x) => (x[1] ? canPage(x[1]) && TITLES[x[1]] && kyGo(String(x[0]), x[1]) : x[2] && kySayB(String(x[0]), String(x[2])))).filter(Boolean);
function tkEl(o, b0) {
	const go = tkGo(o.g), st = (k, t) => axEl('kyst' + (k === 'ok' ? ' ok' : ''), `<i class="${k}">${axSvg(k === 'ok' ? 'ok' : 'no', 3.4)}</i><span>${esc(t)}</span>`);
	if (Array.isArray(o.r)) {
		const c = kyCardEl(o.r.map((l) => ({ [/^(?:ok|bad|gone)$/.test(l[0]) ? l[0] : 'no']: 1, t: l[1], sub: l[2], s: l[3], bar: typeof l[4] === 'number' ? Math.min(1, l[4]) : undefined, mono: l[5] })), [b0, ...go], o.off ? 'off' : '');
		if (o.o) c.insertBefore(axEl('kyout', `<pre>${esc(o.o)}</pre>`), c.querySelector('.kybs')); if (o.m) c.appendChild(axEl('kysrc', esc(o.m)));
		if (o.y && Array.isArray(o.y.a) && Array.isArray(o.y.z) && [...o.y.a, ...o.y.z].every(Array.isArray)) lyPicEl(c, o.y); return c;
	}
	if (Array.isArray(o.nw)) return nwEl(String(o.h2 || '要闻'), o.nw.filter(Array.isArray).slice(0, 20).map((x) => [String(x[0] || ''), String(x[1] || ''), String(x[2] || ''), +x[3] || 0]), o.m ? String(o.m) : '');
	if (o.k != null) { const c = kbEl({ q: o.k, a: o.s }); if (String(o.s).length > 200) kbCut(c); if (o.m) c.appendChild(axEl('kysrc', esc(o.m))); if (o.z) c.dataset.sec = String(o.z); return c; } // 百科是别人写的，照旧不带给 AI
	if (Array.isArray(o.c)) { const c = axEl('kych', o.c.map((t, i) => `<button type="button" class="btn sm${i === o.i ? ' primary' : ''}" disabled>${esc(t)}</button>`).join('')); return c; }
	if (o.g) return go.length ? axEl('kych', go.map((x) => kyBt(x[0], x[1])).join('')) : null;
	if (o.d != null && o.e == null) return st('ok', o.d); if (o.b != null) return st('bad', o.b);
	if (o.h != null) return axEl('kyh', esc(o.h));
	if (o.o != null) return axEl('kyout', `<pre>${esc(o.o)}</pre>`);
	if (o.e != null) return axEl('axer', `<div><b>${esc(o.e)}</b>${o.d ? `<span class="muted">${esc(o.d)}</span>` : ''}</div>`);
	if (o.q != null) return axEl('axok off', `<h4>${esc(o.q)}</h4>${o.w ? `<p class="kyp">${esc(o.w)}</p>` : ''}<p class="kyp">${esc(o.v || '没有做')}</p>`);
	return o.s ? axEl(o.m ? 'kysrc' : 'kysay', esc(o.s).replace(/\n/g, '<br>')) : null;
}
function tkEls(p) { // 一份 → 几个 { at, el }
	const out = [], now = Date.now() / 1000; let b = null;
	p.x.forEach((o, i) => {
		if (!o) return; if (o.u != null) { b = null; out.push(axEl('chrow me', `<div class="chbub">${esc(o.u)}</div>`)); return; }
		const z = (p.un || []).find((y) => y.r === i && now - y.t < TK_UN); let d = z && KY.did.find((y) => y.un === z.un);
		if (z && !d) KY.did.push(d = { i: z.i, dev: z.dev, n: z.n, un: z.un, until: z.until, t: z.t * 1000 });
		const e = tkEl(o, d && !d.off && kyUn(d)); if (!e) return; if (d) d.card = e;
		if (!b) { const el = axEl('kyr', `<button type="button" class="kyw" data-kys="set" aria-label="かぐや">${kyAv('m')}</button><div class="kyb"></div>`); out.push(el); b = el.lastElementChild; }
		b.appendChild(e);
	});
	if (p.un) { KY.did.sort((x, y) => y.t - x.t); const d = KY.did.find((x) => !x.off); if (d && d.dev) KY.last = { i: d.i, dev: d.dev }; }
	return out.map((el) => ({ at: p.n || 0, el, ts: p.at * 1000, tk: p, sent: !AX.gone && (p.n || 0) < AX.l.length })); // 已经带给 AI 的不再带；路由器那边没了的重新带
}
// 一段对话拼回来：AI 的按序号放（重试过的后面盖前面）；前面过期了、还没取回来的用 { r: 'x' } 占着位置，不显示
function tkPlay(c) {
	const L = [], ps = TK.p.filter((p) => p.c === c);
	for (const p of ps) if (p.k === 'a') { const i = Math.min(2000, p.i || 0); if (L.length > i) L.length = i; p.x.forEach((x, j) => { L[i + j] = x; }); }
	let b = 0; if (L.length && !L[0]) while (b < L.length && !(L[b] && L[b].r === 'u')) b++;
	let gap = false; for (let i = 0; i < L.length; i++) if (i < b || !L[i]) { L[i] = { r: 'x' }; gap = true; }
	return { l: L, gap, ks: ps.filter((p) => p.k === 'k') };
}
const tkTitle = (c) => { for (const p of TK.p) if (p.c === c && p.t) return p.t; for (const p of TK.p) if (p.c === c) { const u = p.x.find((x) => x && (x.u || (x.r === 'u' && x.t))); if (u) return (u.u || u.t).slice(0, 40); } return '对话'; };
const tkHas = (c) => ((AX.d && AX.d.hist) || []).some((x) => x.id === c); // 路由器上还留着的
// 显示一段；路由器上还有的 AI 对话接着问路由器，没有的用存下来的（再说一句时整段带过去）
function tkShow(c, quiet) {
	const r = tkPlay(c), has = tkHas(c); if (!r.l.length && !r.ks.length) return has ? axOpen(c, quiet) : undefined;
	tkGrab(true); axNew(true); KY.l = []; KY.note = []; TK.c = c; TK.nw = false;
	AX.l = r.l; AX.cid = has || r.l.length ? c : ''; AX.gone = !has && !!r.l.length; AX.re = has && !!r.l.length; AX.t = tkTitle(c);
	KY.l = [].concat(...r.ks.map(tkEls));
	tkFill(c); if (quiet) return; axDraw(true); axHead(); if (!RM()) axIn($('axList')); axDown(false); if (has) axPoll(0);
}
// 这段前面还有在云端没取回来的：接着取，插在上面，正看着的地方不动
async function tkFill(c) {
	const cut = () => { const m = tkMore(); return m && (tkPlay(c).gap || TK.p.some((p) => p.s === m && p.c === c)); }; let n = 0;
	try { for (; n < 5 && cut(); n++) { await tkOld(tkMore()); if (c !== (AX.cid || TK.c)) return; } } catch (e) {} if (!n) return; await new Promise((r) => setTimeout(r, 80)); // 等第一次画完、滚到最下面
	if (c !== (AX.cid || TK.c) || AX.on || AX.busy || KY.busy || KY.pend || !axOnp()) return;
	const d = document.documentElement, y = d.scrollHeight - scrollY; tkShow(c, true); axDraw(true); requestAnimationFrame(() => scrollTo({ top: d.scrollHeight - y })); if (tkHas(c)) axPoll(0);
}
// 打开这一页：半天内说过的接着看；更早的在首页放一行「接着上次聊」。自己点了「新的对话」的不接
const tkLast = () => { let c = '', at = 0; for (const p of TK.p) if (p.at >= at) { at = p.at; c = p.c; } return c && { c, at }; };
function tkOpen() {
	if (TK.nw || AX.cid || AX.l.length || KY.l.length || TK.c) return false;
	const l = tkLast(); if (!l || Date.now() / 1000 - l.at > 43200) return false;
	tkShow(l.c, true); return true;
}
const tkHomeH = () => { const l = tkLast(); return l ? `<button type="button" class="kytk" data-ax="back"><span class="ell">继续上次对话 ${esc(tkTitle(l.c))}</span><span class="muted">${esc(ago(l.at * 1000))}</span></button>` : ''; };

/* ---- 跟云端对 ---- */
function tkLater(ms) { clearTimeout(TK.timer); TK.timer = setTimeout(() => { if (KY.busy || KY.pend || AX.busy) return tkLater(3000); tkSync(); }, ms); }
// 没存云端的：AI 说的由手机自己留（存云端的路由器说完就存了，这里取回来就行）
function tkAi() {
	if (TK.on !== false || !AX.cid || AX.on || AX.re) return; const c = AX.cid, r = tkPlay(c).l, l = AX.l.map(tkAix); let i = 0; while (i < r.length && i < l.length && r[i].r === l[i].r && (r[i].t || r[i].name || '') === (l[i].t || l[i].name || '')) i++;
	let j = i, z = 0; while (j < l.length && (j === i || z < 200000)) z += JSON.stringify(l[j++]).length;
	if (i < l.length) TK.p.push({ c, k: 'a', i, at: Math.floor(Date.now() / 1000), t: (AX.t || '').slice(0, 40), x: l.slice(i, j), s: -1, raw: 1 }); if (j < l.length) TK.again = true;
}
const tkAix = (x) => { if (x.r === 'e' && !x.t) return { r: 'x' }; const o = { r: x.r }; for (const k of ['t', 'd', 'name', 'b', 'ok', 'ms', 'm', 'rm', 'ef', 'rt', 'hm', 'cut', 'tk', 'nt']) if (x[k] != null) o[k] = x[k]; if (x.a) o.a = x.a.map((f) => ({ n: f.n, k: f.k })); return o; };
async function tkSync() {
	if (TK.busy) { TK.again = true; return; } tkRead(); if (!token || !TK.rd) return; TK.busy = true; clearTimeout(TK.timer); const who = TK.u;
	try {
		tkGrab(); tkAi(); let z = 0; const put = TK.p.filter((p) => p.raw || p.s === 0).slice(0, 10).filter((p, i) => (z += JSON.stringify(p.x).length) < 300000 || !i), un0 = put.map((p) => p.un); tkSave();
		const r = await P('talk_sync', { after: TK.s, put: put.map((p) => ({ c: p.c, k: p.k, at: p.at, t: p.t, n: p.n, i: p.i, x: p.x })) }, 60000);
		if (who !== TK.u) { TK.busy = false; return; } // 等的时候退出登录了
		const l = r.l || [], on0 = TK.on; TK.on = !!r.on; if (!TK.on) tkLocal(); if (on0 !== TK.on && KY.setDraw) KY.setDraw(); TK.err = r.err ? TK.err + 1 : 0;
		put.forEach((p, i) => { const q = r.put[i]; if (!q) return; if (Array.isArray(q.x) && p.un === un0[i]) { if (q.x.length !== p.x.length) { delete p.un; if (q.i != null) p.i = q.i; } p.x = q.x; } if (q.t) p.t = q.t; delete p.raw; p.s = r.on ? (r.s && r.s[i]) || 0 : -1; });
		const nw = [];
		if (r.on && !r.err) {
			if (r.cs) TK.p = TK.p.filter((p) => !(p.s > 0 && p.s <= r.cs));
			for (const y of l) { if (TK.p.some((p) => p.s === y.s)) continue; for (const q of y.p) { if (q.k === 'x') TK.p = TK.p.filter((p) => !(p.c === q.c && p.s !== 0)); else if (Array.isArray(q.x)) { q.s = y.s; TK.p.push(q); nw.push(q); } } }
			TK.first = r.first || 0; TK.s = l.length >= 40 ? l[l.length - 1].s : Math.max(TK.s, r.last || 0); if (l.length >= 40) TK.again = true; if (nw.length) tkSort();
		}
		if (TK.p.some((p) => p.raw || (p.s === 0 && !r.err))) TK.again = true;
		tkSave(); if (nw.length || r.cs || l.some((y) => y.p.some((q) => q.k === 'x'))) tkGot(nw); else if (page === 'aic') axHead();
		if (r.err) tkLater(Math.min(600, 60 * TK.err) * 1000);
	} catch (e) { TK.err++; if (TK.p.some((p) => p.s === 0)) tkLater(Math.min(600, 60 * TK.err) * 1000); } // 没网：先放手机，过会儿再存
	TK.busy = false; if (TK.again) { TK.again = false; tkLater(TK.err ? 60000 : 50); }
}
// 别处新加的：正看着的那段有新的就接上；还停在首页的打开最近那段；别的手机删了的跟着清
function tkGot(nw) {
	if (!axOnp() || AX.view !== 'chat' || AX.busy || AX.on || KY.busy || KY.pend) return; axHead();
	const cur = AX.cid || TK.c, near = axNear(), y = scrollY; if (cur && !TK.p.some((p) => p.c === cur) && (AX.gone || (!AX.cid && KY.l.length && KY.l.every((e) => e.tk)))) { KY.l = []; axNew(); axHead(); return; }
	if (!cur) { if (tkOpen()) { axDraw(true); axHead(); if (!RM()) axIn($('axList')); axDown(false); if (tkHas(AX.cid)) axPoll(0); } else { const h = document.querySelector('.kyhome .kytkb'), t = tkHomeH(); if (h && h.textContent !== axEl('', t).textContent) axGrowBox(h, () => { h.innerHTML = t; axIn(h); }); } return; }
	if (nw.some((p) => p.c === cur && (p.k === 'k' || AX.gone || !tkHas(cur))) && !KY.l.some((e) => !e.tk)) { tkShow(cur, true); axDraw(true); if (near) axDown(true); else scrollTo({ top: y }); if (tkHas(cur)) axPoll(0); }
}
// 新手机、清过浏览器：先拿最近 20 份，更早的在「历史对话」里再拿
async function tkOld(before) {
	const who = TK.u, r = await P('talk_old', { before: before || 0, max: 20 }, 60000), nw = []; if (who !== TK.u) return nw;
	for (const y of r.l || []) if (!TK.p.some((p) => p.s === y.s)) for (const q of y.p) if (q.k !== 'x' && Array.isArray(q.x)) { q.s = y.s; TK.p.push(q); nw.push(q); }
	TK.first = nw.length ? r.first || 0 : 0; tkSort(); if (!before) TK.s = Math.max(TK.s, r.last || 0); tkSave(); return nw;
}
async function tkStart() { // 打开这一页时
	tkRead(); if (!TK.rd) return; if (!TK.s && !TK.p.length && isHosted()) { try { const n = await tkOld(0); if (n.length) { TK.on = true; tkGot(n); } } catch (e) {} }
	tkSync();
}
const tkMore = () => { const s = TK.p.filter((p) => p.s > 0).map((p) => p.s); return TK.on && TK.first > 0 && s.length && Math.min(...s) > TK.first ? Math.min(...s) : 0; };

/* ---- 历史对话 ---- */
function tkList() {
	const m = {}; for (const p of TK.p) { const g = m[p.c] || (m[p.c] = { id: p.c, at: 0 }); if (p.at > g.at) g.at = p.at; }
	for (const x of (AX.d && AX.d.hist) || []) if (!m[x.id]) m[x.id] = { id: x.id, at: x.at, t: x.t }; else if (x.at > m[x.id].at) m[x.id].at = x.at;
	return Object.values(m).map((x) => ({ ...x, t: x.t || tkTitle(x.id) })).sort((a, b) => b.at - a.at);
}
async function tkHist() {
	tkGrab(); const cur = () => AX.cid || TK.c, foot = TK.on ? '云端加密保存 保留 30 天' : TK.on == null ? '' : tkKeep() ? '仅保存在这台手机' : '关闭页面后清除';
	const draw = () => tkList().map((x) => `<div class="axh" data-k="${esc(x.id)}"><button class="file" type="button" data-o="${esc(x.id)}"><div><b class="ell">${esc(x.t || '图片')}</b><span class="muted">${esc(ago(x.at * 1000))}${x.id === cur() ? ' · 当前对话' : ''}</span></div></button><button class="btn sm" type="button" data-d="${esc(x.id)}">删除</button></div>`).join('') + (tkMore() ? '<button class="btn axmr" type="button" data-more>更早的</button>' : '') || '<div class="empty">暂无对话</div>';
	if (axOwn()) try { AX.d = await P('aic_get', {}, 20000); } catch (e) {}
	modal(`<div class="sheethead"><h3>历史对话</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-l>${draw()}</div>${foot ? `<p class="muted axhn">${foot}</p>` : ''}`, (m, close) => {
		const L = m.querySelector('[data-l]'); L.onclick = (e) => {
			const o = e.target.closest('[data-o]'), d = e.target.closest('[data-d]'), mr = e.target.closest('[data-more]');
			if (mr) return busy(mr, async () => { await tkOld(tkMore()); L.innerHTML = draw(); });
			if (d) return void tkDel(d.dataset.d, d).then((ok) => { if (ok) L.innerHTML = draw(); });
			if (o) { close(null); if (o.dataset.o !== cur()) tkShow(o.dataset.o); }
		};
	});
}
async function tkDel(c, b) {
	if (AX.on && c === AX.cid) { toast('AI 正在回答 停止后才能删除', true); return false; }
	if (!(await confirmBox('删除这段对话', TK.on ? '云端和手机中的都会删除 无法恢复' : '无法恢复', '删除', true))) return false;
	let ok = false; await busy(b, async () => {
		await P('talk_clear', { c, s: TK.p.filter((p) => p.c === c && p.s > 0).map((p) => p.s) }, 60000); ok = true;
		const now = c === (AX.cid || TK.c); TK.p = TK.p.filter((p) => p.c !== c); if (AX.d) AX.d.hist = (AX.d.hist || []).filter((x) => x.id !== c); if (now) KY.l = []; tkSave(); if (now || !(AX.cid || TK.c)) { axNew(); axHead(); }
	}); return ok;
}
// 清空：云端、路由器、这台都删，别的手机下次打开也跟着删
async function tkClear() {
	const r = await P('talk_clear', { all: true }, 60000); KY.l = []; KY.did = []; TK.p = []; TK.s = Math.max(TK.s, r.cs || 0); if (AX.d) AX.d.hist = []; tkSave(); axNew(); axHead(); return r;
}
document.addEventListener('visibilitychange', () => { if (page !== 'aic' || !token) return; if (document.hidden) { if (tkGrab()) tkSync(); } else tkLater(1500); });
