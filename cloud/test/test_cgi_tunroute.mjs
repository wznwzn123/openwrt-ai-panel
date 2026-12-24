// 12/05「隧道自动选择线路」的接口：panel/tun_route、panel/auto 里的 tr 和 tunroute 开关；
// 自动选线路切到代理时（tunbypass.off 原因「线路」开头）「隧道直连 Cloudflare」开关照旧显示开着
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_tunroute.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcptrc-')), SB = E + '/sbin', LOG = E + '/route.log', OCI = E + '/openclash.init';
fs.mkdirSync(SB);
const TOK = 't'.repeat(32);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK }));
fs.copyFileSync(path.resolve('../src/bin/cmcp-proxy'), SB + '/cmcp-proxy');
const TR = { on: true, via: 'proxy', at: 1, why: '经「Final」连 Cloudflare 55 毫秒，直连 157 毫秒', d: 157, p: 55, grp: 'Final', edges: ['香港'], manual: false, cool: null };
fs.writeFileSync(SB + '/cmcp-route', `#!/bin/sh\necho "$*" >> ${LOG}\n[ "$1" = --tunstatus ] && echo '${JSON.stringify(TR)}'\nexit 0\n`);
fs.writeFileSync(SB + '/cmcp-tunbypass', `#!/bin/sh\n[ "$1" = status ] && { [ -f ${E}/tunbypass.off ] && echo "已关闭 x" || echo 已开启; }\nexit 0\n`);
fs.writeFileSync(SB + '/cmcp-guard', '#!/bin/sh\necho "{}"\n');
// 12/07「直连流量限速」：假的 cmcp-ratelimit，ocst 照 off.rlpx 回开没开，apply 记一笔
const RLOG = E + '/rl.log';
fs.writeFileSync(SB + '/cmcp-ratelimit', `#!/bin/sh\necho "$*" >> ${RLOG}\n[ "$1" = ocst ] && { [ -f ${E}/off.rlpx ] && on=false || on=true; echo "{\\"on\\":$on,\\"n\\":2,\\"guest\\":true,\\"run\\":true,\\"live\\":true,\\"low\\":null,\\"mem\\":null,\\"need\\":false}"; }\nexit 0\n`);
for (const f of ['cmcp-proxy', 'cmcp-route', 'cmcp-tunbypass', 'cmcp-guard', 'cmcp-ratelimit']) fs.chmodSync(SB + '/' + f, 0o755);
fs.writeFileSync(OCI, '#!/bin/sh\n');
const cgi = (method, params, env = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, FAKE_PX: 'openclash:111', CMCP_OC_INIT: OCI, PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)), ...env } });
	let out = ''; p.stdout.on('data', (x) => (out += x));
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out.slice(0, 300) }); });
	p.stdin.end(body);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
	fs.rmSync('/tmp/cmcp_px.json', { force: true });
	let r = await cgi('tun_route');
	ok('tun_route：装了 OpenClash、有隧道：回 cmcp-route --tunstatus 的结果', r.result?.via === 'proxy' && r.result?.edges?.[0] === '香港', JSON.stringify(r).slice(0, 300));
	r = await cgi('tun_route', {}, { CMCP_OC_INIT: E + '/nope' });
	ok('tun_route：没装 OpenClash：null', r.result === null, JSON.stringify(r).slice(0, 200));
	fs.writeFileSync(E + '/local', '1');
	r = await cgi('tun_route');
	ok('tun_route：本地版（没有隧道）：null', r.result === null, JSON.stringify(r).slice(0, 200));
	fs.rmSync(E + '/local');
	r = await cgi('auto');
	ok('auto：带 tr、隧道自动选择线路默认开着', r.result?.tr?.via === 'proxy' && r.result?.on?.tunroute === true, JSON.stringify(r.result || r).slice(0, 300));
	ok('auto：没关过隧道直连：开关显示开着', r.result?.tb?.want === true);
	fs.writeFileSync(E + '/tunbypass.off', '线路：经「Final」连 Cloudflare 55 毫秒，直连 157 毫秒 1900000000\n');
	r = await cgi('auto');
	ok('auto：隧道自动选择线路切到代理（原因「线路」开头）：「隧道直连」开关照旧显示开着', r.result?.tb?.want === true, JSON.stringify(r.result?.tb));
	fs.writeFileSync(E + '/tunbypass.off', '面板关闭 1900000000\n');
	r = await cgi('auto');
	ok('auto：用户自己关了隧道直连：开关显示关着', r.result?.tb?.want === false, JSON.stringify(r.result?.tb));
	fs.rmSync(E + '/tunbypass.off');
	fs.rmSync(LOG, { force: true });
	r = await cgi('auto', { set: true, tunroute: false });
	ok('auto：关掉隧道自动选择线路：放 off.tunroute，回来的 on.tunroute 是 false', fs.existsSync(E + '/off.tunroute') && r.result?.on?.tunroute === false, JSON.stringify(r.result?.on));
	await wait(3500);
	ok('关掉以后过 2 秒在后台跑一次 cmcp-route --tunnel（走着代理就切回直连）', /--tunnel/.test(fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : ''), fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '暂无记录');
	r = await cgi('auto', { set: true, tunroute: true });
	ok('auto：再打开：删掉 off.tunroute', !fs.existsSync(E + '/off.tunroute') && r.result?.on?.tunroute === true);
	r = await cgi('auto');
	ok('auto：装了 OpenClash：带 rlpx（cmcp-ratelimit ocst），默认开着', r.result?.rlpx?.on === true && r.result?.rlpx?.n === 2 && r.result?.rlpx?.guest === true, JSON.stringify(r.result?.rlpx));
	fs.rmSync(RLOG, { force: true });
	r = await cgi('auto', { set: true, rlpx: false });
	ok('auto：关掉直连流量限速：放 off.rlpx、马上跑一次 cmcp-ratelimit apply，回来的 rlpx.on 是 false', fs.existsSync(E + '/off.rlpx') && /^apply/m.test(fs.readFileSync(RLOG, 'utf8')) && r.result?.rlpx?.on === false, (fs.existsSync(RLOG) ? fs.readFileSync(RLOG, 'utf8') : '') + JSON.stringify(r.result?.rlpx));
	r = await cgi('auto', { set: true, rlpx: true });
	ok('auto：再打开：删掉 off.rlpx', !fs.existsSync(E + '/off.rlpx') && r.result?.rlpx?.on === true);
	r = await cgi('auto', {}, { CMCP_OC_INIT: E + '/nope' });
	ok('auto：没装 OpenClash：没有 rlpx', r.result?.rlpx === null, JSON.stringify(r.result?.rlpx));
} finally {
	fs.rmSync(E, { recursive: true, force: true });
	fs.rmSync('/tmp/cmcp_px.json', { force: true });
}
console.log(results.map(([n, c, note]) => (c ? '✓ ' : '✗ ') + n + (!c && note ? '  ' + String(note).slice(0, 300) : '')).join('\n'));
const pass = results.filter((r) => r[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
