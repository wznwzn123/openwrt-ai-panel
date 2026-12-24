// 分流改完立马生效，不用重启 OpenClash / Nikki（用户 12/23 14:35「它就不能不用重启就能立马生效」）
// 前半：正在跑的那份配置怎么改（各种写法），什么时候不能动；后半：MIHOMO=内核程序 时接真的内核跑一遍（没有就跳过）
// UCODE="…" MIHOMO=/tmp/mh/m node test/test_cgi_splithot.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs'; import os from 'os'; import path from 'path'; import net from 'net'; import http from 'http'; import dgram from 'dgram'; import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = [], DIRS = [], ok = (n, c, note) => results.push([n, !!c, note]), TOK = 'tok' + 'p'.repeat(30), wait = (ms) => new Promise((z) => setTimeout(z, ms));
const esc = (n) => [...n].map((c) => (c.codePointAt(0) > 0xffff ? '\\U' + c.codePointAt(0).toString(16).toUpperCase().padStart(8, '0') : c)).join('');
function env(kind, real) {
	const E = fs.mkdtempSync(path.join(os.tmpdir(), 'hot-')), CFG = E + '/config', RS = E + '/core/rule_provider', CUS = E + '/custom.list', PX = E + '/proxies.json', RUN = E + '/run.log', SB = E + '/sbin', YML = E + '/core/run.yaml';
	DIRS.push(E);
	for (const d of [CFG, E + '/core', RS, SB, E + '/root']) fs.mkdirSync(d);
	fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$*" >> ${E}/notified\n`, { mode: 0o755 });
	fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n"); fs.writeFileSync(CFG + '/nikki', "config mixin 'mixin'\n\toption rule '0'\n");
	fs.writeFileSync(CUS, 'rules:\n'); fs.writeFileSync(E + '/ocpass', '');
	fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, ...(real ? { api_base: real, api_secret: 's3' } : {}) }));
	const S = { E, CFG, RS, CUS, PX, RUN, YML, kind };
	S.rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
	S.px = (groups, nodes) => fs.writeFileSync(PX, JSON.stringify({ proxies: Object.fromEntries([['GLOBAL', { type: 'Selector', all: [...groups, ...nodes] }], ...groups.map((n) => [n, { type: 'Selector', now: nodes[0] }]), ...nodes.map((n) => [n, { type: 'Shadowsocks', history: [{ delay: 60 }] }])]) }));
	S.yml = (t) => { fs.writeFileSync(YML, t); fs.utimesSync(YML, 1e9, 1e9); };
	S.cgi = (method, params, x = {}) => new Promise((z) => {
		const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
		const e = { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_ETC: E, CMCP_SBIN: SB, CMCP_NB_ROOT: E + '/root', CMCP_SP_KIND: kind, CMCP_SP_DIR: RS, CMCP_SP_CUSTOM: CUS, CMCP_SP_CUSTOM2: E + '/custom2.list', CMCP_SP_OCPASS: E + '/ocpass', CMCP_SP_RUN: RUN, CMCP_SP_DNS: E + '/dns.json', CMCP_SP_NS: E + '/ns.json', CMCP_SP_TBL: E + '/tbl.json', CMCP_SPL_F: E + '/learn.json', CMCP_SP_REFT: E + '/reft', CMCP_SP_RCFG: YML, CMCP_SP_CFG: YML, CMCP_SP_HCFG: YML, CMCP_SP_HOUT: E + '/put', CMCP_SP_HOTX: E + '/hotbad', CMCP_SP_PASSX: E + '/passbad', CMCP_SP_RELOAD: E + '/reload', CMCP_SP_AGE: '99999', CMCP_SP_HMEM: '99999999', CMCP_SP_DELAY: E + '/delay.json', ...(real ? {} : { CMCP_SP_PROXIES: PX }), ...x };
		if (real) for (const k of ['CMCP_SP_RELOAD', 'CMCP_SP_HMEM']) delete e[k];
		const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: e });
		let out = '', er = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (er += d)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e2) {} z(j || { raw: out, er }); });
		p.stdin.end(body);
	});
	S.js = () => JSON.parse(S.rd(E + '/split.json') || '{}'); S.nt = () => S.rd(E + '/notified'); S.put = () => S.rd(E + '/put'); S.clr = () => { for (const f of ['put', 'notified', 'run.log', 'reload']) fs.rmSync(E + '/' + f, { force: true }); };
	S.rules = () => { const t = S.rd(YML), i = t.search(/^rules:/m), out = []; for (const l of t.slice(i).split('\n').slice(1)) { if (/^[a-z]/.test(l)) break; const m = l.match(/^\s*- (.*)$/); if (m) out.push(m[1].replace(/^(['"])(.*)\1$/, '$2')); } return out; };
	return S;
}
const err = (r) => r.error?.message || (r.raw != null ? r.raw + r.er : ''), T = '🇹🇼【亚洲】台湾家宽01丨专线【3x】', H = '🇭🇰 香港: 01 #2', J = "日本 'A'";
// OpenClash 用 Ruby 写出来的样子：长的会折行、表情写成 \U
const OC = (mid = '', prov = '') => `---\nmixed-port: 7893\nmode: rule\nlog-level: info\ndns:\n  enable: true\n  nameserver:\n  - 1.1.1.1\nproxies:\n- name: "${esc(T)}"\n  type: ss\nproxy-groups:\n- name: G\n  type: select\n  proxies:\n  - DIRECT\nrules:\n- RULE-SET,cmcp_guard,REJECT\n- RULE-SET,cmcp_blacklist,DIRECT\n- "DOMAIN-SUFFIX,mine.example,${esc(T)}"\n${mid}- DOMAIN,app.adjust.com,DIRECT\n- DOMAIN-SUFFIX,mine.example,G\n- AND,((NETWORK,UDP),(DST-PORT,443)),REJECT\n- MATCH,G\nredir-port: 7892\nsecret: s3\nprofile:\n  store-selected: true\nrule-providers:\n${prov}  cmcp_guard:\n    type: file\n    behavior: domain\n    path: "./rule_provider/cmcp_guard.yaml"\nauthentication:\n- a:b\n`;
const CUS0 = `rule-providers:\n  cmcp_guard: # [cmcp-guard]\n    type: file\nrules:\n- RULE-SET,cmcp_guard,REJECT # [cmcp-guard]\n- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-black]\n- DOMAIN-SUFFIX,mine.example,${T} # 我的\n`;
try {
	{ // OpenClash
		const s = env('openclash'); s.px(['G'], [T, H, J]); s.yml(OC()); fs.writeFileSync(s.CUS, CUS0);
		let r = await s.cgi('split_set', { app: { id: 'claude', t: T } }), ru = s.rules();
		ok('第一次用、选单个节点：立马生效，不用重启', !err(r) && r.result.restart === false && !r.result.pending && !s.js().pending && s.rd(s.RUN) === '', err(r));
		ok('……排在你自己写的后面、订阅的前面', ru[3] === `RULE-SET,cmcp_sp_a0,${T}` && ru[2].startsWith('DOMAIN-SUFFIX,mine.example,') && ru[4] === 'DOMAIN,app.adjust.com,DIRECT' && ru.length === 8, ru.join('\n'));
		const a = OC(`- 'RULE-SET,cmcp_sp_a0,${T}'\n`, '  cmcp_sp_a0:\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a0.yaml\n');
		ok('……别的一个字都没动', s.rd(s.YML) === a, s.rd(s.YML)); ok('……交给内核的就是这份', s.put() === a); ok('……没有多出临时文件', fs.readdirSync(s.E + '/core').join() === 'rule_provider,run.yaml');
		s.clr(); r = await s.cgi('split_set', { site: { d: 'foo.com', t: H } }); ru = s.rules();
		ok('节点名里有引号、冒号、井号：写对', r.result.restart === false && ru[4] === `RULE-SET,cmcp_sp_a1,${H}`, ru.join('\n'));
		r = await s.cgi('split_set', { site: { d: 'bar.com', t: J } }); ok('……有单引号的', r.result.restart === false && s.rd(s.YML).includes("- 'RULE-SET,cmcp_sp_a2,日本 ''A'''\n"));
		s.clr(); r = await s.cgi('split_set', { site: { d: 'zoo.com', t: H } }); ok('只加网址：只换规则集内容，不用重新读配置', r.result.restart === false && s.put() === '' && s.rd(s.E + '/reload') === 'cmcp_sp_a1');
		s.clr(); await s.cgi('split_check'); ok('每分钟检查：没变就不读', s.put() === '' && s.nt() === '' && s.rd(s.RUN) === '');
		// 内核重新读完，文件时间变新了：认得是自己写的
		r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }); ok('接着再改：还是立马生效', r.result.restart === false && s.rules().some((l) => l === 'RULE-SET,cmcp_sp_a3,G'));
		// OpenClash 正在重新生成
		fs.writeFileSync(s.YML, OC().replace('app.adjust', 'app2.adjust')); s.clr(); r = await s.cgi('split_set', { app: { id: 'netflix', t: 'DIRECT' } });
		ok('配置文件刚被别的程序改过（更新订阅到一半）：不动，提示重启', r.result.restart === true && r.result.pending === true && s.put() === '');
		s.yml(s.rd(s.YML)); s.clr(); await s.cgi('split_check'); ok('……下一分钟看准了：自己生效，提示去掉', s.js().pending === undefined && s.put() !== '' && s.rd(s.RUN) === '' && s.nt() === '', s.rd(s.E + '/split.json'));
		// 内核不收
		s.clr(); const b4 = s.rd(s.YML); r = await s.cgi('split_set', { site: { d: 'q.com', t: 'REJECT' } }, { CMCP_SP_HCODE: '400' }); if (r.error) r = await s.cgi('split_set', { capp: { name: 'x', doms: ['q.com'], t: 'G' } }, { CMCP_SP_HCODE: '400' });
		s.px(['G', 'G2'], [T, H, J]); r = await s.cgi('split_set', { site: { d: 'w.com', t: 'G2' } }, { CMCP_SP_HCODE: '400' });
		ok('内核不收：文件不动，照旧提示重启', r.result.restart === true && s.rd(s.YML) === b4); s.clr(); await s.cgi('split_check'); ok('……10 分钟内每分钟检查不反复试', s.put() === '' && s.js().pending === true);
		r = await s.cgi('split_set', { site: { d: 'w2.com', t: 'G2' } }); ok('……你再改一次就再试，成了提示去掉', r.result.restart === false && !r.result.pending);
		// 全部去掉
		for (const [k, v] of Object.entries({ app: ['claude', 'netflix'], site: ['foo.com', 'bar.com', 'zoo.com', 'w.com', 'w2.com'] })) for (const id of v) r = await s.cgi('split_set', { [k]: k === 'app' ? { id, t: '' } : { d: id, t: '' } });
		for (const id of Object.keys(s.js().capp || {})) r = await s.cgi('split_set', { capp: { id, del: true } });
		ok('全部去掉：正在跑的配置回到原来的样子', r.result.restart === false && s.rd(s.YML) === OC().replace('app.adjust', 'app2.adjust'), s.rd(s.YML));
	}
	{ // 全部去掉再加回来：不用重启（6.3.1 会多提示一次）
		const s = env('openclash'); s.px(['G'], [T]); s.yml(OC()); await s.cgi('split_set', { app: { id: 'claude', t: T } }); await s.cgi('split_set', { app: { id: 'claude', t: '' } }); const r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }); ok('全部去掉再加回来：立马生效', r.result?.restart === false && r.result.why === null, JSON.stringify([r.result?.restart, r.result?.why]));
	}
	{ // 看不准的都不动
		const s = env('openclash'); s.px(['G'], [T]); s.yml(OC());
		const t = async (n, x, y) => { if (y) s.yml(y); const b = s.rd(s.YML); s.clr(); await s.cgi('split_set', { app: { id: 'claude', t: '' } }, x); const r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }, x); ok(n, r.result?.restart === true && s.put() === '' && s.rd(s.YML) === b, err(r)); await s.cgi('split_restart'); };
		await t('刚启动不到 1 分钟：不动', { CMCP_SP_AGE: '30' }); await t('没在跑：不动', { CMCP_SP_AGE: '' }); await t('内存只剩 20 MB：不动', { CMCP_SP_HMEM: '20000' }); await t('找不到配置文件：不动', { CMCP_SP_HCFG: '/nonexist.yaml' });
		await t('没有 rules 那一段：不动', {}, 'mode: rule\nproxies: []\n' + '# '.repeat(20) + '\n'); await t('rules 写成一行的：不动', {}, 'mode: rule\nrules: [ "MATCH,DIRECT" ]\n' + '# '.repeat(20) + '\n'); await t('规则集写成一行的：不动', {}, 'mode: rule\nrule-providers: {a: {type: file}}\nrules:\n- MATCH,DIRECT\n');
	}
	{ // 别的写法
		const s = env('openclash'); s.px(['G'], [T]); s.yml('mode: rule\nrules:\n  - DOMAIN,a.com,G\n  - MATCH,G\n');
		let r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } });
		ok('暂无规则集那一段：加上；缩进跟原来一样', r.result.restart === false && s.rd(s.YML) === "mode: rule\nrules:\n  - 'RULE-SET,cmcp_sp_a0,G'\n  - DOMAIN,a.com,G\n  - MATCH,G\nrule-providers:\n  cmcp_sp_a0:\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a0.yaml\n", s.rd(s.YML));
		const u = env('openclash'); u.px(['G'], [T]); u.yml('mode: rule\nrule-providers: {}\nrules:\n- MATCH,G\n'); r = await u.cgi('split_set', { app: { id: 'claude', t: 'G' } }); ok('规则集是空的 {}：换成正常写法', r.result.restart === false && /^rule-providers:\n  cmcp_sp_a0:\n/m.test(u.rd(u.YML)));
		// 折行的旧行整条去掉；名字没了的去向跳过
		const v = env('openclash'), LN = '🇭🇰【亚洲】香港 05 丨 IPLC 很长很长的名字 0123456789 0123456789 0123456789'; v.px(['G'], [T, LN]); fs.writeFileSync(v.CUS, CUS0);
		v.yml(OC(`- "RULE-SET,cmcp_sp_a0,${esc(LN).slice(0, 60)}\\\n  \\ ${esc(LN).slice(60)}"\n- RULE-SET,cmcp_sp_a1,没了\n`, '  cmcp_sp_a0:\n    type: file\n    behavior: classical\n    path: "./rule_provider/cmcp_sp_a0.yaml"\n  cmcp_sp_a1:\n    type: file\n'));
		r = await v.cgi('split_set', { app: { id: 'claude', t: LN } }); const ru = v.rules();
		ok('旧的行折成两行：整条换掉，不留半截', r.result.restart === false && ru.filter((l) => /cmcp_sp/.test(l)).length === 1 && ru[3].endsWith(LN) && ru[4] === 'DOMAIN,app.adjust.com,DIRECT' && (v.rd(v.YML).match(/cmcp_sp_a\d+:/g) || []).length === 1, ru.join('\n'));
	}
	{ // 用户路由器现在的样子：6.3.0 写的、提示着「重启后生效」
		const s = env('openclash'); s.px(['G'], [T, H, J]); const M = ' # [cmcp-split]', now = Math.floor(Date.now() / 1000);
		const pv = (n) => [...Array(n).keys()].map((i) => `  cmcp_sp_a${i}:\n    type: file\n    behavior: classical\n    path: "./rule_provider/cmcp_sp_a${i}.yaml"\n`).join('');
		s.yml(OC(`- "RULE-SET,cmcp_sp_a0,${esc(T)}"\n- "RULE-SET,cmcp_sp_a1,G"\n- "RULE-SET,cmcp_sp_a2,${esc(H)}"\n`, pv(3)));
		fs.writeFileSync(s.CUS, 'rule-providers:\n' + [0, 1].map((i) => `  cmcp_sp_a${i}:${M}\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a${i}.yaml\n`).join('') + CUS0.replace('rule-providers:\n', '') + `- RULE-SET,cmcp_sp_a0,${T}${M}\n- 'RULE-SET,cmcp_sp_a1,${H}'${M}\n`);
		for (const [i, d] of [[0, 'claude.ai'], [1, 'foo.com']]) fs.writeFileSync(s.RS + `/cmcp_sp_a${i}.yaml`, `payload:\n  - DOMAIN-SUFFIX,${d}\n`);
		fs.writeFileSync(s.E + '/split.json', JSON.stringify({ site: { 'claude.ai': T, 'foo.com': H }, nk: [T, H], kd: 'openclash', mg: 'G', pending: true, pat: now - 15000, avt: now }));
		await s.cgi('split_check', {}, { CMCP_SP_AGE: '40000' }); const ru = s.rules().filter((l) => /cmcp_sp/.test(l));
		ok('装上新版一分钟内：不重启，自己生效，「重启后生效」已不存在 不推送', !s.js().pending && s.rd(s.RUN) === '' && s.nt() === '' && ru.length === 2 && ru.every((l) => /cmcp_sp_a50\d,/.test(l)) && ru[0].endsWith(T) && ru[1].endsWith(H), ru.join('\n') + s.rd(s.E + '/split.json'));
		// 「不绕过」名单未生效的：提示留着
		s.js(); fs.writeFileSync(s.E + '/split.json', JSON.stringify({ ...s.js(), pending: true, pat: now, nx: undefined })); fs.writeFileSync(s.E + '/ocpass', '# [cmcp-split] 路由器面板「分流」加的：开着绕过中国大陆时选了代理的软件和网站，不要改这一段\nqq.com\n# [cmcp-split] 到这里\n');
		// 用户 12/23 16:27「能不能不管怎么样都不用重启」：名单直接加进正在用的 dnsmasq 配置
		const B = { CMCP_SP_BYP: '{"on":true,"fix":"ocpass"}', CMCP_SP_CNT: s.E + '/cn.json', CMCP_SP_PASSL: s.E + '/dns.conf', CMCP_SPL_DNSRS: `echo r >> ${s.E}/dnsrs`, CMCP_SPL_DNSOK: 'echo 1' }, LV = 'ipset=/mine.cn/china_ip_route_pass\n'; fs.writeFileSync(s.E + '/cn.json', '{"weibo.com":1,"qq.com":1}'); fs.writeFileSync(s.E + '/ocpass', ''); fs.writeFileSync(s.E + '/dns.conf', LV);
		fs.writeFileSync(s.E + '/split.json', JSON.stringify({ ...s.js(), pending: undefined }));
		let r = await s.cgi('split_set', { site: { d: 'weibo.com', t: T } }, { ...B, CMCP_SP_PASSF: '' }); ok('开着绕过大陆、给有大陆网址的选节点：找不到防火墙集合，照旧提示重启', r.result?.restart === true && s.js().pending === true && s.rd(s.E + '/dns.conf') === LV && s.rd(s.E + '/dnsrs') === '', err(r));
		await s.cgi('split_check', {}, { ...B, CMCP_SP_PASSF: 'ipset' }); ok('……下一分钟找到了：自己生效，提示去掉，只重启一次 dnsmasq', !s.js().pending && s.rd(s.E + '/dns.conf').includes('ipset=/weibo.com/china_ip_route_pass\n') && s.rd(s.E + '/dns.conf').startsWith(LV) && s.rd(s.E + '/dnsrs') === 'r\n', s.rd(s.E + '/split.json') + s.rd(s.E + '/dns.conf'));
		r = await s.cgi('split_set', { site: { d: 'qq.com', t: T } }, { ...B, CMCP_SP_PASSF: 'nft 6' }); ok('……再加一个：马上生效，不用重启 OpenClash', r.result?.restart === false && !r.result.pending && s.rd(s.E + '/dns.conf').includes('nftset=/qq.com/4#inet#fw4#china_ip_route_pass,6#inet#fw4#china_ip6_route_pass\n') && (s.rd(s.E + '/dns.conf').match(/weibo/g) || []).length === 1, s.rd(s.E + '/dns.conf'));
		r = await s.cgi('split_set', { app: { id: 'claude', t: H } }, { ...B, CMCP_SP_PASSF: 'nft' }); ok('……国外的：不碰 DNS', r.result?.restart === false && s.rd(s.E + '/dnsrs') === 'r\nr\n');
		const b5 = s.rd(s.E + '/dns.conf'); fs.writeFileSync(s.E + '/cn.json', '{"weibo.com":1,"qq.com":1,"douyin.com":1}'); r = await s.cgi('split_set', { site: { d: 'douyin.com', t: T } }, { ...B, CMCP_SP_PASSF: 'ipset', CMCP_SPL_DNSOK: 'true' }); ok('……dnsmasq 起不来：放回原样，提示重启', r.result?.restart === true && s.rd(s.E + '/dns.conf') === b5);
		const n5 = s.rd(s.E + '/dnsrs').length; await s.cgi('split_check', {}, { ...B, CMCP_SP_PASSF: 'ipset', CMCP_SPL_DNSOK: 'true' }); ok('……一小时内每分钟检查不再反复重启 dnsmasq', s.rd(s.E + '/dnsrs').length === n5 && s.js().pending === true);
	}
	{ // 节点断了自动换：不用重启
		const s = env('openclash'); s.px(['G'], [T, '台湾 01', '台湾 02', '香港 01']); s.yml(OC()); fs.writeFileSync(s.CUS, CUS0); const D = (o) => fs.writeFileSync(s.E + '/delay.json', JSON.stringify(o)); D({ [T]: 0, '台湾 01': 50, '台湾 02': 60 });
		await s.cgi('split_set', { app: { id: 'claude', t: '台湾 01' } }); s.clr(); D({ '台湾 02': 60 });
		for (let i = 0; i < 3; i++) await s.cgi('split_check'); const n = s.rules().find((l) => l.endsWith(',台湾 02'))?.match(/cmcp_sp_a\d+/)?.[0];
		ok('节点断了自动换：不重启 OpenClash', s.rd(s.RUN) === '' && /台湾 02/.test(s.nt()) && n && s.rd(s.RS + `/${n}.yaml`).includes('claude.ai'), s.rd(s.RUN) + s.nt());
	}
	{ // 换订阅后组没了：不用重启
		const s = env('openclash'); s.px(['G', '流媒体'], [T]); s.yml(OC()); fs.writeFileSync(s.CUS, CUS0); await s.cgi('split_set', { app: { id: 'netflix', t: '流媒体' } }); s.clr(); s.px(['G'], [T]);
		for (let i = 0; i < 3; i++) await s.cgi('split_check'); ok('选的组没了：改走主策略组，不重启，推一条', s.rd(s.RUN) === '' && s.nt() !== '' && !/重启/.test(s.nt()) && s.rules().some((l) => /cmcp_sp_a\d+,G$/.test(l)), s.nt() + s.rd(s.RUN));
	}
	{ // 改由分流管理：你自己写的那条从正在跑的配置里也去掉
		const s = env('openclash'); s.px(['G'], [T]); s.yml(OC()); fs.writeFileSync(s.CUS, CUS0); const g = await s.cgi('split_get'), k = g.result.own.find((x) => /mine\.example/.test(x.v))?.k; const r = await s.cgi('split_own_move', { keys: [k] }), ru = s.rules();
		ok('「改由分流管理」：不用重启，原来那条去掉，订阅里一样网址的留着', r.result?.restart === false && !s.js().pending && !ru.some((l) => l.startsWith('DOMAIN-SUFFIX,mine.example,') && !l.endsWith(',G')) && ru.includes('DOMAIN-SUFFIX,mine.example,G') && ru[2].startsWith('RULE-SET,cmcp_sp_a0,'), err(r) + ru.join('\n'));
	}
	{ // 为什么未生效：提示写对
		const s = env('openclash'); s.px(['G', 'G2'], [T]); s.yml(OC());
		let r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }, { CMCP_SP_AGE: '30' }); ok('刚启动：告诉面板「过一会儿自己会好」', r.result.pending === true && r.result.why === 'start');
		await s.cgi('split_check', {}, { CMCP_SP_HMEM: '20000' }); r = await s.cgi('split_get'); ok('……后来是内存不足', r.result.why === 'mem', r.result.why); await s.cgi('split_check'); r = await s.cgi('split_get'); ok('……好了：没有提示', r.result.pending === false && r.result.why === null && !('why' in s.js()));
		fs.writeFileSync(s.YML, s.rd(s.YML) + '# x\n'); r = await s.cgi('split_set', { app: { id: 'netflix', t: 'G2' } }); ok('配置正在更新', r.result.why === 'busy'); const o = s.js(); o.pat -= 700; fs.writeFileSync(s.E + '/split.json', JSON.stringify(o)); r = await s.cgi('split_get'); ok('……过了 10 分钟还没好：写要重启', r.result.pending === true && r.result.why === null);
	}
	{ // 「不走代理」那几行被改掉、第一次启用
		const s = env('openclash'); s.px(['G'], [T]); const Y0 = OC().replace('- RULE-SET,cmcp_guard,REJECT\n- RULE-SET,cmcp_blacklist,DIRECT\n', '').replace(/rule-providers:\n[\s\S]*?authentication/, 'rule-providers:\n  other:\n    type: file\nauthentication'); s.yml(Y0); for (const n of ['guard', 'blacklist']) fs.writeFileSync(s.RS + `/cmcp_${n}.yaml`, 'payload: []\n'); fs.writeFileSync(s.CUS, CUS0);
		const r = await s.cgi('split_set', { app: { id: 'claude', t: 'G' } }), ru = s.rules(); ok('跑着的没有「不走代理」和访客那两行：一起加上，放最前面', r.result.restart === false && ru[0] === 'RULE-SET,cmcp_guard,REJECT' && ru[1] === 'RULE-SET,cmcp_blacklist,DIRECT' && ru[2].startsWith('DOMAIN-SUFFIX,mine.example,') && ru[3] === 'RULE-SET,cmcp_sp_a0,G' && /\n  cmcp_guard:\n    type: file\n/.test(s.rd(s.YML)) && /\n  other:\n/.test(s.rd(s.YML)), s.rd(s.YML).slice(-700));
	}
	{ // 改完断掉走错线路的旧连接（用户 12/23 16:41「分流改动 Gemini 没效果」：App 的旧连接还走香港）
		const s = env('openclash'); s.px(['G'], [T, H]); s.yml(OC()); fs.writeFileSync(s.CUS, CUS0); const C = (id, host, chains, rule = 'DomainKeyword', rulePayload = 'google', sourceIP = '192.168.1.5') => ({ id, metadata: { host, sourceIP }, chains, rule, rulePayload });
		const run = async (p, l, x = {}) => { fs.writeFileSync(s.E + '/conns.json', JSON.stringify({ connections: l })); fs.rmSync(s.E + '/cut', { force: true }); await s.cgi(p ? 'split_set' : 'split_check', p || {}, { CMCP_SP_CONNS: s.E + '/conns.json', CMCP_SP_CUT: s.E + '/cut', ...x }); return s.rd(s.E + '/cut'); };
		const L = () => [C('gem', 'robinfrontend-pa.googleapis.com', ['HK', '宝可梦', '谷歌']), C('web', 'gemini.google.com', [T], 'RuleSet', 'cmcp_sp_a0'), C('goo', 'mtalk.google.com', ['HK', '谷歌']), C('noh', '', ['HK', '谷歌']), C('bl', 'gemini.google.com', ['DIRECT'], 'RuleSet', 'cmcp_blacklist'), C('glob', 'gemini.google.com', ['G'], '', '')];
		let cut = await run({ app: { id: 'gemini', t: T } }, L()); ok('选了节点：只断 Gemini 走香港的那条；走对的、别的谷歌、没网址的、不走代理的、全局模式的都不动', cut === 'gem', cut);
		cut = await run({ app: { id: 'gemini', t: H } }, L()); ok('换节点：Gemini 两条都断', cut === 'gem\nweb', cut);
		cut = await run({ app: { id: 'gemini', t: '' } }, L()); ok('改回跟随全局：断掉还走分流的那条', cut === 'web', cut);
		cut = await run({ site: { d: 'mine.example', t: H } }, [C('m', 'a.mine.example', [T], 'DomainSuffix', 'mine.example')]); ok('你自己写的规则管着的：不断', cut === '', cut);
		cut = await run({ dev: { mac: 'aa:bb:cc:00:00:01', ip: '192.168.1.9', name: '手机', t: H } }, [C('d1', 'x.com', ['HK'], 'Match', '', '192.168.1.9'), C('d2', 'x.com', ['HK'], 'Match', '', '192.168.1.8'), C('d3', '', ['HK'], 'Match', '', '192.168.1.9')]); ok('按设备：这台设备的全断（没网址的也算），别的设备不动', cut === 'd1\nd3', cut);
		cut = await run(null, L()); ok('每分钟检查没变化：一条都不断', cut === '', cut);
		cut = await run({ app: { id: 'gemini', t: T } }, L(), { CMCP_SP_HCODE: '400' }); s.clr();
		const u = env('openclash'); u.px(['G'], [T, '台湾 01', '台湾 02']); u.yml(OC()); fs.writeFileSync(u.CUS, CUS0); const D = (o) => fs.writeFileSync(u.E + '/delay.json', JSON.stringify(o)), X = { CMCP_SP_CONNS: u.E + '/conns.json', CMCP_SP_CUT: u.E + '/cut' };
		D({ [T]: 5, '台湾 01': 50, '台湾 02': 60 }); fs.writeFileSync(u.E + '/conns.json', '{}'); await u.cgi('split_set', { app: { id: 'claude', t: '台湾 01' } }, X); await u.cgi('split_check', {}, X); D({ [T]: 5, '台湾 02': 60 });
		fs.writeFileSync(u.E + '/conns.json', JSON.stringify({ connections: [C('old', 'claude.ai', ['台湾 01'], 'RuleSet', 'cmcp_sp_a0')] })); for (let i = 0; i < 3; i++) await u.cgi('split_check', {}, X); ok('节点断了自动换：断掉还在坏节点上的', u.rd(u.E + '/cut') === 'old', u.rd(u.E + '/cut') + u.nt());
		fs.rmSync(u.E + '/cut', { force: true }); D({ [T]: 5, '台湾 01': 50, '台湾 02': 60 }); { const o = u.js(); for (const k in o.nd) o.nd[k].at -= 9000; fs.writeFileSync(u.E + '/split.json', JSON.stringify(o)); } await u.cgi('split_check', {}, X); { const f = u.E + '/ns.json', o = JSON.parse(u.rd(f)); for (const k in o) if (o[k].ok) o[k].ok -= 9000; fs.writeFileSync(f, JSON.stringify(o)); } fs.rmSync(u.E + '/cut', { force: true }); fs.writeFileSync(u.E + '/conns.json', JSON.stringify({ connections: [C('use', 'claude.ai', ['台湾 02'], 'RuleSet', 'cmcp_sp_a1')] })); for (let i = 0; i < 13; i++) await u.cgi('split_check', {}, X); ok('恢复后自动换回：不打断正在用的', !Object.keys(u.js().nd || {}).length && u.rd(u.E + '/cut') === '', JSON.stringify(u.js().nd) + u.rd(u.E + '/cut'));
		const n = env('nikki'); n.px(['G'], [T, H]); n.yml("mixed-port: 7890\nrules:\n  - MATCH,G\n"); const Z = { CMCP_SP_CONNS: n.E + '/conns.json', CMCP_SP_CUT: n.E + '/cut' }; fs.writeFileSync(n.E + '/conns.json', JSON.stringify({ connections: [C('a', 'www.foo.com', ['HK', 'G'], 'Match', ''), C('b', 'www.foo.com', [T], 'DomainSuffix', 'foo.com'), C('c', 'bar.com', [T], 'Match', '')] }));
		await n.cgi('split_set', { site: { d: 'foo.com', t: T } }, Z); ok('Nikki：选了节点', n.rd(n.E + '/cut') === 'a', n.rd(n.E + '/cut')); fs.rmSync(n.E + '/cut'); await n.cgi('split_set', { site: { d: 'foo.com', t: '' } }, Z); ok('Nikki：改回跟随全局', n.rd(n.E + '/cut') === 'b', n.rd(n.E + '/cut'));
	}
	{ // Nikki
		const s = env('nikki'); s.px(['G'], [T, H]); const RT = /nikki restart/;
		fs.writeFileSync(s.CFG + '/nikki', "config mixin 'mixin'\n\toption rule '1'\n\nconfig rule 'my'\n\toption enabled '1'\n\toption type 'IP-CIDR'\n\toption matcher '1.2.3.0/24'\n\toption node 'DIRECT'\n\toption no_resolve '1'\n");
		const Y = (m) => `mixed-port: 7890\nrules:\n  - IP-CIDR,1.2.3.0/24,DIRECT,no-resolve\n${m}  - DOMAIN-SUFFIX,x.com,G\n  - MATCH,G\nprofile:\n  store-selected: true\n`; s.yml(Y(''));
		let r = await s.cgi('split_set', { site: { d: 'foo.com', t: 'G' } }); ok('Nikki：立马生效，排在你自己写的后面', r.result?.restart === false && s.rd(s.YML) === Y("  - 'DOMAIN-SUFFIX,foo.com,G'\n"), err(r) + s.rd(s.YML));
		r = await s.cgi('split_set', { site: { d: 'foo.com', t: T } }); ok('……换节点', r.result?.restart === false && s.rd(s.YML) === Y(`  - 'DOMAIN-SUFFIX,foo.com,${T}'\n`), s.rd(s.YML));
		const b = s.rd(s.YML); r = await s.cgi('split_set', { site: { d: 'bar.com', t: 'G' } }, { CMCP_SP_AGE: '10' }); ok('……看不准的时候提示重启', r.result?.restart === true && s.rd(s.YML) === b);
		r = await s.cgi('split_set', { site: { d: 'baz.com', t: 'G' } }); ok('……再改一次：两次改的一起生效，提示去掉', r.result?.restart === false && !r.result.pending && s.rules().filter((l) => /(foo|bar|baz)\.com/.test(l)).length === 3 && s.rules().length === 6, s.rd(s.YML));
		for (const d of ['foo.com', 'bar.com', 'baz.com']) r = await s.cgi('split_set', { site: { d, t: '' } }); ok('……全去掉：回到原来的样子', r.result?.restart === false && s.rd(s.YML) === Y(''), s.rd(s.YML)); ok('……一次都没重启', !RT.test(s.rd(s.RUN)));
		fs.writeFileSync(s.YML, Y('').replace('1.2.3.0', '1.2.4.0')); fs.utimesSync(s.YML, 1e9, 1e9); r = await s.cgi('split_set', { site: { d: 'foo.com', t: 'G' } }); ok('……跑着的跟设置对不上：不动，提示重启', r.result?.restart === true);
	}
	{ // 别的插件 照旧要重启
		const s = env('homeproxy'); s.yml(OC()); const r = await s.cgi('split_get'); ok('PassWall、HomeProxy 这些没有这个接口：读得到、不碰', s.put() === '' && !r.raw);
	}
	const MH = process.env.MIHOMO;
	if (MH) { // 真的内核
		const port = 21000 + Math.floor(Math.random() * 3000), ctl = port + 1, dns = port + 2, seen = {}, srv = [];
		const node = (n) => new Promise((z) => { const p = http.createServer((q, w) => { (seen[n] ??= []).push(q.headers.host); w.end(n); }); p.on('connect', (q, c) => { c.on('error', () => {}); c.write('HTTP/1.1 200 OK\r\n\r\n'); c.once('data', () => c.end(`HTTP/1.1 200 OK\r\nContent-Length: ${Buffer.byteLength(n)}\r\nConnection: close\r\n\r\n${n}`)); }); p.listen(0, '127.0.0.1', () => { srv.push(p); z(p.address().port); }); });
		const N = [T, H, J, '台湾 02'], P = []; for (const n of N) P.push(await node(n));
		const s = env('openclash', 'http://127.0.0.1:' + ctl); fs.writeFileSync(s.CUS, 'rules:\n');
		const tun = fs.existsSync('/dev/net/tun') && process.getuid() === 0, ifx = () => { try { return fs.readFileSync('/sys/class/net/cmcphot0/ifindex', 'utf8').trim(); } catch (e) { return '-'; } };
		s.yml(`mixed-port: ${port}\nmode: rule\nlog-level: warning\nexternal-controller: 127.0.0.1:${ctl}\nsecret: s3\ndns:\n  enable: true\n  listen: 127.0.0.1:${dns}\n  enhanced-mode: fake-ip\n  fake-ip-range: 198.18.0.1/16\n  nameserver:\n  - 127.0.0.1:1\n${tun ? 'tun:\n  enable: true\n  stack: system\n  device: cmcphot0\n  auto-route: false\n  auto-detect-interface: false\n' : ''}proxies:\n` + N.map((n, i) => `- name: ${JSON.stringify(n)}\n  type: http\n  server: 127.0.0.1\n  port: ${P[i]}\n`).join('') + `proxy-groups:\n- name: G\n  type: select\n  proxies:\n${N.map((n) => '  - ' + JSON.stringify(n) + '\n').join('')}- name: 选\n  type: select\n  proxies:\n  - DIRECT\n  - G\nrules:\n- IP-CIDR,127.0.0.1/32,DIRECT\n` + [...Array(4000).keys()].map((i) => `- DOMAIN-SUFFIX,x${i}.example,G\n`).join('') + '- MATCH,G\n');
		const core = spawn(MH, ['-d', s.E + '/core', '-f', s.YML], { stdio: ['ignore', fs.openSync(s.E + '/core.log', 'w'), 'inherit'] }); await wait(2500);
		const api = (m, p, b) => new Promise((z, j) => { const q = http.request({ host: '127.0.0.1', port: ctl, path: encodeURI(p), method: m, headers: { Authorization: 'Bearer s3' } }, (w) => { let d = ''; w.on('data', (x) => (d += x)); w.on('end', () => z(d ? JSON.parse(d) : null)); }); q.on('error', j); q.end(b ? JSON.stringify(b) : undefined); });
		const get = (h) => new Promise((z) => { const q = http.request({ host: '127.0.0.1', port, path: `http://${h}/`, headers: { host: h }, agent: false }, (w) => { let d = ''; w.on('data', (x) => (d += x)); w.on('end', () => z(d)); }); q.on('error', (e) => z('ERR ' + e.code)); q.setTimeout(4000, () => q.destroy()); q.end(); });
		const fip = (h) => new Promise((z) => { const u = dgram.createSocket('udp4'); u.on('message', (m) => { u.close(); z([...m.subarray(-4)].join('.')); }); const q = Buffer.concat([Buffer.from([1, 2, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...h.split('.').map((x) => Buffer.concat([Buffer.from([x.length]), Buffer.from(x)])), Buffer.from([0, 0, 1, 0, 1])]); u.send(q, dns, '127.0.0.1'); setTimeout(() => z('超时'), 2000); });
		await api('PUT', '/proxies/G', { name: J }); await api('PATCH', '/configs', { mode: 'global' }); await api('PATCH', '/configs', { mode: 'rule' });
		ok('真内核 起来了，没设分流走 G 里选的', (await get('claude.ai')) === J, s.rd(s.E + '/core.log').slice(-400));
		const f0 = await fip('keep.test'), i0 = ifx(); let fails = 0, n = 0, stop = false, got = 0, cut = false;
		const slow = http.createServer((q, w) => { const t = setInterval(() => w.write('x'), 20); q.on('close', () => clearInterval(t)); w.write('x'); }); await new Promise((z) => slow.listen(0, '127.0.0.1', z)); srv.push(slow);
		await api('PUT', '/proxies/G', { name: J }); const lq = http.request({ host: '127.0.0.1', port, path: `http://127.0.0.1:${slow.address().port}/`, headers: { host: '127.0.0.1:' + slow.address().port }, agent: false }, (w) => { w.on('data', () => got++); w.on('end', () => (cut = !stop)); w.on('error', () => (cut = !stop)); }); lq.on('error', () => (cut = !stop)); lq.end();
		const t0 = Date.now(), gap = []; const loop = async () => { while (!stop) { const x = await get('x1.example'); n++; if (x.startsWith('ERR') || !x) { fails++; const a = Date.now(); if (!gap.length || a - gap[gap.length - 1][1] > 150) gap.push([a, a]); else gap[gap.length - 1][1] = a; } await wait(3); } }; const L = [...Array(8).keys()].map(loop);
		let r = await s.cgi('split_set', { app: { id: 'claude', t: T } }); const cost = Date.now() - t0;
		ok('真内核 选单个节点，马上走那个节点，不用重启', r.result?.restart === false && !r.result.pending && (await get('claude.ai')) === T && (await get('other.com')) === J, err(r) + s.rd(s.E + '/hotbad') + (await get('claude.ai')));
		r = await s.cgi('split_set', { site: { d: 'foo.com', t: H } }); ok('真内核 网站选名字带冒号井号的节点', r.result?.restart === false && (await get('www.foo.com')) === H, err(r) + s.rd(s.E + '/hotbad'));
		r = await s.cgi('split_set', { site: { d: 'foo.com', t: J } }); ok('真内核 换一个', r.result?.restart === false && (await get('www.foo.com')) === J);
		r = await s.cgi('split_set', { site: { d: 'foo.com', t: H } }); ok('真内核 换回来', r.result?.restart === false && (await get('www.foo.com')) === H);
		r = await s.cgi('split_set', { app: { id: 'google', t: 'G' } }); r = await s.cgi('split_set', { app: { id: 'gemini', t: '台湾 02' } }); ok('真内核 范围小的优先', r.result?.restart === false && (await get('gemini.google.com')) === '台湾 02' && (await get('www.google.com')) === J);
		await s.cgi('split_check'); await s.cgi('split_check'); ok('真内核 每分钟检查不出事', !s.js().pending && s.nt() === '' && (await get('claude.ai')) === T, s.nt());
		await api('PATCH', '/configs', { mode: 'global' }); await api('PUT', '/proxies/GLOBAL', { name: '台湾 02' }); r = await s.cgi('split_set', { app: { id: 'netflix', t: T } }); r = await s.cgi('split_set', { site: { d: 'new.com', t: '选' } }); const c = await api('GET', '/configs'); ok('真内核 临时切到全局的，读完还是全局', c.mode === 'global' && r.result?.restart === false && (await get('claude.ai')) === '台湾 02'); await api('PATCH', '/configs', { mode: 'rule' });
		ok('真内核 没开「记住选择的节点」，读完选择的节点没变', (await api('GET', '/proxies/G')).now === J);
		r = await s.cgi('split_set', { app: { id: 'claude', t: '' } }); ok('真内核 改回跟随全局，马上生效', r.result?.restart === false && (await get('claude.ai')) === J);
		{ // 一直连着的旧连接：改完马上断掉重连，别的不动
			const agent = new http.Agent({ keepAlive: true, maxSockets: 1 }), hold = (h) => new Promise((z) => { const q = http.request({ host: '127.0.0.1', port, path: `http://${h}/hold`, headers: { host: h }, agent }, (w) => { w.on('data', () => {}); z({ dead: false, w }); }); q.on('error', () => z(null)); q.end(); });
			const conns = async (h) => ((await api('GET', '/connections')).connections || []).filter((x) => x.metadata.host === h).map((x) => x.chains[x.chains.length - 1]);
			const cn = (h) => { const c = net.connect(port, '127.0.0.1'); c.on('error', () => {}); c.write(`CONNECT ${h}:80 HTTP/1.1\r\nHost: ${h}:80\r\n\r\n`); const o = { c, dead: false }; c.on('close', () => (o.dead = true)); c.resume(); return o; };
			const a = cn('robinfrontend-pa.googleapis.com'), b = cn('other.example'); await wait(500); const b0 = await conns('robinfrontend-pa.googleapis.com');
			r = await s.cgi('split_set', { app: { id: 'gemini', t: H } }); await wait(300); ok('真内核 Gemini 一直连着的旧连接改完马上断掉，别的不动', b0.length === 1 && b0[0] !== H && a.dead && !b.dead && (await conns('robinfrontend-pa.googleapis.com')).length === 0, JSON.stringify([b0, a.dead, b.dead, err(r)])); a.c.destroy(); b.c.destroy();
		}
		stop = true; await Promise.all(L); const mx = Math.max(0, ...gap.map((g) => g[1] - g[0])); ok('真内核 重新读的那一下（不到 0.2 秒）新开的连接会被拒，别的时候都不会', mx < 200 && gap.length <= 12 && n > 200, JSON.stringify(gap.map((g) => g[1] - g[0])) + ' ' + fails + '/' + n);
		ok('真内核 一直在传的那条没断', !cut && got > 100, String(got)); ok('真内核 假 IP 没变、TUN 网卡没重建', (await fip('keep.test')) === f0 && ifx() === i0, f0 + ' ' + i0 + ' ' + ifx());
		ok('真内核 一次都没重启', s.rd(s.RUN) === '');
		// 内核崩了重新拉起来：读的是改过的那份
		core.kill('SIGKILL'); await wait(300); const c2 = spawn(MH, ['-d', s.E + '/core', '-f', s.YML], { stdio: 'ignore' }); await wait(2500); ok('真内核 崩了重新拉起来，分流还在', (await get('www.foo.com')) === H && (await get('gemini.google.com')) === H); c2.kill('SIGKILL');
		for (const p of srv) p.close(); console.log('从点到生效 ' + cost + ' 毫秒；新连接 ' + n + ' 次，每次重新读被拒的时间（毫秒）' + gap.map((g) => g[1] - g[0]).join('、') + '；TUN ' + (tun ? i0 : '这台机器没有'));
	} else console.log('没有设置 MIHOMO，真内核那部分跳过');
} catch (e) { results.push(['出错 ' + e.stack, false]); }
for (const d of DIRS) fs.rmSync(d, { recursive: true, force: true });
let bad = 0; for (const [n, c, note] of results) { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 1500))); }
console.log(results.length - bad + '/' + results.length + ' 通过'); process.exit(bad ? 1 : 0);
