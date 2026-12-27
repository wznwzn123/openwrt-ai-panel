// OpenClash 重启的通知写清楚谁做的（用户 12/28 00:06）：面板、AI、开放 API 真正去重启的地方留记号 /tmp/cmcp_ocwhy（时间|写什么），看门狗来读（tests/update/wdoc.sh）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_ocwhy.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); };
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpow-')), E = D + '/etc', CFG = D + '/config', INI = D + '/init.d', OC = D + '/oc', W = D + '/why', SB = D + '/sbin';
for (const d of [E, CFG, INI, SB, OC + '/custom']) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(INI + '/openclash', '#!/bin/sh\nexit 0\n', { mode: 0o755 }); fs.writeFileSync(INI + '/dnsmasq', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(CFG + '/openclash', "config openclash 'config'\n\toption enable '1'\n\toption enable_custom_clash_rules '1'\n");
fs.writeFileSync(OC + '/custom/openclash_custom_rules.list', 'rules:\n- MATCH,DIRECT\n');
const TOKEN = 'tok' + 'q'.repeat(30), CKEY = 'k'.repeat(40);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, ai_mode: 'full', uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, init_dir: INI, custom_dir: OC + '/custom' }));
const cgi = (pi, msg) => new Promise((z) => {
	const b = JSON.stringify(msg), p = spawn('sh', ['-c', UC + ` -L '${path.resolve('test/fake')}/*.uc' ` + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_OCWHY: W, CMCP_NG: D + '/ng', CMCP_AN: D + '/an', CMCP_UCI_DIR: CFG, CMCP_UCI_PY: path.resolve('test/fake/uci.py'), PATH_INFO: pi, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(b);
});
const why = async (f) => { fs.rmSync(W, { force: true }); const t0 = Math.floor(Date.now() / 1000), r = await f(); if (!fs.existsSync(W)) return ['没有', r]; const [t, ...x] = fs.readFileSync(W, 'utf8').split('|'); return [+t >= t0 && +t <= t0 + 30 ? x.join('|') : '时间不对 ' + t, r]; };
const tool = (pi, name, a, client) => () => cgi(pi, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a || {} }, ...(client ? { client } : {}) });
const P = (m, a) => () => cgi('/' + TOKEN, { jsonrpc: '2.0', id: 1, method: 'panel/' + m, params: a || {}, client: 'panel' });
const eq = async (n, f, want) => { const [g, r] = await why(f); ok(n + ' → ' + want, g === want, [g, JSON.stringify(r).slice(0, 200)]); };
try {
	await eq('面板 首页重启', P('quick', { action: 'restart' }), '面板操作 重启');
	await eq('面板 清 DNS 缓存不算', P('quick', { action: 'flush_dns' }), '没有');
	await eq('面板 停止不算', P('quick', { action: 'stop' }), '没有');
	await eq('面板 工具里重启', tool('/' + TOKEN, 'restart_openclash', {}, 'panel'), '面板操作 重启');
	await eq('面板 服务列表里重启', tool('/' + TOKEN, 'service_control', { name: 'openclash', action: 'restart' }, 'panel'), '面板操作 重启');
	await eq('面板 重启别的服务不算', tool('/' + TOKEN, 'service_control', { name: 'dnsmasq', action: 'restart' }, 'panel'), '没有');
	await eq('面板 修改自定义规则', tool('/' + TOKEN, 'set_custom_rules', { content: 'rules:\n- DOMAIN,a.com,DIRECT\n' }, 'panel'), '面板操作 修改自定义规则');
	await eq('只保存规则不重启不算', tool('/' + TOKEN, 'set_custom_rules', { content: 'rules:\n- DOMAIN,b.com,DIRECT\n', apply: false }, 'panel'), '没有');
	await eq('面板 切换运行模式', P('run_mode', { mode: 'fake-ip' }), '面板操作 切换运行模式');
	await eq('AI 重启', tool('/' + CKEY, 'restart_openclash'), 'AI 操作 重启');
	await eq('AI 修改自定义规则', tool('/' + CKEY, 'set_custom_rules', { content: 'rules:\n- DOMAIN,c.com,DIRECT\n' }), 'AI 操作 修改自定义规则');
	await eq('AI 跑命令重启', tool('/' + CKEY, 'run_command', { command: 'true /etc/init.d/openclash restart' }), 'AI 操作 重启');
	await eq('AI 只看日志不算', tool('/' + CKEY, 'run_command', { command: 'tail -n 3 /tmp/openclash.log' }), '没有');
	// 每一处真正去重启的代码都要留记号：新加的重启忘了留，这里会不过
	const src = fs.readdirSync('../src/mcp').filter((f) => f.endsWith('.uc')).map((f) => [f, fs.readFileSync('../src/mcp/' + f, 'utf8').split('\n')]), bad = [];
	for (const [f, l] of src) l.forEach((x, i) => { if (/^\s*\/\//.test(x) || !/(?:bg|sh|sp_run)\(.*(?:openclash (?:restart|%s)|sp_restart_cmd\(|%s\/openclash restart)/.test(x) || /^function|return/.test(x.trim())) return; if (!/oc_mark\(/.test(l.slice(Math.max(0, i - 3), i + 1).join('\n'))) bad.push(f + ':' + (i + 1) + ' ' + x.trim().slice(0, 90)); });
	ok('每一处重启 OpenClash 的代码前面都留了记号', !bad.length, bad);
	const op = /const OC_OP = \{([\s\S]*?)\};/.exec(fs.readFileSync('../src/mcp/00-base.uc', 'utf8'))[1], all = src.map((x) => x[1].join('\n')).join('\n'), lost = [...op.matchAll(/([a-z_]+): '/g)].map((m) => m[1]).filter((k) => !new RegExp('\\b[PT]\\.' + k + ' = function').test(all));
	ok('名字表里的接口都还在', !lost.length, lost);
} finally { fs.rmSync(D, { recursive: true, force: true }); }
let bad = 0; for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ' + JSON.stringify(note))); if (!c) bad++; }
console.log(`通过 ${results.length - bad}，没通过 ${bad}`); process.exit(bad ? 1 : 0);
