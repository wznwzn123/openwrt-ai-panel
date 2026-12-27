/* ---------------- 7.1.1 第 39 项 かぐや 的记忆、自动检查、操作建议（用户 12/26 看过方案和字同意）----------------
 * 记三样：明说的偏好（设备称呼、常用地区、暂停默认时长）、常做的事（几点做过）、撤销过的操作。不记聊天内容，不猜
 *   路由器加密以后存官网，每个账号一份（src/mcp/59-kymem.uc）；自建版、没登录官网账号、关了云端保存的只存这台手机
 *   改一样记一个动作（KM.ops），存的时候官网那份要是更新过，就在新的上面把动作重做一遍，两台手机不会互相盖掉
 * 自动检查：打开面板时已经有不对的才查，只看不改、不测速、最多 5 步、10 分钟一次，只给主账号
 * 操作建议：14 天里同一个时段做过 3 次，一天最多一条，只提面板已经有的自动功能 */
const KM = { d: { l: [], off: [], ig: {}, no: {}, tip: 0 }, v: 0, on: null, u: null, rd: false, got: false, ops: [], busy: false, again: false, err: 0, timer: 0, ck: false, r: null, tip: null, st: {} };
const KM_K = 'rp_mem', KM_CK = 'rp_chk', KM_DAY = 86400, KM_U = /^(?:pause|resume|limit|unlimit|unbypass|rename|best|tonode|mode|ledon|ledoff)$/;
const kmNow = () => Math.floor(Date.now() / 1000), kmOff = (k) => KM.d.off.includes(k), kmP = (t) => (kmOff('mem') ? null : KM.d.l.find((x) => x.k === 'p' && x.t === t));
const kmId = (x) => (x.k === 'p' ? 'p:' + x.t + (x.t === 'dev' ? ':' + kgNorm(x.w).replace(/\s/g, '') : '') : x.k === 'h' ? 'h:' + x.i + ':' + (x.dev || '') : 'u:' + x.i + ':' + (x.dev || []).join() + ':' + (x.v || ''));
function kmApply(d, [o, x, y]) {
	const at = () => d.l.find((z) => kmId(z) === kmId(x));
	if (o === 'set') { d.l = d.l.filter((z) => kmId(z) !== kmId(x)); d.l.push({ ...x }); } else if (o === 'del') d.l = d.l.filter((z) => kmId(z) !== x); else if (o === 'clear') d.l = [];
	else if (o === 'off') { d.off = d.off.filter((z) => z !== x); if (y) d.off.push(x); } else if (o === 'ig' || o === 'no') d[o] = { ...d[o], [x]: y }; else if (o === 'tip') d.tip = x;
	else if (o === 'hit') { let z = at(); if (!z) d.l.push((z = { ...x, at: [] })); if (!z.at.includes(y)) z.at = [...z.at, y].sort((a, b) => a - b).slice(-12); } else if (o === 'unhit') { const z = at(); if (z) { z.at = z.at.filter((t) => t !== y); if (!z.at.length) d.l = d.l.filter((w) => w !== z); } }
}
// 整理：常做的事 90 天没再出现就删，偏好不删；最多 200 条，满了先删最早的习惯
function kmRe(b, ops) {
	const d = { l: Array.isArray(b && b.l) ? b.l.map((x) => ({ ...x })) : [], off: [...((b && b.off) || [])], ig: { ...((b && b.ig) || {}) }, no: { ...((b && b.no) || {}) }, tip: (b && b.tip) || 0 }, n = kmNow(); (ops || []).forEach((x) => kmApply(d, x));
	d.l = d.l.filter((x) => x && (x.k !== 'h' || (x.at || []).some((t) => n - t < 90 * KM_DAY))); for (const k in d.ig) if (n - d.ig[k] > 7 * KM_DAY) delete d.ig[k];
	const last = (x) => (x.k === 'h' ? x.at[x.at.length - 1] : x.at || 0); while (d.l.length > 200) { const c = ['h', 'u', 'p'].map((k) => d.l.filter((x) => x.k === k)).find((l) => l.length), o = c.reduce((a, x) => (last(x) < last(a) ? x : a)); d.l = d.l.filter((x) => x !== o); } return d;
}
function kmSave() { if (!KM.rd) return; if (!tkKeep()) return store.del(KM_K); store.set(KM_K, JSON.stringify({ u: KM.u, v: KM.v, on: KM.on, d: KM.d, ops: KM.ops.slice(-300) })); }
function kmDo(...op) { KM.d = kmRe(KM.d, [op]); if (KM.on !== false) KM.ops.push(op); kmSave(); kmDraw(); if (KY.setDraw) KY.setDraw(); clearTimeout(KM.timer); KM.timer = setTimeout(kmSync, 1500); }
function kmWipe() { clearTimeout(KM.timer); Object.assign(KM, { d: kmRe(), v: 0, on: null, u: null, rd: false, got: false, ops: [], again: false, err: 0, r: null, tip: null, st: {} }); store.del(KM_K); store.del(KM_CK); kmDraw(); }
function kmRole() { // 认出是哪个账号以后（42-proc.js 的 loadRole）
	if (!store.get('rp_role')) return; if (KM.rd && KM.u !== lyWho()) kmWipe();
	if (!KM.rd) {
		KM.rd = true; KM.u = lyWho(); let s = null, c = null; try { s = JSON.parse(store.get(KM_K) || 'null'); c = JSON.parse(store.get(KM_CK) || 'null'); } catch (e) {}
		if (tkKeep() && s && s.u === KM.u) Object.assign(KM, { v: s.v || 0, on: s.on == null ? null : s.on, ops: Array.isArray(s.ops) ? s.ops : [], d: kmRe(s.d) }); else store.del(KM_K);
		if (c && c.u === KM.u && c.r && Date.now() - c.r.at < 864e5) KM.r = c.r; else store.del(KM_CK);
		setTimeout(kmSync, 2500); setTimeout(() => kmCheck().catch(() => {}), 7000);
	}
	kmDraw();
}
async function kmSync() {
	if (KM.busy) { KM.again = true; return; } if (!token || !KM.rd) return; KM.busy = true; clearTimeout(KM.timer); const who = KM.u, gone = () => who !== KM.u;
	try {
		for (let n = 0; n < 5; n++) {
			if (!KM.got) {
				const r = await P('mem_get', {}, 30000); if (gone()) return; if (r.err) throw new Error(r.err); KM.got = true; KM.on = !!r.on; if (KY.at) setTimeout(kmTips, 100);
				if (!r.on) KM.ops = []; else if (r.v && r.d) { KM.v = r.v; KM.d = kmRe(r.d, KM.ops); } else { KM.v = r.v || 0; if (!KM.ops.length && (KM.d.l.length || KM.d.off.length)) KM.ops.push(['up']); } // 官网还没有：把手机里的存上去
			}
			if (!KM.on || !KM.ops.length) break; const k = KM.ops.length, r = await P('mem_put', { v: KM.v, d: KM.d }, 30000); if (gone()) return;
			if (r.on === false) { KM.on = false; KM.ops = []; break; } if (r.err) throw new Error(r.err);
			if (r.cf) { KM.v = r.v; KM.d = kmRe(r.d || KM.d, KM.ops); continue; } KM.v = r.v; KM.ops = KM.ops.slice(k); KM.d = kmRe(r.c, KM.ops);
		}
		KM.err = 0;
	} catch (e) { KM.err++; if (!gone() && KM.ops.length) KM.timer = setTimeout(kmSync, Math.min(600, 60 * KM.err) * 1000); } finally { KM.busy = false; }
	kmSave(); kmDraw(); if (KY.setDraw) KY.setDraw(); if (KM.again) { KM.again = false; kmSync(); }
}

/* ---- 撤销过的：下次先问 ---- */
const kmSig = (a) => ({ k: 'u', i: a.i, ...((a.dev || []).length ? { dev: a.dev.slice(0, 8).sort() } : {}), ...(a.i === 'tonode' && a.node ? { v: String(a.node).slice(0, 30) } : a.i === 'mode' && a.mode ? { v: a.mode } : {}) });
// 一件事 → [写成一句, 按钮]
const KM_T = {
	pause: (n) => ['暂停「' + n + '」上网', '暂停'], resume: (n) => ['恢复「' + n + '」上网', '恢复'], limit: (n) => ['限速「' + n + '」', '限速'], unlimit: (n) => ['取消限速「' + n + '」', '取消限速'], unbypass: (n) => ['「' + n + '」恢复走代理', '恢复'], rename: (n) => ['重命名「' + n + '」', '重命名'],
	best: () => ['切换到最快的节点', '切换'], tonode: (n, v) => ['切换到 ' + (v || '其他节点'), '切换'], mode: (n, v) => ['切换到' + (MODE[v] || '其他') + '模式', '切换'], ledoff: () => ['关闭指示灯', '关闭'], ledon: () => ['开启指示灯', '开启'], node: () => ['切换节点'], reboot: () => ['重启路由器'], sub: () => ['更新订阅'],
};
const kmDevs = (x) => [].concat(x.dev || []), kmT = (x) => (KM_T[x.i] ? KM_T[x.i](kmDevs(x).length ? kyNs(kmDevs(x)) : '', x.v) : [x.i, '允许']);
async function kmHold(b, a) { // 回 false = 不做了。本来就要问的不再多问一次
	if (!KM_U.test(a.i) || kmOff('mem')) return true; const s = kmSig(a), id = kmId(s); if (!KM.d.l.some((x) => kmId(x) === id)) return true;
	if ((a.i === 'mode' && a.mode !== 'rule') || (a.i === 'pause' && (a.dev.length > 3 || a.dev.includes(KY.cfg.me)))) return true;
	const [t, y] = kmT(s); if (!(await kyOk(b, t, '上次已撤销', y))) return false; kmDo('del', id); return true;
}
const kmHit = (op, i, dev, t) => (i === 'pause' ? dev.slice(0, 3) : [null]).forEach((m) => kmDo(op, { k: 'h', i, ...(m ? { dev: m } : {}) }, t));
function kmDid(x) { // 做了一件（kyDid）
	x.sig = kmSig(KY.act && (KY.act.i === x.i || (KY.act.i === 'best' && x.i === 'tonode')) ? KY.act : x); if (kmOff('mem') || !KM.rd) return;
	if (x.i === 'pause' && !KY.act) return; if (x.i === 'pause') kmHit('hit', 'pause', x.dev, Math.floor(x.t / 1000)); else if (x.i === 'tonode') kmHit('hit', 'node', [], Math.floor(x.t / 1000));
}
const kmRan = (a) => { if (!kmOff('mem') && KM.rd && /^(?:reboot|sub)$/.test(a.i)) kmHit('hit', a.i, [], kmNow()); };
function kmUndid(x) { // 撤销、纠正了：这次不算习惯，下次同样的先问
	if (kmOff('mem') || !KM.rd) return; const t = Math.floor(x.t / 1000); if (x.i === 'pause') kmHit('unhit', 'pause', x.dev, t); else if (x.i === 'tonode') kmHit('unhit', 'node', [], t);
	const s = x.sig || kmSig(x); if (KM_U.test(s.i)) kmDo('set', { ...s, at: kmNow() });
}

/* ---- 偏好 ---- */
const kmFast = (l) => { const w = (kmP('reg') || {}).w, r = w && KN_REG.find((x) => x[0] === w), z = r ? l.filter((n) => r[1].test(n.name)) : []; return z.length ? z : l; };
const kmDur = (r) => { const d = kmP('dur'); if (d && !r.taught) r.acts.forEach((a) => { if (a.i === 'pause' && !a.t) a.t = { min: d.m }; }); };
// 话里的称呼换成设备现在的名字再去听；名字有重的，听完再定是哪台
function kmAlias(t) {
	const hit = []; if (!kmOff('mem')) for (const x of KM.d.l.filter((y) => y.k === 'p' && y.t === 'dev').sort((a, b) => b.w.length - a.w.length)) {
		const n = kyN(x.mac); if (!KY.devs.some((d) => d.mac === x.mac) || KY.devs.some((d) => d.name && d.name !== x.w && d.name.includes(x.w) && t.includes(d.name))) continue;
		const gen = /^(?:手机|平板|电视|电脑|音箱)$/.test(x.w), re = new RegExp([...x.w.replace(/\s/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'i'), m = re.exec(t);
		if (!m || (gen && /[的\u4e00-\u9fa5]/.test(t[m.index - 1] || '') && !/[停限开关让给把复]/.test(t[m.index - 1]))) continue; t = t.slice(0, m.index) + ' ' + n + ' ' + t.slice(m.index + m[0].length); hit.push(x.mac);
	}
	return { t, fix: (r) => { hit.forEach((m) => r.acts.forEach((a) => { if (a.pick && a.pick.some((d) => d.mac === m)) { a.dev = (a.with || []).concat(m); delete a.pick; delete a.unk; delete a.more; delete a.with; delete a.ask; } })); return r; } };
}
const KM_RE = /^(?:请|帮我|你|都|麻烦)*(?:记住|记一下|记下来?)[\s,，:：]*(?=.)/, KM_DV = /手机|平板|电脑|电视|音箱|手表|笔记本|设备|摄像头|打印机|iphone|ipad|mac|nas|pad/i;
function kmFind(s) { // 说的是哪台：名字一样的先算，再按平时认设备那套
	const z = (x) => kgNorm(x || '').replace(/\s/g, ''), l = KY.devs.filter((d) => z(d.name) && z(d.name) === z(s)); if (l.length) return l; const g = kgDevs(kgNorm(s), kyCtx()).g; return g.length === 1 ? g[0].map((d) => kyDev(d.mac)) : [];
}
// 「记住 …」：只认三种，别的说记不了。回 false = 不归这里管（教她说一句做几件的）
async function kmTell(text, r) {
	if (!KM_RE.test(text)) return false; const s = text.replace(KM_RE, '').replace(/^了/, '').trim().replace(/[。.!！]+$/, ''), own = (b) => { kyTx(b, '记忆已关闭'); kyChips(b, [['打开设置', ksMem]]); };
	if (/^(?:什么|哪些|多少)/.test(s)) { kyMe(text); kyChips(kyRow(), [['查看记忆', ksMem]]); return true; }
	const said = (b, x, t) => { kmDo('set', { ...x, k: 'p', at: kmNow() }); kyTx(b, '记住了 ' + t); }, T = /暂停|断网|停网/.test(s) && /默认|每次|一般|平时|都/.test(s) ? kgTime(kgNorm(s), Date.now()).t : null;
	if (T && T.min >= 1 && T.min <= 1440) { kyMe(text); const b = kyRow(); if (kmOff('mem')) own(b); else said(b, { t: 'dur', m: Math.round(T.min) }, '暂停默认 ' + kyTmN({ min: Math.round(T.min) })); return true; }
	const g = /优先|首选|常用|默认|尽量|喜欢用/.test(s) && !/暂停/.test(s) && KN_REG.find((x) => x[1].test(s)); if (g) { kyMe(text); const b = kyRow(); if (kmOff('mem')) own(b); else said(b, { t: 'reg', w: g[0] }, '切换节点优先' + g[0]); return true; }
	const m = /^(.{1,16}?)\s*(?:就是|是|叫做?|=)\s*(.{1,40})$/.exec(s); if (m) {
		const q = (x) => x.replace(/^[「『“"'\s]+|[」』”"'\s]+$/g, ''), A = q(m[1]), B1 = q(m[2]); let l = kmFind(B1), w = A; if (!l.length && KY.devs.some((d) => d.name && kgNorm(d.name) === kgNorm(A))) { l = kmFind(A); w = B1; }
		if ((l.length || KM_DV.test(s)) && [...w].length >= 2 && [...w].length <= 12 && !(r.acts[0] && r.acts[0].i === 'teach' && !l.length)) {
			kyMe(text); const b = kyRow(); if (kmOff('mem')) return own(b), true; if (!KY.devs.length) return kyTx(b, '还没读到设备 等几秒再说一次'), true;
			if (l.length !== 1) { const c = (l.length ? l : KY.devs.slice().sort((x, y) => (y.online ? 1 : 0) - (x.online ? 1 : 0))).slice(0, 8), v = await kyAsk(b, l.length ? '有 ' + l.length + ' 台，哪台？' : '没找到「' + B1 + '」，是哪台？', kyDevOpt(c), kyHearDev('devinfo', c)); if (!v) return true; l = [kyDev(v[0])]; }
			return said(b, { t: 'dev', w, mac: l[0].mac }, w + '是 ' + kyN(l[0].mac)), true;
		}
	}
	if (r.acts[0] && /^(?:teach|save)$/.test(r.acts[0].i)) return false; kyMe(text); kyTx(kyRow(), '这个我记不了 设备称呼、常用地区、默认时长可以记'); return true;
}

/* ---- 操作建议 ---- */
// 14 天里哪个时段做得最多：前后半小时算同一个时段，一天算一次。回 { n 几天, all 一共几次, hm }
function kmSlot(at) {
	const l = (at || []).filter((t) => kmNow() - t < 14 * KM_DAY).map((t) => { const d = new Date(t * 1000); return [d.getHours() * 60 + d.getMinutes(), d.toDateString()]; }); let b = { n: 0, all: l.length, hm: '' };
	for (const [m] of l) { const c = l.map(([x, d]) => [((x - m + 2160) % 1440) - 720, d]).filter(([x]) => Math.abs(x) <= 30), n = new Set(c.map((x) => x[1])).size; if (n > b.n) { const v = (Math.round((m + c.reduce((s, x) => s + x[0], 0) / c.length) / 10) * 10 + 1440) % 1440; b = { n, all: l.length, hm: String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0') }; } } return b;
}
async function kmTips() { // 已经设过自动的、没权限的不提
	KM.tip = null; if (kmOff('tip') || kmOff('mem')) return kmDraw(); if (KM.d.tip && new Date(KM.d.tip * 1000).toDateString() === new Date().toDateString()) return kmDraw();
	const l = KM.d.l.filter((x) => x.k === 'h').map((x) => ({ x, s: kmSlot(x.at), id: 'tip:' + x.i + (x.dev ? ':' + x.dev : '') })).filter((z) => z.s.n >= 3 && !KM.d.no[z.id]).sort((a, b) => b.s.n - a.s.n), sub = '最近 14 天同一时段操作 3 次'.replace('3', '#');
	for (const { x, s, id } of l) {
		const f = { from: s.hm, d: [1, 2, 3, 4, 5, 6, 7] }, T = (t, y, go, u) => ({ id, t, s: u || sub.replace('#', s.n), y, go });
		try {
			if (x.i === 'pause') { if (!kyCan('plan') || !KY.devs.some((d) => d.mac === x.dev) || (PZ.devs[x.dev] || {}).plan) continue; KM.tip = T('每天 ' + s.hm + ' 自动暂停「' + kyN(x.dev) + '」', '设为自动', () => kyRun([{ i: 'plan', dev: [x.dev], sp: { ...f, to: '07:00' } }])); }
			else if (x.i === 'reboot') { if (!kyCan('sched')) continue; const c = await P('sched_get'); if ((c.reboot || {}).on) continue; KM.tip = T('每天 ' + s.hm + ' 自动重启路由器', '设为自动', () => kyRun([{ i: 'sched', w: 'reboot', sp: f }])); }
			else if (x.i === 'sub') { if (!pxOC() || !kyCan('sub') || !canPage('subs')) continue; const c = await state(); if ((c.cfg || {}).auto_update === '1') continue; KM.tip = T('每天 ' + s.hm + ' 自动更新订阅', '设为自动', async () => { await go('subs'); $('subAuto').click(); }); }
			else if (x.i === 'node') { if (!axOwn() || (pxAct() || {}).kind !== 'clash' || !canPage('auto')) continue; if (!ASW.st) ASW.st = await P('autosw', {}, 15000).catch(() => null); if (!ASW.st || ASW.st.err || ASW.st.enabled) continue; KM.tip = T('开启节点自动切换', '开启', () => go('auto'), '最近 14 天手动切换 ' + s.all + ' 次'); }
			if (KM.tip) break;
		} catch (e) {}
	}
	kmDraw();
}

/* ---- 自动检查 ---- */
// 一样样对：已经有的数据里不对才往下查，量出来确实不对的才写（这是事实，不带可能性）；新模型在的再推一步原因，70% 以上才用它的、写上可能性
// 看一眼的回 { k 原因, t 写出来的 }，没事回 false
const KM_CHK = [
	['flap', '家里老是断网', ({ ev }) => ev.filter((e) => /^(?:wan|net)$/.test(e.kind || '') && e.lvl === 'err').length > 2, async (W) => { const r = Object.fromEntries((await KN_DO.wd[1](W)) || []); return r['24 小时 宽带断'] + r['24 小时 外网不通'] > 2 && { k: 'wan_flap' }; }],
	['node', '外网打不开', ({ o, site }) => o.clash && o.clash.running && o.clash.mode !== 'direct' && !o.clash.busy && site.google && !site.google.ok && site.baidu && site.baidu.ok, async (W) => { const r = Object.fromEntries((await KN_DO.node[1](W)) || []); return r['通'] === 0 && { k: 'node_dead' }; }],
	['sub', '', async ({ px }) => { if (!px || !kyCan('sub')) return false; const i = await (await knPre(null, null)).W.sub(); return !!(i && i.expire) && i.expire * 1000 - Date.now() < 3 * 864e5; }, async (W) => { const r = Object.fromEntries((await KN_DO.sub[1](W)) || []), d = r['剩几天']; return d <= 3 && { k: 'sub_exp', t: d > 0 ? '订阅 ' + d + ' 天后到期' : '订阅已到期', fact: 1 }; }],
	['mem', '路由器很卡', ({ o }) => (o.system || {}).mem_avail && o.system.mem_avail < 30 * 1048576, async (W) => { const r = Object.fromEntries((await KN_DO.sys[1](W)) || []); return r['内存剩 MB'] < 30 && { k: 'mem_low' }; }],
	['up', '网速为什么慢', ({ o }) => (o.speed || {}).tx > 512e3, async (W, { o }) => { const r = Object.fromEntries((await KN_DO.who[1](W)) || []); return W.whu && r['它的上传 MB/s'] >= 0.5 && r['它的上传 MB/s'] * 1e6 > o.speed.tx * 0.5 && { k: 'up' }; }],
];
const KM_SD = { flap: 'wd', node: 'node', mem: 'sys', up: 'who' };
const KM_BD = { mem: '内存', sub: '订阅' }; // 这两样平时的界线宽一点，查的时候标的是正常，这里就是因为它才写的
const KM_NT = { flap: /^(?:wan|net)$/, node: /^node$/, sub: /^sub/, mem: /^mem$/ };
async function kmNet() { // 新模型只用这台已经下载过的，自动检查不为它花流量
	if (KN.net) return true; try { for (const m of JSON.parse(store.get('rp_kym') || '[]')) if (await knDb((s) => s.getKey(m.s))) { await knLoad(); break; } } catch (e) {} return !!KN.net;
}
async function kmCheck() {
	if (KM.ck || !KM.rd || !token || !axOwn() || !canPerm('net') || kmOff('chk') || document.hidden || KY.busy || Date.now() - (+store.get('rp_ckat') || 0) < 6e5) return; KM.ck = true; store.set('rp_ckat', String(Date.now())); const who = KM.u;
	try {
		const o = await P('overview'), ev = ((NT.d || {}).events || []).filter((e) => kmNow() - e.t < KM_DAY), site = {}; ((NC.site || {}).sites || []).forEach((x) => { site[x.key] = x; }); const D = { o, ev, site, px: pxAct() }; let open = []; try { open = Object.values(ntMerge(ntItems()).open).filter((x) => x.lvl === 'err'); } catch (e) {}
		let hit = null; for (const [k, q, near, look] of KM_CHK) {
			if (KM.d.ig['chk:' + k] || !(await near(D)) || (KM_NT[k] && open.some((x) => KM_NT[k].test(x.kind || '')))) continue; await kyLoad(); const X = await knPre(null, null), r = await look(X.W, D).catch(() => null); if (!r) continue; let p = 0, c = r.k;
			if (!r.fact && (await kmNet())) { const z = await knThink({ q, m: kgMask(kgNorm(q), kyCtx()).slice(1, -1).trim(), max: 5, seed: [KM_SD[k]], can: X.can, has: (y) => X.has(y) && !/^(?:speed|nodes|dev|site)$/.test(y), look: (y) => KN_DO[y][1](X.W).catch(() => null) }); if (z.p >= 0.7 && !/^(?:ok|unk)$/.test(z.cause)) { p = Math.min(99, Math.round(z.p * 100)); c = z.cause; } }
			const mac = /^(?:up|bw)$/.test(c) ? (c === 'up' ? X.W.whu : X.W.who) || '' : c === 'conns' ? X.W.mc || '' : ''; hit = { g: k, k: c, t: r.t || knNm(c, X.W, null, mac), p, at: Date.now(), mac, s: X.W.s.filter((z, i, l) => l.findIndex((y) => y.t === z.t) === i).sort((x, y) => (y.bad ? 1 : 0) - (x.bad ? 1 : 0)).slice(0, 4).map((z) => ({ [z.bad || KM_BD[k] === z.t ? 'bad' : z.ok ? 'ok' : 'x']: 1, t: z.t, s: z.s })) }; break;
		}
		if (who !== KM.u) return; KM.r = hit; if (hit && tkKeep()) store.set(KM_CK, JSON.stringify({ u: KM.u, r: hit })); else store.del(KM_CK); kmDraw();
	} finally { KM.ck = false; if (page === 'aic') knLoad(); }
}
async function kmLook() { // 查看：到 AI 对话里写清楚看到了什么、能做什么
	const r = KM.r; if (!r) return; if (page !== 'aic') { await go('aic'); for (let i = 0; i < 30 && !KY.at; i++) await new Promise((ok) => setTimeout(ok, 100)); await kyLoad(); await new Promise((ok) => setTimeout(ok, 300)); } if (KY.busy) return toast('上一件还在做 说「取消」能停下');
	const b = kyRow(), run = (a) => (kyCan(a.i) ? [KG_I[a.i].n, () => kyRun([a]), 1] : null); kyTx(b, r.t); if (AX.view !== 'chat') return;
	kyCard(b, [r.p ? { t: '可能性', s: r.p + '%' } : null, ...r.s], [/^node_/.test(r.k) ? run({ i: 'best' }) : r.k === 'mem_low' ? kyPage('proc') : r.k === 'wan_flap' ? kyGo('查看断线记录', 'wd') : r.k === 'sub_exp' ? kyPage('subs') : r.mac ? ['查看设备', () => kyRun([{ i: 'devinfo', dev: [r.mac] }]), 1] : ['详细检查', () => kyRun([{ i: 'slow' }]), 1]]);
}

/* ---- 首页和 AI 对话里的那一行 ---- */
const kmCardH = (t, s, a, b) => `<div class="kmr"><div class="kmt"><b>${esc(t)}</b><span>${esc(s)}</span></div><div class="kmb"><button type="button" class="btn sm" data-km="${a[0]}">${a[1]}</button><button type="button" class="btn sm primary" data-km="${b[0]}">${b[1]}</button></div></div>`;
const kmChkH = () => { const r = KM.r; return !r || kmOff('chk') || KM.d.ig['chk:' + r.g] || !axOwn() ? '' : kmCardH(r.t, ago(r.at) + '检查' + (r.p ? ' 可能性 ' + r.p + '%' : ''), ['ig', '忽略'], ['look', '查看']); };
const kmRowH = () => koRowH() + kmChkH() + (KM.tip ? kmCardH(KM.tip.t, KM.tip.s, ['no', '不再提示'], ['tip', KM.tip.y]) : '');
function kmDraw() { [['kmHome', () => koRowH(1) + kmChkH()], ['kmAic', kmRowH]].forEach(([id, f]) => { const e = $(id), h = f(); if (!e || e._h === h) return; e._h = h; if (!e.offsetParent) e.innerHTML = h; else axGrowBox(e, () => { e.innerHTML = h; if (h) axIn(e); }); }); }
document.addEventListener('click', (e) => {
	const b = e.target.closest('[data-km]'); if (!b) return; const k = b.dataset.km, t = KM.tip;
	if (k === 'look') return void kmLook().catch(handleErr); if (k === 'ig' && KM.r) { const g = KM.r.g; KM.r = null; store.del(KM_CK); return kmDo('ig', 'chk:' + g, kmNow()); }
	if (!t) return; KM.tip = null; if (k === 'no') kmDo('no', t.id, kmNow()); kmDo('tip', kmNow()); if (k === 'tip') Promise.resolve(t.go()).catch(handleErr);
});
setInterval(() => { if (!document.hidden && (KM.r || KM.tip)) kmDraw(); }, 60000);

/* ---- 设置 ---- */
const kmN = () => (kmOff('mem') ? '已关闭' : KM.d.l.length ? KM.d.l.length + ' 条' : '无'), kmSw = (k, t) => `<div class="ksrow"><div><b>${t}</b><span class="muted">${kmOff(k) ? '已关闭' : '已开启'}</span></div><label class="sw"><input type="checkbox" data-ms="${k}"${kmOff(k) ? '' : ' checked'} aria-label="${t}"><i></i></label></div>`;
const kmRows = () => KS_ROW('mem', '记忆', kmN()) + (axOwn() ? kmSw('chk', '自动检查') : '') + kmSw('tip', '操作建议') + kmSw('off', '恢复后自动执行');
const kmSet = (i) => { kmDo('off', i.dataset.ms, !i.checked); if (i.dataset.ms === 'off' && !i.checked && KO.l.length) koCut(KO.l.map((x) => x.id)).catch(() => toast('取消失败 请联网后重试', true)); if (i.dataset.ms !== 'chk') kmTips(); };
function kmLine(x) { // [左边, 右边]
	if (x.k === 'p') return x.t === 'dev' ? [x.w, kyN(x.mac)] : x.t === 'reg' ? ['常用地区', x.w] : ['暂停默认时长', kyTmN({ min: x.m })];
	if (x.k === 'h') { const s = kmSlot(x.at); return [kmT(x)[0], s.n ? s.hm + ' 左右 ' + s.n + ' 次' : ago(x.at[x.at.length - 1] * 1000)]; } return [kmT(x)[0], ago((x.at || 0) * 1000)];
}
function ksMem() {
	const h = () => { const g = (t, k) => { const l = KM.d.l.filter((x) => x.k === k).reverse(); return l.length ? `<h4 class="kyh4">${t}</h4><section class="card list kyc" data-key="km-${k}">${l.map((x) => { const [a, b] = kmLine(x); return `<div class="ksrow"><div><b>${esc(a)}</b><span class="muted">${esc(b)}</span></div><button class="btn sm" type="button" data-md="${esc(kmId(x))}">删除</button></div>`; }).join('')}</section>` : ''; };
		return `<section class="card list kyc" data-key="km-on">${kmSw('mem', '记忆')}</section>` + (g('偏好', 'p') + g('习惯', 'h') + g('撤销过的操作', 'u') || '<p class="muted kmno">暂无记忆</p>') + (KM.d.l.length ? `<section class="card list kyc" data-key="km-clr">${KS_ROW('mclr', '清空记忆', '', { red: 1 })}</section>` : ''); };
	const p = ksList('记忆', () => `<div class="kset">${h()}</div>`, async (d) => { if (d.md) { kmDo('del', d.md); toast('已删除'); } else if (d.s === 'mclr' && (await confirmBox('清空记忆', '删除后无法恢复', '清空', true))) { kmDo('clear'); toast('已清空'); } }); const q = document.querySelectorAll('.modal'), m = q[q.length - 1]; if (m) m.addEventListener('change', (e) => { if (e.target.dataset.ms) kmSet(e.target); }); kyLoad().then(() => KY.setDraw && KY.setDraw()); return p;
}
