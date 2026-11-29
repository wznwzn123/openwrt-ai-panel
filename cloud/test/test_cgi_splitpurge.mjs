// 卸载时清掉分流写进插件的东西（用户 11/29 定：只删面板加的；删完先问一次要不要重启插件，回车默认不重启；固定 IP 普通卸载留着、--purge 才删）
// uninstall.sh 用 CMCP_CLI=split_purge 直接运行接口程序（42-split.uc 的 sp_purge）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_splitpurge.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpspg-')), CFG = E + '/config', SB = E + '/sbin', R = E + '/root', RP = E + '/rp', OC = E + '/oc';
for (const d of [CFG, SB, RP, OC, R + '/etc/homeproxy/resources', R + '/etc/ssrplus', R + '/usr/share/passwall/rules', E + '/split_bak/passwall']) fs.mkdirSync(d, { recursive: true });
const rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const B0 = '# [cmcp-split] 路由器面板「分流」加的：开着绕过中国大陆时选了代理的软件和网站，不要改这一段', B1 = '# [cmcp-split] 到这里';
const MARK = '# [cmcp-split]';
// OpenClash：自定义规则（你自己的一行 + 分流的规则和规则集声明）、规则集文件、「不绕过」名单
const CUSTOM = OC + '/openclash_custom_rules.list', PASS = OC + '/x_chnroute_pass.list', PASS6 = OC + '/x_chnroute6_pass.list';
const CUST0 = `rule-providers:
  cmcp_sp_a0: ${MARK}
    type: file
    behavior: classical
    path: ./rule_provider/cmcp_sp_a0.yaml
  mine:
    type: http
    behavior: domain
rules:
- DOMAIN-SUFFIX,mine.com,DIRECT
- RULE-SET,cmcp_sp_a0,🇯🇵 日本 01 ${MARK}
- MATCH,Proxy
`;
fs.writeFileSync(CUSTOM, CUST0);
fs.writeFileSync(RP + '/cmcp_sp_a0.yaml', 'payload: []\n');
fs.writeFileSync(RP + '/mine.yaml', 'payload: []\n');
fs.writeFileSync(PASS, `my.com\n${B0}\nopenai.com\nchatgpt.com\n${B1}\n`);
fs.writeFileSync(PASS6, `${B0}\nopenai.com\n`); // 结尾那行没了（被改过）：只删注释和记着的网址
// Nikki
fs.writeFileSync(CFG + '/nikki', "config mixin 'mixin'\n\toption rule '1'\n\nconfig rule 'mine'\n\toption type 'DOMAIN'\n\toption matcher 'a.com'\n\toption node 'DIRECT'\n\nconfig rule 'cmcp_sp_0'\n\toption type 'DOMAIN-SUFFIX'\n\toption matcher 'openai.com'\n\toption node 'Proxy'\n");
// PassWall：面板建的分流节点是主节点（默认节点 n1 = 换之前用的）
fs.writeFileSync(CFG + '/passwall', `config global
	option enabled '1'
	option node 'cmcp_shunt'
	option flush_set '0'

config nodes 'n1'
	option remarks '香港 01'
	option type 'Xray'
	option protocol 'vless'

config nodes 'cmcp_shunt'
	option remarks '分流（路由器面板）'
	option type 'Xray'
	option protocol '_shunt'
	option default_node 'n1'
	option cmcp_sp_0 '_direct'

config shunt_rules 'cmcp_sp_0'
	option remarks 'cmcp_sp_0'
	option source '192.168.1.20'

config shunt_rules 'Proxy'
	option remarks 'Proxy'
	option domain_list 'geosite:google'
`);
fs.writeFileSync(R + '/usr/share/passwall/rules/proxy_host', `mine.org\n${B0}\nopenai.com\n${B1}\n`);
// PassWall 2：你自己的分流节点是主节点，里面多了面板的选项
fs.writeFileSync(CFG + '/passwall2', `config global
	option node 'shunt1'

config nodes 'shunt1'
	option remarks '我的分流'
	option type 'Xray'
	option protocol '_shunt'
	option default_node 'n1'
	option Proxy '_default'
	option cmcp_sp_0 'n1'

config nodes 'n1'
	option remarks '香港 01'
	option type 'Xray'
	option protocol 'vless'

config shunt_rules 'cmcp_sp_0'
	option remarks 'cmcp_sp_0'
	option domain_list 'domain:openai.com'

config shunt_rules 'Proxy'
	option remarks 'Proxy'
`);
// HomeProxy：面板的路由规则、路由节点（一个被你设成默认出站：留着）、访问控制列表、网址列表
fs.writeFileSync(CFG + '/homeproxy', `config homeproxy 'config'
	option routing_mode 'custom'

config homeproxy 'routing'
	option default_outbound 'cmcp_rn_nd3'

config homeproxy 'control'
	option lan_proxy_mode 'except_listed'
	list lan_direct_mac_addrs 'aa:aa:aa:aa:aa:01'
	list lan_direct_mac_addrs 'bb:bb:bb:bb:bb:bb'

config node 'nd2'
	option label '日本 02'

config node 'nd3'
	option label '美国 03'

config routing_node 'cmcp_rn_nd2'
	option label '分流 日本 02'
	option node 'nd2'

config routing_node 'cmcp_rn_nd3'
	option label '分流 美国 03'
	option node 'nd3'

config routing_rule 'cmcp_sp_0'
	option outbound 'cmcp_rn_nd2'

config routing_rule 'mine'
	option outbound 'direct-out'
`);
fs.writeFileSync(R + '/etc/homeproxy/resources/direct_list.txt', 'mine.cn\nbilibili.com\n');
// SSR Plus+
fs.writeFileSync(CFG + '/shadowsocksr', "config global\n\toption global_server 's1'\n\nconfig access_control\n\tlist lan_bp_ips '192.168.1.20'\n\tlist lan_bp_ips '192.168.1.99'\n");
fs.writeFileSync(R + '/etc/ssrplus/white.list', 'mine.cn\nbilibili.com\n');
// DHCP：面板给设备加的固定 IP + 你自己的
fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n\nconfig host 'cmcp_sp_aaaaaaaaaa01'\n\toption mac 'aa:aa:aa:aa:aa:01'\n\toption ip '192.168.1.20'\n\toption cmcp_split '1'\n\nconfig host 'tv'\n\toption mac 'cc:cc:cc:cc:cc:cc'\n\toption ip '192.168.1.30'\n");
// 面板记着加过什么
fs.writeFileSync(E + '/split_px.json', JSON.stringify({ blk: { [PASS]: ['openai.com', 'chatgpt.com'], [PASS6]: ['openai.com'], pw_proxy_host: ['openai.com'] }, homeproxy: { lan_direct_mac_addrs: ['aa:aa:aa:aa:aa:01'], dl: ['bilibili.com'], mode0: 'disabled' }, shadowsocksr: { lan_bp_ips: ['192.168.1.20'], wl: ['bilibili.com'] } }));
fs.writeFileSync(E + '/split_bak/passwall/cfg', 'x');
fs.writeFileSync(E + '/split.json', JSON.stringify({ dev: {}, app: { chatgpt: 'DIRECT' }, geo: {}, site: {}, capp: {}, pending: true }));
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30), uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$*" >> ${E}/notified\n`, { mode: 0o755 });
const RUN = E + '/run.log';
const env = (x) => ({ ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_SP_RUN: RUN, CMCP_SP_PXDIR: R, CMCP_SP_DIR: RP, CMCP_SP_CUSTOM: CUSTOM, CMCP_SP_OCPASS: PASS, CMCP_SP_PROXIES: E + '/none.json', ...x });
const cli = (x = {}) => new Promise((z) => {
	const e = env({ CMCP_CLI: 'split_purge', CMCP_SP_KIND: 'none', ...x }); delete e.REQUEST_METHOD;
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: e });
	let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', () => { let j = null; try { j = JSON.parse(out.trim().split('\n').pop()); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end();
});
const cgi = (method, params, x = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: env({ PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), ...x }) });
	let out = ''; p.stdout.on('data', (d) => (out += d)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
try {
	// 网页请求带不进 CMCP_CLI：照常要登录地址，不会去清
	{
		const body = '{}';
		const r = await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: env({ CMCP_CLI: 'split_purge', REQUEST_METHOD: 'POST', PATH_INFO: '/x', CONTENT_LENGTH: '2' }) }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => z(o)); p.stdin.end(body); });
		ok('经过网页服务（有 REQUEST_METHOD）时不认 CMCP_CLI：不清', !/"done"/.test(r) && rd(CUSTOM) === CUST0, r.slice(0, 200));
	}
	let r = await cli({ CMCP_SP_RUNNING: 'openclash passwall homeproxy' });
	ok('清完：返回清了哪些插件', JSON.stringify(r.done) === JSON.stringify(['OpenClash', 'Nikki', 'PassWall', 'PassWall 2', 'HomeProxy', 'SSR Plus+']), JSON.stringify(r));
	ok('要重启的只有改过、现在在跑的（回车默认不重启由卸载脚本问）', JSON.stringify(r.restart) === JSON.stringify(['openclash', 'passwall', 'homeproxy']) && r.rname === 'OpenClash、PassWall、HomeProxy', JSON.stringify(r));
	const cu = rd(CUSTOM);
	ok('OpenClash 自定义规则：分流的规则和规则集声明删掉，你自己的、MATCH 都在', !cu.includes(MARK) && !/cmcp_sp_|type: file|behavior: classical/.test(cu) && cu.includes('DOMAIN-SUFFIX,mine.com,DIRECT') && cu.includes('MATCH,Proxy') && cu.includes('  mine:\n    type: http'), cu);
	ok('规则集文件：面板的删掉，你的留着', !fs.existsSync(RP + '/cmcp_sp_a0.yaml') && fs.existsSync(RP + '/mine.yaml'));
	ok('「不绕过」名单：面板那一段删掉，你自己的留着', rd(PASS) === 'my.com\n', rd(PASS));
	ok('结尾那行被删了的名单：只删注释和面板记着的网址，不往后删', rd(PASS6) === '', rd(PASS6));
	const nk = rd(CFG + '/nikki');
	ok('Nikki：cmcp_sp_* 规则删掉，你的规则和 mixin 留着', !/cmcp_sp_/.test(nk) && /config rule 'mine'/.test(nk) && /option rule '1'/.test(nk), nk);
	const pw = rd(CFG + '/passwall');
	ok('PassWall：面板建的分流节点删掉，主节点换回换之前用的（默认节点 n1）', !/cmcp_shunt/.test(pw) && /option node 'n1'/.test(pw), pw);
	ok('PassWall：面板的分流规则删掉，你的留着，清一下 IP 集合', !/shunt_rules 'cmcp_sp_0'/.test(pw) && /shunt_rules 'Proxy'/.test(pw) && /flush_set '1'/.test(pw), pw);
	ok('PassWall 代理列表：面板那一段删掉', rd(R + '/usr/share/passwall/rules/proxy_host') === 'mine.org\n', rd(R + '/usr/share/passwall/rules/proxy_host'));
	const pw2 = rd(CFG + '/passwall2');
	ok('PassWall 2：你自己的分流节点留着，只删里面面板的选项和面板的规则', /nodes 'shunt1'/.test(pw2) && /option Proxy '_default'/.test(pw2) && !/cmcp_sp_/.test(pw2) && /option node 'shunt1'/.test(pw2), pw2);
	const hp = rd(CFG + '/homeproxy');
	ok('HomeProxy：面板的路由规则、没人用的路由节点删掉；你设成默认出站的路由节点留着', !/routing_rule 'cmcp_sp_0'/.test(hp) && !/cmcp_rn_nd2/.test(hp) && /routing_node 'cmcp_rn_nd3'/.test(hp) && /routing_rule 'mine'/.test(hp), hp);
	ok('HomeProxy：留着的说一声', (r.kept || []).some((x) => /HomeProxy 的路由节点「分流 美国 03」在别处用着/.test(x)), JSON.stringify(r.kept));
	ok('HomeProxy 访问控制：只删面板加的设备；还有你自己的直连设备，代理模式不改回', /lan_direct_mac_addrs 'bb:bb:bb:bb:bb:bb'/.test(hp) && !/aa:aa:aa:aa:aa:01/.test(hp) && /lan_proxy_mode 'except_listed'/.test(hp), hp);
	ok('HomeProxy 直连网址列表：只删面板加的', rd(R + '/etc/homeproxy/resources/direct_list.txt') === 'mine.cn\n');
	const ssr = rd(CFG + '/shadowsocksr');
	ok('SSR Plus+：访问控制、白名单只删面板加的', !/192\.168\.1\.20/.test(ssr) && /192\.168\.1\.99/.test(ssr) && rd(R + '/etc/ssrplus/white.list') === 'mine.cn\n', ssr);
	ok('普通卸载：固定 IP 留着（重装后分流还对得上设备）', /cmcp_split '1'/.test(rd(CFG + '/dhcp')));
	ok('面板记的「加过什么」、改之前的备份删掉（不然插件起不来时会把面板的规则放回去）', !fs.existsSync(E + '/split_px.json') && !fs.existsSync(E + '/split_bak'));
	ok('分流设置留着，标记重装后要写回去', JSON.parse(rd(E + '/split.json')).app.chatgpt === 'DIRECT' && !JSON.parse(rd(E + '/split.json')).pending && fs.existsSync(E + '/split.purged'));
	// 再跑一次：没有可清的
	r = await cli({ CMCP_SP_RUNNING: 'openclash passwall homeproxy' });
	ok('再跑一次：什么都不改、不用重启', r.done?.length === 0 && r.restart?.length === 0, JSON.stringify(r));
	// 重装以后：看门狗的 split_check 看到 split.purged，按设置写回去、标「还没生效」
	r = await cgi('split_check', {}, { CMCP_SP_KIND: 'openclash' });
	ok('重装后：分流规则写回 OpenClash，标「还没生效」，标记删掉', rd(CUSTOM).includes('RULE-SET,cmcp_sp_a0,DIRECT ' + MARK) && JSON.parse(rd(E + '/split.json')).pending === true && !fs.existsSync(E + '/split.purged'), rd(CUSTOM) + JSON.stringify(r));
	// --purge：连固定 IP 一起删（只删面板加的）
	r = await cli({ CMCP_PURGE: '1', CMCP_SP_RUNNING: '' });
	const dh = rd(CFG + '/dhcp');
	ok('--purge：面板加的固定 IP 删掉，你自己的留着，dnsmasq 重新读设置', !/cmcp_split/.test(dh) && /host 'tv'/.test(dh) && /dnsmasq reload/.test(rd(RUN)) && r.pin === 1, dh);
	ok('--purge：不留重装标记', !fs.existsSync(E + '/split.purged'));
	// 老版 PassWall：主节点是 tcp_node，udp_node 也指着面板的分流节点 → 留着（不然 UDP 指着不存在的节点）
	fs.writeFileSync(CFG + '/passwall', "config global\n\toption tcp_node 'cmcp_shunt'\n\toption udp_node 'cmcp_shunt'\n\nconfig nodes 'n1'\n\toption remarks '香港 01'\n\toption protocol 'vless'\n\nconfig nodes 'cmcp_shunt'\n\toption remarks '分流（路由器面板）'\n\toption protocol '_shunt'\n\toption default_node 'n1'\n\toption cmcp_sp_0 '_direct'\n\nconfig shunt_rules 'cmcp_sp_0'\n\toption remarks 'cmcp_sp_0'\n");
	fs.writeFileSync(E + '/split.json', '{}');
	r = await cli({ CMCP_SP_RUNNING: '' });
	const pwo = rd(CFG + '/passwall');
	ok('老版 PassWall：UDP 也指着面板的分流节点就留着它（只删里面面板的规则），说一声', /nodes 'cmcp_shunt'/.test(pwo) && /tcp_node 'cmcp_shunt'/.test(pwo) && !/cmcp_sp_0/.test(pwo) && (r.kept || []).some((k) => /PassWall 的「分流（路由器面板）」节点在别处用着/.test(k)), pwo + JSON.stringify(r));
	// 你在面板建的分流节点里加了自己的规则 → 留着
	fs.writeFileSync(CFG + '/passwall', "config global\n\toption node 'cmcp_shunt'\n\nconfig nodes 'n1'\n\toption remarks '香港 01'\n\toption protocol 'vless'\n\nconfig nodes 'cmcp_shunt'\n\toption protocol '_shunt'\n\toption default_node 'n1'\n\toption Proxy 'n1'\n\nconfig shunt_rules 'Proxy'\n\toption remarks 'Proxy'\n");
	fs.writeFileSync(E + '/split.json', '{}');
	r = await cli({ CMCP_SP_RUNNING: '' });
	ok('面板建的分流节点里有你自己加的规则：留着，主节点不换，说一声', /nodes 'cmcp_shunt'/.test(rd(CFG + '/passwall')) && /option node 'cmcp_shunt'/.test(rd(CFG + '/passwall')) && (r.kept || []).some((k) => /里有你自己加的规则/.test(k)), JSON.stringify(r));
	// 卸载脚本：开头（服务停之前、文件删之前）清；在终端里才问要不要重启，回车默认不重启；插件名只认那六个
	const un = fs.readFileSync(path.resolve('../uninstall.sh'), 'utf8');
	const iPurge = un.indexOf('CMCP_CLI=split_purge'), iStop = un.indexOf('for s in cmcp-watchdog claude-mcp'), iRm = un.indexOf('rm -rf /usr/share/ucode/cmcp /www-claude-mcp');
	ok('卸载脚本：停服务、删文件之前先清分流写进插件的', iPurge > 0 && iPurge < iStop && iPurge < iRm);
	ok('卸载脚本：终端里才问重启，回车默认不重启，插件名只认那六个', /\[ -t 0 \]/.test(un) && /\[y\/N\]/.test(un) && /openclash\|nikki\|passwall\|passwall2\|homeproxy\|shadowsocksr\)/.test(un));
	ok('卸载脚本语法没错', (() => { try { execSync('sh -n ' + JSON.stringify(path.resolve('../uninstall.sh'))); return true; } catch (e) { return false; } })());
} finally {
	try { fs.rmSync(E, { recursive: true, force: true }); } catch (e) {}
}
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + String(note).slice(0, 600))); if (!c) fail++; }
console.log(`\n通过 ${results.length - fail}/${results.length}`);
process.exit(fail ? 1 : 0);
