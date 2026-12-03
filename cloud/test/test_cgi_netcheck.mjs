// 概览的网络检测共用一份（6.2 第 2 项，用户 12/03）：netcheck 马上回上次的结果，过期的后台只跑一份；换节点作废；重新检测；超时；
// 以及三个检测的临时目录每次单独一个（以前两台手机同时测会互相删掉对方的结果）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_netcheck.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpnc-'));
const NC = D + '/nc', BIN = D + '/bin', MCP = path.resolve('../src/www/cgi-bin/mcp');
fs.mkdirSync(BIN);
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: 'tok' + 'n'.repeat(30) }));
// 假的 curl：按地址回固定内容，慢 0.6 秒（让两个同时测的叠在一起）；IP 地址每次跑加 1（看得出是不是新测的）
fs.writeFileSync(D + '/n', '0');
fs.writeFileSync(BIN + '/curl', `#!/bin/sh
u=""; w=""
for a in "$@"; do case "$a" in http*) u="$a" ;; *http_code*) w=1 ;; esac; done
sleep 0.6
n=$(cat ${D}/n)
case "$u" in
*ipip.net*) echo "当前 IP：10.0.0.$n  来自于：中国 上海 电信" ;;
*ip-api.com*) echo '{"status":"success","query":"20.0.0.'$n'","country":"日本","regionName":"东京","city":"东京","isp":"X","as":"AS1","hosting":true}' ;;
*) [ -n "$w" ] && printf '200 0.010 0.050' ;;
esac
`, { mode: 0o755 });
const env0 = { ...process.env, CMCP_CURL: BIN + '/curl', CLAUDE_MCP_CONF: D + '/config.json', CMCP_NC_DIR: NC };
const cgi = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { env: { ...env0, PATH_INFO: '/tok' + 'n'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j?.result ?? j ?? { raw: out }); });
	p.stdin.end(body);
});
const nc = (a) => cgi('panel/netcheck', a);
// 后台那一半（路由器上是 netcheck 用 nohup 起的；测试里自己按锁里的编号跑，跟路由器上一样走 CMCP_CLI=bg）
const info = (job) => { try { return JSON.parse(fs.readFileSync(`${NC}/${job}.run/info`, 'utf8')); } catch (e) { return null; } };
const bgRun = (job, id) => new Promise((z) => {
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { env: { ...env0, CMCP_CLI: 'bg', CMCP_BG: 'nc_' + job, CMCP_NC_ID: id ?? info(job)?.id ?? '' } });
	p.on('close', () => z());
});
const cache = (job) => { try { return JSON.parse(fs.readFileSync(`${NC}/${job}.json`, 'utf8')); } catch (e) { return null; } };
const leftovers = () => fs.readdirSync('/tmp').filter((f) => /^cmcp_(ip|site|unlock)\./.test(f)).length;
try {
	const lo0 = leftovers();
	// 1 第一次：没有结果，起后台
	let r = await nc({ jobs: ['ip', 'site', 'unl'], services: ['netflix', 'openai'] });
	ok('第一次：马上回（没有上次的结果），出口 IP 和网站都在后台测', r.ip && r.ip.res === null && r.ip.run === true && r.site.run === true && info('ip') && info('site'), JSON.stringify(r));
	ok('没装 OpenClash（没有它的检测脚本）：流媒体回 none、不测', r.unl && r.unl.none === true && !fs.existsSync(NC + '/unl.run'), JSON.stringify(r.unl));
	const id1 = info('ip').id;
	// 2 几台手机同时来：只跑一份
	const rs = await Promise.all([nc({ jobs: ['ip'] }), nc({ jobs: ['ip'] }), nc({ jobs: ['ip'] })]);
	ok('测的时候三台手机同时问：都说在测，后台还是那一份', rs.every((x) => x.ip.run === true) && info('ip').id === id1, JSON.stringify(rs.map((x) => x.ip)) + ' ' + JSON.stringify(info('ip')));
	// 3 后台测完
	await Promise.all([bgRun('ip'), bgRun('site')]);
	ok('后台测完：结果存下、锁放掉', cache('ip')?.res?.domestic?.ip === '10.0.0.0' && cache('site')?.res?.sites?.length === 6 && !fs.existsSync(NC + '/ip.run') && !fs.existsSync(NC + '/site.run'), JSON.stringify(cache('ip')).slice(0, 200));
	r = await nc({ jobs: ['ip', 'site'] });
	ok('再问：直接回结果、几秒前测的、不再测', r.ip.res?.domestic?.ip === '10.0.0.0' && r.ip.age <= 2 && r.ip.run === false && r.site.run === false && r.site.res.sites.every((s) => s.ok && s.ms === 50), JSON.stringify(r).slice(0, 300));
	ok('测完临时目录都删了', leftovers() === lo0, leftovers() + ' vs ' + lo0);
	// 4 重新检测：有结果也马上测；测的时候再点「重新检测」不另起一份
	fs.writeFileSync(D + '/n', '1');
	r = await nc({ jobs: ['ip'], force: true });
	const id2 = info('ip')?.id;
	ok('点「重新检测」：上次的结果先回、马上起后台测', r.ip.res?.domestic?.ip === '10.0.0.0' && r.ip.run === true && id2 && id2 !== id1, JSON.stringify(r.ip));
	r = await nc({ jobs: ['ip'], force: true });
	ok('测的时候再点「重新检测」：等那一份，不另起，也不再测一遍', r.ip.run === true && info('ip').id === id2 && !fs.existsSync(NC + '/ip.again'));
	await bgRun('ip');
	ok('测完：换成新的结果', cache('ip')?.res?.domestic?.ip === '10.0.0.1');
	// 5 换节点（gen 变了）：旧结果作废
	fs.writeFileSync(NC + '/gen', 'g2');
	r = await nc({ jobs: ['ip'] });
	ok('换了节点（自动切换、面板切换都会改 gen）：没到 1 分钟也重测，先回旧的', r.ip.res?.domestic?.ip === '10.0.0.1' && r.ip.run === true, JSON.stringify(r.ip));
	// 测的时候又换节点、有人点「重新检测」：测完马上再测一遍
	fs.writeFileSync(NC + '/gen', 'g3');
	fs.writeFileSync(D + '/n', '2');
	r = await nc({ jobs: ['ip'], force: true });
	ok('测的时候又换了节点再点「重新检测」：记下测完再测一遍', r.ip.run === true && fs.existsSync(NC + '/ip.again'));
	await bgRun('ip');
	ok('后台测完一遍接着测第二遍，结果算新节点的（gen 对得上）', cache('ip')?.gen === 'g3' && cache('ip')?.res?.domestic?.ip === '10.0.0.2' && !fs.existsSync(NC + '/ip.run') && !fs.existsSync(NC + '/ip.again'), JSON.stringify(cache('ip')).slice(0, 160));
	r = await nc({ jobs: ['ip'] });
	ok('之后再问：不用测', r.ip.run === false && r.ip.age <= 2);
	// 6 过了 1 分钟：重测
	const c = cache('ip'); c.at -= 61; c.tried -= 61; fs.writeFileSync(NC + '/ip.json', JSON.stringify(c));
	r = await nc({ jobs: ['ip'] });
	ok('过了 1 分钟：重测，age 写实际多久以前测的', r.ip.run === true && r.ip.age >= 61, JSON.stringify(r.ip));
	// 7 卡住：超过 60 秒算超时
	const inf = info('ip'); inf.t0 -= 70; fs.writeFileSync(`${NC}/ip.run/info`, JSON.stringify(inf));
	r = await nc({ jobs: ['ip'] });
	ok('测了 70 秒还没好：算超时，放掉锁、写 timeout，上次的结果留着', r.ip.err === 'timeout' && r.ip.run === false && r.ip.res?.domestic?.ip === '10.0.0.2' && !fs.existsSync(NC + '/ip.run'), JSON.stringify(r.ip));
	r = await nc({ jobs: ['ip'] });
	ok('超时以后自己不马上再测（等用户点「重试」或到点）', r.ip.run === false && r.ip.err === 'timeout');
	await bgRun('ip', inf.id);
	ok('卡住的那份后来跑完：不写结果、不动别人的锁', cache('ip')?.err === 'timeout' && cache('ip')?.res?.domestic?.ip === '10.0.0.2');
	fs.writeFileSync(D + '/n', '3');
	r = await nc({ jobs: ['ip'], force: true });
	await bgRun('ip');
	r = await nc({ jobs: ['ip'] });
	ok('点「重试」：测好以后超时的标记没了', r.ip.err === null && r.ip.res?.domestic?.ip === '10.0.0.3' && r.ip.run === false, JSON.stringify(r.ip));
	// 8 流媒体：服务列表不对
	r = await nc({ jobs: ['unl'], services: ['nope'] });
	ok('流媒体：没装 OpenClash 时不管传什么都回 none', r.unl?.none === true);
	// 9 换节点的接口：做成功以后作废（90-rpc.uc 的钩子、自动切换）
	const src = fs.readFileSync(path.resolve('../src/mcp/90-rpc.uc'), 'utf8'), nsrc = fs.readFileSync(path.resolve('../src/mcp/39-netcheck.uc'), 'utf8'), asw = fs.readFileSync(path.resolve('../src/bin/cmcp-autosw'), 'utf8');
	ok('面板接口、AI 工具做成功以后作废（切节点、切模式、运行模式、重启、规则、分流都在名单里）', /NC_BUMP_P\[substr\(msg\.method, 6\)\]\) nc_bump\(\)/.test(src) && /NC_BUMP_T\[p\.name\]\) nc_bump\(\)/.test(src)
		&& ['set_mode', 'run_mode', 'quick', 'cfg_switch', 'px_switch', 'px_set', 'split_set', 'nk_use'].every((k) => new RegExp('\\b' + k + ': 1').test(nsrc.match(/NC_BUMP_P = \{[^}]*\}/)[0]))
		&& ['switch_proxy', 'set_mode', 'set_custom_rules', 'restart_openclash'].every((k) => new RegExp('\\b' + k + ': 1').test(nsrc.match(/NC_BUMP_T = \{[^}]*\}/)[0])));
	const fam = fs.readFileSync(path.resolve('../src/mcp/26-backup.uc'), 'utf8');
	ok('家人都能用 netcheck（看的权限）；流媒体结果还是要「代理设置」权限（netcheck 里另外查）', /view: \[[^\]]*'netcheck'/.test(fam) && /proxy: \[[^\]]*'unlock'/.test(fam) && /fam_allowed\('unlock', a\)/.test(nsrc));
	ok('节点自动切换换了节点也作废（两处都改 gen）', (asw.match(/ncBump\(\);/g) || []).length === 2);
	// 10 网页请求带不进后台那一半的开关
	const before = cache('ip')?.tried;
	await new Promise((z) => { const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/whoami', params: {}, client: 'panel' }); const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { env: { ...env0, CMCP_CLI: 'bg', CMCP_BG: 'nc_ip', CMCP_NC_ID: 'x', PATH_INFO: '/tok' + 'n'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)) } }); p.on('close', z); p.stdin.end(body); });
	ok('网页请求（有 REQUEST_METHOD）带着后台开关也不会跑后台那一半', cache('ip')?.tried === before);
	// 11 三个检测的临时目录：两台同时测不再互相删
	fs.writeFileSync(D + '/n', '7');
	const both = await Promise.all([cgi('panel/myip'), cgi('panel/myip'), cgi('panel/site_check'), cgi('panel/site_check')]);
	ok('两台手机同时测出口 IP：两边都拿到完整结果（以前固定一个临时目录，后来的把先来的删了）', both.slice(0, 2).every((x) => x?.domestic?.ip === '10.0.0.7' && (x.overseas || []).some((o) => o.ip === '20.0.0.7')), JSON.stringify(both.slice(0, 2)).slice(0, 300));
	ok('两台手机同时测网站：两边 6 个都打得开', both.slice(2).every((x) => (x?.sites || []).length === 6 && x.sites.every((s) => s.ok)), JSON.stringify(both.slice(2)).slice(0, 300));
	ok('同时测完临时目录也都删了', leftovers() === lo0, leftovers() + ' vs ' + lo0);
} finally {
	fs.rmSync(D, { recursive: true, force: true });
}
console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
process.exit(results.every((r) => r[1]) ? 0 : 1);
