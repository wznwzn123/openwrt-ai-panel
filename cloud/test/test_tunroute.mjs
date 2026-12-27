// 12/05「隧道自动选线路」（cmcp-route --tunnel / --tundown / --tunstatus）：直连 Cloudflare 明显慢时把隧道切到 OpenClash 代理，
// 走代理时隧道断了 20 秒切回直连；规则集里 cloudflared 直连两行跟着 tunbypass.off 去掉、加回（lib.uc bl_ruleset_write）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_tunroute.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcptr-'));
const ETC = D + '/etc', TMP = D + '/tr.json', RUN = D + '/run.log', LIBD = D + '/lib', OC = D + '/oc';
for (const d of [ETC, LIBD + '/cmcp', OC]) fs.mkdirSync(d, { recursive: true });
fs.copyFileSync(path.resolve('../src/lib/lib.uc'), LIBD + '/cmcp/lib.uc');
let T = 1900000000;
const BASE = { CMCP_TR_ETC: ETC, CMCP_TR_TMP: TMP, CMCP_TR_RUN: RUN, CMCP_TR_OC: '1', CMCP_TR_READY: '4', CMCP_TR_IDLE: '1', CMCP_TR_EDGES: '' };
const route = (args, env = {}) => spawnSync('sh', ['-c', UC + ` -L '${LIBD}/*.uc' ` + JSON.stringify(path.resolve('../src/bin/cmcp-route')) + ' ' + args], { encoding: 'utf8', env: { ...process.env, ...BASE, CMCP_ROUTE_NOW: String(T), ...env } });
const runs = () => (fs.existsSync(RUN) ? fs.readFileSync(RUN, 'utf8') : '');
const clr = () => fs.rmSync(RUN, { force: true });
const cur = () => { try { return JSON.parse(fs.readFileSync(ETC + '/tunroute.json', 'utf8')); } catch (e) { return null; } };
const tmp = () => { try { return JSON.parse(fs.readFileSync(TMP, 'utf8')); } catch (e) { return null; } };
// 假的 tunbypass：跑 RUN 里记下的 off / on，维持 tunbypass.off（真的切换由 cmcp-tunbypass 做，这里只看 cmcp-route 叫了什么）
const applyRun = () => {
	for (const l of runs().split('\n')) {
		const m = /cmcp-tunbypass off '([^']*)'/.exec(l);
		if (m) fs.writeFileSync(ETC + '/tunbypass.off', m[1] + ' ' + T + '\n');
		if (/cmcp-tunbypass on$/.test(l)) fs.rmSync(ETC + '/tunbypass.off', { force: true });
	}
};
const step = (args, env) => { clr(); const r = route(args, env); applyRun(); return r; };
let s = null;
try {
	// ---- 直连 → 代理：要连续 3 次（每 30 分钟测一次）都快一半以上，直连超过 120 毫秒 ----
	step('--tunnel', { CMCP_TR_FAKE: '170,55' });
	ok('第 1 次测：只记下，不切', !cur() && tmp()?.hist?.length === 1 && !/cmcp-tunbypass/.test(runs()), JSON.stringify(tmp()));
	T += 600; step('--tunnel', { CMCP_TR_FAKE: '170,55' });
	ok('不到 30 分钟：不测', tmp()?.hist?.length === 1);
	T += 1300; step('--tunnel', { CMCP_TR_FAKE: '175,140' });
	ok('有一次代理没快一半：不切', tmp()?.hist?.length === 2 && !cur());
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '170,55' });
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '168,57' });
	ok('最近 3 次里有一次不够快：还不切', !cur(), JSON.stringify(tmp()?.hist));
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '180,52', CMCP_TR_IDLE: '0' });
	ok('3 次都快一半以上，但有人在用面板：先记下要切，不重启隧道', !cur() && tmp()?.pend === 'proxy' && !/kill/.test(runs()), JSON.stringify(tmp()));
	T += 300; step('--tunnel', { CMCP_TR_FAKE: '180,52' });
	ok('没人用了：切到代理（tunbypass off「线路：…」、重启隧道）', cur()?.via === 'proxy' && /cmcp-tunbypass off '线路：经「Proxy」连接 Cloudflare 52 毫秒 直连 180 毫秒'/.test(runs()) && /pidof cloudflared/.test(runs()) && !tmp()?.pend, runs());
	ok('切了以后测的记录清空，下次重新攒', tmp()?.hist?.length === 0);
	// ---- 走代理时：隧道断了 ----
	clr(); let r = route('--tundown', { CMCP_TR_WAIT: '0', CMCP_TR_READY: '2' }); applyRun();
	ok('--tundown：隧道其实连着：不切', cur()?.via === 'proxy' && !/cmcp-tunbypass/.test(runs()));
	clr(); r = route('--tundown', { CMCP_TR_WAIT: '0', CMCP_TR_READY: '0' }); applyRun();
	ok('--tundown：20 秒还没连上：切回直连、重启隧道，冷却 1 小时', cur()?.via === 'direct' && cur()?.cool === T + 3600 && /cmcp-tunbypass on/.test(runs()) && /pidof cloudflared/.test(runs()) && !fs.existsSync(ETC + '/tunbypass.off'), runs() + JSON.stringify(cur()));
	clr(); route('--tundown', { CMCP_TR_WAIT: '0', CMCP_TR_READY: '0' });
	ok('--tundown：已经是直连：什么都不做', runs() === '');
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '180,52' }); }
	ok('冷却期（1 小时）内代理再快也不切', cur()?.via === 'direct', JSON.stringify(cur()));
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '180,52' });
	ok('冷却过了、最近 3 次都快：再切到代理', cur()?.via === 'proxy', JSON.stringify(cur()));
	// ---- 代理 → 直连 ----
	for (let i = 0; i < 2; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '180,170' }); }
	ok('代理变慢 2 次：还不切回', cur()?.via === 'proxy');
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '90,80' });
	ok('3 次都不再明显更快：切回直连', cur()?.via === 'direct' && /cmcp-tunbypass on/.test(runs()), JSON.stringify(cur()));
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '100,30' }); }
	ok('直连本来就不慢（不到 120 毫秒）：不切', cur()?.via === 'direct');
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60' }); }
	ok('又慢了：切到代理', cur()?.via === 'proxy');
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,0' });
	ok('代理测不通 1 次：不切', cur()?.via === 'proxy');
	T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,0' });
	ok('代理连着 2 次测不通：切回直连', cur()?.via === 'direct' && /测不通/.test(cur()?.why || ''), JSON.stringify(cur()));
	// ---- --tunnel now：马上连测 3 次（排查、实测用）----
	T += 60; step('--tunnel now', { CMCP_TR_FAKE: '177,55' });
	ok('--tunnel now：一次测 3 下，够条件马上切', cur()?.via === 'proxy', JSON.stringify(tmp()));
	// ---- 关掉、没有 OpenClash、没有隧道 ----
	fs.writeFileSync(ETC + '/off.tunroute', '1 面板关闭\n');
	T += 60; step('--tunnel');
	ok('自动处理里关掉：走着代理就切回直连', cur()?.via === 'direct' && /已关闭/.test(cur()?.why || ''));
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60' }); }
	ok('关掉以后：不再测、不再切', cur()?.via === 'direct' && !/cmcp-tunbypass/.test(runs()));
	fs.rmSync(ETC + '/off.tunroute');
	T += 1800; step('--tunnel now', { CMCP_TR_FAKE: '200,60' });
	T += 60; step('--tunnel', { CMCP_TR_READY: '', CMCP_TR_FAKE: '200,60' });
	ok('没有隧道程序了（换成本地版）：切回直连', cur()?.via === 'direct' || /cmcp-tunbypass on/.test(runs()), runs());
	T += 1800; step('--tunnel now', { CMCP_TR_FAKE: '200,60' });
	T += 1800; step('--tunnel', { CMCP_TR_OC: '0', CMCP_TR_FAKE: '200,60' });
	ok('OpenClash 停着：不测，走代理的记录留着（起来以后接着用）', cur()?.via === 'proxy' && !/cmcp-tunbypass/.test(runs()));
	// ---- 用户自己关的「隧道直连」、直连连不上自动关的：不管 ----
	fs.writeFileSync(ETC + '/tunbypass.off', '手动关闭 ' + T + '\n'); fs.rmSync(ETC + '/tunroute.json');
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60' }); }
	ok('手动关了隧道直连：不测、不切、不碰 tunbypass', !cur() && !/cmcp-tunbypass/.test(runs()));
	clr(); route('--tundown', { CMCP_TR_WAIT: '0', CMCP_TR_READY: '0' });
	ok('手动关的：--tundown 也不管', runs() === '');
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: 'cloudflared_tunnel_server_locations{connection_id="0",edge_location="lax11"} 1\ncloudflared_tunnel_server_locations{connection_id="1",edge_location="hkg03"} 1\ncloudflared_tunnel_server_locations{connection_id="2",edge_location="lax13"} 1' }).stdout);
	ok('--tunstatus：手动关的写 manual、走代理，机房写城市名去重', s.manual === true && s.via === 'proxy' && JSON.stringify(s.edges) === '["洛杉矶","香港"]' && s.on === true, JSON.stringify(s));
	fs.writeFileSync(ETC + '/tunbypass.off', '自动：直连连不上 ' + T + '\n');
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60' }); }
	ok('直连连不上自动关的：也不管', !cur() && !/cmcp-tunbypass/.test(runs()));
	fs.rmSync(ETC + '/tunbypass.off');
	// 记着走代理、tunbypass.off 却没了（被还原）：当作直连
	fs.writeFileSync(ETC + '/tunroute.json', JSON.stringify({ via: 'proxy', at: T }));
	T += 60; step('--tunnel');
	ok('记着走代理但隧道直连被重新打开：改记成直连', cur()?.via === 'direct');
	s = JSON.parse(route('--tunstatus').stdout);
	ok('--tunstatus：直连、带最近一次测的毫秒', s.via === 'direct' && s.manual === false && typeof s.d === 'number', JSON.stringify(s));
	// ---- 有人在用：看请求记录（看门狗自己的 split_check、wg_check 不算）----
	const RL = D + '/req.log';
	fs.writeFileSync(RL, `${T - 30} panel/split_check 1200 ok\n${T - 20} panel/wg_check 90 ok\n`);
	fs.writeFileSync(ETC + '/tunroute.json', JSON.stringify({ via: 'direct', at: T - 9999 })); fs.writeFileSync(TMP, JSON.stringify({ last: T - 1, hist: [], pend: 'proxy', why: 'x' }));
	step('--tunnel', { CMCP_TR_IDLE: '', CMCP_TR_REQLOG: RL });
	ok('最近 2 分钟只有看门狗的请求：算没人用，切', cur()?.via === 'proxy', runs());
	fs.writeFileSync(RL, `${T - 50} panel/live 8 ok\n`); fs.writeFileSync(TMP, JSON.stringify({ last: T - 1, hist: [], pend: 'direct', why: 'x' }));
	step('--tunnel', { CMCP_TR_IDLE: '', CMCP_TR_REQLOG: RL });
	ok('50 秒前有人开着面板：不切，等下一次', cur()?.via === 'proxy' && tmp()?.pend === 'direct');
	fs.writeFileSync(RL, `${T - 200} tools/call:run_command 900 ok\n`);
	step('--tunnel', { CMCP_TR_IDLE: '', CMCP_TR_REQLOG: RL });
	ok('AI 的请求超过 2 分钟了：切', cur()?.via === 'direct');
	// ---- 12/06 最终报告①：走代理时核对隧道真的在 Clash 里（OpenClash 重启后隧道会直连重连上，一直不回代理）----
	const px = () => { fs.writeFileSync(ETC + '/tunroute.json', JSON.stringify({ via: 'proxy', at: T })); fs.writeFileSync(ETC + '/tunbypass.off', '线路：x ' + T + '\n'); fs.writeFileSync(TMP, JSON.stringify({ last: T, hist: [] })); };
	const FK = { CMCP_TR_FAKE: '180,52' };
	px(); T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '4,4' });
	ok('核对：隧道 4 条都在 Clash 里：不重连，记下 4 条', !/pidof cloudflared/.test(runs()) && tmp()?.cn?.n === 4, runs() + JSON.stringify(tmp()));
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout);
	ok('核对：在 Clash 里：状态不是 stray', s.via === 'proxy' && s.stray === false, JSON.stringify(s));
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '0,0', CMCP_TR_IDLE: '0' });
	ok('核对：Clash 里没有隧道、有人在用面板：先不重连', !/pidof cloudflared/.test(runs()) && tmp()?.cn?.n === 0, runs());
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout);
	ok('核对：没在 Clash 里：状态写 stray（面板写「正在重连」）', s.via === 'proxy' && s.stray === true, JSON.stringify(s));
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '0,0' });
	ok('核对：没人用了：重连一次隧道，不碰 tunbypass、记录还是走代理', /pidof cloudflared/.test(runs()) && !/cmcp-tunbypass/.test(runs()) && cur()?.via === 'proxy' && tmp()?.rc === T, runs() + JSON.stringify(tmp()));
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout);
	ok('核对：刚重连：不再算 stray', s.stray === false, JSON.stringify(s));
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '0,0' });
	ok('核对：重连后 5 分钟还没进 Clash：30 分钟内不再重连', !/pidof cloudflared/.test(runs()));
	T += 1600; step('--tunnel', { ...FK, CMCP_TR_CONNS: '0,0' });
	ok('核对：过了 30 分钟还不在：再重连一次', /pidof cloudflared/.test(runs()));
	// 12/07：只进了一部分（4 条里 3 条在 Clash）也算没全进；在 Clash 里但走 DIRECT 的不算
	T += 1800; step('--tunnel', { ...FK, CMCP_TR_CONNS: '3,3', CMCP_TR_READY: '4', CMCP_TR_IDLE: '0' });
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout);
	ok('核对：4 条里只有 3 条在 Clash、有人在用：先不重连，状态写 stray', !/pidof cloudflared/.test(runs()) && s.stray === true && tmp()?.cn?.n === 3 && tmp()?.cn?.r === 4, runs() + JSON.stringify(tmp()));
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '3,3', CMCP_TR_READY: '4' });
	ok('核对：4 条里只有 3 条在 Clash、没人用了：重连一次', /pidof cloudflared/.test(runs()), runs());
	T += 1800; step('--tunnel', { ...FK, CMCP_TR_CONNS: '4,2', CMCP_TR_READY: '4' });
	ok('核对：4 条都在 Clash 里但 2 条走 DIRECT：也算没全进，重连', /pidof cloudflared/.test(runs()), runs());
	T += 1800; step('--tunnel', { ...FK, CMCP_TR_CONNS: '5,5', CMCP_TR_READY: '4' });
	s = JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout);
	ok('核对：Clash 里比隧道条数多（旧连接还没清）：不重连，不算 stray', !/pidof cloudflared/.test(runs()) && s.stray === false, runs());
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '' });
	ok('核对：Clash 接口查不到：不重连，也不算 stray', !/pidof cloudflared/.test(runs()) && tmp()?.cn === undefined && JSON.parse(route('--tunstatus', { CMCP_TR_EDGES: '' }).stdout).stray === false, runs() + JSON.stringify(tmp()));
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '0,0', CMCP_TR_READY: '0' });
	ok('核对：隧道没连上：交给 --tundown，这里不重连', !/pidof cloudflared/.test(runs()));
	// ---- 12/06 最终报告③：OpenClash 没开「路由本机代理」：切了也是直连 ----
	T += 300; step('--tunnel', { ...FK, CMCP_TR_CONNS: '4,4', CMCP_TR_SELF: '0' });
	ok('本机代理关着、走着代理：改回直连，不重启隧道（本来就直连）', cur()?.via === 'direct' && /cmcp-tunbypass on/.test(runs()) && !/pidof cloudflared/.test(runs()) && /路由本机代理/.test(cur()?.why || ''), runs() + JSON.stringify(cur()));
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60', CMCP_TR_SELF: '0' }); }
	ok('本机代理关着：代理再快也不切', cur()?.via === 'direct' && !/cmcp-tunbypass/.test(runs()));
	for (let i = 0; i < 3; i++) { T += 1800; step('--tunnel', { CMCP_TR_FAKE: '200,60', CMCP_TR_SELF: '1' }); }
	ok('本机代理打开以后：照常测、够条件切到代理', cur()?.via === 'proxy');
	// ---- 规则集：tunbypass.off 在，cloudflared 直连两行去掉 ----
	const bl = (env) => { const r = spawnSync('sh', ['-c', UC + ` -L '${LIBD}/*.uc' -e 'import * as L from "cmcp.lib"; L.bl_ruleset_write();'`], { encoding: 'utf8', env: { ...process.env, CMCP_OC_DIR: OC, ...env } }); return (r.stderr || '') + (fs.existsSync(OC + '/rule_provider/cmcp_blacklist.yaml') ? fs.readFileSync(OC + '/rule_provider/cmcp_blacklist.yaml', 'utf8') : ''); };
	let y = bl({ CMCP_TB_OFF: D + '/nope' });
	ok('规则集：隧道直连开着：cloudflared、7844 直连', /PROCESS-NAME,cloudflared/.test(y) && /DST-PORT,7844/.test(y) && /api\.cloudflare\.com/.test(y), y);
	fs.writeFileSync(D + '/tboff', '线路：x 1\n');
	y = bl({ CMCP_TB_OFF: D + '/tboff' });
	ok('规则集：tunbypass.off 在（走代理）：去掉 cloudflared、7844 两行，云端报告那行留着', !/PROCESS-NAME,cloudflared/.test(y) && !/DST-PORT,7844/.test(y) && /api\.cloudflare\.com/.test(y), y);
	// ---- cmcp-tunbypass：「线路」开头的关掉只去掉插件名单里的地址段，国内 DNS 那份留着（12/05 实测：去掉的话只连得上 2 条）----
	const R = D + '/root', DNS = D + '/dns', WD = D + '/wd', LN = R + '/etc/openclash/custom/openclash_custom_localnetwork_ipv4.list';
	for (const d of [R + '/etc/openclash/custom', DNS, WD]) fs.mkdirSync(d, { recursive: true });
	const tb = (a) => spawnSync('sh', [path.resolve('../src/bin/cmcp-tunbypass'), ...a], { encoding: 'utf8', env: { ...process.env, TB_ROOT: R, TB_DNSDIR: DNS, TB_DRY: '1', FAKE_PX: 'openclash:111', WD_DIR: WD, TB_PX: path.resolve('../src/bin/cmcp-proxy'), TB_NOW: String(T) } });
	const has = () => fs.existsSync(LN) && /^198\.41\.192\.0\/20$/m.test(fs.readFileSync(LN, 'utf8'));
	const dns = () => fs.existsSync(DNS + '/cmcp-tunnel.conf');
	tb(['apply']);
	ok('tunbypass apply：OpenClash 直连名单有隧道地址段、国内 DNS 那份写了', has() && dns());
	tb(['off', '线路：经「Final」连 Cloudflare 55 毫秒，直连 157 毫秒']);
	ok('tunbypass off「线路…」：名单里的地址段去掉，国内 DNS 那份留着', !has() && dns(), fs.existsSync(LN) ? fs.readFileSync(LN, 'utf8') : '');
	ok('tunbypass status：已关闭（原因第一段）', /^已关闭：线路/.test(tb(['status']).stdout));
	fs.rmSync(DNS + '/cmcp-tunnel.conf');
	tb(['check']);
	ok('tunbypass check（路由器重启后）：「线路」关着只补国内 DNS，不把地址段加回名单', !has() && dns());
	tb(['on']);
	ok('tunbypass on：地址段加回名单', has() && dns());
	tb(['off', '面板关闭']);
	ok('tunbypass off（用户自己关）：名单和国内 DNS 都去掉（照旧）', !has() && !dns());
	tb(['check']);
	ok('tunbypass check：用户自己关的不动', !has() && !dns());
	// ---- 面板线路：OpenClash 正在重启时不测不换（用户 12/28 00:06 的截图：0 点自动更新重启，通知里多一条「面板改走直连 代理节点打不开面板」）----
	{
		const ST = D + '/pr.json', LG = D + '/oclog', T0 = Math.floor(Date.now() / 1000);
		const pr = (env) => { fs.rmSync(ST, { force: true }); const r = route('panel.example.com', { CMCP_ROUTE_ST: ST, CMCP_ROUTE_DRY: '1', CMCP_ROUTE_FAKE: '40,0', CMCP_ROUTE_NOW: String(T0), CMCP_RT_OCI: LIBD, CMCP_RT_EN: '1', CMCP_RT_LOG: LG, ...env }); return [r.stdout.trim(), fs.existsSync(ST)]; };
		const log = (...l) => fs.writeFileSync(LG, l.join('\n') + '\n'), UP = '2026-12-28 00:00:33 [Tip] OpenClash Start Successful!', DN = '2026-12-28 00:00:02 [Tip] OpenClash Stoping...';
		log(DN, UP); let x = pr({ CMCP_RT_AGE: '4000' });
		ok('面板线路：OpenClash 早就启动好了，代理测不通：照旧改走直连', /"direct": true/.test(x[0]) && /代理节点打不开面板/.test(x[0]) && x[1], x);
		x = pr({ CMCP_RT_AGE: '' }); ok('内核没在跑（正在重启）：这一轮不测不换，也不写状态', x[0] === '' && !x[1], x);
		x = pr({ CMCP_RT_AGE: '25' }); ok('内核刚起来 25 秒：不测不换', x[0] === '' && !x[1], x);
		log(UP, DN, '2026-12-28 00:00:05 [Tip] Step 3: Modify The Config File...'); x = pr({ CMCP_RT_AGE: '4000' }); ok('日志最后停在「停下」：不测不换', x[0] === '' && !x[1], x);
		fs.utimesSync(LG, T0 - 900, T0 - 900); x = pr({ CMCP_RT_AGE: '4000' }); ok('……15 分钟没写日志了：照旧', /"direct": true/.test(x[0]), x);
		fs.rmSync(LG); x = pr({ CMCP_RT_AGE: '4000' }); ok('没有日志：照旧', /"direct": true/.test(x[0]), x);
		x = pr({ CMCP_RT_AGE: '', CMCP_RT_EN: '0' }); ok('OpenClash 没开（用的是别的插件）：照旧', /"direct": true/.test(x[0]), x);
	}
} finally {
	fs.rmSync(D, { recursive: true, force: true });
}
console.log(results.map(([n, c, note]) => (c ? '✓ ' : '✗ ') + n + (!c && note ? '  ' + String(note).slice(0, 400) : '')).join('\n'));
const pass = results.filter((r) => r[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
