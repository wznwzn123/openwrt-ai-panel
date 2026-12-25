// #112 程序出错自动上报（路由器接口程序）：接口程序自己的错（Reference / Type / Syntax error）面板写中文 + 原文放括号，
// 开着兼容上报：交给 cmcp-compat 记成「程序出错」（bug）、第一次碰到马上在后台报一次（10 分钟最多一次、一天最多 4 次），同一种错一小时最多记一次；
// 关着兼容上报：不记不报，写「可以在问题反馈里告诉开发者」；die() 给用户看的话照原样；AI 工具一样
// 用一份改过的接口程序（加一个会出错的 bugtest 方法），不改正式的代码
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_bug.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpbug-')), CFG = E + '/config', SB = E + '/sbin', LOG = E + '/compat.log', PE = E + '/prog_err.json';
fs.mkdirSync(CFG, { recursive: true }); fs.mkdirSync(SB);
const TOK = 'tok' + 'b'.repeat(30);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
// 假的 cmcp-compat：把参数记下来
fs.writeFileSync(SB + '/cmcp-compat', '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(LOG) + '\n', { mode: 0o755 });
const LKF = '/etc/claude-mcp/local.key', LK0 = fs.existsSync(LKF);
if (!LK0) { fs.mkdirSync('/etc/claude-mcp', { recursive: true }); fs.writeFileSync(LKF, 'k'.repeat(40) + '\n'); }
const LK = fs.readFileSync(LKF, 'utf8').trim();
// 改过的接口程序：加一个 bugtest 方法和一个 AI 工具，按参数出不同的错
const src = fs.readFileSync(path.resolve('../src/www/cgi-bin/mcp'), 'utf8');
const inj = `P.bugtest = function(a) {
	if (a.k == 'ref') return zz_undeclared_x(1);
	if (a.k == 'type') { let f = 5; return f(); }
	if (a.k == 'json') return json('{bad');
	die('普通的错：' + a.k);
};
T.bugtool = function(a) { return zz_undeclared_y(); };
`;
const at = src.indexOf('\nfunction handle(msg)');
if (at < 0) throw new Error('接口程序里找不到 handle');
const CGI = E + '/mcp';
fs.writeFileSync(CGI, src.slice(0, at + 1) + inj + src.slice(at + 1));
const cgi = (msg) => new Promise((z) => {
	const body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(CGI)], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_PE_F: PE, PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => (out += x)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const panel = (k) => cgi({ jsonrpc: '2.0', id: 1, method: 'panel/bugtest', params: { k }, client: 'panel', dev: 'local.' + LK });
const err = (r) => r.error?.message || '';
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const log = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean) : []);
try {
	let r = await panel('ref');
	ok('程序出错：面板写中文 已报告开发者 + 原文', err(r) === '路由器程序出错 已报告开发者（Reference error: access to undeclared variable zz_undeclared_x）', JSON.stringify(r).slice(0, 400));
	await W(800);
	let l = log();
	ok('交给 cmcp-compat 记成 bug：接口名 + 错误', l.includes('fail bug bugtest：Reference error: access to undeclared variable zz_undeclared_x'), JSON.stringify(l));
	ok('第一次碰到：马上在后台报一次', l.filter((x) => x === 'send now').length === 1, JSON.stringify(l));
	r = await panel('ref'); await W(500);
	ok('同一种错一小时内再来：照样显示 不再记 不再报', /已报告开发者/.test(err(r)) && log().length === 2, JSON.stringify(log()));
	r = await panel('type'); await W(800);
	l = log();
	ok('带值的「got 5 instead」去掉', /^路由器程序出错 已报告开发者（Type error: (`f`|left-hand side) is not a function）$/.test(err(r)) && l.some((x) => /^fail bug bugtest：Type error: (`f`|left-hand side) is not a function$/.test(x)) /* 22.03 自带的老版 ucode 报错里不带名字 */, err(r));
	ok('10 分钟内第二种新错：记下 但不再马上报', l.filter((x) => x === 'send now').length === 1, JSON.stringify(l));
	r = await panel('json');
	ok('json 解析没接住也算（Syntax error）', /^路由器程序出错 已报告开发者（Syntax error: Failed to parse JSON string/.test(err(r)), err(r));
	r = await panel('abc');
	ok('die() 给用户看的话照原样', err(r) === '普通的错：abc', err(r));
	const st = JSON.parse(fs.readFileSync(PE, 'utf8'));
	ok('记录在内存文件里：只有错误和时间', Object.keys(st).filter((k) => k.startsWith('k:')).length === 3 && st.n === 1 && st.sent > 0, JSON.stringify(st));
	// 10 分钟过了：新的错又马上报；一天最多 4 次
	for (let i = 0; i < 5; i++) {
		const s = JSON.parse(fs.readFileSync(PE, 'utf8')); s.sent = 1; fs.writeFileSync(PE, JSON.stringify(s));
		const t = (await cgi({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'bugtool', arguments: {} }, client: 'panel', dev: 'local.' + LK }));
		if (i === 0) ok('AI 工具出错：同样的中文 + 原文', /^出错：路由器程序出错 已报告开发者（Reference error: access to undeclared variable zz_undeclared_y）$/.test(t.result?.content?.[0]?.text || ''), JSON.stringify(t));
		const s2 = JSON.parse(fs.readFileSync(PE, 'utf8')); for (const k of Object.keys(s2)) if (k.startsWith('k:')) delete s2[k]; fs.writeFileSync(PE, JSON.stringify(s2));
	}
	await W(800);
	ok('一天最多马上报 4 次', log().filter((x) => x === 'send now').length === 4, JSON.stringify(log()));
	// 最多记 30 种
	const s3 = { day: Math.floor(Date.now() / 1000), n: 4, sent: Math.floor(Date.now() / 1000) };
	for (let i = 0; i < 40; i++) s3['k:x' + i] = 100 + i;
	fs.writeFileSync(PE, JSON.stringify(s3));
	await panel('ref');
	const s4 = JSON.parse(fs.readFileSync(PE, 'utf8'));
	ok('最多记 30 种（旧的先删）', Object.keys(s4).filter((k) => k.startsWith('k:')).length === 30 && !('k:x0' in s4) && Object.keys(s4).some((k) => /zz_undeclared_x/.test(k)), Object.keys(s4).length);
	// 关了兼容上报：不记不报
	fs.writeFileSync(E + '/compat_off', '');
	fs.rmSync(PE); fs.rmSync(LOG, { force: true });
	r = await panel('ref'); await W(500);
	ok('关了兼容上报：写「可以在问题反馈里告诉开发者」', err(r) === '路由器程序出错 可在问题反馈中报告（Reference error: access to undeclared variable zz_undeclared_x）', err(r));
	ok('关了兼容上报：不记不报', log().length === 0 && !fs.existsSync(PE), JSON.stringify(log()));
	// 申请了尝鲜（关了兼容上报也报，跟 cmcp-compat 一样）
	fs.writeFileSync(E + '/beta_want', '1');
	r = await panel('ref'); await W(800);
	ok('申请了尝鲜：照样记、照样报', /已报告开发者/.test(err(r)) && log().includes('send now'), JSON.stringify(log()));
	// 正式代码里的接口都走 emsg
	const rpc = fs.readFileSync('../src/mcp/90-rpc.uc', 'utf8');
	ok('接口程序里出错的地方都换成 emsg', !/rpc_error\(id, [^)]*type\(e\) == 'object' \? e\.message/.test(rpc) && (rpc.match(/emsg\(e, /g) || []).length >= 5);
	const cc = fs.readFileSync('../src/bin/cmcp-compat', 'utf8');
	ok('cmcp-compat 认 bug 这一类', /'wifi', 'bug', 'other'/.test(cc));
} catch (e) { ok("没跑完：" + e.message, false); } finally {
	fs.rmSync(E, { recursive: true, force: true });
	if (!LK0) fs.rmSync(LKF, { force: true });
}
let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (c) pass++; }
console.log((pass === results.length ? '通过 ' : '失败 ') + pass + '/' + results.length);
process.exit(pass === results.length ? 0 : 1);
