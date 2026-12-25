// 6.0 第 87 项：从列表里删掉的离线设备记在这里（MAC 或 ip:地址 → 删的时间）；设备再连上就自动重新出现
const DH_PATH = replace(CL.DN_PATH, /devnames\.json$/, 'devhide.json');
// 6.0 第 84 项：设备图标，用户自己选的记在 devnames.json 里（icon）；没选的面板按名字和厂商猜
// 6.0 第 84 项：也能用相册里的照片当图标（面板裁成小方图再传上来，每张不到 40 KB），一台一个文件；列表里只带版本号，图另外取
const DI_DIR = replace(CL.DN_PATH, /devnames\.json$/, 'devimg');
const DI_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+\/=]+$/;
const di_file = (mac) => DI_DIR + '/' + replace(mac, /:/g, '') + '.txt';
const DEV_ICONS = ['phone', 'tablet', 'laptop', 'pc', 'tv', 'console', 'watch', 'speaker', 'camera', 'printer', 'router', 'iot', 'other'];
// 6.0 第 26 项：深度扫描找到的、不走 DHCP 的设备（手动设了 IP 的）记在这里，不在线了也留在列表里（30 天）
const ARP_F = getenv('CMCP_ARP') || '/proc/net/arp', SCAN_F = ETC + '/scan.json';
// 分流页只要设备名字、IP、在不在线：不去问 Clash 的整份连接列表（连接多时很慢，用户 11/29 报分流加载慢）
let DEV_LITE = false;
P.devices = function() {
	let leases = lease_map(), scanned = CL.readj(SCAN_F, {});
	if (type(scanned) != 'object') scanned = {};
	for (let mac, x in scanned) if (type(x) == 'object' && x.ip && !leases[x.ip]) leases[x.ip] = { mac, name: CL.dev_label(mac, null), orig: null };
	let arp = {}, wdev = {};
	for (let w in ['wan', 'wan6']) try { let st = json(sh('ifstatus ' + w).out); if (st?.l3_device) wdev[st.l3_device] = 1; if (st?.device) wdev[st.device] = 1; } catch (e) {}
	for (let l in split(readfile(ARP_F) ?? '', '\n')) {
		let m = mac17(match(l, /^(\d+\.\d+\.\d+\.\d+)\s+\S+\s+(0x\S+)\s+([0-9a-fA-F:]+)\s+\S+\s+(\S+)/), 3, true);
		if (m && m[2] != '0x0' && m[3] != '00:00:00:00:00:00' && !wdev[m[4]]) arp[m[1]] = { mac: lc(m[3]), dev: m[4] };
	}
	let stats = {};
	if (!DEV_LITE) try {
		let cf = getenv('CMCP_DEV_CONNS'); // 测试用：假的连接列表文件
		for (let c in ((cf ? json(readfile(cf) ?? '{}') : api('GET', '/connections', null, 5))?.connections ?? [])) {
			let ip = c.metadata?.sourceIP;
			if (!ip) continue;
			if (!stats[ip]) stats[ip] = { conns: 0, dl: 0, ul: 0, proxied: 0 };
			stats[ip].conns++;
			stats[ip].dl += +c.download || 0;
			stats[ip].ul += +c.upload || 0;
			if ((c.chains ?? [])[0] && c.chains[0] != 'DIRECT') stats[ip].proxied++;
		}
	} catch (e) {}

	// 在不在线：连着本机 Wi-Fi 的一定在；别的看 ARP 表；只有连接统计里有、邻居表说问了不回（FAILED）的不算
	let wm = {}, amac = {}, ne = nb_state();
	try { wm = wifi_macs(); } catch (e) {}
	for (let ip in arp) amac[arp[ip].mac] = 1;
	nb_probe(ne, wm, wdev);
	// 在线多久：cmcp-traffic 每分钟记一次（Wi-Fi 设备用无线驱动报的连上时长，更准）
	let on = CL.readj('/tmp/cmcp_online.json', {}), now = time();
	let seen = {}, list = [], al = CL.dev_aliases(), hid = CL.readj(DH_PATH, {}), hch = false;
	if (type(hid) != 'object') hid = {};
	// 删过的设备 30 天后从记录里清掉（那时 DHCP 记录一般早没了）
	for (let k, t in hid) if (now - (+t || 0) > 30 * 86400) { delete hid[k]; hch = true; }
	function add(ip) {
		if (seen[ip]) return;
		seen[ip] = 1;
		let l = leases[ip] ?? {}, a = arp[ip] ?? {}, mac = l.mac ?? a.mac, wf = !!(mac && wm[mac] && (arp[ip] || !amac[mac])), online = wf || ((!!arp[ip] || !!stats[ip]) && ne[ip]?.st != 'FAILED');
		let hk = mac ?? ('ip:' + ip);
		if (hid[hk]) { if (!online) return; delete hid[hk]; hch = true; }
		let since = online && mac && +on[mac] > 0 && +on[mac] <= now ? +on[mac] : null, x = mac ? al[mac] : null;
		push(list, { ip, mac, name: l.name ?? (mac ? CL.dev_label(mac, null) : null), orig: l.orig ?? null, renamed: !!(type(x) == 'object' && x.name), icon: type(x) == 'object' && x.icon ? x.icon : null, img: type(x) == 'object' && x.img ? x.img : null, online, since, iface: a.dev, stats: stats[ip], ...(wf ? { wifi: true } : {}) });
	}
	for (let ip in keys(leases)) add(ip);
	for (let ip in keys(arp)) add(ip);
	// 路由器自己的地址不算设备（12/03 晚：OpenClash 自己发的连接（测延迟、更新订阅）来源是路由器的 WAN 地址，原来多出一台「未命名设备」）。
	// 只有连接统计里有内网地址时才查一次本机地址；CMCP_SELF_IPS（逗号隔开）是测试用的
	let self = {};
	if (length(filter(keys(stats), (ip) => !leases[ip] && !arp[ip]))) {
		let sv = getenv('CMCP_SELF_IPS');
		if (sv != null) for (let a in split(sv, ',')) self[lc(trim(a))] = 1;
		else for (let l in split(sh('ip -o addr show 2>/dev/null').out ?? '', '\n')) { let m = match(l, /\binet6? ([0-9a-fA-F.:]+)\//); if (m) self[lc(m[1])] = 1; }
	}
	for (let ip in keys(stats)) if (!self[lc(ip)] && match(ip, /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./)) add(ip);
	if (hch) { writefile(DH_PATH + '.tmp', sprintf('%J', hid)); rename(DH_PATH + '.tmp', DH_PATH); }
	list = sort(list, (x, y) => ((y.online ? 1 : 0) - (x.online ? 1 : 0)) || ((y.stats?.dl ?? 0) - (x.stats?.dl ?? 0)));
	return { devices: list };
};

// 给设备改名字、换图标（按 MAC 记，路由器重启、换 IP 都还在）；名字留空就是改回原来的，图标留空就是改回自动认
// 只传 icon 时不动名字；只传 name（或都不传，老面板）时不动图标
function dn_write(d) {
	let ks = keys(d);
	// 最多记 500 台（够用了），多了把最早改的去掉
	if (length(ks) > 500) for (let k in slice(sort(ks, (x, y) => (d[x].at ?? 0) - (d[y].at ?? 0)), 0, length(ks) - 500)) delete d[k];
	writefile(CL.DN_PATH + '.tmp', sprintf('%J', d));
	rename(CL.DN_PATH + '.tmp', CL.DN_PATH);
}
P.dev_rename = function(a) {
	let mac = lc(trim('' + (a.mac ?? '')));
	if (!re_all(mac, /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/)) die('设备地址不正确');
	let d = CL.readj(CL.DN_PATH, {});
	if (type(d) != 'object') d = {};
	let e = type(d[mac]) == 'object' ? d[mac] : {};
	if (exists(a, 'name') || !exists(a, 'icon')) {
		let name = trim(replace('' + (a.name ?? ''), /[[:cntrl:]]/g, ''));
		if (length(name) > 60) die('名字过长 最多 20 个字');
		if (length(name)) e.name = name; else delete e.name;
	}
	// 选了内置图标就不用照片了
	if (exists(a, 'icon')) {
		let ic = '' + (a.icon ?? '');
		if (length(ic) && index(DEV_ICONS, ic) < 0) die('图标不存在');
		if (length(ic)) e.icon = ic; else delete e.icon;
		if (e.img) { unlink(di_file(mac)); delete e.img; }
	}
	if (exists(a, 'img')) {
		let im = '' + (a.img ?? '');
		if (length(im)) {
			if (length(im) > 40000 || !match(im, DI_RE)) die('图片无效或过大 请更换');
			let n = 0;
			for (let k, x in d) if (type(x) == 'object' && x.img && k != mac) n++;
			if (n >= 200) die('最多给 200 台设备设照片');
			mkdir(DI_DIR);
			writefile(di_file(mac) + '.tmp', im);
			rename(di_file(mac) + '.tmp', di_file(mac));
			e.img = time();
		} else if (e.img) { unlink(di_file(mac)); delete e.img; }
	}
	if (e.name || e.icon || e.img) { e.at = time(); d[mac] = e; } else delete d[mac];
	dn_write(d);
	return { ok: true, mac, name: e.name ?? null, icon: e.icon ?? null, img: e.img ?? null };
};
// 取设备照片：{ macs: [...] } → { imgs: { mac: 'data:image/...' } }
P.dev_imgs = function(a) {
	let out = {}, al = CL.dev_aliases();
	for (let m in slice(type(a?.macs) == 'array' ? a.macs : [], 0, 300)) {
		m = lc('' + m);
		if (!re_all(m, /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/) || !al[m]?.img) continue;
		let v = readfile(di_file(m));
		if (v && match(v, DI_RE)) out[m] = v;
	}
	return { imgs: out };
};

P.connections = function(a) {
	let data = api('GET', '/connections');
	let leases = lease_map();
	let kw = a?.filter ? lc(a.filter) : null, list = [];
	for (let c in (data?.connections ?? [])) {
		let m = c.metadata ?? {};
		let e = {
			id: c.id,
			host: (m.host || m.sniffHost || m.destinationIP || '?'),
			port: m.destinationPort,
			net: m.network,
			src: m.sourceIP,
			src_name: leases[m.sourceIP]?.name,
			rule: (c.rule ?? '') + (length(c.rulePayload ?? '') ? ':' + c.rulePayload : ''),
			chain: c.chains ?? [],
			dl: +c.download || 0,
			ul: +c.upload || 0,
			start: c.start,
		};
		if (kw && index(lc(sprintf('%J', e)), kw) < 0) continue;
		push(list, e);
	}
	list = sort(list, (x, y) => (y.dl + y.ul) - (x.dl + x.ul));
	if (length(list) > 300) list = slice(list, 0, 300);
	return { total: length(data?.connections ?? []), download_total: data?.downloadTotal, upload_total: data?.uploadTotal, connections: list };
};

/* ---------------- 面板：OpenClash 全功能接口 ---------------- */

const OC_SH = '/usr/share/openclash';
const OC_FILE_DIRS = {
	config: '/etc/openclash/config',
	custom: '/etc/openclash/custom',
	overwrite: '/etc/openclash/overwrite',
	proxy_provider: '/etc/openclash/proxy_provider',
	rule_provider: '/etc/openclash/rule_provider',
};
const OC_SEC_TYPES = { config_subscribe: 1, dns_servers: 1, config_overwrite: 1, authentication: 1, lan_ac_traffic: 1 };
const UNLOCK_LABELS = {
	prime_video: 'Amazon Prime Video', bahamut: 'Bahamut Anime', bilibili: 'Bilibili', claude: 'Claude',
	dazn: 'DAZN', discovery: 'Discovery Plus', disney: 'Disney Plus', gemini: 'Gemini', google: 'Google',
	hbo_max: 'HBO Max', netflix: 'Netflix', openai: 'OpenAI', paramount: 'Paramount Plus', spotify: 'Spotify',
	steam: 'Steam', tvb: 'TVB Anywhere+', ytb: 'YouTube Premium',
};
const OC_JOBS = {
	sub: 'openclash\\.sh', geo: 'openclash_geo\\.sh', chnroute: 'openclash_chnroute\\.sh',
	core: 'openclash_core\\.sh', plugin: 'openclash_update\\.sh', debug: 'openclash_debug\\.sh',
	service: '/etc/init\\.d/openclash',
};

function ucur() { let c = require('uci').cursor(); c.load('openclash'); return c; }
function bg(cmd) { sh(sprintf('nohup sh -c %s >/dev/null 2>&1 </dev/null &', shq(cmd))); }
// 12/02 慢接口先回缓存（官网公告、反馈进度、有没有新版本、托管服务到期时间）：缓存过期了照样先回上次的，
// 后台再去官网取新的（90-rpc.uc 的 CMCP_CLI=bg），下次打开就是新的。同一样东西 60 秒内只取一次；没有缓存（刚重启）照旧当场取
function swr_bg(k, uid) {
	let lk = '/tmp/cmcp_swr.' + k + (uid ? '.' + uid : ''), st = stat(lk);
	if (st && time() - st.mtime < 60) return;
	writefile(lk, '' + time());
	// 网页服务给的 REQUEST_METHOD 等会传下去，要去掉，不然后台那一半会当成网页请求
	bg(sprintf('unset REQUEST_METHOD CONTENT_LENGTH PATH_INFO QUERY_STRING; CMCP_CLI=bg CMCP_BG=%s CMCP_BG_UID=%s sh %s', k, uid ?? '', shq(getenv('SCRIPT_FILENAME') || '/www-claude-mcp/cgi-bin/mcp')));
}
function opt_key(k) { if (type(k) != 'string' || !re_all(k, /^[a-z0-9_]+$/)) die('无效选项 ' + k); return k; }
function opt_val(v) {
	if (type(v) == 'array') return map(v, (x) => '' + x);
	if (type(v) == 'bool') return v ? '1' : '0';
	return '' + v;
}

function oc_all() {
	let all = ucur().get_all('openclash') ?? {};
	let secs = sort(values(all), (a, b) => a['.index'] - b['.index']);
	let out = { config: {}, subs: [], dns: [], overwrite: [], auth: [] };
	let map_t = { config_subscribe: 'subs', dns_servers: 'dns', config_overwrite: 'overwrite', authentication: 'auth' };
	for (let s in secs) {
		let o = { sid: s['.name'] };
		for (let k, v in s)
			if (substr(k, 0, 1) != '.') o[k] = v;
		if (s['.type'] == 'openclash') { if (s['.name'] == 'config') out.config = o; continue; }
		let t = map_t[s['.type']] ?? s['.type'];
		if (!out[t]) out[t] = [];
		push(out[t], o);
	}
	return out;
}

// custom（自定义规则）跟分流、规则工具用同一个目录 conf().custom_dir（默认就是 /etc/openclash/custom；测试能换成临时目录）
function oc_dir(kind) { return kind == 'custom' ? conf().custom_dir : OC_FILE_DIRS[kind]; }
function oc_file_path(kind, name) {
	let d = oc_dir(kind);
	if (!d) die('未知目录 ' + kind);
	if (type(name) != 'string' || !length(name) || index(name, '/') >= 0 || substr(name, 0, 1) == '.' || length(name) > 120)
		die('文件名无效');
	return d + '/' + name;
}

function oc_backup_file(kind, p) {
	if (!stat(p)) return null;
	mkdir('/etc/claude-mcp/bak');
	let b = sprintf('/etc/claude-mcp/bak/%s.%s.%s', kind, replace(p, /.*\//, ''), now_str());
	sh(sprintf('cp -f %s %s; ' + BAK_PRUNE, shq(p), shq(b)));
	return b;
}

function oc_jobs() {
	let ps = sh('ps w').out, o = {};
	for (let k, re in OC_JOBS) {
		o[k] = false;
		for (let l in split(ps, '\n'))
			if (match(l, regexp(re)) && index(l, 'grep') < 0 && index(l, 'ucode') < 0 && (k != 'sub' || index(l, 'openclash.sh') >= 0)) { o[k] = true; break; }
	}
	return o;
}

