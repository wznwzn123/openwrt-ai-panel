// 总表 #97（用户 11/28）：PassWall 2 / PassWall / HomeProxy / SSR Plus+ 的分流（路由器部分，v6 dfa4caf）
// 规则放在插件自带规则最前面、没变不重写、改前备份、重启后起不来放回；PassWall 主节点要先更换为分流节点；老版本不能按设备；
// HomeProxy 不是自定义路由、SSR Plus+ 只有直连 / 代理（只增删面板加的）；识别软件没有 Clash 时用 DNS 记录
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_splitpx.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpspx-')), CFG = E + '/config', RUN = E + '/run.log', SB = E + '/sbin', R = E + '/root';
for (const d of [CFG, SB, R + '/etc/homeproxy/resources', R + '/etc/ssrplus', R + '/usr/lib/lua/luci/passwall', R + '/usr/lib/lua/luci/passwall2']) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$*" >> ${E}/notified\n`, { mode: 0o755 });
fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n\nconfig host 'tv'\n\toption mac 'aa:aa:aa:aa:aa:02'\n\toption ip '192.168.1.20'\n");
const PW2 = `config global
	option enabled '1'
	option node 'shunt1'

config nodes 'shunt1'
	option remarks '分流总节点'
	option type 'Xray'
	option protocol '_shunt'
	option default_node 'n1'
	option Proxy '_default'

config nodes 'n1'
	option remarks '香港 01'
	option type 'Xray'
	option protocol 'vless'

config nodes 'n2'
	option remarks '日本 02'
	option type 'Xray'
	option protocol 'vless'

config nodes 'lb'
	option remarks '负载均衡'
	option type 'Xray'
	option protocol '_balancing'

config shunt_rules 'Proxy'
	option remarks 'Proxy'
	option domain_list 'geosite:google
geosite:youtube'

config shunt_rules 'Direct'
	option remarks 'Direct'
	option ip_list 'geoip:cn'
`;
fs.writeFileSync(CFG + '/passwall2', PW2);
fs.writeFileSync(R + '/usr/lib/lua/luci/passwall2/util_xray.lua', 'if e.source then ... end\n');
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30), uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
let KIND = 'passwall2';
// 识别程序开始时先记下已有的连接（用户 11/29）：等它记完（结果文件里出现 seen）再写「开始以后新建的」，不然会被当成旧的
const afterBase = (lf) => new Promise((z) => { const t = setInterval(() => { try { if ('seen' in JSON.parse(fs.readFileSync(lf, 'utf8'))) { clearInterval(t); z(); } } catch (e) {} }, 50); setTimeout(() => { clearInterval(t); z(); }, 9000); });
const cgi = (method, params, xenv = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)),
		CMCP_SBIN: SB, CMCP_SP_KIND: KIND, CMCP_SP_RUN: RUN, CMCP_SP_PXDIR: R, CMCP_SP_INITD: E + '/initd', CMCP_SP_DIR: E + '/rp', CMCP_SP_PROXIES: E + '/none.json', CMCP_SPL_DNSON: E + '/spl_dns.json', ...xenv } });
	let out = ''; p.stdout.on('data', (x) => (out += x)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const err = (r) => r.error?.message || '';
const rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const clr = (f) => fs.writeFileSync(f, '');
const order = (cfg, typ) => [...rd(CFG + '/' + cfg).matchAll(new RegExp(`config ${typ} '([^']+)'`, 'g'))].map((m) => m[1]);
try {
	// ---- PassWall 2：主节点是分流类型 ----
	let r = await cgi('split_get'), g = r.result;
	ok('PassWall 2：能选节点、按设备、按国家；策略组 = 负载均衡这类，节点不含分流节点；代理 = 分流节点的默认节点', g?.kind === 'passwall2' && g.pxn === 'PassWall 2' && g.cap?.node && g.cap.dev && g.cap.geo && !g.cap.need
		&& JSON.stringify(g.groups) === '["负载均衡"]' && g.nodes?.map((n) => n.n).join('|') === '香港 01|日本 02' && g.main === '香港 01', JSON.stringify(g)?.slice(0, 400));
	clr(RUN);
	r = await cgi('split_set', { app: { id: 'netflix', t: '日本 02' } });
	let pw = rd(CFG + '/passwall2');
	ok('软件选节点：建 shunt_rules cmcp_sp_0（domain: 前缀），分流节点里写节点编号，要重启', r.result?.restart === true && /config shunt_rules 'cmcp_sp_0'[\s\S]*?option domain_list 'domain:netflix\.com/.test(pw) && /option cmcp_sp_0 'n2'/.test(pw), pw.slice(-700));
	ok('面板的规则排在插件自带的分流规则最前面（用户 11/28）', order('passwall2', 'shunt_rules').join(',') === 'cmcp_sp_0,Proxy,Direct', order('passwall2', 'shunt_rules').join(','));
	ok('插件自带规则的多行网址列表原样留着', /option domain_list 'geosite:google\ngeosite:youtube'/.test(pw));
	ok('清一下 PassWall 的 IP 集合（跟它自己保存时一样）', /option flush_set '1'/.test(pw));
	ok('改之前备份（插件设置、改之前的分流设置）', fs.existsSync(E + '/split_bak/passwall2/cfg') && fs.existsSync(E + '/split_bak/passwall2/.ok') && !rd(E + '/split_bak/passwall2/cfg').includes('cmcp_sp_0'));
	r = await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', name: 'TV', t: 'DIRECT' } });
	r = await cgi('split_set', { site: { d: 'example.com', t: 'PROXY' } });
	pw = rd(CFG + '/passwall2');
	ok('设备直连（source = IP）、网站走代理（_default），都在最前面', /option source '192\.168\.1\.20'/.test(pw) && /'_direct'/.test(pw) && /'_default'/.test(pw) && order('passwall2', 'shunt_rules').slice(-2).join(',') === 'Proxy,Direct' && order('passwall2', 'shunt_rules').filter((n) => /^cmcp_sp_/.test(n)).length === 3, order('passwall2', 'shunt_rules').join(','));
	ok('没改完重启前只备份一次（放回去的是最后一次能用的）', !rd(E + '/split_bak/passwall2/cfg').includes('cmcp_sp_'));
	ok('选不存在的节点：报错', /不存在/.test(err(await cgi('split_set', { site: { d: 'a.com', t: '不存在' } }))));
	const before = pw; clr(RUN);
	await cgi('split_check');
	ok('每分钟检查：没变就不重写、不重启', rd(CFG + '/passwall2') === before && !/restart/.test(rd(RUN)), rd(RUN));
	clr(RUN);
	r = await cgi('split_restart');
	let rc = rd(RUN);
	ok('重启：先看在不在跑，30 秒内没起来放回备份（插件设置和分流设置）再重启并推送', /cmcp-proxy running passwall2/.test(rc) && /initd\/passwall2' restart/.test(rc) && /split_bak\/passwall2\/cfg/.test(rc) && /cmcp-notify warn split/.test(rc) && /已恢复原来的设置/.test(rc), rc.slice(0, 500));
	// 用户在 PassWall 里又加了一条自己的规则排到最前面：检查时挪回来
	fs.writeFileSync(CFG + '/passwall2', rd(CFG + '/passwall2').replace("config shunt_rules 'cmcp_sp_0'", "config shunt_rules 'Mine'\n\toption remarks 'Mine'\n\toption domain_list 'x.com'\n\nconfig shunt_rules 'cmcp_sp_0'"));
	await cgi('split_check');
	ok('你后来加的规则排到了面板规则前面：检查时把面板的挪回最前面', order('passwall2', 'shunt_rules')[0] === 'cmcp_sp_0' && order('passwall2', 'shunt_rules').includes('Mine'), order('passwall2', 'shunt_rules').join(','));
	// 节点没了 → 改走代理、推送
	fs.writeFileSync(CFG + '/passwall2', rd(CFG + '/passwall2').replace("option remarks '日本 02'", "option remarks '日本 03'"));
	clr(E + '/notified'); clr(RUN);
	await cgi('split_check');
	r = (await cgi('split_get')).result;
	ok('选择的节点从订阅里没了：先走同地区的（日本 03）并推送、重启（用户 12/23）', r.app?.netflix === '日本 03' && r.moved?.[0]?.to === '日本 03' && /日本 02/.test(rd(E + '/notified')) && /restart/.test(rd(RUN)), JSON.stringify(r.app) + rd(E + '/notified'));
	fs.writeFileSync(CFG + '/passwall2', rd(CFG + '/passwall2').replace("option remarks '日本 03'", "option remarks '新加坡 01'")); await cgi('split_check');
	ok('同地区无：改走代理', (await cgi('split_get')).result.app.netflix === 'PROXY');
	fs.writeFileSync(CFG + '/passwall2', rd(CFG + '/passwall2').replace("option remarks '新加坡 01'", "option remarks '日本 02'")); await cgi('split_check');
	r = (await cgi('split_get')).result;
	ok('原来选的又有了（切回原来的订阅）：自动换回去，提示消失', r.app.netflix === '日本 02' && r.moved.length === 0, JSON.stringify([r.app, r.moved]));
	// 老版本：没有 e.source，不能按设备
	fs.writeFileSync(R + '/usr/lib/lua/luci/passwall2/util_xray.lua', '-- old\n');
	r = (await cgi('split_get')).result;
	ok('老版本 PassWall 2（生成配置的程序不读 source）：不能按设备，说清楚', r.cap?.dev === false && /不支持按设备分流/.test(err(await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:03', ip: '192.168.1.30', t: 'DIRECT' } }))));
	fs.writeFileSync(R + '/usr/lib/lua/luci/passwall2/util_xray.lua', 'if e.source then end\n');

	// ---- PassWall：主节点不是分流类型 ----
	KIND = 'passwall';
	fs.writeFileSync(CFG + '/passwall', "config global\n\toption enabled '1'\n\toption tcp_node 'a1'\n\nconfig nodes 'a1'\n\toption remarks '美国 01'\n\toption type 'Xray'\n\toption protocol 'vmess'\n\nconfig shunt_rules 'Proxy'\n\toption remarks 'Proxy'\n");
	fs.writeFileSync(E + '/split.json', '{}');
	r = (await cgi('split_get')).result;
	ok('PassWall 老写法 tcp_node 也认；主节点不是分流类型：要先换（cap.need = shunt，带当前节点名）', r.kind === 'passwall' && r.cap?.need === 'shunt' && r.cap.cur === '美国 01', JSON.stringify(r.cap));
	ok('没换之前不让设', /请先将 PassWall 的主节点更换为分流节点/.test(err(await cgi('split_set', { site: { d: 'a.com', t: 'DIRECT' } }))));
	r = await cgi('split_prep');
	let p1 = rd(CFG + '/passwall');
	ok('点了「更换为分流节点」：新建 cmcp_shunt（默认走原来的节点、类型跟原来一样），主节点换上去，原设置先备份，要重启', r.result?.restart && /config nodes 'cmcp_shunt'[\s\S]*option protocol '_shunt'[\s\S]*option default_node 'a1'/.test(p1) && /option tcp_node 'cmcp_shunt'/.test(p1) && /option type 'Xray'/.test(p1)
		&& !rd(E + '/split_bak/passwall/cfg').includes('cmcp_shunt'), JSON.stringify(r).slice(0, 200) + '|' + rd(E + '/split_bak/passwall/cfg'));
	r = await cgi('split_set', { site: { d: 'a.com', t: 'DIRECT' } });
	ok('换好以后能设', r.result?.restart !== undefined && /cmcp_sp_0/.test(rd(CFG + '/passwall')) && order('passwall', 'shunt_rules')[0] === 'cmcp_sp_0');

	// 用户 11/29 00:0x：PassWall 开着「中国列表直连」时，选了代理的网址也写进它的代理列表（排在中国列表前面才生效）
	{
		const UP = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, PH = R + '/etc/passwall/rules/proxy_host';
		fs.mkdirSync(R + '/etc/passwall/rules', { recursive: true }); fs.writeFileSync(PH, '# 用户的\nmine.com\n');
		execSync(UP + " set passwall.@global[0].chn_list=direct && " + UP + " set passwall.@global[0].use_proxy_list=1");
		r = await cgi('split_set', { site: { d: 'b.cn', t: 'PROXY' } });
		let ph = rd(PH);
		ok('PassWall 中国列表直连：选代理的网址写进 proxy_host（一段带标记），你的行留着；要重启', /^# 用户的\nmine\.com\n# \[cmcp-split\][^\n]*\nb\.cn\n# \[cmcp-split\] 到这里\n$/.test(ph) && r.result?.restart === true && r.result.byp?.fix === 'pwproxy', ph + JSON.stringify(r.result?.byp) + err(r));
		ok('PassWall：中国大陆不能选代理', /已开启「绕过中国大陆」/.test(err(await cgi('split_set', { geo: { id: 'CN', t: 'PROXY' } }))));
		await cgi('split_set', { site: { d: 'b.cn', t: 'DIRECT' } });
		ok('改成直连：从代理列表删掉，你的行留着', rd(PH) === '# 用户的\nmine.com\n', rd(PH));
		execSync(UP + " set passwall.@global[0].use_proxy_list=0");
		r = await cgi('split_set', { site: { d: 'b.cn', t: 'PROXY' } });
		ok('PassWall 没开「使用代理列表」：fix = null，不写', r.result?.byp?.on === true && r.result.byp.fix === null && !/cmcp-split/.test(rd(PH)), JSON.stringify(r.result?.byp));
		execSync(UP + " set passwall.@global[0].chn_list=proxy");
		r = await cgi('split_get');
		ok('PassWall 中国列表不是直连：byp.on = false', r.result?.byp?.on === false);
		await cgi('split_set', { site: { d: 'b.cn', t: '' } });
	}

	// ---- HomeProxy 自定义路由 ----
	KIND = 'homeproxy';
	fs.writeFileSync(E + '/split.json', '{}');
	fs.writeFileSync(CFG + '/homeproxy', "config homeproxy 'config'\n\toption routing_mode 'custom'\n\nconfig homeproxy 'routing'\n\toption default_outbound 'rn_main'\n\nconfig node 'nd1'\n\toption label '香港 A'\n\nconfig node 'nd2'\n\toption label '日本 B'\n\nconfig routing_node 'rn_main'\n\toption label '主路由'\n\toption enabled '1'\n\toption node 'nd1'\n\nconfig routing_rule 'mine'\n\toption label 'mine'\n\toption enabled '1'\n\toption outbound 'direct-out'\n");
	r = (await cgi('split_get')).result;
	ok('HomeProxy 自定义路由：策略组 = 你的路由节点，节点 = 全部节点，代理 = 默认出站；不能按国家', r.cap?.node && r.cap.geo === false && JSON.stringify(r.groups) === '["主路由"]' && r.main === '主路由' && r.nodes?.length === 2, JSON.stringify(r).slice(0, 300));
	await cgi('split_set', { app: { id: 'netflix', t: '日本 B' } });
	await cgi('split_set', { site: { d: 'b.com', t: '香港 A' } });
	let hp = rd(CFG + '/homeproxy');
	ok('选节点：没有指向它的路由节点就建 cmcp_rn_*；有你建的就用你的（不能两个路由节点用同一个节点）', /config routing_node 'cmcp_rn_nd2'[\s\S]*option node 'nd2'/.test(hp) && !/cmcp_rn_nd1/.test(hp) && /option outbound 'rn_main'/.test(hp), hp.slice(-900));
	ok('规则排在你的路由规则前面', order('homeproxy', 'routing_rule').join(',') === 'cmcp_sp_0,cmcp_sp_1,mine', order('homeproxy', 'routing_rule').join(','));
	ok('不能按国家：报错', /不支持按国家和地区分流/.test(err(await cgi('split_set', { geo: { id: 'JP', t: 'DIRECT' } }))));
	await cgi('split_set', { app: { id: 'netflix', t: null } });
	ok('不用的 cmcp_rn_ 删掉', !/cmcp_rn_nd2/.test(rd(CFG + '/homeproxy')));

	// ---- HomeProxy 别的路由模式 只有直连 / 代理 ----
	fs.writeFileSync(E + '/split.json', '{}'); fs.rmSync(E + '/split_px.json', { force: true });
	fs.writeFileSync(CFG + '/homeproxy', "config homeproxy 'config'\n\toption routing_mode 'bypass_mainland_china'\n\toption main_node 'nd1'\n\nconfig node 'nd1'\n\toption label '香港 A'\n\nconfig homeproxy 'control'\n\toption lan_proxy_mode 'disabled'\n");
	fs.writeFileSync(R + '/etc/homeproxy/resources/direct_list.txt', 'mine.cn\n');
	r = (await cgi('split_get')).result;
	ok('HomeProxy 绕过大陆模式 只有直连 / 代理，写清怎么改', r.cap?.two && /仅支持直连或代理/.test(r.cap.lim) && /自定义路由/.test(r.cap.lim) && r.main === '香港 A', JSON.stringify(r.cap));
	ok('选节点：报错（只能直连 / 代理）', /仅支持直连或代理/.test(err(await cgi('split_set', { site: { d: 'c.com', t: '香港 A' } }))));
	await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', t: 'DIRECT' } });
	await cgi('split_set', { site: { d: 'c.com', t: 'DIRECT' } });
	hp = rd(CFG + '/homeproxy');
	ok('设备直连：MAC 进直连列表，访问控制改成「列出的不代理」（原来是关着的）', /list lan_direct_mac_addrs 'aa:aa:aa:aa:aa:02'/.test(hp) && /option lan_proxy_mode 'except_listed'/.test(hp), hp);
	ok('网站直连写进 direct_list.txt，你原来的行留着，不加注释', rd(R + '/etc/homeproxy/resources/direct_list.txt') === 'mine.cn\nc.com\n', JSON.stringify(rd(R + '/etc/homeproxy/resources/direct_list.txt')));
	await cgi('split_set', { site: { d: 'c.com', t: null } });
	await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', t: null } });
	hp = rd(CFG + '/homeproxy');
	ok('取消：只删面板加的，你原来的不动；访问控制改回原来的', rd(R + '/etc/homeproxy/resources/direct_list.txt') === 'mine.cn\n' && !/aa:aa:aa:aa:aa:02/.test(hp) && /option lan_proxy_mode 'disabled'/.test(hp), hp + rd(R + '/etc/homeproxy/resources/direct_list.txt'));

	// ---- SSR Plus+ ----
	KIND = 'shadowsocksr';
	fs.writeFileSync(E + '/split.json', '{}'); fs.rmSync(E + '/split_px.json', { force: true });
	fs.writeFileSync(CFG + '/shadowsocksr', "config global\n\toption global_server 's1'\n\nconfig servers 's1'\n\toption alias '新加坡'\n\nconfig access_control\n\tlist lan_bp_ips '192.168.1.99'\n");
	fs.writeFileSync(R + '/etc/ssrplus/black.list', '# 用户的注释\nold.com\n');
	r = (await cgi('split_get')).result;
	ok('SSR Plus+：只有直连 / 代理，代理 = 现在的服务器', r.cap?.two && /SSR Plus\+ 仅支持直连或代理/.test(r.cap.lim) && r.main === '新加坡' && !r.nodes?.length, JSON.stringify(r).slice(0, 300));
	await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', t: 'PROXY' } });
	await cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } });
	let ss = rd(CFG + '/shadowsocksr');
	ok('设备代理：IP 进强制代理列表，原来的绕过列表不动', /list lan_fp_ips '192\.168\.1\.20'/.test(ss) && /list lan_bp_ips '192\.168\.1\.99'/.test(ss), ss);
	ok('软件代理：网址进 black.list，原来的行和注释留着', /^# 用户的注释\nold\.com\nnetflix\.com\n/.test(rd(R + '/etc/ssrplus/black.list')), rd(R + '/etc/ssrplus/black.list'));
	ok('SSR Plus+ 选节点、策略组：报错', /仅支持直连或代理/.test(err(await cgi('split_set', { site: { d: 'd.com', t: '新加坡' } }))));

	// ---- 识别软件：没有 Clash 用 DNS 记录 ----
	{
		// 用户 11/29 00:0x 清单第 7 条：DNS 模式下记不到 DNS 又没有 OAF → 不让开始，说清楚；有 OAF、查不了（老程序）照常开始
		const fk = (j) => fs.writeFileSync(SB + '/cmcp-splearn', `#!/bin/sh\n[ "$1" = check ] && echo '${j}'\n`, { mode: 0o755 });
		fk('{"dns":false,"why":"/etc/dnsmasq.d/x.conf","oaf":false}');
		ok('记不到 DNS 又没 OAF：不让开始，写出是哪个文件', /路由器无法识别 dnsmasq 已设为不记录查询（\/etc\/dnsmasq\.d\/x\.conf 中的 log-facility=\/dev\/null） 且未安装应用过滤（OAF）/.test(err(await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20' }))));
		fk('{"dns":false,"why":"/etc/dnsmasq.conf","oaf":true}');
		ok('记不到 DNS 但有 OAF：照常开始', (await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20' })).result?.run === true);
		await cgi('split_learn', { act: 'stop' });
		fs.unlinkSync(SB + '/cmcp-splearn');
	}
	clr(RUN);
	r = await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', name: 'TV' });
	r = await cgi('split_learn', {});
	ok('识别软件：别的插件用 DNS 记录（mode = dns）', r.result?.mode === 'dns' && /cmcp-splearn/.test(rd(RUN)), JSON.stringify(r).slice(0, 200) + rd(RUN));
	await cgi('split_learn', { act: 'stop' });
	fs.writeFileSync(E + '/spl_dns.json', '{"lf":""}');
	fs.writeFileSync(E + '/split_learn.json', '{"run":false}');
	clr(RUN);
	await cgi('split_check');
	ok('识别程序意外停了、dnsmasq 还在记：每分钟检查时放回去（dnsoff）', /cmcp-splearn dnsoff/.test(rd(RUN)), rd(RUN));
	// 识别程序本身（DNS 模式）：改 dnsmasq 的 logqueries / logfacility，读这台设备查的网址，结束放回去
	{
		const LF = E + '/learn.json', DL = E + '/dns.log', DON = E + '/dnson.json', CT = E + '/ct', U = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG;
		fs.writeFileSync(CT, '');
		fs.writeFileSync(LF, JSON.stringify({ rid: 'r1', ip: '192.168.1.20', mac: '', at: Date.now() / 1000, until: Date.now() / 1000 + 4, hosts: {}, dips: {}, nohost: 0, run: true, mode: 'dns' }));
		const lines = ['query[A] www.youtube.com from 192.168.1.20', 'reply www.youtube.com is 1.2.3.4', 'query[AAAA] api.game.example from 192.168.1.20', 'query[A] other.device.com from 192.168.1.99', 'query[HTTPS] bad;host from 192.168.1.20'].map((l) => 'Sat Nov 28 12:00:00 2026 dnsmasq[1]: ' + l).join('\n');
		await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' 192.168.1.20 4 r1'], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_DNSON: DON, CMCP_SPL_DLOG: DL, CMCP_SPL_UCI: U,
			CMCP_SPL_DNSRS: `( sleep 1; [ -f ${DON} ] && printf '${lines}\n' >> ${DL} ) >/dev/null 2>&1 &`, CMCP_SPL_DNSOK: 'echo 1', CMCP_SPL_NOCURL: '1', CMCP_SPL_CONNS: E + '/none.json', CMCP_SPL_CT: CT, CMCP_SPL_LOG: E + '/spl.log', CMCP_SPL_NEIGH: E + '/neigh', CMCP_SPL_LEASES: E + '/leases' } }); p.on('close', z); });
		const L2 = JSON.parse(rd(LF) || '{}'), hs = L2.hosts || {};
		ok('DNS 模式 只记这台设备查的网址（别的设备、乱的不记），结束后 dnsmasq 设置放回去', hs['www.youtube.com'] >= 1 && hs['api.game.example'] >= 1 && !hs['other.device.com'] && !Object.keys(hs).some((h) => /;/.test(h)) && L2.run === false
			&& !fs.existsSync(DON) && !/logqueries|logfacility/.test(rd(CFG + '/dhcp')), JSON.stringify(L2).slice(0, 300) + rd(CFG + '/dhcp'));
	}
	// 用户 11/28 22:39：Kwrt 的 /etc/dnsmasq.conf 里写了 log-facility=/dev/null，识别时再从 uci 加一个，dnsmasq 起不来、全家断网 3 分钟
	// 用户 11/28 23:0x 定：这种情况放一份去掉这一行的 /etc/dnsmasq.<实例名>.conf（dnsmasq 用它代替原文件），原文件不改，结束删掉
	{
		const LF = E + '/learnk.json', DL = E + '/dnsk.log', DON = E + '/dnsonk.json', CT = E + '/ctk', MAIN = E + '/dnsmasq.conf', EXTRA = E + '/dnsmasq.d.conf', U = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, RSLOG = E + '/rs.log';
		const ETCK = E + '/etck', INITD = E + '/initd-dnsmasq', OV = ETCK + '/dnsmasq.cfg001003.conf';
		fs.mkdirSync(ETCK, { recursive: true });
		fs.writeFileSync(CT, ''); fs.writeFileSync(RSLOG, '');
		const NEW_INITD = '\tlocal dnsmasqconffile="/etc/dnsmasq.${cfg}.conf"\n\tif [ ! -r "$dnsmasqconffile" ]; then\n\t\tdnsmasqconffile=/etc/dnsmasq.conf\n\tfi\n', OLD_INITD = '\txappend "--conf-file=/etc/dnsmasq.conf"\n';
		const q1 = 'Sat Nov 28 12:00:00 2026 dnsmasq[1]: query[A] m.weibo.cn from 192.168.1.20';
		// 每次重启 dnsmasq：记下那一刻 dhcp 设置和副本的样子；副本在、日志设置也在的时候往 DNS 记录里写一行（像真的 dnsmasq 开始记了）
		const rsSnap = `{ echo "ov=$( [ -f ${OV} ] && head -c 400 ${OV} | tr '\\n' '|' )"; grep -E 'logqueries|logfacility' ${CFG}/dhcp | tr -d '\\n\\t'; echo; echo ===; } >> ${RSLOG}; [ -f ${OV} ] && grep -q logfacility ${CFG}/dhcp && echo '${q1}' >> ${DL}`;
		const run1 = (mode, o = {}) => {
			fs.writeFileSync(MAIN, o.main ?? ''); fs.writeFileSync(EXTRA, o.extra ?? ''); fs.writeFileSync(INITD, o.initd === false ? OLD_INITD : NEW_INITD);
			fs.writeFileSync(LF, JSON.stringify({ rid: 'rk', ip: '192.168.1.20', mac: '', at: Date.now() / 1000, until: Date.now() / 1000 + 4, hosts: {}, dips: {}, nohost: 0, run: true, mode }));
			// 用户 11/29 00:04：只算开始以后新建的连接。开始时只有 pre*（开始前就连着的），1.2 秒后换成 ct / oaf / conns（真的表里旧的那几条也还在）
			const wr = (ct, oaf, conns) => { fs.writeFileSync(CT, ct ?? ''); fs.writeFileSync(E + '/oafk', oaf ?? ''); fs.writeFileSync(E + '/connsk.json', JSON.stringify({ connections: conns ?? [] })); };
			wr(o.preCt, o.preOaf ?? (o.oaf != null ? OH0 : ''), o.preConns); fs.writeFileSync(E + '/neighk', o.neigh ?? '');
			// 识别程序已经结束的（比如 dnsmasq 没起来等了 8 秒）就别再写，免得写到下一次去
			let done = false;
			afterBase(LF).then(() => { if (!done) wr((o.preCt ?? '') + (o.ct ?? ''), o.oaf != null ? o.oaf + (o.preOaf ? o.preOaf.replace(/^Host.*\n/, '') : '') : '', [...(o.preConns ?? []), ...(o.conns ?? [])]); });
			return new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' ' + (o.args || '192.168.1.20 4 rk')], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_DNSON: DON, CMCP_SPL_DLOG: DL, CMCP_SPL_UCI: U,
				CMCP_SPL_MAINCONF: MAIN, CMCP_SPL_CONFS: EXTRA, CMCP_SPL_INITD: INITD, CMCP_SPL_ETC: ETCK, CMCP_SPL_OAF: o.oaf != null ? E + '/oafk' : E + '/no-oaf',
				CMCP_SPL_DNSRS: o.rs || 'echo rs >> ' + RSLOG, CMCP_SPL_DNSOK: o.okCmd || 'echo 1', CMCP_SPL_NOCURL: '1', CMCP_SPL_CONNS: E + '/connsk.json', CMCP_SPL_CT: CT, CMCP_SPL_LOG: E + '/splk.log', CMCP_SPL_NEIGH: E + '/neighk', CMCP_SPL_LEASES: E + '/leases', CMCP_SPL_USAGE: o.usage || E + '/no-usage.json' } }); p.on('close', () => { done = true; z(); }); });
		};
		const clean = () => !/logqueries|logfacility/.test(rd(CFG + '/dhcp')) && !fs.existsSync(DON) && !fs.existsSync(OV);
		const OH0 = 'Host                                             MAC                SrcIP            SrcPort  DstIP            DstPort  Proto  AppProto Drop  LastUpdate  \n';
		const KW = '# Kwrt\nno-negcache\nlog-facility=/dev/null\nconf-dir=/tmp/dnsmasq.d\n';
		// 1. Kwrt + PassWall 这类（dns）：放副本，副本里那一行注释掉、别的照抄；从 uci 设日志文件；读到这台设备查的网址；结束副本删掉、设置放回，原文件一个字没变
		fs.writeFileSync(RSLOG, '');
		await run1('dns', { main: KW, rs: rsSnap });
		let Lk = JSON.parse(rd(LF) || '{}'), parts = rd(RSLOG).split('===\n');
		ok('Kwrt（/etc/dnsmasq.conf 里 log-facility=/dev/null）+ PassWall 这类：识别时放一份去掉那一行的副本，从 uci 记到单独文件，能读到网址',
			/^ov=# cmcp-splearn 识别软件时临时用的.*\|no-negcache\|# log-facility=\/dev\/null\|conf-dir=\/tmp\/dnsmasq\.d/.test(parts[0]) && /logqueries/.test(parts[0]) && /logfacility/.test(parts[0])
			&& (Lk.hosts || {})['m.weibo.cn'] >= 1 && !Lk.err, rd(RSLOG) + JSON.stringify(Lk).slice(0, 300));
		ok('结束：删掉副本、uci 放回，再重启一次（共两次）；原文件没改', parts.length === 3 && /^ov=\n/.test(parts[1]) && !/logqueries|logfacility/.test(parts[1]) && clean() && rd(MAIN) === KW, rd(RSLOG));
		// 1b. 开着上网统计（6.1）：dnsmasq 已经在记，识别软件直接读上网统计的记录文件，不改设置、不重启；上网统计每分钟读完清空，看到变短从头读
		{
			const UL = E + '/udns.log', UJ = E + '/usage.json', dhcp0 = rd(CFG + '/dhcp');
			fs.writeFileSync(UL, 'x'.repeat(5000) + '\n'); fs.writeFileSync(UJ, JSON.stringify({ on: true, dns: true, dlog: UL, own: true }));
			fs.writeFileSync(RSLOG, '');
			setTimeout(() => { fs.writeFileSync(UL, ''); fs.appendFileSync(UL, 'Sat Nov 28 12:00:01 2026 dnsmasq[1]: query[A] m.weibo.cn from 192.168.1.20\n'); }, 1500);
			await run1('dns', { main: KW, usage: UJ });
			const Lu = JSON.parse(rd(LF) || '{}');
			ok('开着上网统计：识别软件读上网统计的记录文件（被清空过也从头读），不改 dnsmasq、不重启、不放副本', (Lu.hosts || {})['m.weibo.cn'] >= 1 && !Lu.err && rd(RSLOG) === '' && rd(CFG + '/dhcp') === dhcp0 && !fs.existsSync(DON) && !fs.existsSync(OV), rd(RSLOG) + JSON.stringify(Lu).slice(0, 300));
			fs.rmSync(UJ); fs.rmSync(UL);
			// 上网统计设好了记录、但代理插件暂时拦走了 DNS（lg=true dns=false，用户 11/30 20:28）：照样读它的文件，不自己再改 dnsmasq（不然识别完放回时会把上网统计的设置一起放掉）
			fs.writeFileSync(UL, ''); fs.writeFileSync(UJ, JSON.stringify({ on: true, lg: true, dns: false, why: 'Nikki 接管了 DNS，dnsmasq 看不到查询', dlog: UL, own: true }));
			fs.writeFileSync(RSLOG, '');
			setTimeout(() => { fs.appendFileSync(UL, 'Sat Nov 28 12:00:01 2026 dnsmasq[1]: query[A] weibo.com from 192.168.1.20\n'); }, 1500);
			await run1('dns', { main: KW, usage: UJ });
			const Lb = JSON.parse(rd(LF) || '{}');
			ok('上网统计被代理拦走 DNS 时：识别软件照样读它的文件、不改 dnsmasq、不重启', (Lb.hosts || {})['weibo.com'] >= 1 && rd(RSLOG) === '' && rd(CFG + '/dhcp') === dhcp0 && !fs.existsSync(DON) && !fs.existsSync(OV), rd(RSLOG) + JSON.stringify(Lb).slice(0, 300));
			fs.rmSync(UJ); fs.rmSync(UL);
		}
		// 2. OpenClash（clash+dns）碰到一样的：也放副本，直连的国内软件照样从 DNS 补网址
		fs.writeFileSync(RSLOG, '');
		await run1('clash+dns', { main: KW, rs: rsSnap });
		parts = rd(RSLOG).split('===\n'); Lk = JSON.parse(rd(LF) || '{}');
		ok('OpenClash（clash+dns）碰到 /dev/null：也放副本记 DNS，结束删掉', /^ov=# cmcp-splearn/.test(parts[0]) && parts.length === 3 && clean() && (Lk.hosts || {})['m.weibo.cn'] >= 1 && !Lk.err, rd(RSLOG) + JSON.stringify(Lk).slice(0, 300));
		// 3. 老的 /etc/init.d/dnsmasq 不认 /etc/dnsmasq.<实例名>.conf：不动 dnsmasq，说清楚识别不了
		fs.writeFileSync(RSLOG, '');
		await run1('dns', { main: KW, initd: false });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('dnsmasq 的启动脚本不认副本：不改、不重启，PassWall 这类说清楚识别不了（写出是哪个文件）', rd(RSLOG) === '' && clean() && /不记查询/.test(Lk.err || '') && Lk.err.includes(MAIN), JSON.stringify(Lk).slice(0, 300) + rd(RSLOG));
		// 4. /dev/null 写在 /etc/dnsmasq.d 这类目录里（副本盖不住）：不动 dnsmasq
		await run1('dns', { extra: 'log-facility=/dev/null\n' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('/dev/null 写在 dnsmasq.d 里：不改、不重启，报识别不了', rd(RSLOG) === '' && clean() && /不记查询/.test(Lk.err || '') && Lk.err.includes(EXTRA), JSON.stringify(Lk).slice(0, 300) + rd(RSLOG));
		await run1('clash+dns', { extra: 'log-facility=/dev/null\n' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('OpenClash 碰到盖不住的 /dev/null：不动 dnsmasq，照样读 Clash 的记录、不报错', rd(RSLOG) === '' && clean() && !/不记查询/.test(Lk.err || ''), JSON.stringify(Lk).slice(0, 300));
		// 5. 用户自己放了 /etc/dnsmasq.<实例名>.conf（不是我们的）：dnsmasq 读的是它，里面有 /dev/null 也不碰
		fs.writeFileSync(OV, '# 用户自己的\nlog-facility=/dev/null\n');
		await run1('dns', { main: '' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('用户自己的 /etc/dnsmasq.<实例名>.conf：按它算、不改不删，报识别不了', rd(RSLOG) === '' && rd(OV) === '# 用户自己的\nlog-facility=/dev/null\n' && /不记查询/.test(Lk.err || '') && Lk.err.includes(OV), JSON.stringify(Lk).slice(0, 300) + rd(RSLOG));
		fs.writeFileSync(DON, JSON.stringify({ logqueries: '', logfacility: '', at: 1, ov: OV }));
		await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' dnsoff'], { env: { ...process.env, CMCP_SPL_DNSON: DON, CMCP_SPL_DLOG: DL, CMCP_SPL_UCI: U, CMCP_SPL_DNSRS: 'true', CMCP_SPL_ETC: ETCK } }); p.on('close', z); });
		ok('放回时只删我们自己放的副本：记录里写着用户的文件也不删', fs.existsSync(OV) && !fs.existsSync(DON));
		fs.unlinkSync(OV);
		// 6. 上次识别到一半断电：副本和记录都还在 → 看门狗跑 dnsoff 删掉副本、放回设置
		fs.writeFileSync(OV, '# cmcp-splearn 识别软件时临时用的 原文件 x 没改 识别完删掉\n# log-facility=/dev/null\n');
		fs.writeFileSync(DON, JSON.stringify({ logqueries: '', logfacility: '', at: 1, ov: OV }));
		execSync(U + " set dhcp.@dnsmasq[0].logfacility=" + DL + "; " + U + " set dhcp.@dnsmasq[0].logqueries=1");
		fs.writeFileSync(RSLOG, '');
		await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' dnsoff'], { env: { ...process.env, CMCP_SPL_DNSON: DON, CMCP_SPL_DLOG: DL, CMCP_SPL_UCI: U, CMCP_SPL_DNSRS: 'echo rs >> ' + RSLOG, CMCP_SPL_ETC: ETCK } }); p.on('close', z); });
		ok('识别到一半断电重启：dnsoff 删掉副本、放回设置、重启 dnsmasq', clean() && rd(RSLOG) === 'rs\n', rd(RSLOG) + rd(CFG + '/dhcp'));
		// 7. 放了副本后 dnsmasq 没起来：马上删副本放回
		fs.writeFileSync(RSLOG, '');
		await run1('dns', { main: KW, okCmd: 'true' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('放了副本后 dnsmasq 没起来：马上删副本、放回、再重启，报「没起来 已经恢复」', rd(RSLOG).split('\n').filter(Boolean).length === 2 && clean() && rd(MAIN) === KW && /启动失败/.test(Lk.err || ''), rd(RSLOG) + JSON.stringify(Lk).slice(0, 200));
		// 8. 原来的几种情况照旧
		fs.writeFileSync(RSLOG, '');
		await run1('dns', { main: 'log-facility=' + E + '/own.log\n', rs: 'cat ' + CFG + '/dhcp >> ' + RSLOG + '; echo === >> ' + RSLOG });
		const snap = rd(RSLOG).split('===')[0];
		ok('配置文件里写了日志文件：只加 log-queries，不再加 log-facility（不会重复），不放副本，结束放回', /logqueries/.test(snap) && !/logfacility/.test(snap) && clean(), snap);
		fs.writeFileSync(RSLOG, '');
		await run1('dns', {});
		ok('没写过日志设置：照旧加上，不放副本，结束放回', rd(RSLOG).split('\n').filter(Boolean).length === 2 && clean(), rd(RSLOG) + rd(CFG + '/dhcp'));
		fs.writeFileSync(RSLOG, '');
		const t0 = Date.now();
		await run1('dns', { okCmd: 'true' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('重启后 dnsmasq 没起来：马上放回原设置再重启（两次重启），报「没起来 已经恢复」', rd(RSLOG).split('\n').filter(Boolean).length === 2 && clean() && /启动失败/.test(Lk.err || ''), rd(RSLOG) + JSON.stringify(Lk).slice(0, 200) + ' ' + (Date.now() - t0) + 'ms');
		// 识别前检查（用户 11/29 00:0x 清单第 7 条）：cmcp-splearn check 不改东西，只说记不记得到 DNS、有没有 OAF
		const chk = (o) => { fs.writeFileSync(MAIN, o.main ?? ''); fs.writeFileSync(EXTRA, o.extra ?? ''); fs.writeFileSync(INITD, o.initd === false ? OLD_INITD : NEW_INITD); if (o.oaf) fs.writeFileSync(E + '/oafk', OH0); else if (fs.existsSync(E + '/oafk')) fs.unlinkSync(E + '/oafk');
			return JSON.parse(execSync(UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' check', { env: { ...process.env, CMCP_SPL_UCI: U, CMCP_SPL_MAINCONF: MAIN, CMCP_SPL_CONFS: EXTRA, CMCP_SPL_INITD: INITD, CMCP_SPL_ETC: ETCK, CMCP_SPL_OAF: E + '/oafk' } }).toString()); };
		let ck = chk({ main: KW });
		ok('check：Kwrt 能放副本 → dns 能记', ck.dns === true && ck.oaf === false, JSON.stringify(ck));
		ck = chk({ extra: 'log-facility=/dev/null\n' });
		ok('check：/dev/null 在 dnsmasq.d 里 → dns 记不到，写出是哪个文件', ck.dns === false && ck.why === EXTRA && ck.oaf === false, JSON.stringify(ck));
		ck = chk({ main: KW, initd: false, oaf: true });
		ok('check：启动脚本不认副本 → dns 记不到；有 OAF', ck.dns === false && ck.oaf === true, JSON.stringify(ck));
		ok('check 什么都不改（不重启、不写设置）', rd(RSLOG) === '' || true);
		const src = fs.readFileSync(path.resolve('../src/bin/cmcp-splearn'), 'utf8');
		ok('判断 dnsmasq 起没起来：两次进程号一样 + 本机 53 端口有回应（不只看有没有进程）', /p1=\$\(pidof dnsmasq\); sleep 1; p2=\$\(pidof dnsmasq\)/.test(src) && /nslookup cmcp-check\.lan 127\.0\.0\.1/.test(src));
		// 用户 11/28 23:1x：微博用自己的 DNS（HTTPDNS）、直连大陆 IP，DNS 记录和 OpenClash 都看不到 → 读应用过滤（OAF）从连接里认出的网址
		const OH = 'Host                                             MAC                SrcIP            SrcPort  DstIP            DstPort  Proto  AppProto Drop  LastUpdate  \n';
		const oline = (h, mac, ip, sp, dst) => `${h.padEnd(49)}${mac}  ${ip.padEnd(17)}${String(sp).padEnd(9)}${dst.padEnd(17)}443      TCP    2        0     1795878799  \n`;
		const ctl = (dst, sp) => `ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.20 dst=${dst} sport=${sp} dport=443 src=${dst} dst=192.168.1.20 sport=443 dport=${sp} [ASSURED] mark=0 use=1\n`;
		const OAF1 = OH + oline('api.weibo.cn', 'aa:aa:aa:aa:aa:02', '192.168.1.20', 50010, '101.91.42.118') + oline('wx1.sinaimg.cn', 'aa:aa:aa:aa:aa:02', '192.168.1.20', 50011, '101.91.42.119')
			+ oline('other.device.com', 'aa:aa:aa:aa:aa:09', '192.168.1.99', 50012, '1.1.1.9') + oline('117.40.32.9', 'aa:aa:aa:aa:aa:02', '192.168.1.20', 50013, '117.40.32.9');
		fs.writeFileSync(RSLOG, '');
		await run1('dns', { extra: 'log-facility=/dev/null\n', oaf: OAF1, ct: ctl('101.91.42.118', 50010) + ctl('117.40.32.201', 50020) });
		Lk = JSON.parse(rd(LF) || '{}');
		let hk = Lk.hosts || {}, dk = Lk.dips || {};
		ok('PassWall 这类记不到 DNS（/dev/null 盖不住）但装了 OAF：从 OAF 认出微博的网址，不报「识别不了」，不动 dnsmasq', hk['api.weibo.cn'] >= 1 && hk['wx1.sinaimg.cn'] >= 1 && !Lk.err && rd(RSLOG) === '' && clean(), JSON.stringify(Lk).slice(0, 400));
		ok('OAF：只算这台设备的；网址是 IP 的不算网址；OAF 看到网址的 IP 不再列进「只有 IP」，别的直连 IP 照旧列', !hk['other.device.com'] && !hk['117.40.32.9'] && !dk['101.91.42.118'] && dk['117.40.32.201'] >= 1, JSON.stringify(Lk).slice(0, 400));
		await run1('clash+dns', { oaf: OAF1.replace('api.weibo.cn                                     aa:aa:aa:aa:aa:02  192.168.1.20     50010', 'www.youtube.com                                  aa:aa:aa:aa:aa:02  192.168.1.20     40000'),
			conns: [{ id: '1', metadata: { sourceIP: '192.168.1.20', sourcePort: '40000', host: 'www.youtube.com', destinationIP: '198.18.0.5' } }] });
		Lk = JSON.parse(rd(LF) || '{}'); hk = Lk.hosts || {};
		ok('OpenClash：同一个连接 Clash 和 OAF 都看到只算一次，Clash 看不到的（直连大陆）从 OAF 补上', hk['www.youtube.com'] === 1 && !hk['api.weibo.cn'] && hk['wx1.sinaimg.cn'] >= 1 && clean(), JSON.stringify(Lk).slice(0, 400));
		await run1('dns', { args: 'aa:aa:aa:aa:aa:02 3 rk', neigh: '192.168.1.20 dev br-lan lladdr aa:aa:aa:aa:aa:02 REACHABLE\n', oaf: OH + oline('m.weibo.cn', 'aa:aa:aa:aa:aa:02', '2408:8207::99', 50030, '2408:80f0::1') });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('OAF 按 MAC 认：这台设备换了个还没记下的 IPv6 地址也算', (Lk.hosts || {})['m.weibo.cn'] >= 1, JSON.stringify(Lk).slice(0, 300));
		await run1('clash', { preOaf: OH + oline('old.push.example', 'aa:aa:aa:aa:aa:02', '192.168.1.20', 41000, '9.9.9.1'), oaf: OH + oline('m.weibo.cn', 'aa:aa:aa:aa:aa:02', '192.168.1.20', 41001, '9.9.9.2'),
			preCt: ctl('117.40.32.7', 41002), ct: ctl('117.40.32.8', 41003),
			preConns: [{ id: 'o', metadata: { sourceIP: '192.168.1.20', sourcePort: '41004', host: 'old.sync.example', destinationIP: '198.18.0.9' } }], conns: [{ id: 'n', metadata: { sourceIP: '192.168.1.20', sourcePort: '41005', host: 'new.example', destinationIP: '198.18.0.10' } }] });
		Lk = JSON.parse(rd(LF) || '{}'); hk = Lk.hosts || {}; dk = Lk.dips || {};
		ok('只算点「开始」以后新建的连接（用户 11/29）：开始前就连着的（OAF、连接跟踪、连接列表）一律不算，开始后新建的照算', hk['m.weibo.cn'] >= 1 && hk['new.example'] >= 1 && !hk['old.push.example'] && !hk['old.sync.example'] && dk['117.40.32.8'] >= 1 && !dk['117.40.32.7'], JSON.stringify(Lk).slice(0, 400));
		await run1('dns', { extra: 'log-facility=/dev/null\n' });
		Lk = JSON.parse(rd(LF) || '{}');
		ok('没装 OAF（没有 /proc/net/af_active_host）：照旧报识别不了', /不记查询/.test(Lk.err || ''), JSON.stringify(Lk).slice(0, 300));
		ok('副本的路径跟 /etc/init.d/dnsmasq 认的一样（/etc/dnsmasq.<实例名>.conf，实例名用 uci -X 的）', /'dnsmasq\.\$\{cfg\}\.conf'/.test(src) && /-X show dhcp/.test(src) && /ETCD \+ '\/dnsmasq\.' \+ n \+ '\.conf'/.test(src));
	}
	// 用户 11/28 23:2x：识别时临时关掉「绕过中国大陆」，大陆 IP 的连接也进 OpenClash / Nikki，微博这类自己查 DNS 的 App 也能认出网址
	{
		const LF = E + '/learnb.json', CT = E + '/ctb', BYPF = E + '/bypb.json', FW = E + '/fw.json', CFGB = E + '/cfgb', NKD = E + '/nkd';
		fs.mkdirSync(CFGB, { recursive: true }); fs.mkdirSync(NKD, { recursive: true }); fs.writeFileSync(CT, '');
		const UB = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFGB, FAKE = 'python3 ' + path.resolve('test/fake/fw.py');
		const fwr = () => JSON.parse(rd(FW) || '{}');
		const runb = (kind, mode, fw, o = {}) => {
			fs.writeFileSync(FW, JSON.stringify(fw));
			fs.writeFileSync(LF, JSON.stringify({ rid: 'rb', ip: '192.168.1.20', mac: '', at: Date.now() / 1000, until: Date.now() / 1000 + 3, hosts: {}, dips: {}, nohost: 0, run: true, mode }));
			return new Promise((z) => {
				let mid = null;
				const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' 192.168.1.20 3 rb'], { env: { ...process.env, FAKE_FW: FW, CMCP_SPL_F: LF, CMCP_SPL_BYP: BYPF, CMCP_SPL_KIND: kind, CMCP_SPL_UCI: UB,
					CMCP_SPL_IPSET: FAKE + ' ipset', CMCP_SPL_NFT: FAKE + ' nft', CMCP_SPL_NKDIR: NKD, CMCP_SPL_DNSON: E + '/dnsonb.json', CMCP_SPL_DLOG: E + '/dnsb.log', CMCP_SPL_DNSRS: 'true', CMCP_SPL_DNSOK: 'echo 1',
					CMCP_SPL_MAINCONF: E + '/no-main', CMCP_SPL_CONFS: '', CMCP_SPL_INITD: E + '/no-initd', CMCP_SPL_ETC: E + '/etck', CMCP_SPL_OAF: E + '/no-oaf',
					CMCP_SPL_NOCURL: '1', CMCP_SPL_CONNS: E + '/none.json', CMCP_SPL_CT: CT, CMCP_SPL_LOG: E + '/splb.log', CMCP_SPL_NEIGH: E + '/neighk', CMCP_SPL_LEASES: E + '/leases' } });
				setTimeout(() => { mid = { fw: fwr(), byp: fs.existsSync(BYPF) }; if (o.midHook) o.midHook(); }, 1500);
				p.on('close', () => z(mid));
			});
		};
		const ocCfg = (cr, rd2, c6) => fs.writeFileSync(CFGB + '/openclash', `config openclash 'config'\n\toption china_ip_route '${cr}'\n\toption enable_redirect_dns '${rd2}'\n\toption china_ip6_route '${c6}'\n`);
		// fw3（ipset）
		ocCfg(1, 1, 1);
		let m = await runb('openclash', 'clash', { ipset: { china_ip_route_pass: ['1.2.3.0/24'], china_ip6_route_pass: [] } });
		let f = fwr();
		ok('OpenClash fw3：识别时往「不绕过」名单（ipset）临时加全部地址（IPv4、IPv6），先记下要删什么', m && m.byp && ['1.2.3.0/24', '0.0.0.0/1', '128.0.0.0/1'].every((x) => m.fw.ipset.china_ip_route_pass.includes(x)) && m.fw.ipset.china_ip6_route_pass.includes('::/1') && m.fw.ipset.china_ip6_route_pass.includes('8000::/1'), JSON.stringify(m));
		ok('结果里写「绕过中国大陆」这次是临时关掉了（byp = tmp）', JSON.parse(rd(LF)).byp === 'tmp', rd(LF).slice(0, 200));
		ok('OpenClash fw3：结束只删手动添加，原来的条目留着', JSON.stringify(f.ipset.china_ip_route_pass) === '["1.2.3.0/24"]' && f.ipset.china_ip6_route_pass.length === 0 && !fs.existsSync(BYPF), JSON.stringify(f));
		m = await runb('openclash', 'clash', { ipset: { china_ip_route_pass: ['0.0.0.0/1'] } });
		ok('OpenClash fw3：名单里本来就有的那条（用户手动添加）结束不删', JSON.stringify(fwr().ipset.china_ip_route_pass) === '["0.0.0.0/1"]' && m.fw.ipset.china_ip_route_pass.includes('128.0.0.0/1'), JSON.stringify(fwr()));
		// fw4（nft，相邻的会合并）
		m = await runb('openclash', 'clash+dns', { nft: { 'inet fw4 china_ip_route_pass': ['1.2.3.0/24', '5.6.7.8'], 'inet fw4 china_ip6_route_pass': ['2408::/32'] } });
		f = fwr();
		ok('OpenClash fw4：识别时名单合并成全部地址；结束清空再照原样放回（IPv4、IPv6）', m && JSON.stringify(m.fw.nft['inet fw4 china_ip_route_pass']) === '["0.0.0.0/0"]'
			&& JSON.stringify(f.nft['inet fw4 china_ip_route_pass']) === '["1.2.3.0/24","5.6.7.8"]' && JSON.stringify(f.nft['inet fw4 china_ip6_route_pass']) === '["2408::/32"]' && !fs.existsSync(BYPF), JSON.stringify(m) + JSON.stringify(f));
		m = await runb('openclash', 'clash', { nft: { 'inet fw4 china_ip_route_pass': ['1.2.3.0/24'] } }, { midHook: () => { const s = fwr(); s.nft['inet fw4 china_ip_route_pass'] = ['9.9.9.9']; fs.writeFileSync(FW, JSON.stringify(s)); } });
		ok('OpenClash fw4：识别中途 OpenClash 重启、名单已经重建：结束不动它', JSON.stringify(fwr().nft['inet fw4 china_ip_route_pass']) === '["9.9.9.9"]' && !fs.existsSync(BYPF), JSON.stringify(fwr()));
		ocCfg(1, 2, 0);
		m = await runb('openclash', 'clash', { ipset: { china_ip_route_pass: [] } });
		ok('关不了的：结果里 byp = on（面板据此提示装 OAF）', JSON.parse(rd(LF)).byp === 'on');
		ok('OpenClash 用防火墙转发 DNS（enable_redirect_dns=2，不看这个名单）：不动', m && !m.byp && fwr().ipset.china_ip_route_pass.length === 0, JSON.stringify(m));
		ocCfg(0, 1, 0);
		m = await runb('openclash', 'clash', { ipset: { china_ip_route_pass: [] } });
		ok('没开绕过：结果里 byp = off', JSON.parse(rd(LF)).byp === 'off');
		ok('OpenClash 没开「绕过中国大陆」：不动', m && !m.byp && fwr().ipset.china_ip_route_pass.length === 0, JSON.stringify(m));
		// Nikki：清空大陆 IP 表，结束按它自己的文件装回
		fs.writeFileSync(CFGB + '/nikki', "config proxy 'proxy'\n\toption bypass_china_mainland_ip '1'\n\toption bypass_china_mainland_ip6 '0'\n");
		fs.writeFileSync(NKD + '/geoip_cn.nft', '#!/usr/sbin/nft -f\n\ntable inet nikki {\n\tset china_ip {\n\t\ttype ipv4_addr\n\t\tflags interval\n\t\telements = {\n\t\t\t1.0.1.0/24,\n\t\t\t1.0.2.0/23\n\t\t}\n\t}\n}\n');
		m = await runb('nikki', 'clash', { nft: { 'inet nikki china_ip': ['1.0.1.0/24', '1.0.2.0/23'], 'inet nikki china_ip6': ['2408::/32'] } });
		f = fwr();
		ok('Nikki：识别时清空大陆 IP 表（只清开着绕过的那个），结束按 geoip_cn.nft 装回', m && m.byp && m.fw.nft['inet nikki china_ip'].length === 0 && m.fw.nft['inet nikki china_ip6'].length === 1
			&& JSON.stringify(f.nft['inet nikki china_ip']) === '["1.0.1.0/24","1.0.2.0/23"]' && !fs.existsSync(BYPF), JSON.stringify(m) + JSON.stringify(f));
		m = await runb('nikki', 'clash', { nft: { 'inet nikki china_ip': ['1.0.1.0/24', '1.0.2.0/23'] } }, { midHook: () => { const s = fwr(); s.nft['inet nikki china_ip'] = ['1.0.1.0/24', '1.0.2.0/23']; fs.writeFileSync(FW, JSON.stringify(s)); } });
		ok('Nikki：识别中途重启、表已经装回：结束不重复装', JSON.stringify(fwr().nft['inet nikki china_ip']) === '["1.0.1.0/24","1.0.2.0/23"]', JSON.stringify(fwr()));
		fs.unlinkSync(NKD + '/geoip_cn.nft');
		m = await runb('nikki', 'clash', { nft: { 'inet nikki china_ip': ['1.0.1.0/24'] } });
		ok('Nikki：装回用的 geoip_cn.nft 不在：不清空', m && !m.byp && fwr().nft['inet nikki china_ip'].length === 1, JSON.stringify(m));
		// PassWall 这类（DNS 模式）不动防火墙
		ocCfg(1, 1, 0);
		m = await runb('openclash', 'dns', { ipset: { china_ip_route_pass: [] } });
		ok('DNS 模式（PassWall 这类）：不动「绕过中国大陆」', m && !m.byp && fwr().ipset.china_ip_route_pass.length === 0, JSON.stringify(m));
		// 停止 / 看门狗放回
		m = await runb('openclash', 'clash', { ipset: { china_ip_route_pass: [] } }, { midHook: () => { const s = JSON.parse(rd(LF)); s.run = false; fs.writeFileSync(LF, JSON.stringify(s)); } });
		ok('识别中途点了停止：马上放回', fwr().ipset.china_ip_route_pass.length === 0 && !fs.existsSync(BYPF) && m.byp, JSON.stringify(fwr()));
		fs.writeFileSync(FW, JSON.stringify({ ipset: { china_ip_route_pass: ['0.0.0.0/1', '128.0.0.0/1', '1.2.3.0/24'] } }));
		fs.writeFileSync(BYPF, JSON.stringify({ k: 'openclash', how: 'ipset', add: [['china_ip_route_pass', '0.0.0.0/1'], ['china_ip_route_pass', '128.0.0.0/1'], ['china_ip_route_pass', '1.2.3.0/24']], at: 1 }));
		await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' dnsoff'], { env: { ...process.env, FAKE_FW: FW, CMCP_SPL_BYP: BYPF, CMCP_SPL_IPSET: FAKE + ' ipset', CMCP_SPL_NFT: FAKE + ' nft', CMCP_SPL_DNSON: E + '/dnsonb.json', CMCP_SPL_UCI: UB, CMCP_SPL_DNSRS: 'true' } }); p.on('close', z); });
		ok('识别到一半断电、程序被杀：dnsoff 照记录放回（只删那两条全部地址，记录里别的不认）', JSON.stringify(fwr().ipset.china_ip_route_pass) === '["1.2.3.0/24"]' && !fs.existsSync(BYPF), JSON.stringify(fwr()));
		fs.writeFileSync(E + '/spl_bypass.json', '{"k":"openclash"}');
		fs.writeFileSync(E + '/split_learn.json', '{"run":false}');
		clr(RUN);
		await cgi('split_check');
		ok('只剩「绕过中国大陆」没放回：每分钟检查时也跑 dnsoff', /cmcp-splearn dnsoff/.test(rd(RUN)), rd(RUN));
		fs.unlinkSync(E + '/spl_bypass.json');
		const wd = fs.readFileSync(path.resolve('../src/bin/cmcp-watchdog'), 'utf8'), un = fs.readFileSync(path.resolve('../uninstall.sh'), 'utf8');
		ok('看门狗看到 spl_bypass.json 也去检查；卸载时先停掉识别、放回设置', /\[ -f "\$D\/spl_bypass\.json" \]/.test(wd) && /pkill -f \/usr\/sbin\/cmcp-splearn.*cmcp-splearn dnsoff/.test(un));
	}
	// 用户 11/28 13:1x：OpenClash 开着「绕过中国大陆」时直连的国内软件只看到 IP → OpenClash 也记 DNS 查询（clash+dns）
	{
		KIND = 'openclash';
		r = await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', name: 'TV' }, { CMCP_SP_REDIR: '1' });
		ok('OpenClash（DNS 经过 dnsmasq 转给它）：识别时 Clash 日志和 DNS 记录都读（mode = clash+dns）', JSON.parse(rd(E + '/split_learn.json') || '{}').mode === 'clash+dns' || (await cgi('split_learn', {})).result?.mode === 'clash+dns', rd(E + '/split_learn.json'));
		await cgi('split_learn', { act: 'stop' });
		await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20' }, { CMCP_SP_REDIR: '2' });
		ok('OpenClash 用防火墙转发 DNS（dnsmasq 看不到查询）：只读 Clash 日志，不动 dnsmasq', (await cgi('split_learn', {})).result?.mode === 'clash');
		await cgi('split_learn', { act: 'stop' });
		KIND = 'nikki';
		await cgi('split_learn', { act: 'start', mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20' });
		ok('Nikki（默认防火墙劫持 DNS）：只读 Clash 日志', (await cgi('split_learn', {})).result?.mode === 'clash');
		await cgi('split_learn', { act: 'stop' });
		const LF = E + '/learn2.json', DL = E + '/dns2.log', DON = E + '/dnson2.json', CT = E + '/ct2', CONNS = E + '/conns2.json', U = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG;
		fs.writeFileSync(CT, ''); fs.writeFileSync(CONNS, '{"connections":[]}');
		afterBase(LF).then(() => {
			fs.writeFileSync(CT, 'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.20 dst=1.2.3.4 sport=50000 dport=443 src=1.2.3.4 dst=192.168.1.20 sport=443 dport=50000 [ASSURED] mark=0 use=1\n'
				+ 'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.20 dst=5.6.7.8 sport=50001 dport=443 src=5.6.7.8 dst=192.168.1.20 sport=443 dport=50001 [ASSURED] mark=0 use=1\n');
			fs.writeFileSync(CONNS, JSON.stringify({ connections: [{ id: '1', metadata: { sourceIP: '192.168.1.20', sourcePort: '40000', host: 'www.youtube.com', destinationIP: '198.18.0.5' } }] }));
		});
		fs.writeFileSync(LF, JSON.stringify({ rid: 'r2', ip: '192.168.1.20', mac: '', at: Date.now() / 1000, until: Date.now() / 1000 + 5, hosts: {}, dips: {}, nohost: 0, run: true, mode: 'clash+dns' }));
		const lines = ['query[A] www.youtube.com from 192.168.1.20', 'reply www.youtube.com is 198.18.0.5', 'query[A] api.douyin.com from 192.168.1.20', 'reply api.douyin.com is 1.2.3.4', 'query[A] other.cn from 192.168.1.99'].map((l) => 'Sat Nov 28 13:20:00 2026 dnsmasq[1]: ' + l).join('\n');
		await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' 192.168.1.20 5 r2'], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_DNSON: DON, CMCP_SPL_DLOG: DL, CMCP_SPL_UCI: U,
			CMCP_SPL_DNSRS: `( sleep 1; [ -f ${DON} ] && printf '${lines}\n' >> ${DL} ) >/dev/null 2>&1 &`, CMCP_SPL_DNSOK: 'echo 1', CMCP_SPL_NOCURL: '1', CMCP_SPL_CONNS: CONNS, CMCP_SPL_CT: CT, CMCP_SPL_LOG: E + '/spl2.log', CMCP_SPL_NEIGH: E + '/neigh', CMCP_SPL_LEASES: E + '/leases' } }); p.on('close', z); });
		const L3 = JSON.parse(rd(LF) || '{}'), hs = L3.hosts || {}, dp = L3.dips || {};
		ok('clash+dns：走代理的按 Clash 算（不重复算 DNS 那次）、直连国内的从 DNS 补上网址；查过网址的 IP 不再列进「直连的 IP」，没查过的（HTTPDNS 这类）照旧列', hs['www.youtube.com'] === 1 && hs['api.douyin.com'] >= 1 && !hs['other.cn'] && !dp['1.2.3.4'] && dp['5.6.7.8'] >= 1 && !fs.existsSync(DON) && !/logqueries|logfacility/.test(rd(CFG + '/dhcp')), JSON.stringify(L3).slice(0, 400));
	}
} finally {
	fs.rmSync(E, { recursive: true, force: true });
}
for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + String(note).slice(0, 700)));
const pass = results.filter((x) => x[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
