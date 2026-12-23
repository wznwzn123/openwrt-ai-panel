// 12/06 接入 AI：AI 握手时记下名字（ai_seen）、面板 ai_clients 读出来；手机面板不算；名字乱写的不记；最多 8 个；调工具更新时间（同一个 User-Agent）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_aiseen.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpas-'));
const TOK = 'tok' + 'a'.repeat(30), T = '/tmp/cmcp_ai_seen.json', E = D + '/ai_seen.json';
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: TOK }));
fs.writeFileSync(D + '/version', 'CODE=ai-full\nVER=6.2.0\n');
const cgi = (method, params, client, ua) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params || {}, ...(client ? { client } : {}) });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), HTTP_USER_AGENT: ua || 'test-ua' } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const clients = async () => (await cgi('panel/ai_clients', {}, 'panel')).result;
const rd = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
try {
	fs.rmSync(T, { force: true });
	let r = await clients();
	ok('还没有 AI 连过：空列表，带权限档位', r && Array.isArray(r.list) && r.list.length === 0 && r.mode === 'ask' && r.ai === true, JSON.stringify(r));
	await cgi('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '0.1.0' } }, null, 'Claude-User');
	r = await clients();
	ok('AI 握手：记下名字、版本、时间', r.list.length === 1 && r.list[0].n === 'claude-ai' && r.list[0].v === '0.1.0' && Math.abs(r.list[0].t - Date.now() / 1000) < 10, JSON.stringify(r.list));
	ok('新的 AI：内存和闪存都写（重启后还记得）', rd(T)?.length === 1 && rd(E)?.length === 1);
	ok('闪存里不存 User-Agent', !JSON.stringify(rd(E)).includes('Claude-User') && JSON.stringify(rd(T)).includes('Claude-User'));
	await cgi('initialize', { clientInfo: { name: 'panel-ish' } }, 'panel', 'Mozilla');
	ok('手机面板握手不算', (await clients()).list.length === 1);
	await cgi('initialize', { clientInfo: { name: 'x"<script>' } }, null, 'bad');
	await cgi('initialize', { clientInfo: { name: 'y'.repeat(61) } }, null, 'bad2');
	await cgi('initialize', { clientInfo: {} }, null, 'bad3');
	ok('名字带引号尖括号、太长、没有名字：不记', (await clients()).list.length === 1, JSON.stringify((await clients()).list));
	await cgi('initialize', { clientInfo: { name: '豆包 Desktop', version: '2.1' } }, null, 'Doubao/2.1');
	r = await clients();
	ok('中文名字照记，按时间新的排前面', r.list.length === 2 && r.list.some((x) => x.n === '豆包 Desktop'), JSON.stringify(r.list));
	// 调工具：同一个 User-Agent 更新时间（1 分钟最多一次）
	const l = rd(T); l.forEach((x) => { if (x.n === 'claude-ai') x.t -= 3600; }); fs.writeFileSync(T, JSON.stringify(l));
	const ft0 = rd(E).find((x) => x.n === 'claude-ai').ft;
	await cgi('tools/call', { name: 'router_status', arguments: {} }, null, 'Claude-User');
	r = await clients();
	const c = r.list.find((x) => x.n === 'claude-ai');
	ok('调工具：按 User-Agent 更新这个 AI 的时间', c && Date.now() / 1000 - c.t < 10, JSON.stringify(r.list));
	ok('调工具不写闪存（一天内）', rd(E).find((x) => x.n === 'claude-ai').ft === ft0);
	await new Promise((z) => setTimeout(z, 1100)); // 时间按秒记：同一秒里的谁排前面不一定
	await cgi('tools/call', { name: 'router_status', arguments: {} }, null, 'unknown-ua');
	r = await clients();
	ok('12/08 没握手过的 User-Agent 调工具：也记一笔，认不出写「AI」', r.list.length === 3 && r.list[0].n === 'AI', JSON.stringify(r.list));
	await cgi('initialize', { clientInfo: { name: 'Some Client', version: '2.0' } }, null, 'unknown-ua');
	r = await clients();
	ok('12/08 同一个 User-Agent 后来握手报了名字：换成真名字，不另起一行', r.list.length === 3 && r.list.some((x) => x.n === 'Some Client') && !r.list.some((x) => x.n === 'AI'), JSON.stringify(r.list));
	for (let i = 0; i < 10; i++) await cgi('initialize', { clientInfo: { name: 'ai-' + i } }, null, 'ua-' + i);
	ok('最多记 8 个', (await clients()).list.length === 8);
	fs.rmSync(T, { force: true });
	ok('重启后（内存里的没了）照样从闪存读出来', (await clients()).list.length === 8);
	// 12/08 用户：V5 之前就连着的 Claude 一直写「还没有 AI 连上」（没记录、路由器重启过）：调工具就记成 Claude
	fs.rmSync(T, { force: true }); fs.rmSync(E, { force: true });
	await cgi('tools/call', { name: 'router_status', arguments: {} }, null, 'Claude-User');
	r = await clients();
	ok('12/08 以前连上的 Claude（没有记录）调工具：记成 Claude', r.list.length === 1 && r.list[0].n === 'Claude' && Date.now() / 1000 - r.list[0].t < 10, JSON.stringify(r.list));
	await cgi('tools/call', { name: 'router_status', arguments: {} }, null, 'openai-mcp/1.0');
	ok('12/08 ChatGPT 的 User-Agent：记成 ChatGPT', (await clients()).list.some((x) => x.n === 'ChatGPT'));
	await cgi('tools/call', { name: 'router_status', arguments: {} }, 'panel', 'Mozilla/5.0');
	ok('12/08 手机面板调接口不算', (await clients()).list.length === 2);
	const src = fs.readFileSync('../src/mcp/26-backup.uc', 'utf8');
	ok('ai_clients 不在任何子账号权限组里（只有主账号能看）', !/'ai_clients'/.test(src));
} finally {
	fs.rmSync(D, { recursive: true, force: true }); fs.rmSync(T, { force: true });
}
let bad = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ← ' + (note ?? ''))); if (!c) bad++; }
console.log(bad ? `失败 ${bad}/${results.length}` : `${results.length}/${results.length} 通过`);
process.exit(bad ? 1 : 0);
