
/* ---------------- 改网络设置出问题自动恢复（src/bin/cmcp-netguard） ----------------
 * 一、面板改的：Wi-Fi、访客网络、端口转发、上网设置、局域网设置、无线中继。改完先生效，90 秒内点「保留」才算数，不点放回原来的。
 * 二、AI 改的（6.7 第 30 项，用户 12/25 定）：每次动手之前存一份原来的设置、测一次能不能上网，改完路由器自己接着测，
 *    原来能上、断了 90 秒还没好就放回去；动过 Wi-Fi、局域网的，家里 3 分钟没有一台设备连得上也放回去（或者在面板点「保留」）。
 *    三种权限（每次确认、始终允许、完全放开）都一样，面板里的 AI 对话和外面接的 AI 走同一份：调工具的两个地方都套着 an_begin / an_end。
 *    放回去以后告诉 AI：对话里的由 50-aichat.uc 接着做，外面的等它下次调用工具时说。 */
const NG = getenv('CMCP_NG') || '/tmp/cmcp_netguard';
const NG_WAIT = +(getenv('CMCP_NG_WAIT') || 90);
const AN = getenv('CMCP_AN') || '/tmp/cmcp_ainet', AN_HOME = +(getenv('CMCP_AN_HOME') || 180);
function ucdir() { return conf().uci_dir || '/etc/config'; }
// 叫 cmcp-netguard 的命令：测试时换过的目录一起带过去
function ng_cmd(verb, arg) { return sprintf('CMCP_NG=%s CMCP_AN=%s CMCP_UCI_DIR=%s CMCP_SBIN=%s CMCP_GUEST_ETC=%s %s/cmcp-netguard %s %s', shq(NG), shq(AN), shq(ucdir()), shq(SBIN), shq(ETC), SBIN, verb, arg ?? ''); }
function ng_pending() {
	let t = trim(readfile(NG + '/token') ?? ''), st = stat(NG + '/token');
	if (!length(t) || !st || time() - st.mtime > 300) return null;
	let u = +trim(readfile(NG + '/until') ?? '0');
	return { token: fam_allowed('net_confirm') ? t : null, what: trim(readfile(NG + '/what') ?? '') || '网络设置', left: u > time() ? u - time() : 0 };
}
// AI 刚改的还在测 / 正在放回去：watch / back，没有就是 null
function an_st() {
	let s = trim(readfile(AN + '/st') ?? ''), p = trim(readfile(AN + '/pid') ?? '');
	if ((s != 'watch' && s != 'back') || !re_all(p, /^[0-9]+$/)) return null;
	return index(readfile('/proc/' + p + '/cmdline') ?? '', 'netguard') >= 0 ? s : null;
}
function an_num(f) { return +trim(readfile(AN + '/' + f) ?? '') || 0; }
function an_up() { return +split(readfile('/proc/uptime') ?? '0', '.')[0] || 0; }
// 要不要等它测完：动过网络、防火墙、DNS、代理插件的，或者现在就不通
function an_hold() { let s = an_st(); return s == 'back' || (s == 'watch' && (an_num('min') >= 30 || trim(readfile(AN + '/now') ?? '') != 'ok')); }
function ng_busy() {
	let p = ng_pending();
	if (p) die(p.what + '的修改正在等待确认 请先点按「保留」或「恢复」');
	if (an_hold()) die('AI 修改的设置正在检查 请稍后重试');
}
// 家里还没有设备连上来：给面板一张「是否保留」的卡片（人在外面时，也能自己点保留）
function an_card() {
	if (an_st() != 'watch' || !stat(AN + '/ok.home') || trim(readfile(AN + '/now') ?? '') != 'home') return null;
	let t = an_num('t1'), u = an_up() - t;
	if (!t || u < AN_HOME / 12 || u >= AN_HOME) return null;
	return { token: fam_allowed('net_confirm') ? 'ai' + t : null, what: 'AI', left: AN_HOME - u };
}
AI_CARD = an_card;
// 90 秒里点「保留」/「改回去」
// 改动保留了（点了「保留」）：后面的文件可以往 NG_KEPT 里加要跟着做的事（比如局域网网段改了，分流规则跟着设备新的固定 IP 走）
const NG_KEPT = [];
function ng_kept() {
	let what = trim(readfile(NG + '/what') ?? '');
	sh('rm -rf ' + shq(NG) + ' ' + shq(ETC + '/netguard')); // 闪存里那份也删：留着的话，重启以后会当成没确认、放回去
	for (let f in NG_KEPT) try { f(what); } catch (e) {}
}
// AI 改的那张卡片：keep / undo 由 ai-watch 看到了去做
function an_ans(t, f) { let c = an_card(); if (!c || c.token == null || c.token != t) return { ok: false, gone: true }; writefile(AN + '/' + f, '1'); return { ok: true }; }
P.net_confirm = function(a) {
	if (substr('' + (a?.token ?? ''), 0, 2) == 'ai' && length(a.token) < 14) return an_ans(a.token, 'keep');
	let t = trim(readfile(NG + '/token') ?? '');
	if (!length(t) || t != '' + (a?.token ?? '')) return { ok: false, gone: true };
	ng_kept();
	return { ok: true };
};
P.net_revert = function(a) {
	if (substr('' + (a?.token ?? ''), 0, 2) == 'ai' && length(a.token) < 14) return an_ans(a.token, 'undo');
	let t = trim(readfile(NG + '/token') ?? '');
	if (!length(t) || t != '' + (a?.token ?? '')) return { ok: false, gone: true };
	// 后台改回去：重新加载 Wi-Fi 时手机可能先断一下，先把回复发出去
	bg('sleep 1; ' + ng_cmd('revert', t));
	return { ok: true };
};
// back：AI 改的刚放回去（面板那张卡片收起来时写「已恢复」还是「已保留」）
P.net_pending = function() { let st = stat(AN + '.res'); return { pending: ng_pending() ?? an_card(), back: an_st() == 'back' || (st != null && time() - st.mtime < 60) }; };

/* ---- AI 每次动手前后 ---- */
let AN_SRC = 'ext', AN_CUT = 0; // 谁在做：ext 外面接的 AI，chat:编号 面板里的对话；AN_CUT：这一句里撤回过几次（50-aichat.uc）
const AN_PX = ['openclash', 'nikki', 'passwall', 'passwall2', 'homeproxy', 'shadowsocksr', 'mwan3', 'pbr', 'adguardhome', 'AdGuardHome', 'smartdns', 'mosdns', 'dnsproxy', 'https-dns-proxy', 'unbound'];
// 一个服务重启以后：至少看几秒、要不要看家里设备、哪些配置算生效了
function an_svc(n) {
	if (n == 'network') return { min: 30, home: true, ap: ['network', 'wireless'] };
	if (n == 'wpad' || n == 'hostapd') return { min: 30, home: true, ap: ['wireless'] };
	if (n == 'firewall') return { min: 30, ap: ['firewall'] };
	if (n == 'dnsmasq' || n == 'odhcpd') return { min: 30, ap: ['dhcp'] };
	return { min: index(AN_PX, n) >= 0 ? 45 : 15, ap: [n] }; // 代理插件重启本来就要 10 到 30 秒
}
// 这一步要不要看着：null 不用（只看的、换节点这类、只暂存的）
function an_kind(name, a) {
	let c = ai_class(name, a);
	if (c == 'read' || c == 'light' || name == 'reboot_router') return null; // 重启路由器：没确认过的在闪存里有一份，开机后接着测
	let cf = [];
	switch (name) {
	case 'uci_set': {
		if (a?.commit === false) return null;
		for (let o in type(a?.operations) == 'array' ? a.operations : []) { let k = split('' + (o?.op == 'add' ? o?.config ?? '' : o?.key ?? ''), '.')[0]; if (re_all(k, /^[A-Za-z0-9_-]+$/) && index(cf, k) < 0) push(cf, k); }
		let k = a?.reload ? an_svc({ dhcp: 'dnsmasq', wireless: 'wpad' }[a.reload] ?? a.reload) : { min: 15, ap: [] };
		return { ...k, cf };
	}
	case 'uci_backups': cf = [split('' + (a?.restore ?? ''), '.')[0]]; return { min: 15, ap: [], cf: re_all(cf[0], /^[a-z0-9_-]+$/) ? cf : [] };
	case 'service_control': return { ...(index(['enable', 'disable'], a?.action) >= 0 ? { min: 15, ap: [] } : an_svc('' + (a?.name ?? ''))), cf };
	case 'set_custom_rules': case 'restore_custom_rules': case 'restart_openclash': return { min: a?.apply === false ? 15 : 45, ap: ['openclash'], cf };
	case 'run_command': {
		let s = '' + (a?.command ?? ''), o = { min: 15, ap: [], cf: [] }, has = (re) => !!match(s, re);
		let on = (k) => { if (k.min > o.min) o.min = k.min; if (k.home) o.home = true; for (let x in k.ap) if (index(o.ap, x) < 0) push(o.ap, x); };
		if (has(/reload_config|\/etc\/config|uci/)) o.min = 30;
		if (has(/ifup|ifdown|ifconfig|netifd|br-lan|ip +(-[46] +)?(l|a|r|n|ro|ru)|route|brctl|bridge|reload_config|ubus call network/)) on(an_svc('network'));
		if (has(/wifi|hostapd|wpa|iwconfig|wireless/)) on(an_svc('wpad'));
		if (has(/iptables|nft|fw3|fw4|sysctl|rmmod|modprobe|insmod/)) on({ min: 30, ap: ['firewall'] });
		if (has(/resolv|killall|kill /)) on({ min: 30, ap: [] });
		for (let n in ['network', 'firewall', 'dnsmasq', 'odhcpd', ...AN_PX]) if (index(s, n) >= 0) on(an_svc(n));
		// 只是拿这些名字去查（uci show、logread | grep dnsmasq; date）：没有会改东西的动作，不用等
		let q = replace(s, /[0-9&]?>+ *(\/dev\/null|&[0-9])/g, '');
		if (!match(q, />|(^|[^A-Za-z_])(set|add|add_list|del|del_list|delete|rename|reorder|import|commit|batch|restart|start|stop|reload|boot|enable|disable|up|down|ifup|ifdown|flush|kill|killall|insert|append|replace|change|reload_config|reconf|apply|renew|insmod|rmmod|modprobe|rm|mv|cp|ln|tee|dd|sed +-[a-zA-Z]*i|vi|opkg|apk|sh|ash|wget|curl|tar|reboot|poweroff|halt|firstboot|sysupgrade|-[ADIFXPNZR]|-w)([^A-Za-z_]|$)/)) return { min: 15, ap: [], cf: [] };
		if (o.min >= 30) o.cf = ['network', 'wireless', 'firewall', 'dhcp', ...o.ap];
		return o;
	}
	case 'packages': return { min: 30, ap: [], cf: ['network', 'firewall', 'dhcp'] }; // 装卸软件会自己重启服务
	}
	return { min: 15, ap: [], cf };
}
function an_begin(name, a) {
	let k = an_kind(name, a);
	if (!k) return null;
	if (AN_CUT >= 2) ai_stop('没有执行：这句话里已经有 2 次改动让路由器断网、被自动撤回了。先不要再改，把情况告诉用户，问他要不要继续。');
	// 用户正在等点「保留」，或者上一次正在放回去：对话里等一会儿，外面接的 AI 让它过会儿再来（面板服务同时只能接 6 个请求，不能占着）
	for (let i = 0; ; i++) {
		let p = ng_pending(), s = p ? null : an_st();
		if (!p && s != 'back') break;
		if (!AI_W || i > 400) ai_stop(p ? '没有执行：用户刚在面板里改了' + p.what + '，正在等他确认，最多还要 ' + (p.left + 5) + ' 秒。过一会儿原样再调用一次。' : '没有执行：刚才的改动让路由器断网了，正在自动恢复。过 1 到 2 分钟再调用。');
		if (AI_W.hold(p ? 'keep' : 'back')) ai_stop('没有执行：用户停掉了。');
	}
	sh(ng_cmd('ai-pre', sprintf('%d %d %s %s %s', k.min, k.home ? 1 : 0, shq(AN_SRC), split(readfile('/proc/self/stat') ?? '', ' ')[0], join(' ', map(k.cf ?? [], shq)))));
	return k;
}
function an_end(k) {
	if (!k || !stat(AN + '/st')) return;
	if (length(k.ap)) writefile(AN + '/ap', (readfile(AN + '/ap') ?? '') + join('\n', k.ap) + '\n');
	writefile(AN + '/t1', '' + (an_up() || 1));
}
// 撤回过、还没告诉 AI 的。src 一样的才给（对话里的给那段对话，外面的给外面的）；拿走就算告诉过了
function an_news(src) {
	let old = split(readfile(AN + '.told') ?? '', '\n'), out = [];
	for (let l in split(readfile(AN + '.res') ?? '', '\n')) {
		let v = split(l, '|');
		if (length(v) < 6 || v[1] != src || index(old, v[0]) >= 0 || time() - +v[0] > 86400) continue;
		push(out, { ok: v[2] == '1', why: v[3], f: filter(split(v[4], ' '), (x) => length(x)), sec: +v[5] || 0 }); push(old, v[0]);
	}
	if (length(out)) writefile(AN + '.told', join('\n', slice(old, -20)));
	return out;
}
function an_tell(x) { // 说给 AI 听的
	let w = { net: '连不上外网', dns: '解析不了域名', fwd: '家里的设备上不了网（防火墙里「家里到外网」这条路没了）', home: '家里没有一台设备连得上' }[x.why];
	if (x.why == 'user') return '路由器通知：用户在面板里点了「恢复」，刚才的改动已经撤回' + (length(x.f) ? '，放回的配置：' + join('、', x.f) : '') + '。不要再改一遍，先问用户想怎么做。';
	return '路由器自动检查：刚才的改动以后，路由器' + w + '，已经自动撤回' + (length(x.f) ? '，放回的配置：' + join('、', x.f) : '，并重启了网络服务') + '。' + (x.ok ? '现在网络正常。' : '撤回以后还是不通，可能是宽带或光猫的问题。') + '不要原样再改一遍：先用只看的工具查清楚为什么会断，再换个做法；没有把握就把情况告诉用户。';
}
