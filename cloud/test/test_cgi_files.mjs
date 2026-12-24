// 12/06 面板文件被改过 / 修复面板：接口 files_state、通知里的 files、反馈诊断信息、update_start 的 repair
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_files.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpfs-'));
const TOK = 'tok' + 'f'.repeat(30);
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: TOK }));
fs.writeFileSync(D + '/version', 'CODE=ai-full\nVER=6.2.0\n');
const cgi = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const err = (r) => (r && r.error && (r.error.message || '')) || '';
try {
	let r = await cgi('files_state');
	ok('还没核对过：0 个、没有存过的', r.result && r.result.n === 0 && r.result.at === 0 && Array.isArray(r.result.files) && r.result.files.length === 0 && Array.isArray(r.result.kept) && r.result.kept.length === 0, JSON.stringify(r).slice(0, 300));
	fs.writeFileSync(D + '/files.state', 'not json');
	r = await cgi('files_state');
	ok('状态文件坏了：当成 0 个，不出错', r.result && r.result.n === 0, JSON.stringify(r).slice(0, 300));
	fs.writeFileSync(D + '/files.state', JSON.stringify({ at: 1765000000, n: 2, files: 'x' }));
	r = await cgi('files_state');
	ok('files 不是列表：当成 0 个', r.result && r.result.n === 0, JSON.stringify(r).slice(0, 300));
	fs.writeFileSync(D + '/files.state', JSON.stringify({ at: 1765000000, n: 2, files: [{ f: 'usr/sbin/cmcp-a', w: 'changed' }, { f: 'www-claude-mcp/panel/index.html', w: 'missing' }] }));
	fs.mkdirSync(D + '/modified/usr/sbin', { recursive: true });
	fs.writeFileSync(D + '/modified/usr/sbin/cmcp-a.gz', 'x');
	fs.writeFileSync(D + '/modified/.at', '2026-12-06 18:30\n');
	r = await cgi('files_state');
	const f = r.result || {};
	ok('改过 2 个：路径和怎么了（改过 / 被删了）', f.n === 2 && f.at === 1765000000 && f.files[0].f === 'usr/sbin/cmcp-a' && f.files[1].w === 'missing', JSON.stringify(f));
	ok('存过的改动：列出路径（去掉 .gz）和时间', f.kept && f.kept.length === 1 && f.kept[0] === 'usr/sbin/cmcp-a' && f.kat === '2026-12-06 18:30', JSON.stringify(f));
	fs.writeFileSync(D + '/files.state', JSON.stringify({ at: 1765000000, n: 40, files: Array.from({ length: 40 }, (_, i) => ({ f: 'usr/sbin/cmcp-x' + i, w: 'changed' })) }));
	r = await cgi('files_state');
	ok('很多个：数量照实写，列表最多 30 个', r.result && r.result.n === 40 && r.result.files.length === 30, JSON.stringify(r.result).slice(0, 120));
	fs.writeFileSync(D + '/files.state', JSON.stringify({ at: 1765000000, n: 2, files: [{ f: 'usr/sbin/cmcp-a', w: 'changed' }, { f: 'www-claude-mcp/panel/index.html', w: 'missing' }] }));
	r = await cgi('notices', {});
	ok('通知接口带上 files（面板「待处理」用）', r.result && r.result.files && r.result.files.n === 2, JSON.stringify(r.result && r.result.files).slice(0, 200));
	r = await cgi('feedback_diag');
	const t = (r.result && r.result.text) || '';
	ok('反馈的诊断信息：带上改过的面板文件（文件名，被删的写出来）', /面板文件被修改 2 个 cmcp-a、index\.html（已删除）/.test(t), t.slice(-200));
	fs.writeFileSync(D + '/files.state', JSON.stringify({ at: 1765000000, n: 0, files: [] }));
	r = await cgi('feedback_diag');
	ok('没改过：诊断信息不写这一行', !/面板文件改过/.test((r.result && r.result.text) || ''));
	r = await cgi('update_start', { channel: 'repair' });
	ok('修复面板也要确认', /需要确认/.test(err(r)), JSON.stringify(r).slice(0, 200));
	r = await cgi('update_start', { channel: 'repair', confirm: 'UPDATE' });
	ok('修复面板走 cmcp-update start repair（这台测试机上没有它：说清楚）', /无法开始更新 路由器上没有 cmcp-update/.test(err(r)) || (r.result && r.result.started), JSON.stringify(r).slice(0, 200));
	const src = fs.readFileSync('../src/mcp/32-compat.uc', 'utf8') + fs.readFileSync('../src/mcp/26-backup.uc', 'utf8');
	ok('子账号：修复面板要「系统操作」权限（跟一键更新一样），files_state 也在系统操作里', /a\?\.channel != 'repair'/.test(src) && /'update_start', 'files_state'/.test(src));
	ok("修复面板传给 cmcp-update 的是写死的 'repair'（不拼用户给的内容）", /let arg = a\.channel == 'repair' \? 'repair' : 'stable'/.test(src));
} finally {
	fs.rmSync(D, { recursive: true, force: true });
}
let bad = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ← ' + (note ?? ''))); if (!c) bad++; }
console.log(bad ? `失败 ${bad}/${results.length}` : `${results.length}/${results.length} 通过`);
process.exit(bad ? 1 : 0);
