/* ---------------- かぐや 自己的模型（用户 12/26 定进 7.1.1）：查原因用的只读检查、能用哪一份模型 ----------------
 * 她要看的设置项在这里一项一项写死，没写的她看不到。能交出去的只有数字、开关、固定的几个词：
 * 不给密码、密钥、订阅地址、Wi-Fi 名字、IP、日志原文。日志只回「哪种报错、几次」（KL_LOG 里认得的）。
 * 加新的项也要照这个来，测试 cloud/test/test_cgi_kylook.mjs 会把所有配置填满假密码再查一遍返回的内容。
 * 测试用：CMCP_KL_ROOT（假的 /proc、/sys、/usr/lib）、CMCP_KL_BIN（假命令放的目录） */
const KL_R = getenv('CMCP_KL_ROOT') || '', KL_B = getenv('CMCP_KL_BIN') || '';
const kl_sh = (c) => trim(sh((KL_B ? 'PATH=' + KL_B + ':$PATH; ' : '') + '{ ' + c + '; } 2>/dev/null').out ?? '');
const kl_n = (s) => (re_all(trim('' + (s ?? '')), /^-?[0-9]+$/) ? +trim('' + s) : null);
function kl_js(c) { let o = null; try { o = json(kl_sh(c)); } catch (e) {} return type(o) == 'object' ? o : null; }
// 日志里认得的报错：[编号, 小写后的样子]。只数几次，原文不出路由器
const KL_LOG = [
	['ppp_auth', 'pppd.*(authentication failed|access denied)'], ['ppp_to', 'pppd.*(timeout waiting for pado|unable to complete pppoe|lcp: timeout)'],
	['no_lease', 'dnsmasq-dhcp.*no address (range|available)'], ['dup_ip', 'dhcpdecline|duplicate address|address already in use on'],
	['radar', 'radar.*detected|dfs-radar'], ['wpa_bad', 'psk-mismatch|4way-hs-bad'],
	['dns_max', 'maximum number of concurrent dns'], ['oom', 'out of memory|oom-killer|oom_reaper'], ['ct_full', 'conntrack.*table full'],
	['nospace', 'no space left on device'], ['fs_err', 'ubifs error|jffs2: error|ext4-fs error|blk_update_request: i/o error'],
	['clash_cfg', 'openclash.*(parse config error|config file.*failed)'], ['ssh_bad', 'dropbear.*(bad password|nonexistent user)'],
	['hung', 'hung_task|soft lockup|blocked for more than'], ['temp', 'critical temperature|thermal.*shutdown']
];
function kl_log() {
	let s = '';
	for (let x in KL_LOG) s += sprintf('l ~ /%s/ { n["%s"]++ } ', replace(x[1], /\//g, '\\/'), x[0]);
	let o = {}, t = kl_sh("( logread; dmesg | grep -v 'cmcp' ) | awk " + shq('{ l = tolower($0) } ' + s + 'END { for (k in n) print k, n[k] }'));
	for (let l in split(t, '\n')) { let f = split(trim(l), ' '); if (length(f) == 2 && kl_n(f[1]) != null) for (let x in KL_LOG) if (x[0] == f[0]) o[f[0]] = +f[1]; }
	return o;
}
// 连着的 Wi-Fi 设备：MAC → { band, sig }
function kl_sta() {
	let o = {};
	for (let d in (kl_js('ubus call iwinfo devices')?.devices ?? [])) {
		if (!re_all('' + d, /^[A-Za-z0-9_.-]+$/)) continue;
		let a = shq(sprintf('{"device":"%s"}', d)), l = kl_js('ubus call iwinfo assoclist ' + a)?.results ?? [];
		if (!length(l)) continue;
		let f = +(kl_js('ubus call iwinfo info ' + a)?.frequency ?? 0);
		for (let s in l) o[lc('' + s.mac)] = { band: f > 0 && f < 3000 ? '2.4g' : '5g', sig: +s.signal || 0 };
	}
	return o;
}
function kl_awk_ip(ip) { return '-v s=' + shq('src=' + ip); }
const KL = {};
// 这台设备：怎么连的、信号、IP 是不是自动拿的、几条连接、是不是只连着一个外面的地址（自己开了 VPN）
KL.dev = function(a) {
	let mac = lc('' + (a?.mac ?? ''));
	if (!re_all(mac, MAC_RE)) return null;
	if (own_only() && !own_mine()[mac]) die('仅可查看自己的设备');
	let s = kl_sta()[mac], ip = null, les = lease_map(), st = 'none', fx = false;
	for (let i in les) if (les[i].mac == mac) { ip = i; st = 'ok'; }
	if (!ip) for (let i, x in nb_state()) if (x.mac == mac && x.st != 'FAILED') { ip = i; st = 'static'; }
	for (let h in ls_hosts()) if (h.mac == mac) fx = true;
	if (st == 'static' && fx) st = 'ok';
	let c = 0, d = 0, one = 0;
	if (ip) {
		let f = split(kl_sh('awk ' + kl_awk_ip(ip) + ' ' + shq('{ for (i = 5; i < 12; i++) if ($i == s) { c++; x = $(i + 1); if (x !~ /dst=(10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.]|127[.]|22[4-9][.]|255[.])/) { e++; if (!(x in u)) { u[x] = 1; d++ } } break } } END { print c + 0, d + 0, e + 0 }') + ' ' + KL_R + '/proc/net/nf_conntrack'), ' ');
		c = +f[0] || 0; d = +f[1] || 0; one = d == 1 && +f[2] > 0 && c < 4 ? 1 : 0;
	}
	let oaf = 0;
	if (a?.site) try { if (oaf_kind() == 'fwx' && +fwx('get_app_filter_adv')?.enable == 1) for (let r in (fwx('get_filter_rules')?.list ?? [])) if (+r.mode == 2 && lc(r.user_mac ?? '') == mac) oaf += length(r.app_ids ?? []); } catch (e) {}
	// 24 小时内第一次来的；手机换了随机 MAC（名字跟以前见过的一样）
	let kn = cmcp_readj(ETC + '/known_devices.json', {}), me = type(kn) == 'object' ? kn[mac] : null, isnew = +me?.first > time() - 86400 ? 1 : 0, same = 0;
	if (isnew && match(mac, /^.[26ae]:/) && length(me.name ?? '')) for (let m in kn) if (m != mac && kn[m]?.name == me.name) same = 1;
	return { via: s ? s.band : 'wire', sig: s ? s.sig : 0, ip: st, conns: c, one, oaf, isnew, same };
};
KL.wan = function() {
	let w = kl_js('ubus call network.interface.wan status'), side = !w && !uci_get('network.wan.proto');
	let dev = '' + (w?.device ?? ''), l3 = '' + (w?.l3_device ?? dev), gw = '';
	for (let r in (w?.route ?? [])) if (r?.target == '0.0.0.0' && +r?.mask == 0) gw = '' + (r.nexthop ?? '');
	let ok = (x) => re_all(x, /^[0-9.]+$/), nm = (x) => re_all(x, /^[A-Za-z0-9_.@-]+$/);
	let p = kl_sh((ok(gw) ? 'ping -c1 -W2 ' + gw + ' >/dev/null && echo gw & ' : '') + '( ping -c1 -W2 223.5.5.5 || ping -c1 -W2 119.29.29.29 || ping -c1 -W2 1.1.1.1 ) >/dev/null && echo net & wait');
	let net = index(p, 'net') >= 0 ? 1 : 0, up = side ? net : w?.up ? 1 : 0, L = up ? {} : kl_log();
	let sp = nm(dev) ? kl_n(readfile(KL_R + '/sys/class/net/' + dev + '/speed')) : null, mt = nm(l3) ? kl_n(readfile(KL_R + '/sys/class/net/' + l3 + '/mtu')) : null;
	let k = '' + (w?.proto ?? '');
	return { kind: side ? 'side' : k == 'pppoe' || k == 'static' ? k : 'dhcp', up, h: aic_int((+w?.uptime || 0) / 3600), gw: net || index(p, 'gw') >= 0 ? 1 : 0, net, err: L.ppp_auth ? 'auth' : L.ppp_to ? 'gw' : '', port: sp > 0 ? sp : 0, mtu: mt ?? 1500 };
};
// 代理插件运行了几分钟（重启次数面板从断线记录里数）
const KL_PX = { openclash: 'clash', nikki: 'mihomo', passwall: 'xray sing-box', passwall2: 'xray sing-box', homeproxy: 'sing-box', shadowsocksr: 'xray' };
KL.px = function() {
	let j = px_detect(true), id = j?.active ?? '', it = null;
	for (let x in (j?.list ?? [])) if (x.id == id) it = x;
	if (!it) return { id: null };
	let up = +split(readfile(KL_R + '/proc/uptime') ?? '0', ' ')[0], m = null;
	for (let pid in split(kl_sh('pidof ' + (KL_PX[id] ?? 'clash')), ' ')) {
		let s = re_all(pid, /^[0-9]+$/) ? readfile(KL_R + '/proc/' + pid + '/stat') : null, f = s ? split(trim(substr(s, rindex(s, ')') + 1)), ' ') : [];
		if (length(f) > 19) { let t = aic_int((up - +f[19] / 100.0) / 60); if (m == null || t < m) m = t; }
	}
	return { id: id == 'shadowsocksr' ? 'ssrplus' : id, run: it.running ? 1 : 0, min: it.running ? m ?? 1440 : 0, busy: +kl_sh("ps w | grep '/etc/init.d/" + id + "' | grep -v grep | grep -c .") > 0 ? 1 : 0 };
};
// 订阅：连续失败几次（通知订阅失败的那个程序记的）、上次更新几小时前
KL.sub = function() {
	let id = px_detect(true)?.active ?? '', W = cmcp_readj(ETC + '/subwatch.json', {}), f = 0, h = null;
	if (!id) return null;
	for (let k in (type(W) == 'object' ? W : {})) if (index(k, id + ':') == 0 && +W[k]?.f > f) f = +W[k].f;
	let p = id == 'openclash' ? uci_get('openclash.config.config_path') : null, st = p ? stat(p) : null;
	if (st) h = aic_int((time() - st.mtime) / 3600);
	return { fail: f, h };
};
// 现在谁在下载、上传：连接统计隔 2 秒读两次，每台的字节数相减（开了流量统计的内核才有；硬件加速接走的不算在里面）
KL.who = function() {
	if (kl_n(readfile(KL_R + '/proc/sys/net/netfilter/nf_conntrack_acct')) != 1) return null;
	let q = 'awk ' + shq('{ a = ""; n = 0; for (i = 5; i <= NF; i++) { if (a == "" && index($i, "src=") == 1) a = substr($i, 5); if (index($i, "bytes=") == 1) b[n++] = substr($i, 7) + 0 } if (n == 2 && a ~ /^(10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.])/ && a != L) { u[a] += b[0]; d[a] += b[1] } } END { for (k in d) print k, u[k], d[k] }') + ' L=' + shq(pf_lan()?.ip ?? '') + ' ' + KL_R + '/proc/net/nf_conntrack';
	let t = split(kl_sh(q + '; sleep ' + (getenv('CMCP_KL_WAIT') ?? '2') + '; echo =; ' + q), '=\n'), z = {}, o = { dm: '', d: 0, um: '', u: 0 }, les = lease_map(), mine = own_only() ? own_mine() : null;
	for (let l in split(t[0] ?? '', '\n')) { let f = split(trim(l), ' '); if (length(f) == 3) z[f[0]] = f; }
	for (let l in split(t[1] ?? '', '\n')) {
		let f = split(trim(l), ' '), p = z[f[0]], m = les[f[0]]?.mac; if (length(f) != 3 || !p || !m || (mine && !mine[m])) continue;
		let u = (+f[1] - +p[1]) / 2e6, d = (+f[2] - +p[2]) / 2e6;
		if (d > o.d) { o.d = d; o.dm = m; } if (u > o.u) { o.u = u; o.um = m; }
	}
	o.d = +sprintf('%.1f', o.d); o.u = +sprintf('%.1f', o.u); return o;
};
KL.conn = function() {
	let t = kl_n(readfile(KL_R + '/proc/sys/net/netfilter/nf_conntrack_count')), lan = pf_lan();
	if (t == null) return null;
	let f = split(kl_sh('awk ' + shq('{ for (i = 5; i < 12; i++) if (index($i, "src=") == 1) { x = substr($i, 5); if (x ~ /^(10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.])/ && x != L) n[x]++; break } } END { for (k in n) if (n[k] > m) { m = n[k]; b = k } print b, m + 0 }') + ' L=' + shq(lan?.ip ?? '') + ' ' + KL_R + '/proc/net/nf_conntrack'), ' ');
	let mac = length(f) == 2 ? lease_map()[f[0]]?.mac : null;
	if (mac && own_only() && !own_mine()[mac]) mac = null; // 家人只看自己的：只说有一台，不说是哪台
	return { n: t, mac: mac ?? null, top: length(f) == 2 ? +f[1] || 0 : 0 };
};
KL.sys = function() { let m = kl_n(kl_sh("df -k /overlay | awk 'NR == 2 { print $4 }'")) ?? kl_n(kl_sh("df -k / | awk 'NR == 2 { print $4 }'")); return m == null ? null : { fl: aic_int(m / 1024) }; };
KL.proc = function() {
	let f = split(kl_sh("awk '/^Name:/ { n = $2 } /^VmRSS:/ { if ($2 + 0 > x) { x = $2 + 0; k = n } } END { print k, x + 0 }' " + KL_R + '/proc/[0-9]*/status'), ' '), n = f[0] ?? '';
	return length(f) == 2 ? { k: match(n, /^(clash|mihomo|xray|sing-box|ss-|v2ray|hysteria)/) ? 'px' : n == 'cloudflared' ? 'tun' : 'etc', mb: aic_int(+f[1] / 1024) } : null;
};
KL.dns = function() {
	let t = kl_sh("( timeout 4 nslookup cmcp-check.lan 127.0.0.1 2>&1 | grep -qiE 'timed out|no servers|refused' || echo masq ) & ( timeout 5 nslookup www.baidu.com 127.0.0.1 2>&1 || timeout 4 nslookup www.qq.com 127.0.0.1 2>&1 ) | grep -q '^Name:' && echo up & wait");
	let lan = pf_lan(), by = 1, d = ls_dhcp();
	if ((d?.ignore ?? '0') == '1') by = 0;
	for (let o in as_list(d?.dhcp_option)) { let m = match('' + o, /^(6|option:dns-server),([0-9.]+)/); if (m && m[2] != lan?.ip) by = 0; }
	return { masq: index(t, 'masq') >= 0 ? 1 : 0, up: index(t, 'up') >= 0 ? 1 : 0, by };
};
// Wi-Fi：开没开、现在的信道多忙（隔 1 秒看两次，算中间这段）、加密方式的种类。不给名字和密码
KL.wifi = function() {
	let s = wifi_state(); if (s.none) return null;
	let o = { g2: 0, g5: 0, b2: null, b5: null, enc: 'wpa2', same: 0, dfs: 0, off: 0 }, on = 0, c3 = 0, cm = 0;
	for (let x in s.radios) { if (!x.main) continue; let w = x.r.disabled != '1' && x.main.disabled != '1' ? 1 : 0, e = '' + (x.main.encryption ?? ''); if (w) { on++; if (x.band == '2g') o.g2 = 1; else o.g5 = 1; } if (re_all(e, /^(sae|psk3|wpa3)$/) || match(e, /^sae[+]/)) c3++; else if (match(e, /mixed/) && match(e, /sae|3/)) cm++; }
	o.enc = c3 ? 'wpa3' : cm ? 'mix' : 'wpa2';
	try { o.same = P.wifi_get()?.same ? 1 : 0; } catch (e) {}
	let q = "for i in $(iw dev | awk '/Interface/ { print $2 }'); do iw dev $i survey dump | awk '/in use/ { f = $2 } /active time/ && f { a = $4 } /busy time/ && f { print f, a, $4; f = 0 }'; done", t = split(kl_sh(q + '; sleep 1; echo =; ' + q), '=\n'), z = {};
	for (let l in split(t[0] ?? '', '\n')) { let f = split(trim(l), ' '); if (length(f) == 3) z[f[0]] = f; }
	for (let l in split(t[1] ?? '', '\n')) { let f = split(trim(l), ' '), p = z[f[0]]; if (length(f) != 3 || !p) continue; let da = +f[1] - +p[1], db = +f[2] - +p[2]; if (da < 200 || db < 0) { da = +f[1]; db = +f[2]; } if (da > 0) { let v = aic_int(db * 100 / da); if (v > 100) v = 100; if (+f[0] < 3000) o.b2 = v; else o.b5 = v; } }
	o.dfs = kl_log().radar ?? 0;
	let sc = cmcp_readj(ETC + '/sched.json', {})?.wifi; if (!on && type(sc) == 'object' && sc.on) o.off = 1;
	return o;
};
const kl_wanip = () => { let x = '' + (kl_js('ubus call network.interface.wan status')?.['ipv4-address']?.[0]?.address ?? ''); return re_all(x, /^[0-9.]+$/) ? x : ''; };
KL.lan = function() {
	let lan = pf_lan(), d = ls_dhcp(), n = 0, lim = +(d?.limit ?? 150) || 150; if (!lan) return null;
	for (let ip in lease_map()) if (cidr_has(lan.ip, lan.pl, ip)) n++;
	let w = kl_wanip(), L = kl_log();
	return { used: aic_int(n * 100 / lim), conf: L.dup_ip ? 1 : 0, same: length(w) && cidr_has(lan.ip, lan.pl, w) ? 1 : 0 };
};
KL.fw = function() { let w = kl_wanip(); return { pub: length(w) && !ls_private(w) && !match(w, /^100[.](6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])[.]/) ? 1 : 0, pf: length(filter(pf_rules(), (x) => x.on)), upnp: uci_get('upnpd.config.enabled') == '1' ? 1 : 0 }; };
// 代理设置：绕过大陆、UDP、这个网站在分流里是什么、几分钟前改过线路、硬件加速。节点名不给，只说通不通
KL.cfg = function(a) {
	let k = px_detect(true)?.active ?? '', site = lc('' + (a?.site ?? '')), o = { byp: 0, udp: 1, to: '', ok: 1, min: 0, old: 0, nss: 0 };
	if (k) try { o.byp = sp_byp(k)?.on ? 1 : 0; } catch (e) {}
	if (k == 'openclash' && uci_get('openclash.config.enable_udp_proxy') == '0') o.udp = 0;
	let S = KL_R || '';
	if (stat(S + '/sys/module/ecm') || stat(S + '/sys/module/qca_nss_ecm') || uci_get('firewall.@defaults[0].flow_offloading_hw') == '1') o.nss = 1;
	let j = sp_read(), t = null;
	if (length(site) && re_all(site, /^[a-z0-9.-]+$/)) {
		t = j.app[site];
		for (let x in j.site) if (x == site || index(x, site + '.') == 0 || index('.' + site + '|', '.' + x + '|') >= 0) t = j.site[x];
		if (t) { o.to = t == 'DIRECT' ? 'direct' : 'node'; if (t != 'DIRECT') try { let r = api('GET', '/proxies/' + urlenc(t) + '/delay?timeout=3000&url=' + urlenc('https://www.gstatic.com/generate_204'), null, 8); o.ok = (+r?.delay || 0) > 0 ? 1 : 0; } catch (e) { o.ok = 0; } }
	}
	let st = stat(SP_F); if (st && time() - st.mtime < 600) o.min = aic_int((time() - st.mtime) / 60) || 1;
	return o;
};
KL.log = kl_log;
KL.guest = function() {
	let g = gu_state(), ago = 0;
	if (!g.on) for (let l in split(trim(readfile(WD_EV) ?? ''), '\n')) try { let e = json(l); if (e?.kind == 'guest' && index(e.msg ?? '', '关闭') >= 0 && time() - e.t < 86400) ago = aic_int((time() - e.t) / 3600) || 1; } catch (e) {}
	return { on: g.on ? 1 : 0, ago, lim: g.limit?.down ?? 0, px: g.proxy ? 1 : 0, n: g.devs ?? 0 };
};
// 24 小时内装过的软件：几次、最近一次几小时前。刚刷完固件全是新的，不算
KL.pkg = function() {
	let now = time(), t = kl_sh('awk ' + shq('/^Installed-Time:/ { t = $2 + 0; if (t > N - 86400 && t <= N + 300) { if (!(t in s)) { s[t] = 1; n++ } if (t > m) m = t } a++ } END { print n + 0, m + 0, a + 0 }') + sprintf(' N=%d ', now) + KL_R + '/usr/lib/opkg/status'), f = split(t, ' ');
	if (length(f) != 3 || !+f[2]) { f = split(kl_sh('cd ' + KL_R + "/lib/apk/packages && { find . -name '*.list' -mtime -1 | grep -c .; ls | grep -c list; }"), '\n'); return length(f) == 2 ? { n: +f[0] > 20 ? 0 : +f[0], h: +f[0] && +f[0] <= 20 ? 12 : 0 } : null; }
	let up = +split(readfile(KL_R + '/proc/uptime') ?? '0', ' ')[0];
	return { n: +f[0], h: +f[1] ? aic_int((now - +f[1]) / 3600) || 1 : 0 };
};
P.ky_look = function(a) {
	let k = '' + (a?.k ?? '');
	if (!re_all(k, /^[a-z]{2,6}$/) || type(KL[k]) != 'function') die('没有这项检查');
	return { r: KL[k](a) };
};
/* 能用哪一份模型：官网说现在放开到几成、用哪一份（cloud/kymodel.js），这里按路由器自己的随机数看轮没轮到。
   指纹必须在有签名的 remote.json 的 kym 里，不在的一律不给面板；官网被人换了东西也用不上 */
const KYM_T = getenv('CMCP_KYM_TMP') || '/tmp/cmcp_kym.json';
function kym_list() { let r = cmcp_readj(ETC + '/remote.json', null)?.kym, o = {}; for (let x in (type(r) == 'array' ? r : [])) if (type(x) == 'object' && re_all('' + (x.s ?? ''), /^[0-9a-f]{64}$/) && +x.z > 0) o[x.s] = { s: x.s, z: +x.z, n: substr('' + (x.n ?? ''), 0, 20) }; return o; }
P.ky_model = function() {
	let L = kym_list(), hub = getenv('CMCP_KG_HUB') || CL.ann_hub(), c = cmcp_readj(KYM_T, null), now = time();
	if (!length(keys(L))) return { l: [] };
	if (type(c) != 'object') c = {};
	if (now - (+c.at || 0) > 3600) {
		let r = null; try { r = json(sh(sprintf("curl -sf -m 8 -A 'router-panel' %s", shq(hub + '/api/ky/model'))).out ?? 'null'); } catch (e) {}
		if (type(r) == 'object' && r.ok) c = { at: now, cur: '' + (r.cur ?? ''), prev: '' + (r.prev ?? ''), pct: +r.pct || 0, r: c.r };
		else c.at = now - 3000; // 问不到：10 分钟后再问，先照上次的
		if (c.r == null) { let id = trim(sh('cat /sys/class/net/br-lan/address 2>/dev/null; cat /proc/sys/kernel/random/boot_id 2>/dev/null').out ?? ''), h = trim(sh('printf %s ' + shq(split(id, '\n')[0] ?? id) + ' | md5sum').out ?? ''); c.r = hex(substr(h, 0, 6)) % 100; }
		cmcp_writej(KYM_T, c);
	}
	let l = [], add = (s) => { if (L[s] && !length(filter(l, (x) => x.s == s))) push(l, L[s]); };
	if (length(c.cur ?? '') && c.r < c.pct) add(c.cur);
	if (length(c.prev ?? '')) add(c.prev);
	return { l, hub };
};
