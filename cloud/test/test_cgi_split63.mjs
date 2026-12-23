// 6.3 分流全面检查（用户 12/23）：每一条都是先复现、再修的，注释写着修之前会怎样
// 需要本机能跑 ucode：UCODE="…" node test/test_cgi_split63.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const DIRS = [];
const TOK = 'tok' + 'p'.repeat(30);
function env(kind, extra = {}) {
	const E = fs.mkdtempSync(path.join(os.tmpdir(), 'prb-')), CFG = E + '/config', RS = E + '/rp', CUS = E + '/custom.list', PX = E + '/proxies.json', RUN = E + '/run.log', SB = E + '/sbin', YML = E + '/config.yaml';
	DIRS.push(E);
	for (const d of [CFG, RS, SB, E + '/root']) fs.mkdirSync(d);
	fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$*" >> ${E}/notified\n`, { mode: 0o755 });
	fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n");
	fs.writeFileSync(CFG + '/nikki', "config mixin 'mixin'\n\toption rule '0'\n");
	fs.writeFileSync(CUS, 'rules:\n');
	fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
	const S = { E, CFG, RS, CUS, PX, RUN, YML, kind };
	S.px = (groups, nodes = ['HK01'], now) => fs.writeFileSync(PX, JSON.stringify({ proxies: Object.fromEntries([['GLOBAL', { type: 'Selector', all: [...groups.map((g) => g[0]), ...nodes] }], ...groups.map(([n, t]) => [n, { type: t, now: nodes[0] }]), ...nodes.map((n) => [n, { type: 'Shadowsocks', history: [{ delay: 50 }] }])]) }));
	S.rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
	S.cgi = (method, params, xenv = {}) => new Promise((z) => {
		const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
		const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_ETC: E, REMOTE_ADDR: '127.0.0.1', CMCP_SBIN: SB, CMCP_SP_KIND: S.kind, CMCP_SP_RUN: RUN, CMCP_SP_DIR: RS, CMCP_SP_CUSTOM: CUS, CMCP_SP_CUSTOM2: E + '/c2.list', CMCP_SP_PROXIES: PX, CMCP_SP_CFG: YML, CMCP_SP_NS: E + '/ns.json', CMCP_SP_DELAY: E + '/delay.json', CMCP_SP_PXDIR: E + '/root', CMCP_SP_OCPASS: E + '/openclash_custom_chnroute_pass.list', CMCP_SP_TBL: E + '/apps.json', CMCP_SPL_DNSON: E + '/spl_dns.json', CMCP_SP_BYP: '{"on":false}', CMCP_SP_RELOAD: E + '/reload', CMCP_SP_REFT: E + '/reft.json', CMCP_SP_RCFG: E + '/run.yaml', ...extra, ...xenv } });
		let out = '', er = ''; p.stdout.on('data', (x) => (out += x)); p.stderr.on('data', (x) => (er += x)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out, er }); });
		p.stdin.end(body);
	});
	// 按顺序匹配：返回这个网址会走哪
	S.match = (h) => {
		if (S.kind === 'nikki') { for (const m of S.rd(CFG + '/nikki').matchAll(/config rule 'cmcp_sp_\d+'[\s\S]*?option type '([^']*)'[\s\S]*?option matcher '([^']*)'[\s\S]*?option node '([^']*)'/g)) if (m[1] === 'DOMAIN-SUFFIX' && (h === m[2] || h.endsWith('.' + m[2]))) return m[3]; return null; }
		for (const l of S.rd(CUS).split('\n')) { const m = l.match(/^- RULE-SET,(cmcp_sp_\w+),(.*) # \[cmcp-split\]$/); if (!m) continue; for (const x of S.rd(RS + '/' + m[1] + '.yaml').matchAll(/DOMAIN-SUFFIX,(\S+)/g)) if (h === x[1] || h.endsWith('.' + x[1])) return m[2]; }
		return null;
	};
	return S;
}
const err = (r) => r.error?.message || '';
const js = (s) => JSON.parse(s.rd(s.E + '/split.json'));
const nt = (s) => s.rd(s.E + '/notified');
const RT = /openclash restart/;
const APPS = (v, apps, o = {}) => JSON.stringify({ ok: true, v, cats: { video: '视频' }, apps, ...o });
try {
	{ // 范围小的优先
		const s = env('openclash'); s.px([['A', 'Selector'], ['B', 'Selector']]);
		for (const [id, t] of [['chatgpt', 'A'], ['gemini', 'B'], ['google', 'A']]) await s.cgi('split_set', { app: { id, t } });
		ok('ChatGPT→A、Gemini→B、Google→A：gemini.google.com 走 B（以前走 A）', s.match('gemini.google.com') === 'B' && s.match('www.google.com') === 'A' && s.match('chatgpt.com') === 'A');
		const n = env('nikki'); n.px([['A', 'Selector'], ['B', 'Selector']]);
		for (const [id, t] of [['chatgpt', 'A'], ['gemini', 'B'], ['google', 'A']]) await n.cgi('split_set', { app: { id, t } });
		ok('Nikki 也一样', n.match('gemini.google.com') === 'B' && n.match('www.google.com') === 'A');
		const u = env('openclash'); u.px([['A', 'Selector'], ['B', 'Selector'], ['C', 'Selector']]);
		for (const [d, t] of [['example.com', 'A'], ['b.example.com', 'B'], ['a.b.example.com', 'A'], ['x.a.b.example.com', 'C']]) await u.cgi('split_set', { site: { d, t } });
		ok('网站一层套一层，每一层按自己的走', u.match('example.com') === 'A' && u.match('b.example.com') === 'B' && u.match('a.b.example.com') === 'A' && u.match('x.a.b.example.com') === 'C' && u.match('zz.x.a.b.example.com') === 'C');
		const v = env('openclash'); v.px([['A', 'Selector'], ['B', 'Selector']]);
		await v.cgi('split_set', { site: { d: 'foo.com', t: 'A' } }); await v.cgi('split_set', { site: { d: 'claude.ai', t: 'B' } }); await v.cgi('split_set', { app: { id: 'claude', t: 'A' } });
		ok('网站和软件写了同一个网址：网站优先（以前会反过来）', v.match('claude.ai') === 'B' && v.match('claude.com') === 'A');
		const all = v.rd(v.RS + '/cmcp_sp_a0.yaml') + v.rd(v.RS + '/cmcp_sp_a1.yaml');
		ok('同一个网址只写一次', (all.match(/DOMAIN-SUFFIX,claude\.ai\n/g) || []).length === 1, all);
		// 没有套着的：跟以前一样一个去向一组，升级后不用重启
		const w = env('openclash'); w.px([['A', 'Selector'], ['B', 'Selector']]);
		await w.cgi('split_set', { app: { id: 'netflix', t: 'A' } }); await w.cgi('split_set', { app: { id: 'claude', t: 'B' } }); await w.cgi('split_set', { app: { id: 'spotify', t: 'A' } });
		ok('没有互相套着的：还是一个去向一组', (w.rd(w.CUS).match(/^- RULE-SET/gm) || []).length === 2, w.rd(w.CUS));
	}
	{ // 主策略组改名
		const s = env('openclash'); s.px([['Zou', 'Selector']]); await s.cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } }); await s.cgi('split_restart'); fs.writeFileSync(s.RUN, '');
		await s.cgi('split_check');
		ok('组都在：不写、不重启、不推', s.rd(s.RUN) === '' && nt(s) === '');
		s.px([['新机场', 'Selector']]); await s.cgi('split_check');
		ok('换订阅后主策略组改名：选「代理」的跟着改、重启、推送（以前还写着旧名字，OpenClash 悄悄跳过）', s.match('netflix.com') === '新机场' && RT.test(s.rd(s.RUN)) && /主策略组「Zou」没了/.test(nt(s)), nt(s));
		// 主策略组还在、你在「节点选择」里换来换去：不跟着重启
		const k = env('openclash'); k.px([['A', 'Selector'], ['B', 'Selector']]); await k.cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } }); await k.cgi('split_restart'); fs.writeFileSync(k.RUN, '');
		fs.writeFileSync(k.E + '/autosw.json', JSON.stringify({ group: 'B' })); await k.cgi('split_check');
		ok('主策略组换了一个、原来的还在：每分钟检查不跟着换（不然一直重启）', k.match('netflix.com') === 'A' && k.rd(k.RUN) === '');
		// 以前装的没记主策略组名字：从写好的规则里认
		const j = env('openclash'); j.px([['Zou', 'Selector']]); await j.cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } }); { const o = js(j); delete o.mg; delete o.kd; fs.writeFileSync(j.E + '/split.json', JSON.stringify(o)); }
		j.px([['新机场', 'Selector']]); await j.cgi('split_check');
		ok('从旧版本升上来的（没记名字）：从规则里认出旧的组', j.match('netflix.com') === '新机场' && /主策略组「Zou」没了/.test(nt(j)), nt(j));
		const n = env('nikki'); n.px([['Zou', 'Selector']]); await n.cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } }); fs.writeFileSync(n.PX, 'null'); fs.writeFileSync(n.RUN, '');
		fs.writeFileSync(n.YML, 'proxy-groups:\n  - name: "\\U0001F1F9\\U0001F1FC \\u53f0"\n    type: select\nrules:\n');
		await n.cgi('split_check');
		ok('Nikki 起不来（没在跑）：从配置文件里认出新的组，改好、重启；双引号里的 \\U、\\u 认得', n.match('netflix.com') === '🇹🇼 台' && /nikki restart/.test(n.rd(n.RUN)), n.match('netflix.com'));
		const e = env('openclash'); e.px([['A', 'Selector']]); await e.cgi('split_set', { app: { id: 'netflix', t: 'A' } }); fs.writeFileSync(e.PX, 'null'); fs.writeFileSync(e.YML, 'dns:\n  enable: true\n'); await e.cgi('split_check');
		ok('配置文件正在重新生成、一个组都读不到：先不动（不当成全没了）', js(e).app.netflix === 'A');
	}
	{ // 换订阅：同地区、换回来、提示
		const TW = '🇹🇼台湾03 专线 2x', N = ['🇭🇰【亚洲】香港01丨直连', '🇹🇼【亚洲】台湾01丨直连', '🇹🇼【亚洲】台湾03丨专线【3x】', '剩余流量：120 GB 台湾'];
		const s = env('openclash'); s.px([['Zou', 'Selector']], [TW]); await s.cgi('split_set', { app: { id: 'claude', t: TW } }); await s.cgi('split_set', { site: { d: 'foo.com', t: TW } });
		fs.writeFileSync(s.E + '/delay.json', JSON.stringify({ [N[2]]: 90, [N[1]]: 50, [N[0]]: 10 }));
		s.px([['新机场', 'Selector']], N); fs.writeFileSync(s.RUN, ''); await s.cgi('split_check'); let g = (await s.cgi('split_get')).result;
		ok('换订阅，选的台湾节点没了：先走新订阅里的台湾节点，同类型优先（以前一律走主策略组 → 香港，Claude 用不了）', s.match('claude.ai') === N[2] && s.match('foo.com') === N[2] && RT.test(s.rd(s.RUN)), s.match('claude.ai'));
		ok('提示：哪个没了、现在走哪、几条', g.moved.length === 1 && g.moved[0].g === TW && g.moved[0].to === N[2] && g.moved[0].n === 2 && g.moved[0].node === true, JSON.stringify(g.moved));
		ok('推送写清楚，说会自动换回来', nt(s).includes(`「${TW}」先走同地区的「${N[2]}」`) && /换回原来的订阅会自动换回来/.test(nt(s)), nt(s));
		await s.cgi('split_set', { ack: true });
		ok('点 ×：提示没了，还记着原来选的', (await s.cgi('split_get')).result.moved.length === 0 && js(s).orig['app:claude'].t === TW);
		await s.cgi('split_set', { site: { d: 'foo.com', t: 'DIRECT' } });
		ok('重新选过的：不再管它', !js(s).orig['site:foo.com'] && !!js(s).orig['app:claude']);
		s.px([['Zou', 'Selector']], [TW]); await s.cgi('split_check');
		ok('换回原来的订阅：自动换回原来选的；你重新选过的不动', s.match('claude.ai') === TW && s.match('foo.com') === 'DIRECT' && js(s).app.claude === TW && !Object.keys(js(s).orig).length && /换回/.test(nt(s)), s.match('claude.ai'));
		// 连着换三个订阅：记着最早选的
		s.px([['X', 'Selector']], ['🇹🇼 台北 A']); await s.cgi('split_check'); s.px([['Y', 'Selector']], ['🇯🇵 东京']); await s.cgi('split_check');
		ok('第三个订阅里没有台湾节点：走主策略组', s.match('claude.ai') === 'Y' && js(s).app.claude === 'PROXY');
		s.px([['Zou', 'Selector']], [TW]); await s.cgi('split_check');
		ok('转了一圈换回来：还是最早选的那个', s.match('claude.ai') === TW, s.match('claude.ai'));
		// 重启次数限制
		const r = env('openclash'); let c = 0; r.px([['G', 'Selector']], ['🇹🇼 1']); await r.cgi('split_set', { app: { id: 'claude', t: '🇹🇼 1' } });
		for (let i = 2; i < 8; i++) { fs.writeFileSync(r.RUN, ''); r.px([['G', 'Selector']], ['🇹🇼 ' + i]); await r.cgi('split_check'); if (RT.test(r.rd(r.RUN))) c++; }
		ok('节点名一直变：10 分钟最多自动重启 3 次，再多只提示', c === 3 && js(r).pending === true, c);
	}
	{ // 换节点来回跳
		const s = env('openclash'), A = '🇹🇼台湾 03', B = '🇹🇼台湾 01'; s.px([['G', 'Selector']], [B, A]); const D = (o) => fs.writeFileSync(s.E + '/delay.json', JSON.stringify(o));
		D({ [A]: 50, [B]: 50 }); await s.cgi('split_set', { app: { id: 'claude', t: A } }); D({ [B]: 50 }); for (let i = 0; i < 3; i++) await s.cgi('split_check');
		const n0 = nt(s).trim().split('\n').length; D({}); await s.cgi('split_check'); const m = s.match('claude.ai'); D({ [B]: 50 }); await s.cgi('split_check');
		ok('换过去的只断了一次：不切回断着的原节点，也不推（12/22 用户路由器上来回跳了 10 次）', m === B && s.match('claude.ai') === B && nt(s).trim().split('\n').length === n0, nt(s));
		const t = env('openclash'); t.px([['G', 'Selector']], [B, A]); const D2 = (o) => fs.writeFileSync(t.E + '/delay.json', JSON.stringify(o));
		D2({}); await t.cgi('split_set', { app: { id: 'claude', t: A } }); for (let i = 0; i < 3; i++) await t.cgi('split_check'); const q = nt(t); D2({ [B]: 50 }); await t.cgi('split_check');
		ok('都断了一会儿、1 分钟后有能用的：只推一条「已换到」（以前先推「先不换」再推「已换到」）', q === '' && nt(t).trim().split('\n').length === 1 && /已换到「🇹🇼台湾 01」/.test(nt(t)), q + '|' + nt(t));
		const u = env('openclash'); u.px([['G', 'Selector']], [B, A]); fs.writeFileSync(u.E + '/delay.json', '{}'); await u.cgi('split_set', { app: { id: 'claude', t: A } }); for (let i = 0; i < 8; i++) await u.cgi('split_check');
		ok('一直都不通：说一次「先不换」就够', nt(u).trim().split('\n').length === 1 && /先不换/.test(nt(u)), nt(u));
	}
	{ // 「现在换回」（用户 12/23 14:11）
		const A = '🇹🇼台湾 03', B = '🇹🇼台湾 01';
		for (const kind of ['openclash', 'nikki']) {
			const s = env(kind), K = kind === 'nikki' ? 'Nikki：' : ''; s.px([['G', 'Selector']], [B, A]); const D = (o) => fs.writeFileSync(s.E + '/delay.json', JSON.stringify(o)), nd = async () => (await s.cgi('split_get')).result.nd[A];
			D({ [A]: 50, [B]: 50 }); await s.cgi('split_set', { app: { id: 'claude', t: A } }); await s.cgi('split_restart'); await s.cgi('split_check');
			{ const o = js(s); o.fl = { [A]: { c: 2, at: Math.floor(Date.now() / 1000) - 100, d: 'x', p: 5 } }; fs.writeFileSync(s.E + '/split.json', JSON.stringify(o)); }
			D({ [B]: 50 }); for (let i = 0; i < 3; i++) await s.cgi('split_check');
			const n1 = await nd();
			ok(K + '断着：先走 B，不写还要等多久', s.match('claude.ai') === B && n1.to === B && n1.left === null, JSON.stringify(n1));
			const e = await s.cgi('split_set', { back: A });
			ok(K + '还没通就点「现在换回」：先测一次，不通不换', /还连不上，先不换回/.test(err(e)) && s.match('claude.ai') === B && js(s).nd[A].to === B, err(e));
			D({ [A]: 50, [B]: 50 }); await s.cgi('split_check'); const n2 = await nd();
			ok(K + '通了：写还要等多久，今天第 3 次断要等 2 小时', s.match('claude.ai') === B && n2.left > 7190 && n2.left <= 7200, JSON.stringify(n2));
			fs.writeFileSync(s.RUN, ''); fs.writeFileSync(s.E + '/notified', ''); const r = await s.cgi('split_set', { back: A }), o = js(s);
			ok(K + '点「现在换回」：马上换回，记进最近切换，不推送', !err(r) && s.match('claude.ai') === A && !r.result.nd[A] && r.result.swl[0].a === B && r.result.swl[0].b === A && nt(s) === '', err(r) + s.match('claude.ai'));
			ok(K + (kind === 'nikki' ? '要重启才生效，标「还没生效」，不自己重启' : 'OpenClash 只换规则集内容，不用重启'), !/restart/.test(s.rd(s.RUN)) && r.result.pending === (kind === 'nikki'), JSON.stringify([r.result.pending, s.rd(s.RUN)]));
			ok(K + '等待时间和推送条数都从头算', !(o.fl || {})[A]);
			D({ [B]: 50 }); for (let i = 0; i < 3; i++) await s.cgi('split_check'); D({ [A]: 50, [B]: 50 }); await s.cgi('split_check'); const n3 = await nd();
			ok(K + '又断了：等 10 分钟就换回，也会推送', n3.left > 590 && n3.left <= 600 && js(s).fl[A].p === 1 && /已换到/.test(nt(s)), JSON.stringify(n3) + nt(s));
			ok(K + '没在等换回的点了：说已经换回来了', /已经换回来了/.test(err(await s.cgi('split_set', { back: B }))) && /已经换回来了/.test(err(await s.cgi('split_set', { back: '__proto__' }))));
		}
	}
	{ // 能不重启就不重启（用户 12/23 14:23「为什么要重启，我没改东西啊」：删了一个没用的软件，后面的组往前挪了一位）
		const T = '🇹🇼 01', T2 = '🇹🇼 02', H = '🇭🇰 01', H2 = '🇭🇰 02', J = '🇯🇵 01', X = { CMCP_SP_AGE: '99999' };
		const s = env('openclash'); s.px([['G', 'Selector']], [T, T2, H, H2, J]);
		const set = (b, x) => s.cgi('split_set', b, { ...X, ...x }), rl = () => s.rd(s.CUS).split('\n').filter((l) => /^- RULE-SET/.test(l)), rst = () => { fs.writeFileSync(s.RUN, ''); fs.rmSync(s.E + '/reload', { force: true }); }, re = () => s.rd(s.E + '/reload');
		let r = await set({ capp: { name: '没用的', doms: ['nouse.example'], t: J } }); const cid = Object.keys(r.result.capp)[0];
		r = await set({ app: { id: 'claude', t: T } }); r = await set({ site: { d: 'foo.com', t: H } });
		ok('选了没用过的节点：要重启', r.result.restart === true && r.result.pending === true);
		await s.cgi('split_restart', {}, X); await s.cgi('split_check', {}, X); rst(); const L0 = rl();
		r = await set({ capp: { id: cid, del: true } });
		ok('删掉一个软件：不用重启，规则行一行不动，马上重新读', !err(r) && r.result.restart === false && !r.result.pending && rl().join() === L0.join() && s.match('nouse.example') === null && /cmcp_sp_a\d+/.test(re()) && s.rd(s.RUN) === '', err(r) + re());
		rst(); r = await set({ site: { d: 'foo.com', t: '' } });
		ok('改回跟随全局：不用重启', r.result.restart === false && !r.result.pending && s.match('foo.com') === null && re() !== '');
		rst(); r = await set({ site: { d: 'foo.com', t: T2 } });
		ok('换到已经占好位置的同地区节点：不用重启', r.result.restart === false && s.match('foo.com') === T2 && re() !== '');
		rst(); r = await set({ site: { d: 'foo.com', t: J } });
		ok('再选刚删掉的那个去向：位置还在，不用重启', r.result.restart === false && s.match('foo.com') === J && re() !== '');
		await s.cgi('split_check', {}, X); ok('每分钟检查：不改、不提示重启、不推送', rl().join() === L0.join() && !js(s).pending && nt(s) === '' && s.rd(s.RUN) === '');
		// 订阅里同地区多了个节点：以前会冒出「重启后生效」
		s.px([['G', 'Selector']], [T, T2, H, H2, J, '🇹🇼 05']); rst(); await s.cgi('split_check', {}, X);
		ok('订阅里同地区多了节点：悄悄占好位置，不提示重启', !js(s).pending && rl().some((l) => l.includes('🇹🇼 05')) && nt(s) === '' && s.rd(s.RUN) === '', nt(s));
		const nw = rl().find((l) => l.includes('🇹🇼 05')).match(/cmcp_sp_a\d+/)[0];
		rst(); r = await set({ site: { d: 'foo.com', t: '🇹🇼 05' } }, { CMCP_SP_MISS: nw });
		ok('……跑着的 OpenClash 里还没有那一组时选它：发现了，提示重启', r.result.restart === true && r.result.pending === true && s.match('foo.com') === '🇹🇼 05');
		// 名字不回头用
		await s.cgi('split_restart', {}, X); const used = rl().map((l) => l.match(/cmcp_sp_[dag](\d+)/)[1] | 0), mx = Math.max(...used);
		ok('重启时顺便清掉没用到的（日本 01）', !rl().some((l) => l.includes(J)) && rl().some((l) => l.includes(T2)), rl().join('\n'));
		r = await set({ site: { d: 'bar.com', t: J } }); const jn = rl().find((l) => l.includes(J)).match(/cmcp_sp_a(\d+)/)[1] | 0;
		ok('再加回来：用新的名字，不会跟跑着的旧名字撞', jn > mx && r.result.restart === true, jn + ' ' + mx);
		// 全部去掉
		await s.cgi('split_restart', {}, X); rst(); await set({ site: { d: 'bar.com', t: '' } }); await set({ site: { d: 'foo.com', t: '' } }); r = await set({ app: { id: 'claude', t: '' } });
		ok('全部去掉：先读成空的再删干净，不用重启', r.result.restart === false && !r.result.pending && !/cmcp/.test(s.rd(s.CUS)) && !fs.readdirSync(s.RS).some((f) => /cmcp_sp/.test(f)) && re() !== '', s.rd(s.CUS));
		// 范围小的优先：先后要变时才重启，而且全换新名字
		const m = env('openclash'); m.px([['A', 'Selector'], ['B', 'Selector']]); await m.cgi('split_set', { app: { id: 'google', t: 'A' } }, X); await m.cgi('split_restart', {}, X); const n0 = m.rd(m.CUS).match(/cmcp_sp_a\d+/)[0];
		r = await m.cgi('split_set', { app: { id: 'gemini', t: 'B' } }, X); ok('范围小的要排到前面：要重启，照样排对', r.result.restart === true && m.match('gemini.google.com') === 'B' && m.match('www.google.com') === 'A');
		await m.cgi('split_restart', {}, X); r = await m.cgi('split_set', { app: { id: 'gemini', t: '' } }, X); ok('……去掉里面那个：不用重启', r.result.restart === false && m.match('gemini.google.com') === 'A');
		r = await m.cgi('split_set', { app: { id: 'gemini', t: 'B' } }, X); ok('……再加回来：位置还在前面，不用重启', r.result.restart === false && m.match('gemini.google.com') === 'B' && m.match('www.google.com') === 'A', m.rd(m.CUS));
		// 旧版本写的、正提示重启的（用户路由器现在就是这样）：全部换新名字，不拿旧名字重新读
		const u = env('openclash'), M = ' # [cmcp-split]'; u.px([['G', 'Selector']], [T, T2, H]); const y = (a) => '# x\npayload:' + (a.length ? '\n' + a.map((x) => '  - DOMAIN-SUFFIX,' + x + '\n').join('') : ' []\n');
		fs.writeFileSync(u.E + '/split.json', JSON.stringify({ app: { claude: T }, site: { 'foo.com': H }, nk: [T, H], kd: 'openclash', mg: 'G', pending: true, pat: Math.floor(Date.now() / 1000) - 50, avt: Math.floor(Date.now() / 1000), sib: { [T]: { s: [T2], r: [] }, [H]: { s: [], r: [] } } }));
		fs.writeFileSync(u.CUS, 'rule-providers:\n' + [0, 1, 2].map((i) => `  cmcp_sp_a${i}:${M}\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a${i}.yaml\n`).join('') + 'rules:\n' + [T, H, T2].map((n, i) => `- RULE-SET,cmcp_sp_a${i},${n}${M}\n`).join('')); [['claude.ai'], ['foo.com'], []].forEach((a, i) => fs.writeFileSync(u.RS + `/cmcp_sp_a${i}.yaml`, y(a)));
		await u.cgi('split_check', {}, X); ok('旧版本写的、还没重启的：换新名字，照样提示重启，一个都不重新读', js(u).pending === true && !/cmcp_sp_a[012]\b/.test(u.rd(u.CUS)) && u.match('claude.ai') === T && u.match('foo.com') === H && u.rd(u.E + '/reload') === '' && u.rd(u.RUN) === '', u.rd(u.CUS));
		const c1 = u.rd(u.CUS); await u.cgi('split_check', {}, X); ok('……下一分钟不再改', u.rd(u.CUS) === c1);
	}
	{ // 橙色标签只给有大陆网址的写（用户 12/23 14:2x 选）
		const B = { CMCP_SP_BYP: JSON.stringify({ on: true, fix: 'ocpass' }) }, s = env('openclash'); s.px([['A', 'Selector']]); fs.writeFileSync(s.E + '/cn.json', JSON.stringify({ 'foreign.com': 0, 'weibo.com': 1, 'dual.com': 0 })); const X = { ...B, CMCP_SP_CNT: s.E + '/cn.json' };
		for (const p of [{ app: { id: 'claude', t: 'A' } }, { app: { id: 'bilibili', t: 'A' } }, { site: { d: 'foreign.com', t: 'A' } }, { site: { d: 'weibo.com', t: 'A' } }, { site: { d: 'unknown.com', t: 'A' } }, { capp: { name: '甲', doms: ['foreign.com', 'dual.com'], t: 'A' } }, { capp: { name: '乙', doms: ['foreign.com', 'x.cn'], t: 'A' } }]) await s.cgi('split_set', p, X);
		const g = (await s.cgi('split_get', {}, X)).result, f = g.fgn, id = (n) => 'capp:' + Object.keys(g.capp).find((k) => g.capp[k].name === n);
		ok('确定没有大陆网址的列出来：Claude、国外网站、国外软件', f.includes('app:claude') && f.includes('app:chatgpt') && f.includes('site:foreign.com') && f.includes(id('甲')), JSON.stringify(f));
		ok('……有大陆网址的、查不出来的不列', !f.includes('app:bilibili') && !f.includes('site:weibo.com') && !f.includes('site:unknown.com') && !f.includes(id('乙')), JSON.stringify(f));
		ok('……没开绕过大陆：不用算', (await s.cgi('split_get', {}, { CMCP_SP_BYP: '{"on":false}' })).result.fgn.length === 0);
		const q = async (l) => (await s.cgi('split_get', { cn: l }, X)).result.cn; ok('选之前问一下：国外的回 false，有大陆的、问不到的回 true，乱写的不出错', (await q(['foreign.com', 'dual.com'])) === false && (await q(['foreign.com', 'weibo.com'])) === true && (await q(['nope.com'])) === true && (await q(['$(reboot)', null, {}])) === true);
		const n = env('nikki'); n.px([['A', 'Selector']]); const Y = { CMCP_SP_BYP: '{"on":true,"fix":null}', CMCP_SP_CNT: s.E + '/cn.json' }; await n.cgi('split_set', { site: { d: 'foreign.com', t: 'A' } }, Y); await n.cgi('split_check', {}, Y); ok('Nikki：每分钟检查时问一次，之后不标', (await n.cgi('split_get', {}, Y)).result.fgn.includes('site:foreign.com'));
	}
	{ // 名单更新
		const s = env('openclash'); s.px([['G', 'Selector']]); await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }); await s.cgi('split_restart');
		ok('内置名单：claude.com、claudemcpcontent.com 都有（以前只有 3 个网址）', s.match('claude.com') === 'G' && s.match('www.claudemcpcontent.com') === 'G');
		const HUB = s.E + '/hub'; fs.mkdirSync(HUB + '/api', { recursive: true });
		const X = { CMCP_SP_HUB: 'file://' + HUB }; fs.writeFileSync(s.RUN, '');
		fs.writeFileSync(HUB + '/api/apps', APPS('abcdef01', [['foo', 'Foo', 'Foo', 'video', 'd', ['foo.com']]], { bv: 2999010101, b: [['claude', 'Claude', ['anthropic.com', 'claude.ai', 'claude.com', 'claude-new.example']], ['bilibili', 'B', ['bilibili.com'], 1]] }));
		{ const o = js(s); o.avt = 0; fs.writeFileSync(s.E + '/split.json', JSON.stringify(o)); } await s.cgi('split_check', {}, X);
		ok('每 7 天从官网拿一次：内置软件多了网址，直接写进规则，不用重启', s.match('claude-new.example') === 'G' && s.rd(s.RUN) === '' && !js(s).pending && /cmcp_sp_a0/.test(s.rd(s.E + '/reload')), s.rd(s.E + '/reload'));
		ok('拿完不占内存：没在用的表删掉；7 天内不再拿', !fs.existsSync(s.E + '/apps.json') && js(s).avt > Date.now() / 1000 - 60);
		fs.writeFileSync(HUB + '/api/apps', APPS('abcdef02', [['foo', 'Foo', 'Foo', 'video', 'd', ['foo.com']]], { bv: 2999010102, b: [['claude', 'Claude', ['evil.com; rm -rf /']]] }));
		{ const o = js(s); o.avt = 0; fs.writeFileSync(s.E + '/split.json', JSON.stringify(o)); } await s.cgi('split_check', {}, X);
		ok('官网给的格式不对：不用，接着用现在的', s.match('claude-new.example') === 'G' && s.match('claude.ai') === 'G');
		// 官网表里选的
		const f = env('openclash'); f.px([['A', 'Selector']]); fs.writeFileSync(f.E + '/apps.json', APPS('abcdef12', [['foo', 'Foo', 'Foo', 'video', 'd', ['foo.com']]])); await f.cgi('split_set', { app: { id: 'foo', t: 'A' } });
		fs.writeFileSync(f.E + '/apps.json', APPS('abcdef13', [['foo', 'Foo', 'Foo', 'video', 'd', ['foo.com', 'foocdn.com']]])); fs.writeFileSync(f.E + '/apps.json.v', 'abcdef13'); await f.cgi('split_check');
		ok('官网表更新了：从表里选的软件跟着变（以前选的那一刻就固定了）', f.match('foocdn.com') === 'A');
		const g = env('openclash'); g.px([['A', 'Selector']]); await g.cgi('split_set', { app: { id: 'claude', t: 'A' } }); await g.cgi('split_check', {}, { CMCP_SP_HUB: 'file:///none' });
		ok('官网连不上：第二天再试，规则不受影响', js(g).avt < Date.now() / 1000 - 5 * 86400 && g.match('claude.ai') === 'A');
		const rj = JSON.parse(fs.readFileSync('../src/etc/remote.json', 'utf8')), D = await import(path.resolve('split-data.js'));
		ok('程序里、remote.json、官网三份名单一样', JSON.stringify(rj.split_apps) === JSON.stringify(D.SPLIT_APPS) && rj.split_v === D.SPLIT_V && fs.readFileSync('../src/mcp/42-split.uc', 'utf8').includes('const SP_APPS_V = ' + D.SPLIT_V + ';') && D.SPLIT_APPS.every((a) => fs.readFileSync('../src/mcp/42-split.uc', 'utf8').includes("['" + a[0] + "', '" + a[1] + "', [" + a[2].map((x) => "'" + x + "'").join(', ') + ']')));
	}
	{ // 从 6.2 升上来：有个识别错的软件只有 ai.lan，占着一组
		const T = '🇹🇼台湾家宽01丨专线', T2 = '🇹🇼台湾家宽02丨专线', H = '🇭🇰香港家宽01丨专线', D = '🇹🇼台湾家宽01丨直连', L = [T, H, D, T2], M = ' # [cmcp-split]', s = env('openclash'); s.px([['新机场', 'Selector']], L);
		fs.writeFileSync(s.E + '/split.json', JSON.stringify({ app: { claude: T, chatgpt: T }, site: { 'claude.ai': T, 'anthropic.com': T }, capp: { c1: { name: 'muse', doms: ['meta.ai'], t: H }, c2: { name: 'Claude', doms: ['ai.lan'], t: D } }, nk: L, sib: { [T]: { s: [T2], r: [D] }, [H]: { s: [], r: [] }, [D]: { s: [], r: [T, T2] } }, moved: [] }));
		fs.writeFileSync(s.CUS, 'rule-providers:\n' + L.map((_, i) => `  cmcp_sp_a${i}:${M}\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a${i}.yaml\n`).join('') + 'rules:\n' + L.map((n, i) => `- RULE-SET,cmcp_sp_a${i},${n}${M}\n`).join('') + '##- DOMAIN,x.com,DIRECT\n');
		const y = (a) => '# x\npayload:' + (a.length ? '\n' + a.map((x) => '  - DOMAIN-SUFFIX,' + x + '\n').join('') : ' []\n'); [['claude.ai', 'anthropic.com', 'openai.com'], ['meta.ai'], ['ai.lan'], []].forEach((a, i) => fs.writeFileSync(s.RS + `/cmcp_sp_a${i}.yaml`, y(a)));
		const c0 = s.rd(s.CUS); await s.cgi('split_check'); const g = (await s.cgi('split_get')).result;
		ok('升级后第一次检查：规则行一行不动，不重启、不提示重启、不推送', s.rd(s.CUS) === c0 && s.rd(s.RUN) === '' && !g.pending && nt(s) === '', s.rd(s.CUS).slice(-400) + nt(s));
		ok('……漏掉的 claude.com 马上加进去并刷新，ai.lan 去掉', s.match('claude.com') === T && s.match('ai.lan') === null && s.match('meta.ai') === H && /cmcp_sp_a0/.test(s.rd(s.E + '/reload')), s.rd(s.E + '/reload'));
	}
	{ // 绕过中国大陆
		const s = env('openclash', { CMCP_SP_BYP: '{"on":true,"fix":"ocpass"}' }); s.px([['A', 'Selector']]); await s.cgi('split_set', { app: { id: 'netflix', t: 'A' } }); await s.cgi('split_restart'); fs.rmSync(s.E + '/reload', { force: true });
		const r = await s.cgi('split_set', { app: { id: 'claude', t: 'A' } });
		ok('开着绕过大陆，同一个去向再加国外软件：马上生效，不用重启（以前每次都要）', r.result.restart === false && s.match('claude.ai') === 'A' && /cmcp_sp_a0/.test(s.rd(s.E + '/reload')) && !/claude/.test(s.rd(s.E + '/openclash_custom_chnroute_pass.list')));
		// 以前写进去的国外网址：去掉，不催重启
		const P = s.E + '/openclash_custom_chnroute_pass.list'; fs.writeFileSync(P, 'my.cn\n# [cmcp-split] 路由器面板「分流」加的：开着绕过中国大陆时选了代理的软件和网站，不要改这一段\nclaude.ai\n# [cmcp-split] 到这里\n'); fs.writeFileSync(s.E + '/split_px.json', JSON.stringify({ blk: { [P]: ['claude.ai'] } }));
		await s.cgi('split_check'); ok('升级后：以前写进去的国外网址去掉，你写的留着，不提示重启', s.rd(P) === 'my.cn\n' && !js(s).pending, s.rd(P));
	}
	{ // 节点名
		const yml = (s) => { fs.writeFileSync(s.E + '/y.yaml', s.rd(s.CUS)); return execSync("python3 -c \"import yaml,json;print(json.dumps(yaml.safe_load(open('" + s.E + "/y.yaml'))['rules'],ensure_ascii=False))\"").toString().trim(); };
		for (const nm of ['香港 #1', '香港: 01', "香港 'A' #2", '香港 [IPLC] {x}', '香港:']) { const s = env('openclash'); s.px([['A', 'Selector']], [nm]); await s.cgi('split_set', { app: { id: 'claude', t: nm } }); let y = ''; try { y = yml(s); } catch (e) { y = String(e.stderr).slice(-200); } ok('节点名「' + nm + '」：OpenClash 读出来是原样（以前 # 后面没了、冒号让整份规则读不了）', y === JSON.stringify(['RULE-SET,cmcp_sp_a0,' + nm]), y); fs.writeFileSync(s.RUN, ''); const c0 = s.rd(s.CUS); await s.cgi('split_check'); ok('……每分钟检查认得自己写的，不重复写', s.rd(s.CUS) === c0 && s.rd(s.RUN) === ''); await s.cgi('split_set', { app: { id: 'claude', t: '' } }); ok('……去掉以后不留', !/cmcp_sp/.test(s.rd(s.CUS)), s.rd(s.CUS)); }
		const s = env('openclash'); s.px([['A', 'Selector']], ['香港 01 ']); ok('两头有空格的名字内核认不出：不列', !(await s.cgi('split_get')).result.nodes.length);
	}
	{ // 换插件、还原配置
		const n = env('nikki'); n.px([['A', 'Selector']]); fs.writeFileSync(n.E + '/split.json', JSON.stringify({ app: { claude: 'A' }, kd: 'openclash' })); await n.cgi('split_check');
		ok('从 OpenClash 换到 Nikki：分流写进 Nikki，提示重启，说清楚（以前页面显示设好了，其实没写）', n.match('claude.ai') === 'A' && js(n).pending && /分流已经写进 Nikki/.test(nt(n)) && !/restart/.test(n.rd(n.RUN)), nt(n));
		fs.writeFileSync(n.CFG + '/nikki', "config mixin 'mixin'\n\toption rule '0'\n"); fs.writeFileSync(n.E + '/notified', ''); await n.cgi('split_check');
		ok('Nikki 的配置被还原了：补回去，推送', n.match('claude.ai') === 'A' && /「分流」的规则被改掉了，已补回/.test(nt(n)), nt(n));
		fs.writeFileSync(n.E + '/notified', ''); const c = n.rd(n.CFG + '/nikki'); await n.cgi('split_check'); ok('没变：不重写、不推', n.rd(n.CFG + '/nikki') === c && nt(n) === '');
		const p = env('passwall2'), B = "config global\n\toption enabled '1'\n\toption node 's1'\n\nconfig nodes 's1'\n\toption remarks 'S'\n\toption type 'Xray'\n\toption protocol '_shunt'\n\toption default_node 'n1'\n\nconfig nodes 'n1'\n\toption remarks 'HK'\n\toption type 'Xray'\n\toption protocol 'vless'\n";
		fs.writeFileSync(p.CFG + '/passwall2', B); await p.cgi('split_set', { app: { id: 'claude', t: 'HK' } }); fs.writeFileSync(p.CFG + '/passwall2', B); await p.cgi('split_check');
		ok('PassWall 2 的配置被还原了：补回去，推送', /cmcp_sp_0/.test(p.rd(p.CFG + '/passwall2')) && /已补回/.test(nt(p)), nt(p));
		fs.writeFileSync(p.CFG + '/passwall2', p.rd(p.CFG + '/passwall2').replace("config nodes 'n1'", "config nodes 'n7'").replace("default_node 'n1'", "default_node 'n7'")); fs.writeFileSync(p.RUN, ''); await p.cgi('split_check');
		ok('PassWall 2 更新订阅后编号变了：换成新编号并重启', /option cmcp_sp_0 'n7'/.test(p.rd(p.CFG + '/passwall2')) && /passwall2' restart/.test(p.rd(p.RUN)), p.rd(p.CFG + '/passwall2').slice(0, 400));
		const h = env('homeproxy'); fs.writeFileSync(h.CFG + '/homeproxy', "config homeproxy 'config'\n\toption routing_mode 'custom'\n\nconfig homeproxy 'routing'\n\toption default_outbound 'rn_main'\n\nconfig node 'nd1'\n\toption label 'HK A'\n\nconfig node 'nd2'\n\toption label 'JP B'\n\nconfig routing_node 'rn_main'\n\toption label 'main'\n\toption enabled '1'\n\toption node 'nd1'\n");
		await h.cgi('split_set', { app: { id: 'claude', t: 'JP B' } }); fs.writeFileSync(h.CFG + '/homeproxy', h.rd(h.CFG + '/homeproxy').replace("config node 'nd2'", "config node 'nd9'")); fs.writeFileSync(h.RUN, ''); await h.cgi('split_check');
		ok('HomeProxy 更新订阅后编号变了：路由节点指到新编号并重启（以前还指着旧的）', /config routing_node 'cmcp_rn[\s\S]*?option node 'nd9'/.test(h.rd(h.CFG + '/homeproxy')) && /homeproxy' restart/.test(h.rd(h.RUN)), h.rd(h.CFG + '/homeproxy').slice(-500));
	}
	{ // 网址很多、写失败
		const s = env('nikki'); s.px([['A', 'Selector']]); const doms = Array.from({ length: 600 }, (_, i) => 'sub' + i + '.example-cdn' + i + '.com'); fs.writeFileSync(s.E + '/apps.json', APPS('abcdef12', [['big', '大软件', 'Big', 'video', 'd', doms]]));
		const r = await s.cgi('split_set', { app: { id: 'big', t: 'A' } });
		ok('Nikki 一次写 600 个网址（以前超过 475 个左右保存失败）', !err(r) && s.match('sub599.example-cdn599.com') === 'A', err(r));
		const o = env('openclash'); o.px([['A', 'Selector']]); await o.cgi('split_set', { app: { id: 'netflix', t: 'A' } }); const j0 = o.rd(o.E + '/split.json'); fs.writeFileSync(o.CUS, '- DOMAIN,x.com,DIRECT\n');
		const e = await o.cgi('split_set', { app: { id: 'claude', t: 'A' } });
		ok('规则写不进去：报错，设置放回原来的（以前页面显示设好了）', /rules:/.test(err(e)) && o.rd(o.E + '/split.json') === j0, err(e));
	}
	{ // 重启过了
		const s = env('openclash'); s.px([['A', 'Selector']]); await s.cgi('split_set', { app: { id: 'claude', t: 'A' } });
		ok('刚改完：提示重启', (await s.cgi('split_get', {}, { CMCP_SP_AGE: '9999' })).result.pending === true);
		{ const o = js(s); o.pat -= 100; fs.writeFileSync(s.E + '/split.json', JSON.stringify(o)); }
		ok('改完以后插件重启过（从原版后台、更新订阅）：提示自己消失', (await s.cgi('split_get', {}, { CMCP_SP_AGE: '20' })).result.pending === false && !js(s).pending);
	}
	{ // 组没了就提醒
		const s = env('openclash'); s.px([['新机场', 'Selector']], ['HK01']);
		fs.writeFileSync(s.E + '/run.yaml', 'mixed-port: 7890\ndns:\n  enable: true\n  nameserver:\n  - https://1.1.1.1/dns-query#Final\n  - "https://8.8.8.8/dns-query#Final&h3=true"\n  - https://9.9.9.9/dns-query#RULES\n  - tls://1.0.0.1#HK01\n  - 223.5.5.5#lo\n  - "https://a.b/dns-query#\\u65b0\\u673a\\u573a"\nproxies:\n- name: x#Nope\n');
		fs.writeFileSync(s.CUS, 'rules:\n- DOMAIN,a.com,Zou\n- DOMAIN-SUFFIX,b.com,Zou\n- DOMAIN,c.com,DIRECT\n- DOMAIN,d.com,HK01\n');
		await s.cgi('split_check'); let t = nt(s);
		ok('DNS 写着没有的组：说清楚是哪几行（12/22 用户就是这样断的）；参数、RULES、网卡名、\\u 写法不误报', /DNS 写了没有的策略组「Final」/.test(t) && t.includes('https://1.1.1.1/dns-query#Final') && t.includes('https://8.8.8.8/dns-query#Final') && !/9\.9\.9\.9|223\.5|a\.b|Nope/.test(t), t);
		ok('自己写的规则指向没有的组：说几条、哪几条（没设分流也查）', /你写的 2 条规则指向没有的策略组「Zou」/.test(t) && t.includes('DOMAIN,a.com,Zou') && !t.includes('c.com'), t);
		fs.rmSync(s.E + '/reft.json'); await s.cgi('split_check'); ok('同一处只推一次', nt(s) === t);
		fs.writeFileSync(s.E + '/run.yaml', 'dns:\n  nameserver:\n  - https://1.1.1.1/dns-query\n'); fs.rmSync(s.E + '/reft.json'); await s.cgi('split_check'); fs.writeFileSync(s.E + '/run.yaml', 'dns:\n  nameserver:\n  - https://1.1.1.1/dns-query#Final\n'); fs.rmSync(s.E + '/reft.json'); await s.cgi('split_check');
		ok('改好了又坏：再推', (nt(s).match(/DNS 写了没有的策略组/g) || []).length === 2, nt(s));
	}
	{ // 家里局域网的名字
		const s = env('openclash'); s.px([['A', 'Selector']]);
		ok('自己加 .lan 的网站：不收，说清楚', /家里局域网的名字/.test(err(await s.cgi('split_set', { site: { d: 'nas.lan', t: 'A' } }))));
		fs.writeFileSync(s.E + '/split.json', JSON.stringify({ capp: { c1: { name: 'Claude', doms: ['ai.lan', 'claude.com'], t: 'A' } } })); await s.cgi('split_check');
		ok('以前识别软件认错加进去的 .lan：不写进规则', s.match('claude.com') === 'A' && !/ai\.lan/.test(fs.readdirSync(s.RS).map((f) => s.rd(s.RS + '/' + f)).join('')));
		// 识别程序
		const F = s.E + '/learn.json', DL = s.E + '/dns.log', now = Math.floor(Date.now() / 1000), IP = '192.168.1.50'; fs.writeFileSync(DL, '');
		fs.writeFileSync(F, JSON.stringify({ rid: 'r1', ip: IP, mac: '', at: now, until: now + 4, hosts: {}, dips: {}, run: true, mode: 'dns' })); fs.writeFileSync(s.E + '/usage.json', JSON.stringify({ on: true, lg: true, dns: true, dlog: DL }));
		const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ` ${IP} 4 r1`], { env: { ...process.env, CMCP_SPL_F: F, CMCP_SPL_USAGE: s.E + '/usage.json', CMCP_SPL_DNSON: s.E + '/dnson', CMCP_SPL_NEIGH: '/dev/null', CMCP_SPL_LEASES: '/dev/null', CMCP_SPL_CT: '/none', CMCP_SPL_OAF: '/none', CMCP_SPL_UCI: 'echo home1; :', CMCP_SPL_DNSOK: 'echo 1', CMCP_SPL_DNSRS: ':' } });
		setTimeout(() => fs.appendFileSync(DL, ['claude.ai', 'claude.ai.lan', 'www.google.com.lan', 'nas.local', 'pc.home1'].map((h) => `Dec 23 dnsmasq: query[A] ${h} from ${IP}\n`).join('')), 1500);
		await new Promise((z) => p.on('close', z)); const L = JSON.parse(s.rd(F));
		ok('识别软件：claude.ai.lan、.local、路由器自己设的本地域名都不算网址（以前 81 次 claude.ai.lan 合成了 ai.lan）', JSON.stringify(Object.keys(L.hosts)) === '["claude.ai"]', JSON.stringify(L.hosts));
	}
} catch (e) { ok('脚本出错', false, e.stack); }
for (const d of DIRS) fs.rmSync(d, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 500))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
