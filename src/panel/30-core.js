(() => {
'use strict';
// 面板脚本跑起来了（页头那段 10 秒内看不到它就提示「浏览器太旧」）
window.__rpBoot = 1;
const $ = (id) => document.getElementById(id);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 低端路由器（单核，或者内存 256 MB 及以下）：概览、连接页自动刷新放慢一倍（8 秒一次），少占路由器 CPU
let lowRouter = false, lowTick = 0;
// 托管版在家里局域网用路由器后台密码登录的（12/01 用户定「托管版不记住」）：这台设备的钥匙 rp_dev 只放在这次打开里（sessionStorage），关了再开要重新输
const ONCE = () => { try { return sessionStorage.getItem('rp_once') === '1'; } catch (e) { return false; } };
const store = {
	get(k) { try { return k === 'rp_dev' && ONCE() ? sessionStorage.getItem(k) : localStorage.getItem(k); } catch (e) { return null; } },
	set(k, v) { try { if (k === 'rp_dev' && ONCE()) { sessionStorage.setItem(k, v); localStorage.removeItem(k); } else localStorage.setItem(k, v); } catch (e) {} },
	del(k) { try { localStorage.removeItem(k); if (k === 'rp_dev') { sessionStorage.removeItem(k); sessionStorage.removeItem('rp_once'); } } catch (e) {} },
	once(on) { try { if (on) sessionStorage.setItem('rp_once', '1'); else { sessionStorage.removeItem('rp_once'); sessionStorage.removeItem('rp_dev'); } } catch (e) {} },
};

/* 代理插件（OpenClash、Nikki、PassWall、PassWall2、HomeProxy、SSR Plus+）：正在用哪个，侧边栏和概览按它显示 */
let PXS = null; try { PXS = JSON.parse(store.get('rp_px') || 'null'); } catch (e) {}
const PX_LUCI = { openclash: 'admin/services/openclash', nikki: 'admin/services/nikki', passwall: 'admin/services/passwall', passwall2: 'admin/services/passwall2', homeproxy: 'admin/services/homeproxy', shadowsocksr: 'admin/services/shadowsocksr' };
// 正在用的插件；还没读到（老版本路由器）当成 OpenClash
const pxAct = () => !PXS ? { id: 'openclash', name: 'OpenClash', kind: 'clash', enabled: true, running: true } : (PXS.list || []).find((x) => x.id === PXS.active) || null;
const pxOC = () => pxAct()?.id === 'openclash';
// 侧边栏：只显示用得上的页面（oc = 只有 OpenClash 有；clash = OpenClash / Nikki 都有）
// 5.2 子账号：主账号没给的功能不显示（路由器那边也会挡）
const PAGE_PERM = { usage: 'usage', openapi: 'owner', wg: 'owner', move: 'owner', xpage: 'owner', split: 'proxy', fwup: 'owner', svcsw: 'owner', oaf: 'parent', wisp: 'net', lanset: 'net', wan: 'net', store: 'sys', pf: 'net', lfull: 'net', wifi: 'net', apps: 'sys', ndiag: 'sys', term: 'owner', files: 'owner', cbk: 'owner', auto: 'sys', slog: 'sys', proc: 'sys', cfg: 'proxy', nkcfg: 'proxy', ow: 'proxy', set: 'proxy', chat: 'msg', myfb: 'msg' };
let ME_ROLE = (() => { try { return JSON.parse(localStorage.getItem('rp_role') || 'null') || { role: 'owner', perms: [] }; } catch (e) { return { role: 'owner', perms: [] }; } })();
function canPerm(g) { return ME_ROLE.role !== 'sub' || (!!g && g !== 'owner' && (ME_ROLE.perms || []).includes(g)); }
function canPage(p) { if (ME_ROLE.role !== 'sub') return true; const g = /^k:/.test(p || '') ? 'net' : PAGE_PERM[p]; return !g || canPerm(g); }
function roleShow(it) { if (ME_ROLE.role !== 'sub') return true; if (Array.isArray(it)) return canPerm('net'); if (it.kids) return it.kids.some((k) => (Array.isArray(k) ? canPerm('net') : canPage(k.p))); return canPage(it.p); }
// 远程开关：路由器 remote.json 里关掉的页面（出了问题先关，热补丁修好再开），菜单里不显示
let REMOTE_OFF = new Set(); try { REMOTE_OFF = new Set(JSON.parse(localStorage.getItem('rp_roff') || '[]')); } catch (e) {}
function pxShow(it) {
	if (!roleShow(it)) return false;
	if (it && it.p && REMOTE_OFF.has(it.p)) return false;
	if (it && it.ai && store.get('rp_ai') !== '1') return false; // 12/06 接入 AI：纯面板版没有 AI 连接器
	if (!it || !it.px || !PXS) return true;
	const a = pxAct();
	// OpenClash 和 Nikki 各有一套订阅、配置文件页：两个都装了按正在用的那个显示（第五阶段 Nikki 页面）
	const has = (id) => (PXS.list || []).some((x) => x.id === id), nk = has('nikki') && (a?.id === 'nikki' || !has('openclash'));
	if (it.px === 'oc') return has('openclash') && !nk;
	if (it.px === 'nk') return nk;
	if (it.px === 'ocnk') return nk || has('openclash');
	if (it.px === 'clash') return !!a && a.kind === 'clash';
	// 分流：OpenClash、Nikki 之外 PassWall 2 / PassWall / HomeProxy / SSR Plus+ 也能用（用户 11/28，总表 #97）
	if (it.px === 'split') return !!a && ['openclash', 'nikki', 'passwall', 'passwall2', 'homeproxy', 'shadowsocksr'].includes(a.id);
	return true;
}
// 正在用 Nikki（两个都装了按正在用的那个）：订阅、配置文件、规则页换成 Nikki 的
const pxNk = () => !!PXS && pxShow({ px: 'nk' });
// 「添加新手机」扫码打开：网址带 #login=密钥（# 后面的内容浏览器不会发给服务器），存好后马上从地址栏去掉
// 托管版安装完终端里给的链接还带着配对码（#login=密钥&pair=配对码）：输登录码那一页会带着去官网绑定账号
// 6.0：已经有这台手机自己的钥匙了就不再存登录密钥（App 每次都带着 #login 打开，不能每次都当成新手机）
try { const m = /^#login=([A-Za-z0-9]{16,64})(?:&pair=([A-Za-z0-9]{8}))?$/.exec(location.hash); if (m) { if (!localStorage.getItem('rp_dev')) { localStorage.setItem('rp_token', m[1]); sessionStorage.setItem('rp_fresh', '1'); } localStorage.removeItem('rp_pair'); history.replaceState(null, '', location.pathname + location.search); } } catch (e) {}
// 官网「获取登录码 → 打开面板」：网址带 #code=登录码，自动填好
let pendCode = '';
try { const m = /^#code=([A-Za-z0-9]{8})$/.exec(location.hash); if (m) { pendCode = m[1].toUpperCase(); history.replaceState(null, '', location.pathname + location.search); } } catch (e) {}
// 5.2 官网「我的路由器 → 打开面板」：网址带 #open=一次性票，路由器拿票去官网核对，发这台手机的钥匙
let pendOpen = '';
try { const m = /^#open=([a-z2-9]{24})$/.exec(location.hash); if (m) { pendOpen = m[1]; history.replaceState(null, '', location.pathname + location.search); } } catch (e) {}
// 6.0 第 82 项：家里局域网直接打开（http://路由器地址:906）。从原版后台「服务 → 路由器面板」点进来带 #lopen=票（免输密码）
let pendLan = '';
try { const m = /^#lopen=([a-z2-9]{24})$/.exec(location.hash); if (m) { pendLan = m[1]; history.replaceState(null, '', location.pathname + location.search); } } catch (e) {}
const LAN_HOME = location.protocol === 'http:' && (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname) || ['906', '9906', '19906'].includes(location.port));
// 6.0 第 6 项：手机上存的是这台手机自己的钥匙（rp_dev），不再长期存路由器的登录密钥。
// token 现在只表示「这台手机登录过」：有手机钥匙，或者还有一把旧的登录密钥等着换成手机钥匙
let token = store.get('rp_dev') || store.get('rp_token') || store.get('cmcp_token');
let seq = 0;
class AuthError extends Error {}
// 托管版：这台手机还没输过登录码
class NeedCodeError extends Error {}
// 连不上路由器时带上原因（short 显示在顶部状态里）
class OfflineError extends Error { constructor(msg, short) { super(msg); this.short = short; } }
// 面板锁：路由器要先输面板锁密码（data 里有盐和位数）
class LockError extends Error { constructor(msg, data) { super(msg); this.data = data || {}; } }
// 自建版开了「登录验证后台密码」
class NeedPwError extends Error {}

/* ---------- 和路由器通信 ---------- */
// 只读的请求：卡住 10 秒就自动再试一次（网络偶尔丢一个请求很常见，没必要让页面干等 60 秒）
// 会改动东西的请求不自动重试，免得执行两次；本身就要联网测很久的（IP 检查、解锁检测、诊断）给足时间
const READS = new Set(['live', 'nk_get', 'home_stats', 'overview', 'oc_state', 'jobs', 'wd', 'black_state', 'cloud_info', 'groups', 'providers', 'connections', 'oc_sections', 'files', 'file_read', 'dashboard_state', 'oc_schema', 'logs', 'rules', 'core_ps', 'fs_list', 'fs_read', 'node_check', 'slog', 'procs', 'luci_key',
	'tools/call:system_info', 'tools/call:network_info', 'tools/call:firewall_overview', 'tools/call:list_services', 'tools/call:system_log']);
// 12/02 按下去就读（39-motion.js 的 pointerdown）：只读的请求先发出去，3 秒内真正要用时直接拿这一次的结果（只用一次）
const PRE = new Map();
function preRead(m, params, tmo) {
	if (!token || (typeof LK !== 'undefined' && LK.on)) return;
	const method = 'panel/' + m, k = method + '|' + JSON.stringify(params || {}), o = PRE.get(k);
	if (o && Date.now() - o.at < 3000) return;
	const p = rpc(method, params, tmo); p.catch(() => {});
	PRE.set(k, { at: Date.now(), p });
}
async function rpc(method, params, timeoutMs) {
	const pk = method + '|' + JSON.stringify(params || {}), pre = PRE.get(pk);
	if (pre) { PRE.delete(pk); if (Date.now() - pre.at < 3000) return pre.p; }
	const key = method === 'tools/call' ? 'tools/call:' + (params && params.name) : method.replace(/^panel\//, '');
	const read = READS.has(key);
	const tmo = timeoutMs || (read ? 10000 : 30000);
	for (let attempt = 0; ; attempt++) {
		try { return await rpcOnce(method, params, tmo, read); }
		catch (e) {
			if (read && attempt === 0 && e instanceof OfflineError && ['超时', '离线'].includes(e.short)) continue;
			throw e;
		}
	}
}
/* ---------- 官网中转（5.2.3）----------
 * 有的手机网络（比如部分地区的移动流量）连得上官网、却连不上自己的专属网址。托管版遇到这种情况，
 * 自动改走「手机 → 官网 → 专属网址 → 路由器」，钥匙照样由路由器检查；10 分钟后再试一次直连，通了就换回来。
 * 只在托管版、而且这个网址确实是官网下面的专属网址时才用（自建版不会把请求发到别处） */
const RL = { on: false, until: 0, told: false };
function relayFor(path) {
	let hub = '';
	try { hub = new URL(store.get('rp_hub') || '').hostname; } catch (e) {}
	const h = location.hostname;
	if (!hub || !h.endsWith('.' + hub) || h.split('.').length !== hub.split('.').length + 1) return '';
	return 'https://' + hub + '/api/relay/' + h.slice(0, h.length - hub.length - 1) + '/' + path;
}
const relayOn = () => RL.on && Date.now() < RL.until;
function relayStart() {
	const first = !RL.on;
	RL.on = true; RL.until = Date.now() + 600e3;
	if (first && !RL.told) { RL.told = true; toast('当前网络无法连接专属网址\n已改走官网中转 速度可能较慢'); }
}
async function rpcFetch(url, body, signal) {
	return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body, signal, cache: 'no-store' });
}
/* ---------- 12/06 App 在家直连（用户 00:2x 弹窗：只读的走家里、先核对路由器、不显示、不加开关）----------
 * 面板开在专属网址（https，走隧道）。在安卓 App 里、手机连着家里 Wi-Fi 时，只读名单里的请求交给 App（RPLan 通道），
 * 由 App 直接发到家里地址（http://路由器:906/cgi-bin/mcp/pass），少走一趟隧道。
 *   1. 经隧道问路由器要家里地址、一张家里通行证（只认家里局域网来的、只能读名单里的，路由器把关），和 sha256(路由器的密钥:n)
 *   2. App 问家里地址同一个 n（panel/lan_hi），对得上才是这台路由器（别人家同网段的、冒充的算不出来）
 *   3. 之后名单里的请求走家里；连不上、超时、通行证不认，这一个马上改走隧道重发（都是只读，重发不会做两遍），并停用家里直连
 *   4. App 发现换了网络（进门出门、切流量）、回到前台时叫 rpNet()，重新核对
 * 名单跟路由器 36-lan.uc 的 LAN_RD 一样；带密码的、敏感内容、所有写操作、换通行证照旧走隧道 */
const LAN_RD = new Set(['whoami', 'remote_flags', 'jobs', 'svc_info', 'edition_state', 'home_stats', 'live', 'overview', 'black_state', 'pause_list', 'dev_own', 'rl_get', 'hot_checks', 'wd', 'groups', 'connections', 'node_check', 'devices', 'netcheck', 'core_ps', 'dev_live'].map((m) => 'panel/' + m));
// st：0 没在用（at 上次核对的时间）、2 能用、3 这台路由器不支持（这次打开不再试）；busy == gen 表示正在核对（换一张家里通行证时照旧用旧的）
const LN = { st: 0, at: 0, ok: 0, gen: 0, busy: -1, ip: '', port: 0, lp: '', exp: 0, q: new Map(), id: 0, t: 0 };
const lanBridge = () => { try { return IN_APP && location.protocol === 'https:' && !LAN_HOME && !!window.RPLan && typeof window.RPLan.postMessage === 'function'; } catch (e) { return false; } };
function lanReset(again) { LN.gen++; if (LN.st !== 3) LN.st = 0; LN.lp = ''; LN.exp = 0; if (again) LN.at = 0; }
// App 原生通道：发一个请求到家里地址，回 { st: HTTP 状态（连不上是 0）, body }
// path 是 'wifi' 时只问手机现在连没连着 Wi-Fi（或有线），回 { wifi }
function lanCall(ip, port, path, body, tmo) {
	return new Promise((ok, no) => {
		const id = ++LN.id, t = setTimeout(() => { LN.q.delete(id); no(new Error('lan timeout')); }, tmo + 2000);
		LN.q.set(id, (m) => { clearTimeout(t); ok(m); });
		try {
			if (!window.RPLan.onmessage) window.RPLan.onmessage = (ev) => { let m = null; try { m = JSON.parse(ev.data); } catch (e) {} const f = m && LN.q.get(m.id); if (f) { LN.q.delete(m.id); f(m); } };
			window.RPLan.postMessage(JSON.stringify(path === 'wifi' ? { id, op: 'wifi' } : { id, ip, port, path, body, tmo }));
		} catch (e) { clearTimeout(t); LN.q.delete(id); no(e); }
	});
}
const lanNonce = () => { const a = new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a, (x) => '0123456789abcdefghijklmnopqrstuvwxyz'[x % 36]).join(''); };
async function lanCheck() {
	if (!lanBridge() || LN.busy === LN.gen || LN.st === 3 || !store.get('rp_dev') || (typeof LK !== 'undefined' && LK.on)) return;
	const g = LN.gen;
	LN.busy = g; LN.at = Date.now();
	try {
		// 手机没连 Wi-Fi（在外面用流量）：不用问路由器
		const w = await lanCall('', 0, 'wifi', '', 3000);
		if (g !== LN.gen) return;
		if (!w || !w.wifi) throw new Error('no wifi');
		const n = lanNonce(), r = await P('lan_pass', { n });
		if (g !== LN.gen) return;
		if (!r || !/^\d+\.\d+\.\d+\.\d+$/.test(r.ip || '') || !/^[a-z0-9]{32}$/.test(r.lp || '') || !/^[0-9a-f]{64}$/.test(r.chk || '')) throw new Error('bad');
		const h = await lanCall(r.ip, +r.port, 'lan', JSON.stringify({ jsonrpc: '2.0', id: ++seq, method: 'panel/lan_hi', params: { n }, client: 'panel' }), 4000);
		let j = null; try { j = JSON.parse(h.body); } catch (e) {}
		if (g !== LN.gen) return;
		if (h.st !== 200 || !j || !j.result || j.result.chk !== r.chk) throw new Error('not this router');
		// 过期时间按手机自己的钟算（路由器给的是它的钟，两边可能差几分钟）：家里通行证 1 小时，这里按 55 分钟
		Object.assign(LN, { st: 2, busy: -1, ok: Date.now(), ip: r.ip, port: +r.port, lp: r.lp, exp: Date.now() + 3300e3 });
	} catch (e) {
		if (g !== LN.gen) return;
		// 路由器还没装这一版（没有这个接口）、关了家里局域网打开面板：这次打开不再试
		LN.busy = -1; LN.st = /面板接口不存在|已关闭/.test(e && e.message || '') ? 3 : 0; LN.lp = ''; LN.exp = 0;
	}
}
// 该不该核对一次：没在用的 5 分钟最多试一次（换网络、回前台由 App 叫 rpNet 马上试）；在用的快过期了换一张
function lanKick() {
	if (LN.t || LN.busy === LN.gen || !lanBridge()) return;
	const due = (LN.st === 0 && Date.now() - LN.at > 300e3) || (LN.st === 2 && LN.exp - Date.now() < 300e3);
	if (due) LN.t = setTimeout(() => { LN.t = 0; lanCheck(); }, 800);
}
window.rpNet = () => { lanReset(true); lanKick(); };
// 这一批能不能走家里：家里直连能用、每一个都在名单里、都带着通行证
function lanFor(bodyObj) {
	if (LN.st !== 2 || LN.exp - Date.now() < 60e3) return false;
	const L = Array.isArray(bodyObj) ? bodyObj : [bodyObj];
	return L.length > 0 && L.every((x) => x && x.pass && LAN_RD.has(x.method));
}
// 走家里：成功回路由器的回答；不成（连不上、超时、不是 200、通行证不认）回 null，调用的地方改走隧道
async function lanPost(bodyObj, timeoutMs) {
	const g = LN.gen, L = Array.isArray(bodyObj) ? bodyObj : [bodyObj];
	const body = JSON.stringify(Array.isArray(bodyObj) ? L.map((x) => ({ ...x, pass: LN.lp })) : { ...bodyObj, pass: LN.lp });
	let h = null, j = null;
	try { h = await lanCall(LN.ip, LN.port, 'pass', body, Math.min(timeoutMs, 8000)); j = h && h.st === 200 ? JSON.parse(h.body) : null; } catch (e) {}
	const bad = !j || (Array.isArray(bodyObj) ? !Array.isArray(j) || j.some((x) => x && x.error && x.error.code === -32013) : !!(j.error && j.error.code === -32013));
	// 连不上（出门了）：5 分钟内不再试（换网络 App 会叫 rpNet）；通行证不认（路由器重启、锁屏）：马上重新核对，15 秒内刚核对过的就等 5 分钟，免得来回折腾
	if (bad) { if (g === LN.gen) { const ok = LN.ok; lanReset(); LN.at = j && Date.now() - ok > 15e3 ? 0 : Date.now(); } return null; }
	return j;
}
/* ---------- 6.0 第 6 项：手机钥匙 + 1 小时通行证 ----------
 * 平时的请求只带通行证（放在这个页面的会话存储里，关掉就没了），走 cgi-bin/mcp/pass；快过期或路由器重启作废了，
 * 就拿手机钥匙去换一张新的（路由器每 12 小时顺便给一把新钥匙）。旧手机还存着登录密钥的，第一次用时换成手机钥匙 */
const PS = { pass: '', exp: 0, p: null, lkp: null };
// 12/02 用户弹窗「两样都做」：安卓 App 里 1 小时内重开 App 沿用上次的通行证（App 每次重开会话存储都是空的，要多来回一趟）。
// 开了面板锁、托管版家里地址只放这次打开的（rp_once）不沿用。手机钥匙 rp_dev 本来就长期存在手机上，多存一张 1 小时的通行证不多暴露什么
const passKeep = () => { try { return /RouterPanelApp\//.test(navigator.userAgent) && sessionStorage.getItem('rp_once') !== '1' && !(JSON.parse(localStorage.getItem('rp_lock') || 'null') || {}).on; } catch (e) { return false; } };
try {
	let o = JSON.parse(sessionStorage.getItem('rp_pass') || 'null');
	if (!o) { o = passKeep() ? JSON.parse(localStorage.getItem('rp_pass_app') || 'null') : null; if (!passKeep()) localStorage.removeItem('rp_pass_app'); }
	if (o && o.exp > Date.now() + 60e3 && /^[a-z0-9]{32}$/.test(o.pass)) { PS.pass = o.pass; PS.exp = o.exp; }
} catch (e) {}
function passClear() { PS.pass = ''; PS.exp = 0; try { sessionStorage.removeItem('rp_pass'); localStorage.removeItem('rp_pass_app'); } catch (e) {} lanReset(true); } // 通行证作废了（锁上、退出、路由器重启）：家里通行证一起作废，过一会儿重新核对
const oldToken = () => store.get('rp_token') || store.get('cmcp_token');
// 托管版还是自建版（以前用「有没有手机钥匙」判断，6.0 起两种都有手机钥匙了）：路由器 whoami 说的为准，还没问过就看有没有官网地址
const isHosted = () => { const h = store.get('rp_host'); return h ? h === '1' : !!store.get('rp_hub'); };
function forgetToken() { store.del('rp_token'); store.del('cmcp_token'); }
// 拿手机钥匙换通行证（同时只换一次）
function passGet() {
	if (PS.pass && PS.exp - Date.now() > 60e3) return Promise.resolve(PS.pass);
	// 正在换的那张没带面板锁密码，这次带了：等它结束再单独换一次（不然密码白输）
	if (PS.p && PS.lkp) { const prev = PS.p; return prev.catch(() => {}).then(() => passGet()); }
	if (PS.p) return PS.p;
	PS.p = (async () => {
		const lkp = PS.lkp; PS.lkp = null;
		// 手上的通行证还没过期就一起带上：路由器知道是接着用，开了面板锁也不用再输密码
		const prev = PS.pass && PS.exp > Date.now() ? PS.pass : undefined;
		const j = await rpcPost('cgi-bin/mcp/pass', { jsonrpc: '2.0', id: ++seq, method: 'panel/pass_new', params: { dev: store.get('rp_dev'), lkp: lkp || undefined, prev }, client: 'panel' }, 20000, true);
		rpcResult(j);
		if (j.result.dev) store.set('rp_dev', j.result.dev); // 路由器给了新钥匙
		PS.pass = j.result.pass; PS.exp = j.result.exp;
		try { const v = JSON.stringify({ pass: PS.pass, exp: PS.exp }); sessionStorage.setItem('rp_pass', v); if (passKeep()) localStorage.setItem('rp_pass_app', v); else localStorage.removeItem('rp_pass_app'); } catch (e) {}
		forgetToken(); // 换到了通行证：旧的登录密钥不用再留在手机上
		return PS.pass;
	})().finally(() => { PS.p = null; });
	return PS.p;
}
// 12/02 用户弹窗「两样都做」：脚本一跑就去换通行证，不等页面画完（首页第一个请求接着用这一次，省掉等待）。
// 只在已经有手机钥匙、没开面板锁、不是官网开票 / 家里免密打开 / 登录地址这几种要先换钥匙的打开方式时
try { if (store.get('rp_dev') && !oldToken() && !pendOpen && !pendLan && !/^#(login|code|open|lopen)=/.test(location.hash) && !(JSON.parse(localStorage.getItem('rp_lock') || 'null') || {}).on && !(PS.pass && PS.exp - Date.now() > 60e3)) passGet().catch(() => {}); } catch (e) {}
// 旧手机（6.0 以前直接存着登录密钥）或刚扫码 / 粘贴登录地址：用登录密钥换这台手机的钥匙
let DFT = null;
function devFromToken(pw) {
	if (DFT && pw == null) return DFT;
	DFT = (async () => {
		const fresh = (() => { try { return sessionStorage.getItem('rp_fresh') === '1'; } catch (e) { return false; } })();
		const j = await rpcPost('cgi-bin/mcp/' + encodeURIComponent(oldToken() || ''), { jsonrpc: '2.0', id: ++seq, method: 'panel/pass_login', params: { name: loginDevName(), migrate: !fresh || undefined, pw: pw || undefined }, client: 'panel' }, 30000, false);
		rpcResult(j);
		store.once(false); store.set('rp_dev', j.result.dev); store.set('rp_host', '0'); forgetToken(); token = j.result.dev;
		try { sessionStorage.removeItem('rp_fresh'); } catch (e) {}
		return j.result.dev;
	})().finally(() => { DFT = null; });
	return DFT;
}
/* 12/02 合并请求（用户定的这批第 4 项）：这几个读得快的（路由器那边慢的已经改成先回缓存）在 12 毫秒内一起发起的，合成一个请求发过去
   （JSON-RPC 的数组，路由器 90-rpc.uc 一个一个回答，6.0.0 起就有），省掉每个请求各开一次路由器程序、各走一趟隧道。
   只有一个就照旧单发；回来的不是数组、少了哪个、通行证过期的，那几个各自再单独发一次 */
const BATCH_OK = new Set(['whoami', 'remote_flags', 'jobs', 'update_check', 'notices', 'fb_replies', 'svc_info', 'ai_asks', 'edition_state', 'home_stats', 'live', 'overview', 'black_state', 'pause_list', 'dev_own', 'rl_get', 'hot_checks'].map((m) => 'panel/' + m));
let BQ = null;
function rpcBatch(method, params, tmo, read, pass) {
	return new Promise((ok, no) => {
		if (!BQ) { BQ = { items: [], pass }; setTimeout(batchGo, 12); }
		if (BQ.pass !== pass) return rpcSolo(method, params, tmo, read, pass).then(ok, no);
		BQ.items.push({ method, params, tmo, read, ok, no, id: ++seq });
	});
}
async function rpcSolo(method, params, tmo, read, pass) {
	const j = await rpcPost('cgi-bin/mcp/pass', { jsonrpc: '2.0', id: ++seq, method, params: params || {}, client: 'panel', pass }, tmo, read);
	if (j.error && j.error.code === -32013) { if (PS.pass === pass) passClear(); return rpcOnce(method, params, tmo, read, true); }
	return rpcResult(j, method).result;
}
async function batchGo() {
	const b = BQ; BQ = null;
	if (!b || !b.items.length) return;
	const L = b.items;
	if (L.length === 1) { const x = L[0]; return rpcSolo(x.method, x.params, x.tmo, x.read, b.pass).then(x.ok, x.no); }
	let arr = null;
	try {
		arr = await rpcPost('cgi-bin/mcp/pass', L.map((x) => ({ jsonrpc: '2.0', id: x.id, method: x.method, params: x.params || {}, client: 'panel', pass: b.pass })), Math.max(...L.map((x) => x.tmo)), L.every((x) => x.read));
	} catch (e) { L.forEach((x) => x.no(e)); return; }
	const by = new Map(Array.isArray(arr) ? arr.filter((j) => j && j.id != null).map((j) => [j.id, j]) : []);
	for (const x of L) {
		const j = by.get(x.id);
		if (!j || (j.error && j.error.code === -32013)) { if (j && PS.pass === b.pass) passClear(); rpcOnce(x.method, x.params, x.tmo, x.read, true).then(x.ok, x.no); continue; }
		try { x.ok(rpcResult(j, x.method).result); } catch (e) { x.no(e); }
	}
}
async function rpcOnce(method, params, timeoutMs, read, again) {
	if (!store.get('rp_dev')) { if (!oldToken()) throw new AuthError('未登录'); await devFromToken(); }
	// 锁着的时候只有锁屏自己的请求能向路由器领通行证（不然后台的刷新会盖掉锁屏上「要等多久」之类的提示，也不该在锁着时取数据）
	if (LK.on && !/^panel\/(pass_drop|lock_set|lock_check|lock_fp)$/.test(method)) throw new LockError('面板已锁定 请先解锁');
	const pass = await passGet();
	// 12/02 打开面板时的一串小请求合成一次发（路由器 6.0 起就认一次发好几个），没合上的照旧一个一个发
	if (!again && BATCH_OK.has(method)) return rpcBatch(method, params, timeoutMs, read, pass);
	const j = await rpcPost('cgi-bin/mcp/pass', { jsonrpc: '2.0', id: ++seq, method, params: params || {}, client: 'panel', pass }, timeoutMs, read);
	// 通行证过期了（路由器重启、锁屏作废）：换一张再试一次
	if (j.error && j.error.code === -32013 && !again) { if (PS.pass === pass) passClear(); return rpcOnce(method, params, timeoutMs, read, true); }
	return rpcResult(j, method).result;
}
// 路由器的回答：出错就按错误码报出来
function rpcResult(j, method) {
	const e = j && j.error;
	if (!e) return j;
	if (e.code === -32010 || e.code === -32011) {
		const d = e.data || {};
		if (e.code === -32010) { store.del('rp_dev'); passClear(); }
		if (d.need_code === false) { forgetToken(); logout(e.message); throw new AuthError(e.message); } // 自建版：手机钥匙失效了，重新打开登录地址
		needCode(d, e.message); throw new NeedCodeError(e.message);
	}
	if (e.code === -32014) { const err = new LockError(e.message, e.data); try { lkNeedPin(err); } catch (x) {} throw err; }
	if (e.code === -32015) throw new NeedPwError(e.message);
	// 6.0 第 94 项：托管服务到期 / 停用：路由器只回答看状态、输续期码
	if (e.code === -32016) { try { svcOffPop(e.message); } catch (x) {} const err = new Error(e.message); err.quiet = true; throw err; }
	// 6.0 第 60 项：这台路由器开不了这个功能（路由器那边已经记下，下次兼容情况上报时报）：弹一个小卡片，能直接「报告这个问题」
	if (e.code === -32020) { try { compatFailPop(e.message, method); } catch (x) {} const err = new Error(e.message); err.quiet = true; throw err; }
	throw new Error(e.message);
}
async function rpcPost(path, bodyObj, timeoutMs, read) {
	// 12/06 App 在家直连：只读名单里的先走家里，不成马上改走隧道
	if (path === 'cgi-bin/mcp/pass') {
		lanKick();
		if (lanFor(bodyObj)) { const j = await lanPost(bodyObj, timeoutMs); if (j) return j; }
	}
	const ctl = new AbortController();
	const timer = setTimeout(() => ctl.abort(), timeoutMs);
	const rel = relayFor(path);
	const body = JSON.stringify(bodyObj);
	let r;
	try {
		if (rel && relayOn()) {
			try { r = await rpcFetch(rel, body, ctl.signal); }
			catch (e) { RL.on = false; throw e; }
			// 不是中转回来的（比如这台路由器的托管服务停了）：别当成路由器的回答，下次改回直连
			if (r.headers.get('x-cmcp-relay') !== '1') { RL.on = false; throw new TypeError('relay'); }
		} else {
			if (RL.on) RL.on = false; // 中转 10 分钟到了：先试直连
			try { r = await rpcFetch('../' + path, body, ctl.signal); }
			catch (e) {
				// 直连连不上：只读的请求顺便试一下官网中转（会改东西的请求不重发，免得执行两次）
				if (!rel || !read || navigator.onLine === false) throw e;
				const c2 = new AbortController(), t2 = setTimeout(() => c2.abort(), Math.min(timeoutMs, 15000));
				try { r = await rpcFetch(rel, body, c2.signal); } catch (x) { throw e; } finally { clearTimeout(t2); }
				if (r.headers.get('x-cmcp-relay') !== '1') throw e;
				relayStart();
			}
		}
	} catch (e) {
		if (e.name === 'AbortError') throw new OfflineError('请求超时 路由器未响应', '超时');
		if (navigator.onLine === false) throw new OfflineError('手机当前未联网', '手机未联网');
		throw new OfflineError('无法连接路由器 网络已断开或路由器正在重启', '离线');
	} finally { clearTimeout(timer); }
	if (r.status === 404) throw new AuthError('密钥无效');
	if (r.status === 530) throw new OfflineError('隧道已断开（Cloudflare 1033）\n路由器未连接 Cloudflare 可能是断电、断网或隧道掉线 1 分钟内自动重连', '隧道断开');
	// 502 有两种情况：路由器刚断电/断网（Cloudflare 还没发现隧道没了），或面板服务卡住；从手机这边分不清
	if (r.status === 502 || r.status === 503) throw new OfflineError('路由器未响应\n可能刚断电或断网 也可能是面板服务无响应 看门狗会自动重启服务', '无响应');
	if (r.status === 504 || r.status === 524) throw new OfflineError('路由器处理超时 请稍后重试', '超时');
	// 托管版换成本地版以后，专属网址指向一个空地址，Cloudflare 回 522（用户 11/28 17:49 截图「路由器返回 522」）
	if (r.status === 522 && isHosted()) throw new OfflineError('路由器当前是本地版 仅限连接家里 Wi-Fi 时使用', '本地版');
	if (!r.ok) throw new Error('路由器返回 ' + r.status);
	return r.json();
}
const P = (m, a, t) => rpc('panel/' + m, a, t);
// 在外面打开本地版的专属网址：说一次怎么办，能直接去官网换成 AI 版（用户 11/28 17:49）
let localOutShown = false;
function localOut() {
	if (localOutShown || document.querySelector('.modal')) return;
	localOutShown = true;
	const hub = (store.get('rp_hub') || 'https://yrlove520.com').replace(/\/$/, ''), sub = (/^([a-z2-9]{8})\./.exec(location.hostname) || [])[1] || 'local';
	modal(`<h3>路由器现在是本地版</h3><p class="muted" style="margin:6px 0 0;line-height:1.6;text-wrap:pretty">仅限连接家里 Wi-Fi 时使用家里的地址打开<br>在外面使用请切换到 AI 版</p>
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">知道了</button><button class="btn primary" data-v="go">切换到 AI 版</button></div>`, null, { compact: true }).then((v) => {
		if (v !== 'go') return;
		const u = hub + '/app?ed=' + sub;
		if (IN_APP) location.href = u; else window.open(u, '_blank', 'noopener');
	});
}
// 面板脚本出错（5.0）：经路由器转给开发者（只带错误本身、手机型号和屏幕大小）；同一条只报一次，一次打开最多报 3 条
const errSent = new Set();
function reportErr(msg, stack, where) {
	try {
		msg = String(msg || '').slice(0, 300);
		if (!msg || errSent.has(msg) || errSent.size >= 3 || /ResizeObserver loop|Script error\.?$|NetworkError|Failed to fetch|Load failed|OfflineError|请求超时/.test(msg)) return;
		errSent.add(msg);
		const ua = navigator.userAgent, dev = /iPhone|iPad/.test(ua) ? '苹果' : /Android/.test(ua) ? '安卓' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : '其它';
		const br = /EdgA?\//.test(ua) ? 'Edge' : /MicroMessenger/.test(ua) ? '微信' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '浏览器';
		P('client_error', { msg, stack: String(stack || '').slice(0, 800), where: String(where || '').replace(/[?#].*$/, '').slice(-120), page: typeof page === 'string' ? page : '', ua: dev + ' · ' + br, w: innerWidth, h: innerHeight }).catch(() => {});
	} catch (e) {}
}
addEventListener('error', (e) => { if (e && e.message) reportErr(e.message, e.error && e.error.stack, e.filename); });
// 没接住的 Promise：只报程序本身的错（TypeError 这类）；路由器回的业务错误、断网不报
addEventListener('unhandledrejection', (e) => { const r = e && e.reason; if (r instanceof TypeError || r instanceof ReferenceError || r instanceof RangeError || r instanceof SyntaxError) reportErr(r.message, r.stack, location.pathname); });
async function tool(name, args, timeoutMs) {
	const res = await rpc('tools/call', { name, arguments: args || {} }, timeoutMs);
	const text = (res.content && res.content[0] && res.content[0].text) || '';
	if (res.isError) throw new Error(text.replace(/^出错：/, ''));
	return text;
}

/* ---------- 格式化 ---------- */
function bytes(n) {
	n = +n || 0;
	if (n < 1024) return [n.toFixed(0), 'B'];
	const u = ['KB', 'MB', 'GB', 'TB', 'PB']; let i = -1;
	do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
	return [n >= 100 ? n.toFixed(0) : n.toFixed(1), u[i]];
}
const B = (n) => bytes(n).join(' ');
const rate = (n) => { const [v, u] = bytes(n); return `${v}<span class="unit">${u}/s</span>`; };
function dur(s) {
	s = Math.floor(+s || 0);
	const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return d ? `${d} 天 ${h} 小时` : h ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}
const ts = (t) => t ? new Date(t * 1000).toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const ago = (iso) => { if (!iso) return '—'; const s = (Date.now() - new Date(iso).getTime()) / 1000; return s < 60 ? '刚刚' : s < 3600 ? Math.round(s / 60) + ' 分钟前' : s < 86400 ? Math.round(s / 3600) + ' 小时前' : Math.round(s / 86400) + ' 天前'; };
function delayPill(d) {
	if (d == null) return '<span class="pill">未测</span>';
	if (d === 0) return '<span class="pill red">超时</span>';
	return `<span class="pill ${d < 200 ? 'good' : d < 500 ? 'warnc' : 'red'}">${d} ms</span>`;
}
const base = (p) => String(p || '').split('/').pop();

/* ---------- 提示与弹窗 ---------- */
let toastT = 0, toastX = 0;
let TOAST_MUTE = '';
/* 提示左边的图标（12/03 用户「打勾动效整体出现 0.6 秒，打勾动效慢点」）：照 design/motion-1202 演示用 SVG 描边——
   成功：绿圆 0.3 秒弹出，勾从 0.15 秒沿笔画画到 0.6 秒；出错 / 提醒：感叹号竖线画下来、点再弹出，出错整条轻晃两下；
   转圈的接着出结果：圈收拢成实心圆再画（不一下子换掉）。pathLength=1 让虚线长度按 0–1 算，不用量路径多长 */
const TIC = {
	ok: '<svg viewBox="0 0 24 24"><path class="tk" pathLength="1" d="M5.5 12.5l4.2 4.2 8.8-9.4"/></svg>',
	ex: '<svg viewBox="0 0 24 24"><path class="tk" pathLength="1" d="M12 6.5v7"/><circle class="td" cx="12" cy="17.6" r="1.7"/></svg>'
};
// act：{ t: '重试', fn } 右边带一个按钮（失败时用），带按钮的多留一会儿
function toast(s, err, act) {
	if (err && SVC_POP && /托管服务已?(到期|停用)/.test(String(s))) return; // 到期卡片已经说了，不再重复弹
	s = String(s ?? '');
	if (err && TOAST_MUTE && s === TOAST_MUTE) return; // 已经弹过「开不了这个功能」的卡片，不再重复提示
	// 以「…」结尾的是进行中（「正在卸载…」「读取中…」）：转圈，等结果出来再换掉（最多留 20 秒）
	const busy = !err && /…$/.test(s);
	const t = $('toast'), dur = busy ? 20000 : act ? 7000 : Math.min(7000, 2800 + Math.max(0, s.length - 24) * 60);
	const shown = !t.classList.contains('hidden') && !t.classList.contains('out'), wasBusy = shown && t.classList.contains('busy');
	clearTimeout(toastT); clearTimeout(toastX);
	t.querySelector('span').textContent = s;
	const ob = t.querySelector('button'); if (ob) ob.remove();
	if (act) { const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = act.t; bt.onclick = (e) => { e.stopPropagation(); toastHide(); act.fn(); }; t.appendChild(bt); }
	t.querySelector('.tic').innerHTML = busy ? '' : err ? TIC.ex : TIC.ok;
	t.className = 'toast' + (err === 'warn' ? ' warn' : err ? ' err' : busy ? ' busy' : ' ok') + (wasBusy && !busy ? ' fromb' : '');
	void t.offsetWidth;
	t.classList.add(shown ? 're' : 'in');
	try { LQ.tt = performance.now(); } catch (e) {} // 刚关掉的弹窗收进这个胶囊里（39-liquid.js）
	toastT = setTimeout(toastHide, dur);
}
function toastHide() {
	const t = $('toast');
	clearTimeout(toastT);
	if (t.classList.contains('hidden') || t.classList.contains('out')) return;
	t.classList.add('out');
	toastX = setTimeout(() => { t.className = 'toast hidden'; }, 260);
}
$('toast').onclick = toastHide;
// 往上推一下收走
{ let y = null; const t = $('toast'); t.addEventListener('touchstart', (e) => { y = e.touches[0].clientY; }, { passive: true }); t.addEventListener('touchmove', (e) => { if (y !== null && y - e.touches[0].clientY > 14) { y = null; toastHide(); } }, { passive: true }); }
/* ---------- 返回（6.0 第 68 项）：手机侧滑、返回键、电脑后退键都回到上一步 ----------
   每打开一页、一个弹窗、侧边栏，就在浏览器历史里记一步；按返回时先关弹窗 / 侧边栏，再回上一页；
   有没保存的修改先问。只有用户点出来的才记（浏览器不认没点过的历史，乱记会让返回直接退出）。 */
const HS = { skip: 0, pend: null, id: 0, ready: false, cur: {} };
const ANDROID = /Android/i.test(navigator.userAgent), IN_APP = /RouterPanelApp\//.test(navigator.userAgent);
const hsS = () => { try { return history.state && history.state.cmcp ? history.state : {}; } catch (e) { return {}; } };
const hsAct = () => !navigator.userActivation || navigator.userActivation.isActive;
function hsSet(st, push) { st = Object.assign({ cmcp: 1 }, st); try { history[push ? 'pushState' : 'replaceState'](st, ''); HS.cur = st; } catch (e) {} }
// 刚关掉的弹窗 / 侧边栏那一步还没退掉，接着又打开了别的：直接把那一步换成新的，不多记一步
function hsAdopt(st) { if (!HS.pend) return false; clearTimeout(HS.pend.t); HS.pend = null; hsSet(st); return true; }
function hsOpen(m) {
	if (!HS.ready || m.dataset.hid) return;
	const id = 'm' + ++HS.id; m.dataset.hid = id;
	if (!hsAdopt({ p: page, m: id }) && hsAct()) hsSet({ p: page, m: id }, true);
}
// 用按钮关掉的：把它那一步退掉（下一个事件循环再退，好让紧接着打开的弹窗接上）
function hsGone(key, val) {
	if (hsS()[key] !== val) return;
	if (HS.pend) clearTimeout(HS.pend.t);
	HS.pend = { t: setTimeout(() => { HS.pend = null; if (hsS()[key] === val) { HS.skip++; history.back(); } }, 0) };
}
const hsShut = (m) => { if (m.dataset.hid && !m.dataset.hgone) { m.dataset.hgone = 1; hsGone('m', m.dataset.hid); } };
function hsNav(p, how) {
	if (how === 'pop') return;
	if (how === 'boot') { HS.ready = true; hsSet({ p, root: 1 }); return; }
	if (!HS.ready || p === page) return;
	// 12/07 从菜单（侧边菜单、底部快捷栏、快捷里的页面）进的记 mr：左上角照旧是菜单按钮；从别的页面点进来的左上角是返回
	const st = how === 'menu' ? { p, mr: 1 } : { p };
	if (hsAdopt(st) || hsS().side) return hsSet(st);
	if (hsAct()) hsSet(st, true);
}
/* ---------- 12/07 左上角返回按钮（用户：「有些地方点进去的话，建议加个返回按钮。这样也可以方便苹果用户或者浏览器要不然就是电脑」）----------
   从别的页面点进来的（特色功能 → Wi-Fi、首页卡片 → 实时监控……）：左上角菜单按钮换成返回按钮（菜单图标转着缩小，返回从右边弹进来），点了回上一页；
   从菜单进的（侧边菜单、底部快捷栏、快捷里的页面）和刚打开面板的那页：照旧是菜单按钮。全部页面都一样，判断看这一步历史记录（hsS） */
// 12/08 安卓第一页垫的那一步（guard，用来提示「再按一次退出」）也算第一页：不然从别的页面退回首页，左上角还是返回
// 首页（main）是第一页：不管从哪回来（远程页面「回到路由器面板」、没权限被送回来）左上角都是菜单
const hsSub = () => { const s = hsS(); return !!(HS.ready && page !== 'main' && s.cmcp && s.p === page && !s.root && !s.guard && !s.mr && !s.m && !s.side); };
function topBack() {
	const t = $('tbl'); if (!t) return;
	const sub = hsSub(); HS.pst = hsS(); // 记下这一页的那一步：按返回又选了留下时原样补回（不然「从菜单进」的标记会丢）
	t.classList.toggle('sub', sub);
	$('backBtn').tabIndex = sub ? 0 : -1; $('menuBtn').tabIndex = sub ? -1 : 0;
	$('menuBtn').setAttribute('aria-hidden', sub ? 'true' : 'false'); $('backBtn').setAttribute('aria-hidden', sub ? 'false' : 'true');
}
$('backBtn').onclick = () => { if (hsSub()) history.back(); else go('home', 'menu'); };
// opts.compact：打开面板时自己弹出来的（强制更新、重要公告、反馈有回复）——手机上也是居中的小卡片，不占满屏幕；
// 长内容放在卡片里的 .cscroll 里上下滑，按钮一直在下面
// 打开面板时要自己弹出来的（新手引导、强制更新、重要公告、反馈回复）一个接一个：前一个关掉马上出下一个（用户 11/26）
const popBusy = () => !!document.querySelector('.modal, .tour');
function popFree() { if (!popBusy()) dispatchEvent(new Event('cmcp-popfree')); }
function modal(html, onMount, opts) {
	return new Promise((resolve) => {
		const m = document.createElement('div');
		m.className = 'modal' + (opts && opts.compact ? ' compact' : '') + (opts && opts.cls ? ' ' + opts.cls : '');
		m.innerHTML = `<div class="modalbox" role="dialog">${html}</div>`;
		const close = (v) => {
			if (m.classList.contains('closing')) return;
			m.classList.add('closing');
			try { lqClose(m); } catch (e) {} // 缩回点的那一行（39-liquid.js）
			hsShut(m);
			setTimeout(() => { m.remove(); popFree(); }, 285);
			resolve(v);
		};
		m.addEventListener('click', (e) => {
			if (e.target === m) return m.dataset.lock ? null : m.dataset.typed ? lqNudge(m) : m._pop ? m._pop() : close(null); // _pop：在里面那一页时先退回上一页
			const b = e.target.closest('[data-v]');
			if (b) close(b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v);
		});
		m._close = close; // 往下拖关掉时用（39-motion.js）
		if (opts && opts.from) { m._from = opts.from; m._share = opts.share; } // 从哪一行长出来、哪几样直接长过去（图标、名字）
		document.body.appendChild(m);
		if (onMount) onMount(m, close);
		try { lqOpen(m); lqGrow(m.firstElementChild); } catch (e) {} // 7.1.1 从点的那里长出来（39-liquid.js）
	});
}
// 6.0 第 88 项：「更多」菜单——卡片上只留常用按钮，其余放这里，按用途分组（每组一块圆角卡片，组名在上面）。
// groups：[{ t: 组名（可空）, items: [{ v, ic（svg 路径或整段 svg）, t, sub, danger }] }]，返回点的那项的 v
const mIc = (d) => (d.startsWith('<svg') ? d : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
const moreSheet = (head, groups) => modal(`<div class="sheethead"><div class="mhead">${head.ic || ''}<div style="min-width:0"><h3 class="ell" style="margin:0">${esc(head.t)}</h3>${head.sub ? `<span class="muted" style="font-size:13px">${esc(head.sub)}</span>` : ''}</div></div><button class="btn sm lqx" data-v="close">关闭</button></div>
	${groups.map((g) => ({ ...g, items: (g.items || []).filter(Boolean) })).filter((g) => g.items.length).map((g) => `<div class="mgrp">${g.t ? `<div class="mgt">${esc(g.t)}</div>` : ''}<div class="mlist">${g.items.map((x) => `<button class="mact${x.danger ? ' danger' : ''}" data-v="${esc(x.v)}"><i>${mIc(x.ic)}</i><span><b>${esc(x.t)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`).join('')}</div></div>`).join('')}`, (m) => lqSlide(m), { cls: 'nar' });
// opts.compact：从居中小卡片里再问一次时也用居中小卡片，盖在上面（不从底下弹出来跟卡片叠在一起：用户 11/27）
const confirmBox = (title, text, ok = '确定', danger = false, opts) => ldAsk(modal(
	`<h3>${esc(title)}</h3>${text ? `<div class="notice cfm">${esc(text)}</div>` : ''}
	<div class="btngrid"><button class="btn" data-v="false">取消</button><button class="btn ${danger ? 'danger' : 'primary'}" data-v="true">${esc(ok)}</button></div>`, null, { ...opts, cls: 'nar cfb' }));
const textBox = (title, text) => modal(
	`<div class="sheethead"><h3>${esc(title)}</h3><div class="actions" style="flex-wrap:nowrap"><button class="btn sm" data-copy>复制</button><button class="btn sm lqx" data-v="close">关闭</button></div></div><pre class="out">${esc(text)}</pre>`,
	(m) => { m.querySelector('[data-copy]').onclick = () => copyText(text); });
const promptBox = (title, ph, val = '') => ldAsk(modal(
	`<h3>${esc(title)}</h3><input class="input" placeholder="${esc(ph)}" value="${esc(val)}" autocapitalize="off" spellcheck="false">
	<div class="btngrid"><button class="btn" data-v="false">取消</button><button class="btn primary" data-ok>确定</button></div>`,
	(m, close) => {
		const i = m.querySelector('input');
		const ok = () => close(i.value.trim());
		m.querySelector('[data-ok]').onclick = ok;
		i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
		setTimeout(() => i.focus(), 60);
	}, { cls: 'nar' })).then((v) => (v === false || v === null ? null : v));
async function copyText(t) {
	try { await navigator.clipboard.writeText(t); toast('已复制'); }
	catch (e) {
		const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select();
		try { document.execCommand('copy'); toast('已复制'); } catch (x) { toast('复制失败 请长按选择', true); }
		a.remove();
	}
}
function download(url, name) {
	const a = document.createElement('a'); a.href = url; a.download = name || ''; a.rel = 'noopener';
	document.body.appendChild(a); a.click(); a.remove();
}
function pickFile(accept) {
	return new Promise((resolve) => {
		const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept;
		i.onchange = () => resolve(i.files && i.files[0] || null);
		i.click();
	});
}
const readText = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('读取文件失败')); r.readAsText(f); });
const readB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => no(new Error('读取文件失败')); r.readAsDataURL(f); });

// again：连不上路由器的，提示里带「重试」（7.1.1 第 36 项）；填错、没权限这类再点一次也一样，不带
function handleErr(e, again) {
	if (e instanceof NeedCodeError) return;
	if (e instanceof AuthError) return logout('密钥已失效 请重新粘贴连接地址');
	toast(e.message || String(e), true, again && e instanceof OfflineError ? { t: '重试', fn: again } : undefined);
}
// 加载中（用户 11/27）：不用最上面的加载线了，统一用刷新胶囊「正在刷新」，超过 4 秒后面加「内容较多请耐心等待」
// 切模式、换节点、重启插件这类没有按钮可转圈的操作（busy 不带按钮）写「正在处理」，不写「正在刷新」（11/27 全面检查第 9 条）
let loadN = 0, loadW = 0, loadT = 0, loadSlow = 0, loadLong = false;
const ptrText = (t) => { const s = $('ptr').lastElementChild; if (s.textContent !== t) s.textContent = t; };
const ldText = () => loadW > 0 ? (loadLong ? '正在处理 请稍候' : '正在处理') : (loadLong ? '正在刷新 内容较多请稍候' : '正在刷新');
// 在等你点确认、输内容的时候不转圈：切模式这类操作先弹确认框，原来确认框开着时上面就写「正在处理」（11/27 修第 9 条时发现）
let ldAskN = 0;
function ldAsk(p) {
	ldAskN++; if ($('ptr').classList.contains('run')) ldHide();
	return p.finally(() => { ldAskN--; if (!ldAskN && loadN > 0) ldShow(); });
}
function ldShow() {
	if (ldAskN) return;
	const el = $('ptr'); el.classList.remove('ready'); el.classList.add('run'); el.style.setProperty('--py', '1'); loadLong = false; ptrText(ldText());
	clearTimeout(loadSlow); loadSlow = setTimeout(() => { loadLong = true; ptrText(ldText()); }, 4000);
}
function ldHide() { clearTimeout(loadSlow); loadLong = false; const el = $('ptr'); el.classList.remove('run', 'pull', 'ready'); el.style.setProperty('--py', '0'); }
// now：用户自己点的刷新马上显示；页面加载等 0.12 秒（很快就好的不闪一下）。work：是在处理一个操作（不是刷新）
function loadOn(now, work) {
	if (work) loadW++;
	if (loadN++ === 0) { if (now) ldShow(); else loadT = setTimeout(ldShow, 120); }
	else if ($('ptr').classList.contains('run')) ptrText(ldText());
}
function loadOff(work) {
	if (work && loadW > 0) loadW--;
	if (--loadN <= 0) { loadN = 0; loadW = 0; clearTimeout(loadT); ldHide(); }
	else if ($('ptr').classList.contains('run')) ptrText(ldText());
}
async function busy(btn, fn, label) {
	const old = btn ? btn.innerHTML : '';
	if (btn) { btn.disabled = true; if (label !== false) btn.innerHTML = '<span class="spin">↻</span>' + (label ? ' ' + esc(label) : ''); }
	else loadOn(false, true);
	try { return await fn(); } catch (e) { handleErr(e, !btn ? () => busy(null, fn, label) : btn.isConnected && btn.type !== 'checkbox' ? () => { if (btn.isConnected) btn.click(); } : null); } finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } else loadOff(true); }
}
// 连不上时的云端查询、网络诊断要几秒：回来时已经重新连上了，就不再把状态改回「连不上」
const isOnline = () => $('statusDot').classList.contains('on');
/* 输入法（12/03 晚，用户截图：手机上限速弹窗的输入框被输入法挡住）：
   安卓 Chrome / Edge 108 起默认不缩小页面，贴底的弹窗留在键盘下面；head 里 interactive-widget=resizes-content 让页面跟着缩小（App 那边自己让出键盘高度）。
   不认它的（iOS Safari、部分国产浏览器）：用 visualViewport 算键盘挡住页面底部多少（--kb），弹窗底下垫高这么多。
   键盘开着时（html.kbon）底部导航淡出，不占输入区；输入框滚到看得见的地方 */
{
	const R = document.documentElement, vv = window.visualViewport;
	let H0 = innerHeight, on = false, q = 0;
	const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/i.test(a.type || ''))); };
	const kb = () => {
		q = 0;
		const t = typing();
		if (!t) H0 = innerHeight; // 没在打字：现在的高度就是没有键盘的高度（转屏也跟着更新）
		const cover = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0, shrunk = H0 - innerHeight;
		const now = t && (cover > 80 || shrunk > 80);
		R.style.setProperty('--kb', (now && cover > 80 ? cover : 0) + 'px');
		if (now !== on) {
			on = now; R.classList.toggle('kbon', on);
			if (on) requestAnimationFrame(() => { const a = document.activeElement; try { a && a.scrollIntoView({ block: 'nearest' }); } catch (e) {} });
		}
	};
	const later = () => { if (!q) q = requestAnimationFrame(kb); };
	addEventListener('resize', later);
	if (vv) { vv.addEventListener('resize', later); vv.addEventListener('scroll', later); }
	document.addEventListener('focusin', () => setTimeout(later, 50));
	document.addEventListener('focusout', () => setTimeout(later, 50));
}
// 网络诊断的结果留 30 秒：离线时首页每几秒刷新一次，不用每次都重新测，状态也不会来回跳
let DG = { at: 0, v: null };
function setStatus(ok, text) {
	// 在线 / 离线变了：颜色过渡，圆点轻弹一下（12/03）；没变不动
	const sd = $('statusDot'), nc = 'dot ' + (ok ? 'on' : 'off'), was = sd.className.replace(/\s*pop\b/, '');
	if (was !== nc && /\b(on|off)\b/.test(was)) { sd.className = nc; void sd.offsetWidth; sd.className = nc + ' pop'; } else if (was !== nc) sd.className = nc;
	$('statusText').textContent = text;
	$('statusPill').setAttribute('aria-label', '状态 ' + text + ' 点按刷新');
}
/* 顶栏（6.0 第 76 项；11/26 改成「设备身份」样式）：左边 logo（点了打开菜单），旁边粗体是路由器名，下面一行「● 在线 · 页面名」。
   放不下时先藏路由器名后面的插件状态，再把「在线」收成一个点，最后字小一号（logo 是菜单按钮，不藏） */
function fitTop() {
	const tb = $('topbar'), t = $('pageTitle'), s = $('topSub'); if (!tb || !t || !s) return;
	const over = () => t.scrollWidth > t.clientWidth + 1 || s.scrollWidth > s.clientWidth + 1;
	tb.classList.remove('tight1', 'tight2', 'tight3', 'tight4');
	if (over()) tb.classList.add('tight4'); // 副标题只留型号（插件状态概览页里有）
	if (over()) tb.classList.add('tight2'); // 状态收成一个点
	if (over()) tb.classList.add('tight3'); // 再不够：标题字小一号
}
{
	let q = 0; const fit = () => { if (!q) q = requestAnimationFrame(() => { q = 0; fitTop(); }); };
	try { const mo = new MutationObserver(fit); ['pageTitle', 'topSub', 'statusText'].forEach((id) => $(id) && mo.observe($(id), { childList: true, characterData: true, subtree: true })); } catch (e) {}
	addEventListener('resize', fit);
	// 点「● 在线」刷新（电脑上没有下拉，这是刷新的入口；手机上也能用）
	// 点「在线」：跟下拉一样，显示刷新胶囊「正在刷新」（用户 11/27）
	const st = () => { if (!ptrBusy) ptrRun(); };
	$('statusPill').addEventListener('click', st);
	$('statusPill').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st(); } });
}

/* ---------- 共享数据 ---------- */
const S = { schema: {}, state: null, stateAt: 0, dash: null };
async function state(force) {
	if (force || !S.state || Date.now() - S.stateAt > 30000) { S.state = await P('oc_state'); S.stateAt = Date.now(); }
	return S.state;
}
async function schema(page) {
	if (!S.schema[page]) S.schema[page] = await P('oc_schema', { page });
	return S.schema[page];
}
const MODE = { rule: '规则', global: '全局', direct: '直连' };
const RUNM = { 'fake-ip': 'Fake-IP 增强', 'fake-ip-tun': 'TUN', 'fake-ip-mix': 'TUN 混合', 'redir-host': 'Redir-Host', 'redir-host-tun': 'Redir-Host TUN', 'redir-host-mix': 'Redir-Host 混合' };

/* ---------- 后台任务（订阅、GEO、内核更新）---------- */
const JOBN = { sub: '订阅更新', geo: 'GEO 更新', chnroute: '大陆白名单', core: '内核更新', plugin: '插件更新', debug: '调试日志', service: 'OpenClash 启停' };
let jobTimer = null, jobSeen = false;
// onDone：后台任务做完时调用（比如订阅更新完查流量），代替「后台任务已完成」
function watchJobs(onDone) {
	clearTimeout(jobTimer);
	jobSeen = false;
	let n = 0;
	const tick = async () => {
		n++;
		try {
			const r = await P('jobs', {}, 15000);
			const run = Object.keys(r.jobs || {}).filter((k) => r.jobs[k]);
			$('jobPill').classList.toggle('hidden', !run.length);
			$('jobText').textContent = run.map((k) => JOBN[k] || k).join('、') + '中';
			$('jobPill').setAttribute('aria-label', $('jobText').textContent);
			if (run.length) jobSeen = true;
			if (!run.length && (jobSeen || n > 4)) {
				if (jobSeen || onDone) { S.state = null; if (LOAD[page]) refresh(true); if (onDone) onDone(); else toast('后台任务已完成'); }
				return;
			}
		} catch (e) {}
		if (n < 200) jobTimer = setTimeout(tick, 3000);
	};
	jobTimer = setTimeout(tick, 1500);
}

/* ---------- 页面切换 ---------- */
const TITLES = { aic: 'AI 助手', usage: '上网统计', nksub: 'Nikki 订阅', nkcfg: 'Nikki 配置文件', wg: '加密通道', openapi: '开放 API', move: '切换路由器', xpage: '远程页面', split: '分流', fwup: '固件升级', svcsw: '常用服务', oaf: '应用过滤', wisp: '无线中继', lanset: '局域网设置', wan: '上网设置', store: '软件中心', pf: '端口转发', mon: '实时监控', ndiag: '网络诊断', lfull: '完整原版后台', me: '我的主页', main: '首页', home: '概览', proxy: '节点', subs: '配置订阅', cfg: '配置文件', ow: '覆写设置', rules: '规则', set: '插件设置', log: 'OpenClash 日志', dev: '设备', wifi: 'Wi-Fi', black: '不走代理', conn: '连接', traf: '流量统计', speed: '网速测试', cbk: '云端备份', wd: '断线记录', auto: '特色功能', term: '终端', files: '文件管理', more: '系统操作', slog: '系统日志', proc: '进程', apps: '应用管理', myfb: '我的反馈', notice: '通知', chat: '实时联系开发者' };
/* 侧边栏目录：{p} 是面板自己的页面；[路径, 名称] 是在面板里打开的 Kwrt 原版页面；kids 是可展开的下一级 */
// 首页：不归任何分类，放在最上面
const NAV_TOP = { p: 'main', i: '⌂', t: '首页' };
// 用户 12/23 18:15：AI 助手放在首页下面，也不归分类
const NAV_AI = { p: 'aic', i: '✦', t: 'AI 助手', kw: 'ai 对话 聊天 问 ai 接入 ai api key 密钥 gpt 智谱 gemini openai ai 连接器 mcp claude chatgpt 豆包 千问 qwen deepseek kimi cursor cherry 接 ai 怎么接' };
const NAV = [
	{ g: '状态', items: [
		{ p: 'home', i: '◉', t: '概览' },
		{ p: 'conn', i: '⇄', t: '连接', px: 'clash' },
		{ p: 'traf', i: '▥', t: '流量统计' },
		{ p: 'usage', i: '◔', t: '上网统计', kw: 'App 使用记录 上网记录 访问记录 网站 用了多久 使用时间 家长' },
		{ p: 'speed', i: '⏱', t: '网速测试' },
		{ p: 'wd', i: '♥', t: '断线记录' },
		{ p: 'auto', i: '⟳', t: '特色功能', kw: '自动任务 智能管家 自动修复 自动' },
		{ p: 'slog', i: '≣', t: '系统日志' },
		{ p: 'proc', i: '▦', t: '进程' },
		{ p: 'mon', i: '∿', t: '实时监控', kw: '实时流量 系统负载 负载 连接数 连接统计 conntrack cpu 网速 曲线' },
		{ t: '更多状态', i: '…', kids: [['admin/status/overview', '状态总览'], ['admin/status/routesj', '路由表'], ['admin/status/iptables', '防火墙状态'], ['admin/status/wifihistory', '无线连接历史'], ['admin/status/channel_analysis', '信道分析'], ['admin/status/realtime/wireless', '无线信号']] },
	] },
	{ g: '代理', items: [
		{ p: 'proxy', i: '⇢', t: '节点', px: 'clash' },
		{ p: 'split', i: '⑂', t: '分流', px: 'split', kw: '分流 按设备 按软件 按网站 直连 代理 策略组 netflix youtube chatgpt 走代理 识别软件' },
		{ p: 'subs', i: '⇣', t: '订阅', px: 'oc' },
		{ p: 'nksub', i: '⇣', t: '订阅', px: 'nk', kw: 'nikki 订阅 机场' },
		{ p: 'cfg', i: '▤', t: '配置文件', px: 'oc' },
		{ p: 'nkcfg', i: '▤', t: '配置文件', px: 'nk', kw: 'nikki 配置文件 yaml' },
		{ p: 'ow', i: '✎', t: '覆写设置', px: 'oc' },
		{ p: 'rules', i: '☰', t: '规则', px: 'ocnk' },
		{ p: 'black', i: '⊘', t: '不走代理', px: 'ocnk' },
		{ p: 'set', i: '⚙', t: '插件设置', px: 'oc' },
		{ p: 'log', i: '≡', t: 'OpenClash 日志', px: 'oc' },
		{ t: 'OpenClash 原版', i: 'C', kids: [['admin/services/openclash/client', '运行状态'], ['admin/services/openclash/settings', '插件设置'], ['admin/services/openclash/config-overwrite', '覆写设置'], ['admin/services/openclash/config-subscribe', '配置订阅'], ['admin/services/openclash/config', '配置管理'], ['admin/services/openclash/log', '运行日志']] },
		{ t: 'PassWall', i: 'P', kids: [['admin/services/passwall/settings', '基本设置'], ['admin/services/passwall/node_list', '节点列表'], ['admin/services/passwall/node_subscribe', '节点订阅'], ['admin/services/passwall/rule', '规则管理'], ['admin/services/passwall/acl', '访问控制'], ['admin/services/passwall/haproxy', '负载均衡'], ['admin/services/passwall/other', '其他设置'], ['admin/services/passwall/app_update', '组件更新'], ['admin/services/passwall/server', '服务端'], ['admin/services/passwall/log', '运行日志']] },
	] },
	{ g: '网络', items: [
		{ p: 'dev', i: '▢', t: '设备' },
		{ p: 'wifi', i: '◠', t: 'Wi-Fi' },
		{ p: 'wan', i: '⇅', t: '上网设置', kw: '宽带 拨号 pppoe 账号 固定 ip 静态 dhcp dns wan 外网' },
		{ p: 'wisp', i: '⇋', t: '无线中继', kw: '中继 桥接 wisp 连别的 wifi 上级 wifi 酒店 无线上网 客户端 sta' },
		{ p: 'lanset', i: '⌂', t: '局域网设置', kw: '路由器地址 网关 ip 网段 子网掩码 dhcp 地址池 租期 lan 192.168' },
		['admin/network/network', '接口', '⇋'],
		['admin/network/interfaceconfig', '网口', '⌂'],
		['admin/network/wireless', '无线高级设置', '◠'],
		['admin/network/dhcp', 'DHCP', '⊕'],
		['admin/network/dns', 'DNS', '◇'],
		['admin/network/routes', '静态路由', '↱'],
		{ p: 'pf', i: '⇢', t: '端口转发', kw: '端口映射 转发 nat dnat 远程访问 外网访问 nas 摄像头' },
		{ p: 'ndiag', i: '✓', t: '网络诊断', kw: 'ping 路由追踪 traceroute 域名查询 nslookup dns 延迟 丢包' },
		{ t: '防火墙', i: '▥', kids: [['admin/network/firewall/zones', '常规设置'], ['admin/network/firewall/rules', '通信规则'], ['admin/network/firewall/snats', 'NAT 规则'], ['admin/network/firewall/ipsets', 'IP 集'], ['admin/network/firewall/custom', '自定义规则']] },
	] },
	{ g: '服务', noic: 1, items: [
		{ t: 'AdGuard Home', i: 'A', kids: [['admin/services/adguardhome/status', '运行状态'], ['admin/services/adguardhome/config', '设置'], ['admin/services/adguardhome/logs', '日志']] },
		{ p: 'oaf', i: '◎', t: '应用过滤', kw: 'oaf 拦截 app 游戏 抖音 家长控制 使用记录 用了多久 屏蔽' },
		{ t: 'OAF 原版', i: '◎', kids: [['admin/services/oaf/dashboard', '仪表盘'], ['admin/services/oaf/users', '用户列表'], ['admin/services/oaf/app_filter', '应用过滤'], ['admin/services/oaf/mac_filter', '访问控制'], ['admin/services/oaf/whitelist', '白名单'], ['admin/services/oaf/app_record', '应用记录'], ['admin/services/oaf/feature', '特征库'], ['admin/services/oaf/advanced', '设置']] },
		{ t: 'Docker', i: 'D', kids: [['admin/dockerman/overview', '概览'], ['admin/dockerman/containers', '容器'], ['admin/dockerman/images', '镜像'], ['admin/dockerman/networks', '网络'], ['admin/dockerman/volumes', '存储卷'], ['admin/dockerman/events', '事件'], ['admin/dockerman/configuration', '设置']] },
		['admin/services/upnp', 'UPnP', '⇅'],
		['admin/store', 'iStore 应用商店', '⊞'],
		['admin/services/linkease', '易有云', '☁'],
		['admin/services/fastnet', 'FastNet', '»'],
	] },
	{ g: '系统', items: [
		{ p: 'more', i: '⌘', t: '系统操作' },
		{ p: 'apps', i: '⬚', t: '应用管理', kw: '插件 卸载 软件 安装时间 最近装的' },
		{ p: 'fwup', i: '⇪', t: '固件升级', kw: '刷机 升级固件 sysupgrade 恢复出厂 重置 出厂设置 firstboot 刷固件' },
		{ p: 'svcsw', i: '⇆', t: '常用服务', kw: 'samba smb 文件共享 共享文件夹 硬盘 u盘 nas ftp ssh dropbear 端口 密钥 指示灯 led 灯 关灯' },
		{ p: 'store', i: '⬇', t: '软件中心', kw: '安装 插件 更新 软件包 下载 opkg apk 软件源' },
		['admin/system/system', '系统设置', '⚙'],
		{ t: '管理权', i: '⚿', kids: [['admin/system/admin/password', '路由器密码'], ['admin/system/admin/dropbear', 'SSH 访问'], ['admin/system/admin/sshkeys', 'SSH 密钥'], ['admin/system/admin/uhttpd', 'HTTP(S) 访问'], ['admin/system/admin/repokeys', '软件源公钥']] },
		['admin/package-manager', '软件包', '⬚'],
		['admin/system/startup', '启动项', '▶'],
		['admin/system/crontab', '计划任务', '◷'],
		{ t: '存储', i: '◫', kids: [['admin/system/mounts', '挂载点'], ['admin/system/diskman', '磁盘管理'], ['admin/system/partexp', '分区扩容'], ['admin/nas/raid', 'RAID'], ['admin/nas/smart', '硬盘健康 S.M.A.R.T.']] },
		{ t: '硬件', i: '▣', kids: [['admin/system/cpufreq', 'CPU 频率'], ['admin/system/leds', 'LED 灯']] },
		{ t: '高级', i: '✱', kids: [['admin/system/sysctl', '内核参数'], ['admin/system/advancedplus', '高级设置'], ['admin/system/syscontrol', '内存释放'], ['admin/system/argon-config', '主题设置'], ['admin/system/wizard', '设置向导']] },
		['admin/system/flash', '备份 / 升级', '⇪'],
	] },
	{ g: '工具', items: [
		{ p: 'term', i: '›_', t: '终端' },
		{ p: 'files', i: '▣', t: '文件管理' },
		{ p: 'cbk', i: '☁', t: '云端备份' },
		{ p: 'move', i: '⇄', t: '切换路由器', kw: '搬家 新路由器 迁移 转移设置 换机 搬家码' },
		{ p: 'lfull', i: '⧉', t: '完整原版后台' },
		{ p: 'wg', i: '⛨', t: '加密通道', kw: 'wireguard wg vpn 回家 连回家 在外面 nas 监控 摄像头 视频 大文件 局域网' },
		{ p: 'xpage', i: '⧉', t: '远程页面', kw: 'openclash 控制面板 dashboard yacd metacubexd adguard 网页终端 ttyd docker 其他端口 在外面打开' },
		{ p: 'openapi', i: '⌘', t: '开放 API', kw: 'api 接口 密钥 智能家居 米家 小爱 home assistant ha homekit 快捷指令 siri 自动化 脚本 桌面按钮 联动' },
		['admin/quickstart', 'LuCI 首页', '⌂'],
	] },
	{ g: '消息与帮助', items: [
		{ p: 'notice', i: '🔔', t: '通知' },
		{ p: 'chat', i: '💬', t: '实时联系开发者' },
		{ p: 'myfb', i: '✉', t: '我的反馈' },
	] },
];
const NAVK = {}; // 'k:路径' → { t, path: [分组, 上级] }
(() => {
	const leaf = (x, path) => { if (Array.isArray(x)) NAVK['k:' + x[0]] = { t: x[1], path }; };
	for (const g of NAV) for (const it of g.items) {
		leaf(it, [g.g]);
		if (it.kids) it.kids.forEach((k) => leaf(k, [g.g, it.t]));
	}
})();
// 新装的插件：读 Kwrt 后台菜单，侧边栏里没有的自动放进「服务」（这一组不带图标）
// （下面这些面板里已经有自己的版本：系统操作里的重启/关机/释放内存、文件管理、终端、系统日志、进程、iStore）
const NAV_SKIP = ['admin/system/shutdown', 'admin/system/release_ram', 'admin/system/filemanager', 'admin/system/reboot', 'admin/services/ttyd', 'admin/services/store', 'admin/status/logs', 'admin/status/processes', 'admin/network/diagnostics', 'admin/status/realtime', 'admin/network/firewall/forwards'];
// 写死在侧边栏里的原版页面：没出现在菜单里但能打开的（只要带来它的插件在），或者别的固件上换了地址的
const NAV_ALIAS = { 'admin/store': ['admin/services/store'], 'admin/quickstart': ['admin/index'] };
const NAV_FALLBACK = { 'admin/quickstart': 'admin/status/overview', 'admin/package-manager': 'admin/system/opkg' };
// 「服务」里也列出放在别处的几个（跟 LuCI 一样好找）：点了展开「代理」里对应的那一项，终端直接打开面板自己的
const SVC_LINKS = [
	{ need: 'admin/services/openclash', it: { link: 1, t: 'OpenClash', jump: '代理/OpenClash 原版', hint: '位于「代理」' } },
	{ need: 'admin/services/passwall', it: { link: 1, t: 'PassWall', jump: '代理/PassWall', hint: '位于「代理」' } },
	{ need: 'admin/services/ttyd', it: { link: 1, p: 'term', i: '›_', t: '终端', hint: '面板自带的终端' } },
];
const NAV_GROUP = { status: '状态', network: '网络', system: '系统' }; // 其他分类的新插件都放「服务」
let NAV0 = null, PKG_PAGE = 'admin/package-manager';
function navKnown(p) {
	for (const g of NAV0 || NAV) {
		for (const it of g.items) {
			if (Array.isArray(it) ? it[3] === 'extra' : it.extra) continue;
			const ps = Array.isArray(it) ? [it[0], ...(NAV_ALIAS[it[0]] || []), ...(NAV_FALLBACK[it[0]] ? [NAV_FALLBACK[it[0]]] : [])] : it.kids ? it.kids.map((k) => k[0]) : [];
			for (const x of ps) if (x === p || x.startsWith(p + '/') || p.startsWith(x + '/')) return true;
		}
	}
	return false;
}
// 读到路由器的真实菜单后：每一组都只显示路由器上实际有的页面，再把新装的插件放进对应的组
function navExtra(items, draw) {
	NAV0 ??= NAV.map((g) => ({ ...g, items: g.items.slice() }));
	if (!items || !items.length) return 0;   // 还没读到菜单：先按原来的显示
	const have = new Set(), live = {};
	for (const it of items) { have.add(it.p); live[it.p] = it; (it.kids || []).forEach((k) => have.add(k[0])); }
	const hv = [...have];
	// 保护：每台路由器都有的「状态」「网络」「系统」，要是读到的菜单里一项都没有，多半是没读全，这一类就照原样显示，不藏
	// （「服务」这类插件分类是真的可能一个都没装，不在保护范围里）
	const cats = new Set(hv.map((h) => h.split('/')[1]));
	const unread = (p) => { const c = p.split('/'); return c.length >= 3 && ['status', 'network', 'system'].includes(c[1]) && !cats.has(c[1]); };
	const present = (p) => have.has(p) || hv.some((h) => h.startsWith(p + '/')) || (NAV_ALIAS[p] || []).some((x) => have.has(x)) || unread(p);
	const dir = (p) => p.slice(0, p.lastIndexOf('/'));
	PKG_PAGE = present('admin/package-manager') ? 'admin/package-manager' : present('admin/system/opkg') ? 'admin/system/opkg' : 'admin/package-manager';
	for (const g of NAV) {
		const g0 = NAV0.find((x) => x.g === g.g);
		g.items = g0.items.flatMap((it) => {
			if (Array.isArray(it)) {
				if (present(it[0])) return [it];
				const fb = NAV_FALLBACK[it[0]];
				if (fb && present(fb)) { NAVK['k:' + fb] = { t: it[1], path: [g.g] }; return [[fb, it[1], it[2]]]; }
				return [];
			}
			if (!it.kids) return [it];   // 面板自己的页面，一直都在
			const kids = it.kids.filter((k) => present(k[0]));
			// 原版插件新增的子页面（比如 PassWall 的「规则列表」）也补上
			const par = live[dir(it.kids[0][0])];
			if (par && it.kids.every((k) => dir(k[0]) === par.p))
				for (const k of par.kids || []) if (!kids.some((x) => x[0] === k[0]) && !NAV_SKIP.includes(k[0])) { kids.push(k); NAVK['k:' + k[0]] = { t: k[1], path: [g.g, it.t] }; }
			return kids.length ? [{ ...it, kids }] : [];
		});
	}
	const svc = NAV.find((g) => g.g === '服务');
	svc.empty = 1;
	svc.items.push(...SVC_LINKS.filter((x) => present(x.need)).map((x) => x.it));
	// 新装的插件：所有分类里侧边栏还没有的真页面（空的菜单分类、单独一页的首页/向导不算）
	const ex = items.filter((it) => it && it.p && /^admin\/[^/]+\/[^/]+$/.test(it.p) && !NAV_SKIP.includes(it.p) && !navKnown(it.p));
	for (const it of ex) {
		const gname = NAV_GROUP[it.p.split('/')[1]] || '服务';
		const x = it.kids && it.kids.length ? { t: it.t, extra: 1, kids: it.kids } : [it.p, it.t, null, 'extra'];
		NAV.find((g) => g.g === gname).items.push(x);
		if (Array.isArray(x)) NAVK['k:' + x[0]] = { t: x[1], path: [gname] };
		else x.kids.forEach((k) => (NAVK['k:' + k[0]] = { t: k[1], path: [gname, x.t] }));
	}
	if (draw !== false && !$('sideQ').value.trim()) renderNav();
	return ex.length;
}
let menuAt = 0, menuDone = 0;
async function loadMenu() {
	if (Date.now() - menuAt < 5000) return;
	menuAt = Date.now();
	try {
		const r = await P('luci_menu', {}, 30000), j = JSON.stringify(r.items || []);
		if (menuDone && j === store.get('rp_menu')) return;
		menuDone = 1;
		store.set('rp_menu', j);
		navExtra(r.items);
	} catch (e) {}
}
const validPage = (p) => !!(TITLES[p] || NAVK[p]);
const pageTitle = (p) => TITLES[p] || NAVK[p]?.t || '';
let navOpen;
try { navOpen = JSON.parse(store.get('rp_nav') || 'null'); } catch (e) {}
if (!navOpen || typeof navOpen !== 'object') navOpen = { '状态': 1, '代理': 1, '网络': 1, '工具': 1 };
const NAV_IC = {"usage": ["<path d=\"M12 3a9 9 0 1 0 9 9h-9z\"/><path d=\"M15.5 2.8A9 9 0 0 1 21.2 8.5H15.5z\"/>", "#34c759"], "chat": ["<path d=\"M5 18.5V7a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 19 7v6.5a2.5 2.5 0 0 1-2.5 2.5H8.5z\"/><path d=\"M9 9.5h6M9 12.5h3.5\"/>", "#34c759"], "notice": ["<path d=\"M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2.2H4.4z\"/><path d=\"M10 21a2.2 2.2 0 0 0 4 0\"/>", "#ff9500"], "myfb": ["<path d=\"M5 18.5V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8.5z\"/><path d=\"M9 9h6M9 12h4\"/>", "#34c759"], "main": ["<path d=\"M4 11l8-7 8 7v9H4z\"/><path d=\"M10 20v-5h4v5\"/>", "#0a84ff"], "cbk": ["<path d=\"M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5z\"/><path d=\"M12 16v-5M9.8 13.2 12 11l2.2 2.2\"/>", "#30b0c7"], "speed": ["<path d=\"M4.5 17a8.5 8.5 0 1 1 15 0\"/><path d=\"M12 13l4-4\"/><circle cx=\"12\" cy=\"13.5\" r=\"1\"/>", "#ff9500"], "home": ["<path d=\"M12 14l3.5-3.5\"/><path d=\"M4.9 18a8.5 8.5 0 1 1 14.2 0\"/>", "#0a84ff"], "conn": ["<path d=\"M7 7h12l-3-3M17 17H5l3 3\"/>", "#30b0c7"], "traf": ["<path d=\"M5 20v-6M10 20V9M15 20v-9M20 20V5\"/>", "#af52de"], "wd": ["<path d=\"M3 12h4l2.5-6 5 12 2.5-6h4\"/>", "#ff2d55"], "auto": ["<path d=\"M19.5 12a7.5 7.5 0 0 1-12.8 5.3\"/><path d=\"M4.5 12a7.5 7.5 0 0 1 12.8-5.3\"/><path d=\"M17.3 3v3.7h-3.7M6.7 21v-3.7h3.7\"/>", "#5e5ce6"], "slog": ["<path d=\"M7 3h7l4 4v14H7z\"/><path d=\"M10 12h5M10 16h5\"/>", "#8e8e93"], "proc": ["<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"2\"/><path d=\"M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4\"/>", "#5e5ce6"], "状态/实时监控": ["<path d=\"M3 20h18\"/><path d=\"M6.5 16v-5M11.5 16V6M16.5 16v-8\"/>", "#34c759"], "状态/更多状态": ["<path d=\"M5 12h.01M12 12h.01M19 12h.01\"/>", "#8e8e93"], "proxy": ["<path d=\"M4 11l16-7-7 16-2-7z\"/>", "#0a84ff"], "subs": ["<path d=\"M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5z\"/><path d=\"M12 10.5v5M10 13.5l2 2 2-2\"/>", "#30b0c7"], "cfg": ["<path d=\"M7 3h7l4 4v14H7z\"/><path d=\"M14 3v4h4\"/>", "#ff9500"], "ow": ["<path d=\"M4 20h4L19 9l-4-4L4 16z\"/>", "#af52de"], "rules": ["<path d=\"M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01\"/>", "#5e5ce6"], "black": ["<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M6 6l12 12\"/>", "#ff3b30"], "set": ["<path d=\"M4 7h10M18 7h2M4 17h4M12 17h8\"/><circle cx=\"16\" cy=\"7\" r=\"2\"/><circle cx=\"10\" cy=\"17\" r=\"2\"/>", "#8e8e93"], "log": ["<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><path d=\"M7.5 9.5h9M7.5 13h9M7.5 16.5h5\"/>", "#48484a"], "代理/OpenClash 原版": ["<path d=\"M12 3l9 5-9 5-9-5z\"/><path d=\"M3 13l9 5 9-5\"/>", "#5e5ce6"], "代理/PassWall": ["<path d=\"M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z\"/>", "#34c759"], "dev": ["<rect x=\"7\" y=\"3\" width=\"10\" height=\"18\" rx=\"2.5\"/><path d=\"M11 18h2\"/>", "#0a84ff"], "admin/network/network": ["<rect x=\"9\" y=\"3\" width=\"6\" height=\"5\" rx=\"1\"/><rect x=\"3\" y=\"16\" width=\"6\" height=\"5\" rx=\"1\"/><rect x=\"15\" y=\"16\" width=\"6\" height=\"5\" rx=\"1\"/><path d=\"M12 8v4M6 16v-2.5h12V16\"/>", "#30b0c7"], "admin/network/interfaceconfig": ["<path d=\"M4 7h16v10h-4v2.5H8V17H4z\"/><path d=\"M8.5 11v2M12 11v2M15.5 11v2\"/>", "#5e5ce6"], "admin/network/wireless": ["<path d=\"M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01\"/>", "#0a84ff"], "admin/network/dhcp": ["<rect x=\"3.5\" y=\"4\" width=\"17\" height=\"7\" rx=\"2\"/><rect x=\"3.5\" y=\"13\" width=\"17\" height=\"7\" rx=\"2\"/><path d=\"M7.5 7.5h.01M7.5 16.5h.01\"/>", "#ff9500"], "admin/network/dns": ["<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z\"/>", "#00c7be"], "admin/network/routes": ["<circle cx=\"6\" cy=\"18\" r=\"2\"/><circle cx=\"18\" cy=\"6\" r=\"2\"/><path d=\"M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5\"/>", "#af52de"], "admin/network/diagnostics": ["<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"M16 16l4.5 4.5\"/>", "#34c759"], "网络/防火墙": ["<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2\"/><path d=\"M3.5 9.7h17M3.5 14.3h17M9 5v4.7M15 9.7v4.6M9 14.3V19\"/>", "#ff3b30"], "服务/AdGuard Home": ["<path d=\"M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z\"/><path d=\"M9 12l2 2 4-4\"/>", "#34c759"], "服务/OAF 原版": ["<path d=\"M4 5h16l-6 7.5V19l-4-2v-4.5z\"/>", "#ff9500"], "服务/Docker": ["<path d=\"M12 3l8 4.5v9L12 21l-8-4.5v-9z\"/><path d=\"M4 7.5l8 4.5 8-4.5M12 12v9\"/>", "#0a84ff"], "admin/services/upnp": ["<path d=\"M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1\"/>", "#30b0c7"], "admin/store": ["<path d=\"M5 8h14l-1 12H6z\"/><path d=\"M9 8a3 3 0 0 1 6 0\"/>", "#ff2d55"], "admin/services/linkease": ["<path d=\"M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5z\"/>", "#5e5ce6"], "admin/services/fastnet": ["<path d=\"M13 3 5 13.5h6L10.5 21 19 10.5h-6z\"/>", "#f5a623"], "more": ["<rect x=\"4\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"1.6\"/><rect x=\"13.5\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"1.6\"/><rect x=\"4\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"1.6\"/><rect x=\"13.5\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"1.6\"/>", "#8e8e93"], "admin/system/system": ["<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1\"/>", "#8e8e93"], "系统/管理权": ["<circle cx=\"8\" cy=\"15\" r=\"4\"/><path d=\"M11 12l9-9M16 7l3 3\"/>", "#ff9500"], "admin/package-manager": ["<rect x=\"3.5\" y=\"4\" width=\"17\" height=\"5\" rx=\"1.5\"/><path d=\"M5 9v10h14V9M10 13h4\"/>", "#a2845e"], "admin/system/startup": ["<path d=\"M12 3v8\"/><path d=\"M6.4 7a8 8 0 1 0 11.2 0\"/>", "#34c759"], "admin/system/crontab": ["<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>", "#5e5ce6"], "系统/存储": ["<rect x=\"3.5\" y=\"13\" width=\"17\" height=\"7\" rx=\"2\"/><path d=\"M5 13l2.5-8h9L19 13M7.5 16.5h.01\"/>", "#30b0c7"], "系统/硬件": ["<rect x=\"5\" y=\"5\" width=\"14\" height=\"14\" rx=\"3\"/><circle cx=\"12\" cy=\"12\" r=\"2.6\"/>", "#af52de"], "系统/高级": ["<path d=\"M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z\"/>", "#8e8e93"], "admin/system/flash": ["<path d=\"M12 15V4M7.5 8.5 12 4l4.5 4.5\"/><path d=\"M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3\"/>", "#0a84ff"], "term": ["<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><path d=\"M7.5 9.5l3 2.5-3 2.5M12.5 15h4\"/>", "#48484a"], "files": ["<path d=\"M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z\"/>", "#0a84ff"], "admin/quickstart": ["<path d=\"M4 11l8-7 8 7v9H4z\"/><path d=\"M10 20v-5h4v5\"/>", "#ff9500"], "ndiag": ["<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"M16 16l4.5 4.5\"/>", "#34c759"], "mon": ["<path d=\"M3 13h3.5l2.5-6 4 11 3-8 2 3H21\"/>", "#ff9500"], "pf": ["<path d=\"M4 12h12\"/><path d=\"M12 7l5 5-5 5\"/><path d=\"M20 5v14\"/>", "#5856d6"], "store": ["<path d=\"M12 4v11\"/><path d=\"M7 10l5 5 5-5\"/><path d=\"M5 20h14\"/>", "#007aff"]};
// 6.0 第 14 项：Wi-Fi 页的图标（侧边栏、快捷操作里用）
NAV_IC.nksub = NAV_IC.subs; NAV_IC.nkcfg = NAV_IC.cfg;
// 12/08 用户截图：「接入 AI」没有图标，菜单里只剩一个灰色小方块里的 ✦（跟别的彩色方块不一样）
NAV_IC.aic = ['<path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z"/><path d="M18 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>', '#ff9500'];
// 12/08 搜索里「我的主页」的两项也给彩色图标（原来是灰色小 ✦）；纯面板版搜不出「AI 连接器地址」
NAV_IC.kphone = ['<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', '#5856d6'];
NAV_IC.wifi = ['<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>', '#0a84ff'];
// 6.0 第 24、25、22 项：上网设置、局域网设置、无线中继
NAV_IC.oaf = ['<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>', '#ff9500'];
NAV_IC.xpage = ['<rect x="3" y="4" width="18" height="15" rx="2"/><path d="M3 9h18M14 13h4M14 16h2"/><circle cx="6" cy="6.5" r=".6"/>', '#ff9500'];
NAV_IC.openapi = ['<path d="M9 7V3.5M15 7V3.5M7 7h10v4a5 5 0 0 1-10 0zM12 16v4.5"/>', '#34c759'];
NAV_IC.split = ['<path d="M6 3v6a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6M18 3v4M6 21v-2"/><circle cx="18" cy="9" r="2"/>', '#af52de'];
NAV_IC.wg = ['<path d="M12 3 5 6v5c0 4.5 3 8.3 7 9.5 4-1.2 7-5 7-9.5V6z"/><path d="M9.5 12.5 11 14l3.5-3.5"/>', '#30b0c7'];
NAV_IC.move = ['<rect x="2.5" y="7" width="7" height="10" rx="1.5"/><rect x="14.5" y="7" width="7" height="10" rx="1.5"/><path d="M10.5 10h3M12 8.5l1.5 1.5L12 11.5M13.5 14h-3M12 12.5 10.5 14l1.5 1.5"/>', '#5856d6'];
// 应用管理（用户 11/27：菜单里没有图标，只有一个虚线框）：三个应用块 + 一个加号
NAV_IC.apps = ['<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><path d="M16.75 13.5v6.5M13.5 16.75h6.5"/>', '#5856d6'];
NAV_IC.lfull = ['<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9h17M7 6.8h.01M9.5 6.8h.01M12 13h5M12 16h3M7 13h2v3H7z"/>', '#8e8e93'];
NAV_IC.fwup = ['<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>', '#34c759'];
NAV_IC.svcsw = ['<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/><path d="M8 7h.01M8 17h.01"/>', '#8e8e93'];
NAV_IC.wisp = ['<path d="M5 10a10 10 0 0 1 14 0M8 13.5a5.5 5.5 0 0 1 8 0"/><circle cx="12" cy="17" r="1"/><path d="M3 20h18"/>', '#5ac8fa'];
NAV_IC.lanset = ['<path d="M4 11l8-7 8 7v9H4z"/><path d="M9 20v-4h6v4"/><path d="M12 4v3"/>', '#ff9500'];
NAV_IC.wan = ['<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z"/>', '#34c759'];
const navIc = (key, ch) => { const x = NAV_IC[key]; return x ? `<i class="nic" style="background:${x[1]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${x[0]}</svg></i>` : `<i>${esc(ch || '·')}</i>`; };
const NAV_FIND = [
	{ t: 'AI 连接器地址', mp: 'kckey', ic: 'aic', ai: 1, kw: 'ai 连接器 claude chatgpt gpt deepseek 通义 cherry studio mcp' },
	{ t: '添加新手机', mp: 'kphone', ic: 'kphone', kw: '扫码 新手机 登录 换手机' },
];
function navBtn(x, kid, noic) {
	if (Array.isArray(x)) return `<button data-p="k:${esc(x[0])}"${noic ? ' class="noic"' : ''}>${kid || noic ? '' : navIc(x[0], x[2])}<span>${esc(x[1])}</span></button>`;
	const lab = `<span>${esc(x.t)}${x.hint ? `<span class="path">${esc(x.hint)}</span>` : ''}</span>`;
	if (x.jump) return `<button data-jump="${esc(x.jump)}"${noic ? ' class="noic"' : ''}>${noic ? '' : navIc(x.jump, x.i)}${lab}</button>`;
	return `<button data-p="${x.p}"${noic ? ' class="noic"' : ''}>${noic ? '' : navIc(x.p, x.i)}${lab}${x.p === 'aic' && !store.get('rp_axv') ? '<span class="navnew">新</span>' : ''}</button>`;
}
/* ---------- 6.7 自己排布局（用户 12/24 定）：首页和概览的卡片、左边菜单 ----------
   存在路由器上，每个人一份（src/mcp/52-layout.uc），跟着「我是谁」回来；手机上留一份，打开时马上按它排。怎么改在 42-layout.js。
   这里只管「现在是什么样」：读不懂就用默认；以后新加的卡片自动排在默认位置 */
const LY_M = ['live', 'today', 'dev', 'fb'], LY_H = ['net', 'px', 'stat', 'pg', 'oc', 'quick', 'nc', 'wan', 'sys'];
const lyWho = () => ME_ROLE.role + '|' + (ME_ROLE.uid || '');
function lyNorm(l) {
	const o = { main: [], home: [], hide: [], pin: [], nhide: [] }, A = (x) => (Array.isArray(x) ? x.filter((y, i, a) => typeof y === 'string' && a.indexOf(y) === i) : []);
	if (l && typeof l === 'object') { const all = LY_M.concat(LY_H); o.main = A(l.main).filter((x) => all.includes(x)); o.home = A(l.home).filter((x) => LY_H.includes(x) && !o.main.includes(x)); o.hide = A(l.hide).filter((x) => all.includes(x)); o.pin = A(l.pin); o.nhide = A(l.nhide).filter((x) => x !== 'more' && x !== 'main' && !o.pin.includes(x)); }
	// 没提到的：排在默认顺序里它前面那一张的后面
	const fill = (L, D, skip) => D.forEach((x, i) => { if (L.includes(x) || skip.includes(x)) return; let at = 0; for (let j = i - 1; j >= 0; j--) { const k = L.indexOf(D[j]); if (k >= 0) { at = k + 1; break; } } L.splice(at, 0, x); });
	fill(o.main, LY_M, []); fill(o.home, LY_H, o.main); return o;
}
const LY = { n: lyNorm(null), def: true, seq: 0, t: 0, v: 0, at: 0 };
const lyIsDef = (n) => JSON.stringify(n) === JSON.stringify(lyNorm(null));
function lyPut(l) { LY.n = lyNorm(l); LY.def = lyIsDef(LY.n); }
try { const o = JSON.parse(store.get('rp_lay') || 'null'); if (o && o.w === lyWho()) lyPut(o.l); } catch (e) {}
// 这张卡片现在看得到吗（在当前这一页、没藏起来）
const lyOn = (id) => !LY.n.hide.includes(id) && (page === 'main' ? LY.n.main : page === 'home' ? LY.n.home : []).includes(id);
// 首页上有从概览搬来的卡片：要跟着读概览的数据
const lyHm = () => LY.n.main.some((x) => LY_H.includes(x) && !LY.n.hide.includes(x));
// 菜单里一项的编号：面板的页 split、原版页面 k:路径、能展开的 g:组/名字
const lyNavK = (g, it) => (Array.isArray(it) ? 'k:' + it[0] : it.p ? it.p : it.link ? 'l:' + it.t : 'g:' + (g.g || '') + '/' + it.t);
const lyNavOff = (g, it) => (it.link ? LY.n.nhide.includes('g:' + it.jump) : LY.n.nhide.includes(lyNavK(g, it)));
function renderNav() {
	const q = $('sideQ').value.trim().toLowerCase();
	const nav = $('sidenav');
	if (q) {
		const hits = [];
		for (const g of NAV) for (const it of g.items) {
			const one = (x, path) => {
				const t = Array.isArray(x) ? x[1] : x.t, p = Array.isArray(x) ? 'k:' + x[0] : x.p;
				// 名字里有的排前面，只是别名 / 所在分组里有的排后面（搜「dhcp」先出 DHCP，再出局域网设置）
				if ((t + ' ' + path.join(' ') + ' ' + (Array.isArray(x) ? x[0] : x.kw || '')).toLowerCase().includes(q)) // kw：别名（比如以前叫「自动任务」）
					hits.push([t.toLowerCase().includes(q) ? 0 : 1, `<button data-p="${esc(p)}">${g.noic ? '' : navIc(Array.isArray(x) ? (NAV_IC[x[0]] ? x[0] : path.join('/')) : x.p, Array.isArray(x) ? x[2] : x.i)}<span>${esc(t)}<span class="path">${esc(path.join(' › '))}</span></span></button>`]);
			};
			if (it.link || !pxShow(it)) continue;   // 「服务」里的快捷入口，原本那一项已经会被搜到；用不上的代理页面不显示
			if (it.kids) it.kids.forEach((k) => one(k, [g.g, it.t])); else one(it, [g.g]);
		}
		// 只在搜索时出现的：「我的主页 → 敏感信息」里的几样（11/27 全面检查第 22 条：菜单搜「AI」「连接器」搜不到）。点了去我的主页，验证过的直接打开
		for (const x of NAV_FIND) if (!(x.ai && store.get('rp_ai') !== '1') && (x.t + ' ' + x.kw).toLowerCase().includes(q)) hits.push([x.t.toLowerCase().includes(q) ? 0 : 1, `<button data-p="me" data-mp="${x.mp}">${navIc(x.ic, '✦')}<span>${esc(x.t)}<span class="path">我的主页 › 敏感信息</span></span></button>`]);
		const hs = hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
		if (pxShow(NAV_AI) && (NAV_AI.t + ' ' + NAV_AI.kw).toLowerCase().includes(q)) hs.unshift(navBtn(NAV_AI, false, false));
		if ('首页 主页 home'.includes(q)) hs.unshift(navBtn(NAV_TOP, false, false));
		nav.innerHTML = hs.length ? hs.join('') : '<div class="empty">未找到这个功能</div>';
	} else {
		const kidsBox = (g, it, noic) => {
			const id = g.g + '/' + it.t;
			return `<div class="ng${navOpen[id] ? ' open' : ''}" data-g="${esc(id)}"><button class="nsub${noic ? ' noic' : ''}" data-ng="${esc(id)}" aria-expanded="${!!navOpen[id]}">${noic ? '' : navIc(id, it.i)}<span>${esc(it.t)}</span><s class="chev">›</s></button><div class="ngb kids"><div>${it.kids.map((k) => navBtn(k, true)).join('')}</div></div></div>`;
		}, top = (x) => navBtn(x, false, false).replace('<button', '<button class="navtop"');
		// 6.7 置顶的排在首页、AI 助手下面，按自己排的先后；藏起来的不画（搜索照样搜得到）
		const pin = new Map(); for (const g of NAV) for (const it of g.items) if (!it.link && pxShow(it) && LY.n.pin.includes(lyNavK(g, it))) pin.set(lyNavK(g, it), it.kids ? kidsBox(g, it, false) : top(it));
		const show = (g) => g.items.filter((it) => pxShow(it) && !lyNavOff(g, it) && !pin.has(lyNavK(g, it)));
		nav.innerHTML = top(NAV_TOP) + (pxShow(NAV_AI) && !LY.n.nhide.includes('aic') ? top(NAV_AI) : '') + LY.n.pin.map((k) => pin.get(k) || '').join('') + NAV.filter((g) => !g.items.length || show(g).length).map((g) => `<div class="ng${navOpen[g.g] ? ' open' : ''}" data-g="${esc(g.g)}"><button class="nghead" data-ng="${esc(g.g)}" aria-expanded="${!!navOpen[g.g]}"><span>${esc(g.g)}</span><s class="chev">›</s></button><div class="ngb"><div>${
			// 「服务」里只剩面板自己的页面（比如应用过滤）也算没装插件
			(g.empty && !g.items.some((x) => Array.isArray(x) || x.kids || x.link) ? `<div class="navhint">路由器未安装插件 请先安装<button data-p="k:${PKG_PAGE}">安装 ›</button></div>` : '') +
			show(g).map((it) => (it.kids ? kidsBox(g, it, g.noic) : navBtn(it, false, g.noic))).join('')}</div></div></div>`).join('');
	}
	navMark();
	// 侧边栏重画以后，「实时联系开发者」上的红点要补回来（原来打开侧边栏时重画就没了）
	try { ntBadge(); } catch (e) {}
}
function navMark() {
	$$('#sidenav button[data-p]').forEach((b) => b.classList.toggle('on', b.dataset.p === page));
}
// 打开某一页时，把它所在的分组展开
function navReveal(p) {
	const pth = NAVK[p]?.path || (() => { for (const g of NAV) for (const it of g.items) { if (it.link) continue; if (it.p === p) return [g.g]; if (it.kids && it.kids.some((k) => k.p === p)) return [g.g, it.t]; } return []; })();
	let ch = false;
	if (LY.n.pin.includes(p)) return; // 置顶的就在最上面，不用展开它原来那一组
	if (pth[0] && !navOpen[pth[0]]) { navOpen[pth[0]] = 1; ch = true; }
	if (pth[1] && !navOpen[pth[0] + '/' + pth[1]]) { navOpen[pth[0] + '/' + pth[1]] = 1; ch = true; }
	if (ch) { store.set('rp_nav', JSON.stringify(navOpen)); if (!$('sideQ').value.trim()) renderNav(); }
}
let page = 'home';
const DIRTY = {};
// how：'boot' 刚打开面板；'pop' 按了返回（历史里已经退了一步，不再记）
async function go(p, how) {
	if (!canPage(p)) { toast(PAGE_PERM[p] === 'owner' ? '仅主账号可使用此功能' : '主账号未开放此功能'); p = 'main'; }
	if (REMOTE_OFF.has(p)) { toast('功能维护中 恢复后自动开启'); p = 'main'; }
	if (p !== page && DIRTY[page] && DIRTY[page]() && !(await confirmBox('有未保存的修改', '离开后修改不会保存', '不保存并离开', true))) { if (how === 'pop') { const k = HS.pst && HS.pst.p === page ? HS.pst : { p: page }; hsSet({ p: page, root: k.root, mr: k.mr }, true); } return; }
	hsNav(p, how);
	const prev = page;
	page = p;
	topBack();
	if (prev !== p && (p === 'main' || p === 'home')) lyFresh(3000);
	if (prev !== p) hcLeave(prev); // #109 用过补丁要点里说的那一页，离开时问一下
	if (p === 'notice' && prev !== 'notice') NT.view = null;
	const sec = p.startsWith('k:') ? 'luci' : p;
	navMark();
	$('pageTitle').textContent = pageTitle(p);
	store.set('rp_page', p);
	try { sessionStorage.setItem('rp_page', p); } catch (e) {}
	const sliding = $('side').classList.contains('open') && innerWidth < 900;
	sideOpen(false);
	const swap = () => {
		if (page !== p) return; // 又点了别的页面
		// 12/02 换页两页同时动（39-motion.js pgSlide）：先记下旧页面在屏幕上的位置，换完再一起动；刚打开面板不动
		const nwPg = $('p-' + sec), oldPg = document.querySelector('section.page.on');
		let slide = null;
		try { if (how !== 'boot') slide = pgSlide(oldPg, nwPg, how === 'pop'); } catch (e) {}
		if (slide && nwPg) nwPg._noPgin = 1;
		// 12/02 记住上次的数据：这一页这次还没读过，先把上次的放上（39-motion.js pcRestore），跟着页面一起滑进来
		try { pcRestore(sec); } catch (e) {}
		$$('section.page').forEach((s) => s.classList.toggle('on', s.id === 'p-' + sec));
		document.body.classList.toggle('luci', sec === 'luci' || sec === 'lfull');
		document.body.classList.toggle('chatp', sec === 'chat' || (sec === 'aic' && AX.tab === 'chat'));
		if (sec !== 'aic') axStop();
		if (sec !== 'chat') chStop();
		if (sec !== 'luci' && prev && prev.startsWith('k:')) lfClose();
		if (sec !== 'lfull' && prev === 'lfull') lffClose();
		scrollTo({ top: 0 });
		if (slide) try { slide(); } catch (e) {}
		refresh();
		navReveal(p);
	};
	if (sliding) requestAnimationFrame(() => setTimeout(swap, 16)); else swap();
}
function sideOpen(on) {
	const was = $('side').classList.contains('open');
	$('side').classList.toggle('open', on); $('scrim').classList.toggle('open', on); if (on && token) loadMenu();
	if (on && window.sideSwShow) sideSwShow();
	if (on && !was && HS.ready && innerWidth < 900 && !hsS().side && !hsAdopt({ p: page, side: 1 }) && hsAct()) hsSet({ p: page, side: 1 }, true);
	if (!on && was) hsGone('side', 1);
}
$('sidenav').addEventListener('click', (e) => {
	const t = e.target.closest('button[data-ng]');
	if (t) {
		const id = t.dataset.ng, box = t.parentElement;
		navOpen[id] = box.classList.toggle('open') ? 1 : 0;
		box.classList.toggle('anim', !!navOpen[id]);
		t.setAttribute('aria-expanded', !!navOpen[id]);
		store.set('rp_nav', JSON.stringify(navOpen));
		return;
	}
	// 「服务」里的 OpenClash / PassWall：展开「代理」里对应的那一项，滚到那里
	const j = e.target.closest('button[data-jump]');
	if (j) {
		const id = j.dataset.jump, top = id.split('/')[0];
		navOpen[top] = 1; navOpen[id] = 1;
		store.set('rp_nav', JSON.stringify(navOpen));
		renderNav();
		const box = $('sidenav').querySelector(`[data-g="${CSS.escape(id)}"]`);
		if (box) { box.scrollIntoView({ block: 'start', behavior: 'smooth' }); box.classList.add('flash'); setTimeout(() => box.classList.remove('flash'), 1200); }
		return;
	}
	const b = e.target.closest('button[data-p]');
	if (b) {
		if (b.dataset.p === page && page.startsWith('k:')) { sideOpen(false); return; }
		const mp = b.dataset.mp;
		go(b.dataset.p, 'menu');
		// 搜出来的敏感信息：验证过的直接打开那一项；没验证的停在我的主页，滚到验证那里
		if (mp) setTimeout(() => { const t = document.querySelector('#meBox [data-mp="' + mp + '"]') || document.querySelector('#meBox [data-pwf], #meBox .mp-lock'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (t.dataset.mp === mp) t.click(); } }, 900);
	}
});
$('sideQ').addEventListener('input', renderNav);
$('sideQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $('sidenav').querySelector('button[data-p]'); if (b && $('sideQ').value.trim()) { $('sideQ').value = ''; go(b.dataset.p, 'menu'); renderNav(); } } });
renderNav();
// 顶栏 logo 就是菜单按钮（#menuBtn）：手机上打开菜单；电脑上菜单一直在左边，点了回概览
$('menuBtn').onclick = () => (matchMedia('(min-width:900px)').matches && document.body.classList.contains('app') ? go('home', 'menu') : sideOpen(true));
$('scrim').onclick = () => sideOpen(false);
// 从屏幕左边缘往右滑：能返回就返回（苹果手机添加到主屏幕后没有系统的侧滑返回），已经在第一页就打开菜单。
// 苹果手机在 Safari 浏览器里：左边缘归 Safari 自己的侧滑返回，面板不抢
(() => {
	const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	const SOLO = (() => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })();
	let x0 = null, y0 = 0, edge = false;
	addEventListener('touchstart', (e) => { const t = e.touches[0]; edge = t.clientX < 24 && !(e.target.closest && e.target.closest('.dock')); /* 从快捷栏最左边往右滑是滑玻璃，不开菜单 */ x0 = (edge && !(IOS && !SOLO)) || $('side').classList.contains('open') ? t.clientX : null; y0 = t.clientY; }, { passive: true });
	addEventListener('touchend', (e) => {
		if (x0 == null) return; const c = e.changedTouches[0], dx = c.clientX - x0, dy = Math.abs(c.clientY - y0); x0 = null;
		if (dx > 60 && dy < 80 && edge && !$('side').classList.contains('open')) { if (hsSub()) history.back(); else sideOpen(true); return; } // 12/07 点进来的返回，菜单进的开菜单
		if (dx < -60) sideOpen(false);
	}, { passive: true });
})();
const topLine = () => $('topbar').classList.toggle('scrolled', scrollY > 2);
addEventListener('scroll', topLine, { passive: true });
function topH() { const t = $('topbar'); document.documentElement.style.setProperty('--toph', Math.round(t.offsetHeight + (parseFloat(getComputedStyle(t).marginTop) || 0)) - 2 + 'px'); }
addEventListener('resize', topH);

let loading = false, loadSeq = 0, loadAt = 0, ptrBusy = false;
async function refresh(quiet) {
	const load = LOAD[page.startsWith('k:') ? 'luci' : page];
	if (!load) return;
	// 自动刷新：上一次还没完就跳过；手动刷新、切换页面：不等上一次（它可能卡住了），直接重新加载
	if (loading && quiet && Date.now() - loadAt < 25000) return;
	const my = ++loadSeq;
	loading = true; loadAt = Date.now();
	const pk = page.startsWith('k:') ? 'luci' : page;
	// 12/02：换页、打开时读数据不再弹「正在刷新」胶囊，页面上有东西时右上角蓝点闪（39-motion.js udOn），没东西放骨架；4 秒还没好再出胶囊「正在刷新 内容较多请耐心等待」。
	// 自己下拉刷新（ptrBusy）照旧是胶囊
	let ldT = 0;
	if (!quiet) {
		$('refreshBtn').innerHTML = '<span class="spin">↻</span>';
		try { pcRestore(pk); } catch (e) {}
		try { skOn(); } catch (e) {} // #130 空着的列表先放骨架（39-motion.js）
		if (ptrBusy) loadOn(); else { ldT = setTimeout(() => { ldT = -1; loadOn(true); }, 4000); try { udOn(); } catch (e) {} }
	}
	try { await load(quiet); try { skOff(); } catch (e) {} try { pcFresh(pk); pgErrOff(pk); if (pk === 'main' || pk === 'home') { prePages(); aicIntroSoon(); } } catch (e) {} }
	catch (e) {
		if (my !== loadSeq) return; // 已经有更新的一次加载了，这次的错误不用管
		try { skOff(true); } catch (e2) {}
		if (e instanceof NeedCodeError) return;
		if (e instanceof AuthError) return logout('密钥已失效 请重新粘贴连接地址');
		if (e instanceof OfflineError && svcExpired()) {
			// 托管服务到期暂停了：专属网址停了，所以连不上。直接说清楚，不要说成手机网络的问题
			setStatus(false, '已到期暂停');
			if ($('topSub').textContent === '正在连接…') $('topSub').textContent = '托管服务已到期';
			pxRender(PX.running, PX.mode, false);
			if (page === 'home') { $('hHead').textContent = '托管服务已到期'; $('hDesc').textContent = SVC_EXP_MSG() + '\n以下是上次的数据'; }
			if (page === 'main') mOff('');   // 首页上面的「托管服务已到期」卡片已经写清楚了
			svcRender();
			if (!quiet) toast('托管服务已到期 专属网址已暂停', true);
		} else if (e instanceof OfflineError && e.short === '本地版') {
			setStatus(false, '本地版');
			if ($('topSub').textContent === '正在连接…') $('topSub').textContent = '本地版无法在外面打开';
			pxRender(PX.running, PX.mode, false);
			if (page === 'home') { $('hHead').textContent = '路由器现在是本地版'; $('hDesc').textContent = '仅限连接家里 Wi-Fi 时打开\n以下是上次的数据'; }
			if (page === 'main') mOff('路由器当前是本地版 仅限连接家里 Wi-Fi 时打开\n以下是上次的数据');
			localOut();
		} else if (e instanceof OfflineError) {
			setStatus(false, e.short);
			if ($('topSub').textContent === '正在连接…') $('topSub').textContent = '无法连接路由器';
			pxRender(PX.running, PX.mode, false);
			if (page === 'home') { $('hHead').textContent = '无法连接路由器'; $('hDesc').textContent = e.message + '\n以下是上次的数据'; }
			if (page === 'main') mOff(e.message + '\n以下是上次的数据');
			const homeOff = () => (page === 'home' && $('hHead').textContent === '无法连接路由器') || (page === 'main' && !$('mOff').classList.contains('hidden'));
			// 只有「根本连不上 / 超时」才可能是手机网络的问题；收到 Cloudflare 的 530/502 说明手机网络是通的
			const netErr = ['离线', '超时', '手机未联网'].includes(e.short);
			cloudFetch(Date.now() - cloudAt > 10000).then((c) => {
				if (!c || isOnline()) return;
				const l = cloudLine(c);
				if (l) {
					setStatus(false, c.label[c.s.state]);
					if (homeOff()) offText('Cloudflare 实时判断 · ' + l + '\n以下是上次的数据');
				} else if (netErr && c.s.state === 'ok' && c.r && cNow(c) - c.r.last < 300e3 && !c.probe?.fail) {
					// 云端说路由器好好的，那就是手机到路由器这段网络的问题
					setStatus(false, '手机网络问题');
					if (homeOff()) offText(`Cloudflare 显示路由器一切正常（${cAgo(c, c.r.last)}前报告过） 手机到 Cloudflare 的网络不通\n可能是手机网络不稳定 或手机连接的是这台路由器的 Wi-Fi 而 ${pxAct()?.name || '代理插件'} 正在重启\n请稍后下拉刷新 以下是上次的数据`);
				}
			}).catch(async () => {
				if (!netErr || isOnline()) return;
				// 专属网址和云端都连不上：先马上标出来，再查一下是手机没网，还是连不上 Cloudflare，还是只有这个网址连不上（最多几秒），查完换成更具体的说法
				let dg = Date.now() - DG.at < 30e3 ? DG.v : null;
				if (!dg) {
					setStatus(false, '手机网络问题');
					dg = await netDiag().catch(() => ({}));
					DG = { at: Date.now(), v: dg };
					if (isOnline()) return;
				}
				const home = pxAct() ? '手机连接的是这台路由器的 Wi-Fi 时 也可能是 ' + pxAct().name + ' 正在重启或代理节点异常 面板会在几分钟内自动改走直连' : '';
				let st = '手机网络问题', t;
				if (dg.official) { st = '无法连接专属网址'; t = `手机可以打开官网 但无法连接专属网址和官网中转\n${home ? home + '\n' : ''}请切换 Wi-Fi 或手机流量后重试\n仍然无法连接时 请在官网「问题反馈」中反馈`; }
				else if (dg.cn) { st = '线路不通'; t = `手机已联网 但无法连接 Cloudflare 官网和专属网址都使用 Cloudflare\n部分地区的运营商访问 Cloudflare 不稳定 请切换 Wi-Fi 或手机流量 或打开再关闭飞行模式后重试\n${home}`; }
				else t = `手机未联网 请检查 Wi-Fi 或手机流量\n${home}`;
				setStatus(false, st);
				if (homeOff()) offText(t.trim() + '\n以下是上次的数据');
			});
		} else if (/无法连接|连不上|超时/.test(e.message)) setStatus(false, '离线');
		// 12/02：页面最上面有「连不上路由器」+「重试」那条时不再弹提示（长提示会盖住那条）；首页、概览照旧
		if (!quiet) { let shown = false; try { shown = pgErrOn(e, pk); } catch (x) {} if (!shown) toast(e.message, true); }
	} finally {
		if (!quiet) { if (ptrBusy || ldT === -1) loadOff(); clearTimeout(ldT); try { udOff(); } catch (x) {} }
		if (my === loadSeq) { loading = false; $('refreshBtn').textContent = '↻'; }
	}
}
$('refreshBtn').onclick = () => { S.state = null; S.schema = {}; refresh(); };
/* 下拉刷新（用户 11/26：刷新按钮去掉，换成往下拉，所有设备都要适配）
   手机、平板：在页面最顶上往下拉，拉过 64px 松手就刷新；顶上出现一个圆圈，跟着手指转。
   电脑：触控板在最顶上继续往上滑（滚轮向上）也算；另外点顶栏的「● 在线」也能刷新。
   浏览器自己的下拉重新加载整页关掉（overscroll-behavior），不然会跟这个打架。
   有弹窗、菜单开着、在聊天页（自己有滚动）或原版后台页时不管。 */

async function ptrRun() {
	if (ptrBusy) return;
	ptrBusy = true;
	loadOn(true);
	S.state = null; S.schema = {};
	try { await refresh(); } catch (e) {}
	loadOff();
	ptrBusy = false;
}
function ptrOk() {
	const b = document.body;
	return !ptrBusy && (window.scrollY || document.documentElement.scrollTop) <= 0 && !document.querySelector('.modal') && !$('side').classList.contains('open') && !b.classList.contains('chatp') && !b.classList.contains('luci') && !(typeof LK !== 'undefined' && LK.on);
}
{
	const el = $('ptr'), MAX = 64;
	let y0 = null, dy = 0;
	addEventListener('touchstart', (e) => { y0 = e.touches.length === 1 && ptrOk() ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
	addEventListener('touchmove', (e) => {
		if (y0 == null) return;
		dy = e.touches[0].clientY - y0;
		if (dy <= 0 || (window.scrollY || 0) > 0) { el.classList.remove('pull'); el.style.setProperty('--py', '0'); return; }
		const p = Math.min(1, dy / (MAX * 1.6));
		el.classList.add('pull'); el.classList.toggle('ready', dy * 0.6 >= MAX); el.style.setProperty('--py', p.toFixed(3)); ptrText(dy * 0.6 >= MAX ? '松开刷新' : '下拉刷新');
	}, { passive: true });
	addEventListener('touchend', () => {
		if (y0 == null) return;
		const hit = dy * 0.6 >= MAX; y0 = null;
		el.classList.remove('ready');
		if (hit) ptrRun(); else { el.classList.remove('pull'); el.style.setProperty('--py', '0'); }
	}, { passive: true });
	// 滚轮：只算「已经停在最顶上以后」新开始的向上滑；从下面一路滑上来的惯性不算（不然滑到顶就会误刷新）
	let acc = 0, accT = 0, moveT = 0;
	addEventListener('scroll', () => { moveT = Date.now(); }, { passive: true });
	addEventListener('wheel', (e) => {
		if (e.deltaY >= 0 || !ptrOk() || Date.now() - moveT < 700) { acc = 0; return; }
		if (Date.now() - accT > 400) acc = 0;
		accT = Date.now(); acc += -e.deltaY;
		if (acc > 260) { acc = 0; ptrRun(); }
	}, { passive: true });
}
// 手机上后台任务只显示一个点，点一下看在做什么
$('jobPill').onclick = () => toast($('jobText').textContent);
$('jobPill').style.cursor = 'pointer';

