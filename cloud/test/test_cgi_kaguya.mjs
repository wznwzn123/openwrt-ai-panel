// かぐや（路由器）：自定义的话、头像、自定义命令
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_kaguya.mjs（在 cloud 目录里运行）；家人那部分在 test_cgi_own.mjs
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = [], ok = (n, c, note) => { results.push([n, !!c, note]); };
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpkg-')), SU = 's'.repeat(32), TOKEN = 'tok' + 'k'.repeat(30);
const conf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, uci: 'false', uci_dir: E, ...x })); conf({});
fs.writeFileSync('/tmp/cmcp_sudo.json', JSON.stringify({ [SU]: { exp: Math.floor(Date.now() / 1000) + 3000, dev: '', kind: 'pw' } }));
fs.writeFileSync(E + '/tunnel_token', 'eyJhIjoiZmFrZXR1bm5lbHRva2VuZm9ydGVzdGluZzEyMzQ1Njc4OTAi');
const P = (method, params) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_ETC: E, PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => (out += x)); p.on('close', () => { let j = null; try { j = JSON.parse(out.slice(out.indexOf('\r\n\r\n') + 4)); } catch (e) {} z(j ? (j.error ? { err: j.error.message } : j.result) : { err: 'raw ' + out.slice(0, 300) }); }); p.stdin.end(body); });
const M1 = 'aa:bb:cc:00:00:01', rd = (f) => { try { return fs.readFileSync(E + '/' + f, 'utf8'); } catch (e) { return ''; } };
try {
	let r = await P('kg_get', { me: true }); ok('一开始：没教过，常用的直接做、交给 AI 都开着', Array.isArray(r.say) && !r.say.length && r.first === true && r.ai === true && r.av === null && r.shell === true, r);
	r = await P('kg_set', { say: { say: ['我要睡了', '睡觉啦'], acts: [{ i: 'ledoff' }, { i: 'pause', dev: [M1, 'rm -rf /'], t: { hm: '07:00', min: -5 } }, { i: 'limit', dev: [M1], rate: { v: 10, up: true } }] } }); const id = r.say && r.say[0].id;
	ok('教一句：两种说法三件事，不认得的设备和时间去掉', r.say.length === 1 && r.say[0].say.length === 2 && r.say[0].acts.length === 3 && r.say[0].acts[1].dev.length === 1 && r.say[0].acts[1].t.hm === '07:00' && !('min' in r.say[0].acts[1].t) && r.say[0].acts[2].rate.up === true, r);
	{ const z = await P('kg_set', { say: { say: ['歇半小时'], acts: [{ i: 'pause', dev: [M1], t: { min: 30 } }] } }), y = (z.say || []).find((x) => x.say[0] === '歇半小时'); ok('停多少分钟存得住', y && y.acts[0].t.min === 30, z); await P('kg_set', { del: y && y.id }); }
	r = await P('kg_set', { say: { say: ['睡觉啦'], acts: [{ i: 'ledon' }] } }); ok('同一句不能教两次', /已添加 请修改/.test(r.err), r);
	r = await P('kg_set', { say: { id, say: ['睡觉啦'], acts: [{ i: 'ledon' }] } }); ok('改原来那句', r.say.length === 1 && r.say[0].id === id && r.say[0].acts[0].i === 'ledon', r);
	for (const [n, x, w] of [['没写说法', { say: ['  '], acts: [{ i: 'ledon' }] }, /请输入要说的话/], ['没选事', { say: ['甲'], acts: [] }, /请选择动作/], ['说法太长', { say: ['长'.repeat(40)], acts: [{ i: 'ledon' }] }, /30 个字/], ['动作乱写', { say: ['甲'], acts: [{ i: 'x;reboot' }] }, /无法识别/], ['网速无效', { say: ['甲'], acts: [{ i: 'limit', rate: { v: -1 } }] }, /网速无效/], ['没有的命令', { say: ['甲'], acts: [{ i: 'cmd', id: 'nope' }] }, /已不存在/]]) { r = await P('kg_set', { say: x }); ok('拦住：' + n, w.test(r.err), r); }
	r = await P('kg_set', { first: false, ai: false }); ok('开关存得住', r.first === false && r.ai === false && r.say.length === 1); await P('kg_set', { first: true, ai: true });
	// 头像
	r = await P('kg_set', { img: 'data:image/svg+xml;base64,PHN2Zz4=' }); ok('头像只收 jpg png webp', /图片无效/.test(r.err), r); r = await P('kg_set', { img: 'data:image/png;base64,' + 'A'.repeat(60001) }); ok('头像太大不收', /过大/.test(r.err), r);
	r = await P('kg_set', { img: 'data:image/webp;base64,QUJD' }); ok('换头像', !!r.av && (await P('kg_img')).u === 'data:image/webp;base64,QUJD', r); r = await P('kg_set', { img: '' }); ok('恢复原来的', r.av === null && (await P('kg_img')).u === null, r);
	// 命令
	r = await P('kg_set', { cmd: { n: '看时间', c: 'date' } }); ok('加命令要先确认本人', /请先验证身份/.test(r.err) && !rd('kgcmd.json'), r);
	r = await P('kg_set', { cmd: { n: '看时间', c: 'echo hi; cat ' + E + '/tunnel_token', ask: true }, sudo: SU }); const c = r.cid; ok('确认过就能加，权限 600', !!c && r.cmds[c].ask === true && (fs.statSync(E + '/kgcmd.json').mode & 0o777) === 0o600, r);
	ok('命令和教的话分开放（备份和搬家不带命令）', !rd('kaguya.json').includes('echo hi') && /kgcmd\\\.json/.test(fs.readFileSync('../src/bin/cmcp-backup', 'utf8')) && /'kaguya\.json'/.test(fs.readFileSync('../src/mcp/45-move.uc', 'utf8')) && !/kgcmd/.test(fs.readFileSync('../src/mcp/45-move.uc', 'utf8')));
	r = await P('kg_run', { id: c }); ok('每次询问的：没点过不跑', /每次需要确认/.test(r.err), r);
	r = await P('kg_run', { id: c, ok: true }); ok('点了才跑，里面的密钥打码', r.code === 0 && /^hi/.test(r.out) && !r.out.includes('ZmFrZXR1bm5lbH') && /\*{6}/.test(r.out), r);
	r = await P('kg_run', { id: 'zzz', command: 'id', c: 'id', ok: true }); ok('只认存好的编号，不能直接给命令', /已不存在/.test(r.err), r);
	r = await P('kg_set', { cmd: { id: c, n: '看时间', c: 'echo 1', ask: false } }); ok('关掉「每次询问」也要确认本人', /请先验证身份/.test(r.err), r);
	r = await P('kg_set', { cmd: { id: c, n: '看时间', c: 'exit 3', ask: false }, sudo: SU }); ok('改命令', r.cid === c && r.cmds[c].ask === false); r = await P('kg_run', { id: c }); ok('关了就直接跑，出错的写退出码', r.code === 3, r);
	r = await P('kg_set', { say: { say: ['看看几点'], acts: [{ i: 'cmd', id: c }] } }); ok('一句话里带命令只存编号', r.say.length === 2 && r.say[1].acts[0].id === c, r);
	conf({ allow_shell: false }); r = await P('kg_run', { id: c }); ok('路由器上关了命令行：不能跑', /已关闭命令行/.test(r.err), r); r = await P('kg_set', { cmd: { n: 'a', c: 'id' }, sudo: SU }); ok('也不能加', /已关闭命令行/.test(r.err), r); ok('页面知道不能用命令', (await P('kg_get')).shell === false); conf({});
	r = await P('kg_set', { cmd: { id: c, del: true }, sudo: SU }); ok('删命令', !Object.keys(r.cmds).length, r); r = await P('kg_set', { del: id }); ok('删一句', r.say.length === 1, r);
	for (let i = 0; i < 60; i++) await P('kg_set', { say: { say: ['第' + i + '句'], acts: [{ i: 'ledon' }] } }); r = await P('kg_set', { say: { say: ['再来一句'], acts: [{ i: 'ledon' }] } }); ok('最多 60 句', /最多 60 句/.test(r.err), r);
	// 资料库：从官网拿常见问题
	{
		const http = await import('http'); let hits = 0, mode = 'ok'; const items = Array.from({ length: 30 }, (_, i) => ({ id: 'q-' + i, cat: 'x', q: '问题 ' + i, a: '回答 ' + i, kw: 'k' })).concat([{ id: 'BAD id', q: 'x', a: 'y' }, { id: 'noans', q: 'x' }]);
		const sv = http.createServer((q, s) => { hits++; if (mode === '500') { s.writeHead(500); return s.end(); } s.writeHead(200); s.end(mode === 'html' ? '<html>' : mode === 'few' ? JSON.stringify({ items: items.slice(0, 3) }) : JSON.stringify({ ok: true, items })); }); await new Promise((z) => sv.listen(0, '127.0.0.1', z));
		process.env.CMCP_KG_HUB = 'http://127.0.0.1:' + sv.address().port; process.env.CMCP_KG_FAQ = E + '/faq.json';
		r = await P('kg_faq', {}); ok('常见问题：从官网拿，不合格的不要', r.items && r.items.length === 30 && r.items[0].q === '问题 0' && /^[0-9a-f]{12}$/.test(r.v) && hits === 1, r); const v = r.v;
		r = await P('kg_faq', { v }); ok('常见问题：没变只回一句，一天内不再问官网', r.same === true && !r.items && hits === 1, r);
		const old = Date.now() / 1000 - 90000; fs.utimesSync(E + '/faq.json', old, old); mode = '500'; r = await P('kg_faq', {}); ok('常见问题：官网出错用上次的', r.items && r.items.length === 30 && hits === 2, r); r = await P('kg_faq', {}); ok('常见问题：刚失败过 10 分钟内不再问', r.items && hits === 2, hits);
		fs.rmSync(E + '/faq.json'); fs.rmSync(E + '/faq.json.fail'); mode = 'html'; r = await P('kg_faq', {}); ok('常见问题：回的不是数据就说没有', r.none === true, r); fs.rmSync(E + '/faq.json.fail'); mode = 'few'; r = await P('kg_faq', {}); ok('常见问题：少得不像样的不用', r.none === true, r); sv.close();
	}
	// 添加订阅：下载完她要接话（6.7 第 33 项）。日志照 OpenClash 自己写的样子
	{
		const D = E + '/occfg', LG = E + '/oc.log'; fs.mkdirSync(D); process.env.CMCP_OC_CFG = D; process.env.CMCP_OC_LOG = LG; const now = () => Math.floor(Date.now() / 1000), y = (n) => 'proxies:\n' + Array.from({ length: n }, (_, i) => `  - {name: "n${i}", type: ss}\n`).join('') + 'proxy-groups:\n  - name: a\n    proxies:\n      - n0\n';
		const old = '2026-12-26 02:00:00 【线】Update Error, Please Try Again Later...\n'; fs.writeFileSync(LG, old); const o = Buffer.byteLength(old), t = now() + 5;
		r = await P('sub_res', { name: '线', o, t }); ok('下载结果：还没开始，上一次的失败不算', r.busy === true && r.idle === true, r);
		fs.appendFileSync(LG, 'Start Updating Config File【线】...\nConfig File【线】Subscribed Failed, Trying to Download Without Agent...\n【线】Update Error, Please Try Again Later...\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：打不开', r.ok === false && r.why === 'net', r);
		fs.writeFileSync(LG, old + 'Config File【线】Subscribed Failed, Trying to Download Without Agent...\nUpdated Config【线】Has No Proxy Field, Update Exit...\n【线】Update Error\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：没有节点', r.why === 'empty', r);
		fs.writeFileSync(LG, old + 'Updated Config【线】Has No Proxy Field, Trying To Download Without Agent...\nConfig File Format Validation Failed...\n【线】Update Error\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：格式不支持，以最后写的为准', r.why === 'format', r);
		fs.writeFileSync(D + '/线.yaml', y(28)); fs.writeFileSync(LG, old + 'Config File【线】Download Successful, Start To Create...\nConfig File【线】Update Successful!\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：成功，数出 28 个节点', r.ok === true && r.n === 28, r);
		fs.writeFileSync(D + '/线.yaml', 'proxies: []\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：文件里一个都没有也算失败', r.why === 'empty', r); fs.writeFileSync(D + '/线.yaml', 'proxy-providers:\n  a:\n    url: x\nproxies:\n'); r = await P('sub_res', { name: '线', o, t }); ok('下载结果：节点在别处，不写几个', r.ok === true && r.n == null, r);
		fs.writeFileSync(D + '/线.yaml', y(3)); fs.writeFileSync(LG, '短\n'); r = await P('sub_res', { name: '线', o: 5000, t: now() - 100 }); ok('下载结果：重启时日志重新开始过，看文件是不是新的', r.ok === true && r.n === 3, r); r = await P('sub_res', { name: '线', o: 5000, t: now() + 100 }); ok('下载结果：文件是以前的不算', r.idle === true, r);
		for (const n of ['../../etc/passwd', '', 'a\nb']) { r = await P('sub_res', { name: n, o, t }); ok('下载结果：怪名字不收 ' + JSON.stringify(n), /订阅不存在/.test(r.err || ''), r); }
	}
} catch (e) { ok('中途出错', false, e.stack); }
fs.rmSync(E, { recursive: true, force: true }); try { fs.rmSync('/tmp/cmcp_sudo.json'); } catch (e) {}
const bad = results.filter((x) => !x[1]); for (const b of bad) console.log('✗ ' + b[0], JSON.stringify(b[2] || '').slice(0, 500)); console.log(`かぐや（路由器）：${results.length - bad.length}/${results.length} 通过`); process.exit(bad.length ? 1 : 0);
