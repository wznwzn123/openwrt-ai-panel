// 12/06 App 在家直连（用户 00:2x 弹窗：只读的走家里、先核对路由器）
// panel/lan_pass（经隧道）给家里地址、家里通行证和核对值；panel/lan_hi（家里地址）回同一个核对值；
// 家里通行证只认家里局域网来的、只能读名单里的方法，别的地方都当过期
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_lanpass.mjs
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);

const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcplp-'));
const KEYF = E + '/lankey', PASSF = '/tmp/cmcp_pass.json';
const TMPF = [PASSF, '/tmp/cmcp_devseen.json'];
const clean = () => { for (const f of TMPF) try { fs.rmSync(f); } catch (e) {} try { fs.rmSync(KEYF); } catch (e) {} };
clean();
const CFG = E + '/uci'; fs.mkdirSync(CFG);
fs.writeFileSync(CFG + '/network', "config interface 'lan'\n\toption proto 'static'\n\toption ipaddr '192.168.6.1'\n\toption netmask '255.255.255.0'\n");
const TOKEN = 'tok' + 'p'.repeat(30);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'c'.repeat(40), uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG }));
fs.writeFileSync(E + '/lan_port', '906\n');
const BIN = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpbin-'));
fs.writeFileSync(BIN + '/cmcp-notify', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
// 两台手机：自建版用登录地址换的钥匙（按主账号算）
const now = Math.floor(Date.now() / 1000);
const D1 = 'aaaaaaa1', S1 = 'a'.repeat(32), D2 = 'bbbbbbb2', S2 = 'b'.repeat(32);
fs.writeFileSync(E + '/devices.json', JSON.stringify({ [D1]: { s: S1, name: '手机一', at: now, rot: now, via: '登录地址' }, [D2]: { s: S2, name: '手机二', at: now, rot: now, via: '登录地址' } }));

// 隧道进来的（cloudflared → 127.0.0.1:18765，带 Cf-Connecting-Ip）；家里局域网来的（App 发到 http://192.168.6.1:906）
const TUN = { REMOTE_ADDR: '127.0.0.1', HTTP_HOST: 'abcd2345.example.com', HTTP_CF_CONNECTING_IP: '203.0.113.7', CONTENT_TYPE: 'application/json' };
const LAN = { REMOTE_ADDR: '192.168.6.23', HTTP_HOST: '192.168.6.1:906', CONTENT_TYPE: 'application/json' };
const X = { PATH: BIN + ':' + process.env.PATH, CMCP_SBIN: BIN, CMCP_LANKEY_F: KEYF };
const cgi = (pathInfo, msg, xenv) => new Promise((z) => {
	const body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...X, ...xenv, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: pathInfo, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
let rid = 0;
const err = (r) => (r && r.error ? r.error.message : '');
const code = (r) => (r && r.error ? r.error.code : 0);
const call = (env, pass, method, params) => cgi('/pass', { jsonrpc: '2.0', id: ++rid, method, params: params || {}, client: 'panel', pass }, env);
const hi = (n, env = LAN) => cgi('/lan', { jsonrpc: '2.0', id: ++rid, method: 'panel/lan_hi', params: { n }, client: 'panel' }, env);
const passNew = async (dev, env = TUN) => (await call(env, undefined, 'panel/pass_new', { dev })).result?.pass;
const nonce = () => crypto.randomBytes(24).toString('hex').slice(0, 32);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------- 经隧道领家里通行证 ----------
const P1 = await passNew(D1 + '.' + S1);
ok('先用手机钥匙经隧道换到普通通行证', /^[a-z0-9]{32}$/.test(P1 || ''));
const n1 = nonce();
let r = await call(TUN, P1, 'panel/lan_pass', { n: n1 });
const L1 = r.result || {};
ok('lan_pass：给家里地址（IP、端口按 lan_port）', L1.ip === '192.168.6.1' && L1.port === 906, JSON.stringify(r).slice(0, 300));
ok('lan_pass：给一张 32 位的家里通行证，1 小时', /^[a-z0-9]{32}$/.test(L1.lp || '') && L1.lp !== P1 && Math.abs(L1.exp - (Date.now() + 3600e3)) < 120e3);
const KEY = (() => { try { return fs.readFileSync(KEYF, 'utf8').trim(); } catch (e) { return ''; } })();
ok('核对用的密钥只放在路由器内存里、只有 root 能读', /^[a-z0-9]{32}$/.test(KEY) && fs.existsSync(KEYF) && (fs.statSync(KEYF).mode & 0o777) === 0o600);
ok('lan_pass：核对值 = sha256(密钥:n)，不直接给密钥', L1.chk === sha(KEY + ':' + n1) && !JSON.stringify(L1).includes(KEY));
r = await call(TUN, P1, 'panel/lan_pass', { n: 'short' });
ok('lan_pass：核对码格式不对就不给', /核对码不对/.test(err(r)), err(r));
r = await call(TUN, undefined, 'panel/lan_pass', { n: nonce() });
ok('lan_pass：没有通行证领不到', code(r) === -32013, JSON.stringify(r).slice(0, 200));
r = await cgi('/' + TOKEN, { jsonrpc: '2.0', id: ++rid, method: 'panel/lan_pass', params: { n: nonce() }, client: 'panel' }, TUN);
ok('lan_pass：登录密钥地址领不到（只给手机通行证）', /先登录/.test(err(r)), err(r));

// ---------- 家里地址核对 ----------
r = await hi(n1);
ok('lan_hi：家里局域网来的，回同一个核对值', r.result?.chk === L1.chk, JSON.stringify(r).slice(0, 200));
const n2 = nonce();
r = await hi(n2);
ok('lan_hi：换一个 n 回不同的值（冒充的拿旧值对不上）', r.result?.chk === sha(KEY + ':' + n2) && r.result.chk !== L1.chk);
r = await hi(n1, TUN);
ok('lan_hi：隧道进来的不回', /只能在家里局域网里用/.test(err(r)), err(r));
r = await hi(n1, { ...LAN, CONTENT_TYPE: 'text/plain' });
ok('lan_hi：不是 JSON 请求不回', /只能在家里局域网里用/.test(err(r)));
r = await hi(n1, { ...LAN, HTTP_HOST: 'evil.example.com' });
ok('lan_hi：网址是外面的域名（DNS 重绑定）不回', /只能在家里局域网里用/.test(err(r)));
r = await hi('x');
ok('lan_hi：核对码格式不对不回', /核对码不对/.test(err(r)));

// ---------- 家里通行证能做什么 ----------
const LP = L1.lp;
r = await call(LAN, LP, 'panel/whoami');
ok('家里通行证：家里局域网来的能读 whoami，按这台手机算', r.result?.dev === D1 && r.result?.role === 'owner', JSON.stringify(r).slice(0, 200));
r = await call(LAN, LP, 'panel/rl_get');
ok('家里通行证：能读名单里的（限速设置）', !!r.result && !r.error, JSON.stringify(r).slice(0, 200));
r = await call(LAN, LP, 'panel/rl_set', { mac: 'aa:bb:cc:dd:ee:ff', down: 1 });
ok('家里通行证：改东西不认（当成过期）', code(r) === -32013, JSON.stringify(r).slice(0, 200));
r = await call(LAN, LP, 'panel/cloud_info');
ok('家里通行证：带密钥的读也不认（cloud_info）', code(r) === -32013);
r = await call(LAN, LP, 'panel/oc_state');
ok('家里通行证：带订阅地址的读也不认（oc_state）', code(r) === -32013);
r = await call(LAN, LP, 'panel/lan_pass', { n: nonce() });
ok('家里通行证：不能再领家里通行证', code(r) === -32013);
r = await call(LAN, LP, 'tools/call', { name: 'system_info', arguments: {} });
ok('家里通行证：AI 工具不认', code(r) === -32013);
r = await call(TUN, LP, 'panel/whoami');
ok('家里通行证：从隧道拿来用不认（截到也只能在家里用）', code(r) === -32013, JSON.stringify(r).slice(0, 200));
r = await call({ ...LAN, HTTP_X_FORWARDED_FOR: '203.0.113.9' }, LP, 'panel/whoami');
ok('家里通行证：经过反向代理转发的不认', code(r) === -32013);
// 开了面板锁（只开密码）的手机：新会话要输密码，带着还没过期的通行证（prev）续一张才免输。家里通行证不能拿来免输
{ const all = JSON.parse(fs.readFileSync(E + '/devices.json', 'utf8')); all[D1].lk = { salt: 'c2FsdHNhbHRzYWx0c2FsdA==', h: 'x', len: 4, at: now, fp: false }; fs.writeFileSync(E + '/devices.json', JSON.stringify(all)); }
r = await call(TUN, undefined, 'panel/pass_new', { dev: D1 + '.' + S1, prev: P1 });
ok('面板锁：带普通通行证续一张照旧免输', !!r.result?.pass, JSON.stringify(r).slice(0, 200));
r = await call(TUN, undefined, 'panel/pass_new', { dev: D1 + '.' + S1, prev: LP });
ok('面板锁：家里通行证不能拿来免输密码（prev）', code(r) === -32014, JSON.stringify(r).slice(0, 200));
{ const all = JSON.parse(fs.readFileSync(E + '/devices.json', 'utf8')); delete all[D1].lk; fs.writeFileSync(E + '/devices.json', JSON.stringify(all)); }
// 批量（面板打开时合成一次发）：每一个分开查
r = await cgi('/pass', [
	{ jsonrpc: '2.0', id: 901, method: 'panel/home_stats', params: {}, client: 'panel', pass: LP },
	{ jsonrpc: '2.0', id: 902, method: 'panel/update_check', params: {}, client: 'panel', pass: LP },
], LAN);
ok('批量：名单里的照常回、名单外的当过期', Array.isArray(r) && !r.find((x) => x.id === 901)?.error && r.find((x) => x.id === 902)?.error?.code === -32013, JSON.stringify(r).slice(0, 300));

// ---------- 普通通行证照旧 ----------
r = await call(LAN, P1, 'panel/rl_get');
ok('普通通行证在家里地址照旧能用（本地版、自建版家里打开）', !!r.result);
r = await call(TUN, P1, 'panel/cloud_info');
ok('普通通行证经隧道照旧什么都能读', !!r.result && !r.error);

// ---------- 每台手机的家里通行证最多 2 张，不挤掉普通的 ----------
let last = null;
for (let i = 0; i < 3; i++) last = (await call(TUN, P1, 'panel/lan_pass', { n: nonce() })).result?.lp;
const pm = JSON.parse(fs.readFileSync(PASSF, 'utf8'));
const mineLan = Object.values(pm).filter((e) => e.dev === D1 && e.lan).length, mineN = Object.values(pm).filter((e) => e.dev === D1 && !e.lan).length;
ok('同一台手机家里通行证最多留 2 张（旧的作废）', mineLan === 2 && !pm[LP], JSON.stringify(Object.values(pm)));
ok('普通通行证没被挤掉', mineN >= 1 && !!pm[P1]);
r = await call(LAN, last, 'panel/live');
ok('新领的家里通行证能用', !!r.result || (r.error && r.error.code !== -32013), JSON.stringify(r).slice(0, 200));

// ---------- 退出 / 锁上：家里通行证一起作废 ----------
await call(TUN, P1, 'panel/pass_drop');
r = await call(LAN, last, 'panel/whoami');
ok('「现在锁上」、退出：家里通行证一起作废', code(r) === -32013);

// ---------- 另一台手机的家里通行证只算它自己 ----------
const P2 = await passNew(D2 + '.' + S2);
r = await call(TUN, P2, 'panel/lan_pass', { n: nonce() });
r = await call(LAN, r.result?.lp, 'panel/whoami');
ok('家里通行证按领它的那台手机算', r.result?.dev === D2);

// ---------- 关了家里局域网入口 ----------
fs.writeFileSync(E + '/lan_off', '');
r = await call(TUN, P2, 'panel/lan_pass', { n: nonce() });
ok('关了家里局域网打开面板：不给家里通行证', /已关闭/.test(err(r)), err(r));
fs.rmSync(E + '/lan_off');

// ---------- 路由器重启（密钥没了）：家里地址不乱回 ----------
try { fs.rmSync(KEYF); } catch (e) {}
r = await hi(nonce());
ok('密钥没了（路由器重启）：lan_hi 不回核对值', !r.result && /还没发过/.test(err(r)), JSON.stringify(r).slice(0, 200));

// ---------- 托管版子账号：能领、权限照旧 ----------
fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:9\nSUB=abcd2345\nRKEY=' + 'k'.repeat(40) + '\n');
fs.writeFileSync('/tmp/cmcp_fam.json', JSON.stringify({ ok: true, owner: 'owneruid2345', subs: { subuid234567: { ok: true, perms: [] } }, pv: 3 }));
const D3 = 'ccccccc3', S3 = 'c'.repeat(32);
{ const all = JSON.parse(fs.readFileSync(E + '/devices.json', 'utf8')); all[D3] = { s: S3, name: '家人手机', at: now, rot: now, uid: 'subuid234567' }; fs.writeFileSync(E + '/devices.json', JSON.stringify(all)); }
const P3 = await passNew(D3 + '.' + S3);
r = await call(TUN, P3, 'panel/lan_pass', { n: nonce() });
const LP3 = r.result?.lp;
ok('托管版子账号：能领家里通行证', /^[a-z0-9]{32}$/.test(LP3 || ''), JSON.stringify(r).slice(0, 300));
r = await call(LAN, LP3, 'panel/whoami');
ok('托管版子账号：家里通行证照旧按子账号算', r.result?.role === 'sub', JSON.stringify(r).slice(0, 200));
r = await call(LAN, LP3, 'panel/core_ps');
ok('托管版子账号：没给的权限走家里照样挡', r.error?.code === -32012, JSON.stringify(r).slice(0, 200));
try { fs.rmSync('/tmp/cmcp_fam.json'); } catch (e) {}
fs.rmSync(E + '/hub.conf');

clean();
fs.rmSync(E, { recursive: true, force: true }); fs.rmSync(BIN, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + note)); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
