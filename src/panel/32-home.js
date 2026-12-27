/* =====================================================================
   概览
   ===================================================================== */
const PROTO = { pppoe: 'PPPoE 拨号', dhcp: 'DHCP 自动获取', static: '静态 IP' };
let homeTick = 0;
/* ---------- 代理插件：OpenClash、Nikki（Clash 内核）和 PassWall、PassWall2、HomeProxy、SSR Plus+ ---------- */
function pxSet(px) {
	if (!px || typeof px !== 'object') return;
	const k = JSON.stringify(px), old = PXS;
	PXS = px; store.set('rp_px', k);
	if (!old || old.active !== px.active || JSON.stringify((old.list || []).map((x) => x.id)) !== JSON.stringify((px.list || []).map((x) => x.id))) { try { renderNav(); } catch (e) {} }
	dockDraw();
}
function renderSub(o) {
	if (o.px) pxSet(o.px);
	const s = o.system || {}, a = pxAct(), run = a && (a.kind === 'clash' ? (o.clash || {}).running : a.running);
	// 型号是首页的大标题；后面的插件状态写在首页大标题下面那行（39-topbar.js topText 拆开）
	$('topSub').innerHTML = esc(s.model || 'OpenWrt') + '<span class="subx">' + esc(a ? ' · ' + a.name + (run ? ' 运行中' : a.enabled === false ? ' 已关闭' : ' 未运行') : '') + '</span>'; // 没装代理插件：顶上只写型号（统一概览，用户 11/27）
}
// 不是 Clash 内核的插件：节点列表、测延迟、切换（切换要重启插件，断网十几秒）
async function pxNodeSheet() {
	const a = pxAct();
	if (!a || a.kind !== 'other') return;
	// 12/02 点进去先弹出：节点列表先是骨架，读到了换上；按下去就开始读（preRead）；读不到写原因加「重试」
	let r = null, mm = null;
	const get = () => P('px_nodes', { id: a.id }, 20000).then((x) => { r = x; if (mm && mm.isConnected) mm.querySelector('[data-l]').innerHTML = r.list.map(row).join('') || '<div class="empty">暂无节点 请在插件原版页面添加或订阅</div>'; mm && (mm.querySelector('[data-t]').disabled = false); }, (e) => { if (mm && mm.isConnected) mm.querySelector('[data-l]').innerHTML = `<div class="empty">${esc(e.message)}<div style="margin-top:10px"><button class="btn sm" data-lretry>重试</button></div></div>`; });
	const D = {};
	const row = (n) => `<button class="file ${n.id === r.cur ? 'cur' : ''}" data-v="n:${esc(n.id)}"><div><b>${esc(n.name)}</b><span class="muted">${esc([n.group || n.kind, n.addr ? n.addr + (n.port ? ':' + n.port : '') : ''].filter(Boolean).join(' · '))}</span></div>${n.id === r.cur ? '<span class="pill blue">正在使用</span>' : D[n.id] != null ? `<span class="pill ${D[n.id] ? (D[n.id] < 200 ? 'good' : 'warnc') : 'red'}">${D[n.id] ? D[n.id] + ' ms' : '不通'}</span>` : '<span class="muted">›</span>'}</button>`;
	const v = await modal(`<div class="sheethead"><h3>${esc(a.name)} 的节点</h3><div class="actions" style="flex-wrap:nowrap"><button class="btn sm blue" data-t>测延迟</button><button class="btn sm lqx" data-v="close">关闭</button></div></div>
		<p class="muted" style="margin:0 0 8px;font-size:12.5px">延迟是路由器直连节点服务器的时间<br>点按节点切换 切换时重启 ${esc(a.name)} 断网十几秒</p>
		<div data-l>${skRow().repeat(6)}</div>`, (m) => {
		mm = m; m.dataset.hold = '1';
		const t = m.querySelector('[data-t]');
		t.disabled = true;
		m.addEventListener('click', (e) => { if (e.target.closest('[data-lretry]')) { m.querySelector('[data-l]').innerHTML = skRow().repeat(6); get(); } });
		get();
		t.onclick = () => busy(t, async () => { const d = await P('px_delay', { id: a.id }, 60000); Object.assign(D, d.list || {}); for (const n of r.list) if (D[n.id] == null && n.addr) D[n.id] = 0; m.querySelector('[data-l]').innerHTML = r.list.map(row).join(''); }, '测速中');
	});
	const id = typeof v === 'string' && v.startsWith('n:') ? v.slice(2) : null, n = r && r.list.find((x) => x.id === id);
	if (!n || n.id === r.cur) return;
	if (!(await confirmBox('切换到「' + n.name + '」', '需要重启 ' + a.name + ' 全家断网十几秒 面板可能短暂无法连接', '切换'))) return;
	busy(null, async () => { await P('px_set', { id: a.id, node: n.id }); toast('已切换 ' + a.name + ' 正在重启'); setTimeout(() => loadHome(true).catch(() => {}), 15000); });
}
async function pxRestart() {
	const a = pxAct();
	if (!a) return toast('路由器未安装代理插件');
	if (!(await confirmBox('重启 ' + a.name, '全家断网十几秒 面板可能短暂无法连接', '重启'))) return;
	if (a.id === 'openclash') { await P('quick', { action: 'restart' }); S.state = null; watchJobs(); }
	else await P('px_ctl', { id: a.id, op: 'restart' });
	toast(a.name + ' 正在重启'); setStatus(false, '重启中');
}
// 换用另一个代理插件（装了两个以上时）
async function pxSwitchSheet() {
	const pl = (PXS && PXS.list) || [], a = pxAct();
	const v = await modal(`<div class="sheethead"><h3>选择代理插件</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		<p class="muted" style="margin:0 0 8px;font-size:12.5px;line-height:1.6">同一时间只能开启一个 切换时先关闭正在使用的<br>全家断网十几秒</p>
		${pl.map((x) => `<button class="file ${a && x.id === a.id ? 'cur' : ''}" data-v="p:${esc(x.id)}"><div><b>${esc(x.name)}</b><span class="muted">${x.running ? '运行中' : x.enabled ? '已开启 未运行' : '已关闭'}${x.kind === 'clash' ? ' · 可在面板中管理节点、测速、连接和代理模式' : ' · 可在面板中开关、切换节点、测延迟'}</span></div>${a && x.id === a.id ? '<span class="pill blue">正在使用</span>' : '<span class="muted">›</span>'}</button>`).join('')}`);
	const id = typeof v === 'string' && v.startsWith('p:') ? v.slice(2) : null, x = pl.find((y) => y.id === id);
	if (!x || (a && x.id === a.id && x.running)) return;
	if (!(await confirmBox('切换到 ' + x.name, (a && a.id !== x.id ? '先关闭 ' + a.name + ' ' : '') + '再开启 ' + x.name + '\n全家断网十几秒 面板可能短暂无法连接', '切换'))) return;
	busy(null, async () => { await P('px_switch', { id: x.id }); toast('正在切换到 ' + x.name + ' 需要十几秒'); setStatus(false, '切换中'); setTimeout(() => loadHome(true).catch(() => {}), 15000); });
}
$('pxPick').onclick = () => pxSwitchSheet();
$('pgNode').onclick = () => pxNodeSheet();
$('pgNodes').onclick = () => pxNodeSheet();
$('pgRestart').onclick = () => busy(null, pxRestart);
$('pgLuci').onclick = () => {
	const a = pxAct(); if (!a || !PX_LUCI[a.id]) return;
	// 侧边栏里有这个插件的原版页面就打开第一页，没有就打开插件的入口
	const k = Object.keys(NAVK).find((x) => x.startsWith('k:' + PX_LUCI[a.id] + '/'));
	go(k || 'k:' + PX_LUCI[a.id]);
};
/* 首页代理开关：开 = OpenClash 在运行且不是直连模式 */
const PX = { running: false, mode: null, live: false, busy: false, line: null, note: null };
// 刚做完的操作先显示几秒（比如「正在切换到直连…」），之后显示 OpenClash 日志最后一行
function pxNote(text, ms = 10000, wait) { PX.note = { text, at: Date.now(), until: Date.now() + ms, wait: !!wait }; pxLogRender(); clearTimeout(PX.nt); PX.nt = setTimeout(pxLogRender, ms + 50); }
function pxLogRender() {
	const el = $('pxLog');
	if (!PX.live && !PX.note) { el.innerHTML = ''; return; }
	const note = PX.note && Date.now() < PX.note.until ? PX.note : null;
	const tag = note && note.wait ? ['wait', '处理中'] : PX.busy ? ['wait', PX.running ? '处理中' : '启动中'] : PX.running ? ['ok', 'Meta 运行中'] : ['bad', '未运行'];
	let txt = '', tm = '';
	if (note) txt = note.text;
	else if (PX.line && PX.line.msg) {
		txt = (PX.line.lv ? '[' + PX.line.lv + '] ' : '') + PX.line.msg;
		const d = PX.line.t ? new Date(PX.line.t.replace(' ', 'T')) : null;
		if (d && !isNaN(d)) tm = d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
	}
	el.innerHTML = `<i class="tag ${tag[0]}">${tag[1]}</i><span class="txt">${esc(txt)}</span>${tm ? `<span class="tm">${tm}</span>` : ''}`;
	el.title = txt;
}
function pxRender(running, mode, live) {
	PX.running = !!running; PX.mode = mode; PX.live = !!live;
	if (running && (mode === 'rule' || mode === 'global')) store.set('rp_lastmode', mode);
	const on = !!running && !!mode && mode !== 'direct';
	$('pxSw').checked = on;
	$('pxSw').disabled = !live;
	$('pxRow').className = 'pxrow ' + (live ? (on ? 'on' : 'off') : '');
	$('pxTitle').textContent = !live ? '代理（状态未知）' : on ? '代理已开启' : '代理已关闭';
	pxLogRender();
	$('pxSub').textContent = !live ? '无法连接路由器 暂时不能切换'
		: !running ? (pxAct()?.name || 'OpenClash') + ' 未运行 · 所有流量直连'
		: mode === 'rule' ? '规则模式 · 国内直连 海外走代理'
		: mode === 'global' ? '全局模式 · 所有流量走代理'
		: '直连模式 · 所有流量都不走代理';
}
$('pxSw').onchange = async () => {
	const want = $('pxSw').checked, a = pxAct();
	if (a && a.kind === 'other') return pxToggleOther(a, want);
	pxRender(PX.running, PX.mode, PX.live); // 先恢复原样，成功后再更新
	const row = $('pxRow');
	row.classList.add('busy');
	try {
		if (!want) {
			pxNote('正在切换到直连模式…', 15000, true);
			await P('set_mode', { mode: 'direct' });
			applyMode('direct');
			toast('代理已关闭 所有流量直连');
		} else if (!PX.running) {
			const nm = a ? a.name : 'OpenClash';
			if (!(await confirmBox('开启代理', nm + ' 未运行 开启时会启动\n全家断网 10–30 秒', '启动'))) return;
			const m = PX.mode === 'rule' || PX.mode === 'global' ? PX.mode : store.get('rp_lastmode') || 'rule';
			pxNote('正在启动 ' + nm + '…', 20000, true);
			await P('set_mode', { mode: m });
			if (!a || a.id === 'openclash') await P('quick', { action: 'start' }); else await P('px_ctl', { id: a.id, op: 'enable' });
			PX.busy = true; pxLogRender();
			toast(nm + ' 正在启动 需要十几秒');
			setStatus(false, '启动中'); S.state = null; watchJobs();
		} else {
			const m = store.get('rp_lastmode') || 'rule';
			pxNote('正在恢复' + MODE[m] + '模式…', 15000, true);
			await P('set_mode', { mode: m });
			applyMode(m);
			toast('代理已开启 ' + MODE[m] + '模式');
		}
	} catch (e) { PX.note = null; pxLogRender(); handleErr(e); }
	finally { row.classList.remove('busy'); }
};
// PassWall、PassWall2 有总开关；HomeProxy、SSR Plus+ 没有，只能停 / 启动（路由器重启后会自己打开）
async function pxToggleOther(a, want) {
	$('pxSw').checked = !want;
	const sw = a.id === 'passwall' || a.id === 'passwall2';
	if (!(await confirmBox(want ? '开启 ' + a.name : '关闭 ' + a.name, (want ? '启动 ' : '停止 ') + a.name + '\n全家断网十几秒' + (!want && !sw ? '\n' + a.name + ' 没有总开关 当前是临时停止 路由器重启后自动开启\n如需一直关闭 请在原版页面将节点设为「不使用」' : !want ? '\n关闭后所有流量直连 需要代理的网站无法打开' : ''), want ? '开启' : '关闭', !want))) return;
	busy(null, async () => {
		await P('px_ctl', { id: a.id, op: sw ? (want ? 'enable' : 'disable') : (want ? 'start' : 'stop') });
		a.running = want; if (sw) a.enabled = want;
		pxRenderOther(a, PXS, true);
		toast(a.name + (want ? ' 正在启动' : ' 已关闭'));
		setTimeout(() => loadHome(true).catch(() => {}), 12000);
	});
}
function pxRenderOther(a, px, live) {
	const on = !!a.running;
	$('pxSw').checked = on; $('pxSw').disabled = !live;
	$('pxRow').className = 'pxrow ' + (live ? (on ? 'on' : 'off') : '');
	$('pxTitle').textContent = !live ? '代理（状态未知）' : on ? a.name + ' 已开启' : a.name + (a.enabled === false ? ' 已关闭' : ' 未运行');
	$('pxSub').textContent = !live ? '无法连接路由器 暂时不能切换' : on ? '当前节点 ' + (px.curName || '未选择') : a.enabled === false ? '所有流量直连' : '已开启但未运行 请重启插件';
	$('pxLog').innerHTML = '';
	$('pgName').textContent = a.name;
	$('pgCur').textContent = px.curName || '未选择';
	$('pgCnt').textContent = px.count != null ? px.count + ' 个' : '—';
	$('pgSt').innerHTML = on ? '<span class="okc">运行中</span>' : a.enabled === false ? '已关闭' : '<span class="badc">未运行</span>';
}
function renderOv(o, cached) {
	const c = o.clash || {}, w = o.wan, s = o.system || {};
	PX.line = c.line || PX.line; PX.busy = !!c.busy;
	// 「正在启动…」：一旦 OpenClash 开始输出启动步骤，就改显示真实的步骤；启动完了也不再显示
	if (PX.note && PX.note.wait && (c.busy || Date.now() - PX.note.at > 3000)) PX.note = null;
	// 路由器连得上就是在线：代理插件没在跑不等于路由器连不上
	if (!cached) setStatus(true, '在线');
	renderSub(o);
	const a = pxAct(), kind = a ? a.kind : 'none', isOC = !!a && a.id === 'openclash';
	const wanOk = !w || w.up;
	$('pxRow').classList.toggle('hidden', kind === 'none');
	$('modeBox').classList.toggle('hidden', kind !== 'clash');
	$('runBox').classList.toggle('hidden', !isOC);
	// 统一概览：没装代理插件就不显示代理卡片（首屏只有网络状态和网速，占满一行）
	$('pxCard').classList.toggle('hidden', kind === 'none'); lyTwo();
	$('ocHead').classList.toggle('hidden', kind !== 'clash'); $('ocCard').classList.toggle('hidden', kind !== 'clash');
	$('oDash').classList.toggle('hidden', !isOC);
	$$('#ocCard .oconly').forEach((x) => x.classList.toggle('hidden', !isOC));
	$('pgHead').classList.toggle('hidden', kind !== 'other'); $('pgCard').classList.toggle('hidden', kind !== 'other');
	$('qHead').classList.toggle('hidden', !quickShown()); $('qCard').classList.toggle('hidden', !quickShown()); renderQuick($('qGrid'));
	if (a) $('ocName').textContent = a.name;
	const pl = (PXS && PXS.list) || [];
	$('pxPick').classList.toggle('hidden', pl.length < 2);
	if (pl.length >= 2) $('pxPick').innerHTML = `<span>代理插件 <b>${esc(a ? a.name : '未使用')}</b><span class="muted"> · 已安装 ${esc(pl.filter((x) => !a || x.id !== a.id).map((x) => x.name).join('、'))}</span></span><span class="pxpk">切换 ›</span>`;
	if (kind === 'other') {
		pxRenderOther(a, o.px || PXS || {}, !cached);
		$('hHead').textContent = !a.running ? a.name + (a.enabled === false ? ' 已关闭' : ' 未运行') : !wanOk ? '宽带未连接' : '网络一切正常';
		$('hDesc').textContent = a.running ? '当前节点 ' + ((o.px || PXS || {}).curName || '未选择') : '';
	} else if (kind === 'none') {
		$('hHead').textContent = !wanOk ? '宽带未连接' : '网络一切正常';
		$('hDesc').textContent = '';
	} else {
		pxRender(c.running, c.mode, !cached);
		$('hHead').textContent = !c.running ? a.name + ' 未运行' : !wanOk ? '宽带未连接' : '网络一切正常';
		$('hDesc').textContent = !c.running && c.error ? '代理内核未响应 请重启 ' + a.name : '';
	}
	// 代理卡片上的一行：只有开了自定义规则时写一下
	const pd = kind === 'clash' && c.running && c.custom_rules && isOC ? '自定义规则已开启' : ''; // 模式在开关下面、连接数在下面的格子里，这里不重复
	$('pxDesc').textContent = pd; $('pxDesc').classList.toggle('hidden', !pd);
	$$('#modeChips .chip').forEach((b) => b.classList.toggle('on', b.dataset.mode === c.mode));
	S.mode = c.mode;
	$('dockMode').textContent = kind === 'other' ? '节点' : kind === 'clash' && MODE[c.mode] ? MODE[c.mode] + '模式' : '模式';
	const op = $('ocPill'), prun = kind === 'other' ? !!a.running : !!c.running;
	op.textContent = kind === 'none' ? '未安装代理插件' : prun ? a.name + ' 运行中' : a.name + ' 未运行';
	op.className = 'pill ' + (kind === 'none' ? '' : prun ? 'good' : 'red');
	if (o.speed) {
		roll($('hRx'), o.speed.rx, rate); // #130 数字从旧值滚到新值（39-motion.js）
		roll($('hTx'), o.speed.tx, (v) => B(v) + '/s');
		$('hTotal').textContent = `↓${B(o.speed.rx_total)} ↑${B(o.speed.tx_total)}`;
		$('hDev').textContent = o.speed.dev;
	}
	// Clash 在跑：代理内核的连接数（代理连接）；没装插件、PassWall 这类、Clash 没在跑：系统连接数（连接）。用户 11/29 弹窗定标签分开
	const pxc = kind === 'clash' && c.running && c.connections != null;
	// 一万以上写「2.3 万」，十万以上「12 万」：系统连接数常常上万，320 宽的格子放不下五六位数
	const cn = pxc ? c.connections : s.conn;
	roll($('sConn'), cn, (v) => (v >= 10000 ? (v >= 100000 ? Math.round(v / 10000) : Math.round(v / 1000) / 10) + '<small>万</small>' : String(Math.round(v))));
	$('sConnL').textContent = pxc ? '代理连接' : '连接';
	$('sConn').closest('.card').dataset.to = pxc ? 'conn' : 'mon'; // 点这格去哪（#114，39-mon.js）
	// 新接口给真实 CPU 使用率；旧接口只有负载，用负载 ÷ 核数估算
	lowRouter = (s.cpus || 1) <= 1 || (s.mem_total > 0 && s.mem_total <= 268435456);
	const cpu = s.cpu != null ? Math.min(100, Math.round(s.cpu)) : Math.min(100, Math.round((+s.load || 0) / (s.cpus || 1) * 100));
	roll($('sCpu'), cpu, (v) => `${Math.round(v)}<small>%</small>`); bar('sCpuBar', cpu);
	const mem = s.mem_total ? Math.round((s.mem_total - s.mem_avail) / s.mem_total * 100) : 0;
	roll($('sMem'), mem, (v) => `${Math.round(v)}<small>%</small>`); bar('sMemBar', mem);
	roll($('sTemp'), s.temp != null ? Math.round(s.temp) : null, (v) => `${Math.round(v)}<small>°C</small>`);
	const wp = $('wanPill');
	wp.textContent = w ? (w.up ? '已连接' : '未连接') : '未知';
	wp.className = 'pill ' + (w ? (w.up ? 'good' : 'red') : '');
	$('wIp').textContent = w?.ip || '—';
	$('wProto').textContent = PROTO[w?.proto] || w?.proto || '—';
	$('wUp').textContent = w?.uptime ? dur(w.uptime) : '—';
	$('oCfg').textContent = base(c.config) || '—';
	$('oTotal').textContent = c.running ? `↓ ${B(c.download_total)} · ↑ ${B(c.upload_total)}` : '—';
	$('oVer').textContent = c.version || '—';
	$('yModel').textContent = s.model || '—';
	$('yFw').textContent = s.firmware || '—';
	$('yUp').textContent = dur(s.uptime);
}
async function loadHome(quiet) {
	// 概览和 OpenClash 状态同时请求，不再一个等一个
	const doSt = (!quiet || homeTick++ % 6 === 0) && pxOC();
	const stP = doSt ? state(!quiet).catch((e) => e) : null;
	const o = await P('overview');
	store.set('rp_ov', JSON.stringify(o));
	renderOv(o);
	netCheck(false);
	if (doSt && pxOC()) {
		const st = await stP;
		if (st instanceof Error) throw st;
		$('oPlug').textContent = st.plugin || '—';
		$$('#runChips .chip').forEach((b) => b.classList.toggle('on', b.dataset.run === st.cfg.en_mode));
		if (!$$('#runChips .chip').some((b) => b.dataset.run === st.cfg.en_mode) && st.cfg.en_mode) {
			const b = document.createElement('button'); b.className = 'chip on'; b.dataset.run = st.cfg.en_mode; b.textContent = RUNM[st.cfg.en_mode] || st.cfg.en_mode; $('runChips').appendChild(b); bindRun(b);
		}
		P('core_ps').then((r) => ($('oRss').textContent = r.running ? B(r.rss) : '未运行')).catch(() => {});
		const act = (st.files || []).find((f) => f.active);
		const sub = act && act.sub ? (st.subs || []).find((x) => x.name === act.sub) : null;
		if (sub && !quiet) subInfo(sub.sid).then((i) => ($('oSub').innerHTML = i ? subInfoHtml(i, true) : '<span class="muted">服务商未提供</span>')).catch(() => ($('oSub').textContent = '—'));
		else if (!sub) $('oSub').innerHTML = '<span class="muted">当前配置不是订阅</span>';
	}
}
function bar(id, pct) {
	const el = $(id);
	el.className = 'bar' + (pct >= 90 ? ' d' : pct >= 70 ? ' w' : '');
	el.firstElementChild.style.width = pct + '%';
}
async function setMode(m) {
	if (m !== 'rule' && !(await confirmBox('切换为' + MODE[m] + '模式',
		m === 'global' ? '全局模式下所有流量都走代理\n国内网站和 App 可能变慢' : '直连模式下不使用代理\nClaude、GPT 等海外服务无法打开', '切换'))) return false;
	const r = await P('set_mode', { mode: m });
	toast('已切换为' + MODE[m] + '模式' + (r.live ? '' : '（内核未运行 下次启动生效）'));
	applyMode(m);
	return true;
}
const MODE_DO = { rule: '国内直连 海外走代理', global: '所有流量都走代理', direct: '所有流量都不走代理' };
function applyMode(m) {
	pxNote('已切换到' + MODE[m] + '模式 ' + MODE_DO[m]);
	$('dockMode').textContent = MODE[m] + '模式';
	S.mode = m;
	$$('#modeChips .chip').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
	pxRender(PX.running, m, PX.live);
	ncStale();
	netCheckSoon();
}
$$('#modeChips .chip').forEach((b) => (b.onclick = () => busy(null, async () => { if (!b.classList.contains('on')) await setMode(b.dataset.mode); })));
async function setRun(m) {
	if (!(await confirmBox('切换运行模式为「' + (RUNM[m] || m) + '」', '需要重启 OpenClash 全家断网 10–30 秒\nTUN 模式兼容性更好 增强模式更省资源', '切换并重启'))) return;
	await P('run_mode', { mode: m });
	S.state = null;
	$$('#runChips .chip').forEach((b) => b.classList.toggle('on', b.dataset.run === m));
	toast('已切换 OpenClash 正在重启');
	setStatus(false, '重启中');
	watchJobs();
}
function bindRun(b) { b.onclick = () => busy(null, async () => { if (!b.classList.contains('on')) await setRun(b.dataset.run); }); }
$$('#runChips .chip').forEach(bindRun);
async function switchCfgSheet() {
	let st; try { st = await state(true); } catch (e) { return handleErr(e); }
	const files = st.files || [];
	const v = await modal(`<div class="sheethead"><h3>切换配置文件</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		${files.map((f, i) => `<button class="file ${f.active ? 'cur' : ''}" data-v="f${i}"><div><b>${esc(f.name)}</b><span class="muted">${B(f.size)} · ${ts(f.mtime)}${f.sub ? ' · 订阅' : ''}</span></div>${f.active ? '<span class="pill blue">正在使用</span>' : '<span class="muted">›</span>'}</button>`).join('') || '<div class="empty">没有配置文件</div>'}`);
	const f = typeof v === 'string' && /^f\d+$/.test(v) ? files[+v.slice(1)] : null;
	if (!f || f.active) return;
	if (!(await confirmBox('切换配置', `使用「${f.name}」并重启 OpenClash\n断网 10–30 秒`, '切换'))) return;
	busy(null, async () => { await P('cfg_switch', { name: f.name }); toast('已切换 OpenClash 正在重启'); S.state = null; setStatus(false, '重启中'); watchJobs(); });
}
$('oCfgBtn').onclick = () => switchCfgSheet();
// 打开控制面板：把后端地址和密钥直接带在链接里，打开就登录好，不用自己填
function dashUrl(d) {
	const n = d.default_dashboard && d.installed[d.default_dashboard] !== false ? d.default_dashboard : ['metacubexd', 'zashboard', 'yacd', 'dashboard'].find((x) => d.installed[x]);
	if (!n) return null;
	const base = `http://${d.lan_ip}:${d.port}/ui/${n}/`;
	const q = `hostname=${encodeURIComponent(d.lan_ip)}&port=${encodeURIComponent(d.port)}&secret=${encodeURIComponent(d.secret || '')}`;
	return n === 'metacubexd' || n === 'zashboard' ? base + '#/setup?http=1&' + q : n === 'yacd' ? base + '?' + q : base;
}
$('oDash').onclick = () => {
	// 先同步开一个窗口（等路由器回复后再开，会被浏览器当成弹窗拦掉）
	let w = null;
	w = xpWin();
	busy($('oDash'), async () => {
		let url = null, ds = null;
		try { ds = await P('dashboard_state'); url = dashUrl(ds); }
		catch (e) { if (w) w.close(); throw e; }
		if (!url) { if (w) w.close(); return toast('未安装控制面板 请在「插件设置 → 外部控制」中下载', true); }
		// 6.0 第 36 项：在外面（网址不是路由器的 IP / .lan）用远程页面的地址打开
		if (!/^(\d+\.\d+\.\d+\.\d+|\[[0-9a-f:.]+\]|localhost|[a-z0-9-]+|.+\.(lan|local|home|internal|home\.arpa))$/i.test(location.hostname) && ME_ROLE.role !== 'sub') {
			try { const r = await P('xp_open', { port: +ds.port, ui: url.split('/ui/')[1].split('/')[0] }, 40000); if (r && r.url) return xpGo(w, r); }
			catch (e) { if (!/自建版|本地版/.test(e.message)) { if (w) w.close(); throw e; } }
		}
		if (w) { try { w.opener = null; } catch (e) {} w.location.href = url; } else location.href = url; // App 里没开新窗口：就在 App 里打开
		toast('已自动登录控制面板');
	}, false);
};

/* 快捷操作 */
// 按用途分三组；图标统一用线条图标 + iOS 系统色的圆角方块，文字一行放得下（确认框里用完整名称）
const QI = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const QUICK = [
	{ g: 'OpenClash' },
	{ k: 'restart', t: '重启', n: '重启 OpenClash', col: '#0a84ff', i: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>', confirm: '全家断网 10–30 秒' },
	{ k: 'start', t: '启动', n: '启动 OpenClash', col: '#34c759', i: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>' },
	{ k: 'stop', t: '停止', n: '停止 OpenClash', col: '#ff3b30', i: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>', confirm: '停止后不再使用代理\n海外网站和 App 无法打开', danger: true },
	{ k: 'mode', t: '切换模式', col: '#5e5ce6', i: '<path d="M4 7.5h10M18 7.5h2M4 16.5h4M12 16.5h8"/><circle cx="16" cy="7.5" r="2"/><circle cx="10" cy="16.5" r="2"/>' },
	{ g: '清理' },
	{ k: 'close_conns', t: '断开连接', col: '#ff9500', i: '<path d="M9 7.5 7.7 6.2a3.6 3.6 0 0 0-5 5L4 12.5M15 16.5l1.3 1.3a3.6 3.6 0 0 0 5-5L20 11.5"/><path d="M8.5 15.5 15.5 8.5" opacity=".45"/><path d="M4 4l16 16"/>' },
	{ k: 'flush_dns', t: '清空 DNS', n: '清空 DNS 缓存', col: '#30b0c7', i: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z"/>' },
	{ k: 'flush_smart', t: '清空 Smart', n: '清空 Smart 缓存', col: '#af52de', i: '<path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/><path d="M18.5 15.5l.8 1.9 1.7.8-1.7.8-.8 1.9-.8-1.9-1.7-.8 1.7-.8z"/>' },
	{ k: 'reload_firewall', t: '重载防火墙', col: '#ff2d55', i: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>' },
	{ g: '更新' },
	{ k: 'subs', t: '更新订阅', col: '#0a84ff', i: '<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5z"/><path d="M12 10.5v5.5M9.8 13.8 12 16l2.2-2.2"/>' },
	{ k: 'update_geo', t: '更新 GEO', n: '更新 GEO 数据库', col: '#32ade6', i: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', confirm: '在后台更新 GeoIP、GeoSite、ASN 数据库\n有新版本时自动重启 OpenClash 全家断网 10–30 秒' },
	{ k: 'update_chnroute', t: '大陆 IP', n: '更新大陆 IP 白名单', col: '#ff9f0a', i: '<path d="M5 21V4M5 4.5h11l-2.5 3.5L16 11.5H5"/>', confirm: '在后台更新大陆 IP 段\n有新版本时自动重启 OpenClash 全家断网 10–30 秒' },
	{ k: 'one_key_update', t: '一键更新', n: '一键更新插件和内核', col: '#34c759', i: '<circle cx="12" cy="12" r="8.5"/><path d="M12 16.5v-9M8.5 11 12 7.5l3.5 3.5"/>', confirm: '同时更新插件和内核 完成后自动重启\n期间会断网' },
];
/* 6.0 第 80 项：自定义快捷操作——自己选显示哪些、排先后，还能加「打开某一页」（侧边栏任何一项，包括原版页面）。
 * 每台手机各自记（rp_quick），没设过就是默认分组；没权限的页面、用不上的 OpenClash 操作不显示；一键恢复默认 */
function quickCfg() { try { const c = JSON.parse(store.get('rp_quick') || 'null'); return c && Array.isArray(c.items) ? c : null; } catch (e) { return null; } }
// 侧边栏里的一页：名字、图标
function navFind(k) {
	if (k === 'main') return { t: NAV_TOP.t, k, it: NAV_TOP };
	if (k === 'aic') return { t: NAV_AI.t, k, it: NAV_AI };
	for (const g of NAV) for (const it of g.items) {
		const one = (x) => (Array.isArray(x) ? ('k:' + x[0] === k ? { t: x[1], k, path: x[0], it: x } : null) : x.p === k ? { t: x.t, k, it: x } : null);
		const r = one(it); if (r) return r;
		for (const c of it.kids || []) { const r2 = one(c); if (r2) return { ...r2, it: Array.isArray(c) ? c : { ...c, px: c.px || it.px } }; }
	}
	return null;
}
const navOk = (f) => !!f && canPage(f.k) && (Array.isArray(f.it) ? canPerm('net') : pxShow(f.it));
// 现在要显示的（自定义过才有；null = 用默认分组）
function quickItems() {
	const c = quickCfg(); if (!c) return null;
	return c.items.map((k) => {
		if (k.startsWith('p:')) { const f = navFind(k.slice(2)); return navOk(f) ? { page: f.k, t: f.t, f } : null; }
		const q = QUICK.find((x) => x.k === k && !x.g); return q && pxOC() ? q : null;
	}).filter(Boolean);
}
function quickTile(x) {
	if (!x.page) return `<button class="qbtn" data-q="${x.k}" aria-label="${esc(x.n || x.t)}"><i style="--qc:${x.col}">${QI(x.i)}</i><span>${esc(x.t)}</span></button>`;
	const ic = NAV_IC[x.f.path || x.page];
	// 没有专门图标的（多是插件的原版页面）：用一个通用的「页面」图标
	return `<button class="qbtn" data-qp="${esc(x.page)}" aria-label="打开${esc(x.t)}"><i style="--qc:${ic ? ic[1] : '#8e8e93'}">${QI(ic ? ic[0] : '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>')}</i><span>${esc(x.t)}</span></button>`;
}
const quickShown = () => pxOC() || (quickItems() || []).length > 0;
function renderQuick(el, after) {
	const mine = quickItems();
	if (mine) {
		el.innerHTML = mine.length ? mine.map(quickTile).join('') : '<div class="qgh">暂无快捷操作</div>';
		el.onclick = (e) => { const b = e.target.closest('[data-q],[data-qp]'); if (!b) return; if (after) after(); if (b.dataset.qp) go(b.dataset.qp, 'menu'); else runQuick(b.dataset.q, b); };
		return;
	}
	el.innerHTML = QUICK.map((q) => (q.g ? `<div class="qgh">${esc(q.g)}</div>` : `<button class="qbtn" data-q="${q.k}" aria-label="${esc(q.n || q.t)}"><i style="--qc:${q.col}">${QI(q.i)}</i><span>${esc(q.t)}</span></button>`)).join('');
	el.onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) { if (after) after(); runQuick(b.dataset.q, b); } };
}
async function runQuick(k, btn) {
	const q = QUICK.find((x) => x.k === k) || {};
	if (k === 'subs') return updateSubs(btn);
	if (k === 'mode') return modeSheet();
	if (k === 'close_conns') return closeAll(btn);
	if (q.confirm && !(await confirmBox(q.n || q.t, q.confirm, q.t, q.danger))) return;
	await busy(btn, async () => {
		const r = await P('quick', { action: k });
		toast(r.msg || '已完成');
		if (['restart', 'start', 'stop'].includes(k)) { setStatus(false, '处理中'); S.state = null; }
		if (['restart', 'start', 'stop', 'update_geo', 'update_chnroute', 'one_key_update', 'update_core', 'update_plugin'].includes(k)) watchJobs();
	}, false);
}
renderQuick($('qGrid'));
$('qEdit').onclick = () => quickEdit();
async function updateSubs(btn) {
	if (!pxOC()) return subxUpdate(btn);
	const st = await state();
	const subs = (st.subs || []).filter((s) => s.enabled !== '0');
	if (!subs.length) return toast('暂无订阅 请在「订阅」页添加', true);
	if (!(await confirmBox('更新全部订阅', `将更新 ${subs.length} 个订阅 ${subs.map((s) => s.name).join('、')}\n更新正在使用的配置后 OpenClash 自动重启\n断网 10–30 秒`, '开始更新'))) return;
	await subUpdate(subs, {}, btn, '订阅开始在后台更新', '订阅已更新');
}
async function closeAll(btn) {
	if (!(await confirmBox('断开全部连接', '所有 App 会按当前规则和节点重新连接\n正在下载的内容可能中断', '断开'))) return;
	await busy(btn, async () => { await tool('close_connections', {}); toast('已断开全部连接'); if (page === 'conn') refresh(true); }, false);
}
$('cnCloseAll').onclick = (e) => closeAll(e.currentTarget);
async function modeSheet() {
	// 12/02 点进去先弹出：先用手里有的（S.state、S.mode），没有的那一排先点不了，读到了再标上现在用的
	const st0 = S.state && Date.now() - S.stateAt <= 30000 ? S.state : null, st = st0;
	let cur = S.mode;
	modal(`<div class="sheethead"><h3>切换模式</h3><button class="btn sm" data-v="close">完成</button></div>
		<div class="muted" style="font-weight:600">代理模式（立即生效）</div>
		<div class="chips wrapc" data-m>${Object.keys(MODE).map((m) => `<button class="chip ${m === cur ? 'on' : ''}" data-mode="${m}">${MODE[m]}</button>`).join('')}</div>
		<div class="muted" style="font-weight:600;margin-top:16px">运行模式（需要重启）</div>
		<div class="chips wrapc" data-r>${['fake-ip', 'fake-ip-tun', 'fake-ip-mix'].map((m) => `<button class="chip ${st && st.cfg.en_mode === m ? 'on' : ''}" data-run="${m}">${RUNM[m]}</button>`).join('')}</div>
		<div class="notice" style="margin-top:14px">规则 按规则分流（推荐）<br>全局 全部走代理<br>直连 全部不走代理</div>`,
	(m) => {
		const mark = (sel, k, v) => $$(sel, m).forEach((x) => { x.classList.toggle('on', x.dataset[k] === v); x.disabled = false; });
		if (!st0) { $$('[data-run]', m).forEach((x) => (x.disabled = true)); state().then((s2) => m.isConnected && mark('[data-run]', 'run', s2.cfg.en_mode)).catch(() => $$('[data-run]', m).forEach((x) => (x.disabled = false))); }
		if (!cur) { $$('[data-mode]', m).forEach((x) => (x.disabled = true)); P('overview').then((o) => m.isConnected && mark('[data-mode]', 'mode', o.clash?.mode)).catch(() => $$('[data-mode]', m).forEach((x) => (x.disabled = false))); }
		$$('[data-mode]', m).forEach((b) => (b.onclick = () => busy(null, async () => { if (b.classList.contains('on')) return; if (await setMode(b.dataset.mode)) $$('[data-mode]', m).forEach((x) => x.classList.toggle('on', x === b)); })));
		$$('[data-run]', m).forEach((b) => (b.onclick = () => busy(null, async () => { if (b.classList.contains('on')) return; await setRun(b.dataset.run); $$('[data-run]', m).forEach((x) => x.classList.toggle('on', x === b)); })));
	});
}

/* IP / 网站 / 解锁 / 诊断 */
/* ---------- 网络检测：出口 IP、网站访问、流媒体 / AI 解锁（打开概览自动检测，之后定时刷新） ---------- */
// 图标：统一的字母方块（不用各家商标），视频类暖色、AI 类冷色、网站按地区区分
const SITE = [
	{ key: 'baidu', t: '百度', ic: '百', bg: 'linear-gradient(135deg,#5b8def,#3a63d8)' },
	{ key: 'taobao', t: '淘宝', ic: '淘', bg: 'linear-gradient(135deg,#ff9a4d,#ff6a2b)' },
	{ key: 'google', t: 'Google', ic: 'G', bg: 'linear-gradient(135deg,#4fb3ff,#2d7cf6)' },
	{ key: 'github', t: 'GitHub', ic: 'GH', bg: 'linear-gradient(135deg,#5d6470,#2f343c)' },
	{ key: 'youtube', t: 'YouTube', ic: 'Y', bg: 'linear-gradient(135deg,#ff8a7a,#f0566a)' },
	{ key: 'claude', t: 'Claude', ic: 'C', bg: 'linear-gradient(135deg,#e7a37c,#c9774f)' },
];
const UNL = [
	{ key: 'netflix', t: 'Netflix', ic: 'N', bg: 'linear-gradient(135deg,#ff8a7a,#e8505b)' },
	{ key: 'disney', t: 'Disney+', ic: 'D+', bg: 'linear-gradient(135deg,#6f8cff,#4257d6)' },
	{ key: 'ytb', t: 'YouTube', ic: 'Y', bg: 'linear-gradient(135deg,#ffb36b,#ff7a45)' },
	{ key: 'openai', t: 'ChatGPT', ic: 'AI', bg: 'linear-gradient(135deg,#4fd1a5,#1fa37a)' },
	{ key: 'claude', t: 'Claude', ic: 'C', bg: 'linear-gradient(135deg,#e7a37c,#c9774f)' },
	{ key: 'gemini', t: 'Gemini', ic: 'G', bg: 'linear-gradient(135deg,#9a8cff,#6a5cf0)' },
];
// at：结果是什么时候测的（按路由器回的 age 算）；ask：上次问路由器、它说不用测的时间；err：超时或出错；unlNone：路由器没有 OpenClash 的检测脚本
const NC = { ip: null, site: null, unl: null, at: {}, run: {}, ask: {}, err: {}, unlNone: false };
try { Object.assign(NC, JSON.parse(store.get('rp_net') || '{}'), { run: {}, ask: {}, err: {} }); } catch (e) {}
const tileHtml = (x, st, cls) => `<div class="tile"><span class="ic" style="background:${x.bg}">${esc(x.ic)}</span><span class="nm">${esc(x.t)}</span><span class="st ${cls || ''}">${st}</span></div>`;
function ipRender() {
	const r = NC.ip, el = $('ipList');
	if (!r) { el.innerHTML = '<div class="muted" style="grid-column:1/-1;font-size:13px"><span class="spin">↻</span> 正在查询…</div>'; return; }
	const rows = [];
	if (r.domestic) rows.push(['国内', 'cn', r.domestic]);
	// 同一个 IP 只显示一行；ip-api 的中文归属地和「机房 / 家庭宽带」合并到那一行
	const byIp = new Map();
	(r.overseas || []).forEach((x) => { const o = byIp.get(x.ip); if (!o) byIp.set(x.ip, { ...x }); else { if (x.kind) o.kind = x.kind; if (x.src === 'ip-api' && x.geo) o.geo = x.geo; } });
	byIp.forEach((x) => rows.push(['海外', '', x]));
	if ('v6' in r) rows.push(['IPv6', 'v6', r.v6 ? { ip: r.v6, geo: '有 IPv6' } : { ip: '无 IPv6', geo: '路由器当前无法使用 IPv6', none: true }]);
	el.innerHTML = rows.length ? rows.map(([k, c, x]) => `<span class="tg ${c}">${k}</span><span style="min-width:0"><b${x.none ? ' class="muted"' : ''}>${esc(x.ip)}</b><small>${x.kind ? `<i class="ipk${x.kind === '机房 IP' ? ' dc' : ''}">${esc(x.kind)}</i>` : ''}${esc((x.geo || '').replace(/\s+/g, ' ').trim() || x.src)}</small></span>`).join('')
		: '<div class="muted" style="grid-column:1/-1;font-size:13px">未查到 请检查网络</div>';
}
function siteRender() {
	const m = {};
	(NC.site?.sites || []).forEach((x) => (m[x.key] = x));
	$('siteTiles').innerHTML = SITE.map((x) => {
		const r = m[x.key];
		if (!r) return tileHtml(x, NC.site ? '—' : '检测中…');
		if (!r.ok) return tileHtml(x, '无法打开', 't-bad');
		return tileHtml(x, r.ms + ' ms', r.ms < 400 ? 't-ok' : r.ms < 1200 ? 't-wa' : 't-bad');
	}).join('');
}
function unlRender() {
	const m = {};
	(NC.unl?.results || []).forEach((x) => (m[x.key] = x));
	$('unlTiles').innerHTML = UNL.map((x) => {
		const r = m[x.key];
		if (!r) return tileHtml(x, NC.unl ? '—' : '检测中…');
		if (+r.st === 2) return tileHtml(x, '解锁' + (r.region ? ' · ' + esc(r.region) : ''), 't-ok');
		if (+r.st === 1) return tileHtml(x, x.key === 'netflix' ? '仅自制剧' : '未解锁', 't-wa');
		return tileHtml(x, '检测失败', 't-bad');
	}).join('');
	const nodes = [...new Set((NC.unl?.results || []).map((x) => x.node).filter(Boolean))];
	$('unlNode').textContent = nodes.length === 1 ? nodes[0] : nodes.length ? nodes.length + ' 个节点' : '';
}
function ncAgo() {
	const t = Math.max(NC.at.ip || 0, NC.at.site || 0);
	const busyNow = Object.values(NC.run).some(Boolean);
	$('ncLive').classList.toggle('off', !t || document.hidden);
	$('ncAgo').textContent = busyNow ? '检测中' : !t ? '实时' : Date.now() - t < 15e3 ? '刚刚' : Date.now() - t < 3600e3 ? Math.round((Date.now() - t) / 60e3) ? Math.round((Date.now() - t) / 60e3) + ' 分钟前' : Math.round((Date.now() - t) / 1e3) + ' 秒前' : '较早';
}
/* 6.2 第 2 项（用户 12/03）：几台手机共用路由器上的一份检测结果。一个 netcheck 请求马上拿到上次的结果和测了多久，
 * 过期的路由器在后台测（几台手机只跑一份），这边每 2.5 秒问一次好了没，好了换上新的（39-motion 的过渡）。
 * 出口 IP、网站 1 分钟，流媒体 5 分钟；换节点、切模式路由器那边自己作废；没在用 OpenClash 不显示流媒体 */
const NC_JOB = {
	ip: { box: 'ncIp', every: 60e3, render: ipRender },
	site: { box: 'ncSite', every: 60e3, render: siteRender },
	unl: { box: 'ncUnl', every: 300e3, render: unlRender },
};
const ncUnlOn = () => pxOC() && !NC.unlNone;
const ncShow = () => $('ncUnl').classList.toggle('hidden', !ncUnlOn());
// 卡片底下：超时、出错写一行，加「重试」
function ncNote(k) {
	const el = document.querySelector(`.ncnote[data-nn="${k}"]`), e = !NC.run[k] && NC.err[k];
	const h = e ? `<span>${e === 'timeout' ? '检测超时' : '检测失败'}</span><button class="btn sm" data-ncre="${k}">重试</button>` : '';
	if (!el || el.innerHTML === h) return;
	// 多出、收起这一行时卡片高度平滑变（下面的卡片跟着慢慢移），字淡入 / 先淡出再收（39-motion 的 mxHeight）
	const card = el.parentElement, set = (v) => { const h0 = card.offsetHeight; MX.off++; el.innerHTML = v; MX.off--; if (!RM()) mxHeight(card, h0, card.offsetHeight); };
	if (RM() || !el.animate) { MX.off++; el.innerHTML = h; MX.off--; return; }
	if (!h) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).onfinish = function () { this.cancel(); if (!NC.err[k] || NC.run[k]) set(''); }; return; }
	set(h);
	el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: 80, easing: MXE, fill: 'backwards' });
}
const ncSave = () => store.set('rp_net', JSON.stringify({ ip: NC.ip, site: NC.site, unl: NC.unl, at: NC.at, unlNone: NC.unlNone }));
let ncPoll = 0, ncT0 = 0;
async function ncAsk(jobs, force) {
	jobs = jobs.filter((k) => k !== 'unl' || ncUnlOn());
	if (!jobs.length) return;
	clearTimeout(ncPoll); ncPoll = 0;
	jobs.forEach((k) => { NC.run[k] = true; $(NC_JOB[k].box).classList.add('busyc'); });
	ncAgo();
	let r = null;
	try { r = await P('netcheck', { jobs, force: !!force, services: UNL.map((x) => x.key) }, 20000); }
	catch (e) { jobs.forEach((k) => { NC.run[k] = false; NC.err[k] = e.message || 'err'; NC.ask[k] = Date.now(); }); }
	const more = [];
	if (r) for (const k of jobs) {
		const x = r[k] || {};
		NC.run[k] = !!x.run;
		if (k === 'unl') NC.unlNone = !!x.none;
		if (x.deny) NC.unl = { results: [] };
		if (x.res) { NC[k] = x.res; NC.at[k] = Date.now() - (+x.age || 0) * 1000; }
		NC.err[k] = x.err || null;
		if (x.run) more.push(k); else NC.ask[k] = Date.now();
	}
	ncSave();
	// 等太久（路由器那边 60 / 120 秒会算超时，这边多给 10 秒）：不再问，写超时
	if (more.length && !ncT0) ncT0 = Date.now();
	if (more.length && Date.now() - ncT0 > 130e3) { more.forEach((k) => { NC.run[k] = false; NC.err[k] = 'timeout'; NC.ask[k] = Date.now(); }); more.length = 0; }
	if (!more.length) ncT0 = 0;
	for (const k of jobs) { $(NC_JOB[k].box).classList.toggle('busyc', !!NC.run[k]); NC_JOB[k].render(); ncNote(k); }
	ncShow(); ncAgo();
	if (more.length) ncPoll = setTimeout(() => { ncPoll = 0; if (lyOn('nc') && !document.hidden) ncAsk(more); else more.forEach((k) => { NC.run[k] = false; $(NC_JOB[k].box).classList.remove('busyc'); }); }, 2500);
}
let ncSoon = 0;
// 路由走法变了（切节点、改模式）：这边下次马上去问（路由器那边已经作废，会重测）
const ncStale = () => { NC.ask = {}; };
// force：马上全部重测（点刷新、改模式后）；否则只问到点的（正在测的由轮询接着问）
function netCheck(force) {
	if (!lyOn('nc') || document.hidden) return; // 6.7 藏起来了就不测
	ncShow();
	if (!force && ncSoon) return; // 已经约好马上全部重测（刚改了模式），定时刷新就别抢先测一遍
	const due = Object.keys(NC_JOB).filter((k) => force ? true : !NC.run[k] && Date.now() - (NC.ask[k] || 0) > NC_JOB[k].every);
	ncAsk(due, force);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ncre]'); if (b) ncAsk([b.dataset.ncre], true); });
const netCheckSoon = (ms) => { clearTimeout(ncSoon); ncSoon = setTimeout(() => { ncSoon = 0; netCheck(true); }, ms || 2500); };
ipRender(); siteRender(); unlRender(); ncShow(); ncAgo();
$('ncBtn').onclick = () => netCheck(true);
// 底部快捷栏「IP 检查」用的弹窗
async function checkIp(btn, box) {
	box.innerHTML = '<div class="empty"><span class="spin">↻</span> 正在查询…</div>';
	await busy(btn, async () => {
		NC.ip = await P('myip', {}, 40000); NC.at.ip = Date.now(); ipRender(); ncAgo();
		box.innerHTML = `<div class="ipl" style="padding:6px 2px">${$('ipList').innerHTML}</div><a class="btn" style="margin-top:12px;width:100%" href="https://ipcheck.ing/" target="_blank" rel="noopener">用 IPCheck.ing 完整检测 ↗</a><p class="muted" style="font-size:12px;margin:6px 0 0">完整检测测试的是手机当前的网络<br>连接家里 Wi-Fi 时就是家里的网络</p>`;
	}, false);
}
async function diagSheet(type) {
	const isDns = type === 'dns';
	const addr = await promptBox(isDns ? 'DNS 诊断' : '连接诊断', isDns ? '输入域名 如 www.google.com' : '输入域名或 IP 如 claude.ai');
	if (!addr) return;
	toast('诊断中…');
	try { const r = await P('diag', { type, addr }, 60000); toastHide(); textBox((isDns ? 'DNS 诊断 ' : '连接诊断 ') + addr, r.text); } catch (e) { handleErr(e); }
}

/* 底部快捷栏
   6.0（用户 11/26）：没装代理插件的路由器，代理那三个（重启插件、更新订阅、模式）换成通用的：设备、实时监控、网络诊断 */
function dockDraw() {
	const px = !!pxAct();
	for (const b of $$('#dock [data-d]')) {
		const d = b.dataset.d, gen = d === 'dev' || d === 'mon' || d === 'ndiag';
		b.classList.toggle('hidden', d === 'ip' || d === 'quick' ? false : px ? gen : !gen);
	}
}
dockDraw();
/* 底部快捷栏 */
$('dock').onclick = async (e) => {
	const b = e.target.closest('[data-d]'); if (!b) return;
	const d = b.dataset.d;
	if (d === 'dev' || d === 'mon' || d === 'ndiag') return go(d, 'menu');
	const a = pxAct();
	if (d === 'restart') {
		if (!a) return toast('路由器未安装代理插件');
		if (!pxOC()) return busy(null, pxRestart);
		if (!(await confirmBox('重启 OpenClash', '全家断网 10–30 秒 面板会短暂无法连接', '重启'))) return;
		b.classList.add('run');
		try { await P('quick', { action: 'restart' }); toast('OpenClash 正在重启'); setStatus(false, '重启中'); S.state = null; watchJobs(); } catch (x) { handleErr(x); }
		setTimeout(() => b.classList.remove('run'), 20000);
	}
	if (d === 'subs') updateSubs(null);
	if (d === 'mode') { if (a && a.kind === 'other') pxNodeSheet(); else if (a) modeSheet(); else toast('路由器未安装代理插件'); }
	if (d === 'ip') modal(`<div class="sheethead"><h3>IP 检查</h3><div class="actions" style="flex-wrap:nowrap"><button class="btn sm blue" data-re>重新检查</button><button class="btn sm lqx" data-v="close">关闭</button></div></div><div data-box></div>`,
		(m) => { const box = m.querySelector('[data-box]'), re = m.querySelector('[data-re]'); re.onclick = () => checkIp(re, box); checkIp(re, box); });
	if (d === 'quick') modal(`<div class="sheethead"><h3>快捷操作</h3><div class="actions" style="flex-wrap:nowrap"><button class="btn sm" data-qedit>编辑</button><button class="btn sm lqx" data-v="close">关闭</button></div></div>${quickShown() ? '<div class="qgrid" data-g></div>' : `<p class="muted" style="font-size:13px">${a ? esc(a.name) + ' 的设置在「概览」和原版页面中' : '路由器未安装代理插件'}</p>`}
		<div class="btngrid" style="margin-bottom:0"><button class="btn blue" data-x="conn">连接诊断</button><button class="btn blue" data-x="dns">DNS 诊断</button></div>
		<div data-qn></div>`,
		(m, close) => { m.dataset.hold = '1'; if (m.querySelector('[data-g]')) renderQuick(m.querySelector('[data-g]'), () => close()); m.querySelector('[data-qedit]').onclick = () => { close(); quickEdit(); }; $$('[data-x]', m).forEach((x) => (x.onclick = () => { close(); diagSheet(x.dataset.x); })); quickNodes(m.querySelector('[data-qn]'), close); });
};


/* ---------- 6.0 第 79 项：快捷操作里换节点 ----------
 * 7.1.1：快捷操作最下面只有一行「切换节点」写着当前节点，点了弹出节点列表（没测过的先测，测不通先问）。
 * 能自己选看哪个策略组，点星号把常用节点放到最前面（每台手机各自记）。手动换过的 10 分钟内节点自动切换不会把它换走。
 * 家人没有「切换节点」权限就不显示；不是 OpenClash / Nikki 的说清楚怎么换。 */
const QN = { g: null, groups: [] };
const qnFav = () => { try { return JSON.parse(store.get('rp_qfav') || '{}') || {}; } catch (e) { return {}; } };
async function quickNodes(box, close) {
	if (!box || !canPerm('node')) return;
	const a = pxAct();
	if (!a) return;
	if (a.kind === 'other') { box.innerHTML = `<button class="lqrow qnow" data-qo><i>${mIc(LQ_IC.node)}</i><span>切换节点</span><em class="ell">${esc(a.name)}</em></button>`; box.querySelector('[data-qo]').onclick = () => { close(); pxNodeSheet(); }; return; }
	if (a.kind !== 'clash') { box.innerHTML = `<div class="sectitle"><b>切换节点</b></div><p class="muted" style="font-size:13px;margin:0">${esc(a.name)} 的节点请在原版页面中切换</p>`; return; }
	// 一行：写着当前节点，点了弹出 nodeSheet
	const draw = (now, why) => { box.innerHTML = `<button class="lqrow qnow" data-qo${why ? ' disabled' : ''}><i>${mIc(LQ_IC.node)}</i><span>切换节点</span><em class="ell" data-qnow>${esc(now)}</em></button>${why ? `<p class="muted" style="font-size:13px;margin:8px 2px 0">${esc(why)}</p>` : ''}`; };
	draw(QN.g && QN.g.now ? QN.g.now : '…');
	const go = async () => { if (!QN.g) await ndLoad(); if (!QN.g) throw new Error('没有可手动切换的策略组 请确认 OpenClash 正在运行'); nodeSheet(); };
	box.onclick = (e) => { if (e.target.closest('[data-qo]')) go().catch(handleErr); };
	try { await ndLoad(); if (box.isConnected) { if (QN.g) lqTxt(box.querySelector('[data-qnow]'), QN.g.now || '—'); else draw('', '没有可手动切换的策略组 请确认 OpenClash 正在运行'); } } catch (e) { if (box.isConnected) draw('', e.message); }
}
/* 切换节点（7.1.1 第 36 项）：快捷里只留一行，点了弹出这张（用户 12/26 定）。每行：地区、名字、延迟、信号格，正在用的画勾，星标的排前面 */
const ND_RG = [['港', /🇭🇰|香港|港|hong ?kong|\bHKG?\b/i], ['台', /🇹🇼|台湾|台灣|台北|taiwan|\bTWN?\b/i], ['日', /🇯🇵|日本|东京|東京|大阪|japan|tokyo|osaka|\bJPN?\b/i], ['新', /🇸🇬|新加坡|狮城|singapore|\bSGP?\b/i], ['韩', /🇰🇷|韩国|韓國|首尔|korea|seoul|\bKRO?R?\b/i], ['美', /🇺🇸|美国|美國|洛杉矶|圣何塞|西雅图|纽约|united ?states|america|los ?angeles|\bUSA?\b/i], ['英', /🇬🇧|英国|英國|伦敦|london|britain|\b(?:UK|GB)\b/i], ['德', /🇩🇪|德国|德國|法兰克福|germany|frankfurt|\bDE\b/i], ['法', /🇫🇷|法国|法國|巴黎|france|paris|\bFR\b/i], ['荷', /🇳🇱|荷兰|荷蘭|阿姆斯特丹|netherlands|\bNL\b/i], ['加', /🇨🇦|加拿大|canada|\bCA\b/i], ['澳', /🇦🇺|澳大利亚|澳洲|悉尼|australia|sydney|\bAU\b/i], ['俄', /🇷🇺|俄罗斯|俄羅斯|莫斯科|russia|\bRU\b/i], ['印', /🇮🇳|印度(?!尼)|孟买|india|\bIN\b/i], ['土', /🇹🇷|土耳其|turkey|\bTR\b/i], ['马', /🇲🇾|马来西亚|malaysia|\bMY\b/i], ['泰', /🇹🇭|泰国|曼谷|thailand|\bTH\b/i], ['越', /🇻🇳|越南|vietnam|\bVN\b/i], ['菲', /🇵🇭|菲律宾|philippines|\bPH\b/i], ['澳', /🇲🇴|澳门|macao|macau|\bMO\b/i]];
const ndRg = (n) => { const s = String(n).replace(/_/g, ' '), r = ND_RG.find((x) => x[1].test(s)); if (r) return r[0]; const c = /[A-Za-z0-9\u4e00-\u9fff]/.exec(s); return c ? c[0].toUpperCase() : '·'; };
const ndBar = (d) => `<span class="lqbar${d > 150 ? ' y' : ''}" aria-hidden="true">${[1e9, 80, 60].map((q, i) => `<u${d > 0 && d < q && !(i && d > 150) ? ' class="a"' : ''}></u>`).join('')}</span>`, qnMs = (d) => (d == null ? '未测' : d === 0 ? '超时' : d + ' ms');
const ndLoad = async () => { QN.groups = ((await P('groups')).groups || []).filter((x) => x.type === 'Selector' && x.nodes.some((n) => !n.group)); const w = QN.g ? QN.g.name : store.get('rp_qgrp') || (ASW.st && ASW.st.group); QN.g = QN.groups.find((x) => x.name === w) || QN.groups[0]; return QN.g; };
function ndSorted(g) { const fav = qnFav()[g.name] || [], ns = g.nodes.filter((n) => !n.group); return [fav, [...fav.map((f) => ns.find((n) => n.name === f)).filter(Boolean), ...ns.filter((n) => !fav.includes(n.name))]]; }
function nodeSheet() {
	const g0 = QN.g; if (!g0) return;
	return lqSheet({
		ic: LQ_IC.node, t: '切换节点', sub: '正在使用 ' + (g0.now || '—'), body: `<div class="lqndt">${QN.groups.length > 1 ? `<button class="lqrow" data-qg><span>策略组</span><em class="ell">${esc(g0.name)}</em></button>` : ''}<button class="btn sm" data-qt>测速</button></div><div class="lqnd" role="listbox" aria-label="节点"></div>`,
		on(el, done, m) {
			const L = el.querySelector('.lqnd'), tb = el.querySelector('[data-qt]'); let sw = false;
			const row = (n, g, fav) => `<div class="lqnr${n.name === g.now ? ' sel' : ''}" data-r="${esc(n.name)}"><button class="lqnn" data-qn="${esc(n.name)}" role="option" aria-selected="${n.name === g.now}"><i class="nb">${esc(ndRg(n.name))}</i><b class="ell">${esc(n.name)}</b><em>${qnMs(n.delay)}</em>${ndBar(n.delay)}${mIc(LQ_IC.ck).replace('<svg', '<svg class="ck"')}</button><button class="qnstar${fav.includes(n.name) ? ' on' : ''}" data-qs="${esc(n.name)}" aria-label="${fav.includes(n.name) ? '取消常用' : '设为常用'}">${fav.includes(n.name) ? '★' : '☆'}</button></div>`;
			const draw = () => { const g = QN.g, [fav, l] = ndSorted(g); L.innerHTML = l.map((n) => row(n, g, fav)).join(''); lqTxt(el.querySelector('[data-lqs]'), '正在使用 ' + (g.now || '—')); const e = el.querySelector('[data-qg] em'); if (e) lqTxt(e, g.name); };
			// 露半行：看得出还能滑
			const fit = () => { const n = L.children.length, h = L.firstElementChild ? L.firstElementChild.offsetHeight || 50 : 50, x = Math.min(n * h, innerHeight < 500 ? innerHeight - 186 : innerHeight * .7 - 150, 424); L.style.maxHeight = (x < n * h - 1 ? Math.max(1.5, Math.floor(x / h - .5) + .5) * h : n * h) + 'px'; };
			draw(); fit(); const s = L.querySelector('.sel'); if (s && s.offsetTop > L.clientHeight - 60) L.scrollTop = s.offsetTop - L.clientHeight / 2;
			const re = async () => { const y = L.scrollTop; await ndLoad(); draw(); L.scrollTop = y; };
			(async () => { if (await pxAutoTest([QN.g], tb) && el.isConnected) await re().catch(() => {}); })();
			el.addEventListener('click', async (e) => {
				const gb = e.target.closest('[data-qg]'), sb = e.target.closest('[data-qs]'), nb = e.target.closest('[data-qn]'), g = QN.g;
				if (e.target.closest('[data-qt]')) return busy(tb, async () => { await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await re(); }, '测速中');
				if (gb) {
					const v = await moreSheet({ t: '选择策略组' }, [{ items: QN.groups.map((x) => ({ v: x.name, ic: x.name === g.name ? LQ_IC.ck : '<circle cx="12" cy="12" r="8.5"/>', t: x.name, sub: '正在使用 ' + (x.now || '—') })) }]);
					if (v && v !== 'close') { QN.g = QN.groups.find((x) => x.name === v) || QN.g; store.set('rp_qgrp', QN.g.name); draw(); fit(); L.scrollTop = 0; if (await pxAutoTest([QN.g], tb) && el.isConnected) await re().catch(() => {}); } return;
				}
				if (sb) {
					const f = qnFav(), l = f[g.name] || [], n = sb.dataset.qs; f[g.name] = l.includes(n) ? l.filter((x) => x !== n) : [...l, n];
					const fl = flipRows(L, '.lqnr', (r) => r.dataset.r); store.set('rp_qfav', JSON.stringify(f)); draw(); fl(L); if (!l.includes(n)) starPop([...L.querySelectorAll('[data-qs]')].find((x) => x.dataset.qs === n)); return;
				}
				if (!nb || sw) return; const n = g.nodes.find((x) => x.name === nb.dataset.qn); if (!n) return; if (n.name === g.now) return done();
				sw = true; const pick = (nm) => $$('.lqnr', L).forEach((x) => x.classList.toggle('sel', x.dataset.r === nm)); pick(n.name); lqBuzz(6);
				try {
					if (!(n.delay > 0)) { toast('正在测试节点…'); const c = await P('node_check', { node: n.name }, 20000).catch(() => ({ ok: false })); if (c.ok) n.delay = c.delay; else if (!(await confirmBox('节点无法连接', `「${n.name}」无法连接\n切换后海外网站无法打开 连接家里 Wi-Fi 时面板也可能无法打开`, '仍然切换', true))) { pick(g.now); toastHide(); return; } }
					toast('正在切换…'); await tool('switch_proxy', { group: g.name, node: n.name }); g.now = n.name; ncStale(); $$('[data-qnow]').forEach((x) => lqTxt(x, n.name)); toast(`已切换到 ${n.name}` + (ASW.st && ASW.st.enabled ? ' 10 分钟内不会自动切换' : '')); if (el.isConnected) done();
				} catch (er) { pick(g.now); toast(er.message || '切换失败', true); } finally { sw = false; }
			});
		}
	}, { from: null });
}

function quickEdit(onDone) {
	const cur = () => { const c = quickCfg(); return c ? c.items.slice() : QUICK.filter((x) => !x.g).map((x) => x.k); };
	const save = (items) => { store.set('rp_quick', JSON.stringify({ items })); renderQuick($('qGrid')); $('qHead').classList.toggle('hidden', !quickShown()); $('qCard').classList.toggle('hidden', !quickShown()); if (onDone) onDone(); };
	const label = (k) => {
		if (k.startsWith('p:')) { const f = navFind(k.slice(2)); return f && navOk(f) ? { t: '打开「' + f.t + '」', x: { page: f.k, t: f.t, f } } : null; }
		const q = QUICK.find((x) => x.k === k && !x.g); return q && pxOC() ? { t: q.n || q.t, x: q } : null;
	};
	const ico = (x) => quickTile(x).replace(/^<button[^>]*>/, '').replace(/<span>[^<]*<\/span><\/button>$/, '');
	const html = () => {
		const items = cur(), shown = items.map((k) => [k, label(k)]).filter(([, l]) => l);
		const more = QUICK.filter((x) => !x.g && pxOC() && !items.includes(x.k));
		return `<div class="sheethead"><h3>编辑快捷操作</h3><button class="btn sm" data-v="close">完成</button></div>
		<div class="sectitle" style="margin-top:4px"><b>已显示</b><span class="pill">${shown.length} 个</span></div>
		<div class="mlist qe">${shown.map(([k, l], i) => `<div class="qerow"><span class="qeic">${ico(l.x)}</span><b>${esc(l.t)}</b><button class="btn sm" data-qu="${i}" aria-label="往前"${i ? '' : ' disabled'}>↑</button><button class="btn sm" data-qd="${i}" aria-label="往后"${i < shown.length - 1 ? '' : ' disabled'}>↓</button><button class="btn sm" data-qr="${esc(k)}" aria-label="移除">✕</button></div>`).join('') || '<div class="qerow"><b class="muted">无</b></div>'}</div>
		${more.length ? `<div class="sectitle"><b>可添加</b></div><div class="mlist qe">${more.map((q) => `<div class="qerow"><span class="qeic">${ico(q)}</span><b>${esc(q.n || q.t)}</b><button class="btn sm blue" data-qa="${q.k}">添加</button></div>`).join('')}</div>` : ''}
		<button class="btn" data-qpage style="width:100%;margin-top:12px"${shown.length >= 24 ? ' disabled' : ''}>添加「打开某一页」</button>
		<button class="btn" data-qreset style="width:100%;margin-top:8px"${quickCfg() ? '' : ' disabled'}>恢复默认</button>`;
	};
	modal(html(), (m) => {
		const box = m.querySelector('.modalbox'), redo = () => { box.innerHTML = html(); };
		box.addEventListener('click', async (e) => {
			const b = e.target.closest('[data-qu],[data-qd],[data-qr],[data-qa],[data-qpage],[data-qreset]'); if (!b || b.disabled) return;
			const items = cur().filter((k) => label(k)), i = +(b.dataset.qu ?? b.dataset.qd);
			if (b.dataset.qu != null && i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; save(items); return redo(); }
			if (b.dataset.qd != null && i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; save(items); return redo(); }
			if (b.dataset.qr) { save(items.filter((k) => k !== b.dataset.qr)); return redo(); }
			if (b.dataset.qa) { if (items.length >= 24) return toast('最多 24 个', true); save([...items, b.dataset.qa]); return redo(); }
			if (b.dataset.qreset != null) { store.del('rp_quick'); renderQuick($('qGrid')); $('qHead').classList.toggle('hidden', !quickShown()); $('qCard').classList.toggle('hidden', !quickShown()); if (onDone) onDone(); toast('已恢复默认'); return redo(); }
			if (b.dataset.qpage != null) {
				// 侧边栏里的页面，按分组列出来；已经加过的、没权限的不列
				const have = new Set(items.filter((k) => k.startsWith('p:')).map((k) => k.slice(2)));
				const groups = [{ t: '', items: [NAV_TOP, NAV_AI].filter(pxShow) }, ...NAV.map((g) => ({ t: g.g, items: g.items.flatMap((it) => (it.kids ? it.kids : [it])) }))].map((g) => ({ t: g.t, items: g.items.map((x) => { const k = Array.isArray(x) ? 'k:' + x[0] : x.p; const f = k && navFind(k); if (!f || !navOk(f) || have.has(k)) return null; const ic = NAV_IC[f.path || k]; return { v: k, ic: ic ? ic[0] : '<circle cx="12" cy="12" r="3"/>', t: f.t }; }).filter(Boolean) }));
				const v = await moreSheet({ t: '添加「打开某一页」' }, groups);
				if (v && v !== 'close') { save([...items, 'p:' + v]); redo(); toast('已添加'); }
			}
		});
	});
}
