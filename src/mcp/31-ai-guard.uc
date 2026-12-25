/* 6.0 第 11 项：AI 的权限（只给 AI 连接器用，手机面板不受影响）
   - 只读（ro）：只能查看；命令行只能跑「只看」的命令
   - 危险操作要确认（ask，默认，新装和升级都是这一档）：查看、换节点、换模式、断开连接照常；重启、改设置、装卸软件、改规则、
     其他命令要先推送到手机，主账号（或有「完全控制」的家人）在面板里点「允许」才执行。连接器地址泄露了，别人也做不了这些
   - 完全放开（full）：跟 6.0 以前一样
   设置在 config.json 的 ai_mode；在面板「我的主页 → 敏感信息 → AI 连接器地址」里改（要先确认本人）
   等确认的请求记在内存里（/tmp/cmcp_ai_ask.json，重启就没了）：5 分钟内有效、批准一次只能执行一次、参数要完全一样 */
const AI_ASK = '/tmp/cmcp_ai_ask.json';
const AI_TTL = 300, AI_LOCK = '/tmp/cmcp_ai_wait';
const AI_WAIT = +(getenv('CMCP_AI_WAIT') ?? '') || 30; // 测试用的环境变量（网页请求改不了 CGI 的环境变量）
let AI_ANSH = {}; // 特别的请求点了「始终允许」要做的事（55-aiweb.uc 的上网搜）
let AI_W = null; // 6.4 面板里的 AI 对话（50-aichat.uc）：后台跑的，等确认换成在对话里点（AI_W.wait）
let AI_CARD = null; // 6.7 AI 改了 Wi-Fi、局域网，等设备连上来：给面板的「是否保留」卡片（33-ng.uc）
let AI_STOP = false; // 这次不是出错，是在等确认 / 被挡下（回给 AI 的话前面不加「出错：」）
const AI_READ = { router_status: 1, list_proxy_groups: 1, test_delay: 1, list_connections: 1, list_rules: 1, get_logs: 1, get_custom_rules: 1, openclash_log: 1,
	oaf_show: 1, oaf_find_app: 1, system_info: 1, net_speed: 1, device_list: 1, network_info: 1, list_services: 1, firewall_overview: 1, uci_show: 1, system_log: 1 };
// 日常操作：随时能改回来、不断网
const AI_LIGHT = { switch_proxy: 1, set_mode: 1, close_connections: 1, uci_revert: 1 };
const AI_NAMES = { reboot_router: '重启路由器', service_control: '控制服务', uci_set: '修改路由器设置', uci_backups: '还原设置备份', set_custom_rules: '修改 OpenClash 自定义规则',
	restore_custom_rules: '还原 OpenClash 自定义规则', restart_openclash: '重启 OpenClash', oaf_uci: '修改应用过滤设置', packages: '安装或卸载软件', run_command: '执行命令' };
const AI_MODES = { ro: '只读', ask: '危险操作要确认', full: '完全放开' };

function ai_mode() { let m = conf().ai_mode; return m == 'ro' || m == 'full' ? m : 'ask'; }

/* 「只看」的命令：每一段（可以用 | 连起来）都是下面这些命令，而且不带写入、执行别的东西的参数；
   不能有 ; & ` $ > < 换行（没法接别的命令、没法写文件）。认不出来的一律当成要确认 */
const RO_CMD = { cat: 1, ls: 1, head: 1, tail: 1, grep: 1, egrep: 1, fgrep: 1, wc: 1, df: 1, du: 1, free: 1, uptime: 1, uname: 1, ps: 1, logread: 1,
	ifstatus: 1, ping: 1, ping6: 1, traceroute: 1, traceroute6: 1, nslookup: 1, which: 1, id: 1, whoami: 1, stat: 1, md5sum: 1, sha256sum: 1, cut: 1, tr: 1,
	echo: 1, printf: 1, pwd: 1, netstat: 1, ss: 1, lsmod: 1, iwinfo: 1, nproc: 1, readlink: 1, basename: 1, dirname: 1, file: 1, lsblk: 1, blkid: 1, mount: 1,
	sort: 1, uniq: 1, date: 1, hostname: 1, dmesg: 1, top: 1, ip: 1, uci: 1, iptables: 1, ip6tables: 1, nft: 1, opkg: 1, apk: 1, ubus: 1, wifi: 1 };
function ro_segment(seg) {
	let w = filter(map(split(trim(seg), /[ \t]+/), (x) => replace(x, /['"\\]/g, '')), (x) => length(x));
	if (!length(w)) return false;
	let c = replace(w[0], /^\/(usr\/)?s?bin\//, ''), a = slice(w, 1);
	if (!RO_CMD[c]) return false;
	let opt = filter(a, (x) => substr(x, 0, 1) == '-'), pos = filter(a, (x) => substr(x, 0, 1) != '-');
	let has = (re) => length(filter(a, (x) => match(x, re))) > 0;
	switch (c) {
	case 'sort': return !has(/^-o|^--output/);
	case 'uniq': return length(pos) <= 1;
	case 'date': return !length(filter(a, (x) => !re_all(x, /^(\+.*|-u|-R|-I.*|--utc|--rfc.*|--iso.*)$/)));
	case 'hostname': return !length(pos) && !has(/^-F|^--file/);
	case 'dmesg': return !has(/^-[a-zA-Z]*[cCnD]|^--clear|^--console/);
	case 'top': return has(/^-b/);
	case 'mount': return !length(a);
	case 'ip': return !has(/^-ba|^-b$|^-force/) && !length(filter(pos, (x) => re_all(x, /^(add|del|delete|set|flush|change|replace|append|prepend|save|restore|exec|up|down|attach|detach|monitor)$/)));
	case 'iptables': case 'ip6tables':
		return has(/^(-L|-S|--list|-nL|-nvL|-vnL|-vL|-xnvL|-nvxL|--list-rules)/) && !has(/^(-[ADIFXNPRZE]|--(append|delete|insert|flush|delete-chain|new-chain|policy|replace|zero|rename-chain))/);
	case 'nft': return length(pos) > 0 && pos[0] == 'list' && !has(/^(-f|--file|-i|--interactive)/);
	case 'uci': return length(pos) > 0 && index(['show', 'get', 'export', 'changes'], pos[0]) >= 0 && !has(/^-f/);
	case 'opkg': return length(pos) > 0 && index(['list', 'list-installed', 'list-upgradable', 'info', 'status', 'find', 'files', 'whatdepends', 'print-architecture'], pos[0]) >= 0;
	case 'apk': return length(pos) > 0 && index(['info', 'list', 'search', 'version', 'policy'], pos[0]) >= 0;
	case 'ubus': return length(pos) > 0 && (pos[0] == 'list' || (pos[0] == 'call' && length(pos) >= 3 && re_all(pos[2], /^(status|info|board|dump)$/)));
	case 'wifi': return length(pos) == 1 && pos[0] == 'status';
	}
	return true;
}
function ro_command(cmd) {
	cmd = '' + (cmd ?? '');
	if (!length(trim(cmd)) || length(cmd) > 2000 || match(cmd, /[;&`$<>\n\r(){}]/)) return false;
	for (let s in split(cmd, '|')) if (!ro_segment(s)) return false;
	return true;
}
/* 12/06 安全修复（用户 17:2x–17:3x 定：用户自己的路由器全部开放，只挡密钥）：AI 连接器读不到这台路由器的密钥——
   隧道密钥、跟官网通信的钥匙、手机登录用的钥匙和后台密码、组网私钥。以前 cat 算「只看」的命令不用确认，
   只读档也能 cat /etc/claude-mcp/tunnel_token：连接器地址泄露了，别人能读走隧道密钥冒用专属网址。
   - 不用确认就能跑的只看命令：碰到密钥文件就改成要确认（只读档直接挡）；会把文件内容截一段、换个样子输出的命令（grep -o、cut、head -c、tr 这些）
     碰到「混着密钥」的来源也一样：ps / top 的命令行（隧道密钥在 cloudflared 的参数里）、uci 的 network（组网私钥）、/proc 里的命令行和环境变量、
     uci 设置备份。这些只能单独跑（不接管道），输出里的密钥换成 ******
   - grep 递归搜、uci 换配置目录（-c -p -P）：会读到任何文件，一律要确认
   - 所有档位：AI 工具的输出里出现密钥原文都换成 ******（完全放开、永久允许执行任何命令时能换着花样读，挡不死，只防原样出现）
   - 要确认的命令碰到密钥：手机确认卡第一行写「会读到密钥」
   Wi-Fi 密码、宽带拨号密码不挡（用户 17:3x 定）。测试：cloud/test/test_cgi_aisec.mjs */
const SEC_FILES = ['tunnel_token', 'hub.conf', 'cloud.conf', 'chat.conf', 'config.json', 'devices.json', 'luci_key', 'luci_pass', 'wg.json', 'fb.codes', 'aichat.json', 'bk.key', 'api.json'];
const SEC_READ = { cat: 1, head: 1, tail: 1, grep: 1, egrep: 1, fgrep: 1, cut: 1, sort: 1, uniq: 1 }; // 会把文件内容输出来的只看命令
let AI_SEC_WHY = null; // 这次为什么要确认（碰到了哪个密钥），给挡下时的话和确认卡用
function sec_real(l) { // 一批路径（可能带 * ? [ 通配符、相对路径、~）展开后的真实路径；不存在的读不到，不管
	if (!length(l)) return [];
	let s = '';
	for (let w in l) {
		if (substr(w, 0, 1) == '~') w = '/root' + substr(w, 1);
		// 只留通配符起作用，别的字符都转义（参数已经过 ro_command：没有 $ ; & ` < > 括号 换行）
		if (substr(w, 0, 1) == '-') w = './' + w;
		let e = replace(w, /([^*?\[\]A-Za-z0-9\/._-])/g, '\\$1');
		s += 'for f in ' + e + '; do [ -e "$f" ] && readlink -f "$f"; done\n';
	}
	return filter(split(sh(s).out ?? '', '\n'), (x) => length(x));
}
function sec_kind(p, etc, ud) { // 'secret' 整个都是密钥 / 'mixed' 混着密钥 / null
	for (let f in SEC_FILES) if (p == etc + '/' + f) return 'secret';
	if (p == '/tmp/cmcp_pass.json' || p == '/tmp/cmcp_luci_sid' || substr(p, 0, 19) == '/tmp/cmcp_logincode' || substr(p, 0, 14) == '/tmp/cmcp_aic/' || substr(p, 0, 12) == '/tmp/cmcp_tk' || p == SEAL_K) return 'secret';
	if (re_all(p, /\/proc\/[^\/]+\/(task\/[0-9]+\/)?(mem|fd\/.*)/)) return 'secret';
	if (re_all(p, /\/proc\/[^\/]+\/(task\/[0-9]+\/)?(cmdline|environ)/)) return 'mixed';
	if (substr(p, 0, length(etc) + 12) == etc + '/uci-backup/') return 'mixed';
	if (ud && p == ud + '/network') return 'mixed';
	return null;
}
/* AI 工具的输出：这台路由器的密钥原文换成 ******（所有档位）。密钥从各个文件现读（一次请求读一次） */
let AI_SEC_VALS = null;
function sec_walk(o, re, add) { // JSON 里键名像密钥的字符串值（re 为空：所有字符串）
	if (type(o) == 'object') { for (let k in o) { if (type(o[k]) == 'string' && (re == null || match(k, re))) add(o[k], 12); else sec_walk(o[k], re, add); } }
	else if (type(o) == 'array') { for (let x in o) { if (type(x) == 'string' && re == null) add(x, 12); else sec_walk(x, re, add); } }
}
function sec_vals() {
	if (AI_SEC_VALS != null) return AI_SEC_VALS;
	let v = {}, add = (s, n) => { s = trim('' + (s ?? '')); if (length(s) >= (n ?? 8)) v[s] = 1; };
	let rd = (f) => readfile(ETC + '/' + f) ?? '';
	let walk = (o, re) => sec_walk(o, re, add);
	add(rd('tunnel_token'));
	for (let f in ['hub.conf', 'cloud.conf'])
		for (let l in split(rd(f), '\n')) { let m = re_all(l, /[A-Za-z_]+=(.*)/); if (m && !match(m[1], /^https?:/)) add(m[1], 12); }
	// 手机钥匙存在 devices.json 每台手机的 s 里；自建版联系开发者的身份在 chat.conf 的 ckey
	// 6.4 AI 对话：用户自己的 API Key、ChatGPT 账号的钥匙（aichat.json 里是加密的，原文也要认得出）
	{ let o = null; try { o = json(rd('aichat.json')); } catch (e) {} for (let k in o?.pv ?? {}) for (let f in ['key', 'rt', 'tk']) if (o.pv[k]?.[f]) add(seal_dec(o.pv[k][f])); add(seal_key(false)); }
	for (let f in ['chat.conf', 'devices.json', 'wg.json']) { let o = null; try { o = json(rd(f)); } catch (e) {} walk(o, /^s$|key|token|secret|pass|hash|priv|psk|sig/i); }
	{ let o = null; try { o = json(rd('config.json')); } catch (e) {} walk(o, /token|key|secret|pass/i); }
	{ let o = null; try { o = json(readfile('/tmp/cmcp_pass.json') ?? ''); } catch (e) {} walk(o, null); }
	for (let l in split(rd('bk.key'), '\n')) add(l, 32); // 云端备份和对话记录的钥匙
	add(rd('luci_key')); add(rd('luci_pass'), 6); add(readfile('/tmp/cmcp_luci_sid') ?? '');
	for (let l in split(rd('fb.codes'), '\n')) add(l, 8);
	for (let l in split(sh(sprintf('%s -q show network 2>/dev/null', conf().uci || 'uci')).out ?? '', '\n')) {
		let m = match(l, /\.(private_key|preshared_key)='?([^']*)'?$/); if (m) add(m[2], 20);
	}
	return (AI_SEC_VALS = sort(keys(v), (a, b) => length(b) - length(a)));
}
// 12/08 H1：按内容认（ai_sec_cmd 里按路径没认出来时用）。'dev' 设备和管道（/dev/null、/dev/zero、随机数这几个除外）/ 'mixed' 内容里有这台路由器的密钥，
// 或者太大没看完（16 MB 以上）/ null。按 256 KB 一块往下读，块和块接头处留一段，密钥跨两块也认得
const SEC_SCAN_MAX = 16777216, SEC_DEV_OK = { '/dev/null': 1, '/dev/zero': 1, '/dev/random': 1, '/dev/urandom': 1, '/dev/full': 1 };
function sec_body(p) {
	if (SEC_DEV_OK[p]) return null;
	if (p == '/proc/kcore' || substr(p, 0, 5) == '/dev/') return 'dev';
	let st = stat(p);
	if (!st) return null;
	if (st.type == 'directory') return null;
	if (st.type != 'file') return 'dev';
	let v = sec_vals(), keep = 0;
	if (!length(v)) return null;
	for (let s in v) if (length(s) > keep) keep = length(s);
	let f = fs_open(p, 'r');
	if (!f) return null;
	let n = 0, tail = '', hit = false, more = false;
	while (true) {
		let c = f.read(262144);
		if (c == null || !length(c)) break;
		if (n >= SEC_SCAN_MAX) { more = true; break; }
		n += length(c);
		let t = tail + c;
		for (let s in v) if (index(t, s) >= 0) { hit = true; break; }
		if (hit) break;
		tail = substr(t, -(keep - 1));
	}
	f.close();
	return hit || more ? 'mixed' : null;
}
// 只看的命令会不会读到密钥：会就返回碰到了什么（文件路径或哪种用法，要确认），不会返回 null
function ai_sec_cmd(cmd) {
	let segs = split('' + (cmd ?? ''), '|'), multi = length(segs) > 1;
	let etc = null, ud = null;
	for (let seg in segs) {
		let w = filter(map(split(trim(seg), /[ \t]+/), (x) => replace(x, /['"\\]/g, '')), (x) => length(x));
		if (!length(w)) continue;
		let c = replace(w[0], /^\/(usr\/)?s?bin\//, ''), a = slice(w, 1);
		let opt = filter(a, (x) => substr(x, 0, 1) == '-'), pos = filter(a, (x) => substr(x, 0, 1) != '-');
		if ((c == 'grep' || c == 'egrep' || c == 'fgrep') && length(filter(opt, (x) => match(x, /^(-[A-Za-z]*[rR]|--recursive|--dereference-recursive|--directories|-d)/))))
			return '递归搜文件';
		if (c == 'ps' || c == 'top') { if (multi) return 'ps / top 接管道（命令行里有隧道密钥）'; continue; }
		if (c == 'uci') {
			if (length(filter(opt, (x) => match(x, /^-[a-zA-Z]*[cpP]/)))) return 'uci 换配置目录';
			if (multi && (length(pos) < 2 || match(pos[1], /^network(\.|$)/))) return 'uci 的 network 接管道（里面有组网私钥）';
			continue;
		}
		if (!SEC_READ[c]) continue;
		let cand = [];
		for (let x in a) {
			if (substr(x, 0, 1) != '-') { push(cand, x); continue; }
			let eq = index(x, '=');
			if (eq > 0) push(cand, substr(x, eq + 1));
			else if (substr(x, 1, 1) != '-' && length(x) > 2 && match(substr(x, 2, 1), /[\/.~]/)) push(cand, substr(x, 2));
		}
		if (!length(cand)) continue;
		if (etc == null) { let r = sec_real([ETC, conf().uci_dir || '/etc/config']); etc = r[0] ?? ETC; ud = r[1] ?? null; }
		for (let p in sec_real(cand)) {
			let k = sec_kind(p, etc, ud);
			// 12/08 全面检查 H1：同一份密钥还有别的路径（路由器上 /overlay/upper/etc/claude-mcp/… 跟 /etc/claude-mcp/… 是同一份）、
			// 整块闪存（/dev/mmcblk0p18、mtdblock、ubi 这类）。只按路径认的话，cut 一次读一段，每段不是完整密钥、输出不打码，拼起来就是密钥。
			// 改成：不是普通文件的（设备、管道）一律要确认；普通文件看内容里有没有这台路由器的密钥，有就按「混着密钥」算
			if (!k) k = sec_body(p);
			if (k == 'secret') return p;
			if (k == 'dev') return p + '（整块闪存或设备，能读到所有文件）';
			if (k == 'mixed' && (multi || c != 'cat')) return p + '（混着密钥，只能单独用 cat 看）';
		}
	}
	return null;
}
// 要确认的命令（什么都能写）：按字面猜会不会碰到密钥，只用来在确认卡上提醒
function sec_hint(cmd) {
	cmd = '' + (cmd ?? '');
	for (let l in [SEC_FILES, ['cmcp_pass', 'cmcp_luci_sid', 'cmcp_logincode', 'cmcp_aic', 'cmcp_tk', '.seal', 'uci-backup', 'private_key', 'preshared_key']])
		for (let f in l) if (index(cmd, f) >= 0) return f;
	if (match(cmd, /\/proc\/[^ ]*\/(environ|cmdline|mem|fd)/)) return '进程的命令行和环境变量';
	return null;
}
// 这一步是哪一类：read（只看）/ light（日常）/ danger（要确认）
function ai_class(name, a) {
	AI_SEC_WHY = null;
	if (AI_READ[name]) return 'read';
	if (AI_LIGHT[name]) return 'light';
	if (name == 'panel_layout') return (a?.action ?? 'show') == 'show' ? 'read' : 'light'; // 6.7 面板布局：能改回来、不碰网络
	if (name == 'packages') return index(['install', 'remove'], a?.action ?? 'list') >= 0 ? 'danger' : 'read';
	if (name == 'uci_backups') return a?.restore ? 'danger' : 'read';
	if (name == 'run_command') {
		if (!ro_command(a?.command)) return 'danger';
		AI_SEC_WHY = ai_sec_cmd(a?.command);
		return AI_SEC_WHY ? 'danger' : 'read';
	}
	return 'danger';
}
function ai_mask(t) {
	t = '' + (t ?? '');
	if (!length(t)) return t;
	for (let s in sec_vals()) if (index(t, s) >= 0) t = join('******', split(t, s));
	// 认不出是谁的也按样子打码：组网私钥、命令行里的 --token
	t = replace(t, /(private_key|preshared_key|PrivateKey|PresharedKey)([^A-Za-z0-9+\/]{1,4})([A-Za-z0-9+\/]{15}[A-Za-z0-9+\/]+=?)/g, (m, k, s) => k + s + '******');
	t = replace(t, /(--token[= ])[^ \t\n]+/g, (m, k) => k + '******');
	return t;
}
// 手机上要看清楚 AI 想做什么（设置里的密码类值打码）
function ai_detail(name, a) {
	let cut = (s, n) => (length(s) > n ? substr(s, 0, n) + '…' : s);
	switch (name) {
	case 'run_command': return cut('' + (a?.command ?? ''), 400);
	case 'service_control': return (a?.name ?? '') + ' ' + (a?.action ?? '');
	case 'packages': return (a?.action == 'remove' ? '卸载 ' : '安装 ') + (a?.name ?? '');
	case 'uci_backups': return '还原成 ' + (a?.restore ?? '');
	case 'uci_set': case 'oaf_uci': {
		let l = map(type(a?.operations) == 'array' ? slice(a.operations, 0, 12) : [], (o) => {
			let k = o?.op == 'add' ? (o?.config ?? '') : (o?.key ?? ''), v = '' + (o?.value ?? '');
			return (o?.op ?? '') + ' ' + k + (length(v) ? '=' + (match(k, /(key|pass|secret|token|psk)/i) ? '******' : cut(v, 60)) : '');
		});
		if (type(a?.operations) == 'array' && length(a.operations) > 12) push(l, '…还有 ' + (length(a.operations) - 12) + ' 条');
		if (a?.reload) push(l, '然后重新加载 ' + a.reload);
		return join('\n', l);
	}
	case 'set_custom_rules': return '改 ' + (a?.which == 2 ? '第二份' : '') + '自定义规则（' + length(split('' + (a?.content ?? ''), '\n')) + ' 行）' + (a?.restart === false ? '' : '，然后重启 OpenClash');
	case 'reboot_router': return '全家断网 1–3 分钟';
	case 'restart_openclash': return '断网 10–30 秒';
	}
	return '';
}
/* 永久允许（用户 11/27）：确认卡上点「永久允许」，以后这一类操作不再问。存在 config.json 的 ai_allow（最多 50 条），
   「我的主页 → 敏感信息 → AI 连接器地址」里能看到、收回（要先确认本人，只有主账号）。「只读」照样全挡。
   「这一类」：执行命令 = 一模一样的这条命令；控制服务 = 这个服务的这个动作；装卸软件 = 装或卸这个包；改设置 = 改这几份配置；其他 = 这个动作 */
// 「始终允许这一类」（用户 11/27：原来只放过一模一样的那条，换条命令又要问）：按工具算一类，执行命令就是所有命令
const AI_PT = { run_command: '执行任何命令', uci_set: '修改任何设置', oaf_uci: '修改应用过滤设置', service_control: '启停任何服务', packages: '安装和卸载软件' };
function ai_pkey(name, a) { return { k: name, t: AI_PT[name] ?? AI_NAMES[name] ?? name }; }
// 以前点的「永久允许」是按具体那一条记的（某条命令、某个服务）：照样认
function ai_pkey_one(name, a) {
	let cut = (s, n) => (length(s) > n ? substr(s, 0, n) + '…' : s);
	switch (name) {
	case 'run_command': { let c = trim('' + (a?.command ?? '')); return length(c) ? { k: 'run_command:' + c, t: '执行命令 ' + cut(c, 60) } : null; }
	case 'service_control': return { k: 'service_control:' + (a?.name ?? '') + ' ' + (a?.action ?? ''), t: '对 ' + (a?.name ?? '') + ' ' + (a?.action ?? '') };
	case 'packages': return { k: 'packages:' + (a?.action ?? '') + ' ' + (a?.name ?? ''), t: (a?.action == 'remove' ? '卸载 ' : '安装 ') + (a?.name ?? '') };
	case 'uci_set': case 'oaf_uci': {
		let cf = {};
		for (let o in (type(a?.operations) == 'array' ? a.operations : [])) { let c = split(o?.op == 'add' ? '' + (o?.config ?? '') : '' + (o?.key ?? ''), '.')[0]; if (length(c)) cf[c] = 1; }
		let l = sort(keys(cf));
		return length(l) ? { k: name + ':' + join(',', l), t: (name == 'oaf_uci' ? '修改应用过滤设置 ' : '修改设置 ') + join('、', l) } : null;
	}
	}
	return { k: name, t: AI_NAMES[name] ?? name };
}
function ai_allows() { let l = conf().ai_allow; return type(l) == 'array' ? filter(l, (x) => type(x) == 'object' && type(x.k) == 'string') : []; }
function ai_allows_save(l) {
	let c = json(readfile(CONF_PATH) ?? '{}') ?? {};
	c.ai_allow = slice(l, -50);
	writefile(CONF_PATH + '.tmp', sprintf('%J', c)); sh('chmod 600 ' + shq(CONF_PATH + '.tmp') + ' && mv ' + shq(CONF_PATH + '.tmp') + ' ' + shq(CONF_PATH));
	CONF = null;
}
function ai_read() {
	let o = cmcp_readj(AI_ASK, null), now = time();
	if (type(o) != 'object' || type(o.list) != 'array') o = { list: [] };
	// 过期的标成「过期」；只留最近 30 条
	for (let x in o.list) if (x.st == 'wait' && x.exp <= now) x.st = 'exp';
	if (length(o.list) > 30) o.list = slice(o.list, -30);
	return o;
}
function ai_write(o) { cmcp_writej(AI_ASK, o); sh('chmod 600 ' + AI_ASK + ' 2>/dev/null'); }
function ai_find(o, id) { for (let x in o.list) if (x.id == id) return x; return null; }
function ai_stop(msg) { AI_STOP = true; die(msg); }
function ai_push(x) {
	try { sh(sprintf('CMCP_NOLOG=1 %s/cmcp-notify warn ai %s %s %s >/dev/null 2>&1 </dev/null &', SBIN, shq(x.k == 'web' ? 'AI 请求联网搜索' : (x.k == 'api' ? '「' + x.from + '」请求' : 'AI 请求 ') + x.title), shq((x.k == 'web' ? '打开面板确认 5 分钟内有效' : '请在面板中允许 5 分钟内有效') + (length(x.detail) ? '\n' + (x.k == 'web' ? x.detail : substr(x.detail, 0, 120)) : '')), shq('aiask-' + x.id))); } catch (e) {}
}

// 告诉 AI 这是什么、哪些事要小心（AI 连接器握手和面板里的 AI 对话共用）
function ai_instr() {
	return '这是用户家里 OpenWrt 路由器（可能装有 OpenClash、OAF 应用过滤等插件，先用工具查看实际情况）的完整管理工具，可查看状态、设备、网速，控制服务，读写任意 uci 配置，执行命令。断网类操作（改 network/firewall、重启路由器或网络、停止服务）一旦出错，用户会失去网络、你也会失去连接，执行前必须说明影响并得到用户确认。修改规则前先 get_custom_rules 读取原文件并在其基础上修改；节点名必须用 list_proxy_groups 返回的准确名称（含国旗和空格）。set_custom_rules / restart_openclash 会让网络中断 10–30 秒，执行前告诉用户。';
}
const AI_INSTR_SEC = '\n这台路由器的密钥（隧道密钥、跟官网通信的钥匙、登录用的钥匙和密码、组网私钥）不给 AI 看：碰到这些文件的命令要用户确认（只读时不能执行），输出里的密钥换成 ******。';
const AI_INSTR_NET = '\n你每次改设置、执行命令、重启服务，路由器都会先存一份原来的设置，改完自己测网：原来能上、断了 90 秒还没好，就自动放回去，并在你下次调用工具时告诉你。不用自己写定时恢复的命令。改 Wi-Fi 名字、密码或局域网地址前先告诉用户：3 分钟内要有设备用新的设置连上来，或者他在面板里点「保留」，不然会自动恢复。';
/* 工具调用前问一下：能直接做就返回；要等确认就推送到手机，最多等 30 秒；等不到就让 AI 稍后原样再调一次 */
const AI_PRE = {}; // 问用户之前先看一眼：注定做不成的直接说原因，不让用户白点一次「允许」（软件中心：驱动跟内核对不上，见 39-store.uc）
function ai_gate(name, a) {
	let mode = ai_mode(), cls = ai_class(name, a);
	if (mode == 'full' || cls == 'read') return;
	if (mode == 'ro' && AI_SEC_WHY) ai_stop('AI 现在是「只读」：这条命令会读到密钥（' + AI_SEC_WHY + '），不能执行。这台路由器的密钥（隧道密钥、跟官网通信的钥匙、登录用的钥匙和密码、组网私钥）不给 AI 看。');
	if (mode == 'ro') ai_stop('AI 现在是「只读」：只能查看，不能修改' + (name == 'run_command' ? '（命令行只能跑只看的命令，比如 cat、ls、logread、uci show）' : '') + '。要改的话，请用户' + (AI_W ? '点输入框下面的模型名，' : '在手机面板「我的主页 → 敏感信息 → AI 连接器地址」中') + '把「AI 的权限」改成「危险操作要确认」。');
	if (cls == 'light') return;
	if (AI_PRE[name]) AI_PRE[name](a);
	let args = sprintf('%J', a ?? {}), now = time(), o = ai_read(), x = null, pk = ai_pkey(name, a);
	let p1 = ai_pkey_one(name, a);
	if (length(filter(ai_allows(), (y) => y.k == pk.k || (p1 && y.k == p1.k)))) {
		push(o.list, { id: rand_str(10), name, title: AI_NAMES[name] ?? name, detail: ai_detail(name, a), args, at: now, exp: now, st: 'auto', done: now }); ai_write(o);
		return;
	}
	// 同样的请求已经在等 / 已经批准：接着用这条（不会重复推送）
	for (let y in o.list) if (y.name == name && y.args == args && (y.st == 'wait' || y.st == 'ok') && y.exp > now && (y.src ?? '') == (AI_W ? 'chat' : '')) x = y;
	if (!x) {
		let w = length(filter(o.list, (y) => y.st == 'wait'));
		if (w >= 10) ai_stop('手机上已经有 10 个请求在等确认了，请用户先在手机面板里处理。');
		let sw = name == 'run_command' ? (AI_SEC_WHY ?? sec_hint(a?.command)) : null;
		x = { id: rand_str(10), name, title: AI_NAMES[name] ?? name, detail: (sw ? '会读取密钥 ' + sw + '\n' : '') + ai_detail(name, a), args, at: now, exp: now + AI_TTL, st: 'wait', ...(AI_W ? { src: 'chat' } : {}), ...(pk ? { pk: pk.k, pt: pk.t } : {}) };
		push(o.list, x); ai_write(o);
		if (!AI_W) ai_push(x);
	}
	let id = x.id;
	// 面板服务同时只能处理 4 个请求：同一时间只让一个请求在这里等，别的直接让 AI 稍后再调（免得把手机面板堵住）
	let lk = stat(AI_LOCK);
	if (lk && time() - lk.mtime > AI_WAIT + 10) sh('rmdir ' + AI_LOCK + ' 2>/dev/null');
	if (AI_W) { if (x.st == 'wait') x = AI_W.wait(id); }
	else if (x.st == 'wait' && mkdir(AI_LOCK)) {
		try { for (let i = 0; i < AI_WAIT && x.st == 'wait'; i++) { sh('sleep 1'); x = ai_find(ai_read(), id) ?? { st: 'exp' }; } }
		catch (e) {}
		sh('rmdir ' + AI_LOCK + ' 2>/dev/null');
	}
	if (x.st == 'ok') { o = ai_read(); let z = ai_find(o, id); if (z) { z.st = 'done'; z.done = time(); ai_write(o); } return; }
	if (x.st == 'stop') ai_stop('没有执行：用户停掉了。');
	if (AI_W && x.st != 'no') ai_stop('用户 5 分钟没有确认，这一步没有执行。');
	if (x.st == 'no') ai_stop('用户在手机上点了「拒绝」，这一步没有执行。');
	if (x.st == 'wait') ai_stop('这一步要用户在手机上确认：已经推送到手机（没开推送的打开手机面板也会弹出来），点「允许」才执行，5 分钟内有效。请告诉用户去手机上确认，确认后再原样调用一次这个工具（参数完全一样）。');
	ai_stop('这个请求过期了（5 分钟内没确认），没有执行。需要的话再调用一次，会重新发到手机上。');
}

/* 面板：看在等确认的请求、允许 / 拒绝（主账号和有「完全控制」的家人才行，见 FAM_GROUPS 的 net） */
P.ai_asks = function(a) {
	let o = ai_read(), ai = conf().ai !== false;
	return { ai, mode: ai_mode(), net: AI_CARD ? AI_CARD() : null, list: map(filter(slice(o.list, -10), (x) => (x.k != 'web' && x.k != 'api') || ROLE == 'owner'), (x) => ({ id: x.id, title: x.title, detail: x.detail, at: x.at, exp: x.exp, st: x.st, by: x.by ?? null, pt: x.pt ?? null, src: x.src ?? null, k: x.k ?? null, fee: x.fee ?? null, from: x.from ?? null })) };
};
P.ai_answer = function(a) {
	let o = ai_read(), x = ai_find(o, '' + (a?.id ?? ''));
	if (!x) die('请求不存在');
	if (x.k == 'web' && ROLE != 'owner') die('仅主账号可操作'); // 花的是主账号的钱
	if (x.st != 'wait') die(x.st == 'exp' ? '请求已过期 请让 AI 重新发送' : '请求已处理');
	// 始终允许全部 = 改成「完全放开」：跟在设置里改一样，要主账号、要先确认本人（11/27 全面检查第 11 条）。
	// 没确认的先不动这个请求（还在等），面板带用户去「我的主页 → 敏感信息」验证，回来再点
	if (a?.all === true && a?.ok === true) {
		if (ROLE != 'owner') die('仅主账号可选择「始终允许全部」');
		if (!sudo_ok(a?.sudo)) die('请先验证身份 位置在「我的主页 → 敏感信息」');
	}
	x.st = a?.ok === true ? 'ok' : 'no'; x.by = substr('' + (DEV?.name ?? (DEV_ID ? '手机' : '面板')), 0, 40); x.ans = time();
	ai_write(o);
	// 永久允许：以后这一类不再问（推送告诉主账号，免得家人点了主账号不知道）
	let always = false;
	if (x.st == 'ok' && a?.always === true && ROLE == 'owner' && AI_ANSH[x.k ?? '']) { AI_ANSH[x.k](); always = true; }
	if (x.st == 'ok' && a?.always === true && x.pk) {
		let l = filter(ai_allows(), (y) => y.k != x.pk);
		push(l, { k: x.pk, t: x.pt ?? x.title, at: time(), by: x.by });
		ai_allows_save(l); always = true;
		try { sh(sprintf('%s/cmcp-notify info key %s %s key >/dev/null 2>&1', SBIN, shq('AI ' + (x.pt ?? x.title) + ' 不再询问'), shq(x.by + ' 选择了「始终允许这一类」 可在「我的主页 → 敏感信息 → AI 连接器地址」中收回'))); } catch (e) {}
	}
	// 始终允许全部（用户 11/27）：等于把「AI 的权限」改成「完全放开」，仅主账号可以点
	let all = false;
	if (x.st == 'ok' && a?.all === true) {
		let c = json(readfile(CONF_PATH) ?? '{}') ?? {};
		c.ai_mode = 'full';
		writefile(CONF_PATH + '.tmp', sprintf('%J', c)); sh('chmod 600 ' + shq(CONF_PATH + '.tmp') + ' && mv ' + shq(CONF_PATH + '.tmp') + ' ' + shq(CONF_PATH));
		CONF = null; all = true;
		try { sh(sprintf('%s/cmcp-notify info key %s %s key >/dev/null 2>&1', SBIN, shq('AI 的操作不再询问'), shq(x.by + ' 选择了「始终允许全部」 AI 权限已改为「完全放开」 可在「我的主页 → 敏感信息 → AI 连接器地址」中修改'))); } catch (e) {}
	}
	return { ok: true, st: x.st, always, all };
};
// 改「AI 的权限」：要先确认本人，只有主账号
P.ai_mode = function(a) {
	need_sudo(a, true);
	let m = '' + (a?.mode ?? '');
	if (!AI_MODES[m]) die('仅支持 只读 / 危险操作要确认 / 完全放开');
	let c = json(readfile(CONF_PATH) ?? '{}') ?? {};
	c.ai_mode = m;
	writefile(CONF_PATH + '.tmp', sprintf('%J', c)); sh('chmod 600 ' + shq(CONF_PATH + '.tmp') + ' && mv ' + shq(CONF_PATH + '.tmp') + ' ' + shq(CONF_PATH));
	CONF = null;
	// 改严了：在等的请求一律作废
	if (m != 'full') { let o = ai_read(); for (let x in o.list) if (x.st == 'wait' || x.st == 'ok') x.st = 'exp'; ai_write(o); }
	try { sh(sprintf('%s/cmcp-notify info key %s %s key', SBIN, shq('AI 权限已改为「' + AI_MODES[m] + '」'), shq(m == 'full' ? 'AI 连接器的所有操作直接执行\n不是你修改的 请立即在「我的主页 → 敏感信息」中改回并更换 AI 连接器地址' : '可在「我的主页 → 敏感信息 → AI 连接器地址」中修改'))); } catch (e) {}
	return { ok: true, mode: m };
};
// 收回永久允许：要先确认本人，只有主账号
P.ai_allow_del = function(a) {
	need_sudo(a, true);
	let k = '' + (a?.k ?? ''), l = ai_allows(), n = filter(l, (y) => k == '*' ? false : y.k != k);
	if (length(n) == length(l)) die('记录已不存在');
	ai_allows_save(n);
	return { ok: true, allows: map(n, (y) => ({ k: y.k, t: y.t, at: y.at, by: y.by ?? null })) };
};
// 「AI 连接器地址」那一页顺便带上现在的档位和最近的请求
const CKEY_INFO0 = P.ckey_info;
P.ckey_info = function(a) {
	let r = CKEY_INFO0(a);
	if (r?.ai) { r.mode = ai_mode(); r.asks = P.ai_asks().list; r.allows = map(ai_allows(), (y) => ({ k: y.k, t: y.t, at: y.at, by: y.by ?? null })); }
	return r;
};

/* ---------- 12/06 接入 AI：哪些 AI 连上过 ----------
   AI 连 MCP 时先握手（initialize），会报自己的名字（clientInfo.name，比如 claude-ai、openai-mcp、cursor-vscode）。
   记下名字、版本、User-Agent 和时间；之后同一个 User-Agent 调工具就更新时间。面板「接入 AI」显示「已接入 N 个」「豆包刚刚用过」。
   只记在路由器上：/tmp 里随时写（1 分钟最多一次），/etc 里只在来了新的 AI 或隔了一天才写（省闪存，重启后还记得）；最多 8 个 */
const AI_SEEN_T = '/tmp/cmcp_ai_seen.json', AI_SEEN_E = ETC + '/ai_seen.json';
function ai_seen_read() {
	for (let f in [AI_SEEN_T, AI_SEEN_E]) { let l = null; try { l = json(readfile(f) ?? 'null'); } catch (e) {} if (type(l) == 'array') return l; }
	return [];
}
const ai_seen_ok = (s) => type(s) == 'string' && length(s) >= 1 && length(s) <= 60 && !match(s, /[[:cntrl:]"\\<>`]/);
function ai_seen(name, ver, hs) {
	try {
		if (hs && name == null) return; // 握手没报名字：不记（不当成调用工具去猜名字）
		let ua = substr(getenv('HTTP_USER_AGENT') ?? '', 0, 160), now = time(), l = ai_seen_read(), e = null, isnew = false;
		if (name != null) {
			name = trim('' + name);
			if (!ai_seen_ok(name)) return;
			for (let x in l) if (x?.n == name) e = x;
			// 12/08：调用工具时先记下的（g，名字是猜的）同一个 UA 报了真名字：换成真名字，不另起一行
			if (!e && ua) for (let x in l) if (x?.g && x?.ua == ua) { e = x; e.n = name; delete e.g; }
			if (!e) { e = { n: name, t: 0, ft: 0 }; push(l, e); isnew = true; }
			e.v = ai_seen_ok('' + (ver ?? '')) ? '' + ver : null;
			e.ua = ua;
		} else {
			if (!ua) return;
			for (let x in l) if (x?.ua == ua) e = x;
			// 12/08 用户：V5 之前就连着的 AI 一直写「还没有 AI 连上」（只在握手时记名字，以后调用工具都不算；路由器重启后 /tmp 里的 UA 也没了）。
			// 调用工具时找不到这个 UA 也记一笔：认得出写 Claude / ChatGPT，认不出写 AI；等它下次握手报了真名字再换（g 标着名字是猜的）
			if (!e) {
				let gn = match(ua, /claude|anthropic/i) ? 'Claude' : match(ua, /openai|chatgpt/i) ? 'ChatGPT' : 'AI';
				e = { n: gn, t: 0, ft: 0, ua, g: 1 }; push(l, e); isnew = true;
			}
		}
		if (!isnew && now - (+e.t || 0) < 60 && name == null) return;
		e.t = now;
		let flash = isnew || now - (+e.ft || 0) > 86400;
		if (flash) e.ft = now;
		l = slice(sort(filter(l, (x) => type(x) == 'object' && ai_seen_ok(x.n)), (a, b) => (+b.t || 0) - (+a.t || 0)), 0, 8);
		writefile(AI_SEEN_T + '.tmp', sprintf('%J', l)); rename(AI_SEEN_T + '.tmp', AI_SEEN_T);
		if (flash) {
			writefile(AI_SEEN_E + '.tmp', sprintf('%J', map(l, (x) => ({ n: x.n, v: x.v, t: x.t, ft: x.ft })))); rename(AI_SEEN_E + '.tmp', AI_SEEN_E);
		}
	} catch (err) {}
}
// 面板「接入 AI」：只有主账号（子账号看不到 AI 连接器，也不给看这个）
P.ai_clients = function() {
	return { ai: conf().ai !== false, mode: ai_mode(), list: map(ai_seen_read(), (x) => ({ n: '' + x.n, v: x.v ?? null, t: +x.t || 0 })) };
};
