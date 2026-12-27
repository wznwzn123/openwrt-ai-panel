/* ---------- 6.0 第 27 项：实时监控（网速、负载、连接数） ----------
   打开这页时每秒或每 2 秒问一次路由器（由路由器判断，42-live.js lvWait），曲线留近 3 分钟，只在面板里，不存路由器 */
const MN = { timer: 0, last: null, c: null, ld: null, cn: null };
// 三张曲线第一次打开这页时才建：网速跟首页共用一份记录，从首页点进来接着画；负载带核数、连接数带上限 80% 的参考线
function mnCharts() {
	if (MN.c) return;
	MN.ld = lvSer({ flat: true }); MN.cn = lvSer({ flat: true });
	const o = { pg: 'mon', win: 180e3 }, full = () => { const r = MN.last || {}; return r.conn_max ? r.conn_max * 0.8 : null; };
	MN.c = [
		lvChart('mnNet', { ...o, s: LVN, col: ['var(--brand)', 'var(--up)'], grid: true, top: (m) => Math.max(5e3, m) * 1.12 }),
		lvChart('mnLd', { ...o, s: MN.ld, col: ['var(--warn)'], top: (m) => Math.max((MN.last && MN.last.cpus) || 1, m) * 1.15, mark: () => MN.last && MN.last.cpus }),
		lvChart('mnCn', { ...o, s: MN.cn, col: ['var(--ok)'], grid: true, top: (m) => Math.max(10, m) * 1.15, mark: full })
	];
}
const mnNum = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
function mnDraw(v) {
	const r = MN.last;
	if (!r) return;
	if (v) { lvNum($('mnRx'), v.rx, (x) => '↓ ' + bps(x)); lvNum($('mnTx'), v.tx, (x) => '↑ ' + bps(x)); }
	const L = r.load || [];
	$$('#mnLoad b').forEach((b, i) => { lvNum(b, L[i], (x) => x.toFixed(2)); b.className = L[i] != null && L[i] > r.cpus ? 'ndwarn' : ''; });
	const core = r.cpus ? r.cpus + ' 核' : '';
	if (r.cpu != null) lvNum($('mnCpu'), r.cpu, (x) => 'CPU ' + Math.round(x) + '%' + (core && ' · ' + core)); else $('mnCpu').textContent = core;
	const full = r.conn != null && r.conn_max ? r.conn / r.conn_max : 0;
	lvNum($('mnConn'), r.conn, (x) => mnNum(Math.round(x)) + (r.conn_max ? ' / ' + mnNum(r.conn_max) : ''));
	$('mnConn').className = full >= 0.8 ? 'ndbad' : '';
}
// 问一次，返回隔多少毫秒再问
async function mnOnce() {
	const t0 = performance.now(), r = await P('mon', {}, 6000), v = lvNet(r), t = v ? v.t : lvTime(r);
	MN.last = r;
	if (r.load) lvPush(MN.ld, t, [r.load[0]]);
	if (r.conn != null) lvPush(MN.cn, t, [r.conn]);
	mnDraw(v);
	if (page === 'mon') MN.c.forEach((c) => c.go());
	setStatus(true, '在线');
	return !v && r.rb != null ? 600 : lvWait(t0);
}
function mnTick(ms) {
	clearTimeout(MN.timer);
	MN.timer = setTimeout(async () => {
		let w = document.querySelector('.modal') ? 400 : 2000; // 弹窗开着：只看关了没（跟首页 mTick 一样）
		if (page !== 'mon') return;
		if (!document.hidden && !LK.on && !document.querySelector('.modal')) { try { w = await mnOnce(); } catch (e) {} }
		mnTick(w);
	}, ms || 2000);
}
async function loadMon() {
	mnCharts(); lvLoad(); MN.c.forEach((c) => c.go());
	mnTick(await mnOnce());
}
// 概览的 CPU、内存格：点一下进实时监控
for (const id of ['sCpu', 'sMem']) { const c = $(id).closest('.card'); c.classList.add('tap'); c.setAttribute('role', 'button'); c.tabIndex = 0; c.onclick = () => go('mon'); c.onkeydown = (e) => { if (e.key === 'Enter') go('mon'); }; }
// 「连接」格（#114，用户 11/29 弹窗「跟着数字走」）：显示「代理连接」时进「连接」列表（Clash 的每条连接，数字对得上）；
// 显示系统连接数时进实时监控，滚到连接数曲线。去哪由 renderOv 按显示的是哪种数写在 data-to 上
{
	const c = $('sConn').closest('.card');
	const to = () => {
		if (c.dataset.to === 'conn') { $('cnFilter').value = ''; cnQuick = ''; $$('#cnChips .chip').forEach((x) => x.classList.toggle('on', x.dataset.q === '')); go('conn'); return; }
		go('mon');
		setTimeout(() => { const k = $('mnCn').closest('.card'); if (page === 'mon' && k) k.scrollIntoView({ block: 'center' }); }, 60);
	};
	c.classList.add('tap'); c.setAttribute('role', 'button'); c.tabIndex = 0; c.onclick = to; c.onkeydown = (e) => { if (e.key === 'Enter') to(); };
}
