// 6.4 AI 对话用 ChatGPT 账号登录（src/mcp/50-aichat.uc 的 aic_gpt_*）：假的 OpenAI，登录、换钥匙、续、Responses 格式、额度用完、断开
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_aigpt.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpaic-')), M = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpaim-')), SB = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpaib-'));
const TOKEN = 'tok' + 'a'.repeat(30), CKEY = 'k'.repeat(40), KEY = 'sk-' + 'testKEY1234567890abcdWXYZ', TT = 'eyJhIjoiZmFrZXR1bm5lbHRva2VuZm9ydGVzdGluZzEyMzQ1Njc4OTAi';
for (const f of ['/tmp/cmcp_ai_ask.json', '/tmp/cmcp_sudo.json']) try { fs.rmSync(f); } catch (e) {}
const setConf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: SB + '/uci', uci_dir: E, ...x }));
setConf({});
fs.writeFileSync(E + '/tunnel_token', TT);
fs.writeFileSync(SB + '/uci', '#!/bin/sh\nexit 1\n', { mode: 0o755 });
fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$1|$2|$3" >> ${SB}/push\n`, { mode: 0o755 });
const pushes = () => { try { return fs.readFileSync(SB + '/push', 'utf8'); } catch (e) { return ''; } };
fs.writeFileSync(M + '/meminfo', 'MemTotal: 500000 kB\nMemAvailable: 300000 kB\n');
fs.writeFileSync('/tmp/cmcp_sudo.json', JSON.stringify({ ['s'.repeat(32)]: { exp: Math.floor(Date.now() / 1000) + 3000, dev: '', kind: 'pw' } }));
const SU = 's'.repeat(32);

import { createHash } from 'crypto';
const reqs = []; let plan = [], tok = { n: 0, live: 'AT0', rt: 'RT0-abcdefghijklmnop', scope: 'openid resource.invoke chatgpt.tokens.use.direct', aud: null, nonce: null, exp: 3600, bad: null, used: new Set(), nomodel: false };
const jwt = (o) => 'aaa.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.sig';
const srv = http.createServer((q, res) => {
	let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
		const f = Object.fromEntries(new URLSearchParams(b)); let j = null; try { j = JSON.parse(b); } catch (e) {}
		reqs.push({ u: q.url, h: q.headers, f, j, raw: b });
		const J = (st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (q.url === '/auth/oauth/token') {
			if (tok.bad) return J(400, { error: tok.bad });
			if (f.grant_type === 'refresh_token' && f.refresh_token !== tok.rt) return J(400, { error: 'invalid_grant' });
			if (f.grant_type === 'authorization_code') { if (tok.used.has(f.code) || f.client_id === 'dynamic_agent_client') return J(400, { error: 'invalid_grant' }); tok.used.add(f.code); }
			tok.n++; tok.live = 'AT' + tok.n + '-' + 'x'.repeat(40); tok.rt = 'RT' + tok.n + '-abcdefghijklmnop';
			return J(200, { access_token: tok.live, refresh_token: tok.rt, expires_in: tok.exp, scope: tok.scope, token_type: 'Bearer', id_token: jwt({ iss: 'x', aud: tok.aud || f.client_id, nonce: tok.nonce, email: 'zhangsan@gmail.com', exp: Math.floor(Date.now() / 1000) + 600 }) });
		}
		if (q.url === '/auth/oauth/revoke') return J(200, {});
		if (q.headers.authorization !== 'Bearer ' + tok.live) return J(401, { error: { message: 'bad token' } });
		if (/models/.test(q.url) && tok.nomodel) return J(503, { error: { message: 'busy' } });
		if (/models/.test(q.url)) return J(200, { data: [{ id: 'gpt-8.1-sol' }, { id: 'gpt-image-3' }, { id: 'gpt-8.1' }] });
		const p = plan.shift(); if (!p) return J(500, {});
		if (p.st) return J(p.st, p.body);
		res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const x of p) res.write('event: ' + x.type + '\ndata: ' + JSON.stringify(x) + '\n\n'); res.end();
	});
});
await new Promise((z) => srv.listen(0, '127.0.0.1', z));
const BASE = 'http://127.0.0.1:' + srv.address().port;
const ENV = { CMCP_SBIN: SB, CMCP_AIC_D: M + '/aic', CMCP_AIC_U: BASE, CMCP_AIC_LO: '1', CMCP_AIC_PX: '', CMCP_MEMINFO: M + '/meminfo', CMCP_SEAL_K: M + '/seal/k', CLAUDE_MCP_CONF: E + '/config.json', SCRIPT_FILENAME: M + '/mcp', PATH: SB + ':' + process.env.PATH };
fs.writeFileSync(M + '/mcp', `#!/bin/sh\nexec env ${UC} ${path.resolve('../src/www/cgi-bin/mcp')}\n`);
const cgi = (pi, msg) => new Promise((z) => {
	const p = spawn('sh', ['-c', UC + ' ' + path.resolve('../src/www/cgi-bin/mcp')], { env: { ...process.env, ...ENV, PATH_INFO: pi, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(JSON.stringify(msg))) } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(JSON.stringify(msg));
});
let rid = 0; const seen = [];
const P = async (m, a) => { const r = await cgi('/' + TOKEN, { jsonrpc: '2.0', id: ++rid, method: 'panel/' + m, params: a || {}, client: 'panel' }); seen.push(JSON.stringify(r)); return r.error ? { err: r.error.message } : r.result ?? r; };
const wait = async (cid, f, ms = 15000) => { const t = Date.now(); let r; while (Date.now() - t < ms) { r = await P('aic_poll', { cid, after: 0 }); if (f(r)) return r; await sleep(150); } return { ...r, timeout: true }; };
const done = (cid, ms) => wait(cid, (r) => !r.on, ms);
const cat = () => fs.readFileSync(E + '/aichat.json', 'utf8');

let r = await P('aic_gpt_start'); ok('没确认本人不能登录', /请先验证身份/.test(r.err), r);
{ // 托管版也能登录（用户 12/23 21:50）：用一台已登录的手机（带钥匙）去问，不带的本来就进不来
	const H0 = 'HUB=http://127.0.0.1:9\nSUB=abcdefgh\n', dk = 'abcd2345.' + 'd'.repeat(32), sf = '/tmp/cmcp_sudo.json', s0 = fs.readFileSync(sf, 'utf8'), S2 = 't'.repeat(32), H = async (p) => cgi('/' + TOKEN, { jsonrpc: '2.0', id: 1, method: 'panel/aic_gpt_start', params: p, client: 'panel', dev: dk });
	fs.writeFileSync(E + '/hub.conf', H0); fs.writeFileSync(E + '/devices.json', JSON.stringify({ abcd2345: { s: 'd'.repeat(32), emerg: true, name: 'x', at: 1 } })); fs.writeFileSync(sf, JSON.stringify({ ...JSON.parse(s0), [S2]: { exp: Math.floor(Date.now() / 1000) + 3000, dev: 'abcd2345', kind: 'pw' } }));
	r = await H({}); ok('托管版：没确认本人照样不行', /请先验证身份/.test((r.error || {}).message), r);
	r = await H({ sudo: S2 }); ok('托管版也能用 ChatGPT 账号登录', !r.error && /\/authorize\?/.test(r.result.url), r);
	fs.rmSync(E + '/hub.conf'); fs.rmSync(E + '/devices.json'); fs.writeFileSync(sf, s0);
}
fs.writeFileSync(E + '/remote.json', '{"off":["gpt"]}'); r = await cgi('/' + TOKEN, { jsonrpc: '2.0', id: 1, method: 'panel/aic_gpt_start', params: { sudo: SU }, client: 'panel' }); ok('远程开关关掉：说清楚', /账号登录已暂停/.test((r.error || {}).message), r); fs.rmSync(E + '/remote.json');
r = await P('aic_gpt_start', { sudo: SU }); let u = new URL(r.url), g = u.searchParams;
ok('登录网址照 OpenAI 的写法', u.pathname === '/auth/authorize' && g.get('client_id') === 'dynamic_agent_client' && g.get('agent_name_hint') === 'OpenWrt AI Panel' && g.get('redirect_uri') === 'http://127.0.0.1:1455/auth/callback' && g.get('response_type') === 'code' && g.get('resource') === 'https://api.openai.com/v1' && /offline_access resource.invoke chatgpt.tokens.use.direct$/.test(g.get('scope')) && !g.has('ext_agent_host_id') && g.get('code_challenge_method') === 'S256', r);
const cb = (o) => 'http://127.0.0.1:1455/auth/callback?' + new URLSearchParams(o);
r = await P('aic_gpt_done', { sudo: SU, url: 'https://chatgpt.com/' }); ok('粘贴错网址：说要哪个', /127.0.0.1:1455/.test(r.err), r);
r = await P('aic_gpt_done', { sudo: SU, url: cb({ error: 'access_denied', state: g.get('state') }) }); ok('没点同意', /页面同意授权/.test(r.err), r);
r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'C', state: 'old', client_id: 'app_1' }) }); ok('不是这台路由器给的网址不认', /请从第 1 步/.test(r.err), r);
tok.nonce = 'wrong'; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'C1', state: g.get('state'), client_id: 'app_1' }) }); ok('信息对不上（不是这次登录的）', /返回的信息不匹配/.test(r.err), r);
tok.nonce = g.get('nonce'); tok.scope = 'openid'; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'C2', state: g.get('state'), client_id: 'app_1' }) }); ok('没同意用额度：说清楚', /但未同意使用套餐额度/.test(r.err), r);
ok('没登录成不留下', !(await P('aic_get')).list.length);
// 12/23 22:15 用户真登录：OpenAI 回 invalid_grant。存下编号、换新网址再来一次；第二次还不行就忘掉编号
{
	fs.rmSync(E + '/aichat.json'); let z = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; ok('没登记过的从头登记', z.get('client_id') === 'dynamic_agent_client', [...z]);
	tok.bad = 'invalid_grant'; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D1', state: z.get('state'), client_id: 'oaiapp_A' }) });
	const z2 = r.again && new URL(r.again).searchParams;
	ok('被拒一次：自动给新的登录网址，用登记到的编号、换新的 state', z2 && z2.get('client_id') === 'oaiapp_A' && !z2.get('agent_name_hint') && z2.get('state') !== z.get('state') && z2.get('code_challenge') !== z.get('code_challenge') && JSON.parse(cat()).gc === 'oaiapp_A', r);
	r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D1', state: z.get('state'), client_id: 'oaiapp_A' }) }); ok('用过的网址再粘贴一次不认', /请从第 1 步/.test(r.err), r);
	r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D2', state: z2.get('state'), client_id: 'oaiapp_B' }) }); ok('回来的编号变了：不收，下次重新登记', /返回的信息不匹配/.test(r.err) && !JSON.parse(cat()).gc, r);
	z = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D3', state: z.get('state'), client_id: 'oaiapp_A' }) }); let z3 = new URL(r.again).searchParams;
	r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D4', state: z3.get('state') }) }); ok('连着被拒两次：说清楚、忘掉编号', /未通过这次登录/.test(r.err) && !JSON.parse(cat()).gc, r);
	tok.bad = null; z = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; tok.nonce = z.get('nonce'); tok.scope = 'openid chatgpt.tokens.use.direct';
	tok.nomodel = true; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D5', state: z.get('state'), client_id: 'oaiapp_A' }) }); const e1 = r.err; tok.nomodel = false;
	r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D5', state: z.get('state'), client_id: 'oaiapp_A' }) }); ok('钥匙换到了、读模型没成：再点一次接着连上，不再拿用过的网址去换', !!e1 && r.ok && JSON.parse(cat()).pv.gpt.cid === 'oaiapp_A', { e1, r });
	// 12/23 22:45 用户：点了两下弹出两层，粘贴的是前一次的网址，说「上一次登录的」。哪一次的都要认
	{ const a = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams, b = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; tok.nonce = a.get('nonce');
		r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D7', state: a.get('state'), client_id: 'oaiapp_A' }) }); const f = reqs.filter((x) => x.f.code === 'D7')[0].f;
		ok('点了两次：粘贴前一次的网址也连得上，验证码用那一次的', a.get('state') !== b.get('state') && r.ok && createHash('sha256').update(f.code_verifier).digest('base64url') === a.get('code_challenge'), r);
		for (let i = 0; i < 7; i++) await P('aic_gpt_start', { sudo: SU }); const L = JSON.parse(fs.readFileSync(M + '/aic/gl.json', 'utf8')).l; L[0].at -= 1900; fs.writeFileSync(M + '/aic/gl.json', JSON.stringify({ l: L }));
		r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D8', state: L[0].state, client_id: 'oaiapp_A' }) }); ok('最多记 5 次，过了 30 分钟的不认', L.length === 5 && /已过期/.test(r.err), r); }
	reqs.length = 0; await P('aic_del', { v: 'gpt' }); ok('退出：用换钥匙的那个编号，编号也忘掉', reqs[0].f.client_id === 'oaiapp_A' && reqs[0].f.token_type_hint === 'refresh_token' && !JSON.parse(cat()).gc, reqs[0]);
	const q9 = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; r = await P('aic_gpt_done', { sudo: SU, url: cb({ code: 'D6', state: q9.get('state'), client_id: 'dynamic_agent_client' }) }); ok('没给真编号：不拿通用编号去换', /未返回编号/.test(r.err), r);
}
r = await P('aic_gpt_start', { sudo: SU }); u = new URL(r.url); g = u.searchParams; tok.nonce = g.get('nonce');
tok.scope = 'openid resource.invoke chatgpt.tokens.use.direct'; reqs.length = 0;
r = await P('aic_gpt_done', { sudo: SU, url: '  ' + cb({ code: 'C+1/=', state: g.get('state'), client_id: 'app_1' }) + '  ' });
ok('粘贴回来就连上了、自动挑模型、邮箱打码', r.ok && r.cur === 'gpt' && r.model === 'gpt-8.1' && r.list[0].em === 'zh***@gmail.com' && r.list[0].n === 'ChatGPT 账号', r);
const tq = reqs[0].f; ok('换钥匙带的都对', tq.grant_type === 'authorization_code' && tq.client_id === 'app_1' && tq.code === 'C+1/=' && tq.redirect_uri === 'http://127.0.0.1:1455/auth/callback' && createHash('sha256').update(tq.code_verifier).digest('base64url') === g.get('code_challenge') && /form-urlencoded/.test(reqs[0].h['content-type']), tq);
ok('钥匙加密存', !cat().includes(tok.live) && !cat().includes(tok.rt) && (fs.statSync(E + '/aichat.json').mode & 0o777) === 0o600);
ok('重新登录用拿到的编号，不再报名字', await (async () => { const z = new URL((await P('aic_gpt_start', { sudo: SU })).url).searchParams; return z.get('client_id') === 'app_1' && !z.get('agent_name_hint') && !z.has('ext_agent_host_id'); })());
/* Responses 格式 */
const done1 = (use) => ({ type: 'response.completed', response: { usage: { input_tokens: 5, output_tokens: 3, total_tokens: use } } });
plan = [[{ type: 'response.output_item.added', item: { type: 'reasoning' } }, { type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs1', summary: [], encrypted_content: 'ENC' } }, { type: 'response.output_text.delta', delta: '我看看' }, { type: 'response.output_item.done', item: { type: 'function_call', call_id: 'fc1', name: 'run_command', arguments: '{"command":"echo GG"}' } }, done1(100)],
	[{ type: 'response.output_text.delta', delta: '好了' }, done1(50)]];
reqs.length = 0; r = await P('aic_send', { text: '看一下' }); const c = r.cid; r = await done(c);
ok('ChatGPT 账号能聊、能用工具', r.l.length === 4 && /GG/.test(r.l[2].o) && r.l[3].t === '好了' && r.use === 150, r.l);
let q = reqs[0].j; ok('照预览版的规矩发', q.stream === true && q.store === false && q.instructions && !('temperature' in q) && !('max_output_tokens' in q) && !q.input.some((z) => z.role === 'system') && q.tools[0].type === 'function' && q.tools[0].name && reqs[0].u === '/gpt/responses', Object.keys(q));
q = reqs[1].j.input; ok('思考内容、工具结果带回去', q.some((z) => z.type === 'reasoning' && z.encrypted_content === 'ENC') && q[q.length - 1].type === 'function_call_output' && q[q.length - 1].call_id === 'fc1', q);
/* 快过期自动续 */
{ const o = JSON.parse(cat()); o.pv.gpt.exp = Math.floor(Date.now() / 1000) + 10; fs.writeFileSync(E + '/aichat.json', JSON.stringify(o)); }
const n0 = tok.n; plan = [[{ type: 'response.output_text.delta', delta: '续上了' }, done1(1)]]; await P('aic_send', { cid: c, text: 'x' }); r = await done(c);
ok('快过期自动续，用新钥匙', tok.n === n0 + 1 && r.l[r.l.length - 1].t === '续上了', r.l.slice(-1));
plan = [{ st: 429, body: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'limit' } } }]; await P('aic_send', { cid: c, text: 'x' }); r = await done(c); ok('额度用完：说清楚', /套餐额度已用完/.test(r.l[r.l.length - 1].t), r.l.slice(-1));
plan = [{ st: 403, body: { error: { code: 'subscription_sharing_user_not_eligible' } } }]; await P('aic_send', { cid: c, text: 'x' }); r = await done(c); ok('免费账号：说要 Plus 或 Pro', /Plus 或 Pro/.test(r.l[r.l.length - 1].t), r.l.slice(-1));
{ const o = JSON.parse(cat()); o.pv.gpt.exp = 1; fs.writeFileSync(E + '/aichat.json', JSON.stringify(o)); } tok.bad = 'invalid_grant'; await P('aic_send', { cid: c, text: 'x' }); r = await done(c); ok('30 天没用过期了：说重新登录', /登录已过期/.test(r.l[r.l.length - 1].t), r.l.slice(-1)); tok.bad = null;
/* AI 看不到钥匙 */
setConf({ ai_mode: 'full' }); fs.writeFileSync(M + '/leak', tok.rt); r = await cgi('/' + CKEY, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_command', arguments: { command: 'cat ' + M + '/leak' } } }); ok('AI 输出里碰到 ChatGPT 钥匙也打码', /\*{6}/.test(JSON.stringify(r)) && !JSON.stringify(r).includes(tok.rt), r); setConf({});
reqs.length = 0; const rt = tok.rt; r = await P('aic_del', { v: 'gpt' }); ok('退出登录：OpenAI 那边也断开', !r.list.length && reqs[0].u === '/auth/oauth/revoke' && reqs[0].f.token === rt, reqs[0]);
ok('所有回给面板的都没有钥匙', !seen.some((s) => /AT\d+-x|RT\d+-abc/.test(s)));

srv.close();
for (const f of ['/tmp/cmcp_ai_ask.json', '/tmp/cmcp_sudo.json']) try { fs.rmSync(f); } catch (e) {}
for (const d of [E, M, SB]) fs.rmSync(d, { recursive: true, force: true });
const bad = results.filter((z) => !z[1]);
for (const [n, , note] of bad) console.log('✗ ' + n + '：' + (typeof note === 'string' ? note : JSON.stringify(note) || '').slice(0, 900));
console.log(`AI 对话（ChatGPT 账号）：${results.length - bad.length}/${results.length} 通过`);
process.exit(bad.length ? 1 : 0);
