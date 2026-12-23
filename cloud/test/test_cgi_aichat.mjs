// 6.4 面板里直接跟 AI 对话（src/mcp/50-aichat.uc）：假的厂家接口，三种格式、流式、工具、要确认、停、出错、附件、内存上限、Key 不外泄
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_aichat.mjs（在 cloud 目录里运行）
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
const TOKEN = 'tok' + 'a'.repeat(30), CKEY = 'k'.repeat(40), KEY = 'sk-testKEY1234567890abcdWXYZ', TT = 'eyJhIjoiZmFrZXR1bm5lbHRva2VuZm9ydGVzdGluZzEyMzQ1Njc4OTAi';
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

/* 假厂家：每个请求记下来，按 plan 里排的回 */
const reqs = []; let plan = [], hold = null;
const sse = (res, arr, end = true) => { for (const x of arr) res.write('data: ' + (typeof x === 'string' ? x : JSON.stringify(x)) + '\n\n'); if (end) res.end(); };
const oai = (d, f) => ({ id: 'x', choices: [{ index: 0, delta: d, finish_reason: f || null }] });
const srv = http.createServer((q, res) => {
	let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => {
		let j = null; try { j = JSON.parse(b); } catch (e) {}
		reqs.push({ m: q.method, u: q.url, h: q.headers, j, raw: b });
		const key = q.headers['x-api-key'] || (q.headers.authorization || '').replace('Bearer ', '');
		if (key !== KEY) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"Incorrect API key provided: ' + key + '"}}'); }
		if (/\/models/.test(q.url)) {
			if (/doubao/.test(q.url)) { res.writeHead(404); return res.end('{"error":{"message":"no such api"}}'); }
			res.writeHead(200); return res.end(JSON.stringify({ data: /claude/.test(q.url) ? [{ id: 'claude-opus-9' }, { id: 'claude-sonnet-9' }] : [{ id: 'deepseek-v9-pro' }, { id: 'deepseek-flash' }, { id: 'text-embedding-3' }, { id: 'tts-1' }] }));
		}
		if (j && !j.stream) { if (/nomoney/.test(j.model)) { res.writeHead(402); return res.end('{"error":{"message":"Insufficient Balance"}}'); } res.writeHead(200); return res.end('{"choices":[{"message":{"content":"ok"}}]}'); }
		const p = plan.shift();
		if (!p) { res.writeHead(500); return res.end('{"error":{"message":"plan empty"}}'); }
		if (p.st) { res.writeHead(p.st, { 'content-type': 'application/json' }); return res.end(p.body || '{}'); }
		res.writeHead(200, { 'content-type': 'text/event-stream' });
		if (p.fn) return p.fn(res);
		sse(res, p.ev);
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

/* ---- 填 Key ---- */
let r = await P('aic_get');
ok('还没填：没有厂家、默认上限 100 万、权限跟连接器一样', r.cur === null && r.list.length === 0 && r.cap === 1000000 && r.mode === 'ask', r);
r = await P('aic_send', { text: '你好' }); ok('没填 Key 不能发', /先选一家/.test(r.err), r);
r = await P('aic_save', { v: 'deepseek', key: KEY }); ok('没确认本人不能存 Key', /确认是你本人/.test(r.err), r);
r = await P('aic_save', { v: 'deepseek', key: 'sk-wrong-000000', sudo: SU }); ok('Key 错了说清楚', /DeepSeek 不认这个 Key/.test(r.err), r);
r = await P('aic_save', { v: 'deepseek', key: 'sk-有中文 空格', sudo: SU }); ok('Key 里有中文、空格：直接说', /重新复制/.test(r.err), r);
r = await P('aic_save', { v: 'deepseek', key: KEY, model: 'nomoney', sudo: SU }); ok('没钱了说去充值', /没钱了/.test(r.err), r);
ok('没存成功的不留下', !fs.existsSync(E + '/aichat.json'));
r = await P('aic_save', { v: 'deepseek', key: KEY, sudo: SU });
ok('存好：自动挑模型、只回最后 4 位', r.ok && r.model === 'deepseek-flash' && r.list[0].k4 === 'WXYZ' && !JSON.stringify(r).includes(KEY), r);
ok('Key 文件只有 root 能读', (fs.statSync(E + '/aichat.json').mode & 0o777) === 0o600);
ok('Key 加密存的：文件里没有原文', !cat().includes(KEY) && !cat().includes(KEY.slice(4, 16)), cat());
{ // 用 Node 的 ChaCha20 解一遍，证明算法是标准的
	const { createDecipheriv } = await import('crypto'), h = Buffer.from(JSON.parse(cat()).pv.deepseek.key, 'hex'), k = Buffer.from(fs.readFileSync(M + '/seal/k', 'utf8'), 'hex');
	const d = createDecipheriv('chacha20', k, Buffer.concat([Buffer.alloc(4), h.subarray(0, 12)])); ok('加密是标准的 ChaCha20（Node 解得开）', d.update(h.subarray(12)).toString() === 'cmcp1|' + KEY && (fs.statSync(M + '/seal/k').mode & 0o777) === 0o600);
}
r = await P('aic_models', { v: 'deepseek' }); ok('模型名单去掉不能聊天的', JSON.stringify(r.l) === '["deepseek-v9-pro","deepseek-flash"]', r);
r = await P('aic_save', { v: 'doubao', key: KEY, sudo: SU }); ok('厂家不给名单：要自己填模型名', r.need === 'model', r);
r = await P('aic_save', { v: 'doubao', key: KEY, model: 'doubao-seed-9', sudo: SU }); ok('自己填的模型名能存', r.ok && r.cur === 'doubao', r);
for (const [u, why] of [['http://example.com/v1', /https/], ['ftp://x.com', /https/], ['https://a@b.com/v1', /https/], ['http://192.168.1.5:11434/v1', null]]) {
	r = await P('aic_save', { v: 'other', u, key: KEY, model: 'm', sudo: SU });
	ok('自己填的地址 ' + u, why ? why.test(r.err) : /连不上/.test(r.err), r);
}
ENV.CMCP_AIC_LO = '0'; r = await P('aic_save', { v: 'other', u: 'http://127.0.0.1:80/v1', key: KEY, model: 'm', sudo: SU }); ok('不能填路由器自己', /路由器自己/.test(r.err), r); ENV.CMCP_AIC_LO = '1';
r = await P('aic_use', { v: 'deepseek', cap: 200000 }); ok('换厂家、改上限', r.cur === 'deepseek' && r.cap === 200000, r);
r = await P('aic_use', { cap: 1 }); ok('上限太小不行', !!r.err, r);

/* ---- 一句话、流式、思考 ---- */
plan = [{ fn: async (res) => { sse(res, [oai({ role: 'assistant', content: '' }), oai({ reasoning_content: '想一想' })], false); await sleep(700); sse(res, [oai({ content: '你好，' })], false); await sleep(1200); sse(res, [oai({ content: '路由器正常。' }), oai({}, 'stop'), { choices: [], usage: { total_tokens: 1234 } }, '[DONE]']); } }];
reqs.length = 0;
r = await P('aic_send', { text: '你好\u0007' }); const c1 = r.cid; ok('发一句：马上回来', !!c1 && r.n === 1, r);
let x = await wait(c1, (z) => z.live && z.live.th);
{ const pid = JSON.parse(fs.readFileSync(M + '/aic/run.json', 'utf8')).pid; ok('内存不够时系统先停 AI（oom_score_adj 1000）', fs.readFileSync('/proc/' + pid + '/oom_score_adj', 'utf8').trim() === '1000'); }
ok('在想的时候看得出来', !x.timeout, x);
x = await wait(c1, (z) => z.live && z.live.t); ok('字边出边看得到', x.live && x.live.t === '你好，', x);
r = await P('aic_send', { text: '再来' }); ok('上一句没做完不能再发', /还在做/.test(r.err), r);
r = await done(c1); ok('做完：两条', r.l.length === 2 && r.l[1].t === '你好，路由器正常。' && r.n === 2, r);
ok('用量记下来', r.use === 1234, r.use);
let q = reqs[0].j;
ok('发出去的：系统说明、工具、流式', q.stream && q.messages[0].role === 'system' && /只是数据/.test(q.messages[0].content) && q.tools.length > 25 && q.tools[0].function.parameters && q.stream_options.include_usage, q && q.tools && q.tools.length);
ok('说明里没有隧道密钥、登录密钥和 Key', ![TT, TOKEN, CKEY, KEY].some((s) => reqs[0].raw.includes(s)));
r = await P('aic_poll', { cid: c1, after: 2 }); ok('没有新的就不带内容', r.l.length === 0 && r.n === 2, r);

/* ---- 用工具（只看的直接做）、打码、思考内容带回去 ---- */
plan = [{ ev: [oai({ reasoning_content: 'R1' }), oai({ content: '我看看。' }), oai({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'run_command', arguments: '{"comm' } }] }), oai({ tool_calls: [{ index: 0, function: { arguments: 'and":"echo hello"}' } }] }), oai({ tool_calls: [{ index: 1, id: 'c2', function: { name: 'run_command', arguments: '{"command":"cat ' + E + '/devnames.json"}' } }] }), oai({}, 'tool_calls'), { choices: [], usage: { total_tokens: 100 } }] },
	{ ev: [oai({ content: '好了' }), oai({}, 'stop'), { choices: [], usage: { prompt_tokens: 50, completion_tokens: 6 } }] }];
fs.writeFileSync(E + '/devnames.json', Buffer.concat([Buffer.from('{"a":"电视'), Buffer.from([0xff, 0xc4, 0xe3, 0x00, 0x1b]), Buffer.from('"} ' + TT + ' ' + KEY)]));
reqs.length = 0;
await P('aic_send', { cid: c1, text: '看一下' }); r = await done(c1);
const t1 = r.l.filter((z) => z.r === 't');
ok('两个工具都做了', t1.length === 2 && t1[0].ok && /hello/.test(t1[0].o) && t1[0].b === 'echo hello' && t1[0].ms >= 0, t1);
ok('工具输出里的密钥打码', t1[1].o.includes('******') && ![TT, KEY].some((s) => t1[1].o.includes(s)), t1[1]);
q = reqs[1].j.messages;
ok('结果按顺序带回去', q[q.length - 2].role === 'tool' && q[q.length - 2].tool_call_id === 'c1' && q[q.length - 1].tool_call_id === 'c2' && q[q.length - 3].tool_calls.length === 2, q.slice(-3));
ok('思考内容带回去（DeepSeek 要）', q[q.length - 3].reasoning_content === 'R1' && q.filter((z) => z.role === 'assistant').every((z) => 'reasoning_content' in z), q.filter((z) => z.role === 'assistant'));
ok('乱码换掉了，发出去的是合格的 UTF-8', Buffer.from(reqs[1].raw).toString('utf8').indexOf('\ufffd') < 0 && /电视\?/.test(q[q.length - 1].content), q[q.length - 1].content);

/* ---- 要确认的：允许、拒绝、停 ---- */
const danger = (cmd, id = 'd1') => ({ ev: [oai({ tool_calls: [{ index: 0, id, function: { name: 'run_command', arguments: JSON.stringify({ command: cmd }) } }] }), oai({}, 'tool_calls')] });
const fin = (t = '完') => ({ ev: [oai({ content: t }), oai({}, 'stop')] });
const F = M + '/made';
plan = [danger('touch ' + F + '; cat /proc/self/oom_score_adj > ' + F + '2'), fin()];
fs.rmSync(SB + '/push', { force: true });
await P('aic_send', { cid: c1, text: '建个文件' });
r = await wait(c1, (z) => z.ask); ok('要确认的卡片直接出在对话里', r.ask && r.ask.title === '执行命令' && r.ask.detail.includes(F) && r.ask.exp > Date.now() / 1000 && r.step.name === 'run_command', r);
ok('没点之前不执行、面板开着不推送', !fs.existsSync(F) && !/AI 想要/.test(pushes()), pushes());
ok('AI 连接器的确认列表里标得出是面板对话的', (await P('ai_asks')).list.some((z) => z.src === 'chat'));
await P('ai_answer', { id: r.ask.id, ok: true }); r = await done(c1);
ok('做工具时不算在内（AI 重启的服务不受影响）', fs.readFileSync(F + '2', 'utf8').trim() === '0', fs.readFileSync(F + '2', 'utf8'));
ok('点了允许就执行', fs.existsSync(F) && r.l[r.l.length - 1].t === '完', r.l.slice(-2));
plan = [danger('rm ' + F), fin()]; await P('aic_send', { cid: c1, text: '删掉' }); r = await wait(c1, (z) => z.ask);
await P('ai_answer', { id: r.ask.id, ok: false }); r = await done(c1);
ok('拒绝了不执行，AI 知道', fs.existsSync(F) && /拒绝/.test(r.l[r.l.length - 2].o) && !r.l[r.l.length - 2].ok, r.l.slice(-2));
plan = [danger('rm ' + F), fin()]; await P('aic_send', { cid: c1, text: '删掉' }); r = await wait(c1, (z) => z.ask);
await P('aic_stop'); r = await done(c1);
ok('等确认的时候停：不执行、写已停下', fs.existsSync(F) && r.l[r.l.length - 1].t === '已停下' && plan.length === 1, r.l.slice(-2));
const askl = await P('ai_asks'); ok('停了以后那个请求作废', !askl.list.some((z) => z.st === 'wait'), askl);
// 面板没开着：过几秒推送
plan = [danger('rm ' + F), fin()]; await P('aic_send', { cid: c1, text: '删掉' }); await sleep(10500);
ok('面板没开着才推送', /AI 想要：执行命令/.test(pushes()), pushes());
r = await P('aic_poll', { cid: c1 }); await P('ai_answer', { id: r.ask.id, ok: true }); await done(c1); ok('回来点允许照样能做', !fs.existsSync(F));
// 正在说话的时候停
plan = [{ fn: async (res) => { sse(res, [oai({ content: '一段很长的话' })], false); await sleep(8000); res.end(); } }];
await P('aic_send', { cid: c1, text: '说' }); await wait(c1, (z) => z.live && z.live.t); let t0 = Date.now(); await P('aic_stop'); r = await done(c1);
ok('说到一半能马上停，说过的留着', Date.now() - t0 < 3000 && r.l[r.l.length - 2].t === '一段很长的话' && r.l[r.l.length - 2].cut && r.l[r.l.length - 1].t === '已停下', [Date.now() - t0, r.l.slice(-2)]);
// 只读
setConf({ ai_mode: 'ro' }); reqs.length = 0; plan = [danger('touch ' + F), fin()];
await P('aic_send', { cid: c1, text: '建' }); r = await done(c1);
ok('只读：不执行、告诉它去哪改', !fs.existsSync(F) && /只读/.test(r.l[r.l.length - 2].o) && /模型名/.test(r.l[r.l.length - 2].o), r.l.slice(-2));
ok('只读：只给看的工具', !reqs[0].j.tools.some((t) => t.function.name === 'reboot_router'));
setConf({ ai_mode: 'full' }); plan = [danger('touch ' + F), fin()]; await P('aic_send', { cid: c1, text: '建' }); r = await done(c1); ok('完全放开：直接做', fs.existsSync(F), r.l.slice(-2));
setConf({ allow_shell: false }); reqs.length = 0; plan = [danger('echo 1'), fin()]; await P('aic_send', { cid: c1, text: '看' }); r = await done(c1);
ok('关掉命令行的：不给这个工具，硬调也不做', !reqs[0].j.tools.some((t) => t.function.name === 'run_command') && /没有这个工具/.test(r.l[r.l.length - 2].o), r.l.slice(-2));
setConf({});

/* ---- 出错 ---- */
const er = async (st, body, re, n, more) => { plan = [{ st, body }, ...(more || [])]; await P('aic_send', { cid: c1, text: '错' }); const z = await done(c1, 20000), l = z.l[z.l.length - 1]; ok(n, l.r === 'e' && re.test(l.t), l); return l; };
let l = await er(429, '{"error":{"message":"Rate limit"}}', /太频繁/, '限流'); ok('原文留着能看', /429 Rate limit/.test(l.d), l);
await er(402, '{"error":{"message":"Insufficient Balance"}}', /没钱了/, '没钱');
await er(400, '{"error":{"message":"This model\'s maximum context length is 8192"}}', /太长了/, '太长');
await er(404, '{"error":{"message":"model not found"}}', /没有这个模型/, '模型没了');
await er(401, '{"error":{"message":"bad key ' + KEY + '"}}', /不认这个 Key/, 'Key 失效').then((z) => ok('厂家把 Key 写在错误里也打码', !z.d.includes(KEY), z));
await er(403, '{"error":{"code":"unsupported_country_region_territory","message":"Country, region, or territory not supported"}}', /不支持路由器现在上网的地区/, '地区不行');
plan = [{ st: 503, body: '{}' }, fin('又好了')]; await P('aic_send', { cid: c1, text: '错' }); r = await done(c1); ok('厂家临时出错：自己再试一次', r.l[r.l.length - 1].t === '又好了', r.l.slice(-1));
plan = [{ st: 400, body: '{"error":{"message":"unknown field stream_options"}}' }, fin('行')]; await P('aic_send', { cid: c1, text: '错' }); r = await done(c1); ok('不认 stream_options 的厂家也能用', r.l[r.l.length - 1].t === '行', r.l.slice(-1));
plan = [{ st: 400, body: '{"error":{"message":"The reasoning_content in the thinking mode must be passed back"}}' }, fin('行2')]; reqs.length = 0; await P('aic_send', { cid: c1, text: '错' }); r = await done(c1); ok('思考内容对不上：关掉思考再问', r.l[r.l.length - 1].t === '行2' && reqs[1].j.thinking.type === 'disabled', r.l.slice(-1));
plan = [{ st: 429, body: '{}' }]; await P('aic_send', { cid: c1, text: '重试我' }); await done(c1); plan = [fin('重试好了')]; const n0 = (await P('aic_poll', { cid: c1 })).n;
await P('aic_send', { cid: c1, retry: true }); r = await done(c1); ok('重试：不多一句话，错误那条换掉', r.n === n0 && r.l[r.l.length - 1].t === '重试好了', [n0, r.n]);
plan = [{ ev: [] }]; await P('aic_send', { cid: c1, text: '空' }); r = await done(c1); ok('什么都没回：说清楚', /什么都没回/.test(r.l[r.l.length - 1].t), r.l.slice(-1));
// 参数断在一半的不执行
plan = [{ ev: [oai({ tool_calls: [{ index: 0, id: 'h', function: { name: 'run_command', arguments: '{"command":"touch ' + M + '/half' } }] }), oai({}, 'length')] }]; await P('aic_send', { cid: c1, text: '半' }); r = await done(c1);
ok('工具参数断在一半：不执行', !fs.existsSync(M + '/half') && !r.on, r.l.slice(-2));
// 一直用工具停不下来：20 步
await P('aic_use', { cap: 0 });
plan = Array.from({ length: 25 }, (_, i) => ({ ev: [oai({ tool_calls: [{ index: 0, id: 'z' + i, function: { name: 'run_command', arguments: '{"command":"echo ' + i + '"}' } }] }), oai({}, 'tool_calls')] }));
await P('aic_send', { cid: c1, text: '转圈' }); r = await done(c1, 60000); ok('最多 20 步', plan.length === 5 && /20 步/.test(r.l[r.l.length - 1].t), [plan.length, r.l.slice(-1)]);
// 上限
await P('aic_use', { cap: 200000 });
fs.writeFileSync(M + '/aic/use.json', JSON.stringify({ d: JSON.parse(fs.readFileSync(M + '/aic/use.json', 'utf8')).d, n: 200001 }));
r = await P('aic_send', { cid: c1, text: 'x' }); ok('用到上限不让发', /上限/.test(r.err), r);
await P('aic_use', { cap: 0 }); plan = [fin()]; r = await P('aic_send', { cid: c1, text: 'x' }); ok('改成不限就能发', !!r.cid, r); await done(c1);

/* ---- 图片和文件 ---- */
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]).toString('base64');
r = await P('aic_up', { k: 'img', name: 'a.jpg', data: Buffer.from('<svg/>').toString('base64') }); ok('不是图片不收', /只能传图片/.test(r.err), r);
r = await P('aic_up', { k: 'img', name: '截图.jpg', data: jpg }); const im = r.id; ok('传图片', /^[a-z0-9]{10}$/.test(im), r);
r = await P('aic_up', { k: 'txt', name: '日志.txt', data: '第一行\n第二行' }); const tx = r.id;
reqs.length = 0; plan = [fin('看到了')]; r = await P('aic_send', { text: '', att: [im, tx, '../../etc'] }); const c2 = r.cid; r = await done(c2);
q = reqs[0].j.messages; let u = q[q.length - 1].content;
ok('图片和文件都发出去了', Array.isArray(u) && u[0].image_url.url === 'data:image/jpeg;base64,' + jpg && /【文件 日志.txt】\n第一行\n第二行/.test(u[1].text), JSON.stringify(u).slice(0, 200));
ok('对话里记着附件', r.l[0].a.length === 2 && r.l[0].a[0].n === '截图.jpg' && r.t === '截图.jpg', r.l[0]);
r = await P('aic_att', { id: im }); ok('以前的图片能看', r.data === jpg && r.mime === 'image/jpeg', r.err);
plan = [{ st: 400, body: '{"error":{"message":"unknown variant `image_url`, expected `text`"}}' }]; await P('aic_send', { cid: c2, text: '再看' }); r = await done(c2);
ok('看不了图片的模型：说清楚', r.l[r.l.length - 1].t === '这个模型看不了图片 换一个', r.l.slice(-1));
plan = [fin('那算了')]; reqs.length = 0; await P('aic_send', { cid: c2, text: '接着聊' }); r = await done(c2);
ok('看不了图片以后这段还能接着聊（图片换成一句话）', r.l[r.l.length - 1].t === '那算了' && !reqs[0].raw.includes(jpg) && reqs[0].raw.includes('这个模型看不了'), r.l.slice(-1));

/* ---- Claude 格式 ---- */
await P('aic_save', { v: 'claude', key: KEY, sudo: SU }); r = await P('aic_get'); ok('Claude：挑 Sonnet', r.list.find((z) => z.v === 'claude').model === 'claude-sonnet-9' && r.cur === 'claude', r.list);
const cl = (a) => a.map((z) => z);
plan = [{ ev: cl([{ type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 5 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'T1' } }, { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIG' } }, { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '看看' } }, { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'tu1', name: 'run_command', input: {} } }, { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"command":' } }, { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '"echo CC"}' } }, { type: 'content_block_start', index: 3, content_block: { type: 'tool_use', id: 'tu2', name: 'list_services', input: {} } }, { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 7 } }]) },
	{ ev: [{ type: 'message_start', message: { usage: { input_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Claude 好了' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }] }];
reqs.length = 0; const u0 = (await P('aic_get')).use; r = await P('aic_send', { cid: c2, text: '用 Claude' }); r = await done(c2);
ok('Claude 做完', r.l[r.l.length - 1].t === 'Claude 好了' && r.use - u0 === 24, [r.l.slice(-1), r.use - u0]);
q = reqs[0]; ok('Claude 的头和格式', q.u === '/claude/messages' && q.h['anthropic-version'] === '2023-06-01' && q.h['x-api-key'] === KEY && !q.h.authorization && q.j.max_tokens > 1000 && q.j.system[0].cache_control && q.j.tools[0].input_schema && !q.j.messages.some((z) => z.role === 'system'), q.j && Object.keys(q.j));
q = reqs[1].j.messages; ok('Claude 工具结果带回去、思考块原样带回', q[q.length - 2].content[0].signature === 'SIG' && q[q.length - 2].content[2].input.command === 'echo CC' && q[q.length - 1].content.length === 2 && q[q.length - 1].content[0].tool_use_id === 'tu1' && /CC/.test(q[q.length - 1].content[0].content), q.slice(-2));
ok('从别家换过来：不带别家的思考内容', !reqs[0].raw.includes('reasoning_content'));
plan = [{ ev: [{ type: 'message_start', message: { usage: {} } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }] }, { ev: [{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }] }]; await P('aic_send', { cid: c2, text: '忙' }); r = await done(c2, 20000);
ok('Claude 忙：试一次还不行就说清楚', plan.length === 0 && /那边出错了/.test(r.l[r.l.length - 1].t), r.l.slice(-1));

/* ---- 内存上限、清理 ---- */
r = await P('aic_get'); ok('以前的对话列得出来', r.hist.length === 2 && r.hist[0].id === c2, r.hist);
await P('aic_use', { v: 'deepseek' });
const cs = []; for (let i = 0; i < 10; i++) { plan = [fin('n' + i)]; r = await P('aic_send', { text: '第 ' + i + ' 段' }); cs.push(r.cid); await done(r.cid); }
r = await P('aic_get'); ok('最多 10 段，删最早的', r.hist.length === 10 && !r.hist.some((z) => z.id === c1), r.hist.length);
ok('删掉的连附件一起删', !fs.existsSync(M + '/aic/a_' + im) && !fs.existsSync(M + '/aic/c_' + c2 + '.json'));
fs.writeFileSync(M + '/meminfo', 'MemAvailable: 40000 kB\n'); // 上限 2 MB
const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(600000, 9)]).toString('base64');
const up = []; for (let i = 0; i < 3; i++) up.push(await P('aic_up', { k: 'img', name: i + '.jpg', data: big }));
ok('内存小：放不下就说清楚', up[0].id && up[1].id && /放不下/.test(up[2].err), up.map((z) => z.err || 1));
fs.writeFileSync(M + '/meminfo', 'MemAvailable: 15000 kB\n');
r = await P('aic_send', { text: 'x' }); ok('内存不到 20 MB 不开始', /20 MB/.test(r.err), r);
r = await P('aic_up', { k: 'txt', name: 'a', data: 'x' }); ok('内存不到 20 MB 不收文件', /20 MB/.test(r.err), r);
fs.writeFileSync(M + '/meminfo', 'MemAvailable: 300000 kB\n');
// 后台那一轮没了
fs.writeFileSync(M + '/aic/run.json', JSON.stringify({ cid: cs[9], st: 'run', at: 1000, pid: 999999, n: 2 }));
r = await P('aic_poll', { cid: cs[9], after: 2 }); ok('中途断了：写清楚、能再发', !r.on && /中途断了/.test(r.l[0].t), r);
r = await P('aic_hdel', { id: cs[0] }); ok('删一段', r.hist.length === 9, r);
r = await P('aic_hdel', { id: '*' }); ok('全部清掉', r.hist.length === 0 && !fs.readdirSync(M + '/aic').some((z) => /^c_/.test(z)), fs.readdirSync(M + '/aic'));

/* ---- 谁能用、AI 自己读不到 Key ---- */
r = await cgi('/' + CKEY, { jsonrpc: '2.0', id: 1, method: 'panel/aic_get', params: {} }); ok('AI 连接器地址调不了', /不能用来打开面板/.test(JSON.stringify(r)), r);
r = await cgi('/' + CKEY, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_command', arguments: { command: 'cat ' + E + '/aichat.json' } } }); ok('AI 连接器读 Key 文件：要确认、说会读到密钥', /手机上确认/.test(JSON.stringify(r)) && fs.readFileSync('/tmp/cmcp_ai_ask.json', 'utf8').includes('会读到密钥'), r);
r = await new Promise((z) => { const p = spawn('sh', ['-c', UC + ' ' + path.resolve('../src/www/cgi-bin/mcp')], { env: { ...process.env, ...ENV, CMCP_CLI: 'aichat', PATH_INFO: '/x', REQUEST_METHOD: 'POST', CONTENT_LENGTH: '2' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => z(o)); p.stdin.end('{}'); });
ok('网页请求起不了后台那一轮', /"ok": *true/.test(r), r);
ok('所有回给面板的都没有完整的 Key', !seen.some((s) => s.includes(KEY)));
ok('用完不留带 Key 的临时文件', !fs.readdirSync(M + '/aic').some((z) => /^(rk|tk|rq|tq|h)$/.test(z)), fs.readdirSync(M + '/aic'));
r = await cgi('/' + CKEY, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_command', arguments: { command: 'cat ' + M + '/seal/k' } } }); ok('AI 连接器读解密用的那把：要确认', /手机上确认/.test(JSON.stringify(r)), r);
// 刷过固件：解密的那把没了
fs.renameSync(M + '/seal/k', M + '/seal/k0'); r = await P('aic_get'); ok('刷过固件：标出来要重新填', r.list.every((z) => z.lost === true || z.v === 'other'), r.list);
r = await P('aic_send', { text: 'x' }); r = await done(r.cid); ok('刷过固件再发：写清楚要重新填 Key', /重新填一次 Key/.test(r.l[r.l.length - 1].t), r.l.slice(-1)); fs.renameSync(M + '/seal/k0', M + '/seal/k');
r = await P('aic_del', { v: 'claude' }); ok('删掉一家', !r.list.some((z) => z.v === 'claude') && !JSON.parse(cat()).pv.claude, r);

srv.close();
for (const f of ['/tmp/cmcp_ai_ask.json', '/tmp/cmcp_sudo.json']) try { fs.rmSync(f); } catch (e) {}
for (const d of [E, M, SB]) fs.rmSync(d, { recursive: true, force: true });
const bad = results.filter((z) => !z[1]);
for (const [n, , note] of bad) console.log('✗ ' + n + '：' + (typeof note === 'string' ? note : JSON.stringify(note) || '').slice(0, 900));
console.log(`AI 对话（路由器）：${results.length - bad.length}/${results.length} 通过`);
process.exit(bad.length ? 1 : 0);
