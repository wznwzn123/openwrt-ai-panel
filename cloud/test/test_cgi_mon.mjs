// 6.0 第 27 项（路由器）：实时监控——负载 1/5/15、CPU 核数、CPU 使用率（跟上一次比）、内存、系统连接数和上限
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_mon.mjs
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpmon-')), R = E + '/root';
const TOKEN = 'tok' + 'a'.repeat(30);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'k'.repeat(40) }));
const mk = (f, s) => { fs.mkdirSync(path.dirname(R + f), { recursive: true }); fs.writeFileSync(R + f, s); };
mk('/proc/loadavg', '0.42 0.38 0.31 2/180 12345\n');
mk('/proc/cpuinfo', 'processor\t: 0\nmodel name\t: ARMv8\n\nprocessor\t: 1\n\nprocessor\t: 2\n\nprocessor\t: 3\n');
mk('/proc/sys/net/netfilter/nf_conntrack_count', '1203\n');
mk('/proc/sys/net/netfilter/nf_conntrack_max', '16384\n');
mk('/proc/meminfo', 'MemTotal:         240000 kB\nMemFree:           20000 kB\nMemAvailable:      90000 kB\n');
mk('/proc/stat', 'cpu  1000 0 1000 8000 0 0 0 0\ncpu0 1 1 1 1\n');
let PROG = path.resolve('../src/www/cgi-bin/mcp');
const cgi = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(PROG)], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_MON_ROOT: R } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
fs.rmSync('/tmp/cmcp_moncpu.json', { force: true });
let r = await cgi('mon');
const x = r.result || {};
ok('负载 1/5/15 分钟、4 核', JSON.stringify(x.load) === '[0.42,0.38,0.31]' && x.cpus === 4, JSON.stringify(r).slice(0, 300));
ok('系统连接数和上限', x.conn === 1203 && x.conn_max === 16384);
ok('内存用了多少（按可用内存算）', x.mem >= 62 && x.mem <= 63, x.mem);
ok('第一次没有 CPU 使用率（还没得比）', x.cpu === null);
mk('/proc/stat', 'cpu  1300 0 1100 8600 0 0 0 0\n');
r = await cgi('mon');
ok('第二次：CPU 使用率 = 1 - 空闲增量 / 总增量（400 / 1000 = 40%）', r.result && r.result.cpu === 40, JSON.stringify(r.result));
fs.rmSync(R + '/proc/sys', { recursive: true, force: true });
r = await cgi('mon');
ok('无连接跟踪：连接数是空，不报错', r.result && r.result.conn === null && r.result.conn_max === null);
// 7.1.1 首页曲线（用户 12/27 定）：多回累计字节和时间；多久问一次由路由器判断——编好了、至少 2 个核心、当时不忙才回 fast
const SPF = '/tmp/cmcp_speed.json', sp = (o) => fs.writeFileSync(SPF, JSON.stringify({ dev: 'lo', t: +fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0] - 2, rx: 0, tx: 0, rr: null, tr: null, ...o }));
// 22.03.0 的 ucode 把 \d 原样交给系统的正则：路由器的 musl 认，电脑上的 glibc 不认，这里跑就读不到网卡计数
const dOk = await new Promise((z) => { const p = spawn('sh', ['-c', UC + " -e 'print(match(\"1\", /\\d/) ? 1 : 0)'"]); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => z(o.trim() === '1')); });
if (!dOk) console.log('（这一版 ucode 在电脑上不认 \\d，网速那几项跳过）');
else {
sp(); r = (await cgi('live')).result || {};
ok('网速：rx、tx 照旧（旧面板、小组件、开放 API 用），多回累计字节和开机秒数', r.dev === 'lo' && r.rx >= 0 && r.tx >= 0 && r.rb >= 0 && r.tb >= 0 && r.t > 0, JSON.stringify(r));
ok('没编好（跑的是源码）：不让每秒问', r.fast === false, JSON.stringify(r));
r = (await cgi('live')).result || {};
ok('隔不到半秒又问：网速用上次的，累计和时间照样回', r.rx != null && r.rb >= 0 && r.t > 0 && r.fast === false, JSON.stringify(r));
{
	// 真的编一份来跑（老版 ucode 编不了的跳过：真路由器上也不编）
	const B = E + '/cmcp_mcp.0123456789abcdef.ucb', c = await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' -c -s -o ' + JSON.stringify(B) + ' ' + JSON.stringify(PROG)]); p.on('close', z); });
	const src = PROG; let can = false; if (c === 0 && fs.existsSync(B)) { PROG = B; r = await cgi('live'); can = !!r.result; }
	if (can) {
		ok('编好了、4 核、负载 0.42：每秒问', r.result.fast === true, JSON.stringify(r.result));
		r = (await cgi('mon')).result || {}; ok('实时监控也带着累计、时间和 fast', r.rb >= 0 && r.tb >= 0 && r.t > 0 && r.fast === true, JSON.stringify(r));
		mk('/proc/loadavg', '2.90 1.0 0.5 2/180 12345\n'); r = (await cgi('live')).result || {}; ok('4 核负载 2.9（超过 7 成）：退回 2 秒', r.fast === false, JSON.stringify(r));
		mk('/proc/loadavg', '0.10 0.1 0.1 2/180 12345\n'); mk('/proc/cpuinfo', 'system type\t\t: MediaTek MT7628\nprocessor\t\t: 0\ncpu model\t\t: MIPS 24KEc\n'); r = (await cgi('live')).result || {}; ok('单核（MIPS 的写法）：2 秒', r.fast === false, JSON.stringify(r));
		mk('/proc/cpuinfo', 'system type\t\t: MediaTek MT7621\nmachine\t\t\t: x\nprocessor\t\t: 0\ncpu model\t\t: MIPS 1004Kc\n\nprocessor\t\t: 1\n'); r = (await cgi('live')).result || {}; ok('双核（MIPS 的写法）：每秒', r.fast === true, JSON.stringify(r));
		fs.rmSync(R + '/proc/cpuinfo'); r = (await cgi('live')).result || {}; ok('读不到 CPU 信息：2 秒，不报错', r.fast === false && r.rb >= 0, JSON.stringify(r));
	} else console.log('（这一版 ucode 编不了，每秒那几项跳过）');
	PROG = src;
}
}
fs.rmSync(SPF, { force: true });
fs.rmSync('/tmp/cmcp_moncpu.json', { force: true });
fs.rmSync(E, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
