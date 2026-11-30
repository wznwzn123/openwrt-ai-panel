/* 6.1 上网统计（用户 11/30 18:16「单独统计 app 和网站使用情况，还能打开对应的设备查看」；方案见私有仓库 HANDOFF 第 4 节）
 * 路由器上的 cmcp-usage 每分钟把今天的记录写进 /tmp/cmcp_usage.json，这里给面板读：
 *   usage_get  设备列表（今天的流量、在线分钟、用得最多的网址）；带 mac 时给这台的全部网址、对不上的地址、每小时流量，装了应用过滤（OAF 7）再给它记的 App 时间
 *   usage_set  打开 / 关掉（只有主账号：会记全家访问的网址，开关各重启一次 dnsmasq）
 * 家人：要有「上网统计」权限（usage 组，主账号一个人一个人开），看哪些设备按主账号给他选的（他自己的 / 全家 / 勾的那几台）。
 * 网址对应哪个 App 由面板对照官网的网址表。记录只在内存里，不上传。 */
const US_OUT = getenv('CMCP_US_OUTF') || '/tmp/cmcp_usage.json', US_ST = getenv('CMCP_US_STF') || ETC + '/usage.json';
// 家人能看的设备：null = 全部
function us_scope() {
	if (ROLE != 'sub') return null;
	let u = type(FAM_US) == 'object' ? FAM_US : { m: 'own' };
	if (u.m == 'all') return null;
	let m = {};
	if (u.m == 'pick') { for (let x in (type(u.macs) == 'array' ? u.macs : [])) m[lc('' + x)] = 1; return m; }
	return own_mine();
}
// 开着硬件加速：卸载后的连接字节数不更新，每个网址的流量数不全（面板提示）
function us_hw() { return uci_get('firewall.@defaults[0].flow_offloading_hw') == '1'; }
P.usage_get = function(a) {
	let st = cmcp_readj(US_ST, {});
	if (type(st) != 'object') st = {};
	let on = !!st.on, o = on ? cmcp_readj(US_OUT, null) : null, sc = us_scope();
	let r = { on, dns: on ? !!st.dns : null, why: on ? (st.why ?? null) : null, oaf: oaf_kind(), hw: us_hw(), owner: ROLE != 'sub', day: o?.day ?? null, at: o?.at ?? 0, devs: [] };
	// 还没打开：主账号看一眼能不能记网址（打开前就知道）
	if (!on && ROLE != 'sub') { try { let c = json(sh(SBIN + '/cmcp-usage check 2>/dev/null').out ?? ''); if (type(c) == 'object') { r.dns = !!c.dns; r.why = c.why ?? null; r.busy = !!c.busy; } } catch (e) {} }
	let devs = type(o?.devs) == 'object' ? o.devs : {};
	let mac = lc(trim('' + (a?.mac ?? '')));
	for (let m in devs) {
		if (sc && !sc[m]) continue;
		let d = devs[m], doms = [];
		for (let h in (type(d.d) == 'object' ? d.d : {})) { let x = d.d[h]; push(doms, [h, +x[3] || 0, +x[4] || 0, +x[0] || 0, +x[1] || 0, +x[2] || 0]); }
		// 用得多的在前：分钟数，一样的看字节
		doms = sort(doms, (p, q) => (q[1] - p[1]) || (q[2] - p[2]));
		let it = { mac: m, name: CL.dev_label(m, d.n ?? null) ?? '', act: +d.act || 0, b: +d.b || 0, top: slice(doms, 0, 8) };
		if (m == mac) {
			let xs = [];
			for (let ip in (type(d.x) == 'object' ? d.x : {})) { let x = d.x[ip]; push(xs, [ip, +x[3] || 0, +x[4] || 0, +x[1] || 0, +x[2] || 0]); }
			r.det = { mac: m, doms, x: slice(sort(xs, (p, q) => (q[1] - p[1]) || (q[2] - p[2])), 0, 100), h: type(d.h) == 'array' ? d.h : [], apps: null };
			// 装了应用过滤（OAF 7）：它记的每个 App 今天用了多久（秒），比按网址估算的准
			if (r.oaf == 'fwx') { let l = fwx('dev_visit_time', { mac: m })?.list; if (type(l) == 'array') r.det.apps = map(filter(l, (x) => +x.t > 0), (x) => ({ id: +x.id, name: '' + (x.name ?? ''), t: +x.t })); }
		}
		push(r.devs, it);
	}
	r.devs = sort(r.devs, (p, q) => (q.act - p.act) || (q.b - p.b));
	if (length(mac) && !r.det) die('没有这台设备的记录');
	return r;
};
P.usage_set = function(a) {
	if (ROLE == 'sub') die('只有主账号能开关上网统计');
	let on = !!a?.on, j = null;
	try { j = json(sh(SBIN + '/cmcp-usage ' + (on ? 'on' : 'off') + ' 2>/dev/null').out ?? ''); } catch (e) {}
	if (type(j) != 'object') die(on ? '打开失败' : '关掉失败');
	if (!j.ok) die(j.error ?? (on ? '打开失败' : '关掉失败'));
	return P.usage_get({});
};
