/* ---------- かぐや（二）：接话、撤回、改上一件、教她、设置、交给哪个 AI ---------- */
// 一件一件做；有一件没成就停下，写清楚做到哪
async function kyRun(acts, b0) {
	if (KY.busy && !b0) return toast('上一件还在做 说「取消」能停下');
	const b = b0 || kyRow(); KY.busy = true; KY.stop = false; let i = 0, bad = false; kyBusy();
	try {
		for (; i < acts.length; i++) {
			const a = JSON.parse(JSON.stringify(acts[i]));
			try {
				if (KY.stop) { bad = true; break; }
				if (!kyCan(a.i)) throw new Error(KY_PM[a.i] === 'owner' ? '仅限主账号使用' : '主账号未开放「' + KY_PN[KY_PM[a.i]] + '」');
				KY.act = a; const dn = await koDown(); if (!(await kyNeed(b, a))) { bad = true; break; }
				if (dn && !/^(?:look|qr|weather|wiki)$/.test(a.i)) { if ((await koSay(b, a)) === false) { bad = true; break; } continue; } // 路由器离线：能做的等它恢复（42-kyoff.js）
				if (!(await kmHold(b, a))) { bad = true; break; } try { if ((await KY_DO[a.i](b, a)) === false) { bad = true; break; } } catch (e) { if (!koOffErr(e)) throw e; KO.dn = Date.now(); koInit(); koFill(); if ((await koSay(b, a)) === false) { bad = true; break; } continue; }
				if (a.i !== 'cmd') { KY.last = { i: a.i, dev: a.dev, t: a.t, rate: a.rate, node: a.node, mode: a.mode }; if (KY_I_RE.test((KG_I[a.i] || {}).k)) KY.redo = a; }
				kiRan(a); kmRan(a);
				/* 改布局不存进「把刚才做的存下来」 */ if (a.i !== 'lay' && /[dc]/.test((KG_I[a.i] || {}).k || '')) { KY.hist.push(a); KY.hist = KY.hist.slice(-10); }
			} catch (e) { if (e.message) kyErr(b, e.message, a); bad = true; break; }
		}
		if (bad && acts.length > 1 && i < acts.length - 1) kyTx(b, '停止于第 ' + (i + 1) + ' 件，后面 ' + (acts.length - i - 1) + ' 件没做');
		if (!b.firstElementChild) kyTx(b, '没有做');
	} finally { KY.busy = false; KY.act = null; kyBusy(); }
}
const KY_I_RE = /[rt]/;
const kyBusy = () => { const s = $('axSend'); if (s && !AX.on) s.classList.toggle('kyrun', KY.busy && !KY.pend); };
function kyErr(b, t, a) { kyAdd(b, axEl('axer', `<div><b>${esc(t)}</b></div>${a ? kyBt('重试', () => kyRun([a])) : ''}`)); }
// 改上一件：多久、哪台、多快、也一样
async function kyFix(b0, a, from) {
	const x = from || KY.did.find((z) => !z.off), L = KY.last || (x && { i: x.i, dev: x.dev }); if (!L) return kyTx(kyRow(), '没有上一件可以改');
	const n = { i: x && !a.also ? x.i : L.i, dev: a.dev || (x && x.dev) || L.dev, t: a.t || L.t, rate: a.rate || L.rate, node: a.node || L.node };
	if (a.nodes) { n.i = 'tonode'; delete n.node; n.nodes = a.nodes; }
	if (a.pick) { n.pick = a.pick; delete n.dev; }
	if (a.add && x && x.i === 'pause') { const base = Math.max(Date.now() / 1000, x.until && !pzFar(x.until) ? x.until : 0) + a.add * (a.t.min || 0) * 60; if (base * 1000 <= Date.now()) return kyRun([{ i: 'resume', dev: x.dev }]); n.t = { to: base * 1000 }; }
	// 换了一台：原来那台先撤回
	if ((a.dev || a.pick) && !a.also && x && !x.off && x.dev) { for (const z of KY.did) { if (z.off) continue; if (z.i !== x.i || String(z.dev) !== String(x.dev)) break; await kyUndo(z, 1).catch(() => {}); } }
	else if (x && x.card && !a.also && x.card.isConnected) { const g = x.card.querySelector('.kybs'); x.card.classList.add('off'); if (g) axGrowBox(x.card, () => g.remove()); }
	return kyRun([n], b0 && b0.isConnected && !KY.busy ? b0 : undefined);
}

/* ---- 听到一句话 ---- */
const KY_PT = { main: '首页', proxy: '节点', conn: '连接', dev: '设备', usage: '上网统计', traf: '流量统计', home: '概览', wifi: 'Wi-Fi', wd: '断线记录', me: '我的主页', subs: '订阅', speed: '测速', ndiag: '网络诊断', black: '不走代理', svcsw: '常用服务', more: '系统操作', openapi: '开放 API', oaf: '应用过滤', auto: '特色功能', split: '分流', store: '软件中心', apps: '应用管理', fwup: '固件升级', wan: '上网设置', pf: '端口转发', lanset: '局域网设置', slog: '系统日志', log: '代理日志', proc: '进程', mon: '实时监控', rules: '规则', cfg: '配置文件', ow: '覆写', set: '插件设置', aic: 'AI 助手', term: '终端', files: '文件管理', wisp: '无线中继' };
const kyPage = (p) => (canPage(p) ? kyGo('打开「' + (KY_PT[p] || '对应页面') + '」', p) : null);
const KY_SAY = {
	doing: ['在看着你家的网', '等你说话'], night: ['晚安，网我看着'], morning: ['早，今天的网也正常就好'], love: ['我也喜欢你家的网，一直不断线的那种'], cute: ['谢谢，我记住这句了'], age: ['2026 年 12 月 24 日凌晨写出来的，刚出生'], where: ['住在你这台手机的面板里'], who: ['路由器面板的开发者做的'],
	name: ['かぐや 念 kaguya，是辉夜姬，从月亮上来的'], eat: ['我不用吃饭，有电有网就行'], bored: ['要不测个网速，看看今天快不快'], tired: ['那早点休息，要不要顺手把指示灯关了'], happy: ['那就好'], back: ['欢迎回来'], out: ['路上小心，家里的网我看着'],
};
const kyPickS = (l) => l[Math.floor(Math.random() * l.length)];
function kyHelp(b) {
	const G = [['查看', ['who', 'devs', 'traf', 'stat', 'outage', 'guestpw', 'subinfo', 'hw', 'devuse']], ['测和查', ['speed', 'delay', 'site', 'slow', 'nosite']], ['查资料', ['weather', 'news', 'wiki', 'qr']], ['做', ['pause', 'resume', 'limit', 'best', 'tonode', 'mode', 'guest', 'ledoff', 'sub', 'subadd', 'split', 'plan', 'sched', 'wifiset', 'reboot']], ['改面板', ['lay', 'look']]];
	kyTx(b, '点按一句开始 换种说法也可以'); G.forEach(([t, l]) => { const x = l.filter(kyCan); if (x.length) { kyAdd(b, axEl('kyh', esc(t))); kyChips(b, x.map((i) => { const s = KG_I[i].x[i === 'site' ? 1 : 0]; return kySayB(s, s); })); } });
	kyAdd(b, axEl('kyh', '可撤销')); kyTx(b, '说「撤回」「再加半小时」「不对，是电视」改上一件；说「以后我说睡觉了就关灯」教她新的');
}
// 像在问东西（不是叫她做事、不是一两个字）：没听懂时才去资料库找
const kgAskish = (t) => { const s = kgNorm(t).replace(/\s/g, ''); return s.length > 3 && s.length < 60; };
// 说一句。回 false = 交给 AI
async function kyHear(text) {
	await kyLoad(); const sb = sbHear(text); if (sb) { kyMe(sb.t); kyRun([{ i: sb.i }]); return true; } // 带着订阅地址的：不交给 AI，对话里不显示地址（42-kysub.js）
	const p0 = kfPw(text), raw = text; if (p0) text = p0.t; // 带着密码的：对话里显示「密码已隐藏」，听的是去掉密码的那句，也不交给 AI（42-kyform.js）
	const al = kmAlias(p0 ? p0.rest : text), r = al.fix(kgParse(al.t, kyCtx())), a = r.acts[0] || {}, ai = kyAi(), I = KG_I[a.i] || {};
	if (KY.pend) {
		const p = KY.pend; let v = p.hear(text, r); if (v === undefined && al.t !== text) v = p.hear(al.t, r); if (v !== undefined) { const q = KY.l.map((x) => x.el.querySelector('.kyb')).filter(Boolean).pop(); kyMe(text); if (q) q._lz = true; p.done(v); return true; }
		p.done(null); await new Promise((ok) => setTimeout(ok, 30));
	}
	if (!p0 && !KY.busy && KM_RE.test(text) && (await kmTell(text, r))) return true; kmDur(r); // 「记住 …」自己记，不交给 AI（42-kmem.js）
	const heard = /^(?:do|pick|ask)$/.test(r.st);
	// 接了 AI：听不懂的、要分析的、闲聊、别的事交给 AI；常用的她直接做
	kfFill(raw, r.acts); if (ai && !p0 && (KY.cfg.first === false ? !/^(?:undo|stop|teach|save|forget|care)$/.test(a.i || '') : (!heard && !r.two) || /^(?:slow|down|nosite|web|chat|cant|later)$/.test(a.i))) return false;
	kyMe(text);
	if (KY.busy) { if (a.i === 'stop') { KY.stop = true; return kyTx(kyRow(), '好，这一步做完就停'), true; } toast('上一件还在做 说「取消」能停下'); return true; }
	const b = kyRow();
	if (!heard) { const lk = !!KN.net && !r.two && kyLk(r).length > 0; if (kgAskish(text) && (!r.two || (r.ask && /会不会|[吗么?？]|怎么|如何|多久|为什么|能不能|什么|多少|要不要/.test(text) && !/一下\s*$/.test(text) && kbSure(await kbAsk(text).catch(() => [])))) && (await kbSay(b, text, lk).catch(() => false))) { if (lk && !(r.alts || []).length) kyChips(b, kyLk(r)); return true; } return kyLost(b, text, r), true; }
	// 问怎么弄、能不能的（不是叫她打开那一页）：资料库里有就直接答，再给那一页的按钮
	if ((a.how || (I.k === 'p' && /怎么|如何|咋|能不能|能.*吗|可以.*吗|会不会|多少|什么|哪|为什么|[?？]/.test(text) && !/^(?:打开|去|进|跳|带我)/.test(kgNorm(text)))) && kbSure(await kbAsk(text).catch(() => []))) { await kbSay(b, text); kyChips(b, [kyPage(a.p || I.p)]); return true; }
	if (a.how) { const c = (I.k === 'd' || I.k === 'c') && kyCan(a.i) && a.i !== 'cant'; kyTx(b, '在「' + (KY_PT[a.p] || KY_PT[I.p] || '面板') + '」里，也可以直接跟我说，比如「' + ((I.x || [])[0] || '') + '」'); kyChips(b, [kyPage(a.p || I.p), c && !I.need ? ['现在就' + I.n, () => kyRun([{ i: a.i }])] : null]); return true; }
	if (KF_RE.test(a.i) && r.acts.length === 1 && KF_Q.test(text)) { kyMeta(b, a, I, text); return true; } // 是在问，不直接弹表单
	// 一句话里有没做的也要说：没听懂的那截、要到那一页自己做的
	const rest = () => { r.acts.forEach((x) => { if (x.miss) kyTx(kyRow(), '未找到「' + x.miss + '」 换个名字再说一次'); }); if (r.left) kyTx(kyRow(), '「' + r.left + '」没听懂 换个说法再说一次'); r.acts.filter((x) => !KY_DO[x.i] && KG_I[x.i] && KG_I[x.i].k === 'p').forEach((x) => { const q = kyRow(); kyTx(q, '「' + KG_I[x.i].n + '」要到那一页做'); kyChips(q, [kyPage(x.p || KG_I[x.i].p)]); }); };
	if (r.acts.every((x) => KY_DO[x.i])) { kyRun(r.acts, b).then(rest); return true; }
	if (r.acts.length > 1) { const k = r.acts.filter((x) => KY_DO[x.i]); if (k.length) { kyRun(k, b).then(rest); return true; } }
	kyMeta(b, a, I, text, r); return true;
}
// 聊天本身的话
async function kyMeta(b, a, I, text) {
	switch (a.i) {
	case 'undo': {
		if (await koStop(b)) return;
		const l = KY.did.filter((x) => !x.off && (!a.of || x.i === a.of || KG_I[x.i].p === KG_I[a.of].p) && (!a.dev || (x.dev || []).some((m) => a.dev.includes(m)))); if (!l.length) return kyTx(b, KY.did.length ? '没有能撤回的了' : '还没做过能撤回的事');
		const t = a.all ? l : l.slice(0, 1); try { for (const x of t) await kyDo(b, '正在撤回', () => kyUndo(x)); kyCard(b, t.map((x) => ({ ok: 1, t: x.n, s: '已撤回' }))); } catch (e) { kyErr(b, '没撤回：' + e.message); } return;
	}
	case 'stop': case 'no': if (await koStop(b)) return; return kyTx(b, '好');
	case 'keep': return kyTx(b, '好，不动');
	case 'yes': return kyTx(b, '嗯？要做什么直接说');
	case 'redo': return KY.redo ? kyRun([KY.redo], b) : kyTx(b, '还没做过能再来一次的');
	case 'fix': return kyFix(b, a);
	case 'pickn': return kyTx(b, '现在没有要选的');
	case 'later': kyTx(b, '到点再做，我还做不到。能设成定时的：'); return kyChips(b, [a.w === 'plan' ? kyPage('dev') : kyPage('auto')]);
	case 'hi': return kyTx(b, kyPickS(['在', '在的，要做什么', '你好']));
	case 'thx': return kyTx(b, kyPickS(['不客气', '小事']));
	case 'bye': return kyTx(b, '回头见');
	case 'bot': kyTx(b, '我是かぐや，面板自带的助手。常用的话我自己认得，在你手机上算，不联网'); return kyChips(b, [['可以说什么', () => kyHelp(kyRow())]]);
	case 'bad': kyTx(b, '是我没听明白。换个说法再说一次，或者教我'); return kyChips(b, [axOwn() ? ['添加一句', () => kyTeach({})] : null, ['可以说什么', () => kyHelp(kyRow())]]);
	case 'clock': return kyTx(b, new Date().toLocaleString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }));
	case 'chat': return kyTx(b, kyPickS(KY_SAY[a.t2] || ['嗯，我在听']));
	case 'cant': kyTx(b, '这个我不会，我只管路由器'); return kyChips(b, [['可以说什么', () => kyHelp(kyRow())]]);
	case 'care': return kyTx(b, a.hard ? '听到你这么说，我很在意。你现在安全吗？请先找一个信得过的人陪着你，或者打当地的急救电话、心理援助电话，马上就有人能听你说。我只是面板里的助手，这件事需要真人陪你。' : '听起来今天不好过。找个信得过的人聊聊会好一些，网这边有我看着');
	case 'help': return kyHelp(b);
	case 'web': { const q = (a.q || '').trim(); if (!q) return kyTx(b, '要搜什么？'); return kyFind(b, q); }
	case 'teach': {
		if (!axOwn()) return kyTx(b, '只有主账号能教我'); if (!a.say || !a.what) return kyTeach({});
		const q = kgParse(a.what, Object.assign(kyCtx(), { pend: undefined, last: null, taught: [] })), ok = q.st === 'do' && q.acts.length && q.acts.every((x) => KY_DO[x.i] && !x.how && x.i !== 'lay'); if (!ok) { kyTx(b, '「' + a.what + '」我没全听懂，你来选'); return kyTeach({ say: [a.say], acts: q.acts.filter((x) => KY_DO[x.i] && x.i !== 'lay' && !x.how && !x.ask && !x.pick) }); }
		const A = q.acts.map(kySlim); kyCard(b, [{ t: '听到「' + a.say + '」' }].concat(A.map((x, i) => ({ t: (i + 1) + ' ' + kyActN(x), s: kyActS(x) }))), [['保存', async () => { await kySave({ say: [a.say], acts: A }); }, 1], ['修改', () => kyTeach({ say: [a.say], acts: A })]]); return;
	}
	case 'save': { if (!axOwn()) return kyTx(b, '只有主账号能存'); if (!KY.hist.length) return kyTx(b, '刚才还没做过能存的事'); return kyTeach({ say: a.say ? [a.say] : [], acts: KY.hist.slice(-4).map(kySlim) }); }
	case 'forget': { const x = (KY.cfg.say || []).find((y) => y.say.some((s) => kgNorm(s) === kgNorm(a.say || '') || (a.say && kgNorm(s).includes(kgNorm(a.say))))); if (!x) return kyTx(b, '没教过「' + a.say + '」'); if (!axOwn()) return kyTx(b, '仅主账号可以删'); if (!(await kyOk(b, '删除「' + x.say[0] + '」', '', '删除'))) return; KY.cfg = Object.assign(await P('kg_set', { del: x.id }), { me: KY.cfg.me }); return kyTx(b, '已删除'); }
	}
	// 要自己去那一页做的
	if (a.i === 'plan' && (a.dev || []).length === 1 && kyCan('plan')) { kyTx(b, '给「' + kyN(a.dev[0]) + '」设能上网的时间'); return kyChips(b, [['打开上网计划', () => planSheet(kyDev(a.dev[0])), 1]]); }
	if (KF_RE.test(a.i)) { const p = a.p || I.p; kyTx(b, '在「' + (KY_PT[p] || '面板') + '」里，也可以直接跟我说，比如「' + I.x[0] + '」'); return kyChips(b, [kyPage(p), kyCan(a.i) ? [I.n, () => kyRun([a])] : null]); }
	const p = a.p || I.p; if (a.i === 'go' && p) { if (!canPage(p)) return kyTx(b, '主账号未开放这个页面'); kyTx(b, '打开「' + (KY_PT[p] || '对应页面') + '」'); setTimeout(() => go(p), 350); return; }
	kyTx(b, { wifipw: 'Wi-Fi 的名字和密码在这里看和改', app: '不让用某个 App 在应用过滤里设', upd: '更新在这里看', off: '关机请在这里操作 关机后需要重新插拔电源才能开机' }[a.i] || '这个要到那一页做'); kyChips(b, [kyPage(p)]);
}
// 她猜到的几件事变成按钮：没听懂的（alts）和猜到了又拿不准的（like，带上说的那台）。最多三个，没权限的不列
function kyLk(r) {
	const was = r.was, old = (r.alts || []).length; return (old ? r.alts.map((i) => (was && was.i === i ? was : { i })) : r.like || []).filter((x) => (KY_DO[x.i] || KG_I[x.i].k === 'p') && kyCan(x.i)).slice(0, 3)
		.map((x) => [KG_I[x.i].n + (!old && x.dev ? ' ' + kyNs(x.dev) : ''), () => (KY_DO[x.i] ? kyRun([x]) : kyMeta(kyRow(), { i: x.i }, KG_I[x.i]))]);
}
// 没听懂：最像的几句，加「教她这句」
function kyLost(b, text, r) {
	kiLost(text, r);
	// 新旧两个模型听的不一样、又会动手的：两种都列出来，点哪个做哪个（用户 12/26 定）
	if (r.two) { kyTx(b, '请选择要做的事'); const q = kyChips(b, r.two.map((l) => [l.map((x) => (kyActN(x) + ' ' + (x.dev || x.rate || x.node || x.mode || x.t ? kyActS(x) : '')).trim()).join(' 然后 '), () => (l.every((x) => KY_DO[x.i]) ? kyRun(l) : kyMeta(kyRow(), l[0], KG_I[l[0].i], text))])); if (q) q.classList.add('kytwo'); return kyChips(b, axOwn() ? [['教她这句', () => kyTeach({ say: [text.slice(0, 28)] })]] : []); }
	const l = kyLk(r); kyTx(b, l.length ? '未识别 请选择 ' : r.st === 'ai' ? '这个我不会' : '没听懂'); kyChips(b, l);
	kyChips(b, [axOwn() ? ['教她这句', () => kyTeach({ say: [text.slice(0, 28)] }), 1] : null, !axOwn() ? null : AX.d && AX.d.cur ? ['交给 AI', () => kyAsAi(text)] : ['接入 AI', () => aiLink()]]);
}
// 标准做法：交给别的 AI 时先给它参考（用户 12/24 03:03「最好让它先参考一下我们的标准答案」）。跟 kyWhy 的查法是同一套，改一处另一处也要改
const KY_STD0 = '先参考面板的标准做法，情况不合适再换别的，并说明为什么。能不断网解决的先用；重启路由器、重启代理插件会全家断网，放最后，先说后果再让用户定。用户说不行的就换办法。没查到的不要猜。';
const KY_STD = {
	slow: '网慢的标准查法，按顺序，查到原因就停：1 那台设备有没有被限速、暂停；2 宽带连着没有；3 代理插件在不在运行、什么模式；4 百度和谷歌打开要多久，没装代理插件的打不开谷歌是正常的，不算原因；5 现在的节点延迟，超过 300 毫秒就换最快的，PassWall、HomeProxy 这类看谷歌要多久；6 谁在大量下载，先给那台限速，用户同意才暂停；7 内存剩不到 20 MB 才考虑重启；8 都正常就是那台设备 Wi-Fi 信号弱，靠近路由器或换 5G。',
	down: '上不了网的标准查法，按顺序，查到原因就停：1 那台设备有没有被暂停、连没连上路由器；2 宽带断了看光猫的灯，报修；3 百度谷歌都打不开，先清 DNS，再重启代理插件；4 只有海外打不开，看代理插件停了没有、是不是直连模式、节点通不通。',
	nosite: '网站打不开的标准查法，按顺序，查到原因就停：1 那台设备是不是设了不走代理；2 代理插件在不在运行、是不是直连模式；3 现在的节点通不通，不通就换；4 所有节点都不通，看订阅是不是到期或流量用完；5 别的海外网站正常，只有这个不行，多半是它不让这个地区用，换个地区的节点；国内网站只有一个打不开，多半是它自己的问题，跟节点没关系。',
};
// 卡片变成字：标了 data-sec 的（访客密码、二维码里的内容）不带给别的 AI
function kyPlain(el) { let t = el.innerText; el.querySelectorAll('[data-sec]').forEach((x) => { const s = x.innerText; if (s) t = t.split(s).join('（' + x.dataset.sec + '）'); }); return t.replace(/\s*\n\s*/g, ' ').trim(); }
// 前面她做过的，交给 AI 时一起带过去
function kyFor(text, faq) {
	const g = text ? kgParse(text, Object.assign(kyCtx(), { pend: undefined })) : { acts: [], alts: [] }, i = [(g.acts[0] || {}).i].concat(g.alts || []).find((x) => KY_STD[x]), out = []; for (const x of KY.l.slice(-12)) { const t = (x.el.classList.contains('me') ? '用户：' : '助手：') + kyPlain(x.el); if (x.sent) continue; x.sent = true; if (t.length > 4) out.push(t.slice(0, 300)); }
	if (KY.note.length) out.push('刚查到：' + KY.note.join('；')); KY.note = []; return ('【标准做法】' + KY_STD0 + (i ? '\n' + KY_STD[i] : '') + (faq && kbSure(faq) ? '\n【面板的常见问题】' + faq[0].x.q + '\n' + String(faq[0].x.a).replace(/\]\([^)]*\)/g, ']').slice(0, 700) : '') + (out.length ? '\n【前面聊的和做过的】\n' + out.join('\n').slice(-1300) : '')).slice(0, 2900);
}
function kyAsAi(text) { $('axText').value = text; AX.draft = text; axSend(false, true); }

/* ---- 教她 ---- */
const KY_TG = [['设备', ['pause', 'resume', 'limit', 'unlimit', 'bypass', 'unbypass']], ['网络', ['best', 'tonode', 'mode', 'speed', 'guest', 'unguest', 'guestpw', 'conns', 'dns', 'sub']], ['路由器', ['ledoff', 'ledon', 'reboot', 'pxre', 'pxoff', 'pxon']], ['查看', ['who', 'devs', 'traf', 'stat', 'outage', 'slow', 'subinfo', 'hw']]];
const KY_TI = {
	pause: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9.2v5.6M14 9.2v5.6"/>',
	resume: '<circle cx="12" cy="12" r="8.5"/><path d="M10.4 8.8v6.4l5-3.2z"/>',
	limit: '<path d="M5.2 17.5a8.5 8.5 0 1 1 13.6 0"/><path d="M12 13.5 8.6 9.8"/><circle cx="12" cy="13.5" r=".6"/>',
	unlimit: '<path d="M5.2 17.5a8.5 8.5 0 1 1 13.6 0"/><path d="m12 13.5 4.2-3.6"/><path d="M9.5 20h5"/>',
	bypass: '<path d="M4 12h15M15 8l4 4-4 4"/><path d="M4 6.5h5M4 17.5h5"/>',
	unbypass: '<path d="M4 16h3.5c5 0 3.5-8 8.5-8h3.5M16.5 5l3 3-3 3"/>',
	best: '<path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5z"/>',
	tonode: '<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
	mode: '<path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.2" cy="7.5" r="2.2"/><circle cx="8.8" cy="16.5" r="2.2"/>',
	speed: '<path d="M8 20V4M4.5 7.5 8 4l3.5 3.5M16 4v16M12.5 16.5 16 20l3.5-3.5"/>',
	guest: '<circle cx="9" cy="8" r="3.3"/><path d="M3 19.5c0-3.4 2.6-5.6 6-5.6 1.3 0 2.5.3 3.5.9M18 13.5v6M15 16.5h6"/>',
	unguest: '<circle cx="9" cy="8" r="3.3"/><path d="M3 19.5c0-3.4 2.6-5.6 6-5.6 1.3 0 2.5.3 3.5.9M15 16.5h6"/>',
	guestpw: '<circle cx="8" cy="15.5" r="4"/><path d="m11 12.5 8-8M16 7.5l2.8 2.8M13.6 9.9l1.9 1.9"/>',
	conns: '<path d="M9.5 14.5 7 17a3.2 3.2 0 0 1-4.5-4.5L5 10M14.5 9.5 17 7a3.2 3.2 0 0 1 4.5 4.5L19 14M8 5.5 7 3M5.5 8 3 7M16 18.5l1 2.5M18.5 16l2.5 1"/>',
	dns: '<path d="M19 7H9.5L4 12l5.5 5H19a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 19 7z"/><path d="m12 10 4 4M16 10l-4 4"/>',
	sub: '<path d="M12 3.5V14M8 10.2l4 4 4-4M4.5 16v2.3A1.7 1.7 0 0 0 6.2 20h11.6a1.7 1.7 0 0 0 1.7-1.7V16"/>',
	ledoff: '<path d="M9.5 18h5M10.5 21h3M7.6 7.6a6 6 0 0 0 .9 6.3V15h6.5M10 3.4A6 6 0 0 1 17 12M4 4l16 16"/>',
	ledon: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.5 10.9V15h7v-1.1A6 6 0 0 0 12 3z"/>',
	reboot: '<path d="M4.8 9.5a7.7 7.7 0 1 1-.5 4M4.5 4.8v4.7h4.7"/><path d="M12 8.6v4"/>',
	pxre: '<path d="M12 3 5 5.8v5.4c0 4.4 3 7.9 7 9.3 4-1.4 7-4.9 7-9.3V5.8z"/><path d="M14.9 11.6a3 3 0 1 1-.9-2M15 8v2h-2"/>',
	pxoff: '<path d="M12 3 5 5.8v5.4c0 4.4 3 7.9 7 9.3 4-1.4 7-4.9 7-9.3V5.8z"/><path d="m9.8 9.6 4.4 4.4M14.2 9.6 9.8 14"/>',
	pxon: '<path d="M12 3 5 5.8v5.4c0 4.4 3 7.9 7 9.3 4-1.4 7-4.9 7-9.3V5.8z"/><path d="m9 11.8 2.2 2.2 4-4.2"/>',
	who: '<path d="M5 20v-6M12 20V5M19 20v-9"/>',
	devs: '<rect x="3" y="5" width="12.5" height="9.5" rx="1.6"/><path d="M6.5 18.5h5"/><rect x="16.5" y="9.5" width="5" height="9.5" rx="1.3"/>',
	traf: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z"/><path d="M15.5 3.8a8.5 8.5 0 0 1 4.7 4.7h-4.7z"/>',
	stat: '<path d="M3 12h4l2.5-6.5 4.5 13 2.5-6.5h4.5"/>',
	outage: '<path d="M4.5 11.5A11 11 0 0 1 8.4 9M19.5 11.5a11 11 0 0 0-6.6-3.2M8 15.3a6 6 0 0 1 4.6-1.7M12 19h.01M4 4l16 16"/>',
	slow: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>',
	subinfo: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><path d="M3.5 10h17M7 14.5h4"/>',
	hw: '<path d="M10 13.6V5.5a2 2 0 0 1 4 0v8.1a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
};
const kySlim = (a) => { const o = {}; for (const k of ['i', 'dev', 'rate', 'node', 'mode', 'w', 'p', 'site', 'id', 'name', 'ys', 'mo', 'top', 'all']) if (a[k] != null) o[k] = a[k]; if (a.t) o.t = a.t.inf ? { inf: 1 } : a.t.min ? { min: a.t.min } : a.t.hm ? { hm: a.t.hm } : a.t.to ? { hm: hm(a.t.to) } : undefined; return o; };
const kyActN = (a) => (a.i === 'cmd' ? ((KY.cfg.cmds || {})[a.id] || {}).n || '命令 需要重新添加' : (KG_I[a.i] || {}).n || a.i);
const kyTmN = (t) => (!t || t.inf ? '一直停止' : t.min ? (t.min % 60 ? t.min + ' 分钟' : t.min / 60 + ' 小时') : '到 ' + t.hm);
const kyActS = (a) => [a.dev && kyNs(a.dev), a.i === 'pause' ? kyTmN(a.t) : a.i === 'guest' ? (a.t ? (a.t.inf ? '一直开启' : kyTmN(a.t)) : '每次询问') : '', a.rate ? a.rate.v + ' Mbps' : '', a.node, a.mode ? MODE[a.mode] : ''].filter(Boolean).join(' ');
async function kySave(x) { const me = KY.cfg.me; KY.cfg = await P('kg_set', { say: x }); KY.cfg.me = me; toast('教会了 说「' + x.say[0] + '」'); }
async function kyPickDevs(sel) {
	const s = new Set(sel || []); return modal(`<div class="sheethead"><h3>选择设备</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div class="mlist" data-l>${KY.devs.map((d) => `<button type="button" class="mact" data-m="${esc(d.mac)}"><i>${dvSvg(devKind(d))}</i><span><b class="ell">${esc(d.name || d.ip)}</b></span><em class="kyck${s.has(d.mac) ? ' on' : ''}">${axSvg('ok', 3)}</em></button>`).join('') || '<div class="empty">未读取到设备</div>'}</div><div class="cfoot"><button class="btn primary" type="button" data-ok style="width:100%">已选择</button></div>`,
	(m, close) => { m.querySelector('[data-l]').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m; if (s.has(k)) s.delete(k); else s.add(k); b.querySelector('.kyck').classList.toggle('on', s.has(k)); }; m.querySelector('[data-ok]').onclick = () => (s.size ? close({ l: [...s] }) : toast('至少选一台')); }).then((v) => (v && v.l) || null);
}
async function kyPart(a, k) { // 改一件事里的一样：回 true = 改了
	const one = (t, l) => moreSheet({ t }, [{ items: l.map((x) => ({ v: 'x' + JSON.stringify(x[1]), ic: '<circle cx="12" cy="12" r="8"/>', t: x[0] })) }]).then((v) => (typeof v === 'string' && v[0] === 'x' ? JSON.parse(v.slice(1)) : undefined));
	if (k === 'dev') { const l = await kyPickDevs(a.dev); if (!l) return false; a.dev = l; return true; }
	if (k === 't') {
		const g = a.i === 'guest', v = await one(g ? '开启时长' : '停止时长', (g ? [['每次询问', null], ['2 小时', { min: 120 }], ['1 天', { min: 1440 }], ['7 天', { min: 10080 }], ['一直开启', { inf: 1 }]] : [['30 分钟', { min: 30 }], ['1 小时', { min: 60 }], ['2 小时', { min: 120 }], ['到 7:00', { hm: '07:00' }], ['手动输入结束时间', 'at'], ['一直停止 手动恢复', { inf: 1 }]])); if (v === undefined) return false;
		if (v === 'at') { const h = await modal('<h3>停止到</h3><input class="input" type="time" data-h value="21:00"><div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">取消</button><button class="btn primary" data-ok>好</button></div>', (m, close) => { m.querySelector('[data-ok]').onclick = () => close({ hm: m.querySelector('[data-h]').value }); }); if (!h || !h.hm) return false; a.t = { hm: h.hm }; return true; }
		if (v) a.t = v; else delete a.t; return true;
	}
	if (k === 'rate') { const v = await one('限速值', [2, 5, 10, 20, 50, 100].map((n) => [n + ' Mbps', { v: n }])); if (!v) return false; a.rate = v; return true; }
	if (k === 'mode') { const v = await one('选择模式', [['规则', 'rule'], ['全局', 'global'], ['直连', 'direct']]); if (!v) return false; a.mode = v; return true; }
	if (k === 'node') { if (!KY.groups.length) await kyGroups().catch(() => {}); const l = kyNodes(); if (!l.length) { toast('读取节点失败', true); return false; } const v = await one('选择节点', l.slice(0, 80).map((n) => [n.name, n.name])); if (!v) return false; a.node = v; return true; }
	return false;
}
const KY_NEED = { pause: ['dev', 't'], resume: ['dev'], limit: ['dev', 'rate'], unlimit: ['dev'], bypass: ['dev'], unbypass: ['dev'], tonode: ['node'], mode: ['mode'], guest: ['t'] };
const KY_KN = { dev: '设备', t: '选择时长', rate: '多少', node: '节点', mode: '模式' };
function kyTeach(x0) {
	const X = { id: x0.id, say: (x0.say || []).slice(), acts: JSON.parse(JSON.stringify(x0.acts || [])) }; let v = X.acts.length ? 'edit' : 'pick', q = '';
	const pickH = () => {
		const f = (i) => !q || (KG_I[i].n + ' ' + (KG_I[i].x || []).join(' ')).toLowerCase().includes(q);
		return KY_TG.map(([g, l]) => { const m = l.filter((i) => f(i) && kyCan(i)); return m.length ? `<h4 class="kyh4">${g}</h4><div class="axqs kyqs">${m.map((i) => `<button type="button" class="axq" data-add="${i}">${axSvg(KY_TI[i])}<span class="ell">${esc(KG_I[i].n)}</span></button>`).join('')}</div>` : ''; }).join('') + (KY.cfg.shell && (!q || '命令'.includes(q)) ? `<h4 class="kyh4">更多</h4><section class="card list kyc">${Object.keys(KY.cfg.cmds || {}).map((k) => `<button class="file" type="button" data-cmd="${k}"><div><b class="ell">${esc(KY.cfg.cmds[k].n)}</b></div><span class="muted">命令</span></button>`).join('')}<button class="file" type="button" data-newcmd><div><b>自定义命令</b></div><span class="muted">›</span></button></section>` : '') || '<div class="empty">没有这个动作</div>';
	};
	const editH = () => `<section class="card list kyc" data-key="acts">${X.acts.map((a, i) => `<div class="kyar" data-key="${esc(a.i)}"><b>${i + 1} ${esc(kyActN(a))}</b><button type="button" class="btn sm" data-rm="${i}">删除</button></div>${(KY_NEED[a.i] || []).map((k) => { const s = k === 'dev' ? (a.dev ? kyNs(a.dev) : '') : k === 't' ? (a.i === 'guest' && !a.t ? '每次询问' : kyTmN(a.t)) : k === 'rate' ? (a.rate ? a.rate.v + ' Mbps' : '') : k === 'mode' ? (a.mode ? MODE[a.mode] : '') : a.node || ''; return `<button type="button" class="file kysm" data-pt="${i}:${k}"><div>${KY_KN[k]}</div><span class="${s ? 'muted' : 'kymis'} ell">${esc(s || '请选择')} ›</span></button>`; }).join('')}`).join('')}</section>
		<section class="card list kyc" data-key="more"><button class="file" type="button" data-more><div><b class="kybl">添加一件事</b></div><span class="muted">＋</span></button></section>
		<h4 class="kyh4">说法</h4><section class="card list kyc" data-key="say">${X.say.map((s, i) => `<div class="kyar" data-key="${esc(s)}"><span class="ell">${esc(s)}</span><button type="button" class="btn sm" data-rs="${i}">删除</button></div>`).join('')}<form class="kysf"><input class="input" data-s maxlength="28" placeholder="${X.say.length ? '添加一种说法' : '要说的话 如 我要睡了'}" aria-label="要说的话"><button class="btn sm" type="submit">加上</button></form></section>
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" type="button" data-try>测试</button><button class="btn primary" type="button" data-save>保存</button></div>${X.id ? '<button class="btn danger" type="button" data-del style="width:100%;margin-top:10px">删除这句</button>' : ''}`;
	return modal(`<div class="sheethead"><h3 class="ell" data-t></h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-q><input class="input" data-find placeholder="搜索动作" autocomplete="off" aria-label="搜索动作"></div><div data-b></div>`, (m, close) => {
		const B0 = m.querySelector('[data-b]'), Q = m.querySelector('[data-q]'), dr = (sw) => { m.querySelector('[data-t]').textContent = X.say[0] || (v === 'pick' ? '听到后执行' : '添加新句子'); Q.classList.toggle('hidden', v !== 'pick'); const fn = () => { B0.innerHTML = v === 'pick' ? pickH() : editH(); }; if (sw) { fn(); axIn(B0); } else fn(); };
		const add = async (a) => { X.acts.push(a); for (const k of KY_NEED[a.i] || []) if (k !== 't' && !(await kyPart(a, k))) break; v = 'edit'; dr(1); };
		const flush = () => { const i = m.querySelector('[data-s]'), s = i && i.value.trim(); if (s && !X.say.includes(s)) X.say.push(s); }, miss = () => X.acts.findIndex((a) => (KY_NEED[a.i] || []).some((k) => k !== 't' && !(k === 'dev' ? (a.dev || []).length : a[k])));
		Q.querySelector('input').oninput = (e) => { q = e.target.value.trim().toLowerCase(); dr(); };
		B0.addEventListener('submit', (e) => { e.preventDefault(); flush(); dr(); });
		B0.addEventListener('click', async (e) => {
			const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
			if (d.add) return add({ i: d.add }); if (d.cmd) return add({ i: 'cmd', id: d.cmd });
			if ('newcmd' in d) { const id = await kyCmd(); if (id) add({ i: 'cmd', id }); return; }
			if (d.rm) { flush(); X.acts.splice(+d.rm, 1); if (!X.acts.length) { v = 'pick'; return dr(1); } return dr(); }
			if (d.rs) { X.say.splice(+d.rs, 1); return dr(); }
			if (d.pt) { flush(); const [i, k] = d.pt.split(':'); if (await kyPart(X.acts[+i], k)) dr(); return; }
			if ('more' in d) { flush(); v = 'pick'; q = ''; Q.querySelector('input').value = ''; return dr(1); }
			if ('try' in d) { if (miss() >= 0) return toast('第 ' + (miss() + 1) + ' 件未选择', true); close(null); return kyRun(X.acts.map((a) => (a.i === 'pause' && !a.t ? { ...a, t: { inf: 1 } } : a))); }
			if ('save' in d) { flush(); if (!X.say.length) { dr(); m.querySelector('[data-s]').focus(); return toast('请输入要说的话', true); } if (miss() >= 0) return toast('第 ' + (miss() + 1) + ' 件未选择', true); return busy(t, async () => { const w = X.say.find((s) => { const r = kgParse(s, Object.assign(kyCtx(), { taught: [], pend: undefined })); return r.st === 'do' && r.acts.length === 1 && KY_DO[r.acts[0].i] && !X.acts.some((a) => a.i === r.acts[0].i); }); if (w && !(await confirmBox('「' + w + '」已支持', '以后听到这句只执行设定的操作', '就这样'))) return; await kySave({ id: X.id, say: X.say, acts: X.acts.map(kySlim) }); close('ok'); if (KY.setDraw) KY.setDraw(); }, '正在保存'); }
			if ('del' in d && await confirmBox('删除「' + X.say[0] + '」', '以后听到这句不再执行', '删除', true)) return busy(t, async () => { const me = KY.cfg.me; KY.cfg = await P('kg_set', { del: X.id }); KY.cfg.me = me; close('ok'); toast('已删除'); if (KY.setDraw) KY.setDraw(); });
		});
		dr();
	});
}
// 自己写的命令：只有主账号；加、改、关掉「每次先问」都要确认本人；还原到别的路由器要重新加
async function kyCmd(id) {
	const c = (KY.cfg.cmds || {})[id] || { n: '', c: '', ask: true };
	const v = await modal(`<div class="sheethead"><h3>${id ? '修改命令' : '自定义命令'}</h3><button class="btn sm lqx" data-v="close">关闭</button></div><label class="axl">名字</label><input class="input" data-n maxlength="13" value="${esc(c.n)}" placeholder="如 重启打印服务"><label class="axl">命令</label><textarea class="input axurl" data-c rows="4" maxlength="2000" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="/etc/init.d/…">${esc(c.c)}</textarea>
		<label class="kyck1"><b>每次询问</b><span class="sw"><input type="checkbox" data-a${c.ask !== false ? ' checked' : ''} aria-label="每次询问"><i></i></span></label><div class="notice w" style="margin-top:12px">命令以最高权限运行 错误的命令可能导致断网或系统损坏<br>仅限主账号使用 家人和 AI 不能使用 最长运行 60 秒</div>
		<div class="btngrid" style="margin:14px 0 0">${id ? '<button class="btn danger" type="button" data-del>删除</button>' : '<button class="btn" type="button" data-v="close">取消</button>'}<button class="btn primary" type="button" data-ok>保存</button></div>`, (m, close) => {
		const send = (b, x) => busy(b, async () => { const r = await axSec('kg_set', { cmd: x }, 20000, '自定义命令'); if (!r) return; const me = KY.cfg.me; KY.cfg = Object.assign(r, { me }); close({ id: x.del ? '' : r.cid }); toast(x.del ? '已删除' : '已保存'); if (KY.setDraw) KY.setDraw(); }, false);
		m.querySelector('[data-ok]').onclick = (e) => { const n = m.querySelector('[data-n]').value.trim(), t = m.querySelector('[data-c]').value.trim(); if (!n) return m.querySelector('[data-n]').focus(); if (!t) return m.querySelector('[data-c]').focus(); send(e.currentTarget, { id, n, c: t, ask: m.querySelector('[data-a]').checked }); };
		const d = m.querySelector('[data-del]'); if (d) d.onclick = async () => { if (await confirmBox('删除「' + c.n + '」', '使用它的句子需要重新选择', '删除', true)) send(d, { id, del: true }); };
	});
	return v && v.id ? v.id : null;
}

/* ---- かぐや 自己的设置（点头像）---- */
// 这几块「设置」里也用（42-kset.js）
const kySayRows = () => { const c = KY.cfg, own = axOwn(); return `${(c.say || []).map((x) => `<button class="file" type="button" ${own ? `data-e="${esc(x.id)}"` : `data-r="${esc(x.id)}"`}><div><b class="ell">${esc(x.say[0])}</b><span class="muted ell">${esc(x.acts.map((a) => (kyActN(a) + ' ' + kyActS(a)).trim()).join(' · '))}</span></div><span class="muted">›</span></button>`).join('')}${own ? '<button class="file" type="button" data-s="new"><div><b class="kybl">添加新句子</b></div><span class="muted">＋</span></button>' : (c.say || []).length ? '' : '<div class="empty">主账号未添加</div>'}`; };
const kyCmdRows = () => Object.entries(KY.cfg.cmds || {}).map(([k, x]) => `<button class="file" type="button" data-c="${esc(k)}"><div><b class="ell">${esc(x.n)}</b><span class="muted">${x.ask ? '每次询问' : '直接运行'}</span></div><span class="muted">›</span></button>`).join('');
const kyImgPut = (t, img) => busy(t, async () => { const me = KY.cfg.me; KY.cfg = Object.assign(await P('kg_set', { img }, 30000), { me }); KY.img = img; if (KY.setDraw) KY.setDraw(); toast(img ? '头像已更换' : '已恢复'); });
function kyImgPick(t) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,.heic,.heif'; KY.pk = i; i.onchange = () => { KY.pk = null; if (i.files[0]) busy(t, async () => { const u = await mpAvatar(i.files[0]); await kyImgPut(t, u); }); }; i.click(); }
function kySet() {
	const own = axOwn(), h = () => { const c = KY.cfg, cur = AX.d && AX.d.cur && (AX.d.list || []).find((x) => x.v === AX.d.cur); return `<div class="kypf">${kyAv('k')}<b>かぐや</b>${own ? `<button class="btn sm" type="button" data-s="img">更换头像</button>${KY.img ? '<button class="btn sm" type="button" data-s="noimg">恢复原来的</button>' : ''}` : ''}</div>
		<h4 class="kyh4">自定义的话</h4><section class="card list kyc" data-key="say">${kySayRows()}</section>
		${own && Object.keys(c.cmds || {}).length ? `<h4 class="kyh4">自定义命令</h4><section class="card list kyc" data-key="cmds">${kyCmdRows()}</section>` : ''}
		${own ? `<h4 class="kyh4">未听懂时</h4><section class="card list kyc"><button class="file" type="button" data-s="ai"><div><b>交给</b></div><span class="muted ell">${esc(cur && c.ai !== false ? cur.n : cur ? '不交给 AI' : '未接入')} ›</span></button></section>` : ''}<button class="btn" type="button" data-s="help" style="width:100%;margin-top:14px">可以说什么</button>`; };
	return modal(`<div class="sheethead"><h3>かぐや</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-b>${h()}</div>`, (m, close) => {
		const B0 = m.querySelector('[data-b]'); KY.setDraw = () => { if (B0.isConnected) B0.innerHTML = h(); kyFace(); };
		B0.onclick = async (e) => {
			const t = e.target.closest('button'); if (!t) return; const d = t.dataset, s = d.s;
			if (d.e) return kyTeach(KY.cfg.say.find((x) => x.id === d.e)); if (d.r) { close(null); return kyRun(KY.cfg.say.find((x) => x.id === d.r).acts); } if (d.c) return kyCmd(d.c);
			if (s === 'new') return kyTeach({}); if (s === 'ai') { close(null); return kyAiSheet(); } if (s === 'help') { close(null); return kyHelp(kyRow()); }
			if (s === 'noimg') return kyImgPut(t, ''); if (s === 'img') return kyImgPick(t);
		};
	}).then(() => { KY.setDraw = null; });
}

/* ---- 听不懂时交给哪个 AI、哪个模型、想多深（效果图-换模型.png）---- */
function kyAiSheet(sub) { // sub：从「设置」里点进来的，只留用哪家
	const h = () => {
		const d = AX.d, off = KY.cfg.ai === false || !d.cur, x = !off && (d.list || []).find((y) => y.v === d.cur), rd = (on) => `<i class="kyrd${on ? ' on' : ''}">${axSvg('ok', 3.4)}</i>`;
		return `<section class="card list kyc"><button class="file" type="button" data-u=""><div class="kyrw">${rd(off)}<div><b>不交给 AI</b><span class="muted">仅执行可识别的句子</span></div></div></button>${(d.list || []).map((y) => `<button class="file" type="button" data-u="${y.v}"><div class="kyrw">${rd(!off && y.v === d.cur)}<div><b>${esc(y.n)}</b><span class="muted ell">${esc(y.lost ? '需要重新输入' : y.model || '')}</span></div></div></button>`).join('')}<button class="file" type="button" data-k="add"><div><b class="kybl">添加服务</b></div><span class="muted">＋</span></button></section>
		${!sub && x && !x.lost ? `<h4 class="kyh4">${esc(x.n)}</h4><section class="card list kyc"><button class="file" type="button" data-k="model"><div><b>模型</b></div><span class="muted ell">${esc(x.model)} ›</span></button>${ksEf(x)}</section>` : ''}
		${!off ? `<section class="card kyc"><label class="kyck1"><b>常用句子由かぐや执行</b><span class="sw"><input type="checkbox" data-first${KY.cfg.first !== false ? ' checked' : ''} aria-label="常用句子由かぐや执行"><i></i></span></label></section>` : ''}
		${sub ? '' : `<section class="card list kyc"><button class="file" type="button" data-k="mode"><div><b>AI 的权限</b></div><span class="muted">${esc(axModeT(d.mode))} ›</span></button><button class="file" type="button" data-k="cap"><div><b>每日上限</b></div><span class="muted">${d.cap ? axWan(d.cap) + ' token' : '不限'} ›</span></button>${axCon() ? '<button class="file" type="button" data-k="claude"><div><b>用 Claude 打开</b></div><span class="muted">›</span></button>' : ''}</section>`}`;
	};
	const set = async (a) => { const me = KY.cfg.me; KY.cfg = Object.assign(await P('kg_set', a), { me }); };
	return modal(`<div class="sheethead"><h3>${sub ? '选择服务' : '未听懂时交给'}</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-b>${h()}</div>`, (m, close) => {
		const B0 = m.querySelector('[data-b]'), dr = () => { if (B0.isConnected) B0.innerHTML = h(); axDraw(); };
		B0.addEventListener('change', (e) => { if ('first' in e.target.dataset) { const v = e.target.checked; set({ first: v }).then(dr, (x) => { e.target.checked = !v; toast(x.message, true); }); } });
		B0.addEventListener('click', async (e) => {
			const t = e.target.closest('button'); if (!t) return; const d = t.dataset, x = (AX.d.list || []).find((y) => y.v === AX.d.cur);
			if ('u' in d) return busy(null, async () => { if (!d.u) await set({ ai: false }); else { const y = AX.d.list.find((z) => z.v === d.u); if (y.lost) { close('link'); return d.u === 'gpt' ? axGpt() : axKey(d.u); } if (d.u !== AX.d.cur) AX.d = await P('aic_use', { v: d.u }, 20000); if (KY.cfg.ai === false) await set({ ai: true }); } dr(); const o = B0.querySelector('.kyrd.on'); if (o) o.classList.add('dr'); });
			if (d.k === 'add') { close('link'); return aiLink(); }
			if (d.k === 'model') { await axModel(x.v); return dr(); }
			if (d.k === 'mode') { close(null); return axMode(); } if (d.k === 'cap') { await axCap(); return dr(); } if (d.k === 'claude') { close(null); return axClaude(); }
			if ('ef' in d) return void ksEff(B0, t, x, d.ef, dr);
		});
	});
}
$('p-aic').addEventListener('click', (e) => {
	const b = e.target.closest('[data-ky]'), s = e.target.closest('[data-kys]');
	if (s) return s.dataset.kys === 'help' ? kyHelp(kyRow()) : void kySet();
	if (!b) return; const f = KY.fn[b.dataset.ky]; if (!f) return;
	const r = f(); if (b.dataset.q) Promise.resolve(r).catch(() => {}).then(kiAsk); // 点了等于说这一句：第一次也要问「帮助改进」
	if (r && r.then && b.closest('.kycd,.kych,.kytodo')) { b.disabled = true; r.catch(handleErr).then(() => { if (b.isConnected && !b.closest('.off')) b.disabled = false; }); } else if (r && r.catch) r.catch(handleErr);
});
