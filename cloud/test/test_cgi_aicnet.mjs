// 6.7 第 30 项：面板里的 AI 对话把网改断了——等网回来、告诉它已经撤回、它自己接着做（src/mcp/50-aichat.uc 的 hold / nets，33-ng.uc，cmcp-netguard）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_aicnet.mjs（在 cloud 目录里运行）
// 假厂家 down = true 时来一个断一个（路由器没网的样子）；测网换成读文件；时间都缩短
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : JSON.stringify(note)); };
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpacn-'));
const E = D + '/etc', CFG = D + '/config', SB = D + '/sbin', NG = D + '/ng', AN = D + '/an', T = D + '/t', RUN = D + '/run.log', INI = D + '/init.d', M = D + '/m';
for (const d of [E, CFG, SB, T, INI, M]) fs.mkdirSync(d, { recursive: true });
const exe = (f, s) => { fs.writeFileSync(f, s); fs.chmodSync(f, 0o755); };
fs.copyFileSync(path.resolve('../src/bin/cmcp-netguard'), SB + '/cmcp-netguard'); fs.chmodSync(SB + '/cmcp-netguard', 0o755);
exe(SB + '/cmcp-notify', '#!/bin/sh\nexit 0\n'); exe(D + '/wifi', '#!/bin/sh\n');
for (const s of ['network', 'firewall', 'dnsmasq', 'openclash']) exe(INI + '/' + s, '#!/bin/sh\nexit 0\n');
const TOKEN = 'tok' + 'q'.repeat(30), CKEY = 'k'.repeat(40), KEY = 'sk-' + 'testKEY1234567890abcdWXYZ', SU = 's'.repeat(32);
const setConf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, wifi_bin: D + '/wifi', init_dir: INI, ai_mode: 'full', ...x }));
const NET0 = "config interface 'lan'\n\toption proto 'static'\n\toption ipaddr '192.168.1.1'\n\nconfig interface 'wan'\n\toption proto 'dhcp'\n";
const WL0 = "config wifi-device 'radio0'\n\toption band '2g'\n\toption channel '6'\n\nconfig wifi-iface 'w0'\n\toption device 'radio0'\n\toption network 'lan'\n\toption mode 'ap'\n\toption ssid 'Home'\n\toption encryption 'psk2'\n\toption key 'Home-Pass-2024!'\n";
const cf = (n) => fs.readFileSync(CFG + '/' + n, 'utf8');
let down = false; const socks = new Set();
const net = (v) => { down = !v; fs.writeFileSync(T + '/net', v ? '1' : '0'); if (!v) for (const s of socks) s.destroy(); };
fs.writeFileSync(M + '/meminfo', 'MemTotal: 500000 kB\nMemAvailable: 300000 kB\n');
fs.writeFileSync('/tmp/cmcp_sudo.json', JSON.stringify({ [SU]: { exp: Math.floor(Date.now() / 1000) + 3000, dev: '', kind: 'pw' } }));
const reqs = []; let plan = [];
const sse = (res, arr, end = true) => { for (const x of arr) res.write('data: ' + (typeof x === 'string' ? x : JSON.stringify(x)) + '\n\n'); if (end) res.end(); };
const oai = (d, f) => ({ id: 'x', model: 'deepseek-v9', choices: [{ index: 0, delta: d, finish_reason: f || null }] });
const srv = http.createServer((q, res) => {
	let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
		let j = null; try { j = JSON.parse(b); } catch (e) {}
		if (/\/models/.test(q.url)) { res.writeHead(200); return res.end(JSON.stringify({ data: /claude/.test(q.url) ? [{ id: 'claude-opus-9' }] : [{ id: 'deepseek-v9-pro' }] })); }
		res.writeHead(200, { 'content-type': 'text/event-stream' });
		if (/9\.11/.test(b)) return /claude/.test(q.url) ? sse(res, [{ type: 'message_start', message: { model: j.model, usage: { input_tokens: 5 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '9.9' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } }]) : sse(res, [oai({ content: '9.9' }), oai({}, 'stop'), '[DONE]']);
		reqs.push({ u: q.url, j }); const p = plan.shift();
		if (!p) return res.end();
		if (p.fn) return p.fn(res);
		sse(res, p.ev);
	});
});
srv.on('connection', (s) => { if (down) return s.destroy(); socks.add(s); s.on('close', () => socks.delete(s)); });
await new Promise((z) => srv.listen(0, '127.0.0.1', z));
const BASE = 'http://127.0.0.1:' + srv.address().port;
const ENV = { CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_NG: NG, CMCP_AN: AN, CMCP_AN_T: T, CMCP_AN_STEP: '1', CMCP_AN_DOWN: '5', CMCP_AN_HOME: '12', CMCP_AN_H0: '2', CMCP_AN_MIN: '4', CMCP_AN_W1: '6', CMCP_AN_W2: '4', CMCP_NG_RUN: RUN, CMCP_NG_WAIT: '5', CMCP_INITD: INI, CMCP_RCD: D + '/rc.d', CMCP_OC_DIR: D + '/oc', CMCP_UCI_DIR: CFG, CMCP_GUEST_ETC: E,
	CMCP_AIC_D: M + '/aic', CMCP_AIC_U: BASE, CMCP_AIC_LO: '1', CMCP_AIC_PX: '', CMCP_MEMINFO: M + '/meminfo', CMCP_SEAL_K: M + '/seal/k', SCRIPT_FILENAME: M + '/mcp', PATH: SB + ':' + process.env.PATH };
exe(M + '/mcp', `#!/bin/sh\nexec env ${UC} ${path.resolve('../src/www/cgi-bin/mcp')}\n`);
const P = (m, a) => new Promise((z) => {
	const b = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + m, params: a || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + path.resolve('../src/www/cgi-bin/mcp')], { env: { ...process.env, ...ENV, PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let r = null; try { r = JSON.parse(out.slice(i + 4)); } catch (e) { r = { raw: out }; } z(r.error ? { err: r.error.message } : r.result ?? r); });
	p.stdin.end(b);
});
const steps = new Set();
const wait = async (cid, f, ms = 40000) => { const t = Date.now(); let r; while (Date.now() - t < ms) { r = await P('aic_poll', { cid, after: 0 }); if (r.step) steps.add(r.step.name); if (f(r)) return r; await sleep(150); } return { ...r, timeout: true }; };
const done = (cid, ms) => wait(cid, (r) => !r.on, ms);
const tool = (name, a, id = 'c' + Math.random().toString(36).slice(2, 8)) => ({ ev: [oai({ tool_calls: [{ index: 0, id, function: { name, arguments: JSON.stringify(a) } }] }), oai({}, 'tool_calls')] });
const say = (t) => ({ ev: [oai({ content: t }), oai({}, 'stop'), '[DONE]'] });
const bad = (v = 'none') => tool('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: v }], reload: 'network' });
const resN = () => { try { return fs.readFileSync(AN + '.res', 'utf8').trim().split('\n').length; } catch (e) { return 0; } };
const kill = () => { try { process.kill(+fs.readFileSync(AN + '/pid', 'utf8')); } catch (e) {} };
// 设置改坏了就没网，放回去就有网
let link = null; const auto = (delay = 0) => { clearInterval(link); let t0 = 0; link = setInterval(() => { const b = !/dhcp/.test(cf('network')); if (!b) { t0 = 0; if (down) net(true); } else { t0 = t0 || Date.now(); if (!down && Date.now() - t0 >= delay) net(false); } }, 60); };
const reset = async (x) => { clearInterval(link); kill(); await sleep(200); for (const f of [NG, AN, AN + '.res', AN + '.told', AN + '.lk', E + '/ainet', E + '/netguard', RUN, '/tmp/cmcp_ai_ask.json']) fs.rmSync(f, { recursive: true, force: true }); fs.writeFileSync(CFG + '/network', NET0); fs.writeFileSync(CFG + '/wireless', WL0); fs.writeFileSync(CFG + '/firewall', "config zone 'z'\n"); fs.writeFileSync(CFG + '/dhcp', "config dnsmasq 'd'\n"); for (const k of ['dns', 'fwd', 'home']) fs.writeFileSync(T + '/' + k, '1'); fs.writeFileSync(T + '/svc', ''); net(true); setConf(x); reqs.length = 0; plan = []; steps.clear(); };
const lastU = (j) => { const u = j.messages.filter((m) => m.role === 'user').pop(); return typeof u.content === 'string' ? u.content : u.content.map((c) => c.text || '').join(''); };
try {
	await reset(); let r = await P('aic_save', { v: 'deepseek', key: KEY, sudo: SU }); if (r.err) throw new Error(r.err);

	/* ---- 改完马上断：问不到厂家 ---- */
	await reset(); auto(); plan = [bad(), say('上次的改动断网了，我换个办法。')];
	r = await P('aic_send', { text: '把宽带改一下' }); const cid = r.cid;
	r = await wait(cid, (z) => z.step?.name === '网络恢复中'); ok('断网时页面写「网络恢复中」', !r.timeout, r.step);
	r = await done(cid);
	ok('网回来以后 AI 自己接着做，不用点重试', !r.on && r.l[r.l.length - 1].r === 'a' && /换个办法/.test(r.l[r.l.length - 1].t), r.l);
	ok('设置放回去了', cf('network') === NET0 && resN() === 1);
	const e = r.l.find((x) => x.nt);
	ok('对话里有一条撤回的说明', e && e.t === '修改导致断网 已恢复原来的设置' && e.nt.why === 'net' && e.nt.f.join() === 'network' && e.nt.n === 1, e);
	ok('没有报「连不上」这类错', r.l.filter((x) => x.r === 'e').length === 1, r.l);
	const q = reqs[reqs.length - 1].j;
	ok('告诉 AI：断了什么、放回了什么、不要原样再改', /路由器自动检查：刚才的改动以后，路由器连不上外网，已经自动撤回，放回的配置：network。现在网络正常。不要原样再改一遍/.test(lastU(q)), lastU(q));
	ok('那一步的结果还在它前面', q.messages[q.messages.length - 2].role === 'tool', q.messages.slice(-3));
	ok('说明里写了路由器会自己测、自己恢复', /路由器都会先存一份原来的设置/.test(q.messages[0].content));

	/* ---- 说完了才断 ---- */
	await reset(); auto(2500); plan = [bad(), say('改好了。'), say('刚才的改动断网了，已经放回去。')];
	r = await P('aic_send', { cid, text: '再改一下' });
	r = await wait(cid, (z) => z.l.some((x) => x.t === '改好了。') && z.step); ok('说完了先不结束，在检查网络', r.on && /正在检查网络|网络恢复中/.test(r.step?.name), r.step);
	r = await done(cid); let l = r.l.slice(-3);
	ok('后来断了、撤回了：AI 接着说明', l[0].t === '改好了。' && l[1].nt && /已经放回去/.test(l[2].t) && cf('network') === NET0, l);

	/* ---- 改完没断 ---- */
	await reset(); plan = [bad('pppoe'), say('改好了。')]; fs.writeFileSync(CFG + '/network', NET0);
	r = await P('aic_send', { cid, text: '改成拨号' }); let t0 = Date.now(); r = await done(cid);
	ok('没断：测完就正常结束，改的留着', r.l[r.l.length - 1].t === '改好了。' && /pppoe/.test(cf('network')) && !resN() && steps.has('正在检查网络'), [r.l.slice(-2), [...steps]]);
	await reset(); plan = [tool('run_command', { command: 'echo a; echo b' }), say('看过了。')]; t0 = Date.now();
	r = await P('aic_send', { cid, text: '看' }); r = await done(cid); ok('只是查看的命令：说完就结束，不多等', Date.now() - t0 < 4000 && !steps.has('正在检查网络'), Date.now() - t0);

	/* ---- 同一句里断两次 ---- */
	await reset(); auto(); plan = [bad(), bad('static'), bad('none'), say('断了两次，要不要继续？')];
	r = await P('aic_send', { cid, text: '一定要改' }); r = await done(cid, 90000);
	const nts = r.l.filter((x) => x.nt).slice(-2), last = r.l[r.l.length - 1], t3 = r.l[r.l.length - 2];
	ok('同一句里又断一次：两次都撤回', nts.length === 2 && nts[1].nt.n === 2 && resN() === 2 && cf('network') === NET0, nts);
	ok('第三次不让改', t3.r === 't' && t3.ok === false && /已经有 2 次改动让路由器断网/.test(t3.o), t3);
	ok('停下来问用户', /要不要继续/.test(last.t), last);
	ok('也告诉它不要再改了', reqs.some((x) => /这句话里已经断了 2 次，不要再改了/.test(JSON.stringify(x.j.messages))));
	await reset(); plan = [bad('pppoe'), say('好')]; r = await P('aic_send', { cid, text: '继续' }); r = await done(cid);
	ok('用户说继续以后又能改', /pppoe/.test(cf('network')), r.l.slice(-2));

	/* ---- 等的时候点停止 ---- */
	await reset(); auto(); plan = [bad(), say('不该走到这里')]; r = await P('aic_send', { cid, text: '改' });
	await wait(cid, (z) => z.step?.name === '网络恢复中'); await P('aic_stop'); t0 = Date.now(); r = await done(cid);
	ok('等的时候点「停止」马上停', Date.now() - t0 < 3000 && r.l[r.l.length - 1].t === '已停止', [Date.now() - t0, r.l.slice(-2)]);
	const wt = Date.now(); while (!resN() && Date.now() - wt < 20000) await sleep(200);
	ok('停了 AI，恢复照样做', resN() === 1 && cf('network') === NET0);
	plan = [say('刚才那步断网撤回了。')]; r = await P('aic_send', { cid, text: '怎么样了' }); r = await done(cid);
	ok('下一句时告诉它撤回过', r.l[r.l.length - 2].nt && /自动撤回/.test(lastU(reqs[reqs.length - 1].j)), r.l.slice(-3));

	/* ---- 厂家正回着话时断的 ---- */
	await reset(); auto(1200); plan = [bad(), { fn: async (res) => { sse(res, [oai({ content: '我看一下' })], false); } }, say('断网了，已撤回。')];
	r = await P('aic_send', { cid, text: '改' }); r = await done(cid);
	ok('话说到一半断的：不留半截，重新问', /断网了，已撤回/.test(r.l[r.l.length - 1].t) && !r.l.slice(-4).some((x) => x.t === '我看一下'), r.l.slice(-4));

	/* ---- 用户正在等点「保留」 ---- */
	await reset(); let w = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	plan = [bad('pppoe'), say('好了')]; r = await P('aic_send', { cid, text: '改' });
	r = await wait(cid, (z) => z.step?.name === '等待确认网络设置'); ok('用户没点「保留」之前 AI 等着', !r.timeout && cf('network') === NET0, r.step);
	await P('net_confirm', { token: w.token }); r = await done(cid); ok('点完就接着做', /pppoe/.test(cf('network')) && /已提交/.test(r.l[r.l.length - 2].o), r.l.slice(-2));

	/* ---- 每次确认 ---- */
	await reset({ ai_mode: 'ask' }); auto(); plan = [bad(), say('撤回了')]; r = await P('aic_send', { cid, text: '改' });
	r = await wait(cid, (z) => z.ask); await P('ai_answer', { id: r.ask.id, ok: true }); r = await done(cid);
	ok('每次确认：点了允许、断了，一样撤回接着做', r.l[r.l.length - 1].t === '撤回了' && r.l[r.l.length - 2].nt && cf('network') === NET0, r.l.slice(-3));

	/* ---- 家里没有设备连上来：卡片 ---- */
	await reset(); plan = [tool('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.key', value: 'New-Pass-9988' }], reload: 'wireless' }), say('密码改好了。')];
	r = await P('aic_send', { cid, text: '改密码' }); const hm = setInterval(() => { if (fs.existsSync(AN + '/ok.home')) { clearInterval(hm); fs.writeFileSync(T + '/home', '0'); } }, 50); /* 路由器记下「原来有设备连着」以后才断；写死 0.6 秒的话，机器忙时会断在它记之前 */
	r = await wait(cid, (z) => z.net && z.step?.name === '等待设备连接'); ok('对话页拿得到「是否保留」的卡片', r.net?.what === 'AI' && r.step?.name === '等待设备连接', [r.net, r.step]);
	await P('net_confirm', { token: r.net?.token }); r = await done(cid); ok('点「保留」以后正常结束', r.l[r.l.length - 1].t === '密码改好了。' && /9988/.test(cf('wireless')), r.l.slice(-2));

	/* ---- 重试、存下来的带回来 ---- */
	await reset(); auto(); plan = [bad()]; r = await P('aic_send', { cid, text: '改' }); r = await done(cid, 60000);
	ok('撤回以后厂家不回话：出错那条能重试', r.l[r.l.length - 1].r === 'e' && !r.l[r.l.length - 1].nt && r.l[r.l.length - 2].nt, r.l.slice(-3));
	plan = [say('接着说')]; r = await P('aic_send', { cid, retry: true }); r = await done(cid);
	ok('重试不会把「撤回」那条丢掉', r.l[r.l.length - 2].nt && r.l[r.l.length - 1].t === '接着说' && /自动撤回/.test(lastU(reqs[reqs.length - 1].j)), r.l.slice(-3));
	plan = [say('记得')]; r = await P('aic_send', { cid: 'abcdefgh23', text: '还记得吗', hist: [{ r: 'u', t: '改' }, { r: 'e', t: '修改导致断网 已恢复原来的设置', nt: { why: 'net', ok: true, f: ['network', '坏 <x>'], n: 1 } }, { r: 'e', t: 'x', nt: { why: 'zzz' } }] }); await done('abcdefgh23');
	const js = JSON.stringify(reqs[reqs.length - 1].j.messages); ok('手机存下来的带回来：AI 还知道撤回过；乱写的不要', /自动撤回，放回的配置：network。/.test(js) && !js.includes('坏 <x>'), js.slice(-600));

	/* ---- Claude 的格式 ---- */
	await reset(); r = await P('aic_save', { v: 'claude', key: KEY, sudo: SU }); if (r.err) throw new Error(r.err); reqs.length = 0; auto();
	const cl = (bl, stop) => ({ ev: [{ type: 'message_start', message: { model: 'claude-opus-9', usage: { input_tokens: 9 } } }, ...bl, { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 5 } }, { type: 'message_stop' }] });
	plan = [cl([{ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu1', name: 'uci_set', input: {} } }, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ operations: [{ op: 'set', key: 'network.wan.proto', value: 'none' }], reload: 'network' }) } }], 'tool_use'), cl([{ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '撤回了，换个做法。' } }], 'end_turn')];
	r = await P('aic_send', { text: '改宽带' }); r = await done(r.cid); const cm = reqs[reqs.length - 1].j.messages;
	ok('Claude：工具结果和撤回的说明都带上，接着做', /换个做法/.test(r.l[r.l.length - 1].t) && JSON.stringify(cm).includes('tool_result') && /自动撤回/.test(JSON.stringify(cm[cm.length - 1])), [r.l.slice(-3), cm.slice(-2)]);
	ok('Claude：工具结果紧跟在调用后面', cm.some((m, i) => m.role === 'assistant' && JSON.stringify(m).includes('tool_use') && m && cm[i + 1]?.content?.[0]?.type === 'tool_result'), cm.map((m) => m.role + ':' + m.content.map?.((c) => c.type)));
} catch (e) { ok('测试没跑完：' + e.stack, false); }
clearInterval(link); kill(); await sleep(200); srv.close(); for (const s of socks) s.destroy();
fs.rmSync(D, { recursive: true, force: true }); for (const f of ['/tmp/cmcp_ai_ask.json', '/tmp/cmcp_sudo.json']) try { fs.rmSync(f); } catch (e) {}
const no = results.filter((x) => !x[1]);
for (const [n, , note] of no) console.log('✗', n, note === undefined ? '' : JSON.stringify(note));
console.log(`对话里断网接着做：${results.length - no.length} / ${results.length} 通过`);
process.exit(no.length ? 1 : 0);
