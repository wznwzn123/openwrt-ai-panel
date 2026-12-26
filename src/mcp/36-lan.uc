
/* ---------------- 6.0 第 82 项：家里局域网直接打开面板（http://路由器地址:906） ----------------
 * 端口只绑在局域网地址上（/etc/init.d/claude-mcp 的 lan 实例），外网、访客网络连不进来。
 * 登录两种：从已登录的原版后台点「服务 → 路由器面板」（rpcd 的 cmcp ticket 发一张 2 分钟、用一次的票，免输）；
 *           直接打开就输一次路由器后台（root）密码（输错 5 次锁 15 分钟）。都按主账号算，这台电脑 / 手机记住。 */
const LAN_T = getenv('CMCP_LAN_T') || '/tmp/cmcp_lt';
// 请求是不是从家里局域网来的（隧道进来的是 127.0.0.1，不算）
// 另外挡三种「看着像局域网、其实不是」的：经过反向代理转发的（带 X-Forwarded-For 等）、别的网站在你浏览器里偷偷发的
// （不是 JSON 请求）、DNS 重绑定（网址不是路由器的地址 / 局域网名字）
function lan_client() {
	for (let h in ['HTTP_X_FORWARDED_FOR', 'HTTP_X_REAL_IP', 'HTTP_CF_CONNECTING_IP', 'HTTP_FORWARDED']) if (length(getenv(h) ?? '')) return null;
	if (!match(lc(getenv('CONTENT_TYPE') ?? ''), /^application\/json/)) return null;
	let host = lc(replace(getenv('HTTP_HOST') ?? '', /:\d+$/, ''));
	if (!re_all(host, /^(\d+\.\d+\.\d+\.\d+|\[[0-9a-f:.]+\]|[a-z0-9-]+|[a-z0-9.-]+\.(lan|local|home|internal|home\.arpa))$/)) return null;
	let ra = replace(getenv('REMOTE_ADDR') ?? '', /^::ffff:/, '');
	if (match(ra, /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.)/)) return ra;
	if (match(lc(ra), /^(fe80|fd[0-9a-f]{2}|fc[0-9a-f]{2}):/)) return ra;
	return null;
}
function lan_issue(a, via) {
	let id = rand_str(8), sec = rand_str(32);
	if (!id || !sec) die('生成钥匙失败 请重试');
	let d = devs_read();
	for (let k in keys(d)) if (dev_lan_gone(d[k])) delete d[k];
	let ids = sort(keys(d), (x, y) => (d[x].at ?? 0) - (d[y].at ?? 0));
	while (length(ids) >= 30) delete d[shift(ids)];
	let name = substr(replace('' + (a?.name ?? ''), /[[:cntrl:]<>"]/g, ''), 0, 40) || '电脑';
	d[id] = { s: sec, name, at: time(), rot: time(), via };
	devs_write(d);
	DEV_ID = id;
	try { sh(sprintf('%s/cmcp-notify info login %s %s login >/dev/null 2>&1 &', SBIN, shq('局域网中有设备打开了面板 ' + name), shq('用' + via + '登录（来自 ' + lan_client() + '）\n非本人操作时 请立即在面板「我的主页 → 敏感信息」中退出这台设备 并修改路由器后台密码'))); } catch (e) {}
	// once：托管版不记住，手机上只放在这次打开里（12/01）
	return { dev: id + '.' + sec, id, name, once: dev_lan_once(d[id]) };
}
P.lan_open = function(a) {
	if (!lan_client()) die('仅限家里局域网使用');
	let t = '' + (a?.ticket ?? '');
	if (!re_all(t, /^[a-z2-9]{24}$/)) die('链接不完整 请在原版后台重新点按「路由器面板」');
	let f = LAN_T + '/' + t, st = stat(f);
	if (!st || time() - st.mtime > 120) { unlink(f); die('链接已过期 请在原版后台重新点按「路由器面板」'); }
	unlink(f);
	return lan_issue(a, LAN_VIA_LUCI);
};
P.lan_pw = function(a) {
	if (!lan_client()) die('仅限家里局域网使用');
	rootpw_check(a?.pw, '局域网打开面板时的路由器后台密码');
	return lan_issue(a, LAN_VIA_PW);
};
// 家里局域网的面板地址（「我的主页」里显示）
function lan_addr() {
	let port = +trim(readfile(ETC + '/lan_port') ?? '') || 906;
	if (stat(ETC + '/lan_off')) return null;
	let ip = trim(split(split(uci_get('network.lan.ipaddr') ?? '', ' ')[0], '/')[0]);
	return re_all(ip, /^\d+\.\d+\.\d+\.\d+$/) ? { ip, port, url: 'http://' + ip + ':' + port + '/panel/' } : null;
}
/* ---------- 12/06 App 在家直连（用户 00:2x 弹窗：只读的走家里、先核对路由器、不显示、不加开关）----------
 * 托管 AI 版、自建版的面板开在专属网址（https，走隧道）。在安卓 App 里、手机连着家里 Wi-Fi 时，面板把只读的请求交给 App，
 * 由 App 直接发到家里地址（http://路由器:906/cgi-bin/mcp/pass），少走一趟隧道。
 *   · panel/lan_pass（经隧道、带普通通行证）：给家里地址、一张家里通行证，和 sha256(路由器自己的密钥:n)
 *   · panel/lan_hi（家里地址 /cgi-bin/mcp/lan，只认局域网来的）：回同一个 sha256；面板核对对上了才走家里
 *     （别人家同网段的路由器、冒充的都算不出来，也就拿不到家里通行证）
 *   · 家里通行证：只认家里局域网来的、只能用 LAN_RD 里的方法（都是只读、不含密钥和订阅这类内容），1 小时；
 *     在家里 Wi-Fi 上是明文，被截到也只能在家里看 1 小时状态，改不了东西
 * 密钥放内存（/tmp），路由器重启就换一把，面板会重新核对 */
const LAN_KEY_F = getenv('CMCP_LANKEY_F') || '/tmp/cmcp_lankey';
const LAN_RD = { whoami: 1, remote_flags: 1, jobs: 1, svc_info: 1, edition_state: 1, home_stats: 1, live: 1, overview: 1, black_state: 1,
	pause_list: 1, dev_own: 1, rl_get: 1, hot_checks: 1, wd: 1, groups: 1, connections: 1, node_check: 1, devices: 1, netcheck: 1, core_ps: 1, dev_live: 1 };
// 这个请求能不能用家里通行证：家里局域网来的，方法在只读名单里
function lan_rd_ok(method) { return substr('' + method, 0, 6) == 'panel/' && !!LAN_RD[substr(method, 6)] && !!lan_client(); }
function lan_key(make) {
	let k = trim(readfile(LAN_KEY_F) ?? '');
	if (re_all(k, /^[a-z0-9]{32}$/)) return k;
	if (!make) return null;
	k = rand_str(32);
	if (!k) die('生成密钥失败 请重试');
	writefile(LAN_KEY_F, k); sh('chmod 600 ' + shq(LAN_KEY_F));
	// 两个请求同时生成：以最后写进去的为准
	k = trim(readfile(LAN_KEY_F) ?? '');
	return re_all(k, /^[a-z0-9]{32}$/) ? k : die('生成密钥失败 请重试');
}
function lan_chk(n, make) {
	if (!re_all('' + (n ?? ''), /^[a-z0-9]{32}$/)) die('核对码无效');
	let k = lan_key(make);
	if (!k) die('未发放家里通行证');
	return hash_str(k + ':' + n);
}
P.lan_pass = function(a) {
	if (MODE != 'pass' || !DEV_ID) die('请先登录');
	let l = lan_addr();
	if (!l) die('家里局域网打开面板已关闭');
	let c = lan_chk(a?.n, true), ps = pass_issue(DEV_ID, true);
	return { ip: l.ip, port: l.port, lp: ps.pass, exp: ps.exp, chk: c };
};
P.lan_hi = function(a) {
	if (!lan_client()) die('仅限家里局域网使用');
	return { chk: lan_chk(a?.n, false) };
};
const LAN_WHO0 = P.whoami;
P.whoami = function(a) {
	let r = LAN_WHO0(a);
	r.lan = lan_addr();
	// 在家里局域网用原版后台 / 路由器后台密码登录的：没有官网账号，跟应急登录一样只有这台路由器的敏感信息
	if (DEV && !DEV.uid && (DEV.via == LAN_VIA_LUCI || DEV.via == LAN_VIA_PW)) { r.emerg = true; r.lanin = true; }
	return r;
};
