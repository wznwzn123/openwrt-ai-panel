/* =====================================================================
   特色功能（6.0 第 70 项以前叫「自动任务」）
   12/07 用户看演示选 A「一页看完」重做（演示 design/auto-1207，清单 docs/1207-特色功能重做.md 45 项一项不少）：
   状态卡片（自动处理开了几项、要处理的放最上面、最近自动做过的 3 件事、全部记录）→ 入口方块（只写名字）→ 定时 → 自动处理 5 组。
   每个开关一行：名字 + 状态 + 开关；说明和详细设置收起来，点一行就地展开（箭头转过去，高度平滑变，下面的跟着移：39-motion.js 的内容过渡）。
   电脑上左栏状态、入口、定时，右栏自动处理。改名提示去掉了（用户 12/07）
   ===================================================================== */
const AU = { d: null, at: 0, open: new Set(), tg: null, flash: null };
try { AU.d = JSON.parse(store.get('rp_auto') || 'null'); } catch (e) {}
try { AU.open = new Set(JSON.parse(sessionStorage.getItem('rp_auopen') || '[]')); } catch (e) {}
const auSaveOpen = () => { try { sessionStorage.setItem('rp_auopen', JSON.stringify([...AU.open])); } catch (e) {} };
const AUI = {
	shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>',
	shok: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="M8.8 12l2.2 2.2 4.4-4.6"/>',
	shx: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="M9.6 9.6l4.8 4.8M14.4 9.6l-4.8 4.8"/>',
	chev: '<path d="M9 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
	warn: '<path d="M12 4.5 2.8 19.5h18.4z"/><path d="M12 10v4M12 16.8v.1"/>',
	swap: '<path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8"/>',
	restart: '<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5"/>',
	chip: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>',
	route: '<path d="M6 3v6a6 6 0 0 0 6 6 6 6 0 0 1 6 6M18 3v4M6 21v-2"/><circle cx="18" cy="9" r="2"/>',
	speed: '<path d="M12 14l4-4M3.5 17a9 9 0 1 1 17 0"/>',
};
function loadAuto(b) {
	if (!b && AU.at && Date.now() - AU.at < 60000) return Promise.resolve();
	AU.at = Date.now();
	if (!b) { auLoadEv(); auLoadDaily(); }
	return P('auto', b || {}, 20000).then((d) => {
		AU.d = d; store.set('rp_auto', JSON.stringify(d)); renderAuto();
		// 「节点挂了自动换」的状态和详细设置（看哪个策略组、今天换过几次）
		if (d.autosw != null && (!b || b.autosw != null)) loadAsw().then(() => { if (page === 'auto') renderAuto(); });
	});
}
// 最近自动做过的事：看门狗和各个自动功能记在断线记录里（events.log），跟断线记录页共用一份（1 分钟内读过就不再读）
function auLoadEv(force) {
	if (!force && wdData && Date.now() - (wdData.synced || 0) < 60000) return Promise.resolve();
	return P('wd', { limit: 300 }, 30000).then((r) => { r.synced = Date.now(); wdData = r; store.set('rp_wd', JSON.stringify(r)); if (page === 'auto') renderAuto(); }).catch(() => { AU.evFail = true; if (page === 'auto') renderAuto(); });
}
// 每日体检的结果（开关后面写「今天 09:00 · 正常」）
function auLoadDaily() {
	if (DY.at && Date.now() - DY.at < 60000) return;
	DY.at = Date.now();
	P('daily', {}, 30000).then((d) => { DY.d = d; store.set('rp_daily', JSON.stringify(d)); if (page === 'auto') renderAuto(); }).catch(() => {});
}

/* ---------- 全部开关：key、名字、说明（关掉以后会怎样）、状态（跟在名字下面）、w：开着但没起作用（放进状态卡片最上面）---------- */
const AU_GRP = [['fix', '出问题时自动修'], ['net', '网络'], ['rem', '提醒和备份'], ['sec', '安全'], ['st', '状态提醒']];
const auDay = (t) => { const x = new Date(t * 1000), n = new Date(); return x.toDateString() === n.toDateString() ? '今天' : x.toDateString() === new Date(n - 864e5).toDateString() ? '昨天' : (x.getMonth() + 1) + ' 月 ' + x.getDate() + ' 日'; };
function autoItems(d) {
	const pn = d.px || '代理插件', on = d.on || {}, L = [];
	const add = (g, k, v, t, desc, o) => L.push(Object.assign({ g, k, v, t, desc, st: '' }, o || {}));
	const na = (g, k, t, why) => L.push({ g, k, t, desc: why, na: true });
	add('fix', 'tunrestart', on.tunrestart !== false, '隧道断了自动重启', '连不上 Cloudflare 时自动重启隧道（间隔逐渐拉长，不会一直重启）。关掉后只记录，要自己重启');
	add('fix', 'panelrestart', on.panelrestart !== false, '面板服务卡住自动重启', '面板没响应时自动重启面板服务。关掉后面板卡住只能自己重启路由器或服务');
	add('fix', 'cacheclean', on.cacheclean !== false, '内存快满时清理缓存', '内存快用完时先清理系统缓存，不影响上网');
	if (d.oc) add('fix', 'memguard', !!d.memguard, '内存不够时自动重启 ' + pn, '清理缓存后还不够，就重启一次 ' + pn + ' 释放内存（断网十几秒，会推送告诉你），避免整台路由器死机重启。至少隔 30 分钟、一天最多 6 次');
	if (d.autosw == null && d.autosw_why) na('fix', 'autosw', '节点挂了自动换', d.autosw_why);
	if (d.autosw != null) add('fix', 'autosw', !!d.autosw, '节点挂了自动换', '每分钟测一次正在用的节点，连续 3 分钟都不通才换：先换同地区同类型同倍率的（专线换专线、3x 换 3x），没有再往下退；原来的恢复 10 分钟后换回。你手动换节点后 10 分钟内不会把它换走', { st: d.autosw ? aswSt() : '' });
	// 开关看「有没有打开」（want）；打开了但有的插件还没生效、直连连不上被自动改回走代理：展开里写清楚，要处理的放进状态卡片最上面
	if (d.oc) {
		const tb = d.tb || {}, v = !!(tb.want ?? tb.on), pend = v && tb.status === '还没生效';
		add('net', 'tunbypass', v, '隧道直连 Cloudflare', '面板和 AI 用的隧道不经过代理插件，' + pn + ' 重启、节点卡住时不会跟着断。直连连不上时会自动改回走代理' + (d.px === 'Nikki' ? '（Nikki 要等它下次重启才生效）' : ''),
			{ st: pend ? '还没生效' : !v && tb.auto ? '已自动改回走代理' : '', w: (pend && d.px === 'Nikki') || (!v && !!tb.auto) });
	}
	// 12/05 隧道自动选线路（装了 OpenClash、有隧道才有 d.tr）
	if (d.tr) add('net', 'tunroute', on.tunroute !== false, '隧道自动选线路', '直连 Cloudflare 明显慢时，隧道改走 ' + pn + ' 代理，每 30 分钟比一次。走代理期间 ' + pn + ' 重启时，面板和 AI 会断开一会儿再自动连上', { st: on.tunroute !== false ? tunText(d.tr) : '' });
	// 12/07「限速也管直连」（用户弹窗定：只给「进 OpenClash」加开关，默认开）：装了 OpenClash 才有 d.rlpx
	if (d.rlpx) add('net', 'rlpx', d.rlpx.on !== false, '限速也管直连', '被限速的设备和访客全部经过 ' + pn + '，直连的网站也限得住。关掉后只限走代理的，省内存。内存不够时会自动先停一会儿', { st: rlpxText(d.rlpx) });
	// 面板线路自动选择靠「不走代理」那个规则集换路线：规则集没启用时开着也不起作用
	if (!d.route && d.route_why) na('net', 'route', '面板线路自动选择', d.route_why);
	if (d.route) { const v = on.route !== false, nr = v && d.route_ready === false; add('net', 'route', v, '面板线路自动选择', '连着家里 Wi-Fi 时，自动选能打开面板的那条路（直连或走代理）。关掉后保持现在的走法', { st: nr ? '没起作用' : '', w: nr }); }
	add('rem', 'daily', on.daily !== false, '每日体检', '每天 9:00 自动检查一遍，结果推送到手机。关掉后不再自动体检，「现在体检」照样能用', { st: on.daily !== false ? dailySt() : '' });
	add('rem', 'weekly', on.weekly !== false, '每周报告', d.px ? '每周一 9:10 推送上周断线几次、节点、流量最多的设备和新设备' : '每周一 9:10 推送上周断线几次、流量最多的设备和新设备'); // 没装代理插件不提节点（用户 11/29）
	if (d.px) add('rem', 'subfail', on.subfail !== false, '订阅更新提醒', '连续 2 次更新失败或节点减少一半以上时推送');
	add('rem', 'newdev', on.newdev !== false, '新设备连上提醒', '有没见过的设备连上 Wi-Fi 时推送通知。关掉后照样记下来，在「设备」页能看到');
	if (d.cloud) add('rem', 'cloudbackup', on.cloudbackup !== false, '云端自动备份', '每天 4:07 把路由器设置备份到云端，保留最近 10 份。关掉后「立即备份」照样能用', { st: on.cloudbackup !== false ? cbkSt() : '' });
	// 6.0 第 3、4 项：安全和状态提醒、自动拉黑（12/07 演示 320 宽「有人登录后台或 SSH 时提醒」会剩「提醒」两个字掉下一行，改名）
	const bans = auBans(d), nofw = d.ban && d.ban.tool === null;
	add('sec', 'loginalert', on.loginalert !== false, '后台或 SSH 登录提醒', '有人登录了路由器原版后台（LuCI）或 SSH 就推送，写明从哪台设备、哪个地址登录。面板自己替手机登录的不算');
	add('sec', 'autoban', on.autoban !== false, '自动拉黑试密码的外网地址', '同一个外网地址 10 分钟内后台或 SSH 密码错 5 次，就封 1 小时（再犯翻倍，最长 1 天）并推送。家里的设备、用面板的手机不会被封' + (nofw ? '。这台路由器的防火墙没法自动封禁（没有 nftables、ipset），只推送提醒' : ''),
		{ st: on.autoban !== false && bans.length ? (bans.every((b) => b[1].noblock) ? bans.length + ' 个没能封' : '封着 ' + bans.length + ' 个') : '' });
	add('sec', 'ipchange', on.ipchange === true, '公网 IP 变了提醒', '宽带的 IPv4 地址或 IPv6 前缀变了就推送（只显示前半段）。宽带每天重新拨号的，会每天推一次');
	add('st', 'health', on.health !== false, '温度、负载过高提醒', '温度到 90°C 以上，或者负载连续 5 分钟很高，就推送并说怎么办。同一类 6 小时最多推一次');
	add('st', 'diskfull', on.diskfull !== false, '存储快满提醒', '闪存剩不到 2 MB，或者挂载的硬盘用了 95% 以上，就推送。一天最多推一次');
	return L;
}
const auBans = (d) => (d.ban && d.ban.ips ? Object.entries(d.ban.ips).sort((a, b) => b[1].at - a[1].at) : []);
// 「限速也管直连」后面的状态：内存不够停着的写几点再试；在用的写几台设备、访客；没人被限速不写
function rlpxText(x) {
	if (x.on === false) return '';
	if (x.mem && x.mem.until) return '内存不够 · ' + (x.mem.n >= 3 ? '明天再试' : hm(x.mem.until * 1000) + ' 再试');
	return [x.n ? x.n + ' 台设备' : '', x.guest ? '访客' : ''].filter(Boolean).join(' · ');
}
// 「节点挂了自动换」后面：看哪个策略组 · 今天换过几次（换回原来的不算）
function aswSt() {
	const s = ASW.st; if (!s || s.err || !s.enabled) return '';
	const t0 = new Date().setHours(0, 0, 0, 0) / 1000, n = (s.hist || []).filter((h) => h.t >= t0 && !h.back).length;
	return '看「' + s.group + '」' + (n ? ' · 今天换过 ' + n + ' 次' : '');
}
function dailySt() {
	const d = DY.d; if (!d || d.none || !d.t) return '';
	return auDay(d.t) + ' ' + hm(d.t * 1000) + ' · ' + (d.ok ? '正常' : d.summary || '有问题');
}
// 云端自动备份：这次打开面板读过云端备份页才知道（不为这个多连一次云端）
function cbkSt() {
	const b = CBK.d && CBK.d.list && CBK.d.list[0]; if (!b || !b.at) return '';
	return auDay(b.at / 1000) + ' ' + hm(b.at) + ' 已备份';
}

/* ---------- 最近自动做过的事：从断线记录里挑出自动功能做的（换节点、重启插件、拉黑、清缓存、重启隧道……），每条「做了什么」+「为什么」 ---------- */
const AU_EVC = { swap: '#0a84ff', restart: '#34c759', ban: '#ff3b30', mem: '#af52de', route: '#30b0c7' };
const AU_EVI = { swap: 'swap', restart: 'restart', ban: 'shx', mem: 'chip', route: 'route' };
const auLine = (s) => String(s || '').split('\n')[0].trim();
function auEv(e) {
	const m = String(e.msg || ''), mb = (/内存只剩 ?(\d+) ?MB/.exec(m) || [])[1], memw = mb ? '内存只剩 ' + mb + ' MB' : '内存快满';
	if (/测试模式/.test(m)) return null;
	let x;
	if (e.kind === 'node' && (x = /^节点自动切换：(.+) → (.+)$/.exec(m))) return ['swap', '换到「' + x[2] + '」', '「' + x[1] + '」测不通'];
	if (e.kind === 'node' && (x = /^节点已换回：(.+)$/.exec(m))) return ['swap', '换回「' + x[1] + '」', '原来的节点恢复了'];
	if (e.kind === 'watchdog' && /已自动重启隧道/.test(m)) return ['restart', '已重启隧道', '连不上 Cloudflare'];
	if (e.kind === 'panel' && /已自动重启/.test(m)) return ['restart', '已重启面板服务', '面板没响应'];
	if (e.kind === 'mem' && /已自动清理缓存/.test(m)) return ['mem', '已清理缓存', memw];
	if (e.kind === 'mem' && (x = /已自动重启 (.+?) 释放内存/.exec(m))) return ['restart', '已重启 ' + x[1], memw];
	if (e.kind === 'mem' && /限速暂时只管走代理/.test(m)) return ['mem', '限速暂时不管直连', memw];
	if (e.kind === 'ban' && (x = /^已自动封禁 (.+)$/.exec(m))) { const h = (/封 ([^（，。]+)/.exec(e.detail || '') || [])[1]; return ['ban', '已拉黑 ' + x[1], '密码错 5 次' + (h ? ' · 封 ' + h : '')]; }
	if (e.kind === 'ban' && (x = /^有人在试路由器密码：(.+)$/.exec(m))) return ['ban', x[1] + ' 在试密码', '密码错 5 次 · 防火墙不支持 只提醒了'];
	if (e.kind === 'tunnel' && /^隧道改(走|回)/.test(m)) return ['route', /代理/.test(m) ? '隧道改走代理' : '隧道改回直连', auLine(e.detail) || '每 30 分钟比一次快慢'];
	if (e.kind === 'route' && /^面板改/.test(m)) return ['route', m, auLine(e.detail) || '自动选能打开面板的那条路'];
	return null;
}
function auEvents() {
	const L = []; if (!wdData || !wdData.events) return AU.evFail ? [] : null;
	for (const e of wdData.events) { const x = auEv(e); if (x) L.push({ t: e.t, k: x[0], a: x[1], b: x[2] }); }
	return L.sort((a, b) => b.t - a.t);
}
const auEvT = (t) => { const x = new Date(t * 1000), n = new Date(); if (Date.now() / 1000 - t < 90) return '刚刚'; if (x.toDateString() === n.toDateString()) return hm(t * 1000); if (x.toDateString() === new Date(n - 864e5).toDateString()) return '昨天'; return (x.getMonth() + 1) + '/' + x.getDate(); };
const auEvH = (e, i) => `<div class="auev" data-k="ev-${e.t}-${i}"><span class="auevi" style="--c:${AU_EVC[e.k]}">${mIc(AUI[AU_EVI[e.k]])}</span><span class="auevt"><b>${esc(e.a)}</b><span>${esc(e.b)}</span></span><span class="auevm">${auEvT(e.t)}</span></div>`;

/* ---------- 状态卡片：开了几项、要处理的（开着但没起作用）、最近自动做过的 3 件事、全部记录 ---------- */
function auStH(items) {
	const ev = auEvents(), L = items ? items.filter((x) => !x.na) : null, n = L && L.filter((x) => x.v).length, m = L && L.length;
	const warn = items ? items.filter((x) => x.w) : [], ok = L && n === m && !warn.length;
	const wk = Date.now() / 1000 - 7 * 86400, n7 = ev ? ev.filter((e) => e.t >= wk).length : 0;
	const head = `<div class="austhd"><span class="austic${ok ? ' ok' : ''}">${mIc(ok ? AUI.shok : AUI.shield)}</span><div>
		${L ? `<b>自动处理开了 <span class="aun">${n}</span> / ${m} 项</b>` : '<b class="sk">自动处理开了 18 / 18 项</b>'}
		${ev && !(AU.evFail && !wdData) ? `<span class="muted">${n7 ? `最近 7 天处理了 ${n7} 次` : '最近 7 天没自动处理过'}</span>` : (ev ? '' : '<span class="muted sk">最近 7 天处理了几次</span>')}</div></div>`;
	const wr = warn.map((x) => `<button class="auwr" type="button" data-aufix="${x.k}" data-k="w-${x.k}"><span class="auevi" style="--c:#ff9f0a">${mIc(AUI.warn)}</span><span class="auevt"><b>${esc(x.t)}</b><span>${esc(x.st)}</span></span><span class="aumgo" aria-hidden="true">›</span></button>`).join('');
	const evs = ev ? ev.slice(0, 3).map(auEvH).join('') : [0, 1, 2].map((i) => `<div class="auev" data-k="evs-${i}"><span class="auevi sk"></span><span class="auevt"><b class="sk">占位的一件事</b><span class="sk">占位的原因</span></span></div>`).join('');
	const all = ev && ev.length ? `<button class="file auall" type="button" data-augo="wd"><span>全部记录</span><span class="muted">›</span></button>` : '';
	return `<section class="card aust${!L || !ev ? ' skel' : ''}">${head}${wr}${evs}${all}</section>`;
}

/* ---------- 入口：Wi-Fi、访客 Wi-Fi、上网计划……（只写名字；没权限的不显示）---------- */
const AU_GO = [
	{ v: 'wifi', t: 'Wi-Fi', c: '#0a84ff', ic: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>', ok: () => canPage('wifi') },
	{ v: 'guest', t: '访客 Wi-Fi', c: '#30b0c7', ic: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-3.5 3.6-5.5 7-5.5s6 2 7 5.5"/>', ok: () => canPage('wifi') },
	{ v: 'dev', t: '上网计划', c: '#ff9f0a', ic: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2.5h6"/>', ok: () => canPerm('parent') },
	{ v: 'split', t: '分流', c: '#5e5ce6', ic: AUI.route, ok: () => canPerm('proxy') && pxShow({ p: 'split', px: 'split' }) },
	{ v: 'black', t: '不走代理', c: '#ac8e68', ic: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>', ok: () => canPerm('parent') && pxShow({ p: 'black', px: 'oc' }) },
	{ v: 'traf', t: '流量统计', c: '#af52de', ic: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', ok: () => true },
	{ v: 'speed', t: '网速测试', c: '#34c759', ic: AUI.speed, ok: () => canPerm('speed') },
	{ v: 'wd', t: '断线记录', c: '#ff375f', ic: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', ok: () => true },
	{ v: 'cbk', t: '云端备份', c: '#5ac8fa', ic: '<path d="M7 18a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 11v6M9.5 13.5 12 11l2.5 2.5"/>', ok: () => canPage('cbk') },
];
const auGoH = () => `<div class="autl">${AU_GO.filter((x) => x.ok()).map((x) => `<button class="aut" type="button" data-augo="${x.v}"><span class="aumono" style="--c:${x.c}">${mIc(x.ic)}</span><b>${esc(x.t)}</b></button>`).join('')}</div>`;

/* ---------- 自动处理：每个开关一行；点一行展开说明和这一项自己的详细设置 ---------- */
const auSw = (x) => (x.na ? '<span class="pill">用不了</span>' : `<label class="sw"><input type="checkbox"${x.v ? ' checked' : ''} aria-label="${esc(x.t)}"><i></i></label>`);
function auRowH(x) {
	const o = AU.open.has(x.k), tg = AU.tg && AU.tg.k === x.k ? (AU.tg.on ? ' tgo' : ' tgc') : '';
	return `<div class="aur${o ? ' open' : ''}${x.na ? ' auna' : ''}${tg}" data-k="r-${x.k}"${x.na ? '' : ` data-au="${x.k}"`}><div class="aurh"><button class="aurb" type="button" data-auex="${x.k}" aria-expanded="${o}"><span class="aurn"><b>${esc(x.t)}</b>${x.na ? '' : `<span class="aust2${x.w ? ' w' : ''}">${esc(x.st || '')}</span>`}</span><i class="auchev" aria-hidden="true">${mIc(AUI.chev)}</i></button>${auSw(x)}</div>${o ? `<div class="aux" data-k="x-${x.k}">${auDetH(x)}</div>` : ''}</div>`;
}
const auNw = (s) => esc(s).replace(/Wi-Fi/g, '<span class="nw">Wi-Fi</span>');
function auDetH(x) {
	const d = AU.d; let h = `<p class="auxp">${auNw(x.desc)}</p>`;
	if (x.na) return h;
	if (x.k === 'autosw' && x.v) h += `<div id="aswCard" class="aswin">${aswHTML()}</div>`;
	if (x.k === 'autoban') {
		const bans = auBans(d);
		if (bans.length) h += `<div class="subhd">${bans.every((b) => b[1].noblock) ? '试过密码的地址' : '封着的地址'}</div><div class="banlist">${bans.map(([ip, b]) => `<div class="aubanr" data-k="b-${esc(ip)}"><span><b>${esc(ip)}</b><span class="muted">${b.noblock ? '没能封（防火墙不支持），只提醒了' : '封到 ' + auDay(b.until) + ' ' + hm(b.until * 1000)}</span></span><button class="btn sm" type="button" data-unban="${esc(ip)}">解封</button></div>`).join('')}</div>`;
	}
	// 6.0 第 44 项（用户 11/26 定）：Nikki 要重启才生效：先问，点「现在重启」才重启，不点就等它下次重启
	if (x.k === 'tunbypass') {
		const tb = d.tb || {};
		if (x.v && tb.status === '还没生效') h += d.px === 'Nikki' ? '<div class="notice auntc">已打开，Nikki 重启后生效</div><button class="btn aubig" type="button" data-nkrs>现在重启 Nikki</button>' : '<div class="notice auntc">已打开，还有代理插件没生效：过几分钟会自动补上</div>';
		else if (!x.v && tb.auto) h += `<div class="notice w auntc">直连 Cloudflare 一直连不上，${tb.at ? auDay(tb.at) + ' ' + hm(tb.at * 1000) + ' ' : ''}已自动改回走代理，一天后会再试一次直连。</div>`;
	}
	// 面板线路没起作用：加跳转按钮（用户 12/07 要的）
	if (x.k === 'route' && x.w) h += '<div class="notice w auntc">没起作用：「不走代理」页还没启用</div><button class="btn aubig" type="button" data-augo="black">去「不走代理」页启用</button>';
	return h;
}
function auListH(items) {
	if (!items) return `<div class="sectitle"><b>自动处理</b></div>` + AU_GRP.map(([g, t], gi) => `<div class="augh">${t}</div><section class="card aulst skel">${[0, 1, 2].slice(0, gi > 2 ? 2 : 3).map((i) => `<div class="aur"><div class="aurh aursk"><b class="sk">${['隧道断了自动重启', '面板服务卡住自动重启', '内存快满时清理缓存'][i]}</b><span class="sk ausw0"></span></div></div>`).join('')}</section>`).join('');
	let h = `<div class="sectitle"><b>自动处理</b></div>`;
	h += AU_GRP.map(([g, t]) => { const L = items.filter((x) => x.g === g); return L.length ? `<div class="augh" data-k="gh-${g}">${t}</div><section class="card aulst" data-k="gl-${g}">${L.map(auRowH).join('')}</section>` : ''; }).join('');
	if (!AU.d.oc) h += '<p class="aufoot">这台路由器没装代理插件，跟代理插件有关的几项不显示。</p>';
	return h;
}
function renderAuto() {
	const d = AU.d, items = d ? autoItems(d) : null;
	const st = $('auSt'), go = $('auGo'), list = $('auCard');
	if (!st || !list) return;
	// 第一次打开就没读到：只留页面顶上的出错条（原因 + 重试，39-motion.js pgErrOn），不放一直转的骨架
	if (!d && AU.fail) { st.innerHTML = ''; go.innerHTML = ''; list.innerHTML = ''; return; }
	st.innerHTML = auStH(items);
	go.innerHTML = auGoH();
	list.innerHTML = auListH(items);
	if (typeof schRender === 'function') schRender();
	AU.tg = null;
	if (AU.flash && d) { const k = AU.flash; AU.flash = null; requestAnimationFrame(() => auSee(k, true)); }
}
// 点一行：展开 / 收起（同一时间可以开好几行；这次打开面板记着，换页回来还开着）
function auToggle(k, force) {
	const was = AU.open.has(k);
	if (force && was) return;
	if (was) AU.open.delete(k); else AU.open.add(k);
	AU.tg = { k, on: !was }; auSaveOpen();
	renderAuto();
}
// 滚到那一行（要处理的、从节点页点进来的），闪一下
function auSee(k, flash) {
	auToggle(k, true);
	const r = document.querySelector(`#auCard [data-k="r-${k}"]`); if (!r) return;
	const tb = $('topbar'), top = r.getBoundingClientRect().top + scrollY - (tb ? tb.getBoundingClientRect().bottom + 12 : 80);
	scrollTo({ top: Math.max(0, top), behavior: RM() ? 'auto' : 'smooth' });
	if (flash) { r.classList.remove('auflash'); void r.offsetWidth; r.classList.add('auflash'); setTimeout(() => r.classList.remove('auflash'), 1400); }
}
// 节点页「节点挂了自动换」那一行点进来：展开那一行并闪一下
function goAutoAsw() { AU.flash = 'autosw'; go('auto'); }

$('p-auto').addEventListener('click', (ev) => {
	const t = ev.target;
	const ub = t.closest('[data-unban]');
	if (ub) return busy(ub, async () => {
		if (!(await confirmBox('解封 ' + ub.dataset.unban, '这个地址马上就能再连路由器的后台和 SSH。确认是你自己（或者认识的人）再解封。', '解封'))) return;
		await P('ban_del', { ip: ub.dataset.unban }, 20000); toast('已解封'); await loadAuto({});
	}, false);
	if (t.closest('[data-nkrs]')) return nikkiRestart();
	const g = t.closest('[data-augo]');
	if (g) { const v = g.dataset.augo; if (v === 'guest') return go('wifi').then(() => setTimeout(() => { const x = $('wfGuest'); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 500)); return go(v); }
	const f = t.closest('[data-aufix]'); if (f) return auSee(f.dataset.aufix, true);
	const ex = t.closest('[data-auex]'); if (ex) return auToggle(ex.dataset.auex);
});
$('auCard').addEventListener('change', (ev) => { const r = ev.target.closest('[data-au]'); if (r && ev.target.matches('.aurh > .sw > input')) setAuto(r); });
async function nikkiRestart() {
	if (!(await confirmBox('重启 Nikki', '断网 10–30 秒。', '重启'))) return;
	try { await P('px_ctl', { id: 'nikki', op: 'restart' }); toast('正在重启 Nikki…'); setTimeout(() => loadAuto({}).catch(() => {}), 40000); } catch (e) { toast(e.message, true); }
}
function setAuto(row) {
	const k = row.dataset.au, inp = row.querySelector('.aurh > .sw > input'), on = inp.checked;
	const it = AU.d ? autoItems(AU.d).find((x) => x.k === k) : null;
	busy(null, async () => {
		try {
			await loadAuto({ set: true, [k]: on }); toast((on ? '已开启：' : '已关闭：') + (it ? it.t : ''));
			// 12/07 打开「限速也管直连」、有被限速的设备或访客、OpenClash 里那段还没设置过：照旧先问再重启 OpenClash（用户弹窗定）；取消就先不设置，开关照旧开着
			if (k === 'rlpx' && on && AU.d?.rlpx?.need && ME_ROLE.role !== 'sub') { if (await ocfSetup(true)) setTimeout(() => loadAuto({}).catch(() => {}), 40000); }
			// 用的是 Nikki：打开隧道直连后问要不要现在重启（不重启就等它下次重启）
			if (k === 'tunbypass' && on && AU.d && AU.d.px === 'Nikki' && AU.d.tb && AU.d.tb.status === '还没生效') {
				if (await confirmBox('现在重启 Nikki？', '重启后马上生效，断网 10–30 秒；不重启就等它下次重启。', '现在重启')) { await P('px_ctl', { id: 'nikki', op: 'restart' }); toast('正在重启 Nikki…'); setTimeout(() => loadAuto({}).catch(() => {}), 40000); }
			}
		}
		catch (e) { inp.checked = !on; throw e; }
	});
}
