// 强制更新装失败宽限 7 天（用户 12/03）：路由器 update_check 带上 ufail（次数、原因、还剩几天、过没过期），反馈的诊断信息带上失败原因和日志
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_ufail.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpuf-'));
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30) }));
fs.writeFileSync(D + '/version', 'CODE=ai-full\nVER=6.1.1\n');
const cgi = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const NOW = Math.floor(Date.now() / 1000);
const latest = (force) => fs.writeFileSync('/tmp/cmcp_latest.json', JSON.stringify({ at: NOW, latest: '6.2.0', notes: '', force, min: '' }));
const uf = (o) => fs.writeFileSync(D + '/upd_fail', Object.entries(o).map(([k, v]) => k + '=' + v).join('\n') + '\n');
const saved = fs.existsSync('/tmp/cmcp_latest.json') ? fs.readFileSync('/tmp/cmcp_latest.json') : null;
try {
	latest(true);
	let c = await cgi('update_check');
	ok('没装失败过：没有 ufail', c.result && c.result.force === true && !('ufail' in c.result), JSON.stringify(c.result || c).slice(0, 300));
	uf({ v: '6.2.0', n: 2, first: NOW - 86400 - 60, last: NOW, why: '下载安装包失败：无法连接官网和 GitHub' });
	c = await cgi('update_check');
	const f = c.result && c.result.ufail;
	ok('装失败过：带上次数、原因', f && f.n === 2 && /无法连接官网/.test(f.why), JSON.stringify(f));
	ok('第一次失败 1 天前：宽限还剩 6 天，没过期', f && f.left === 6 && f.exp === false, JSON.stringify(f));
	uf({ v: '6.2.0', n: 5, first: NOW - 7 * 86400 - 10, last: NOW, why: 'x' });
	c = await cgi('update_check');
	ok('过了 7 天：exp，还剩 0 天', c.result.ufail && c.result.ufail.exp === true && c.result.ufail.left === 0, JSON.stringify(c.result.ufail));
	uf({ v: '6.2.0', n: 1, first: NOW - 6 * 86400 - 23 * 3600, last: NOW, why: 'x' });
	c = await cgi('update_check');
	ok('6 天 23 小时：还剩 1 天、没过期', c.result.ufail && c.result.ufail.left === 1 && c.result.ufail.exp === false, JSON.stringify(c.result.ufail));
	uf({ v: '6.2.0', n: 1, first: '', last: NOW, why: 'x' });
	c = await cgi('update_check');
	ok('当时路由器时间不对没记第一次失败的时间：按今天算，还剩 7 天', c.result.ufail && c.result.ufail.left === 7 && !c.result.ufail.exp, JSON.stringify(c.result.ufail));
	uf({ v: '6.1.9', n: 3, first: NOW - 10 * 86400, last: NOW, why: 'x' });
	c = await cgi('update_check');
	ok('失败的是别的版本：不算（新发的强制版本从头算）', !('ufail' in c.result), JSON.stringify(c.result.ufail));
	uf({ v: '6.2.0', n: 3, first: NOW - 86400, last: NOW, why: 'x' });
	latest(false);
	c = await cgi('update_check');
	ok('不是强制更新：不带 ufail（普通更新照旧能「以后再说」）', c.result && !c.result.force && !('ufail' in c.result), JSON.stringify(c.result).slice(0, 200));
	uf({ v: '6.2.0', n: 3, first: NOW - 86400, last: NOW, why: '新版没能正常启动' });
	fs.writeFileSync(D + '/upd_fail.log', Array.from({ length: 60 }, (_, i) => '第 ' + i + ' 行 更新日志').join('\n'));
	c = await cgi('feedback_diag');
	const t = (c.result && c.result.text) || '';
	ok('反馈的诊断信息：带上没装上的版本、次数、原因', /更新安装失败 v6\.2\.0 · 3 次 · 新版没能正常启动/.test(t), t.slice(-300));
	ok('反馈的诊断信息：日志只带最后一段（官网诊断信息最多 1500 字）', /第 59 行/.test(t) && !/第 0 行/.test(t) && t.length <= 1500, t.length);
	uf({ v: '6.2.0', n: 3, first: NOW - 40 * 86400, last: NOW - 40 * 86400, why: '很久以前' });
	c = await cgi('feedback_diag');
	ok('30 天以前失败的：诊断信息不再带', !/更新没装上/.test((c.result && c.result.text) || ''));
} finally {
	if (saved) fs.writeFileSync('/tmp/cmcp_latest.json', saved); else fs.rmSync('/tmp/cmcp_latest.json', { force: true });
	fs.rmSync(D, { recursive: true, force: true });
}
console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
process.exit(results.every((r) => r[1]) ? 0 : 1);
