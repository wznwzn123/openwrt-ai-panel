/* ---------- 我们自己的机器人「かぐや」（用户 12/23 定，效果图在内部仓库 design/kaguya-1223/）----------
   听懂话在 41-kgnlu.js，这里管：聊天的样子、问清楚、真的去做、撤回、一步一步查问题。
   - 做事都走现有的 P.* 和工具，权限跟按钮一样，路由器那边照旧再查一遍；没有新的权限
   - 固定的话不经过 AI、不经过官网；聊天只在这一页的内存里，关掉就没了
   - 会断网的照样先问（kyOk），能撤回的都给「撤销」
   - 家人也能用，只能做自己有权限的；交给 AI、改头像、教她只有主账号 */
const KY_MOON = '<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><path d="M41.91 24.45A29 29 0 1 0 75.55 58.09A24 24 0 0 1 41.91 24.45Z" fill="#F4F1EA"/><path d="M62.6 21.4A17 17 0 0 1 78.6 37.4" stroke="#FFB547" stroke-width="4" stroke-linecap="round"/><circle cx="63" cy="37" r="7" fill="#FFB547"/></svg>';
const KY = { l: [], fn: {}, fi: 0, did: [], hist: [], last: null, pend: null, cfg: { say: [], first: true, ai: true, cmds: {} }, img: '', devs: [], groups: [], busy: false, stop: false, at: 0, home: null, todo: null, redo: null, note: [] };
const kyFar = () => Math.floor(Date.now() / 1000) + 10 * 365 * 86400;
// 这件事要哪个权限（跟路由器 FAM_GROUPS 一样；没写的谁都能看）
const KY_PM = { subadd: 'owner', subed: 'owner', subuse: 'owner', devuse: 'usage', guestpw: 'net', guest: 'net', unguest: 'net', speed: 'speed', delay: 'node', best: 'node', tonode: 'node', conns: 'node', pause: 'parent', resume: 'parent', limit: 'parent', unlimit: 'parent', bypass: 'parent', unbypass: 'parent', rename: 'parent', mode: 'proxy', dns: 'proxy', sub: 'proxy', pxre: 'proxy', pxoff: 'proxy', pxon: 'proxy', ledoff: 'owner', ledon: 'owner', reboot: 'sys', cmd: 'owner', plan: 'parent', split: 'proxy', wifiset: 'net', guestset: 'net', sched: 'owner' };
const KY_PN = { usage: '上网统计', net: '完全控制', speed: '测速', node: '切换节点', parent: '家长控制', proxy: '代理设置', sys: '系统操作' };
const kyCan = (i) => !KY_PM[i] || canPerm(KY_PM[i]);
const kyAi = () => !KO.dn && axOwn() && KY.cfg.ai !== false && !!(AX.d && AX.d.cur); // 听不懂的有没有 AI 可以交

/* ---- 准备：设备、节点、教过的话。打开这一页时读一次，做完事再读 ---- */
async function kyLoad(force) {
	if (!force && Date.now() - KY.at < 20000) return KY.loading;
	KY.at = Date.now(); const clash = (pxAct() || {}).kind === 'clash';
	KY.loading = Promise.all([
		P('kg_get', { me: true }, 20000).then(async (c) => { const av = KY.cfg.av; KY.cfg = c; if (c.av && (c.av !== av || !KY.img)) { const r = await P('kg_img').catch(() => null); if (r && AV_RE.test(r.u || '')) KY.img = r.u; } else if (!c.av) KY.img = ''; if (c.av !== av) kyFace(); }).catch(() => {}),
		P('devices').then((r) => { KY.devs = (r.devices || []).filter((d) => d.mac); }).catch(() => {}),
		clash ? kyGroups().catch(() => {}) : null, kyModel(), (KM.ck || knLoad(), null),
		P('pause_list').then((r) => { if (r && r.devs) PZ = r; }).catch(() => {}),
	]).then(() => koFill()); // 没读到的（路由器离线）用上次留的
	return KY.loading;
}
async function kyGroups() { KY.groups = (await P('groups')).groups || []; return KY.groups; }
// 猜意思的小模型（kg.bin，约 100 KB）：没下到就只用规则
async function kyModel() { if (KG_M || KY.mdl) return; KY.mdl = true; try { const r = await fetch('kg.bin'); if (r.ok) kgLoad(await r.arrayBuffer()); } catch (e) {} KY.mdl = false; }
const KY_NB = /剩余|流量|到期|过期|官网|套餐|重置|更新|订阅|客服|网址|频道|群组/;
function kyGrp() { const L = KY.groups.filter((g) => g.type === 'Selector' && g.nodes.some((n) => !n.group)), want = store.get('rp_qgrp') || (ASW.st && ASW.st.group); return L.find((g) => g.name === want) || L[0] || null; }
const kyNodes = () => { const g = kyGrp(); return g ? g.nodes.filter((n) => !n.group && !KY_NB.test(n.name)) : []; };
const kyDev = (m) => KY.devs.find((d) => d.mac === m) || { mac: m, name: (PZ.devs[m] || {}).name };
const kyN = (m) => { const d = kyDev(m); return d.name || d.ip || m; };
const kyNs = (l) => (l.length > 3 ? kyN(l[0]) + ' 等 ' + l.length + ' 台' : l.map(kyN).join('、'));
const kyCtx = () => ({ now: Date.now(), me: KY.cfg.me, devs: KY.devs.map((d) => ({ mac: d.mac, name: d.name || d.ip || '', kind: devKind(d) })), nodes: kyNodes().map((n) => n.name), last: KY.last, pend: KY.pend ? 1 : undefined, taught: KY.cfg.say, ...lyCtx() });
// 时间：{ min } { hm } { to } { inf } → 到什么时候（秒），没说就是一直
function kyUntil(t) {
	const n = Date.now();
	if (!t || t.inf) return kyFar();
	if (t.min) return Math.floor(n / 1000 + t.min * 60);
	if (t.to > n) return Math.floor(t.to / 1000);
	if (t.hm) { const d = new Date(), m = t.hm.split(':'); d.setHours(+m[0], +m[1], 0, 0); if (d <= n) d.setDate(d.getDate() + 1); return Math.floor(d / 1000); }
	return kyFar();
}
const kyWhen = (u) => (pzFar(u) ? '手动恢复' : pzWhen(u).replace(/ 自动恢复$/, ''));

/* ---- 聊天的样子 ---- */
const kyAv = (c) => `<span class="kyav ${c || ''}">${KY.img ? `<img src="${esc(KY.img)}" alt="">` : KY_MOON}</span>`;
// AI 回答左边也是她的头像：用背景图，字一边出一边重画也不闪
const kyBg = () => { const b = $('axList'); if (b) b.style.setProperty('--kyav', 'url("' + (KY.img || 'data:image/svg+xml,' + encodeURIComponent(KY_MOON.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))) + '")'); if (b) b.classList.toggle('kyim', !!KY.img); };
function kyFace() { kyBg(); document.querySelectorAll('.kyav').forEach((e) => { e.innerHTML = KY.img ? `<img src="${esc(KY.img)}" alt="">` : KY_MOON; }); }
function kyPut(el) { // 跟 AI 的对话排在同一条线上：记下插在第几条后面，整页重画时照原样放回去
	KY.l.push({ at: AX.l.length, el, ts: Date.now() }); tkLater(5000); const box = $('axList'), hi = box && box.querySelector('.kyhome');
	if (hi) hi.remove();
	if (box && AX.view === 'chat') { box.appendChild(axIn(el)); axDown(true); }
	const nb = document.querySelector('#p-aic .axhead [data-ax="new"]'); if (nb) nb.classList.remove('hidden');
}
const kyMe = (t) => { KY.said = t; KY.saidt = Date.now(); kyPut(axEl('chrow me', `<div class="chbub">${esc(t)}</div>`)); };
function kyRow() { const el = axEl('kyr', `<button type="button" class="kyw" data-kys="set" aria-label="かぐや">${kyAv('m')}</button><div class="kyb"></div>`); kyPut(el); return el.lastElementChild; }
// 她问了、用户打字回答的：后面的结果另起一行，排在那句回答下面（_lz 由 kyHear 标上；没有东西要加就不起空行）
// 转圈那行做完：淡出收起；这时有新内容就直接占它的位置，下面不跳
const kyOff = (e) => { if (RM() || !e.animate || !e.isConnected) return e.remove(); e.classList.add('kygo'); const h = e.offsetHeight + 'px', a = e.animate([{ opacity: 1, height: h, marginBottom: 0 }, { opacity: 0, height: h, marginBottom: 0, offset: 0.55 }, { opacity: 0, height: 0, marginBottom: '-8px' }], { duration: 300, easing: MXE }); a.onfinish = a.oncancel = () => e.remove(); };
const kyAdd = (b, e) => { while (b._to) b = b._to; const go = b.querySelector(':scope>.kygo'); if (go) go.remove(); if (b._lz) { b._lz = false; b = b._to = kyRow(); } b.appendChild(axIn(e)); if (b.isConnected) axDown(true); return e; };
const kyTx = (b, t) => kyAdd(b, axEl('kysay', esc(t)));
const kyBt = (t, f, p) => { const i = ++KY.fi; KY.fn[i] = f; return `<button type="button" class="btn sm${p ? ' primary' : ''}" data-ky="${i}"${f._p ? ` data-p="${esc(f._p)}"` : f._q ? ` data-q="${esc(f._q)}"` : ''}>${esc(t)}</button>`; };
// 正在做的那一行：转圈和字，做完打勾留着（log）或者收掉
async function kyDo(b, t, p, keep) {
	const e = kyAdd(b, axEl('kyst', `<i class="run"></i><span>${esc(t)}</span>`)); let ok = true;
	try { return await (typeof p === 'function' ? p(e) : p); } catch (x) { ok = false; throw x; } finally {
		if (keep && ok) { e.classList.add('ok'); e.firstElementChild.outerHTML = `<i class="ok">${axSvg('ok', 3.4)}</i>`; } else if (keep) { e.firstElementChild.outerHTML = `<i class="bad">${axSvg('no', 3.4)}</i>`; } else kyOff(e);
	}
}
// 结果卡片。行：{ ok | bad, t, s, sub, bar: 0–1, mono }；按钮：[字, 做什么, 主要]
const kyCard = (b, rows, btns, cls) => kyAdd(b, kyCardEl(rows, btns, cls));
function kyCardEl(rows, btns, cls) {
	const h = rows.filter(Boolean).map((r) => `<div class="kyl">${r.ok ? `<i class="ok">${axSvg('ok', 3.4)}</i>` : r.bad ? `<i class="bad">${axSvg('no', 3.4)}</i>` : r.gone ? `<i class="gone">${axSvg('ok', 3.4)}</i>` : ''}<div class="kyt${r.bar != null ? ' n' : ''}"><b class="ell">${esc(r.t)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>${r.bar != null ? `<span class="kybar"><i style="width:${Math.max(3, Math.round(r.bar * 100))}%"></i></span>` : ''}${r.s != null && r.s !== '' ? `<span class="kyv${r.mono ? ' mono' : ''}"${r.sec ? ' data-sec="没带"' : ''}>${esc(r.s)}</span>` : ''}</div>`).join('');
	return axEl('kycd' + (cls ? ' ' + cls : ''), h + ((btns || []).filter(Boolean).length ? `<div class="kybs">${btns.filter(Boolean).map((x) => kyBt(x[0], x[1], x[2])).join('')}</div>` : ''));
}
const kyChips = (b, l) => (l.filter(Boolean).length ? kyAdd(b, axEl('kych', l.filter(Boolean).map((x) => kyBt(x[0], x[1], x[2])).join(''))) : null);
const kySayB = (t, s) => [t, Object.assign(() => kyHear(s), { _q: s })]; // 点了等于说这一句
const kyGo = (t, p, f) => [t, Object.assign(() => (f ? f() : go(p)), f ? {} : { _p: p })];

/* ---- 问清楚 ---- */
// 点按钮、打字回答都行：「第二个」「都停」「客厅那台」。hear 回 undefined = 这句不是在回答
function kyWait(hear, fin) {
	return new Promise((ok) => { const p = { hear, done: (v) => { if (KY.pend === p) KY.pend = null; if (p.off) return; kyBusy(); p.off = true; if (fin) fin(v); ok(v); } }; if (KY.pend) KY.pend.done(null); KY.pend = p; kyBusy(); });
}
function kyAsk(b, q, opts, hear) {
	if (q) kyTx(b, q); let el, p = null;
	const pick = (v, i) => { if (p) p.done(v, i); };
	el = kyChips(b, opts.map((o, i) => [o[0], () => { el._i = i; pick(o[1]); }]));
	const r = kyWait((t, x) => {
		const a = x.acts[0] || {};
		if (a.i === 'pickn') { const i = a.all ? opts.findIndex((o) => /^(?:都|两台都|全部)/.test(o[0])) : a.n - 1; if (opts[i]) { el._i = i; return opts[i][1]; } return undefined; }
		if (/^(?:no|stop|keep)$/.test(a.i || '')) return null;
		if (opts.length === 1 && a.i === 'yes') { el._i = 0; return opts[0][1]; }
		const i = opts.findIndex((o) => kgNorm(o[0]) === kgNorm(t)); if (i >= 0) { el._i = i; return opts[i][1]; }
		return hear ? hear(t, x) : undefined;
	}, () => { [...el.querySelectorAll('.btn')].forEach((e, i) => { e.disabled = true; e.classList.toggle('primary', i === el._i); }); });
	p = KY.pend; return r;
}
// 要点确认的：写清楚后果
function kyOk(b, t, s, yes, pre) {
	const el = kyAdd(b, axEl('axok', `<h4>${esc(t)}</h4>${s ? `<p class="kyp">${esc(s)}</p>` : ''}${pre ? `<pre>${esc(pre)}</pre>` : ''}<div class="btngrid">${kyBt('取消', () => p.done(false)).replace('btn sm', 'btn')}${kyBt(yes, () => p.done(true), 1).replace('btn sm', 'btn')}</div>`));
	const r = kyWait((x, y) => { const i = (y.acts[0] || {}).i; return i === 'yes' ? true : /^(?:no|stop|keep)$/.test(i || '') ? false : undefined; }, (v) => {
		const g = el.querySelector('.btngrid'); axGrowBox(el, () => { el.classList.add('off'); g.outerHTML = `<p class="kyp">${v ? '已允许' : '已取消'}</p>`; });
	}); const p = KY.pend; return r.then(Boolean);
}
const kyDevOpt = (l) => l.map((d) => [kyN(d.mac || d), [d.mac || d]]);
// 问「哪台」「多少」的时候说了别的事：不当成回答（「别停手机」不能当成选了手机）
const kyElse = (t, x, i) => { const l = /^(?:do|pick|ask)$/.test(x.st) ? x.acts.filter((a) => (KG_I[a.i] || {}).k !== 'm') : []; return (l.length && !(l.length === 1 && l[0].i === i)) || /别(?!的|人)|不要|不用|不是|不想|没有?|算了|吗|么$|[?？]/.test(t); };
const kyHearDev = (i, l) => (t, x) => { const f = x.acts[0] || {}; if (f.i === 'fix' && f.dev && f.dev.length) return f.dev; if (kyElse(t, x, i)) return undefined; const c = kyCtx();
	// 先在问的这几台里找，没有再看全部
	for (const z of [l.map((d) => c.devs.find((y) => y.mac === (d.mac || d))).filter(Boolean), c.devs]) { const g = kgDevs(kgNorm(t), Object.assign({}, c, { devs: z })).g; if (g.length && g.every(kgSure)) return g.map((y) => y[0].mac); }
	return undefined;
};
// 缺什么问什么；回 false = 不做了
async function kyNeed(b, a) {
	const act = (KG_I[a.i] || {}).k === 'd';
	if (a.or === 'pxre') { const v = await kyAsk(b, '重启哪个？', [['路由器', 'reboot'], [((pxAct() || {}).name || 'OpenClash'), 'pxre']]); if (!v) return false; a.i = v; }
	if (a.or === 'pause' && a.dev) { const v = await kyAsk(b, '你是说 ' + kyNs(a.dev) + '：', [['上不了网了 帮我查', 'down'], ['把它断网', 'pause']]); if (!v) return false; a.i = v; }
	delete a.or;
	if (a.pick) {
		let got = a.with || [];
		for (const [g, lo] of [[a.pick, a.unk]].concat(a.more || [])) {
			const l = g.slice(0, 10), u = lo ? '没有叫「' + lo + '」的，' : '', all = act && g.length > 1 && g.length < 5 && !/^(?:rename)$/.test(a.i);
			const v = await kyAsk(b, u ? u + (l.length === 1 ? '是这台吗？' : '是哪台？') : '有 ' + g.length + ' 台，哪台？', kyDevOpt(l).concat(all ? [[g.length === 2 ? '两台都要' : '都要', g.map((d) => d.mac)]] : []), kyHearDev(a.i, l));
			if (!v) return false; got = got.concat(v);
		}
		a.dev = got.filter((x, i) => got.indexOf(x) === i); delete a.pick; delete a.unk; delete a.more; delete a.with; delete a.ask;
	}
	if (a.ask === 'dev') {
		const on = KY.devs.filter((d) => a.i !== 'resume' || (PZ.devs[d.mac] || {}).on).sort((x, y) => (y.online ? 1 : 0) - (x.online ? 1 : 0)), l = on.slice(0, 8);
		if (!l.length) { kyTx(b, a.i === 'resume' ? '现在没有被暂停的设备' : KY.devs.length ? '没有能选的设备' : '还没读到设备 等几秒再说一次'); return false; }
		const v = await kyAsk(b, a.unk ? '没找到「' + a.unk + '」，是哪台？' : '哪台？', kyDevOpt(l), kyHearDev(a.i, l)); if (!v) return false; a.dev = v; delete a.ask;
		if (a.i === 'limit' && !a.rate) a.ask = 'rate'; if (a.i === 'rename' && !a.name) a.ask = 'name';
	}
	if (a.i === 'limit' && !a.rate) { const v = await kyAsk(b, '限到多少？', [[5, 0], [10, 0], [20, 0], [50, 0]].map((x) => [x[0] + ' Mbps', { v: x[0] }]), (t, x) => { const r = kgRate(kgNorm(t)), m = /^[^\d分钟小时点天]*(\d+(?:\.\d+)?)[^\d分钟小时点天]*$/.exec(t); if (kyElse(t, x, 'limit')) return undefined; return r ? { v: r.v, up: r.up, dn: r.dn } : m && +m[1] > 0 ? { v: +m[1] } : undefined; }); if (!v) return false; a.rate = v; }
	if (a.i === 'rename' && !a.name) { kyTx(b, '叫什么名字？'); const v = await kyWait((t, x) => (/^(?:no|stop|keep)$/.test((x.acts[0] || {}).i || '') ? null : t.trim().slice(0, 30) || undefined)); if (!v) return false; a.name = v; }
	if (a.i === 'mode' && !a.mode) { const v = await kyAsk(b, '换成哪个模式？', [['规则', 'rule'], ['全局', 'global'], ['直连', 'direct']]); if (!v) return false; a.mode = v; }
	if (a.i === 'tonode' && !a.node) {
		const N = kyNodes(), l = (a.nodes ? N.filter((n) => a.nodes.includes(n.name)) : N).slice().sort((x, y) => (x.delay > 0 ? x.delay : 1e9) - (y.delay > 0 ? y.delay : 1e9)).slice(0, 8);
		if (!l.length) { kyTx(b, N.length ? '没有' + (a.unk ? '「' + a.unk + '」' : '这个地区') + '的节点' : '现在读不到节点'); return false; }
		const v = await kyAsk(b, a.nodes ? '有 ' + a.nodes.length + ' 个，哪个？' : '换到哪个？', l.map((n) => [n.name + (n.delay > 0 ? ' ' + n.delay + ' 毫秒' : ''), n.name]), (t, x) => { const r = kgNode(kgNorm(t), kyCtx()); return kyElse(t, x, 'tonode') ? undefined : r.l.length === 1 ? r.l[0] : undefined; }); if (!v) return false; a.node = v;
	}
	delete a.ask; return true;
}

/* ---- 做过的事：能撤回 ---- */
function kyDid(x) { x.t = Date.now(); kmDid(x); koSnapSoon(); if (x.t - (KY.saidt || 0) < 60000) x.q = KY.said; KY.did.unshift(x); KY.did.length = Math.min(KY.did.length, 20); return x; }
async function kyUndo(x, fix) {
	if (x.off) return; x.off = true; kiBad(x, fix && 'fix');
	try { for (const s of x.un) await kyStep(s); } catch (e) { x.off = false; throw e; }
	if (x.card) axGrowBox(x.card, () => { x.card.classList.add('off'); const g = x.card.querySelector('.kybs'), L = [...x.card.querySelectorAll('.kyl')], V = L.filter((v) => v.querySelector('i.ok')); if (g) g.remove(); (V.length ? V : L.slice(0, 1)).forEach((v) => { const s = v.querySelector('.kyv') || v.appendChild(axEl('kyv')); s.textContent = '已撤销'; const i = v.querySelector('i.ok'); if (i) i.className = 'gone'; }); });
	tkUndone(x); kmUndid(x);
}
const kyUn = (x) => ['撤销', () => kyUndo(x)];
// 撤销要做的几步：写成「接口 + 参数」，存得下来，刷新以后 10 分钟内照样能撤（42-ktalk.js）。@ 开头的不是路由器接口
const KY_US = {
	'@node': async (a) => { await tool('switch_proxy', a); const g = KY.groups.find((x) => x.name === a.group); if (g) g.now = a.node; ncStale(); },
	'@lay': (l) => lySet(l), '@look': (a) => lkBack(a),
};
async function kyStep([m, a]) {
	if (KY_US[m]) return KY_US[m](a);
	if (m === 'pause_set' && !(a.until * 1000 > Date.now())) a = { mac: a.mac, resume: true }; // 原来没停、原来停到的时间也过了：放开
	const r = await P(m, a, 30000);
	if (m === 'pause_set') PZ = r; else if (m === 'rl_set') DRL = r; else if (m === 'set_mode') applyMode(a.mode); else if (m === 'dev_rename') await kyLoad(true);
	return r;
}

/* ---- 每件事怎么做 ---- */
const kyRate = (r) => { const o = {}; const k = Math.round(r.v * 1000); if (r.up && !r.dn) o.up = k; else if (r.dn && !r.up) o.down = k; else o.down = o.up = k; return o; };
const kyMB = (n) => B(n) + '/s';
const KY_DO = {
	/* 看 */
	async who(b) {
		const cl = (pxAct() || {}).kind === 'clash'; let top = [], l0 = null, l1 = null;
		await kyDo(b, '正在查看 约 2 秒', async () => {
			if (cl) { const x = await P('connections'), t0 = Date.now(); l0 = await P('live').catch(() => null); await new Promise((r) => setTimeout(r, 2000)); const y = await P('connections'), dt = (Date.now() - t0) / 1000, o = {}, m = {}; (x.connections || []).forEach((c) => { o[c.id] = c.dl + c.ul; });
				(y.connections || []).forEach((c) => { const d = c.dl + c.ul - (o[c.id] == null ? c.dl + c.ul : o[c.id]); if (d > 0) m[c.src] = { n: c.src_name || c.src, v: ((m[c.src] || {}).v || 0) + d / dt }; }); top = Object.keys(m).map((k) => m[k]).sort((p, q) => q.v - p.v).filter((z) => z.v > 2048).slice(0, 5); }
			else { await P('live').catch(() => null); await new Promise((r) => setTimeout(r, 1500)); }
			l1 = await P('live').catch(() => null);
		});
		const all = l1 && l1.rx != null ? l1.rx + (l1.tx || 0) : null, sum = top.reduce((n, x) => n + x.v, 0);
		if (!top.length) {
			kyTx(b, all == null ? '现在看不出来' : all < 51200 ? '现在没人在大量用网，全家 ' + kyMB(all) : '全家现在 ' + kyMB(all) + '，分不出是哪台：没经过代理插件的看不到');
			return kyChips(b, [['今天用量排行', () => kyRun([{ i: 'traf', top: true }])]]);
		}
		kyCard(b, top.map((x) => ({ t: x.n, bar: x.v / top[0].v, s: kyMB(x.v) })), [kyCan('pause') && top[0].v > 1e6 ? ['暂停' + (top.length > 1 ? '第一台' : '它'), () => { const d = KY.devs.find((z) => (z.name || z.ip) === top[0].n); return d && kyRun([{ i: 'pause', dev: [d.mac] }]); }] : null, kyGo('查看连接', 'conn')]);
		if (all != null && all > sum * 1.6 && all - sum > 512000) kyTx(b, '还有 ' + kyMB(all - sum) + ' 没经过代理插件，分不出是哪台');
	},
	async devs(b) {
		await kyLoad(true); const on = KY.devs.filter((d) => d.online);
		if (!on.length) return kyTx(b, KY.devs.length ? '现在没有设备在线' : '没读到设备');
		kyTx(b, on.length + ' 台在线'); kyCard(b, on.slice(0, 8).map((d) => ({ t: d.name || '未命名设备', s: d.since ? dur(Date.now() / 1000 - d.since) : d.ip })), [on.length > 8 ? kyGo('查看全部 ' + on.length + ' 台', 'dev') : kyGo('打开设备页', 'dev')]);
	},
	async newdev(b) {
		await kyLoad(true); const w = await P('wd', { limit: 300 }), t = Date.now() / 1000 - 7 * 86400, l = (w.events || []).filter((e) => e.t > t && /新设备|没见过/.test(e.msg || '')).slice(0, 5);
		if (!l.length) { kyTx(b, '7 天内没有新设备连上'); return kyChips(b, [kyGo('查看全部设备', 'dev')]); }
		kyCard(b, l.map((e) => ({ t: e.msg, sub: String(e.detail || '').split('\n')[0].slice(0, 80), s: ago(e.t * 1000) })), [kyGo('查看设备', 'dev'), kyGo('更改 Wi-Fi 密码', 'wifi')]);
	},
	async devinfo(b, a) {
		if (!(a.dev || []).length) return KY_DO.devs(b);
		const [t] = await kyDo(b, '正在查看', () => Promise.all([P('traffic').catch(() => null), P('rl_get').then((r) => { DRL = r; }).catch(() => {}), kyLoad(true)])), day = t && t.days && t.days[t.today];
		for (const m of a.dev.slice(0, 4)) {
			const d = kyDev(m), u = day && day[m], z = PZ.devs[m];
			kyCard(b, [{ t: kyN(m), s: d.online ? '在线' : '不在线' }, d.ip ? { t: 'IP', s: d.ip, mono: 1 } : null, u ? { t: '今日用量', s: B((+u[0] || 0) + (+u[1] || 0) + (+u[2] || 0) + (+u[3] || 0)) } : null, z && z.on ? { t: '已暂停', s: z.until ? kyWhen(z.until) : '定时断网' } : null, rlSub(m) ? { t: '限速', s: rlSub(m) } : null],
				[kyCan('pause') ? (z && z.on ? ['恢复上网', () => kyRun([{ i: 'resume', dev: [m] }])] : ['暂停上网', () => kyRun([{ i: 'pause', dev: [m] }])]) : null, kyCan('devuse') ? ['查看使用情况', () => usOpen(m)] : null]);
		}
	},
	async devuse(b, a) {
		if (!(a.dev || []).length) { const v = await kyAsk(b, '看哪台？', kyDevOpt(KY.devs.slice(0, 8)), kyHearDev(a.i, KY.devs)); if (!v) return false; a.dev = v; }
		const m = a.dev[0], r = await kyDo(b, '正在查看 ' + kyN(m), async () => { const [u, t] = await Promise.all([P('usage_get', { mac: m }, 20000), splTbl().catch(() => null)]); return { u, t }; });
		if (!r.u.on) { kyTx(b, '上网统计没打开，看不到用了什么'); return kyChips(b, [kyGo('前往开启', 'usage')]); }
		const x = r.u.det || {}, l = usGroup(x.doms || [], r.t).apps.slice().sort((p, q) => q.mins - p.mins).slice(0, 5);
		if (!l.length) return kyTx(b, kyN(m) + ' 今天还没有记录');
		kyCard(b, l.map((p) => ({ t: p.name, bar: p.mins / Math.max(1, l[0].mins), s: usMin(p.mins) })), [['查看全部', () => usOpen(m)]]);
	},
	async traf(b, a) {
		const t = await kyDo(b, '正在计算', () => P('traffic')), days = t.days || {}, td = t.today || new Date().toISOString().slice(0, 10), pick = {};
		const add = (d) => { for (const k in days[d] || {}) { const v = days[d][k]; if (Array.isArray(v)) pick[k] = (pick[k] || 0) + v.reduce((n, x) => n + (+x || 0), 0); } };
		let nm = '今天'; if (a.mo) { nm = '这个月'; Object.keys(days).filter((d) => d.slice(0, 7) === td.slice(0, 7)).forEach(add); } else if (a.ys) { nm = '昨天'; const y = new Date(td + 'T12:00:00'); y.setDate(y.getDate() - 1); add(y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0')); } else add(td);
		if ((a.dev || []).length) return kyCard(b, a.dev.slice(0, 6).map((m) => ({ t: kyN(m), s: B(pick[m] || 0) })), [kyGo('查看流量统计', 'traf')]);
		const l = Object.keys(pick).filter((k) => pick[k] > 0).sort((x, y) => pick[y] - pick[x]), sum = l.reduce((n, k) => n + pick[k], 0);
		if (!l.length) { kyTx(b, nm + '还没有记录'); return; }
		kyTx(b, nm + '用了 ' + B(sum)); const top = l.filter((k) => k !== 'other').slice(0, 5);
		kyCard(b, top.map((k) => ({ t: k === 'router' ? '路由器本身' : (t.names || {})[k] || kyN(k), bar: pick[k] / pick[top[0]], s: B(pick[k]) })), [kyGo('查看流量统计', 'traf')]);
	},
	async stat(b) {
		const [o, h] = await kyDo(b, '正在查看', () => Promise.all([P('overview'), P('home_stats').catch(() => null)])), a = pxAct(), run = o.clash && o.clash.running, s = o.system || {}, low = s.mem_avail && s.mem_avail < 25e6;
		KY.home = { o, h };
		kyCard(b, [o.wan ? { [o.wan.up ? 'ok' : 'bad']: 1, t: '宽带' + (o.wan.up ? '正常' : '已断开'), s: o.wan.up && o.wan.uptime ? '已连接 ' + dur(o.wan.uptime) : '' } : null,
			a ? { [(a.kind === 'clash' ? run : a.running) ? 'ok' : 'bad']: 1, t: a.name + ((a.kind === 'clash' ? run : a.running) ? ' 运行中' : ' 未运行'), s: run && o.clash.mode ? MODE[o.clash.mode] + '模式' : '' } : null,
			h && h.devices ? { t: '在线', s: h.devices.online + ' 台' } : null, o.speed ? { t: '当前网速', s: '↓ ' + kyMB(o.speed.rx) + ' ↑ ' + kyMB(o.speed.tx) } : null, low ? { bad: 1, t: '内存不足', s: '剩余 ' + B(s.mem_avail) } : null], [['详细检查', () => kyRun([{ i: 'slow' }])]]);
	},
	async node(b) {
		await kyDo(b, '正在查看', kyGroups()); const g = kyGrp(); if (!g) return kyTx(b, '现在读不到节点');
		const n = g.nodes.find((x) => x.name === g.now) || {}, deep = n.group ? (KY.groups.find((x) => x.name === g.now) || {}).now : '';
		kyCard(b, [{ t: g.now || '没选', sub: g.name + (deep ? '，现在走 ' + deep : ''), s: n.delay > 0 ? n.delay + ' 毫秒' : '' }], [kyCan('best') ? ['切换到最快的节点', () => kyRun([{ i: 'best' }])] : null, kyGo('查看节点', 'proxy')]);
	},
	async nodes(b) {
		await kyDo(b, '正在查看', kyGroups()); const l = kyNodes(), g = kyGrp(); if (!l.length) return kyTx(b, '现在读不到节点');
		kyTx(b, '「' + g.name + '」里有 ' + l.length + ' 个节点'); kyCard(b, l.slice().sort((x, y) => (x.delay > 0 ? x.delay : 1e9) - (y.delay > 0 ? y.delay : 1e9)).slice(0, 6).map((n) => ({ [n.name === g.now ? 'ok' : 'x']: 1, t: n.name, s: n.delay > 0 ? n.delay + ' 毫秒' : '未测试' })), [kyCan('delay') ? ['开始测速', () => kyRun([{ i: 'delay' }])] : null, kyGo('查看全部', 'proxy')]);
	},
	async pxstat(b) {
		const a = pxAct(); if (!a) return kyTx(b, '这台路由器没装代理插件');
		const o = await kyDo(b, '正在查看', () => P('overview')), on = a.kind === 'clash' ? o.clash && o.clash.running : a.running, m = o.clash && o.clash.mode;
		kyCard(b, [{ [on ? 'ok' : 'bad']: 1, t: a.name + (on ? ' 运行中' : ' 未运行'), s: on && m ? MODE[m] + '模式' : '' }], [kyCan('pxon') ? (on ? null : ['启动', () => kyRun([{ i: 'pxon' }])]) : null, on && m === 'direct' && kyCan('mode') ? ['切换到规则模式', () => kyRun([{ i: 'mode', mode: 'rule' }])] : null]);
	},
	async guestpw(b) {
		GU.d = await kyDo(b, '正在查看', () => P('guest_get')); const g = GU.d;
		if (!g.on) { kyTx(b, '访客 Wi-Fi 没开'); return kyChips(b, [['打开', () => kyRun([{ i: 'guest' }]), 1]]); }
		kyCard(b, [{ t: g.ssid, s: g.forever ? '一直开启' : guAt(g.until) + ' 关闭' }, { t: '密码', s: g.key, mono: 1, sec: 1 }], [['二维码', guQr], ['复制', () => copyText('Wi-Fi：' + g.ssid + '\n密码：' + g.key)], ['关闭', () => kyRun([{ i: 'unguest' }])]]);
	},
	async paused(b, a) {
		PZ = await P('pause_list'); const l = Object.keys(PZ.devs || {}).filter((m) => PZ.devs[m].on && (!(a.dev || []).length || a.dev.includes(m)));
		if (!l.length) return kyTx(b, (a.dev || []).length ? kyNs(a.dev) + ' 没有被暂停' : '没有被暂停的设备');
		kyCard(b, l.slice(0, 8).map((m) => ({ t: kyN(m), s: PZ.devs[m].until ? kyWhen(PZ.devs[m].until) : '定时断网' })), [kyCan('resume') && l.some((m) => PZ.devs[m].until) ? [l.length > 1 ? '全部恢复' : '恢复上网', () => kyRun([{ i: 'resume', dev: l.filter((m) => PZ.devs[m].until) }])] : null]);
	},
	async outage(b) {
		const w = await kyDo(b, '正在读取记录', () => P('wd', { limit: 300 })), t = Date.now() / 1000 - 7 * 86400, l = (w.events || []).filter((e) => e.t > t && e.lvl === 'err');
		if (!l.length) { kyTx(b, '近 7 天没有断过'); return; }
		kyTx(b, '近 7 天出过 ' + l.length + ' 次问题'); kyCard(b, l.slice(0, 5).map((e) => ({ t: e.msg, s: ago(e.t * 1000) })), [kyGo('查看断线记录', 'wd')]);
	},
	async hw(b, a) {
		const s = (await kyDo(b, '正在查看', () => P('overview'))).system || {}, R = [['temp', s.temp ? { t: '温度', s: Math.round(s.temp) + ' °C' } : null], ['mem', s.mem_avail ? { t: '内存', s: '剩余 ' + B(s.mem_avail) + ' / ' + B(s.mem_total), bar: 1 - s.mem_avail / s.mem_total } : null], ['cpu', s.cpu != null ? { t: 'CPU', s: Math.round(s.cpu) + '%', bar: s.cpu / 100 } : null]];
		const l = R.filter((x) => x[1] && (!a.w || a.w === 'disk' || x[0] === a.w)).map((x) => x[1]); if (!l.length) return kyTx(b, a.w === 'temp' ? '这台路由器读不到温度' : '无法读取');
		kyCard(b, l, [kyGo('查看实时监控', 'mon'), a.w === 'disk' && kyCan('reboot') ? kyGo('查看空间', 'store') : null]);
	},
	async uptime(b) { const o = await P('overview'), s = o.system || {}; kyCard(b, [{ t: '路由器开机', s: dur(s.uptime) }, { t: '上次开机', s: new Date(Date.now() - s.uptime * 1000).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) }, o.wan && o.wan.up ? { t: '宽带已连接', s: dur(o.wan.uptime) } : null]); },
	async info(b) { const s = (await P('overview')).system || {}, m = document.querySelector('meta[name="panel-ver"]'); kyCard(b, [{ t: '型号', s: s.model }, { t: '系统', sub: s.firmware || '' }, m ? { t: '面板', s: 'v' + m.content } : null], [kyGo('我的主页', 'me')]); },
	async myip(b) {
		const r = await kyDo(b, '正在查询出口 IP', () => P('myip', {}, 30000)), o = (r.overseas || []).find((x) => x.kind) || (r.overseas || [])[0];
		if (!r.domestic && !o) return kyTx(b, '没查到，网可能不通');
		kyCard(b, [r.domestic ? { t: '国内出口', sub: r.domestic.geo, s: r.domestic.ip, mono: 1 } : null, o ? { t: '海外出口', sub: o.geo + (o.kind ? ' ' + o.kind : ''), s: o.ip, mono: 1 } : null]);
	},
	async subinfo(b) {
		const l = await kyDo(b, '正在查询订阅', async () => {
			if (pxOC()) { const st = await state(), s = (st.subs || []).filter((x) => x.enabled !== '0').slice(0, 4); return Promise.all(s.map((x) => P('sub_info', { sid: x.sid }, 30000).then((i) => ({ n: x.name, i }), () => ({ n: x.name })))); }
			const L = await P('subx_list'); return Promise.all((L.subs || []).slice(0, 4).map((x) => P('subx_info', { id: x.id }, 30000).then((i) => ({ n: x.name, i }), () => ({ n: x.name }))));
		});
		if (!l.length) return kyTx(b, '还没有订阅');
		kyCard(b, l.map((x) => { const i = x.i || {}, tot = +i.total, use = (+i.upload || 0) + (+i.download || 0), ex = +i.expire; return { t: x.n, sub: ex ? (ex * 1000 < Date.now() ? '已经到期' : new Date(ex * 1000).toLocaleDateString('zh-CN') + ' 到期') : '', s: tot ? '剩余 ' + B(Math.max(0, tot - use)) : '服务商未提供' }; }), [kyCan('sub') ? ['更新订阅', () => kyRun([{ i: 'sub' }])] : null]);
	},
	async todo(b) { const l = await kyDo(b, '正在查看', kyTodo); if (!l.length) return kyTx(b, '没有要处理的'); l.slice(0, 4).forEach((x) => kyCard(b, [{ t: x.t, sub: x.s }], [[x.b, x.f, 1]])); },
	/* 测 */
	async speed(b, a) {
		const k = a.px ? 'proxy' : 'direct', r = await kyDo(b, a.px ? '正在测走代理的网速 约 20 秒' : '正在测宽带 约 10 秒', () => P('speedtest', { kind: k }, 90000));
		if (!(r.down > 0)) { kyTx(b, '没测出来，' + (a.px ? '节点可能不通' : '宽带可能断了')); return kyChips(b, [['查找原因', () => kyRun([{ i: 'slow' }])]]); }
		kyCard(b, [{ ok: 1, t: a.px ? '走代理' : '宽带', sub: r.via || '' , s: '↓ ' + stNum(r.down) + (r.up != null ? ' ↑ ' + stNum(r.up) : '') + ' Mbps' }, r.ping > 0 ? { t: '延迟', s: Math.round(r.ping) + ' 毫秒' } : null], [!a.px && pxOC() && (pxAct() || {}).running !== false ? ['测试代理', () => kyRun([{ i: 'speed', px: true }])] : null]);
	},
	async delay(b) {
		await kyGroups(); const g = kyGrp(); if (!g) return kyTx(b, '现在没有能测的节点');
		await kyDo(b, '正在测试 ' + kyNodes().length + ' 个节点', async () => { await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await kyGroups(); });
		const l = kyNodes().filter((n) => n.delay > 0).sort((x, y) => x.delay - y.delay), now = kyGrp().now; if (!l.length) { kyTx(b, '一个都没测通'); return kyChips(b, [['查找原因', () => kyRun([{ i: 'slow', nd: 1 }])]]); }
		kyCard(b, l.slice(0, 5).map((n) => ({ [n.name === now ? 'ok' : 'x']: 1, t: n.name, s: n.delay + ' 毫秒' })), [kmFast(l)[0].name !== now && kyCan('best') ? ['切换到最快的节点', () => kyRun([{ i: 'tonode', node: kmFast(l)[0].name }]), 1] : null]);
	},
	async site(b, a) { return kySites(b, a); },
	/* 日常 */
	async pause(b, a) {
		const l = a.dev, me = KY.cfg.me && l.includes(KY.cfg.me), u = kyUntil(a.t), old = l.map((m) => [m, (PZ.devs[m] || {}).until]);
		if (me && !(await kyOk(b, '暂停正在使用的这台手机', '面板无法打开 可改用手机流量打开', '暂停'))) return false;
		if (!me && l.length > 3 && !(await kyOk(b, '暂停 ' + l.length + ' 台设备上网', kyNs(l), '暂停'))) return false;
		await kyDo(b, '正在暂停', async () => { for (const m of l) PZ = await P('pause_set', { mac: m, name: kyDev(m).name || undefined, until: u }); });
		const x = kyDid({ i: 'pause', dev: l, n: '暂停 ' + kyNs(l), un: old.map(([m, o]) => ['pause_set', { mac: m, until: o || 0 }]) });
		const far = pzFar(u); x.card = kyCard(b, l.length > 3 ? [{ ok: 1, t: l.length + ' 台已暂停', s: kyWhen(u) }] : l.map((m) => ({ ok: 1, t: kyN(m) + ' 已暂停', s: kyWhen(u) })), [kyUn(x), far ? ['改为 30 分钟', () => kyFix(b, { t: { min: 30 } }, x)] : ['延长 30 分钟', () => kyFix(b, { add: 1, t: { min: 30 } }, x)]]);
		x.until = u;
	},
	async resume(b, a) {
		PZ = await P('pause_list'); const l = a.dev, old = l.map((m) => [m, (PZ.devs[m] || {}).until]).filter((x) => x[1]), sch = l.filter((m) => (PZ.devs[m] || {}).on && !PZ.devs[m].until);
		if (!old.length) { kyTx(b, sch.length ? kyNs(sch) + ' 现在是定时断网的时间' : kyNs(l) + ' 没有被暂停'); if (sch.length) kyChips(b, [['更改定时', () => pauseSheet(kyDev(sch[0]))]]); return; }
		await kyDo(b, '正在恢复', async () => { for (const [m] of old) PZ = await P('pause_set', { mac: m, resume: true }); });
		const x = kyDid({ i: 'resume', dev: old.map((z) => z[0]), n: '恢复 ' + kyNs(old.map((z) => z[0])), un: old.map(([m, o]) => ['pause_set', { mac: m, until: o }]) });
		x.card = kyCard(b, old.slice(0, 6).map(([m]) => ({ ok: 1, t: kyN(m) + ' 能上网了' })), [kyUn(x)]);
	},
	async limit(b, a) {
		DRL = await P('rl_get'); const c = DRL.caps; if (c && !c.ok) { kyTx(b, c.why); return; }
		const r = kyRate(a.rate), old = a.dev.map((m) => [m, DRL.devs[m] || {}]);
		await kyDo(b, '正在限速', async () => { for (const [m, o] of old) DRL = await P('rl_set', { mac: m, down: r.down != null ? r.down : o.down || 0, up: r.up != null ? r.up : o.up || 0, name: kyDev(m).name || undefined }, 20000); });
		const x = kyDid({ i: 'limit', dev: a.dev, n: '限速 ' + kyNs(a.dev), un: old.map(([m, o]) => ['rl_set', { mac: m, down: o.down || 0, up: o.up || 0 }]) });
		x.card = kyCard(b, a.dev.map((m) => ({ [DRL.bad ? 'bad' : 'ok']: 1, t: kyN(m), s: rlSub(m) })), [kyUn(x), DRL.caps && DRL.caps.warn ? ['直连网站无法限速', () => rlSheet(kyDev(a.dev[0]))] : null]);
	},
	async unlimit(b, a) {
		DRL = await P('rl_get'); const old = a.dev.map((m) => [m, DRL.devs[m]]).filter((x) => x[1]); if (!old.length) return kyTx(b, kyNs(a.dev) + ' 没有限速');
		await kyDo(b, '正在取消', async () => { for (const [m] of old) DRL = await P('rl_set', { mac: m, down: 0, up: 0 }, 20000); });
		const x = kyDid({ i: 'unlimit', dev: old.map((z) => z[0]), n: '取消限速', un: old.map(([m, o]) => ['rl_set', { mac: m, down: o.down || 0, up: o.up || 0, name: kyDev(m).name || undefined }]) });
		x.card = kyCard(b, old.map(([m]) => ({ ok: 1, t: kyN(m) + ' 不限速了' })), [kyUn(x)]);
	},
	async bypass(b, a) {
		if (!(await kyOk(b, kyNs(a.dev) + ' 不走代理', '国内网站和 App 正常 谷歌、YouTube 等无法打开', '不走代理'))) return false;
		let need = false; await kyDo(b, '正在修改', async () => { for (const m of a.dev) { const d = kyDev(m), r = await P('black_set', { mac: m, ip: d.ip, name: d.name || undefined, on: true }); need = need || r.need_setup; } });
		const x = kyDid({ i: 'bypass', dev: a.dev, n: kyNs(a.dev) + ' 不走代理', un: a.dev.map((m) => ['black_set', { mac: m, ip: kyDev(m).ip, on: false }]) });
		x.card = kyCard(b, a.dev.map((m) => ({ [need ? 'bad' : 'ok']: 1, t: kyN(m) + (need ? ' 尚未生效' : ' 已不走代理') })), [need ? ['启用', blackSetup, 1] : null, kyUn(x)]);
	},
	async unbypass(b, a) {
		await kyDo(b, '正在修改', async () => { for (const m of a.dev) await P('black_set', { mac: m, ip: kyDev(m).ip, on: false }); });
		const x = kyDid({ i: 'unbypass', dev: a.dev, n: kyNs(a.dev) + ' 恢复走代理', un: a.dev.map((m) => ['black_set', { mac: m, ip: kyDev(m).ip, name: kyDev(m).name || undefined, on: true }]) });
		x.card = kyCard(b, a.dev.map((m) => ({ ok: 1, t: kyN(m) + ' 走代理了' })), [kyUn(x)]);
	},
	async rename(b, a) {
		const m = a.dev[0], d = kyDev(m), o = d.renamed ? d.name : ''; await kyDo(b, '正在修改', () => P('dev_rename', { mac: m, name: a.name }));
		const was = kyN(m), x = kyDid({ i: 'rename', dev: [m], n: '改名', un: [['dev_rename', { mac: m, name: o }]] }); await kyLoad(true);
		x.card = kyCard(b, [{ ok: 1, t: '已重命名为 ' + a.name, s: '原名 ' + was }], [kyUn(x)]);
	},
	async best(b) {
		await kyGroups(); let g = kyGrp(); if (!g) { kyTx(b, '现在没有能换的节点'); return; }
		await kyDo(b, '正在测试 ' + kyNodes().length + ' 个节点', async () => { await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await kyGroups(); });
		g = kyGrp(); const l = kmFast(kyNodes().filter((n) => n.delay > 0).sort((x, y) => x.delay - y.delay)), cur = g.nodes.find((n) => n.name === g.now) || {};
		if (!l.length) { kyTx(b, '一个都没测通，换了也没用'); return kyChips(b, [['查找原因', () => kyRun([{ i: 'slow', nd: 1 }])]]); }
		if (l[0].name === g.now || ((!kmP('reg') || l.includes(cur)) && cur.delay > 0 && cur.delay - l[0].delay < 10)) return kyCard(b, [{ ok: 1, t: g.now, sub: '现在的就是最快的', s: cur.delay + ' 毫秒' }], [kyGo('查看节点', 'proxy')]);
		return kySwitch(b, g, l[0], cur);
	},
	async tonode(b, a) {
		await kyGroups(); const g = kyGrp(), n = g && g.nodes.find((x) => x.name === a.node); if (!n) { kyTx(b, '找不到这个节点了'); return; }
		if (g.now === n.name) return kyTx(b, '现在用的就是 ' + n.name);
		if (!(n.delay > 0)) { const c = await kyDo(b, '正在测试节点', () => P('node_check', { node: n.name }, 20000).catch(() => ({ ok: false }))); if (c.ok) n.delay = c.delay; else if (!(await kyOk(b, n.name + ' 无法连接', '切换后海外网站无法打开', '仍然切换'))) return false; }
		return kySwitch(b, g, n, g.nodes.find((x) => x.name === g.now) || {});
	},
	async mode(b, a) {
		const o = await P('overview'), was = o.clash && o.clash.mode; if (!pxAct() || pxAct().kind !== 'clash') { kyTx(b, ((pxAct() || {}).name || '这台路由器') + ' 不能这样换模式'); return; }
		if (was === a.mode) return kyTx(b, '现在就是' + MODE[a.mode] + '模式');
		if (a.mode !== 'rule' && !(await kyOk(b, '切换到' + MODE[a.mode] + '模式', a.mode === 'global' ? '国内网站也走代理 可能变慢' : '所有流量不走代理 海外网站无法打开', '切换'))) return false;
		await kyDo(b, '正在切换', () => P('set_mode', { mode: a.mode })); applyMode(a.mode);
		const x = kyDid({ i: 'mode', n: '切换到' + MODE[a.mode] + '模式', un: was ? [['set_mode', { mode: was }]] : [] });
		x.card = kyCard(b, [{ ok: 1, t: MODE[a.mode] + '模式', s: MODE_DO[a.mode] }], [was ? kyUn(x) : null]);
	},
	async conns(b) { if (!(await kyOk(b, '断开所有连接', '正在下载的内容和通话可能中断', '断开'))) return false; await kyDo(b, '正在断开', () => tool('close_connections', {})); kyCard(b, [{ ok: 1, t: '已断开所有连接', s: 'App 会自动重连' }]); },
	async dns(b) { if (!pxOC()) { kyTx(b, '只有 OpenClash 能在这里清'); return; } await kyDo(b, '正在清理', () => P('quick', { action: 'flush_dns' })); kyCard(b, [{ ok: 1, t: '已清空 DNS 缓存' }]); },
	async sub(b) { await updateSubs(null); },
	async guest(b, a) {
		GU.d = await kyDo(b, '正在查看', () => P('guest_get')); const g = GU.d; if (!g.can) { kyTx(b, g.why); return; } if (g.on) return KY_DO.guestpw(b);
		let h = a.t ? (a.t.inf ? 0 : a.t.min && a.t.min <= 120 ? 2 : a.t.min && a.t.min <= 1440 ? 24 : a.t.min ? 168 : a.t.to || a.t.hm ? 24 : null) : a.h != null ? +a.h : null;
		if (h == null) { h = await kyAsk(b, '开多久？', [['2 小时', 2], ['1 天', 24], ['7 天', 168], ['一直开启', 0]]); if (h == null) return false; }
		const first = !g.net; if (!(await kyOk(b, '开启访客 Wi-Fi ' + (h ? (h === 2 ? '2 小时' : h === 24 ? '1 天' : '7 天') : '一直开启'), first ? '首次开启需要添加网络 家里设备断开几秒 请在 90 秒内点按「保留」' : 'Wi-Fi 断开几秒后自动重连', '开启'))) return false;
		const r = await kyDo(b, '正在打开', () => P('guest_set', { on: true, hours: h }, 20000)); GU.d = r; const show = () => kyCard(b, [{ ok: 1, t: r.ssid, s: r.forever ? '一直开启' : guAt(r.until) + ' 关闭' }, { t: '密码', s: r.key, mono: 1, sec: 1 }], [['二维码', guQr, 1], ['复制', () => copyText('Wi-Fi：' + r.ssid + '\n密码：' + r.key)], ['关闭', () => kyRun([{ i: 'unguest' }])]]);
		if (r.token) wfConfirm(r.token, r.wait + 2, null, '访客 Wi-Fi', show); else show();
	},
	async unguest(b) {
		GU.d = await P('guest_get'); const g = GU.d; if (!g.on) return kyTx(b, '访客 Wi-Fi 没开着');
		if (g.devs && !(await kyOk(b, '关闭访客 Wi-Fi', '已连接的 ' + g.devs + ' 台设备会断开', '关闭'))) return false;
		GU.d = await kyDo(b, '正在关闭', () => P('guest_set', { on: false }, 20000)); kyCard(b, [{ ok: 1, t: '访客 Wi-Fi 已关闭' }], [['重新打开', () => kyRun([{ i: 'guest' }])]]);
	},
	async ledoff(b, a) { return kyLed(b, false); },
	async ledon(b, a) { return kyLed(b, true); },
	/* 要点确认的 */
	async reboot(b) { if (!(await kyOk(b, '重启路由器', '全家断网约 2 分钟', '重启'))) return false; await kyDo(b, '正在重启', () => tool('reboot_router', { confirm: true })); setStatus(false, '重启中'); kyTx(b, '在重启了，约 2 分钟后自动连上'); setTimeout(() => refresh(true), 120000); },
	async pxre(b) {
		const a = pxAct(); if (!a) { kyTx(b, '这台路由器没装代理插件'); return; } if (!(await kyOk(b, '重启 ' + a.name, '全家断网 10–30 秒', '重启'))) return false;
		await kyDo(b, '正在重启 ' + a.name, () => (a.id === 'openclash' ? P('quick', { action: 'restart' }) : P('px_ctl', { id: a.id, op: 'restart' }))); setStatus(false, '重启中'); S.state = null; if (a.id === 'openclash') watchJobs(); kyTx(b, '在重启了，等十几秒');
	},
	async pxoff(b) {
		const a = pxAct(); if (!a) { kyTx(b, '这台路由器没装代理插件'); return; } if (a.kind === 'clash') return KY_DO.mode(b, { mode: 'direct' });
		if (!(await kyOk(b, '关闭 ' + a.name, '全家断网十几秒 海外网站无法打开', '关闭'))) return false; await kyDo(b, '正在关闭', () => P('px_ctl', { id: a.id, op: /^passwall/.test(a.id) ? 'disable' : 'stop' })); kyCard(b, [{ ok: 1, t: a.name + ' 关了' }], [['重新打开', () => kyRun([{ i: 'pxon' }])]]);
	},
	async pxon(b) {
		const a = pxAct(); if (!a) { kyTx(b, '这台路由器没装代理插件'); return; } const o = await P('overview'), run = a.kind === 'clash' ? o.clash && o.clash.running : a.running;
		if (run) { if (a.kind === 'clash' && o.clash.mode === 'direct') return KY_DO.mode(b, { mode: store.get('rp_lastmode') || 'rule' }); return kyTx(b, a.name + ' 本来就在运行'); }
		if (!(await kyOk(b, '启动 ' + a.name, '全家断网 10–30 秒', '启动'))) return false;
		await kyDo(b, '正在启动 ' + a.name, () => (a.id === 'openclash' ? P('quick', { action: 'start' }) : P('px_ctl', { id: a.id, op: a.kind === 'clash' || /^passwall/.test(a.id) ? 'enable' : 'start' }))); setStatus(false, '启动中'); S.state = null; if (a.id === 'openclash') watchJobs(); kyTx(b, '在启动了，等十几秒');
	},
	async cmd(b, a) {
		const c = (KY.cfg.cmds || {})[a.id]; if (!c) { kyTx(b, '这条命令没有了，重新加一次'); return kyChips(b, [['打开设置', kySet]]) && false; }
		if (c.ask !== false && !(await kyOk(b, c.n, '在路由器上运行', '运行', c.c))) return false;
		const r = await kyDo(b, '正在运行 ' + c.n, () => P('kg_run', { id: a.id, ok: true }, 90000)), e = kyCard(b, [{ [r.code ? 'bad' : 'ok']: 1, t: c.n, s: r.to ? '超过 60 秒 已停止' : r.code ? '出错 ' + r.code : '已完成' }]);
		if (r.out && r.out.trim()) e.appendChild(axEl('kyout', `<pre>${esc(r.out.trim() + (r.cut ? '\n后面太长没显示' : ''))}</pre>`)); if (r.code) throw new Error('');
	},
	/* 查为什么：39 行下面 kyWhy */
	async slow(b, a) { return kyWhy(b, a); }, async down(b, a) { return kyWhy(b, a); }, async nosite(b, a) { return kyWhy(b, a); },
};
async function kySwitch(b, g, n, cur) {
	const was = g.now; await kyDo(b, '正在切换到 ' + n.name, () => tool('switch_proxy', { group: g.name, node: n.name })); g.now = n.name; ncStale();
	const x = kyDid({ i: 'tonode', n: '切换到 ' + n.name, un: [['@node', { group: g.name, node: was }]] });
	x.card = kyCard(b, [{ ok: 1, t: n.name, sub: '原名 ' + was + (cur.delay > 0 ? ' ' + cur.delay + ' 毫秒' : ''), s: n.delay > 0 ? n.delay + ' 毫秒' : '' }], [kyUn(x)]);
}
async function kyLed(b, on) {
	const s = await P('svcsw_get'); if (!s.led || !s.led.n) { kyTx(b, '这台路由器的灯控制不了'); return; } if (s.led.on === on) return kyTx(b, on ? '指示灯本来就开着' : '指示灯本来就关着');
	await kyDo(b, on ? '正在开灯' : '正在关灯', () => P('svcsw_set', { led: { on } }, 30000)); const x = kyDid({ i: on ? 'ledon' : 'ledoff', n: on ? '开启指示灯' : '关灯', un: [['svcsw_set', { led: { on: !on } }]] });
	x.card = kyCard(b, [{ ok: 1, t: on ? '指示灯已开启' : '指示灯已关闭' }], [kyUn(x)]);
}

/* ---- 网站通不通、查为什么（不接 AI 也能查）：查完一步看结果，再定下一步；最后说原因和依据 ---- */
const KY_URL = { google: 'https://www.google.com/generate_204', youtube: 'https://www.youtube.com', netflix: 'https://www.netflix.com', chatgpt: 'https://chatgpt.com', claude: 'https://claude.ai', gemini: 'https://gemini.google.com', github: 'https://github.com', telegram: 'https://web.telegram.org', twitter: 'https://x.com', instagram: 'https://www.instagram.com', facebook: 'https://www.facebook.com', tiktok: 'https://www.tiktok.com', disney: 'https://www.disneyplus.com', spotify: 'https://open.spotify.com', steam: 'https://store.steampowered.com', baidu: 'https://www.baidu.com', taobao: 'https://www.taobao.com', bili: 'https://www.bilibili.com', wechat: 'https://weixin.qq.com' };
const KY_CN = /^(?:baidu|taobao|bili|wechat)$/;
const kySiteN = (k) => (KG_SITE.find((x) => x[0] === k) || [0, k])[1];
async function kyProbe(ks) { // 家人只能测内置的那几个
	const own = axOwn(), l = ks.map((k) => ({ key: k, url: KY_URL[k] || (/^[a-z0-9.-]+\.[a-z]+$/.test(k) ? 'https://' + k : null) })).filter((x) => x.url), r = await P('site_check', own ? { sites: l } : {}, 25000), o = {};
	(r.sites || []).forEach((s) => { o[s.key] = s; }); return o;
}
async function kySites(b, a) {
	const ks = a.site ? [a.site] : ['baidu', 'google', 'youtube', 'github'], o = await kyDo(b, '正在打开 ' + ks.map(kySiteN).join('、'), () => kyProbe(ks)), l = ks.filter((k) => o[k]);
	if (!l.length) return kyTx(b, '家人只能测百度、淘宝、谷歌、GitHub、YouTube、Claude');
	kyCard(b, l.map((k) => ({ [o[k].ok ? 'ok' : 'bad']: 1, t: kySiteN(k), s: o[k].ok ? o[k].ms + ' 毫秒' : '无法打开' })), [l.some((k) => !o[k].ok) ? ['查找原因', () => kyRun([{ i: 'nosite', site: l.find((k) => !o[k].ok) }]), 1] : null]);
}
async function kyWhy(b, a) {
	if (KN.net) try { await knWhy(b, a); return; } catch (e) { store.del(KO_H); if (KY.stop) throw e; } // 新模型在就用它一步一步想（42-kymind.js）；它出错了照旧按下面写死的查
	const m = (a.dev || [])[0], F = [], st = (t, p) => kyDo(b, t, p, 1), end = (t, why, btns) => { KY.note = F.slice(); kyTx(b, t); if (why.length || (btns || []).filter(Boolean).length) kyCard(b, why, btns); };
	const R = (t, acts, p) => (acts.every((x) => kyCan(x.i)) ? [t, () => kyRun(acts), p] : null), stop = () => { if (KY.stop) throw new Error('停下了'); };
	// 1 先看这台设备自己：暂停了、限速了、没连上、不走代理
	if (m) {
		const [, , bl] = await st('检查 ' + kyN(m) + ' 的设置', () => Promise.all([kyLoad(true), P('rl_get').then((r) => { DRL = r; }).catch(() => {}), P('black_state').catch(() => null)])), z = PZ.devs[m], d = kyDev(m);
		if (z && z.on) { F.push(kyN(m) + '：被暂停上网'); return end(kyN(m) + ' 被暂停了，所以上不了网', [{ bad: 1, t: '暂停中', s: z.until ? kyWhen(z.until) : '定时断网' }], [z.until ? R('恢复上网', [{ i: 'resume', dev: [m] }], 1) : ['更改定时', () => pauseSheet(d)]]); }
		if (!d.online) { F.push(kyN(m) + '：没连上路由器'); return end(kyN(m) + ' 没连上路由器，先看它的 Wi-Fi 开着没，是不是连到了别的 Wi-Fi', [{ bad: 1, t: '不在线', s: '未连接路由器' }], [kyGo('查看设备', 'dev')]); }
		if (rlSub(m) && a.i !== 'nosite') { F.push(kyN(m) + '：限速 ' + rlSub(m)); return end(kyN(m) + ' 设了限速', [{ bad: 1, t: '限速', s: rlSub(m) }], [R('取消限速', [{ i: 'unlimit', dev: [m] }], 1)]); }
		const by = bl && (bl.entries || []).some((e) => e.mac === m); if (by) F.push(kyN(m) + '：设了不走代理');
		if (by && (a.i === 'nosite' || a.site) && !KY_CN.test(a.site || '')) return end(kyN(m) + ' 设了不走代理，海外网站打不开', [{ bad: 1, t: '不走代理' }], [R('恢复走代理', [{ i: 'unbypass', dev: [m] }], 1)]);
	}
	stop();
	// 2 宽带和插件
	const o = await st('检查宽带和插件', () => P('overview')), px = pxAct(), cl = px && px.kind === 'clash', run = cl ? o.clash && o.clash.running : px && px.running, s = o.system || {};
	if (o.wan && !o.wan.up) { F.push('宽带：断了'); const w = await st('检查断线记录', () => P('wd', { limit: 60 }).catch(() => null)), e = w && (w.events || []).find((x) => x.kind === 'wan' && x.lvl === 'err'); return end('宽带断了。看一下光猫：光信号的灯不亮或者闪红，就要打给运营商', [{ bad: 1, t: '宽带未连接', s: e ? ago(e.t * 1000) + '断的' : '' }], [R('重启路由器', [{ i: 'reboot' }]), kyGo('查看断线记录', 'wd')]); }
	F.push('宽带：正常'); if (px) F.push(px.name + '：' + (run ? '运行中' + (o.clash && o.clash.mode ? '，' + MODE[o.clash.mode] + '模式' : '') : '没在运行')); stop();
	// 3 国内、海外各打开一个
	const want = a.site && !KY_CN.test(a.site) ? a.site : null, ks = ['baidu', 'google'].concat(want && want !== 'google' ? [want] : []).concat(a.site && KY_CN.test(a.site) && a.site !== 'baidu' ? [a.site] : []);
	const P1 = await st('访问百度和谷歌' + (a.site && !/^(?:google|baidu)$/.test(a.site) ? '、' + kySiteN(a.site) : ''), () => kyProbe(ks)), cn = P1.baidu || {}, gg = P1.google || {}, ws = a.site ? P1[a.site] : null;
	ks.forEach((k) => { if (P1[k]) F.push(kySiteN(k) + '：' + (P1[k].ok ? P1[k].ms + ' 毫秒' : '打不开')); }); stop();
	if (!cn.ok && !gg.ok) return end('宽带连着，但国内海外都打不开，多半是 DNS 或运营商的问题', [{ bad: 1, t: '百度', s: '无法打开' }, { bad: 1, t: '谷歌', s: '无法打开' }], [pxOC() ? R('清空 DNS 缓存', [{ i: 'dns' }], 1) : null, px ? R('重启 ' + px.name, [{ i: 'pxre' }]) : null, kyGo('网络诊断', 'ndiag')]);
	if (!gg.ok || (ws && !ws.ok && want)) {
		if (px && !run) return end(px.name + ' 没在运行，海外网站打不开', [{ bad: 1, t: px.name, s: '已停止' }], [R('启动', [{ i: 'pxon' }], 1)]);
		// 没装插件的打不开谷歌是正常的：问的就是海外网站才说这句，问「网好慢」「上不了网」的接着往下查
		if (!px && (want || (a.i === 'nosite' && !a.site))) return end('国内正常，海外打不开。这台路由器没装代理插件', [{ ok: 1, t: '百度', s: cn.ms + ' 毫秒' }, { bad: 1, t: '谷歌', s: '无法打开' }], [kyGo('打开软件中心', 'store')]);
		if (cl && o.clash.mode === 'direct') return end('现在是直连模式，海外网站打不开', [{ bad: 1, t: '直连模式' }], [R('切换到规则模式', [{ i: 'mode', mode: 'rule' }], 1)]);
	}
	// 百度打得开，只有他说的那个国内网站打不开：跟节点、地区没关系
	if (ws && !ws.ok && !want && cn.ok) return end('百度打得开，只有' + kySiteN(a.site) + '打不开，多半是它自己出了问题', [{ ok: 1, t: '百度', s: cn.ms + ' 毫秒' }, { bad: 1, t: kySiteN(a.site), s: '无法打开' }], [pxOC() ? R('清空 DNS 缓存', [{ i: 'dns' }]) : null, kyGo('网络诊断', 'ndiag')]);
	// 4 节点
	let g = null, now = null, dl = 0;
	// 不是 Clash 内核的（PassWall、HomeProxy 这些）没有单个节点的测试，看谷歌打不打得开；切换用插件自己的节点列表
	const ot = px && !cl && run, nd = ot && kyCan('tonode') ? ['切换节点', pxNodeSheet, 1] : null;
	if (ot) {
		now = await st('查看当前节点', () => P('px_nodes', { id: px.id }, 20000).then((r) => ((r.list || []).find((n) => n.id === r.cur) || {}).name, () => null)); if (now) F.push('现在的节点：' + now); stop();
		if (!gg.ok && (!ws || !ws.ok || !want)) return end(px.name + ' 在运行，但海外网站打不开，多半是现在的节点' + (now ? '「' + now + '」' : '') + '连不上', [{ ok: 1, t: px.name, s: '运行中' }, { bad: 1, t: '谷歌', s: '无法打开' }], [nd, ['查看订阅剩余流量', () => kyRun([{ i: 'subinfo' }])], R('更新订阅', [{ i: 'sub' }])]);
		if (ws && !ws.ok && gg.ok) return end('谷歌打得开，只有' + kySiteN(a.site) + '打不开，可能是它不让这个地区用，换个地区试试', [{ ok: 1, t: '谷歌', s: gg.ms + ' 毫秒' }, { bad: 1, t: kySiteN(a.site), s: ws.code ? '网站拒绝访问' : '无法打开' }], [nd, kyGo('单独设置节点', 'split')]);
	}
	if (cl && run) {
		g = await st('测试当前节点', async () => { await kyGroups(); const x = kyGrp(); if (!x) return null; const c = await P('node_check', { node: x.now }, 20000).catch(() => null); dl = c && c.ok ? c.delay : 0; return x; });
		if (g) { now = g.now; F.push('现在的节点：' + now + (dl ? ' ' + dl + ' 毫秒' : ' 连不上')); }
		stop();
		if (g && !dl) {
			if (!canPerm('node')) return end('现在的节点「' + now + '」连不上', [{ bad: 1, t: now, s: '无法连接' }]);
			const l = await st('测试其他节点', async () => { await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await kyGroups(); return kyNodes().filter((n) => n.delay > 0).sort((x, y) => x.delay - y.delay); }); F.push('别的节点：' + (l.length ? l.slice(0, 5).map((n) => n.name + ' ' + n.delay + ' 毫秒').join('，') : '全都不通'));
			if (!l.length) return end('所有节点都连不上，多半是订阅到期、流量用完，或者服务商出了问题', [{ bad: 1, t: '节点', s: '全部无法连接' }], [['查看订阅剩余流量', () => kyRun([{ i: 'subinfo' }]), 1], R('更新订阅', [{ i: 'sub' }])]);
			return end('现在的节点「' + now + '」连不上，「' + l[0].name + '」是通的', [{ bad: 1, t: now, s: '连不上' }, { ok: 1, t: l[0].name, s: l[0].delay + ' 毫秒' }], [R('切换', [{ i: 'tonode', node: l[0].name }], 1)]);
		}
		if (ws && !ws.ok && gg.ok) return end('谷歌打得开，只有' + kySiteN(a.site) + '打不开，可能是它不让这个地区用，换个地区试试', [{ ok: 1, t: '谷歌', s: gg.ms + ' 毫秒' }, { bad: 1, t: kySiteN(a.site), s: ws.code ? '网站拒绝访问' : '无法打开' }], [R('更换地区', [{ i: 'tonode' }], 1), kyGo('单独设置节点', 'split')]);
		if (dl > 300) return end('现在的节点有点慢，' + dl + ' 毫秒，海外网站会卡', [{ bad: 1, t: now, s: dl + ' 毫秒' }], [R('切换到最快的节点', [{ i: 'best' }], 1)]);
	}
	if (ws && ws.ok) return end('路由器打得开' + kySiteN(a.site) + '。把 App 划掉再打开试试' + (m ? '' : '，还不行告诉我是哪台设备'), [{ ok: 1, t: kySiteN(a.site), s: ws.ms + ' 毫秒' }], [R('断开旧连接', [{ i: 'conns' }])]);
	// 5 谁在占网速、路由器累不累
	const v = await st('检查占用网速的设备', async () => { await P('live').catch(() => null); await new Promise((r) => setTimeout(r, 1500)); const l = await P('live').catch(() => null), sp = await P('speed_last').catch(() => null); return { l, d: sp && sp.direct && sp.direct.down }; }), rx = v.l && v.l.rx ? v.l.rx : 0; F.push('现在总下载：' + kyMB(rx)); if (s.mem_avail) F.push('内存：剩 ' + B(s.mem_avail)); if (s.cpu != null) F.push('CPU：' + Math.round(s.cpu) + '%');
	if (s.mem_avail && s.mem_avail < 20e6) return end('路由器内存快用完了，会变卡', [{ bad: 1, t: '内存', s: '剩余 ' + B(s.mem_avail) }], [R('重启路由器', [{ i: 'reboot' }], 1), kyGo('查看占用设备', 'proc')]);
	if (rx > 3e6 && (!v.d || rx * 8 / 1e6 > v.d * 0.6)) return end('有设备在大量下载，现在 ' + kyMB(rx) + (v.d ? '，宽带上次测是 ' + stNum(v.d) + ' Mbps' : ''), [{ bad: 1, t: '正在下载', s: kyMB(rx) }], [['查看设备', () => kyRun([{ i: 'who' }]), 1]]);
	if (s.cpu > 85) return end('路由器正忙，CPU ' + Math.round(s.cpu) + '%', [{ bad: 1, t: 'CPU', s: Math.round(s.cpu) + '%' }], [kyGo('查看占用设备', 'proc')]);
	if (ot && gg.ok && gg.ms > 800) return end('谷歌要 ' + gg.ms + ' 毫秒才打开，现在的节点' + (now ? '「' + now + '」' : '') + '有点慢，海外网站会卡', [{ ok: 1, t: '百度', s: (cn.ms || '—') + ' 毫秒' }, { bad: 1, t: '谷歌', s: gg.ms + ' 毫秒' }], [nd]);
	// 6 都没毛病
	return end('路由器这边都正常。' + (m ? '可能是 ' + kyN(m) + ' 离路由器远、信号弱，靠近一点试试' : '要是只有一台慢，多半是它的 Wi-Fi 信号弱，告诉我是哪台'), [{ ok: 1, t: '宽带', s: '正常' }, cn.ok ? { ok: 1, t: '百度', s: cn.ms + ' 毫秒' } : null, gg.ok ? { ok: 1, t: '谷歌', s: gg.ms + ' 毫秒' } : null, g ? { ok: 1, t: now, s: dl + ' 毫秒' } : null], [R('测试网速', [{ i: 'speed' }]), kyGo('查看断线记录', 'wd')]);
}

/* ---- 打开先说要处理的事 ---- */
async function kyTodo() {
	const out = [], w = await P('wd', { limit: 120 }).catch(() => null), now = Date.now() / 1000, seen = +(store.get('rp_kysn') || 0), ev = (w && w.events) || [];
	const n = ev.find((e) => e.t > now - 86400 && e.t > seen && /新设备(?:连上|已连接)/.test(e.msg || ''));
	if (n) out.push({ t: '新设备已连接', s: (String(n.detail || n.msg).split('\n')[0].slice(0, 40) + ' ' + hm(n.t * 1000)).trim(), b: '查看', f: () => { store.set('rp_kysn', String(n.t)); go('dev'); } });
	try { await ntCheck(); const all = ntItems(), l = ntPending(all, ntMerge(all), ntSeenT()); for (const x of l) if (x.ic === 'sys' || x.ic === 'upd') out.push({ t: x.title, s: ntFirst(x.body), b: '查看', f: () => go('notice') }); } catch (e) {}
	const bad = ev.filter((e) => e.t > now - 43200 && e.lvl === 'err' && /^(?:wan|net)$/.test(e.kind || '')); if (bad.length > 1 && !out.length) out.push({ t: '今天断网 ' + bad.length + ' 次网', s: '最近一次 ' + hm(bad[0].t * 1000), b: '查看', f: () => go('wd') });
	return out;
}
const KY_Q = [['who', '谁在用流量', '<path d="M5 19V11M12 19V5M19 19v-6"/>'], ['speed', '测试网速', '<path d="M4 15a8 8 0 0 1 16 0M12 15l4-4"/>'], ['best', '切换到最快的节点', '<path d="M4 8h13l-3-3M20 16H7l3 3"/>'], ['pause', '', '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M10 10v4M14 10v4"/>'], ['slow', '网速为什么慢', '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>'], ['guestpw', '访客密码', '<path d="M4 10a12 12 0 0 1 16 0M7.5 13.5a7 7 0 0 1 9 0M12 18h.01"/>'], ['ledoff', '关闭指示灯', '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.5 10.9V15h7v-1.1A6 6 0 0 0 12 3z"/>'], ['devs', '有几台设备在线', '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>'], ['traf', '今天用了多少流量', '<path d="M4 7h16M4 12h10M4 17h6"/>'], ['stat', '网络正常吗', '<path d="M12 3l7 3v5c0 4.6-2.9 8-7 10-4.1-2-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4"/>']];
function kyHomeH() {
	const cl = (pxAct() || {}).kind === 'clash', d = KY.devs.find((x) => devKind(x) === 'tablet') || KY.devs.find((x) => /^(?:console|tv)$/.test(devKind(x)));
	const q = KY_Q.filter((x) => kyCan(x[0]) && (x[0] !== 'best' || cl)).map((x) => [x[0] === 'pause' ? (d ? '暂停 ' + (d.name || d.ip) : '') : x[1], x[2]]).filter((x) => x[0]).slice(0, 6);
	return `<button type="button" class="kyface" data-kys="set" aria-label="かぐや 设置">${kyAv('l')}</button><h2>かぐや</h2><p class="kysub" id="kySub">${esc(KY.sub || '')}</p><div id="kyTodo">${KY.todo ? kyTodoH() : ''}</div><div id="kmAic">${kmRowH()}</div><div class="kytkb">${tkHomeH()}</div><div class="axqs kyqs">${q.map(([t, i]) => `<button type="button" class="axq" data-ax="q" data-axt="${esc(t)}">${axSvg(i)}<span class="ell">${esc(t)}</span></button>`).join('')}</div>`;
}
const kyTodoH = () => (KY.todo || []).slice(0, 1).map((x) => `<div class="kytodo"><div><b>${esc(x.t)}</b>${x.s ? `<span class="ell">${esc(x.s)}</span>` : ''}</div>${kyBt(x.b, x.f)}</div>`).join('');
async function kyHome() { // 那行状态、要处理的事：先显示上次的，读到了换上
	const up = (id, h) => { const e = $(id); if (e && e.innerHTML !== h) axGrowBox(e, () => { e.innerHTML = h; axIn(e); }); };
	kyLoad().then(() => { kmTips(); const q = document.querySelector('.kyhome .kyqs'); if (q) { const t = axEl('', kyHomeH()).querySelector('.kyqs').innerHTML; const n = (x) => x.replace(/<[^>]+>/g, ''); if (n(t) !== n(q.innerHTML)) { q.innerHTML = t; axIn(q); } } }).catch(() => {});
	Promise.all([P('home_stats').catch(() => null), P('overview').catch(() => null)]).then(([h, o]) => { if (!h && !o) return; const ok = !o || !o.wan || o.wan.up; KY.sub = [ok ? '网络正常' : '宽带已断开', h && h.devices ? '在线 ' + h.devices.online + ' 台' : '', h && h.today && h.today.counting ? '今日用量 ' + B(h.today.dl + h.today.ul) : ''].filter(Boolean).join(' '); up('kySub', esc(KY.sub)); });
	kyTodo().then((l) => { KY.todo = l; up('kyTodo', kyTodoH()); }).catch(() => {});
}
