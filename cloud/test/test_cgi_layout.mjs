// 6.7 面板布局（路由器）：存、恢复、每人一份、AI 改、官网发来的恢复；看门狗心跳里带谁改过、收到指令只做一次
// UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_layout.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = [], ok = (n, c, note) => { results.push([n, !!c, note]); };
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcplay-')), TOKEN = 'tok' + 'k'.repeat(30), CKEY = 'ck' + 'a'.repeat(30), MCP = path.resolve('../src/www/cgi-bin/mcp');
const conf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: 'false', uci_dir: E, ...x })); conf({});
const FAM = '/tmp/cmcp_fam.json', A = 'aaaabbbbcccc', B = 'ddddeeeeffff', C = 'gggghhhhjjjj';
const env = { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_ETC: E, CMCP_POPEN_F: E + '/popen' };
const call = (p, body) => new Promise((z) => {
	const b = JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }), c = spawn('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { env: { ...env, PATH_INFO: '/' + p, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } });
	let out = ''; c.stdout.on('data', (x) => (out += x)); c.on('close', () => { let j = null; try { j = JSON.parse(out.slice(out.indexOf('\r\n\r\n') + 4)); } catch (e) {} z(j ? (j.error ? { err: j.error.message, code: j.error.code } : j.result) : { err: 'raw ' + out.slice(0, 300) }); }); c.stdin.end(b); });
const P = (m, params, dev) => call(TOKEN, { method: 'panel/' + m, params: params || {}, client: 'panel', ...(dev ? { dev } : {}) });
const AI = async (a) => { const r = await call(CKEY, { method: 'tools/call', params: { name: 'panel_layout', arguments: a } }); return r.content ? r.content[0].text : JSON.stringify(r); };
const F = E + '/layout.json', rd = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8')); } catch (e) { return null; } };
const cli = (s) => execFileSync('sh', ['-c', UC + ' ' + JSON.stringify(MCP)], { env: { ...env, CMCP_CLI: 'layout_reset', CMCP_LAY: s } }).toString();
const M0 = ['live', 'today', 'dev', 'fb'], H0 = ['net', 'px', 'stat', 'pg', 'oc', 'quick', 'nc', 'wan', 'sys'], keep = fs.existsSync(FAM) ? fs.readFileSync(FAM) : null;
try {
	fs.rmSync(FAM, { force: true });
	let r = await P('layout_get'); ok('一开始是默认的', r.l === null, r);
	r = await P('whoami'); ok('「我是谁」带着布局', 'lay' in r && r.lay === null && r.role === 'owner', r);
	r = await P('layout_set', { l: { main: ['dev', 'px', 'live', 'today', 'fb'], home: H0, hide: ['today'], pin: ['split', 'dev'], nhide: ['speed', 'more', 'main', 'split'] } });
	ok('存下来：搬过去的不留在概览、「系统操作」和置顶的不能藏', r.l && r.l.main[1] === 'px' && !r.l.home.includes('px') && r.l.hide.join() === 'today' && r.l.nhide.join() === 'speed' && r.l.pin.join() === 'split,dev', r);
	ok('读回来一样', JSON.stringify((await P('layout_get')).l) === JSON.stringify(r.l) && JSON.stringify((await P('whoami')).lay) === JSON.stringify(r.l));
	ok('自建版没有账号：记成 owner', Object.keys(rd().u).join() === 'owner' && rd().who === 'owner', rd());
	r = await P('layout_set', { l: { main: ['fb', 'zzz', 7, 'fb', null], home: 'x', hide: ['nope', 'fb'], pin: ['a<b', 'x'.repeat(200), '', { a: 1 }, 'k:admin/x"y', 'g:服务/Docker'], nhide: 5 } });
	ok('乱写的：不认得的去掉，没提到的补上', r.l && r.l.main.join() === 'fb,live,today,dev' && r.l.home.join() === H0.join() && r.l.hide.join() === 'fb' && r.l.pin.join() === 'g:服务/Docker' && !r.l.nhide.length, r);
	r = await P('layout_set', { l: 'x' }); ok('不是布局：不收', /布局无效/.test(r.err || ''), r);
	r = await P('layout_set', { l: { pin: Array.from({ length: 80 }, (_, i) => 'k:p' + i), nhide: Array.from({ length: 400 }, (_, i) => 'k:n' + i) } }); ok('数量有上限', r.l.pin.length === 30 && r.l.nhide.length === 150, [r.l.pin.length, r.l.nhide.length]);
	r = await P('layout_set', { l: { main: M0, home: H0, hide: [], pin: [], nhide: [] } }); ok('改回跟默认一样：文件删掉', r.l === null && !fs.existsSync(F), r);
	fs.writeFileSync(F, '{坏了'); ok('文件坏了当默认', (await P('layout_get')).l === null && (await P('whoami')).lay === null); r = await P('layout_set', { l: { hide: ['fb'] } }); ok('坏了也能重新存', r.l.hide.join() === 'fb');
	// 坏了好几条、互相盖
	fs.writeFileSync(F, JSON.stringify({ who: 'aaa,bbb', own: { a: 1 }, u: { aaa: null, bbb: 'x', ccc: { main: 'x', home: 5, pin: { a: 1 }, at: 'z' }, owner: [1] } })); r = await P('layout_get'); const r1 = await P('layout_set', { l: { hide: ['fb'] } }); ok('坏了好几条：照样能存', r.l === null && r1.l && r1.l.hide.join() === 'fb' && rd().u.ccc.main.length === 0 && !('aaa' in rd().u), [r, r1, rd()]);
	fs.writeFileSync(F, JSON.stringify({ who: A + ',x,y', u: { [A]: { main: ['dev'] }, x: null, y: null } })); ok('坏了好几条：官网恢复照样行', /"n": 1/.test(cli(A + ',owner')) && !fs.existsSync(F)); fs.writeFileSync(F, JSON.stringify({ who: A, u: { [A]: null } })); cli(A); ok('自己那条是坏的：清掉，官网按钮就没了', !fs.existsSync(F));
	r = await P('layout_set', { l: { hide: ['fb'] }, v: 0 }); const v1 = r.l.v; ok('存下来带编号', v1 > 0 && (await P('whoami')).lay.v === v1, r); r = await P('layout_set', { l: { hide: ['today'] }, v: v1 }); ok('编号对得上：存', !r.old && r.l.hide.join() === 'today' && r.l.v > v1, r); r = await P('layout_set', { l: { hide: ['dev'] }, v: v1 }); ok('别处改过、编号对不上：不存，把新的给它', r.old === true && r.l.hide.join() === 'today' && rd().u.owner.hide.join() === 'today', r);
	r = await P('layout_set', { reset: true, v: v1 }); ok('旧的手机点恢复默认也一样', r.old === true && !!rd(), r); r = await P('layout_set', { reset: true, v: rd().u.owner.v }); ok('恢复以后编号是 0', r.l === null && !fs.existsSync(F)); r = await P('layout_set', { l: { hide: ['fb'] }, v: v1 }); ok('别处恢复了默认：旧的不能存回去', r.old === true && r.l === null && !fs.existsSync(F), r);
	{ fs.mkdirSync('/tmp/cmcp_lay.lock'); fs.utimesSync('/tmp/cmcp_lay.lock', new Date(Date.now() - 60e3), new Date(Date.now() - 60e3)); r = await P('layout_set', { l: { hide: ['fb'] } }); ok('锁是以前留下的：清掉接着存', r.l && !fs.existsSync('/tmp/cmcp_lay.lock'), r); }
	// AI
	r = await AI({ action: 'show' }); ok('AI 看：有编号和名字，藏着的写出来', /实时流量（live）/.test(r) && /藏起来的卡片：反馈（fb）/.test(r) && /split 分流/.test(r), r);
	r = await AI({ action: 'set', home_cards: ['px', 'dev'], hide: [], menu_top: ['split'] }); ok('AI 改：直接做，不用点允许', /改好了/.test(r) && rd().u.owner.main.join() === 'px,dev,live,today,fb' && !rd().u.owner.home.includes('px') && rd().u.owner.pin.join() === 'split', [r, rd()]);
	r = await AI({ action: 'set', overview_cards: ['px'] }); ok('AI 移回概览', rd().u.owner.home[0] === 'px' && !rd().u.owner.main.includes('px') && rd().u.owner.pin.join() === 'split', rd());
	r = await AI({ action: 'set', home_cards: ['电视'] }); ok('AI 写错编号：告诉它有哪些', /不认识/.test(r) && /live 实时流量/.test(r), r);
	r = await AI({ action: 'set', menu_hide: 'speed' }); ok('AI 写成字符串：说要数组', /要是数组/.test(r), r); r = await AI({ action: 'set' }); ok('AI 什么都没写', /没写要改什么/.test(r), r);
	conf({ ai_mode: 'ro' }); r = await AI({ action: 'reset' }); ok('「只读」：不能改', !/已恢复/.test(r) && !!rd(), r); r = await AI({}); ok('「只读」：能看', /首页：/.test(r), r); r = await call(CKEY, { method: 'tools/list' }); ok('「只读」：工具清单里有它', r.tools.some((x) => x.name === 'panel_layout')); conf({}); r = await AI({ action: 'set', menu_top: ['k:没有这一页'] }); ok('AI 写不存在的页：不说改好了', /不认识/.test(r), r);
	r = await AI({ action: 'reset' }); ok('AI 恢复默认', /已恢复/.test(r) && !fs.existsSync(F), r);
	// 托管版：每个人一份
	fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:9\nSUB=abcdefgh\nRKEY=' + 'r'.repeat(32) + '\n'); const t = Math.floor(Date.now() / 1000), D = (id, uid, role) => [id, { s: id[0].repeat(32), name: '手机', at: t, rot: t, uid, sat: t, role, perms: [] }];
	fs.writeFileSync(E + '/devices.json', JSON.stringify(Object.fromEntries([D('aaaaaaaa', A, 'owner'), D('bbbbbbbb', B, 'sub'), D('cccccccc', C, 'sub')])));
	const fam = () => fs.writeFileSync(FAM, JSON.stringify({ ok: true, owner: A, pv: 3, subs: { [B]: { ok: true, perms: [] }, [C]: { ok: true, perms: [] } }, kick: {} })); fam(); const k = (x) => x.repeat(8) + '.' + x.repeat(32);
	r = await P('layout_set', { l: { hide: ['fb'] } }, k('a')); ok('主账号存自己的', r.l && r.l.hide.join() === 'fb', r); r = await P('layout_get', {}, k('b')); ok('家人看到的还是默认', r.l === null, r);
	r = await P('layout_set', { l: { pin: ['dev'] } }, k('b')); ok('家人没有别的权限也能改自己的', r.l && r.l.pin.join() === 'dev', r); await P('layout_set', { l: { hide: ['live'] } }, k('c'));
	ok('互不影响', (await P('layout_get', {}, k('a'))).l.hide.join() === 'fb' && (await P('whoami', {}, k('b'))).lay.pin.join() === 'dev' && Object.keys(rd().u).length === 3, rd());
	r = await AI({ action: 'set', menu_top: ['wifi'] }); ok('AI 改的是主账号那份', rd().u[A].pin.join() === 'wifi' && rd().u[A].hide.join() === 'fb' && rd().u[B].pin.join() === 'dev', rd());
	fs.rmSync(FAM); r = await AI({ action: 'set', menu_top: ['dev'] }); ok('重启后还没有成员名单：AI 改的照样是主账号那份', rd().u[A].pin.join() === 'dev' && !rd().u.owner, rd()); fam();
	// 同一刻两个人存；没有编号的那份记到主账号名下；满了不挤掉主账号；重启后先问官网主账号是谁
	{ fs.rmSync(F, { force: true }); let lost = 0; for (let i = 0; i < 6; i++) { fs.rmSync(F, { force: true }); await Promise.all([P('layout_set', { l: { hide: ['fb'] } }, k('a')), P('layout_set', { l: { hide: ['today'] } }, k('b')), P('layout_set', { l: { hide: ['dev'] } }, k('c'))]); if (Object.keys((rd() || { u: {} }).u).length !== 3) lost++; } ok('三个人同一刻存，都在', !lost, lost);
		fs.rmSync(F); fs.rmSync(FAM); fs.writeFileSync(F, JSON.stringify({ who: 'owner', own: '', u: { owner: { main: M0, home: H0, hide: ['live'], pin: [], nhide: [], at: 1, v: 1 } } })); fam(); r = await P('whoami', {}, k('b')); ok('没有编号的那份：家人看不到', r.lay === null && !!rd().u.owner, r); r = await P('whoami', {}, k('a')); ok('主账号打开面板就记到他名下', r.lay.hide.join() === 'live' && !!rd().u[A] && !rd().u.owner && rd().who === A, rd());
		{ const u = { [A]: { main: M0, hide: ['fb'], at: 1 } }; for (let i = 0; i < 16; i++) u['old' + String(i + 2).padStart(9, '2')] = { main: M0, at: 100 + i }; fs.writeFileSync(F, JSON.stringify({ who: '', own: A, u })); } await P('layout_set', { l: { hide: ['today'] } }, k('b')); ok('存满了：挤掉以前的人，主账号最早存的也留着', Object.keys(rd().u).length === 14 && !!rd().u[A] && !!rd().u[B], Object.keys(rd().u));
		const http = await import('http'), srv = http.createServer((q, s) => { s.end(JSON.stringify({ ok: true, owner: B, pv: 3, subs: { [A]: { ok: true, perms: [] } }, kick: {} })); }); await new Promise((z) => srv.listen(0, '127.0.0.1', z)); fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:' + srv.address().port + '\nSUB=abcdefgh\nRKEY=' + 'r'.repeat(32) + '\n'); fs.rmSync(FAM, { force: true }); fs.writeFileSync(F, JSON.stringify({ who: A, own: A, u: { [A]: { main: M0, home: H0, hide: ['fb'], pin: [], nhide: [], at: 1, v: 1 } } }));
		await AI({ action: 'set', hide: ['live'] }); ok('换过主账号又重启：AI 改的是现在的主账号', rd().u[A].hide.join() === 'fb' && rd().u[B] && rd().u[B].hide.join() === 'live', rd()); srv.close(); fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:9\nSUB=abcdefgh\nRKEY=' + 'r'.repeat(32) + '\n'); fs.rmSync(F); fam();
		await P('layout_set', { l: { hide: ['fb'] } }, k('a')); await P('layout_set', { l: { pin: ['dev'] } }, k('b')); await P('layout_set', { l: { hide: ['live'] } }, k('c')); }
	// 官网恢复
	const who = (rd().who || '').split(',').sort().join(); ok('记着哪几个人改过', who === [A, B, C].sort().join(), who);
	ok('官网恢复一个人的', /"n": 1/.test(cli(B + ',zzz')) && !rd().u[B] && !!rd().u[A] && !rd().who.includes(B), rd());
	r = await call(TOKEN, { method: 'layout_reset', client: 'panel', dev: k('b') }); ok('网页请求调不到恢复那条', r.err, r);
	cli(A + ',owner,' + C); ok('都恢复了：文件删掉', !fs.existsSync(F));
	for (let i = 0; i < 20; i++) { const o = rd() || { u: {} }; o.u['old' + String(i).padStart(9, '2')] = { main: M0, at: i }; fs.writeFileSync(F, JSON.stringify(o)); } await P('layout_set', { l: { hide: ['fb'] } }, k('a')); ok('以前的人留最近的，不越存越多', Object.keys(rd().u).length <= 14 && !!rd().u[A], Object.keys(rd().u).length); fs.rmSync(F);
	// 看门狗：心跳里带 ly、lyd；收到 lyr 只做一次
	{
		const src = fs.readFileSync('../src/bin/cmcp-watchdog', 'utf8'), fn = /\ncloud_beat\(\) \{\n[\s\S]*?\n\}\n/.exec(src)[0].replaceAll('/proc/uptime', E + '/up').replaceAll('/usr/sbin/cmcp-files', '/nonexist'); const W = E + '/w'; fs.mkdirSync(W); fs.writeFileSync(E + '/up', '99.1 1');
		fs.writeFileSync(E + '/cloud.conf', 'URL=http://x\nRKEY=k\nTKEY=t\n'); await P('layout_set', { l: { hide: ['fb'] } }, k('a')); await P('layout_set', { l: { hide: ['fb'] } }, k('b'));
		fs.writeFileSync(W + '/run', `#!/bin/sh\nD=${E}; t=1000; BEAT_T=0; WAN=ok NET=ok DNS=ok TUN=ok PANEL=ok CLASH=ok\nmemavail() { echo 1; }; esc() { :; }; uci() { :; }; ann_sync() { :; }\njsonfilter() { [ "$1" = -s ] && return; case "$2" in @.lyr) sed -n 's/.*"lyr":"\\([^"]*\\)".*/\\1/p' ;; @.famc) sed -n 's/.*"famc":"\\([^"]*\\)".*/\\1/p' ;; esac; }\ncurl() { while [ $# -gt 0 ]; do [ "$1" = -d ] && echo "$2" > ${W}/sent; shift; done; cat ${W}/reply; }\n${fn}\ncloud_beat; wait\n`);
		fs.writeFileSync(W + '/mcp', `#!/bin/sh\necho x >> ${W}/n\n${UC} ${JSON.stringify(MCP)}\n`, { mode: 0o755 }); const run = (rep) => { fs.writeFileSync(W + '/reply', JSON.stringify(rep)); execFileSync('sh', [W + '/run'], { env: { ...env, WD_MCP: W + '/mcp', WD_LYD: W + '/lyd', WD_POPEN: E + '/popen' } }); return JSON.parse(fs.readFileSync(W + '/sent', 'utf8')); }, n = () => { try { return fs.readFileSync(W + '/n', 'utf8').split('\n').length - 1; } catch (e) { return 0; } };
		r = run({ ok: true }); ok('心跳：报哪几个人改过，是正常的 JSON', r.ly.split(',').sort().join() === [A, B].sort().join() && r.lyd === '' && r.fc === -1, r); ok('没有指令：什么都不做', n() === 0);
		run({ ok: true, lyr: 'abcde23456:' + B }); ok('收到恢复：只删那个人的', n() === 1 && !rd().u[B] && !!rd().u[A], rd()); r = run({ ok: true, lyr: 'abcde23456:' + A }); ok('同一个编号不做第二次，报做完的编号', n() === 1 && r.lyd === 'abcde23456' && r.ly === A && !!rd().u[A], r);
		run({ ok: true, lyr: 'x;reboot' }); run({ ok: true, lyr: '' }); ok('指令不完整：不做', n() === 1, n());
		// 后台「所有设备退出」（用户 12/27）：famc 只做一次；没拿到官网的名单不算做完，下次再来；退掉的手机、小组件、开放 API 密钥都清掉
		{
			const http = await import('http'), J = (f, o) => fs.writeFileSync(E + '/' + f, JSON.stringify(o)), RJ = (f) => JSON.parse(fs.readFileSync(E + '/' + f, 'utf8')), now = Date.now(), T0 = Math.floor(now / 1000), old = now - 3600e3;
			const keep = fs.readFileSync(E + '/devices.json', 'utf8'), hc = fs.readFileSync(E + '/hub.conf', 'utf8'), ks = (o) => Object.keys(o).sort().join();
			const D = (uid, sat, via) => ({ s: 'x'.repeat(32), name: 'n', at: T0 - 3600, via: via || '官网账号', ...(uid ? { uid, sat } : {}) });
			const seed = () => { J('devices.json', { aaaaaaaa: D(A, old), newaaaaa: D(A, now + 5000), bbbbbbbb: D(B, old), lanlanla: D('', 0, '路由器后台密码（局域网）'), emergemm: D('', 0, '路由器终端的应急登录码') });
				J('widget.json', { w1111111: { s: 'x', uid: A, at: T0 - 3600 }, w2222222: { s: 'x', uid: B, at: T0 - 3600 } }); J('api.json', { k111111111: { h: 'x', name: 'a', uid: A, at: T0 - 3600 }, k222222222: { h: 'x', name: 'b', uid: A, at: T0 + 60 } }); };
			let kick = { [B]: now }, up = false; const sv = http.createServer((q, s) => { if (!up) { s.statusCode = 502; return s.end('x'); } s.end(JSON.stringify({ ok: true, owner: A, pv: 3, subs: { [B]: { ok: true, perms: [] } }, kick })); }); await new Promise((z) => sv.listen(0, '127.0.0.1', z));
			fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:' + sv.address().port + '\nSUB=abcdefgh\nRKEY=' + 'r'.repeat(32) + '\n'); fs.rmSync(FAM, { force: true });
			// 官网是这个进程开的：看门狗要用异步跑，不然互相等
			const { execFile } = await import('child_process'), go = async (rep) => { fs.writeFileSync(W + '/reply', JSON.stringify(rep)); await new Promise((z) => execFile('sh', [W + '/run'], { env: { ...env, WD_MCP: W + '/mcp', WD_LYD: W + '/lyd', WD_FMD: W + '/fmd', WD_POPEN: E + '/popen' } }, z)); return JSON.parse(fs.readFileSync(W + '/sent', 'utf8')); };
			seed(); let n0 = n(), r = await go({ ok: true, famc: 'kick222222:0' }); ok('连不上官网：不清、不算做完', n() === n0 + 1 && ks(RJ('devices.json')).split(',').length === 5 && !fs.existsSync(W + '/fmd'), ks(RJ('devices.json')));
			up = true; await go({ ok: true, famc: 'kick222222:0' }); ok('退家人：只清他的手机和小组件，家里登录的不动', ks(RJ('devices.json')) === ['aaaaaaaa', 'newaaaaa', 'lanlanla', 'emergemm'].sort().join() && ks(RJ('widget.json')) === 'w1111111' && ks(RJ('api.json')).split(',').length === 2, ks(RJ('devices.json')));
			n0 = n(); r = await go({ ok: true, famc: 'kick222222:0' }); ok('同一个编号不做第二次，报做完的编号', n() === n0 && r.fmd === 'kick222222', r);
			kick = { [A]: now, [B]: now }; await go({ ok: true, famc: 'kick333333:1' }); ok('退主账号：退出之前的手机、家里登录的、小组件、密钥都清掉，退出以后重新登录的留着', ks(RJ('devices.json')) === 'newaaaaa' && ks(RJ('widget.json')) === '' && ks(RJ('api.json')) === 'k222222222', [ks(RJ('devices.json')), ks(RJ('widget.json')), ks(RJ('api.json'))]);
			n0 = n(); await go({ ok: true, famc: 'x' }); await go({ ok: true, famc: '' }); ok('famc 不完整：不做', n() === n0);
			sv.close(); fs.writeFileSync(E + '/devices.json', keep); fs.writeFileSync(E + '/hub.conf', hc); for (const f of ['widget.json', 'api.json']) fs.rmSync(E + '/' + f, { force: true }); fam();
			ok('网页请求调不到', (await call(TOKEN, { method: 'fam_kick', client: 'panel', dev: k('b') })).err);
		}
	}
	// 面板里的卡片跟这里是同一套
	const js = fs.readFileSync('../src/panel/30-core.js', 'utf8'), uc = fs.readFileSync('../src/mcp/52-layout.uc', 'utf8'), g = (s, k) => (new RegExp(k + " = (\\[[^\\]]*\\])").exec(s) || [])[1]; ok('卡片编号跟面板一致', g(js, 'LY_M') === g(uc, 'LAY_M') && g(js, 'LY_H') === g(uc, 'LAY_H') && !!g(uc, 'LAY_H'));
	const nm = [.../([a-z]+): '([^']+)'/g[Symbol.matchAll](/const LAY_P = \{(.*)\};/.exec(uc)[1])]; const miss = nm.filter(([, a, b]) => !js.includes(`p: '${a}'`) || !js.includes(`t: '${b}'`)); ok('给 AI 的页面名字跟菜单一致', nm.length > 35 && !miss.length, miss.map((x) => x[0]));
} catch (e) { ok('中途出错', false, e.stack); }
fs.rmSync(E, { recursive: true, force: true }); if (keep) fs.writeFileSync(FAM, keep); else fs.rmSync(FAM, { force: true });
const bad = results.filter((x) => !x[1]); for (const b of bad) console.log('✗ ' + b[0], JSON.stringify(b[2] || '').slice(0, 700)); console.log(`面板布局（路由器）：${results.length - bad.length}/${results.length} 通过`); process.exit(bad.length ? 1 : 0);
