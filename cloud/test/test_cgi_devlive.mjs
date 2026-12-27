// 7.1.1 第 36 项（路由器）：设备「更多」里的实时网速——从流量统计的计数、连接跟踪、无线网卡里拿这一台累计的字节数；硬件加速又不是无线的回空
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_devlive.mjs
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpdl-')), B = E + '/bin', T = E + '/tmp'; fs.mkdirSync(B); fs.mkdirSync(T);
const TOKEN = 'tok' + 'a'.repeat(30), MAC = 'aa:00:00:00:00:16', TV = '11:22:33:44:55:66';
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'k'.repeat(40) }));
const bin = (n, s) => { fs.writeFileSync(B + '/' + n, '#!/bin/sh\n' + s + '\n'); fs.chmodSync(B + '/' + n, 0o755); };
const J = (n, o) => fs.writeFileSync(T + '/' + n, JSON.stringify(o));
const cgi = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, PATH: B + ':' + process.env.PATH, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_DL_TMP: T, CMCP_DL_BIN: B + '/', CMCP_DL_CT: T + '/ct' } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const live = async (a) => { const r = await cgi('dev_live', a || { mac: MAC }); return r.result || r; };
bin('iw', 'exit 0'); bin('ip', `echo "192.168.1.30 dev br-lan lladdr ${MAC} REACHABLE"; echo "240e::30 dev br-lan lladdr ${MAC} STALE"; echo "192.168.1.3 dev br-lan lladdr ${TV} STALE"`);
// nft
bin('nft', `for a; do last=$a; done; case $last in u1) n=1000 ;; d1) n=52000 ;; *) n=9 ;; esac; printf 'table inet cmcp_acct {\\n\\tcounter %s {\\n\\t\\tpackets 7 bytes %s\\n\\t}\\n}\\n' $last $n`);
J('cmcp_traf.json', { day: '2026-12-26', acct: 'nft', warn: null, today: { [MAC]: [1, 2, 3, 4] } }); J('cmcp_acct.json', { mode: 'nft', macs: [TV, MAC] });
let r = await live();
ok('nft：读这台自己的两个计数器', r.src === 'nft' && r.up === 1000 && r.down === 52000 && r.t > 0, JSON.stringify(r)); ok('今日流量四样加起来', r.today === 10);
ok('MAC 不对直接挡掉（会拼进命令里）', /无法读取设备的 MAC/.test((await cgi('dev_live', { mac: 'aa:00;reboot' })).error?.message || ''));
// iptables：规则顺序就是设备顺序，一台可以有几条（几个地址）
const L = (l) => 'Chain x (1 references)\n    pkts      bytes target     prot opt in     out     source               destination\n' + l.map((b) => `      12 ${b} RETURN     all  --  *      *       0.0.0.0/0            0.0.0.0/0`).join('\n');
fs.writeFileSync(E + '/u4', L([5, 700])); fs.writeFileSync(E + '/d4', L([6, 8000, 900])); fs.writeFileSync(E + '/u6', L([1, 30])); fs.writeFileSync(E + '/d6', L([40]));
bin('iptables', `case "$*" in *acct_u) cat ${E}/u4 ;; *acct_d) cat ${E}/d4 ;; esac`); bin('ip6tables', `case "$*" in *acct_u) cat ${E}/u6 ;; *acct_d) cat ${E}/d6 ;; esac`);
J('cmcp_traf.json', { day: '2026-12-26', acct: 'ipt', warn: null, today: {} }); J('cmcp_acct.json', { mode: 'ipt', macs: [TV, MAC], map: { u4: [0, 1], d4: [0, 1, 1], u6: [0, 1], d6: [1] } });
r = await live(); ok('iptables：几个地址、IPv4 和 IPv6 加起来', r.src === 'ipt' && r.up === 730 && r.down === 8940, JSON.stringify(r)); ok('今天还没流量：0', r.today === 0);
// 连接跟踪
fs.writeFileSync(T + '/ct', `ipv4 2 tcp 6 431999 ESTABLISHED src=192.168.1.30 dst=1.1.1.1 sport=1 dport=443 packets=1 bytes=100 src=1.1.1.1 dst=9.9.9.9 sport=443 dport=1 packets=2 bytes=5000 [ASSURED] mark=0 use=2\nipv4 2 udp 17 5 src=192.168.1.3 dst=1.1.1.1 sport=2 dport=53 packets=1 bytes=77 src=1.1.1.1 dst=9.9.9.9 sport=53 dport=2 packets=1 bytes=88\nipv6 10 tcp 6 9 src=240e::30 dst=2606::1 sport=3 dport=443 packets=1 bytes=11 src=2606::1 dst=240e::30 sport=443 dport=3 packets=1 bytes=22\nipv4 2 tcp 6 3 src=192.168.1.30 dst=2.2.2.2 sport=9 dport=80 src=2.2.2.2 dst=9.9.9.9 sport=80 dport=9\n`);
// 接口程序先找 /usr/sbin、/usr/bin 里的命令：系统自带 ip 的（tools/1225/ow-cmds.sh 那种环境）会盖住上面的假 ip，读到的是真的邻居表，这一条在那里没法测
const realIp = ['/usr/sbin/ip', '/usr/bin/ip', '/sbin/ip', '/bin/ip'].some((f) => fs.existsSync(f));
if (realIp) console.log('连接跟踪那条跳过：系统自带 ip 命令');
else { J('cmcp_traf.json', { day: 'x', acct: 'ct', warn: null }); r = await live(); ok('连接跟踪：只加这台的（192.168.1.3 不会当成 192.168.1.30）', r.src === 'ct' && r.up === 111 && r.down === 5022, JSON.stringify(r)); }
// 硬件加速：计数不全，读无线网卡
J('cmcp_traf.json', { day: 'x', acct: 'ipt', warn: '已开启「NSS 硬件加速」' }); r = await live(); ok('硬件加速、不是无线设备：回空，不拿不全的数顶', r.src === null && r.up === null, JSON.stringify(r));
bin('iw', `case "$*" in dev) printf 'phy#0\\n\\tInterface wlan0\\n\\tInterface wlan1\\n' ;; "dev wlan1 station get ${MAC}") printf 'Station ${MAC} (on wlan1)\\n\\tinactive time:\\t10 ms\\n\\trx bytes:\\t12345\\n\\ttx bytes:\\t6789012345\\n' ;; *) echo 'command failed: No such file or directory (-2)' >&2; exit 1 ;; esac`);
r = await live(); ok('硬件加速、连着 Wi-Fi：读无线网卡（大数不变成科学计数）', r.src === 'wifi' && r.up === 12345 && r.down === 6789012345, JSON.stringify(r));
fs.rmSync(T + '/cmcp_traf.json'); r = await live({ mac: TV }); ok('流量统计还没跑过、有线设备：回空，不报错', r.src === null && r.today === 0, JSON.stringify(r));
r = await live({ mac: TV, last: 1 }); ok('离线设备问最后一天：没有记录回空', r.last === null && r.src === null, JSON.stringify(r));
J('cmcp_traf.json', { day: '2026-12-26', acct: 'nft', today: { [TV]: [0, 5, 0, 0] } }); r = await live({ mac: TV, last: 1 }); ok('今天有过流量：就是今天', r.last === '2026-12-26');
fs.rmSync(E, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 400))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`); process.exit(fail ? 1 : 0);
