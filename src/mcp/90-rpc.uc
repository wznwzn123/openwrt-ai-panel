function rpc_result(id, result) { return { jsonrpc: '2.0', id, result }; }
function rpc_error(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message } }; }

// #112 程序出错自动上报（用户 11/29 弹窗：第一次出现马上报、面板写中文 + 原文放括号、只在后台「兼容性」看）：
// 接口程序自己的错（ucode 的 Reference / Type / Syntax error，比如 6.0.0 起读 OpenClash 文件报的 access to undeclared variable oc_file_sum），
// 不是 die() 给用户看的话（那种 e.type 是 Error，照原样显示）。
// 开着兼容上报（或申请了尝鲜）：交给 cmcp-compat 记成「程序出错」（bug），同一种错一小时最多记一次（记在闪存上，接口每几秒问一次也不会一直写）；
// 第一次碰到的马上在后台报一次（10 分钟最多一次、一天最多 4 次，官网每台一天最多收 8 次）。只报哪个接口、错误类型和英文信息（「got 什么 instead」这种带值的去掉）、
// 出错的函数名（路由器上的接口程序是去掉调试信息预编译的，大多是空的），不报参数、文件内容和设置；cmcp-compat 还会再洗一遍网址、IP、MAC、长串
const PE_F = getenv('CMCP_PE_F') || '/tmp/cmcp_prog_err.json';
function prog_err(e, api) {
	if (type(e) != 'object' || type(e.type) != 'string' || e.type == 'Error') return null;
	let m = replace(replace('' + (e.message ?? ''), /[[:cntrl:]]/g, ' '), /, got .* instead$/, ''), fn = '' + (e.stacktrace?.[0]?.['function'] ?? ''); // function 是关键字，要用 ['function']
	let raw = e.type + ': ' + m, why = substr(replace('' + api, /^panel\//, '') + '：' + raw + (length(fn) && substr(fn, 0, 1) != '[' ? '（' + fn + '）' : ''), 0, 280);
	let on = !stat(ETC + '/compat_off') || !!stat(ETC + '/beta_want');
	if (on) try {
		let st = null; try { st = json(readfile(PE_F) ?? 'null'); } catch (x) {}
		if (type(st) != 'object') st = {};
		let now = time(), seen = +(st['k:' + why] ?? 0);
		if (now - seen >= 3600) {
			st['k:' + why] = now;
			sh(SBIN + '/cmcp-compat fail bug ' + shq(why) + ' >/dev/null 2>&1');
			if (!seen) {
				if (now - +(st.day ?? 0) >= 86400) { st.day = now; st.n = 0; }
				if (now - +(st.sent ?? 0) >= 600 && +(st.n ?? 0) < 4) { st.sent = now; st.n = +(st.n ?? 0) + 1; bg(SBIN + '/cmcp-compat send now'); }
			}
			let ks = sort(filter(keys(st), (k) => substr(k, 0, 2) == 'k:'), (a, b) => st[a] - st[b]);
			while (length(ks) > 30) delete st[shift(ks)];
			writefile(PE_F, sprintf('%J', st));
		}
	} catch (x) {}
	return (on ? '路由器程序出错 已报告开发者' : '路由器程序出错 可在问题反馈中报告') + '（' + raw + '）';
}
// 出错时给面板 / AI 看的话：程序自己的错换成中文（见上面），die() 的原样
function emsg(e, api) { return prog_err(e, api) ?? (type(e) == 'object' ? e.message : '' + e); }
AIC_EM = emsg;

function handle(msg) {
	if (type(msg) != 'object' || msg.jsonrpc != '2.0' || type(msg.method) != 'string')
		return rpc_error(msg?.id ?? null, -32600, 'Invalid Request');

	let id = msg.id, p = msg.params ?? {};
	let is_notification = !exists(msg, 'id');

	// 连接器地址：只给 AI 用，不能调面板接口
	if (MODE == 'ai' && substr(msg.method, 0, 6) == 'panel/')
		return is_notification ? null : rpc_error(id, -32001, '这是 AI 连接器地址 不能用于打开面板');
	// 官网「打开面板」的入口：只能拿票换手机钥匙
	if (MODE == 'open') {
		// 6.0：手机不再存登录密钥，输登录码（官网的或应急的）也从这里进；登录码 8 位、10 分钟最多错 10 次
		if (msg.method != 'panel/open_login' && msg.method != 'panel/device_approve') return is_notification ? null : rpc_error(id, -32601, 'not found');
		try { return rpc_result(id, msg.method == 'panel/open_login' ? P.open_login(p) : P.device_approve(p)); }
		catch (e) { return rpc_error(id, -32000, emsg(e, msg.method)); }
	}
	// 6.0 第 82 项：家里局域网（:906）登录：只能用原版后台给的票，或者输路由器后台密码换手机钥匙（只认局域网来的请求）
	if (MODE == 'lan') {
		// 第 25 项：改了路由器地址，在新地址上点「保留」（凭改的时候发的编号）
		// 12/06 App 在家直连：核对是不是这台路由器（panel/lan_hi，36-lan.uc）
		if (msg.method != 'panel/lan_open' && msg.method != 'panel/lan_pw' && msg.method != 'panel/lan_keep' && msg.method != 'panel/lan_hi') return is_notification ? null : rpc_error(id, -32601, 'not found');
		try { return rpc_result(id, msg.method == 'panel/lan_open' ? P.lan_open(p) : msg.method == 'panel/lan_keep' ? P.lan_keep(p) : msg.method == 'panel/lan_hi' ? P.lan_hi(p) : P.lan_pw(p)); }
		catch (e) { return rpc_error(id, -32000, emsg(e, msg.method)); }
	}
	// 6.0 第 38 项：桌面小组件的地址：只能拿网速和在线设备数（凭小组件钥匙）
	if (MODE == 'widget') {
		if (msg.method != 'panel/widget') return is_notification ? null : rpc_error(id, -32601, 'not found');
		try { return rpc_result(id, P.widget(p)); }
		catch (e) { return rpc_error(id, -32000, emsg(e, msg.method)); }
	}
	// 6.0 第 6 项：通行证地址。只有「拿手机钥匙换通行证」不用带通行证；别的请求都要带，并且只给手机面板用
	if (MODE == 'pass') {
		if (msg.method == 'panel/pass_new') return is_notification ? null : pass_new_rpc(id, p);
		// 家里通行证（12/06 App 在家直连）只在家里局域网来的、只读名单里的请求才认；别的地方拿它当过期处理
		if (!pass_ok(msg.pass, lan_rd_ok(msg.method))) return is_notification ? null : { jsonrpc: '2.0', id, error: { code: -32013, message: '通行证已过期' } };
		if (msg.client != 'panel') return is_notification ? null : rpc_error(id, -32001, '这个地址仅供手机面板使用');
	}
	// 自建版开了「登录要输路由器密码」（第 12 项）：登录地址只能用来换手机钥匙，不能直接操作路由器
	// （路由器自己的小工具带 local. 钥匙照常；AI 用单独的连接器地址，不受影响）
	if (MODE == 'token' && !NEED_DEV && login_pw_on() && msg.method != 'panel/pass_login' && !(type(msg.dev) == 'string' && dev_ok(msg.dev)))
		return is_notification ? null : { jsonrpc: '2.0', id, error: { code: -32015, message: msg.client == 'panel' ? '路由器已开启「登录验证后台密码」 请输入路由器后台（root）密码' : '这台路由器开了「登录验证后台密码」，登录地址不能直接用。AI 请用「我的主页 → 敏感信息」里的 AI 连接器地址' } };
	// 托管版的登录密钥地址：每个请求都要带上这台手机的钥匙（从官网打开面板时拿到的）
	if (MODE == 'token' && NEED_DEV && msg.method != 'panel/device_approve' && !dev_ok(msg.dev)) {
		if (is_notification) return null;
		let h = hub_conf(true)?.HUB ?? null;
		return { jsonrpc: '2.0', id, error: { code: -32010,
			message: msg.client == 'panel'
				? '手机未登录 请从官网「我的路由器」点按「打开面板」'
				: '托管版的 AI 连接器需要使用单独的「AI 连接器地址」 请在手机面板「我的主页 → 敏感信息」中复制 再在 AI 应用中删除这个连接器并用新地址重新添加',
			data: { need_code: true, hub: h } } };
	}
	// 主账号 / 子账号：按这台手机属于哪个账号检查权限
	if (NEED_DEV && DEV) { // 托管版：登录密钥地址（旧手机）和通行证地址都按账号查权限
		let why = fam_check();
		if (why) {
			if (is_notification) return null;
			return { jsonrpc: '2.0', id, error: { code: DEV ? -32011 : -32010, message: why, data: { need_code: !DEV, hub: hub_conf(true)?.HUB ?? null } } };
		}
		let m = msg.method == 'tools/call' ? 'tools:' + (p.name ?? '') : substr(msg.method, 0, 6) == 'panel/' ? substr(msg.method, 6) : null;
		if (m && !fam_allowed(m, p)) return is_notification ? null : rpc_error(id, -32012, fam_deny_msg(m, p));
	}
	// 6.0 第 94 项：托管服务到期 / 停用：只留看状态、输续期码
	{ let why = svc_gate(msg, p); if (why) return is_notification ? null : { jsonrpc: '2.0', id, error: { code: -32016, message: why, data: { svc_off: true } } }; }
	// 纯面板版（config.json 里 "ai": false）：只接受手机面板的请求，AI 客户端连不上
	if (conf().ai === false && msg.client != 'panel')
		return is_notification ? null : rpc_error(id, -32001, '路由器安装的是纯面板版 没有 AI 连接器');

	// 后台「最后打开面板」（用户 11/28）：手机面板用着就记一下时间（1 分钟最多写一次，只在内存里），看门狗跟着心跳报给官网。
	// 只算登录过的手机（DEV）；路由器自己的小工具、AI、桌面小组件不算
	if (DEV && msg.client == 'panel' && (MODE == 'token' || MODE == 'pass' || MODE == 'lan')) {
		try {
			let pf = getenv('CMCP_POPEN_F') || '/tmp/cmcp_popen', st = stat(pf);
			if (!st || time() - st.mtime >= 60) {
				writefile(pf, '' + time());
				// 6.1 后台「大家怎么打开面板」（#125，用户 11/30 18:1x「两个都加」）：安卓 App（带版本）还是浏览器，只记这一个字，跟着心跳报
				// 电脑版（7.1.1）记 p 加版本
				let ua = getenv('HTTP_USER_AGENT') || '', am = match(ua, /RouterPanelApp\/([0-9][0-9.]{0,11})/), pm = am ? null : match(ua, /RouterPanelPC\/([0-9][0-9.]{0,11})/);
				writefile(pf + '_c', am ? 'a' + am[1] : pm ? 'p' + pm[1] : 'b');
			}
		} catch (e) {}
	}
	if (substr(msg.method, 0, 6) == 'panel/') {
		let fn = P[substr(msg.method, 6)];
		if (type(fn) != 'function') return rpc_error(id, -32601, '面板接口不存在 ' + msg.method);
		ERR_CODE = null; CUR_OP = substr(msg.method, 6);
		try { let r = fn(p); if (NC_BUMP_P[substr(msg.method, 6)]) nc_bump(); return rpc_result(id, r); }
		catch (e) { return rpc_error(id, ERR_CODE ?? -32000, emsg(e, msg.method)); }
	}

	switch (msg.method) {
	case 'initialize':
		// 12/06 接入 AI：记下是哪个 AI 连上来的（手机面板不算）
		if (msg.client != 'panel' && (MODE == 'ai' || MODE == 'token' || MODE == 'lan')) ai_seen(p?.clientInfo?.name, p?.clientInfo?.version, true);
		return rpc_result(id, {
			protocolVersion: index(PROTOCOLS, p.protocolVersion) >= 0 ? p.protocolVersion : PROTOCOLS[1],
			capabilities: { tools: { listChanged: false } },
			serverInfo: { name: 'openwrt-router', title: '我的路由器', version: VERSION },
			instructions: ai_instr() +
				(MODE == 'ai' || msg.client != 'panel' ? (ai_mode() == 'ro' ? '\n现在是「只读」：只能查看，不能修改；命令行只能跑只看的命令（cat、ls、logread、uci show 等，不能用 ; & $ > <）。' : ai_mode() == 'ask' ? '\n重启、改设置、装卸软件、改规则、执行会改东西的命令，要用户先在手机上点「允许」：工具会推送到手机并等 30 秒，等不到会告诉你，等用户确认后原样再调用一次。只看的命令（cat、ls、logread、uci show 等）直接执行。' : '') +
					AI_INSTR_SEC + (ai_mode() == 'ro' ? '' : AI_INSTR_NET) : '')
		});
	case 'ping':
		return rpc_result(id, {});
	case 'tools/list':
	{
		// 6.0 第 11 项：AI「只读」时只列出查看类的工具（命令行留着，只能跑只看的命令）
		let ro = MODE == 'ai' || msg.client != 'panel' ? ai_mode() == 'ro' : false;
		return rpc_result(id, { tools: filter(TOOLS, (t) => !(t.name == 'run_command' && conf().allow_shell === false) && (!ro || t.name == 'run_command' || AI_READ[t.name] || t.name == 'packages' || t.name == 'uci_backups' || t.name == 'panel_layout')) });
	}
	case 'tools/call': {
		let fn = T[p.name];
		if (!fn)
			return rpc_error(id, -32602, '未知工具：' + p.name);
		AI_STOP = false; CUR_OP = p.name; CUR_BY = MODE == 'ai' || msg.client != 'panel' ? 'AI 操作' : null;
		let g = null, news = '';
		try {
			// 6.7 第 30 项：AI 改东西前存一份、改完测网，断了自动放回去（33-ng.uc）。放回去过的趁它这次来告诉它；它这次还要改的先不做，免得把同一个改动又做一遍
			if (MODE == 'ai' || msg.client != 'panel') {
				news = join('\n', map(an_news('ext'), (x) => an_tell(x)));
				if (length(news) && an_kind(p.name, p.arguments ?? {})) { let t = news; news = ''; ai_stop(t + '\n这一步先没有执行。看完上面的，确定要做再调用一次。'); }
			}
			// 6.0 第 11 项：AI 连接器（和不是手机面板的客户端）做危险操作要先在手机上确认
			if (MODE == 'ai' || msg.client != 'panel') ai_gate(p.name, p.arguments ?? {});
			if (msg.client != 'panel' && (MODE == 'ai' || MODE == 'token' || MODE == 'lan')) ai_seen(null);
			if (MODE == 'ai' || msg.client != 'panel') g = an_begin(p.name, p.arguments ?? {});
			let text = fn(p.arguments ?? {});
			an_end(g);
			if (NC_BUMP_T[p.name]) nc_bump();
			// 12/06：AI 看到的输出里，这台路由器的密钥原文换成 ******（31-ai-guard.uc ai_mask）
			if (MODE == 'ai' || msg.client != 'panel') text = ai_mask(text);
			if (length(news)) text = '【' + news + '】\n\n' + text;
			return rpc_result(id, { content: [{ type: 'text', text: '' + text }] });
		} catch (e) {
			let m = emsg(e, 'tool/' + p.name);
			an_end(g);
			if (MODE == 'ai' || msg.client != 'panel') m = ai_mask(m);
			if (length(news)) m = '【' + news + '】\n\n' + m;
			return rpc_result(id, { content: [{ type: 'text', text: (AI_STOP ? '' : '出错：') + m }], isError: true });
		}
	}
	default:
		if (is_notification || match(msg.method, /^notifications\//))
			return null;
		return rpc_error(id, -32601, 'Method not found: ' + msg.method);
	}
}

function reply(status, body, extra) {
	print('Status: ' + status + '\r\n');
	print('Cache-Control: no-store\r\n');
	if (extra) print(extra);
	if (body != null) {
		print('Content-Type: application/json\r\n\r\n');
		print(sprintf('%J', body));
	} else
		print('Content-Length: 0\r\n\r\n');
}

/* 记录每个请求在路由器上花了多久（排查「面板慢」用），只留最近的 */
function reqlog(msg, t0, r) {
	try {
		let t1 = clock(true), ms = ((t1[0] - t0[0]) * 1000000000 + (t1[1] - t0[1])) / 1000000;
		let m = msg?.method ?? '?';
		if (m == 'tools/call') m += ':' + (msg.params?.name ?? '');
		let lf = '/tmp/cmcp_req.log', st = stat(lf);
		if (st && st.size > 65536) rename(lf, lf + '.1');  // 请求记录在内存里：最多两份各 64 KB
		let h = fs_open(lf, 'a');
		if (h) { h.write(sprintf('%d %s %d %s\n', time(), m, ms, r?.error ? 'ERR' : 'ok')); h.close(); }
	} catch (e) {}
}


function main() {
	// 卸载脚本直接运行（不经过网页服务）：清掉分流写进插件的东西（用户 11/29，见 42-split.uc 的 sp_purge）。网页服务一定会设 REQUEST_METHOD，从外面传不进这两个变量
	if (getenv('CMCP_CLI') == 'split_purge' && getenv('REQUEST_METHOD') == null) {
		let r = null;
		try { r = sp_purge(getenv('CMCP_PURGE') == '1'); } catch (e) { r = { error: type(e) == 'object' ? e.message : '' + e }; }
		print(sprintf('%J\n', r));
		return;
	}
	// 12/02 慢接口先回缓存的后台那一半（21-devices.uc swr_bg 起的）：只从路由器自己的命令行起，网页服务一定会设 REQUEST_METHOD
	if (getenv('CMCP_CLI') == 'bg' && getenv('REQUEST_METHOD') == null) {
		let k = getenv('CMCP_BG') ?? '', u = getenv('CMCP_BG_UID') ?? '';
		if (re_all(u, /^[a-z2-9]{12}$/)) DEV = { uid: u };
		try {
			if (k == 'ann') CL.ann_fetch(8);
			else if (k == 'fb') P.fb_replies({ force: true });
			else if (k == 'upd') P.update_check({ force: true, nohot: true });
			else if (k == 'svc') P.svc_info({ force: true });
			else if (k == 'appver') app_ver(true);
			else if (k == 'chatpeek') P.chat({ op: 'peek' }); // 12/05 客服回复后台问（29-chat-notice.uc chat_peek）
			else if (k == 'nc_ip' || k == 'nc_site' || k == 'nc_unl') nc_run(substr(k, 3)); // 概览检测共用（39-netcheck.uc）
			else oa_bg(k); // 开放 API 的测速、订阅剩余流量（57-openapi.uc）
		} catch (e) {}
		return;
	}
	// 6.7 官网「恢复默认布局」：看门狗收到指令以后跑（52-layout.uc）
	if (getenv('CMCP_CLI') == 'layout_reset' && getenv('REQUEST_METHOD') == null) { print(sprintf('%J\n', lay_reset(getenv('CMCP_LAY')))); return; }
	// 7.1.1 后台「所有设备退出」：看门狗收到指令以后跑（57-openapi.uc fam_kick_run）。没拿到最新名单时返回失败，下次心跳再来
	if (getenv('CMCP_CLI') == 'fam_kick' && getenv('REQUEST_METHOD') == null) { let r = fam_kick_run(getenv('CMCP_LAN') == '1'); print(sprintf('%J\n', r)); exit(r.ok ? 0 : 1); }
	// 7.1.1 离线操作：看门狗在网稳定以后跑（60-kyoff.uc）
	if (getenv('CMCP_CLI') == 'offline' && getenv('REQUEST_METHOD') == null) { CUR_BY = '离线操作'; print(sprintf('%J\n', of_run())); return; }
	// 6.4 面板里的 AI 对话：发一句以后在后台跑的那一轮（50-aichat.uc P.aic_send 起的）
	if (getenv('CMCP_CLI') == 'aichat' && getenv('REQUEST_METHOD') == null) { aic_worker(); return; }
	let c = conf();
	let token = c.token ?? '', ckey = c.ckey ?? '';
	let path = getenv('PATH_INFO') ?? '';

	// 自检地址：接口能跑起来就回 200，不碰任何数据（6.0.0 的热补丁自检问的是 /x，新接口要认它，不然 6.0.0 永远装不上补丁）
	if (path == '/hc' || path == '/x') {
		reply('200 OK', { jsonrpc: '2.0', id: null, result: { ok: true } });
		return;
	}
	// 6.7 开放 API（57-openapi.uc）：/api/命令，凭请求头里的密钥；不走下面的 JSON-RPC
	if (path == '/api' || substr(path, 0, 5) == '/api/') {
		MODE = 'api'; CUR_BY = '开放 API 操作';
		let t0 = clock(true), cmd = replace(substr(path, 5), /\/+$/, ''), n = +(getenv('CONTENT_LENGTH') ?? 0), b = '', r = null;
		if (n > 16384) r = [413, { ok: false, error: '请求内容过长' }];
		else while (length(b) < n) { let x = stdin.read(n - length(b)); if (x == null || !length(x)) break; b += x; }
		r ??= oa_req(cmd, getenv('REQUEST_METHOD') ?? 'GET', b);
		reply(r[0] + ' ' + (OA_ST[r[0]] ?? 'Error'), r[1], r[2]);
		reqlog({ method: 'api:' + (OA_CMDS[cmd] ? cmd : '?') }, t0, { error: r[0] >= 400 });
		return;
	}
	if (c.ai !== false && length(ckey) >= 16 && path == '/' + ckey)
		MODE = 'ai';
	else if (path == '/open' && is_hosted())
		MODE = 'open';
	else if (path == '/pass')
		MODE = 'pass';
	else if (path == '/lan')
		MODE = 'lan';
	else if (path == '/widget')
		MODE = 'widget';
	else if (length(token) < 16 || path != '/' + token) {
		reply('404 Not Found', { error: 'not found' });
		return;
	}
	NEED_DEV = (MODE == 'token' || MODE == 'pass') && is_hosted();

	let method = getenv('REQUEST_METHOD') ?? 'GET';
	if (method == 'GET' || method == 'HEAD') {
		reply('405 Method Not Allowed', null, 'Allow: POST, DELETE\r\n');
		return;
	}
	if (method == 'DELETE') {
		reply('200 OK', null);
		return;
	}
	if (method != 'POST') {
		reply('405 Method Not Allowed', null, 'Allow: POST\r\n');
		return;
	}

	let len = +(getenv('CONTENT_LENGTH') ?? 0);
	if (len <= 0 || len > 4 * 1024 * 1024) {
		reply('400 Bad Request', rpc_error(null, -32700, 'Empty or oversized body'));
		return;
	}
	let body = '';
	while (length(body) < len) {
		let chunk = stdin.read(len - length(body));
		if (chunk == null || !length(chunk)) break;
		body += chunk;
	}

	let msg = null;
	try { msg = json(body); } catch (e) {
		reply('400 Bad Request', rpc_error(null, -32700, 'Parse error'));
		return;
	}

	if (type(msg) == 'array') {
		let res = [];
		for (let m in msg) {
			// 12/02 面板打开时把小请求合成一次发：每一个照样记耗时（cmcp-compat 的性能统计用）
			let t0 = clock(true), r = handle(m);
			reqlog(m, t0, r);
			if (r != null) push(res, r);
		}
		if (length(res)) reply('200 OK', res); else reply('202 Accepted', null);
		return;
	}

	let t0 = clock(true);
	let r = handle(msg);
	if (r == null)
		reply('202 Accepted', null);
	else
		reply('200 OK', r);
	reqlog(msg, t0, r);
}

main();
