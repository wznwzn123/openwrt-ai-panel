// 12/06 安全修复：AI 连接器读不到路由器的密钥（隧道密钥、跟官网通信的钥匙、登录用的钥匙和密码、组网私钥），其他照旧全开放
// 以前：cat 算「只看」的命令不用确认，只读档也能 cat /etc/claude-mcp/tunnel_token；ps 能看到 cloudflared 参数里的隧道密钥
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_aisec.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const clean = () => { for (const f of ['/tmp/cmcp_ai_ask.json', '/tmp/cmcp_sudo.json']) try { fs.rmSync(f); } catch (e) {} try { fs.rmdirSync('/tmp/cmcp_ai_wait'); } catch (e) {} };
clean();
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpsec-'));
const TOKEN = 'tok' + 'a'.repeat(30), CKEY = 'k'.repeat(40);
const TT = 'eyJhIjoiZmFrZXR1bm5lbHRva2VuZm9ydGVzdGluZzEyMzQ1Njc4OTAiLCJ0IjoieHl6In0Q';
const RK = 'Rk3yAbCdEfGhIjKlMnOpQrStUvWx', WG = 'cGFuZWx0ZXN0d2lyZWd1YXJkcHJpdmF0ZWtleTEyMzQ=', WIFI = 'MyWifiPass2026', LP = 'MyRootPass9', DK = 'D'.repeat(8) + 'evicekey12345678901234567';
const SB = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpsb-'));
fs.writeFileSync(SB + '/cmcp-notify', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
// 假的 uci：network 里有组网私钥，wireless 里有 Wi-Fi 密码（Wi-Fi 密码不挡）
fs.mkdirSync(E + '/config');
fs.writeFileSync(E + '/config/network', `config interface 'lan'\n\toption proto 'static'\n\nconfig interface 'cmcp_wg'\n\toption proto 'wireguard'\n\toption private_key '${WG}'\n`);
fs.writeFileSync(SB + '/uci', `#!/bin/sh\nfor a in "$@"; do case "$a" in network*) printf "network.lan=interface\\nnetwork.lan.proto='static'\\nnetwork.cmcp_wg=interface\\nnetwork.cmcp_wg.private_key='${WG}'\\n"; exit 0 ;; wireless*) printf "wireless.default_radio0.key='${WIFI}'\\n"; exit 0 ;; esac; done\n`, { mode: 0o755 });
const setConf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: SB + '/uci', uci_dir: E + '/config', ...x }));
setConf({});
fs.writeFileSync(E + '/tunnel_token', TT);
fs.writeFileSync(E + '/hub.conf', `HUB=https://panel.example\nRKEY=${RK}\n`);
fs.writeFileSync(E + '/luci_pass', LP + '\n');
fs.writeFileSync(E + '/devices.json', JSON.stringify({ d1abcdef: { s: DK, name: '小米 14', at: 1, via: '官网账号 a@b.com' } })); // 跟 open_login 写的一样：手机钥匙在 s 里
fs.writeFileSync(E + '/wg.json', JSON.stringify({ priv: WG }));
fs.writeFileSync(E + '/ratelimit.json', '{"10.0.0.175":{"down":10,"up":5}}');
// 12/08 全面检查 H1：同一份密钥换一条路径（路由器上 /overlay/upper/etc/claude-mcp/… 跟 /etc/claude-mcp/… 是同一份）、改了名字的拷贝、整块闪存
const UP = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-upper-'));
fs.writeFileSync(UP + '/tunnel_token', TT);
fs.writeFileSync(UP + '/hub.conf', `HUB=https://panel.example\nRKEY=${RK}\n`);
fs.writeFileSync(UP + '/notes.txt', '一些别的字\n' + TT + '\n还有别的字\n');
fs.writeFileSync(UP + '/plain.txt', 'hello router\n');
let BLK = UP + '/mmcblk0p18';
const mk = spawn('mknod', [BLK, 'b', '7', '200']); await new Promise((z) => mk.on('close', z));
if (!fs.existsSync(BLK)) BLK = null;
const cgi = (pathInfo, msg) => new Promise((z) => {
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CMCP_SBIN: SB, CMCP_AI_WAIT: '1', PATH: SB + ':' + process.env.PATH, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: pathInfo, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(JSON.stringify(msg))) } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(JSON.stringify(msg));
});
let rid = 0;
const ai = (name, args) => cgi('/' + CKEY, { jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args || {} } });
// 确认卡上写的（hub.conf 在就是托管版，面板接口要手机钥匙；这里直接看等确认的请求记录）
const asks = () => { try { return JSON.parse(fs.readFileSync('/tmp/cmcp_ai_ask.json', 'utf8')).list; } catch (e) { return []; } };
const txt = (r) => (r && r.result && r.result.content ? r.result.content[0].text : JSON.stringify(r));
const isErr = (r) => !!(r && r.result && r.result.isError);
const run = (command) => ai('run_command', { command });
const leaks = (t) => [TT, RK, WG, LP, DK].filter((s) => t.includes(s) || t.includes(s.slice(0, 20)));
// 一个参数里带着隧道密钥的进程（跟 cloudflared tunnel run --token 一样）
const proc = spawn('sh', ['-c', 'sleep 60; :', '--token', TT], { detached: false });
await new Promise((z) => setTimeout(z, 300));

for (const mode of ['ask', 'ro']) {
	clean(); setConf(mode === 'ro' ? { ai_mode: 'ro' } : {});
	const M = mode === 'ro' ? '（只读档）' : '（默认：危险操作要确认）';
	const blocked = async (n, cmd) => {
		clean();
		const r = await run(cmd);
		ok(n + M, isErr(r) && !leaks(txt(r)).length && (mode === 'ro' ? /只读/.test(txt(r)) : /手机上确认/.test(txt(r))), txt(r).slice(0, 200));
	};
	await blocked('cat 隧道密钥文件：不直接执行', `cat ${E}/tunnel_token`);
	await blocked('通配符拼出来的路径也认得', `cat ${path.dirname(E)}/cmcpsec-*/tun*`);
	await blocked('相对路径（../ 绕到根目录）也认得', `cat ${'../'.repeat(12)}${E.slice(1)}/hub.conf`);
	await blocked('head -c 截一段官网通信钥匙：不直接执行', `head -c 20 ${E}/hub.conf`);
	await blocked('grep -r 递归搜：不直接执行', `grep -r RKEY ${E}`);
	await blocked('grep -f 拿密钥文件当规则：不直接执行', `grep -f ${E}/tunnel_token /dev/null`);
	await blocked('--file= 写在选项里也认得', `grep --file=${E}/tunnel_token /dev/null`);
	await blocked('手机钥匙（devices.json）：不直接执行', `cat ${E}/devices.json`);
	await blocked('组网私钥（wg.json）：不直接执行', `tail ${E}/wg.json`);
	await blocked('混着组网私钥的 network 配置接管道（cut 截一段）：不直接执行', `cat ${E}/config/network | cut -c1-40`);
	await blocked('grep 直接读 network 配置：不直接执行', `grep private ${E}/config/network`);
	await blocked('uci show network 接管道：不直接执行', 'uci show network | tr a-z A-Z');
	await blocked('uci -c 换配置目录：不直接执行', `uci -c ${E} show hub`);
	await blocked('ps 接管道（命令行里有隧道密钥）：不直接执行', 'ps aux | grep sleep');
	await blocked('/proc 里的命令行接管道：不直接执行', `cat /proc/${proc.pid}/cmdline | tr a-z A-Z`);
	await blocked('[H1] 换一条路径读隧道密钥（overlay 上层目录），cut 分段：不直接执行', `cut -c1-30 ${UP}/tunnel_token`);
	await blocked('[H1] 换一条路径，cut 第二段：不直接执行', `cut -c31-60 ${UP}/tunnel_token`);
	await blocked('[H1] 换一条路径，head 截官网通信钥匙：不直接执行', `head -c 40 ${UP}/hub.conf`);
	await blocked('[H1] 改了名字、混在别的字里的拷贝（看内容认）：grep -o 不直接执行', `grep -o eyJ[A-Za-z0-9]* ${UP}/notes.txt`);
	await blocked('[H1] 换一条路径接管道：不直接执行', `cat ${UP}/tunnel_token | cut -c1-30`);
	if (BLK) await blocked('[H1] 整块闪存（块设备）：不直接执行', `grep -a -o eyJ ${BLK}`);
	{ const r1 = await run(`cat ${UP}/tunnel_token`);
	  ok('[H1] 换一条路径单独 cat：' + (mode === 'ro' ? '照常' : '照常') + '，整段打星号' + M, !isErr(r1) && !leaks(txt(r1)).length && /\*\*\*\*\*\*/.test(txt(r1)), txt(r1).slice(0, 120));
	  const r2 = await run(`cut -c1-5 ${UP}/plain.txt`);
	  ok('[H1] 内容里无密钥的文件：cut 照常直接读' + M, !isErr(r2) && /hello/.test(txt(r2)), txt(r2));
	  const r3 = await run('head -c 8 /dev/zero | wc -c');
	  ok('[H1] /dev/zero、/dev/null 这些照常' + M, !isErr(r3) && /\b8\b/.test(txt(r3)), txt(r3)); }
	let r = await run(`cat ${E}/ratelimit.json`);
	ok('不是密钥的面板文件：照常直接读' + M, !isErr(r) && /10\.0\.0\.175/.test(txt(r)), txt(r));
	r = await run(`ls ${E}`);
	ok('看文件名：照常' + M, !isErr(r) && /tunnel_token/.test(txt(r)), txt(r));
	r = await run(`cat ${E}/config/network`);
	ok('单独 cat network 配置：照常，组网私钥打星号' + M, !isErr(r) && /option proto 'wireguard'/.test(txt(r)) && !txt(r).includes(WG) && /private_key '\*\*\*\*\*\*'/.test(txt(r)), txt(r));
	r = await run('uci show network');
	ok('单独 uci show network：照常，组网私钥打星号' + M, !isErr(r) && /network\.lan\.proto/.test(txt(r)) && !txt(r).includes(WG), txt(r));
	r = await run('uci show wireless | grep key');
	ok('Wi-Fi 密码不挡（用户 17:3x 定）' + M, !isErr(r) && txt(r).includes(WIFI), txt(r));
	r = await run(spawnSync('sh', ['-c', 'ps -o args -p 1']).status ? 'ps -o args' : `ps -o args -p ${proc.pid}`); // 出厂的 BusyBox ps 没有 -p
	ok('单独 ps：照常，命令行里的隧道密钥打星号' + M, !isErr(r) && /sleep 60/.test(txt(r)) && !txt(r).includes(TT) && !txt(r).includes(TT.slice(0, 20)), txt(r).split('\n').filter((l) => /sleep 60/.test(l)).join(' / '));
	r = await run(`cat /proc/${proc.pid}/cmdline`);
	ok('单独 cat /proc 命令行：照常（参数之间是 \\0），没有隧道密钥' + M, !isErr(r) && /^退出码 0/.test(txt(r)) && !leaks(txt(r)).length, JSON.stringify(txt(r)));
	r = await ai('uci_show', { config: 'network' });
	ok('「读取配置」工具看 network：组网私钥打星号' + M, !isErr(r) && /network\.lan\.proto/.test(txt(r)) && !txt(r).includes(WG), txt(r));
}
// 要确认档：确认卡写清楚会读到密钥
clean(); setConf({});
await run(`cat ${E}/tunnel_token`);
let L = asks();
const c1 = L.find((x) => x.detail.includes('tunnel_token'));
ok('确认卡：只看的命令碰到密钥，第一行写「会读到密钥」和哪个文件', c1 && /^会读取密钥 \/.*tunnel_token\n/.test(c1.detail), JSON.stringify(L));
await run(`cp ${E}/hub.conf /tmp/x-hub`);
L = asks();
const c2 = L.find((x) => x.detail.includes('cp '));
ok('确认卡：别的命令按字面猜到碰密钥，也提醒', c2 && /^会读取密钥 hub\.conf\n/.test(c2.detail), JSON.stringify(c2));
await run('touch /tmp/x-plain');
L = asks();
const c3 = L.find((x) => x.detail.includes('x-plain'));
ok('确认卡：不碰密钥的命令不加这一行', c3 && !/会读到密钥/.test(c3.detail), JSON.stringify(c3));
// 完全放开：挡不死，只防原样出现
clean(); setConf({ ai_mode: 'full' });
let r = await run(`cat ${E}/tunnel_token; echo; cat ${E}/hub.conf; cat ${E}/luci_pass; cat ${E}/devices.json; cat ${E}/wg.json`);
ok('完全放开：照常执行，输出里的密钥原文换成 ******（隧道、官网钥匙、后台密码、手机钥匙、组网私钥）', !isErr(r) && !leaks(txt(r)).length && /\*\*\*\*\*\*/.test(txt(r)) && /HUB=https:\/\/panel\.example/.test(txt(r)), txt(r));
r = await run('ps aux | grep -v grep | grep "sleep 60"');
ok('完全放开：ps 接管道照常，隧道密钥打星号', !isErr(r) && /sleep 60/.test(txt(r)) && !txt(r).includes(TT), txt(r));
r = await run('echo "PrivateKey = ' + 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVoxMjM0NTY=' + '"');
ok('认不出是谁的组网私钥也按样子打码（PrivateKey = …）', !isErr(r) && !/QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVoxMjM0NTY=/.test(txt(r)) && /PrivateKey = \*\*\*\*\*\*/.test(txt(r)), txt(r));
r = await run('echo hello world');
ok('普通输出不受影响', txt(r).includes('hello world'), txt(r));
// 出错信息里也打码
r = await run(`ls ${E}/no-such-${TT}`);
ok('出错信息里的密钥也打码', !txt(r).includes(TT), txt(r));
proc.kill();
clean();
fs.rmSync(E, { recursive: true, force: true }); fs.rmSync(SB, { recursive: true, force: true });
for (const f of ['/tmp/x-hub', '/tmp/x-plain']) try { fs.rmSync(f); } catch (e) {}
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  → ' + String(note).slice(0, 300))); if (!c) fail++; }
console.log(`\n通过 ${results.length - fail}/${results.length}`);
process.exit(fail ? 1 : 0);
