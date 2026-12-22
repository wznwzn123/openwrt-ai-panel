// 热补丁装完的自检（cmcp-hot 的 selfcheck）要真能通过：11/27 线上 6.0.0 的自检问的是假地址 /cgi-bin/mcp/x，接口回 404，补丁永远装不上
// 这里用真的接口（ucode 跑 cgi-bin/mcp）和一个假的 curl（把请求转给 cgi）跑 selfcheck：
//   新的 cmcp-hot：用 config.json 里的登录密钥 + 路由器自己的钥匙问 whoami，要拿到结果
//   6.0.0 的 cmcp-hot：问 /x，新接口要回 200 且带 "jsonrpc"（不然 6.0.0 的路由器装不上第一个修好的补丁）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_hot_selfcheck.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcphc-')), BIN = E + '/bin', CFG = E + '/config';
for (const d of [BIN, CFG]) fs.mkdirSync(d, { recursive: true });
const TOKEN = 'tok' + 'h'.repeat(30);
const conf = (t) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: t, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
conf(TOKEN);
// 路由器本机小工具的钥匙（共用库里写死在 /etc/claude-mcp/local.key）：没有就临时建一个，测完删掉
const LKF = '/etc/claude-mcp/local.key', LK0 = fs.existsSync(LKF);
if (!LK0) { fs.mkdirSync('/etc/claude-mcp', { recursive: true }); fs.writeFileSync(LKF, 'k'.repeat(40) + '\n'); }
fs.copyFileSync(LKF, E + '/local.key');
const MCP = path.resolve('../src/www/cgi-bin/mcp');
let CGI = MCP;
// 假的 jsonfilter（-i 文件 -e '@.键'）
fs.writeFileSync(BIN + '/jsonfilter', `#!/usr/bin/env node
const a = process.argv.slice(2); let f = null, e = '';
for (let i = 0; i < a.length; i++) { if (a[i] === '-i') f = a[++i]; else if (a[i] === '-e') e = a[++i]; }
let o; try { o = JSON.parse(require('fs').readFileSync(f ?? 0, 'utf8')); } catch (x) { process.exit(1); }
const v = o[e.replace(/^@\\./, '')]; if (v == null) process.exit(1); console.log(v);
`, { mode: 0o755 });
// 假的 curl：面板网页 manifest.json 回 200；POST 到 /cgi-bin/mcp/路径 就交给真的接口跑，打印返回的内容
fs.writeFileSync(BIN + '/curl', `#!/usr/bin/env node
const a = process.argv.slice(2); let d = null, w = null, o = null, url = '', H = [];
for (let i = 0; i < a.length; i++) { if (a[i] === '-d') d = a[++i]; else if (a[i] === '-w') w = a[++i]; else if (a[i] === '-o') o = a[++i]; else if (a[i] === '-H') H.push(a[++i]); else if (a[i] === '-m') i++; else if (!a[i].startsWith('-')) url = a[i]; }
if (url.endsWith('/panel/manifest.json')) { process.stdout.write(w ? '200' : '{}'); process.exit(0); }
// 面板网页：HC_PANEL 目录里的 gz（要压缩的）/ html（不要压缩的）；没有就当面板打不开
if (url.endsWith('/panel/')) { const fs = require('fs'), f = process.env.HC_PANEL + (H.some((h) => /gzip/.test(h)) ? '/gz' : '/html'); if (!fs.existsSync(f)) process.exit(22); const b = fs.readFileSync(f); if (o) fs.writeFileSync(o, b); else process.stdout.write(b); process.exit(0); }
const m = /\\/cgi-bin\\/mcp(\\/.*)?$/.exec(url); if (!m) process.exit(7);
const r = require('child_process').spawnSync('sh', ['-c', process.env.UCODE + ' ' + JSON.stringify(process.env.HC_CGI)], { input: d ?? '', env: { ...process.env, CLAUDE_MCP_CONF: process.env.HC_CONF, PATH_INFO: m[1] ?? '', REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(d ?? '')) } });
const out = r.stdout.toString(), i = out.indexOf('\\r\\n\\r\\n'); process.stdout.write(i >= 0 ? out.slice(i + 4) : out);
`, { mode: 0o755 });
// 从 cmcp-hot 里取出 selfcheck 函数单独跑
const fnOf = (src) => { const i = src.indexOf('selfcheck() {'); const j = src.indexOf('\n}\n', i); return src.slice(i, j + 3); };
const NEW = ((s) => s.slice(s.indexOf('selfcheck1() {'), s.indexOf('\n}\n', s.indexOf('selfcheck() {')) + 3))(fs.readFileSync(path.resolve('../src/bin/cmcp-hot'), 'utf8')); // 6.3：selfcheck 最多试 3 遍 selfcheck1
let OLD = '';
try { OLD = fnOf(execFileSync('git', ['show', 'v6.0.0:src/bin/cmcp-hot'], { cwd: path.resolve('..') }).toString()); } catch (e) {}
// 面板网页：R 是假根目录（index.zh 放在它的 www-claude-mcp/panel 下就是压缩存放），W 是 cmcp-hot 的临时目录
const RT = E + '/root', PD = RT + '/www-claude-mcp/panel', HP = E + '/served';
for (const d of [PD, HP]) fs.mkdirSync(d, { recursive: true });
const serve = (gz, html) => { for (const [k, v] of [['gz', gz], ['html', html]]) { if (v == null) fs.rmSync(HP + '/' + k, { force: true }); else fs.writeFileSync(HP + '/' + k, v); } };
serve(null, '<meta name="panel-ver" content="6.2.0">');
const run = (fn) => spawnSync('sh', ['-c', fn + '\nselfcheck && echo PASS || echo FAIL'], { env: { ...process.env, PATH: BIN + ':' + process.env.PATH, D: E, R: RT, W: E, CMCP_HOT_NAP: '0', UCODE: UC, HC_CGI: CGI, HC_CONF: E + '/config.json', HC_PANEL: HP } }).stdout.toString().trim();
ok('新的自检：用 config.json 里的登录密钥问 whoami，接口正常就通过', run(NEW) === 'PASS', run(NEW));
ok('新的自检不再用假地址 /x', !/cgi-bin\/mcp\/x\b/.test(NEW) && /config\.json/.test(NEW) && /"result"/.test(NEW));
// 6.3：慢的路由器第一次打开要重新编译，8 秒编不完。前两遍没回应、第三遍回了就算好；一直不回才算坏。每一遍等得更久
{
	const SC = BIN + '/slow', T = E + '/tries'; fs.mkdirSync(SC); fs.renameSync(BIN + '/curl', SC + '/curl-real');
	fs.writeFileSync(BIN + '/curl', `#!/bin/sh\nm=0; a=; for x in "$@"; do [ "$a" = -m ] && m=$x; a=$x; done\ncase "$*" in *whoami*) echo "$m" >> ${T}; [ -n "$SLOW" ] && [ "$(wc -l < ${T})" -lt "$SLOW" ] && exit 28 ;; esac\nexec ${SC}/curl-real "$@"\n`, { mode: 0o755 });
	const slow = (n) => { fs.rmSync(T, { force: true }); process.env.SLOW = String(n); const r = run(NEW); delete process.env.SLOW; return [r, fs.readFileSync(T, 'utf8').trim().split('\n').join(',')]; };
	const a = slow(3), b = slow(99), c = slow(1);
	ok('慢的路由器：前两遍没等到，第三遍等到了就算好（以前一遍 8 秒，好的补丁也被退回）', a[0] === 'PASS' && a[1] === '8,20,40', a.join(' '));
	ok('三遍都打不开：不通过', b[0] === 'FAIL' && b[1] === '8,20,40', b.join(' ')); ok('第一遍就好：不多试', c[0] === 'PASS' && c[1] === '8', c.join(' '));
	fs.rmSync(BIN + '/curl'); fs.renameSync(SC + '/curl-real', BIN + '/curl');
}
if (OLD) {
	ok('6.0.0 的自检（问 /x）：新接口能通过（6.0.0 的路由器才装得上修好的补丁）', run(OLD) === 'PASS', run(OLD));
	ok('6.0.0 的自检确实问的是 /x（找对了原因）', /cgi-bin\/mcp\/x/.test(OLD));
} else ok('读得到 v6.0.0 的 cmcp-hot（git 标签）', false);
// 12/03 第 4 项：面板网页本身也要打得开（补丁带着 cmcp-gz，压缩存放的路由器发面板靠它）
serve(null, '<html>出错了</html>');
ok('没用压缩存放、面板页打不开（看不到版本号）：自检不通过', run(NEW) === 'FAIL');
serve(null, null);
ok('没用压缩存放、面板页 404：自检不通过', run(NEW) === 'FAIL');
const ZH = Buffer.from([0x1f, 0x8b, 8, 0, 1, 2, 3, 4, 5]);
fs.writeFileSync(PD + '/index.zh', ZH);
serve(ZH, null);
ok('压缩存放：发出来的跟 index.zh 一样就通过（不压缩的那条不查，没有 gzip 的路由器也能过）', run(NEW) === 'PASS', run(NEW));
serve(Buffer.from('#!/bin/sh: syntax error'), null);
ok('压缩存放、cmcp-gz 坏了（发出来的不是 index.zh）：自检不通过', run(NEW) === 'FAIL');
serve(null, null);
ok('压缩存放、面板页打不开：自检不通过', run(NEW) === 'FAIL');
fs.rmSync(PD + '/index.zh'); serve(null, '<meta name="panel-ver" content="6.2.0">');
// 自检地址只回「能跑」，不带任何数据
const hc = spawnSync('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { input: '{}', env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/hc', REQUEST_METHOD: 'GET' } }).stdout.toString();
ok('自检地址 /hc：200，只有 ok，不用登录密钥', /^Status: 200/.test(hc) && hc.includes('"result": { "ok": true }') && !hc.includes(TOKEN), hc.slice(0, 200));
// 登录密钥不对：新的自检不通过（证明真的走了登录密钥那条路）
conf('tok' + 'z'.repeat(30));
ok('config.json 里的登录密钥跟接口不一致：新的自检不通过', run(NEW.replace('$(jsonfilter -i "$D/config.json" -e \'@.token\' 2>/dev/null)', 'wrong' + 'w'.repeat(20))) === 'FAIL');
conf(TOKEN);
// 接口坏了（语法错误）：新旧自检都不通过，会退回原来的
const BAD = E + '/mcp-bad'; fs.writeFileSync(BAD, fs.readFileSync(MCP, 'utf8').replace(/function main\(\) \{/, 'function main() { let = ;'));
CGI = BAD;
ok('接口坏了：新的自检不通过', run(NEW) === 'FAIL');
if (OLD) ok('接口坏了：6.0.0 的自检也不通过', run(OLD) === 'FAIL');
CGI = MCP;
// 看门狗、每日报告也改成从 config.json 读登录密钥（原来读的 token 文件新装的没有）
const WD = fs.readFileSync(path.resolve('../src/bin/cmcp-watchdog'), 'utf8'), DY = fs.readFileSync(path.resolve('../src/bin/cmcp-daily'), 'utf8');
ok('看门狗、每日报告不再读 token 文件', !/\$D\/token/.test(WD) && !/'\/token'/.test(DY) && /config\.json/.test(WD) && /config\.json/.test(DY));
if (!LK0) { try { fs.rmSync(LKF); } catch (e) {} }
fs.rmSync(E, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
