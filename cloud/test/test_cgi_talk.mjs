// 6.7 对话记录（路由器）：加密上传、取回、密码先去掉、每人一份、AI 说完自己存、断网补存、清空、开关。官网用真的 worker.js（内存里跑）
// UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_talk.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { load, memStorage } from './load.mjs';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = [], ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); }, sleep = (ms) => new Promise((z) => setTimeout(z, ms));
/* ---- 官网 真的代码 ---- */
const mod = await load(), wenv = { BASE_DOMAIN: 'panel.example', VAPID_PUB: '', VAPID_PRIV: '' }, objs = new Map();
wenv.W = { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new mod.Watch({ storage: memStorage() }, wenv)); return objs.get(id); } }; wenv.H = { idFromName: (n) => n, get: () => ({}) };
const SUB = 'abcdefgh', RK = 'r'.repeat(32), W = wenv.W.get('dev:' + SUB), ST = W.ctx.storage; await ST.put('cfg', { rkey: RK, tkey: 't', pkey: 'p', probe: '' });
let down = false, hits = [], slow = 0;
const web = http.createServer((q, res) => { const b = []; q.on('data', (d) => b.push(d)); q.on('end', async () => { hits.push(q.method + ' ' + q.url); if (down) { q.socket.destroy(); return; } if (slow) await sleep(slow);
	const body = Buffer.concat(b), r = await mod.default.fetch(new Request('https://' + SUB + '.panel.example' + q.url, { method: q.method, body: body.length ? body : undefined }), wenv); res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(Buffer.from(await r.arrayBuffer())); }); });
await new Promise((z) => web.listen(0, '127.0.0.1', z)); const HUB = 'http://127.0.0.1:' + web.address().port;
/* ---- 假厂家 ---- */
const KEY = 'sk-testKEY1234567890abcdWXYZ', reqs = []; let plan = [];
const ev = (t, x) => ({ id: 'x', model: 'deepseek-flash', choices: [{ index: 0, delta: { content: t, ...x }, finish_reason: x ? 'tool_calls' : 'stop' }], usage: { total_tokens: 100, prompt_tokens: 60, completion_tokens: 40 } });
const ai = http.createServer((q, res) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { if (/models/.test(q.url)) { res.writeHead(200); return res.end('{"data":[{"id":"deepseek-flash"}]}'); } reqs.push(JSON.parse(b)); const p = plan.shift() || '好的'; if (p.st) { res.writeHead(p.st); return res.end('{"error":{"message":"bad"}}'); } res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: ' + JSON.stringify(typeof p === 'string' ? ev(p) : ev('', p)) + '\n\n'); res.end('data: [DONE]\n\n'); }); });
await new Promise((z) => ai.listen(0, '127.0.0.1', z));
/* ---- 路由器 ---- */
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcptk-')), M = E + '/m', SB = E + '/sb', FAM = '/tmp/cmcp_fam.json', keep = fs.existsSync(FAM) ? fs.readFileSync(FAM) : null; fs.mkdirSync(M); fs.mkdirSync(SB);
const TOKEN = 'tok' + 'k'.repeat(30), CKEY = 'ck' + 'a'.repeat(30), A = 'aaaabbbbcccc', B = 'ddddeeeeffff', WIFI = 'MyHomeWifi#99', PPP = 'ppp"oe\'88';
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: SB + '/uci', uci_dir: E }));
fs.writeFileSync(SB + '/uci', `#!/bin/sh\ncase "$*" in *wireless*) echo "wireless.default_radio0.ssid='Home'"; echo "wireless.default_radio0.key='${WIFI}'";; *network*) echo "network.wan.password='pppoe-secret-1'";; esac\n`, { mode: 0o755 });
fs.writeFileSync(SB + '/cmcp-notify', '#!/bin/sh\n', { mode: 0o755 }); fs.writeFileSync(SB + '/cmcp-bkcrypt', `#!/bin/sh\nexec env ${UC} ${path.resolve('../src/bin/cmcp-bkcrypt')} "$@"\n`, { mode: 0o755 });
fs.writeFileSync(M + '/meminfo', 'MemTotal: 500000 kB\nMemAvailable: 300000 kB\n'); fs.writeFileSync(M + '/mcp', `#!/bin/sh\nexec env ${UC} ${path.resolve('../src/www/cgi-bin/mcp')}\n`);
const ENV = { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_ETC: E, CMCP_SBIN: SB, CMCP_AIC_D: M + '/aic', CMCP_AIC_U: 'http://127.0.0.1:' + ai.address().port, CMCP_AIC_LO: '1', CMCP_AIC_PX: '', CMCP_MEMINFO: M + '/meminfo', CMCP_SEAL_K: M + '/seal/k', SCRIPT_FILENAME: M + '/mcp', PATH: SB + ':' + process.env.PATH };
const call = (p, body) => new Promise((z) => { const b = JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }), c = spawn('sh', ['-c', UC + ' ' + path.resolve('../src/www/cgi-bin/mcp')], { env: { ...ENV, PATH_INFO: '/' + p, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } }); let o = ''; c.stdout.on('data', (x) => (o += x)); c.stderr.on('data', (x) => (o += x)); c.on('close', () => { let j = null; try { j = JSON.parse(o.slice(o.indexOf('\r\n\r\n') + 4)); } catch (e) {} z(j ? (j.error ? { err: j.error.message } : j.result) : { err: 'raw ' + o.slice(0, 400) }); }); c.stdin.end(b); });
const P = (m, a, dev) => call(TOKEN, { method: 'panel/' + m, params: a || {}, client: 'panel', ...(dev ? { dev } : {}) }), k = (x) => x.repeat(8) + '.' + x.repeat(32);
const kp = (c, u, x, n = 0) => ({ c, k: 'k', n, at: 1700000000, t: u, x: [{ u }, ...x] }), C1 = 'k111111111', C2 = 'k222222222';
const cloud = async (u) => { const l = await ST.list({ prefix: 'cb:' + u + ':' }); return Buffer.concat([...l.values()].map((x) => Buffer.from(x))); };
const done = async (cid, dev) => { for (let i = 0; i < 80; i++) { const r = await P('aic_poll', { cid, after: 0 }, dev); if (!r.on) { await sleep(500); return r; } await sleep(120); } };
try {
	fs.rmSync(FAM, { force: true }); let r;
	// 自建版：不上传，密码照样去掉
	r = await P('talk_sync', { put: [kp(C1, '把 Wi-Fi 密码改成 abc12345', [{ s: '家里 Wi-Fi 是 ' + WIFI }])] }); ok('自建版：不存云端，去掉密码还给手机', r.on === false && r.u === null && !JSON.stringify(r.put).includes(WIFI) && !JSON.stringify(r.put).includes('abc12345') && /密码已隐藏/.test(r.put[0].x[1].s) && /改成 （密码已隐藏）/.test(r.put[0].x[0].u) && !hits.length, r); ok('自建版不能打开云端', /官网账号/.test((await P('talk_set', { on: true })).err || ''));
	// 托管版
	fs.writeFileSync(E + '/hub.conf', `HUB=${HUB}\nSUB=${SUB}\n`); fs.writeFileSync(E + '/cloud.conf', `URL=${HUB}/cloud\nRKEY=${RK}\nTKEY=t\nPKEY=p\n`); const t = Math.floor(Date.now() / 1000), D = (id, uid, role) => [id, { s: id[0].repeat(32), name: '手机', at: t, rot: t, uid, sat: t, role, perms: [] }];
	fs.writeFileSync(E + '/devices.json', JSON.stringify(Object.fromEntries([D('aaaaaaaa', A, 'owner'), D('bbbbbbbb', B, 'sub'), D('cccccccc', A, 'owner'), ['dddddddd', { ...D('dddddddd', undefined, 'owner')[1], via: '路由器后台密码（局域网）' }]]))); fs.writeFileSync(FAM, JSON.stringify({ ok: true, owner: A, pv: 3, subs: { [B]: { ok: true, perms: [] } }, kick: {} }));
	r = await P('talk_sync', { put: [kp(C1, '开灯', [{ s: '好' }])] }, k('d')); ok('没登录官网账号打开的：只存手机', r.on === false && r.u === null && !hits.length, r);
	ok('一开始没有钥匙', !fs.existsSync(E + '/bk.key')); r = await P('talk_sync', { after: 0, put: [kp(C1, '在线设备有几台', [{ r: [['', '在线', '', '9 台']] }, { s: '宽带密码 pppoe-secret-1 别说出去' }])] }, k('a'));
	ok('主账号：存上了，回编号', r.on === true && r.u === A && r.s.join() === '1' && r.last === 1 && !r.l.length && !r.err, r); ok('没有钥匙的自动建一把，只有 root 能读', /^[0-9a-f]{64}\n[0-9a-f]{64}\n$/.test(fs.readFileSync(E + '/bk.key', 'utf8')) && (fs.statSync(E + '/bk.key').mode & 0o777) === 0o600);
	{ const c = await cloud(A); ok('官网只有密文', c.length > 100 && c.subarray(0, 8).toString() === 'CMCPCH1 ' && !c.includes('在线') && !c.includes('9 台') && !c.includes('pppoe'), c.toString().slice(0, 40)); }
	r = await P('talk_sync', { after: 0 }, k('c')); ok('换一台手机：拿得回来', r.l.length === 1 && r.l[0].p[0].x[0].u === '在线设备有几台' && r.l[0].p[0].x[1].r[0][3] === '9 台' && r.l[0].p[0].c === C1, r); ok('存之前宽带密码就去掉了', !JSON.stringify(r).includes('pppoe-secret-1') && /密码已隐藏/.test(JSON.stringify(r)));
	// 家人
	r = await P('talk_sync', { after: 0, put: [kp(C2, '家人说的', [{ s: '好' }])] }, k('b')); ok('家人也能存，看不到主账号的', r.on && r.s[0] === 1 && !r.l.length, r); r = await P('talk_sync', { after: 0 }, k('a')); ok('主账号看不到家人的', r.l.length === 1 && !JSON.stringify(r).includes('家人说的'));
	{ // 官网把家人的密文塞进主账号那边：钥匙不一样，打不开
		const x = await ST.get('cb:' + B + ':1'), o = await ST.get('cb:' + A + ':1'); await ST.put('cb:' + A + ':1', x); r = await P('talk_sync', { after: 0 }, k('a')); ok('别人的密文打不开', !r.l.length && r.bad === 1, r); const y = new Uint8Array(o); y[y.length - 3] ^= 1; await ST.put('cb:' + A + ':1', y); r = await P('talk_sync', { after: 0 }, k('a')); ok('改过一个字节就不认', !r.l.length && r.bad === 1, r); await ST.put('cb:' + A + ':1', o); }
	// 两台手机
	{ const x = await Promise.all([P('talk_sync', { after: 1, put: [kp(C1, '甲说的', [])] }, k('a')), P('talk_sync', { after: 1, put: [kp(C1, '乙说的', [])] }, k('c'))]); r = await P('talk_sync', { after: 1 }, k('a')); ok('两台同时存：都在', new Set(x.map((y) => y.s[0])).size === 2 && r.l.length === 2 && /甲说的/.test(JSON.stringify(r.l)) && /乙说的/.test(JSON.stringify(r.l)), x); r = await P('talk_sync', { after: 1, put: [kp(C1, '丙', [])] }, k('a')); ok('存的时候顺便拿回别处新加的，不带自己刚存的', r.s[0] === 4 && r.l.length === 2 && !/丙/.test(JSON.stringify(r.l)), r); }
	r = await P('talk_old', { before: 4, max: 2 }, k('a')); ok('往上翻', r.l.map((x) => x.s).join() === '2,3' && r.first === 1, r);
	r = await P('talk_sync', { after: 4, put: [kp(C1, '一', []), kp(C2, '二', []), kp(C1, '三', [])] }, k('a')); ok('两段对话分开存（删一段时整份删）', r.s[0] === r.s[2] && r.s[1] !== r.s[0], r.s); const s2 = r.s[1];
	// 乱来的
	ok('乱写的不收', /对话记录无效/.test((await P('talk_sync', { put: [{ c: '../x', k: 'k' }] }, k('a'))).err || '') && /对话记录无效/.test((await P('talk_sync', { put: ['x'] }, k('a'))).err || '')); r = await P('talk_sync', { after: 9, put: [{ c: C1, k: 'k', n: -5, at: 'x', x: [{ u: 'a', deep: { a: { b: { c: { d: { e: { f: 1 } } } } } }, [('k').repeat(50)]: 1 }] }] }, k('a')); ok('怪东西：去掉，不出错', r.on && !r.err && r.put[0].n === 0, r);
	r = await P('talk_sync', { after: 9, put: [kp(C1, '长', [{ s: '字'.repeat(60000) }, { s: '短的' }])] }, k('a')); ok('太长的：缩短了还存得上', r.s[0] > 0 && JSON.stringify(r.put).length < 60000 && /后面未保存）/.test(JSON.stringify(r.put)) && /短的/.test(JSON.stringify(r.put)), JSON.stringify(r).length);
	// 断网
	down = true; r = await P('talk_sync', { after: 9, put: [kp(C1, '断网时说的', [])] }, k('a')); ok('无法连接官网 说没存上，不当成存好了', /无法连接官网/.test(r.err || '') && r.s[0] === 0 && r.put.length === 1, r); down = false;
	// 删一段、清空
	r = await P('talk_clear', { c: C2, s: [s2] }, k('a')); r = await P('talk_sync', { after: s2 - 1 }, k('c')); ok('删一段：云端没了，别的手机收到删除', !r.l.some((x) => x.s === s2) && r.l.some((x) => x.p[0].k === 'x' && x.p[0].c === C2), r);
	ok('不能替别人删', (await P('talk_clear', { all: true }, k('b'))).ok && (await P('talk_sync', { after: 0 }, k('a'))).l.length > 2);
	// AI：说完自己存，手机不用在
	fs.writeFileSync('/tmp/cmcp_sudo.json', JSON.stringify({ ['s'.repeat(32)]: { exp: t + 3000, dev: 'aaaaaaaa', kind: 'pw' } })); r = await P('aic_save', { v: 'deepseek', key: KEY, sudo: 's'.repeat(32) }, k('a')); ok('接上假厂家', r.ok, r); plan = [];
	const s0 = (await P('talk_sync', { after: 0 }, k('a'))).last; plan = [{ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'run_command', arguments: '{"command":"echo RAWOUT"}' } }] }, 'Wi-Fi 密码是 ' + WIFI + '，已经看过了']; r = await P('aic_send', { text: '看看 Wi-Fi' }, k('a')); const cid = r.cid; await done(cid, k('a')); await sleep(400);
	r = await P('talk_sync', { after: s0 }, k('c')); { const p = r.l[0] && r.l[0].p[0]; ok('AI 说完路由器自己存', p && p.k === 'a' && p.c === cid && p.i === 0 && p.x[0].t === '看看 Wi-Fi' && p.t === '看看 Wi-Fi', r); ok('做了哪几步在，原始输出不在', p && p.x.some((x) => x.r === 't' && x.name === 'run_command') && !JSON.stringify(p).includes('RAWOUT\\n') && !p.x.some((x) => x.o), p); ok('回答里的 Wi-Fi 密码去掉了', p && !JSON.stringify(p).includes(WIFI) && /密码已隐藏/.test(JSON.stringify(p))); }
	ok('存好就不再存一遍', !fs.existsSync(M + '/aic/w_' + cid) && fs.readFileSync(M + '/aic/p_' + cid, 'utf8') === '4'); plan = ['第二句的回答']; await P('aic_send', { cid, text: '再说一句' }, k('a')); await done(cid, k('a')); await sleep(300); r = await P('talk_sync', { after: s0 + 1 }, k('c')); ok('第二句只存新的，接着往后排', r.l.length === 1 && r.l[0].p[0].i === 4 && r.l[0].p[0].x.length === 2, r);
	down = true; plan = ['断网时的回答']; await P('aic_send', { cid, text: '断网了吗' }, k('a')); await done(cid, k('a')); await sleep(300); ok('断网：先留着', fs.existsSync(M + '/aic/w_' + cid)); down = false; r = await P('talk_sync', { after: s0 + 2 }, k('a')); ok('连上以后打开这一页就补上', r.l.length === 1 && r.l[0].p[0].i === 6 && /断网时的回答/.test(JSON.stringify(r)) && !fs.existsSync(M + '/aic/w_' + cid), r);
	// 出错重试
	plan = [{ st: 401 }]; await P('aic_send', { cid, text: '会出错' }, k('a')); await done(cid, k('a')); await sleep(300); plan = ['重试好了']; await P('aic_send', { cid, retry: true }, k('a')); await done(cid, k('a')); await sleep(300); r = await P('talk_sync', { after: s0 + 3 }, k('a')); { const L = []; for (const x of (await P('talk_sync', { after: s0 }, k('a'))).l) for (const p of x.p) if (p.k === 'a') { L.length = Math.min(L.length, p.i); L.push(...p.x); } const q = (await P('aic_poll', { cid, after: 0 }, k('a'))).l; ok('出错又重试：拼回来跟路由器上的一样', L.length === q.length && L.map((x) => x.r).join() === q.map((x) => x.r).join() && !L.some((x) => x.r === 'e'), [L.map((x) => x.r).join(), q.map((x) => x.r).join()]); }
	// 路由器重启过，接着聊
	fs.rmSync(M + '/aic', { recursive: true }); r = await P('aic_send', { cid, text: '还记得吗' }, k('a')); ok('路由器重启过、手机没带记录：说清楚', /已清除/.test(r.err || ''), r); plan = ['记得']; reqs.length = 0; r = await P('aic_send', { cid, text: '还记得吗', t: '看看 Wi-Fi', hist: [{ r: 'u', t: '看看 Wi-Fi', at: t }, { r: 't', name: 'run_command', b: 'x', ok: true, ms: 5 }, { r: 'a', t: '看过了' }] }, k('a')); await done(cid, k('a')); await sleep(300);
	{ const m = reqs[0].messages; ok('带着以前的话接着问', m.some((x) => x.role === 'user' && /看看 Wi-Fi/.test(JSON.stringify(x.content))) && m.some((x) => x.role === 'assistant' && x.content === '看过了') && /还记得吗/.test(JSON.stringify(m[m.length - 1].content)), m.slice(1)); r = await P('talk_sync', { after: s0 + 5 }, k('a')); ok('以前的不再存一遍', r.l[r.l.length - 1].p[0].i === 3 && r.l[r.l.length - 1].p[0].x.length === 2, r.l); }
	plan = ['新的']; r = await P('aic_send', { cid: C1, neu: true, text: '交给 AI' }, k('a')); ok('跟かぐや说到一半交给 AI：同一段对话', r.cid === C1, r); await done(C1, k('a'));
	// 开关
	r = await P('talk_set', { on: false }, k('a')); ok('关掉：云端马上删光', r.on === false && !(await cloud(A)).length && (await cloud(B)).length === 0, r); r = await P('talk_sync', { put: [kp(C1, '关了以后', [])] }, k('a')); ok('关了以后不上传，家人不受影响', r.on === false && r.u === A && !(await cloud(A)).length && (await P('talk_sync', {}, k('b'))).on === true, r); plan = ['x']; r = await P('aic_send', { text: '关了' }, k('a')); await done(r.cid, k('a')); await sleep(200); ok('关了以后 AI 的也不存', !(await cloud(A)).length);
	r = await P('talk_set', { on: true }, k('a')); ok('再打开', r.on === true && !fs.existsSync(E + '/talk.json')); down = true; r = await P('talk_set', { on: false }, k('a')); ok('断网时关：删不了就不说关掉了', /关闭失败/.test(r.err || '') && (down = false, (await P('talk_sync', {}, k('a'))).on), r); down = false;
	await P('talk_sync', { put: [kp(C1, '要清的', [])] }, k('a')); r = await P('talk_clear', { all: true }, k('a')); ok('清空：云端、路由器都没了，给别的手机记号', r.ok && r.cs > 0 && !(await cloud(A)).length && !(await P('aic_get', {}, k('a'))).hist.length && (await P('talk_sync', { after: 0 }, k('c'))).cs === r.cs, r);
	// 钥匙没了（刷过固件）
	await P('talk_sync', { put: [kp(C1, '旧钥匙存的', [])] }, k('a')); fs.rmSync(E + '/bk.key'); r = await P('talk_sync', { after: 0, put: [kp(C1, '新钥匙存的', [])] }, k('a')); ok('刷过固件换了钥匙：旧的打不开，新的照常', r.s[0] > 0 && !r.err, r); r = await P('talk_sync', { after: 0 }, k('c')); ok('打不开的数得出来', r.bad === 1 && /新钥匙/.test(JSON.stringify(r)), r);
	// AI 连接器读不到钥匙
	r = await call(CKEY, { method: 'tools/call', params: { name: 'run_command', arguments: { command: 'cat ' + E + '/bk.key' } } }); ok('AI 读不到对话记录的钥匙', !JSON.stringify(r).includes(fs.readFileSync(E + '/bk.key', 'utf8').slice(0, 64)), r);
	ok('临时文件都清了', !fs.readdirSync('/tmp').some((x) => x.startsWith('cmcp_tk.')), fs.readdirSync('/tmp').filter((x) => x.startsWith('cmcp_tk')));
} catch (e) { ok('测试自己出错', false, e.stack); }
fs.rmSync(FAM, { force: true }); if (keep) fs.writeFileSync(FAM, keep); fs.rmSync(E, { recursive: true, force: true }); web.close(); ai.close();
let f = 0; for (const [n, c, note] of results) if (!c) { f++; console.log('✗ ' + n + '  ' + (typeof note === 'string' ? note : JSON.stringify(note) || '').slice(0, 700)); } console.log(`对话记录（路由器）：${results.length - f}/${results.length} 通过`); process.exit(f ? 1 : 0);
