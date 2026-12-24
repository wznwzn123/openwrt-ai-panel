// 6.1 上网统计（用户 11/30 18:16–19:0x）：usage_get / usage_set 的权限——开关只有主账号；家人要有「上网统计」权限，看哪些设备按主账号给他选的（他自己的 / 全家 / 勾的那几台）
// （下面是从 test_cgi_own.mjs 拷来的同一套准备：官网 + 一台托管路由器 + 用 ucode 跑接口程序）
// 原注释：6.0 第 17 项：家人仅管理自己的设备——没有「查看和管理所有设备」的子账号只看得到、只管得了自己名下的设备；
// 自动认（打开面板的那台手机）、自己认领要主账号确认、主账号指定；设备归孩子、暂停和计划是家长设的，孩子改不了；官网旧版不限制
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_own.mjs（会写 /tmp/dhcp.leases、/tmp/cmcp_traf.json、/etc/claude-mcp/pause.json，跑完还原）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawnSync } from 'child_process';
import { load, memStorage } from './load.mjs';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (u.hostname === 'api.cloudflare.com') { const R = (result) => new Response(JSON.stringify({ success: true, result, errors: [] })); if (m === 'POST' && u.pathname.endsWith('/cfd_tunnel')) return R({ id: 't' + Math.random(), token: 'tok' }); if (m === 'POST' && u.pathname.endsWith('/dns_records')) return R({ id: 'd' + Math.random() }); return R({}); }
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const H = () => env.H.get('hub'), S = () => H().ctx.storage;
const server = http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8138, z));
const B = 'http://localhost:8138';
const api = async (p, body, hdr = {}) => (await realFetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();
const ADM = { authorization: 'Bearer admin-key-1234567890' };

// 路由器：一台托管版
const inv = (await api('/api/admin/invites', { direct: true,  max: 5 }, ADM)).invite.code;
const R = await api('/api/register', { invite: inv, name: 'Home', model: 'x86' });
const ETC = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpus-'));
const TOKEN = 'tok' + 'x'.repeat(30);
fs.writeFileSync(ETC + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'c'.repeat(40) }));
fs.writeFileSync(ETC + '/hub.conf', `HUB=${B}\nSUB=${R.sub}\nRKEY=${R.rkey}\n`);
for (const f of ['/tmp/cmcp_fam.json', '/tmp/cmcp_lcfail', '/tmp/cmcp_devseen.json']) try { fs.rmSync(f); } catch (e) {}
try { fs.rmSync('/tmp/cmcp_fam.lock', { recursive: true }); } catch (e) {}
// 跑一次 CGI（异步，等官网回话）
const cgi = (pathInfo, msg, extra) => new Promise((z) => {
	const body = JSON.stringify(msg);
	import('child_process').then(({ spawn }) => {
		const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: ETC + '/config.json', PATH_INFO: pathInfo, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_SBIN: SBD, ...(extra || {}) } });
		let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
		p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
		p.stdin.end(body);
	});
});
let rid = 0;
const call = (dev, method, params, extra) => cgi('/' + TOKEN, { jsonrpc: '2.0', id: ++rid, method: 'panel/' + method, params: params || {}, client: 'panel', dev }, extra);
const open = (ticket, name) => cgi('/open', { jsonrpc: '2.0', id: ++rid, method: 'panel/open_login', params: { ticket, name }, client: 'panel' });
const devs = () => JSON.parse(fs.readFileSync(ETC + '/devices.json', 'utf8'));
const ticketOf = async (uid) => { const r = await H().famOpen(uid, R.sub); return (/#open=([a-z2-9]{24})$/.exec(r.url || '') || [])[1]; };
const clearCache = () => { try { fs.rmSync('/tmp/cmcp_fam.json'); } catch (e) {} };



const SBD = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpussb-')), ULOG = SBD + '/usage.log', OUTF = SBD + '/cmcp_usage.json';
// 假的 cmcp-usage：记下怎么叫的；on / off 照真的写状态文件；check 回能记
fs.writeFileSync(SBD + '/cmcp-usage', `#!/bin/sh\necho "$*" >> ${ULOG}\ncase "$1" in\non) [ -f ${SBD}/fail ] && { echo '{"ok":false,"error":"打开 DNS 记录后 dnsmasq 没起来，已经恢复原样"}'; exit 0; }; echo '{"on":true,"dns":true,"at":1}' > ${ETC}/usage.json; echo '{"ok":true,"dns":true}' ;;\noff) echo '{"on":false}' > ${ETC}/usage.json; echo '{"ok":true}' ;;\ncheck) echo '{"on":false,"dns":false,"why":"Nikki 接管了 DNS，dnsmasq 看不到查询","oaf":false,"busy":false}' ;;\nesac\n`, { mode: 0o755 });
fs.writeFileSync(SBD + '/cmcp-notify', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
const X = { CMCP_US_OUTF: OUTF };
const PH = 'c0:00:00:00:00:01', PAD = 'c0:00:00:00:00:02', TV = 'c0:00:00:00:00:03';
const BAK = {}, F = ['/tmp/dhcp.leases'];
for (const f of F) BAK[f] = fs.existsSync(f) ? fs.readFileSync(f) : null;
const TT = Math.floor(Date.now() / 1000) + 3600;
fs.writeFileSync('/tmp/dhcp.leases', [`${TT} ${PH} 10.67.0.21 bob-phone *`, `${TT} ${PAD} 10.67.0.22 kid-pad *`, `${TT} ${TV} 10.67.0.24 tv *`].join('\n') + '\n');
const rec = (n, mins, b) => [n, 600, 700, mins, b, 700];
fs.writeFileSync(OUTF, JSON.stringify({ day: '2026-11-30', at: 1, devs: {
	[PH]: { n: 'bob-phone', act: 30, b: 5000, h: Array(24).fill(0).map((_, i) => (i === 19 ? 5000 : 0)), d: { 'www.douyin.com': rec(3, 20, 4000), 'weibo.com': rec(1, 25, 100), 'a.example.com': rec(1, 2, 10) }, x: { '8.8.4.4': [0, 600, 700, 3, 50, 700] } },
	[PAD]: { n: 'kid-pad', act: 60, b: 9000, h: [], d: { 'www.bilibili.com': rec(5, 50, 9000) }, x: {} },
	[TV]: { act: 5, b: 100, h: [], d: {}, x: {} },
}, ipd: { '1.2.3.4': 'secret-map.example' } }));
try {
	const mkUser = async (email) => { await api('/api/account/register', { email, password: 'pass-' + email.slice(0, 3) + '-1234' }); return S().get('e:' + email); };
	const ua = await mkUser('alice@x.com'), ub = await mkUser('bob@x.com');
	{ const d = await S().get('d:' + R.sub); d.users = [ua]; d.owner = ua; d.subs = {}; await S().put('d:' + R.sub, d); const u = await S().get('u:' + ua); u.devs = [{ sub: R.sub, at: Date.now() }]; await S().put('u:' + ua, u); }
	const devA = (await open(await ticketOf(ua), 'A')).result.dev;
	const su = (await call(devA, 'fam', { op: 'sudo', code: '' })).result.sudo;
	// 还没打开
	let r = await call(devA, 'usage_get', {}, X);
	ok('[主账号] 还没打开：on=false，先告诉他能不能记网址（Nikki 的原因）', r.result && r.result.on === false && r.result.dns === false && /Nikki/.test(r.result.why || '') && r.result.owner === true && r.result.devs.length === 0, JSON.stringify(r).slice(0, 300));
	// 开启失败
	fs.writeFileSync(SBD + '/fail', '');
	r = await call(devA, 'usage_set', { on: true }, X);
	ok('[主账号] 开启失败：报 cmcp-usage 的原因', r.error && /dnsmasq 没起来/.test(r.error.message), JSON.stringify(r).slice(0, 200));
	fs.rmSync(SBD + '/fail');
	r = await call(devA, 'usage_set', { on: true }, X);
	ok('[主账号] 打开：叫 cmcp-usage on，回来就是设备列表', r.result && r.result.on === true && r.result.dns === true && /^on$/m.test(fs.readFileSync(ULOG, 'utf8')) && r.result.devs.length === 3, JSON.stringify(r).slice(0, 300));
	ok('[主账号] 列表按在线分钟排；名字从 DHCP 记录来；最常用的网址按分钟排', r.result.devs[0].mac === PAD && r.result.devs[1].name === 'bob-phone' && r.result.devs[1].top[0][0] === 'weibo.com' && r.result.devs[1].top[0][1] === 25, JSON.stringify(r.result.devs[1]));
	ok('[主账号] 不给网址和地址的对照表（ipd）', !JSON.stringify(r).includes('secret-map'));
	r = await call(devA, 'usage_get', { mac: PH }, X);
	ok('[主账号] 点进一台：全部网址、对不上的地址、每小时流量', r.result.det && r.result.det.mac === PH && r.result.det.doms.length === 3 && r.result.det.x[0][0] === '8.8.4.4' && r.result.det.h[19] === 5000, JSON.stringify(r.result.det).slice(0, 300));
	r = await call(devA, 'usage_get', { mac: 'c0:00:00:00:00:99' }, X);
	ok('[主账号] 暂无记录的设备：报错', r.error && /没有这台设备的记录/.test(r.error.message));
	// 「服务器地址 → 公司」表（6.1 按服务器地址认 App）：经路由器从官网下载，存内存盘，面板按版本缓存
	{
		const { IPS_ORGS, IPS_V } = await import('../ips-data.js');
		// 测试的官网是 http://localhost（hub.conf 只认 https 的），用 CMCP_SP_HUB 指过去
		const IPF = SBD + '/ips.json', XI = { ...X, CMCP_US_IPSF: IPF, CMCP_SP_HUB: B };
		r = await call(devA, 'usage_ips', {}, XI);
		ok('[地址表] 路由器下载官网的表给面板（版本、公司数一样），存进内存盘', r.result && r.result.v === IPS_V && r.result.orgs.length === IPS_ORGS.length && fs.existsSync(IPF) && fs.existsSync(IPF + '.used'), JSON.stringify(r).slice(0, 200));
		ok('[地址表] 地址段原样带过来（苹果 17.0.0.0/8）', r.result?.orgs && / ?17\.0\.0\.0\/8/.test((r.result.orgs.find((o) => o[0] === 'apple') || [])[4] || ''));
		r = await call(devA, 'usage_ips', { v: IPS_V }, XI);
		ok('[地址表] 面板带着一样的版本来：只回「没变」', r.result && r.result.same === true && !r.result.orgs);
		fs.writeFileSync(IPF, JSON.stringify({ v: 'abcdef12', orgs: [['bad id!', 'x', '', '', '1.2.3.0/24', ''], ['ok', '好', 'Ok', 'nope!', '1.2.3.0/24 999.1/8 rm -rf', 'fe80::/10']] }));
		fs.utimesSync(IPF, new Date(), new Date(Date.now() - 2 * 86400 * 1000));
		r = await call(devA, 'usage_ips', {}, { ...XI, CMCP_SP_HUB: 'http://127.0.0.1:9' });
		ok('[地址表] 超过一天、下载不下来：先用旧的（下次 10 分钟后再试）', r.result && r.result.v === 'abcdef12' && fs.existsSync(IPF + '.fail'));
		fs.rmSync(IPF); fs.rmSync(IPF + '.fail');
		r = await call(devA, 'usage_ips', {}, { ...XI, CMCP_SP_HUB: 'http://127.0.0.1:9' });
		ok('[地址表] 没有旧的又下载不下来：说清楚', r.result && /下载官网的地址表失败/.test(r.result.err || ''), JSON.stringify(r).slice(0, 200));
		fs.writeFileSync(SBD + '/ipsbad.json', JSON.stringify({ ok: true, v: 'abcdef34', orgs: [['bad id!', 'x', '', '', '1.2.3.0/24', ''], ['ok', '好', 'Ok', 'nope!', '1.2.3.0/24 999.1/8 rm;-rf', 'fe80::/10 zz::/1']] }));
		const srv2 = http.createServer((q, w) => { w.writeHead(200, { 'content-type': 'application/json' }); w.end(fs.readFileSync(SBD + '/ipsbad.json')); });
		await new Promise((z) => srv2.listen(8139, z));
		fs.rmSync(IPF + '.fail', { force: true });
		r = await call(devA, 'usage_ips', {}, { ...XI, CMCP_SP_HUB: 'http://127.0.0.1:8139' });
		srv2.close();
		ok('[地址表] 官网给的东西先过一遍：编号乱写的丢掉、乱写的 App 编号清空、只留像样的地址段', r.result && r.result.orgs.length === 1 && r.result.orgs[0][3] === '' && r.result.orgs[0][4] === '1.2.3.0/24' && r.result.orgs[0][5] === 'fe80::/10', JSON.stringify(r).slice(0, 300));
		fs.rmSync(IPF, { force: true });
	}
	// 家人 B：先没有「上网统计」
	const jc = await call(devA, 'fam', { op: 'join_create', sudo: su, name: 'Bob', perms: ['msg', 'parent'] });
	await H().famJoin(ub, jc.result.code);
	const devB = (await open(await ticketOf(ub), 'B')).result.dev;
	r = await call(devB, 'usage_get', {}, X);
	ok('[家人] 没有「上网统计」权限：看不了', r.error && !r.result, JSON.stringify(r).slice(0, 200));
	r = await call(devB, 'usage_ips', {}, { ...X, CMCP_US_IPSF: SBD + '/ips2.json', CMCP_SP_HUB: B });
	ok('[家人] 地址表是公开数据：没有「上网统计」也能拿', r.result && Array.isArray(r.result.orgs), JSON.stringify(r).slice(0, 200));
	r = await call(devB, 'usage_set', { on: false }, X);
	ok('[家人] 开关：不行', r.error && !/^off$/m.test(fs.readFileSync(ULOG, 'utf8')));
	// 主账号给他开「上网统计」，范围默认他自己的设备
	r = await call(devA, 'fam', { op: 'sub_set', sudo: su, target: ub, perms: ['msg', 'node', 'speed', 'usage'] });
	clearCache();
	fs.writeFileSync(ETC + '/devown.json', JSON.stringify({ [PH]: { uid: ub, ok: true, how: 'auto', at: 1 } }));
	r = await call(devB, 'usage_get', {}, X);
	ok('[家人] 开了权限、默认范围：只看到他自己名下的设备', r.result && r.result.devs.map((d) => d.mac).join() === PH && r.result.owner === false, JSON.stringify(r).slice(0, 300));
	r = await call(devB, 'usage_get', { mac: PAD }, X);
	ok('[家人] 点别人的设备：暂无记录', r.error && /没有这台设备的记录/.test(r.error.message));
	// 全家
	await call(devA, 'fam', { op: 'sub_set', sudo: su, target: ub, us: { m: 'all' } });
	clearCache();
	r = await call(devB, 'usage_get', {}, X);
	ok('[家人] 范围改成全家：三台都看得到', r.result && r.result.devs.length === 3, JSON.stringify(r).slice(0, 200));
	// 勾的那几台（大写的 MAC 也认、乱写的丢掉）
	await call(devA, 'fam', { op: 'sub_set', sudo: su, target: ub, us: { m: 'pick', macs: [TV.toUpperCase(), 'not-a-mac'] } });
	clearCache();
	r = await call(devB, 'usage_get', {}, X);
	ok('[家人] 范围改成勾的设备：只看到电视', r.result && r.result.devs.map((d) => d.mac).join() === TV, JSON.stringify(r).slice(0, 200));
	const mem = (await call(devA, 'fam', { op: 'members' })).result;
	ok('[官网] 家人列表带范围（给面板编辑用），乱写的 MAC 去掉', JSON.stringify(mem.subs.find((x) => x.uid === ub).us) === JSON.stringify({ m: 'pick', macs: [TV] }), JSON.stringify(mem.subs.find((x) => x.uid === ub).us));
	ok('[官网] 模板名不受「上网统计」影响：家人那几项 + 上网统计 还算「家人」', mem.subs.find((x) => x.uid === ub).tpl === 'family', mem.subs.find((x) => x.uid === ub).tpl);
	// 拿掉权限
	await call(devA, 'fam', { op: 'sub_set', sudo: su, target: ub, perms: ['msg', 'parent'] });
	clearCache();
	r = await call(devB, 'usage_get', {}, X);
	ok('[家人] 拿掉权限：马上看不了', r.error && !r.result);
	// 关掉
	r = await call(devA, 'usage_set', { on: false }, X);
	ok('[主账号] 关掉：叫 cmcp-usage off，回来 on=false、无设备', r.result && r.result.on === false && r.result.devs.length === 0 && /^off$/m.test(fs.readFileSync(ULOG, 'utf8')));
} finally {
	for (const f of F) { if (BAK[f] == null) { try { fs.rmSync(f); } catch (e) {} } else fs.writeFileSync(f, BAK[f]); }
	server.close();
}
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] !== undefined && !x[1] ? '（' + String(x[2]).slice(0, 400) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
