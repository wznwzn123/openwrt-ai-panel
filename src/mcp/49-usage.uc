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
	let r = { on, dns: on ? !!st.dns : null, why: on ? (st.why ?? null) : null, note: on ? (st.note ?? null) : null, oaf: oaf_kind(), hw: us_hw(), owner: ROLE != 'sub', day: o?.day ?? null, at: o?.at ?? 0, devs: [] };
	// 还没打开：主账号看一眼能不能记网址（打开前就知道）
	if (!on && ROLE != 'sub') { try { let c = json(sh(SBIN + '/cmcp-usage check 2>/dev/null').out ?? ''); if (type(c) == 'object') { r.dns = !!c.dns; r.why = c.why ?? null; r.note = c.note ?? null; r.busy = !!c.busy; } } catch (e) {} }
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
/* 「服务器地址 → 公司 / App」表（6.1，用户 11/30 18:45 弹窗选「按服务器地址认 App」）：对不上网址的地址（App 自己查 DNS、写死地址的）按服务器地址段认公司。
   官网 /api/apps/ips（约 60 KB，地址段来自 ipverse/as-ip-blocks，CC0），面板打开一台设备、有这种地址时才来要；放内存盘 /tmp/cmcp_ips.json，超过一天再下载，
   7 天没人用看门狗（cmcp-guard）删掉。只下载，什么都不传上去；对照在面板（手机）上做。测试用 CMCP_US_IPSF（文件）、CMCP_SP_HUB（官网地址） */
const US_IPS = getenv('CMCP_US_IPSF') || '/tmp/cmcp_ips.json';
function us_ips_clean(j) {
	if (type(j) != 'object' || type(j.orgs) != 'array' || !sp_w('' + (j.v ?? ''), /^[a-f0-9]+$/, 40) || length('' + j.v) < 6) return null;
	let orgs = [], n = 0;
	for (let o in j.orgs) {
		if (length(orgs) >= 300) break;
		if (type(o) != 'array' || !sp_w('' + o[0], /^[a-z0-9_]+$/, 30) || type(o[1]) != 'string' || !length(o[1])) continue;
		let v4 = filter(split('' + (o[4] ?? ''), ' '), (c) => sp_w(c, /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\/[0-9]{1,2}$/, 18));
		let v6 = filter(split('' + (o[5] ?? ''), ' '), (c) => sp_w(c, /^[0-9a-f:]+\/[0-9]{1,3}$/, 43));
		n += length(v4) + length(v6);
		if (n > 30000) break;
		if (length(v4) || length(v6)) push(orgs, [o[0], substr(o[1], 0, 30), substr('' + (o[2] ?? ''), 0, 40), sp_w('' + (o[3] ?? ''), /^[a-z0-9_]+$/, 30) ? '' + o[3] : '', join(' ', v4), join(' ', v6)]);
	}
	return length(orgs) ? { v: '' + j.v, at: substr('' + (j.at ?? ''), 0, 10), orgs } : null;
}
function us_ips() {
	let st = stat(US_IPS), o = st ? cmcp_readj(US_IPS, null) : null, fl = US_IPS + '.fail';
	if ((!o || time() - st.mtime > 86400) && time() - (stat(fl)?.mtime ?? 0) > 600) {
		let hub = getenv('CMCP_SP_HUB') || CL.ann_hub(), tmp = US_IPS + '.dl';
		sh(sprintf('curl -sf -m 15 -o %s %s', shq(tmp), shq(hub + '/api/apps/ips')));
		let n = us_ips_clean(cmcp_readj(tmp, null));
		unlink(tmp);
		if (n) { cmcp_writej(US_IPS, n); o = n; unlink(fl); }
		else writefile(fl, '1');
	}
	if (type(o) != 'object' || type(o.orgs) != 'array') return null;
	writefile(US_IPS + '.used', '');
	return o;
}
// 给面板：整张表（面板按版本存在手机里，版本一样只回「没变」）。公开数据，放在「查看」里
P.usage_ips = function(a) {
	let t = us_ips();
	if (!t) return { err: '下载官网的地址表失败 请稍后重试' };
	if (a?.v && a.v == t.v) return { v: t.v, same: true };
	return t;
};
P.usage_set = function(a) {
	if (ROLE == 'sub') die('仅主账号可以开关上网统计');
	let on = !!a?.on, j = null;
	try { j = json(sh(SBIN + '/cmcp-usage ' + (on ? 'on' : 'off') + ' 2>/dev/null').out ?? ''); } catch (e) {}
	if (type(j) != 'object') die(on ? '开启失败' : '关闭失败');
	if (!j.ok) die(j.error ?? (on ? '开启失败' : '关闭失败'));
	return P.usage_get({});
};
