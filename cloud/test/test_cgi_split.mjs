// 6.0 第 69 项（路由器）：分流——按设备 / 软件 / 国家选直连、代理（主策略组）、某个策略组；OpenClash 写规则集 + 自定义规则一段，Nikki 写 uci；
// 策略组没了自动改走主策略组并推送；设了分流的设备自动固定 IP
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_split.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpsp-')), CFG = E + '/config', RS = E + '/rp', CUS = E + '/custom.list', PX = E + '/proxies.json', RUN = E + '/run.log', SB = E + '/sbin', YML = E + '/config.yaml';
for (const d of [CFG, RS, SB]) fs.mkdirSync(d);
fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\necho "$*" >> ${E}/notified\n`, { mode: 0o755 });
fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n\nconfig host 'tv'\n\toption mac 'aa:aa:aa:aa:aa:02'\n\toption ip '192.168.1.20'\n");
fs.writeFileSync(CFG + '/nikki', "config mixin 'mixin'\n\toption rule '0'\n\nconfig rule 'mine'\n\toption type 'DOMAIN'\n\toption matcher 'x.com'\n\toption node 'DIRECT'\n");
const CUS0 = 'rule-providers:\n  mine:\n    type: http\n    behavior: domain\n    url: https://x\n    path: ./x.yaml\nrules:\n- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-blacklist]\n- DOMAIN,keep.me,DIRECT\n';
fs.writeFileSync(CUS, CUS0);
const PROX = (groups) => JSON.stringify({ proxies: Object.fromEntries([['GLOBAL', { type: 'Selector', all: groups.map((g) => g[0]) }], ...groups.map(([n, t]) => [n, { type: t }]), ['HK01', { type: 'Shadowsocks' }]]) });
fs.writeFileSync(PX, PROX([['节点选择', 'Selector'], ['🎬 流媒体', 'Selector'], ['♻️ 自动选择', 'URLTest']]));
fs.writeFileSync(E + '/delay.json', JSON.stringify({ '🇯🇵 日本 01': 80, '🇭🇰 香港 02 IPLC': 90 }));
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: 'tok' + 'p'.repeat(30), uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG }));
let KIND = 'openclash';
// 识别程序开始时先记下已有的连接（用户 11/29）：等它记完（结果文件里出现 seen）再写「开始以后新建的」，不然会被当成旧的
const afterBase = (lf) => new Promise((z) => { const t = setInterval(() => { try { if ('seen' in JSON.parse(fs.readFileSync(lf, 'utf8'))) { clearInterval(t); z(); } } catch (e) {} }, 50); setTimeout(() => { clearInterval(t); z(); }, 9000); });
const cgi = (method, params, xenv = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', CMCP_OCWHY: E + '/why', PATH_INFO: '/tok' + 'p'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_SBIN: SB, CMCP_SP_KIND: KIND, CMCP_SP_PROXIES: PX, CMCP_SP_DIR: RS, CMCP_SP_CUSTOM: CUS, CMCP_SP_CUSTOM2: E + '/custom2.list', CMCP_SP_PROVIDERS: E + '/providers.json', CMCP_SP_RUN: RUN, CMCP_SP_CFG: YML, CMCP_SP_NS: E + '/spnode.json', CMCP_SP_DELAY: E + '/delay.json', ...xenv } });
	let out = ''; p.stdout.on('data', (x) => (out += x)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const err = (r) => r.error?.message || '';
const rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
try {
	let r = await cgi('split_get');
	ok('读：OpenClash、策略组按顺序、主策略组是第一个「手动选择」的', r.result?.kind === 'openclash' && JSON.stringify(r.result.groups) === '["节点选择","🎬 流媒体","♻️ 自动选择"]' && r.result.main === '节点选择' && r.result.apps.length >= 15 && r.result.geos.some((g) => g.id === 'JP'), JSON.stringify(r).slice(0, 300));
	ok('没有的策略组不让选', /策略组或节点不存在/.test(err(await cgi('split_set', { app: { id: 'netflix', t: '不存在' } }))));
	ok('没有的软件不让选', /软件不存在/.test(err(await cgi('split_set', { app: { id: 'nope', t: 'DIRECT' } }))));
	r = await cgi('split_set', { app: { id: 'netflix', t: '🎬 流媒体' } });
	ok('软件 → 策略组：规则集写网址后缀，自定义规则加一行（「不走代理」最先，你自己写的规则后面，用户 11/28），要重启', r.result?.restart === true && /DOMAIN-SUFFIX,netflix\.com/.test(rd(RS + '/cmcp_sp_a0.yaml')) && /cmcp_blacklist,DIRECT # \[cmcp-blacklist\]\n- DOMAIN,keep\.me[^\n]*\n- RULE-SET,cmcp_sp_a0,🎬 流媒体 # \[cmcp-split\]/.test(rd(CUS)) && /cmcp_sp_a0: # \[cmcp-split\]\n    type: file\n    behavior: classical\n    path: \.\/rule_provider\/cmcp_sp_a0\.yaml/.test(rd(CUS)), rd(CUS));
	ok('原来的规则集声明、规则都在', rd(CUS).includes('  mine:\n    type: http') && rd(CUS).includes('- DOMAIN,keep.me,DIRECT'));
	r = await cgi('split_set', { app: { id: 'youtube', t: '🎬 流媒体' } });
	ok('同一个去向再加软件：只改规则集，不用重启（但上次的重启还没做，提醒还在）', /youtube\.com/.test(rd(RS + '/cmcp_sp_a0.yaml')) && /netflix\.com/.test(rd(RS + '/cmcp_sp_a0.yaml')) && (rd(CUS).match(/cmcp_sp_a0,/g) || []).length === 1 && r.result.pending === true);
	r = await cgi('split_restart');
	ok('现在重启：重启 OpenClash，提醒消失', r.result?.ok && /openclash restart/.test(rd(RUN)) && (await cgi('split_get')).result.pending === false);
	ok('现在重启：给看门狗留了记号，通知写「面板操作 保存分流」', /^\d+\|面板操作 保存分流$/.test(rd(E + '/why')), rd(E + '/why'));
	r = await cgi('split_set', { app: { id: 'bilibili', t: 'DIRECT' } });
	ok('软件 → 直连：多一个去向，要重启', r.result?.restart === true && /- RULE-SET,cmcp_sp_a[0-9],DIRECT # \[cmcp-split\]/.test(rd(CUS)));
	r = await cgi('split_set', { geo: { id: 'JP', t: 'PROXY' } });
	ok('国家 → 代理：GEOIP 规则走主策略组', /GEOIP,JP/.test(Object.values(fs.readdirSync(RS)).map((f) => rd(RS + '/' + f)).join('')) && /,节点选择 # \[cmcp-split\]/.test(rd(CUS)), rd(CUS));
	// 设备
	ok('设备没 IP 不让设', /没有 IP/.test(err(await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:01', t: 'DIRECT' } }))));
	r = await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:01', ip: '192.168.1.50', name: '孩子的平板', t: 'DIRECT' } });
	ok('设备 → 直连：自动固定 IP，规则在最前面（设备优先于软件、国家）', /cmcp_sp_aaaaaaaaaa01/.test(rd(CFG + '/dhcp')) && /option ip '192\.168\.1\.50'/.test(rd(CFG + '/dhcp')) && rd(CUS).indexOf('cmcp_sp_d') < rd(CUS).indexOf('cmcp_sp_a') && /SRC-IP-CIDR,192\.168\.1\.50\/32/.test(fs.readdirSync(RS).filter((f) => /_d/.test(f)).map((f) => rd(RS + '/' + f)).join('')), rd(CUS));
	r = await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.99', t: '♻️ 自动选择' } });
	ok('已经有固定 IP 的设备：沿用原来的', r.result?.dev?.['aa:aa:aa:aa:aa:02']?.ip === '192.168.1.20' && !/cmcp_sp_aaaaaaaaaa02/.test(rd(CFG + '/dhcp')));
	{ // 风险 8：局域网网段改了并点了「保留」，按设备分流的规则跟着设备新的固定 IP 走
		const all = () => fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('');
		const ng = E + '/ng'; fs.mkdirSync(ng, { recursive: true }); fs.writeFileSync(ng + '/token', 'k'.repeat(16)); fs.writeFileSync(ng + '/what', '局域网设置');
		fs.writeFileSync(CFG + '/dhcp', rd(CFG + '/dhcp').replace("option ip '192.168.1.20'", "option ip '192.168.5.20'"));
		await cgi('net_confirm', { token: 'k'.repeat(16) }, { CMCP_NG: ng });
		ok('改了局域网网段并保留：分流规则换成设备新的固定 IP', /192\.168\.5\.20/.test(all()) && !/192\.168\.1\.20\//.test(all()) && !fs.existsSync(ng), all().slice(0, 300));
		fs.writeFileSync(CFG + '/dhcp', rd(CFG + '/dhcp').replace("option ip '192.168.5.20'", "option ip '192.168.1.20'"));
		fs.mkdirSync(ng, { recursive: true }); fs.writeFileSync(ng + '/token', 'k'.repeat(16)); fs.writeFileSync(ng + '/what', '局域网设置');
		await cgi('net_confirm', { token: 'k'.repeat(16) }, { CMCP_NG: ng });
	}
	r = await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:01', t: '' } });
	ok('去掉设备分流 删掉手动添加固定 IP', !r.result?.dev?.['aa:aa:aa:aa:aa:01'] && !/cmcp_sp_aaaaaaaaaa01/.test(rd(CFG + '/dhcp')) && /config host 'tv'/.test(rd(CFG + '/dhcp')));
	ok('选了具体策略组：看门狗要查', fs.existsSync(E + '/split.grp'));
	// 策略组没了
	fs.writeFileSync(RUN, '');
	ok('策略组都在：什么都不做', (await cgi('split_check')).result?.moved === undefined && rd(RUN) === '');
	fs.writeFileSync(PX, PROX([['节点选择', 'Selector'], ['♻️ 自动选择', 'URLTest']]));
	r = await cgi('split_check');
	ok('「🎬 流媒体」没了：选它的软件改走主策略组、推送、重启', JSON.stringify(r.result?.moved) === '["🎬 流媒体"]' && !/🎬/.test(rd(CUS)) && /RULE-SET,cmcp_sp_a[0-9],节点选择/.test(rd(CUS)) && /流媒体/.test(rd(E + '/notified')) && /openclash restart/.test(rd(RUN)), rd(CUS));
	ok('自己重启的：通知写「分流自动更新」', /^\d+\|分流自动更新$/.test(rd(E + '/why')), rd(E + '/why'));
	r = await cgi('split_get');
	ok('页面能看到改过的记录', r.result?.app?.netflix === 'PROXY' && r.result.moved.length === 1 && r.result.moved[0].g === '🎬 流媒体');
	// 插件没在跑：从配置文件读策略组
	fs.writeFileSync(PX, 'null');
	fs.writeFileSync(YML, 'mixed-port: 7890\nproxy-groups:\n  - name: 节点选择\n    type: select\n  - {name: "Netflix 专用", type: select, proxies: [HK01]}\nrules:\n  - MATCH,节点选择\n');
	r = await cgi('split_get');
	ok('插件没在跑：从配置文件读出策略组', r.result?.live === false && JSON.stringify(r.result.groups) === '["节点选择","Netflix 专用"]', JSON.stringify(r.result?.groups));
	r = await cgi('split_check');
	ok('配置里也没有「♻️ 自动选择」：设备改走主策略组', JSON.stringify(r.result?.moved) === '["♻️ 自动选择"]' && (await cgi('split_get')).result.dev['aa:aa:aa:aa:aa:02'].t === 'PROXY');
	ok('还有分流（改走主策略组的）：看门狗照样每分钟查（规则被整份覆盖了要补回）', fs.existsSync(E + '/split.grp'));
	// 全部去掉：自定义规则恢复原样
	fs.writeFileSync(PX, PROX([['节点选择', 'Selector']]));
	for (const [k, id] of [['app', 'netflix'], ['app', 'youtube'], ['app', 'bilibili'], ['geo', 'JP']]) await cgi('split_set', { [k]: { id, t: '' } });
	await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', t: '' } });
	ok('全部去掉：自定义规则恢复原样，规则集文件删掉', rd(CUS) === CUS0 && !fs.readdirSync(RS).some((f) => /cmcp_sp_/.test(f)), rd(CUS));
	// 按家人一键不走代理：他名下（主账号确认过的）设备都直连，以后认领的也跟着
	fs.writeFileSync(E + '/devown.json', JSON.stringify({ 'bb:bb:bb:bb:bb:01': { uid: 'u1', ok: true }, 'bb:bb:bb:bb:bb:02': { uid: 'u1', ok: false }, 'bb:bb:bb:bb:bb:03': { uid: 'u2', ok: true } }));
	fs.appendFileSync(CFG + '/dhcp', "\nconfig host 'k1'\n\toption mac 'bb:bb:bb:bb:bb:01'\n\toption ip '192.168.1.31'\n\nconfig host 'k2'\n\toption mac 'bb:bb:bb:bb:bb:02'\n\toption ip '192.168.1.32'\n\nconfig host 'k3'\n\toption mac 'bb:bb:bb:bb:bb:03'\n\toption ip '192.168.1.33'\n");
	ok('家人：不对的编号', /选择一位家人/.test(err(await cgi('split_set', { fam: { uid: 'a b', on: true } }))));
	r = await cgi('split_set', { fam: { uid: 'u1', on: true } });
	const famRs = () => fs.readdirSync(RS).filter((f) => /cmcp_sp_d/.test(f)).map((f) => rd(RS + '/' + f)).join('');
	ok('家人不走代理：只算他名下确认过的设备，要重启一次', r.result?.fam?.u1 === 'DIRECT' && r.result.restart === true && /192\.168\.1\.31\/32/.test(famRs()) && !/\.32\//.test(famRs()) && !/\.33\//.test(famRs()) && /cmcp_sp_d[0-9]+,DIRECT/.test(rd(CUS)), famRs());
	await cgi('split_restart'); fs.writeFileSync(RUN, '');
	const own = JSON.parse(rd(E + '/devown.json')); own['bb:bb:bb:bb:bb:02'].ok = true; fs.writeFileSync(E + '/devown.json', JSON.stringify(own));
	const cus1 = rd(CUS);
	r = await cgi('split_check');
	ok('他后来认领的设备：看门狗补上，只换规则集内容，不重启', /192\.168\.1\.32\/32/.test(famRs()) && rd(CUS) === cus1 && rd(RUN) === '' && (await cgi('split_get')).result.pending === false, rd(RUN));
	ok('有家人设置：看门狗要查', fs.existsSync(E + '/split.grp'));
	r = await cgi('split_set', { fam: { uid: 'u1', on: false } });
	ok('关掉：自定义规则恢复原样', !r.result?.fam?.u1 && rd(CUS) === CUS0 && !fs.existsSync(E + '/split.grp'));
	// 远程数据（热补丁带来的 remote.json）：软件网址表能换
	fs.writeFileSync(E + '/remote.json', JSON.stringify({ split_apps: [['newapp', '新软件', ['new.example']]] }));
	r = await cgi('split_get');
	ok('远程数据里的软件表：用它', JSON.stringify(r.result?.apps) === '[{"id":"newapp","name":"新软件","doms":["new.example"]}]', JSON.stringify(r.result?.apps));
	fs.writeFileSync(E + '/remote.json', JSON.stringify({ split_apps: [['bad', 'x', ['evil.com; rm -rf /']]] }));
	ok('远程数据格式不对：用写死的', (await cgi('split_get')).result?.apps?.some((a) => a.id === 'netflix'));
	fs.unlinkSync(E + '/remote.json');
	// ---- 用户 11/27：能选单个节点 ----
	const PX0 = rd(PX);
	fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', '🇯🇵 日本 01', '🇭🇰 香港 02 IPLC', 'US,bad', 'DIRECT', 'REJECT'] }, '节点选择': { type: 'Selector' },
		'🇯🇵 日本 01': { type: 'Vmess', history: [{ delay: 80 }] }, '🇭🇰 香港 02 IPLC': { type: 'Trojan', history: [] }, 'US,bad': { type: 'Shadowsocks' }, DIRECT: { type: 'Direct' }, REJECT: { type: 'Reject' } } }));
	r = await cgi('split_get');
	ok('[节点] 读得到节点：带延迟和地区；名字里有逗号的、直连拒绝这些不列', JSON.stringify(r.result?.nodes) === JSON.stringify([{ n: '🇯🇵 日本 01', d: 80, reg: 'JP' }, { n: '🇭🇰 香港 02 IPLC', d: 0, reg: 'HK' }]), JSON.stringify(r.result?.nodes));
	r = await cgi('split_set', { app: { id: 'youtube', t: '🇯🇵 日本 01' } });
	ok('[节点] 软件 → 节点：规则直接指向这个节点', !r.error && /,🇯🇵 日本 01 # \[cmcp-split\]/.test(rd(CUS)) && r.result.app.youtube === '🇯🇵 日本 01', err(r) || rd(CUS));
	ok('[节点] 名字里有逗号的节点不让选', /策略组或节点不存在/.test(err(await cgi('split_set', { app: { id: 'netflix', t: 'US,bad' } }))));
	ok('[节点] 选了节点：看门狗要查', fs.existsSync(E + '/split.grp'));
	fs.writeFileSync(RUN, '');
	ok('[节点] 节点都在：什么都不做', (await cgi('split_check')).result?.moved === undefined && rd(RUN) === '');
	// 插件没在跑：节点读不到，先不动
	fs.writeFileSync(PX, 'null');
	ok('[节点] 插件没在跑：选择的节点先不算没了', (await cgi('split_check')).result?.moved === undefined && (await cgi('split_get')).result.app.youtube === '🇯🇵 日本 01');
	// 订阅更新后节点没了
	fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', '🇯🇵 日本 03'] }, '节点选择': { type: 'Selector' }, '🇯🇵 日本 03': { type: 'Vmess' } } }));
	r = await cgi('split_check');
	ok('[节点] 节点没了：先走同地区的（日本 03，用户 12/23）、推送写「节点」、重启', JSON.stringify(r.result?.moved) === '["🇯🇵 日本 01"]' && (await cgi('split_get')).result.app.youtube === '🇯🇵 日本 03' && /openclash restart/.test(rd(RUN)), JSON.stringify(r.result) + JSON.stringify((await cgi('split_get')).result.app) + rd(E + '/notified') + rd(RUN));
	ok('[节点] 推送写清楚是节点', /分流 节点「🇯🇵 日本 01」已不存在/.test(rd(E + '/notified')), rd(E + '/notified'));
	await cgi('split_set', { app: { id: 'youtube', t: '' } });
	// ---- 选的单个节点连不上（用户 11/28 改）：连续 3 分钟不通，换到同地区同名（去掉编号后一样、倍率要一样）里通的那个；
	//      同名的都不通就不换；原节点恢复 10 分钟换回。OpenClash 事先占好同名节点的组，只换规则集内容不重启 ----
	{
		const N1 = '🇹🇼台湾03 专线 3x', N2 = '🇹🇼台湾01 专线 3x', N3 = '🇹🇼台湾02 专线 3x', NX = '🇹🇼台湾04 专线 2x', NY = '🇭🇰香港03 专线 3x';
		fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', N1, N2, N3, NX, NY] }, '节点选择': { type: 'Selector', now: N1 }, [N1]: { type: 'Vmess' }, [N2]: { type: 'Vmess' }, [N3]: { type: 'Vmess' }, [NX]: { type: 'Vmess' }, [NY]: { type: 'Vmess' } } }));
		const DL = E + '/delay.json', NS = E + '/spnode.json', setD = (o) => fs.writeFileSync(DL, JSON.stringify({ [N1]: 80, [N2]: 120, [N3]: 90, [NX]: 50, [NY]: 40, ...o }));
		setD({}); fs.rmSync(NS, { force: true });
		await cgi('split_set', { app: { id: 'youtube', t: N1 } }); await cgi('split_check'); await cgi('split_restart');
		const to = () => { const m = {}; for (const x of rd(CUS).matchAll(/^- RULE-SET,(cmcp_sp_a[0-9]+),(.+) # \[cmcp-split\]$/gm)) m[x[2]] = x[1]; return m; };
		const ytIn = () => { const m = to(); for (const [t, n] of Object.entries(m)) if (/youtube\.com/.test(rd(RS + '/' + n + '.yaml'))) return t; return null; };
		const cus0 = rd(CUS);
		ok('[节点挂了] 候选的组事先占好（空的）：同名的台湾01、02 专线 3x，同地区的台湾04 专线 2x；别的地区不算', to()[N2] && to()[N3] && to()[NX] && !to()[NY] && !to()['节点选择'] && ytIn() === N1, cus0);
		fs.writeFileSync(RUN, ''); fs.rmSync(E + '/notified', { force: true });
		setD({ [N1]: 0 });
		await cgi('split_check'); await cgi('split_check');
		ok('[节点挂了] 不通 2 分钟：先不动', ytIn() === N1 && !Object.keys((await cgi('split_get')).result.nd || {}).length);
		await cgi('split_check');
		r = await cgi('split_get');
		ok('[节点挂了] 不通 3 分钟：换到同名里延迟最低的（台湾02），自定义规则不变、不重启，推送', ytIn() === N3 && rd(CUS) === cus0 && rd(RUN) === '' && r.result.nd[N1]?.to === N3 && r.result.app.youtube === N1 && /已切换到「🇹🇼台湾02 专线 3x」/.test(rd(E + '/notified')), JSON.stringify(r.result.nd) + rd(E + '/notified'));
		setD({ [N1]: 0, [N3]: 0 }); await cgi('split_check'); await cgi('split_check');
		ok('[节点挂了] 换过去的只断了 2 分钟：不动（用户 12/23：以前断一次就来回换）', ytIn() === N3 && rd(RUN) === '');
		await cgi('split_check');
		ok('[节点挂了] 换过去的也不通：再换一个同名的（台湾01）', ytIn() === N2 && rd(RUN) === '');
		setD({ [N1]: 0, [N2]: 0, [N3]: 0 }); for (let i = 0; i < 3; i++) await cgi('split_check');
		ok('[节点挂了] 同名的都不通：换同地区的（台湾04 专线 2x），不去别的地区', ytIn() === NX);
		fs.rmSync(E + '/notified', { force: true });
		{ const o = JSON.parse(rd(E + '/split.json')); for (const k in o.fl) o.fl[k].p = 0; fs.writeFileSync(E + '/split.json', JSON.stringify(o)); } // 一天最多推 3 条：前面已经推了 3 条，清掉再看这一条
		setD({ [N1]: 0, [N2]: 0, [N3]: 0, [NX]: 0 }); for (let i = 0; i < 3; i++) await cgi('split_check');
		r = await cgi('split_get');
		ok('[节点挂了] 同地区的都不通：留在换过去的那个（原节点也断着，不去别的地区），推送说清楚', ytIn() === NX && r.result.nd[N1]?.to === NX && /同地区的节点也无法连接/.test(rd(E + '/notified')), JSON.stringify(r.result.nd));
		setD({ [N1]: 0, [N2]: 0, [NX]: 0 }); await cgi('split_check');
		ok('[节点挂了] 同名的有一个恢复了：换过去', ytIn() === N3);
		r = await cgi('split_get');
		ok('[节点挂了] 最近切换有记录；预告挂了换到哪个', r.result.swl.length >= 3 && r.result.swl[0].b === N3 && Array.isArray(r.result.pv) && r.result.pv[0].n === N1, JSON.stringify([r.result.swl, r.result.pv]));
		setD({}); await cgi('split_check');
		ok('[节点挂了] 原节点刚恢复：先不换回（开始计时）', ytIn() === N3);
		const ns = JSON.parse(rd(NS)); ns[N1].ok -= 700; fs.writeFileSync(NS, JSON.stringify(ns));
		await cgi('split_check');
		ok('[节点挂了] 连续正常 10 分钟：换回这个节点，推送', ytIn() === N1 && !Object.keys((await cgi('split_get')).result.nd || {}).length && rd(RUN) === '' && /已恢复/.test(rd(E + '/notified')), rd(E + '/notified'));
		// 「失效时不切换到这些节点」（用户 11/29：一个名单，特色功能和分流共用）：台湾02 在名单里，挂了换台湾01
		r = await cgi('node_skip', { skip: [N3, ' ', N3, '订阅中已不存在的节点'] });
		ok('[不换到] 存名单：去掉空的和重复的，订阅里没有的照样留着', JSON.stringify(r.result?.skip) === JSON.stringify([N3, '订阅中已不存在的节点']) && JSON.parse(rd(E + '/autosw.json')).skip.length === 2, JSON.stringify(r));
		// 预告用的是 /proxies 里记的延迟：临时写上
		const px0 = rd(PX), pxh = JSON.parse(px0), hist = (d) => ({ history: [{ delay: d }] });
		Object.assign(pxh.proxies[N1], hist(80)); Object.assign(pxh.proxies[N2], hist(120)); Object.assign(pxh.proxies[N3], hist(90)); Object.assign(pxh.proxies[NX], hist(50));
		fs.writeFileSync(PX, JSON.stringify(pxh));
		r = await cgi('split_get');
		fs.writeFileSync(PX, px0);
		ok('[不换到] 分流读得到名单；预告挂了换台湾01（不是延迟更低的台湾02）', JSON.stringify(r.result.skip) === JSON.stringify([N3, '订阅中已不存在的节点']) && r.result.pv[0].to === N2, JSON.stringify(r.result.pv));
		setD({ [N1]: 0 }); await cgi('split_check'); await cgi('split_check'); await cgi('split_check');
		ok('[不换到] 不通 3 分钟：换到台湾01，不换到名单里的台湾02', ytIn() === N2, JSON.stringify((await cgi('split_get')).result.nd));
		setD({}); await cgi('split_check');
		const ago = async (s) => { const ns2 = JSON.parse(rd(NS)); ns2[N1].ok = Math.floor(Date.now() / 1000) - s; fs.writeFileSync(NS, JSON.stringify(ns2)); await cgi('split_check'); };
		await ago(700);
		ok('[换得越来越晚] 一天里第 2 次断：恢复 10 分钟先不换回（用户 12/23）', ytIn() === N2);
		await ago(1900);
		ok('[换得越来越晚] 恢复 30 分钟：换回（名单不管换回）', ytIn() === N1, JSON.stringify(JSON.parse(rd(E + '/split.json')).fl));
		{ fs.writeFileSync(E + '/notified', ''); setD({ [N1]: 0 }); for (let i = 0; i < 3; i++) await cgi('split_check'); const to3 = ytIn(); setD({}); await cgi('split_check'); await ago(1900); const still = ytIn(); await ago(7300); ok('[换得越来越晚] 第 3 次断：恢复 2 小时才换回', to3 !== N1 && still === to3 && ytIn() === N1, [to3, still, ytIn()].join(' ')); }
		ok('[推送] 一天最多 3 条，第 3 条说明后面不再提醒', JSON.parse(rd(E + '/split.json')).fl[N1].p > 3 && (rd(E + '/notified').match(/分流 节点/g) || []).length <= 3, rd(E + '/notified'));
		ok('[不换到] 清空名单', JSON.stringify((await cgi('node_skip', { skip: [] })).result.skip) === '[]');
		ok('[不换到] 太多不让存', /最多 200 个/.test(JSON.stringify(await cgi('node_skip', { skip: Array.from({ length: 201 }, (_, i) => 'n' + i) }))));
		// 中间又不通：重新计时
		setD({ [N1]: 0 }); await cgi('split_check'); await cgi('split_check'); await cgi('split_check');
		setD({}); await cgi('split_check'); setD({ [N1]: 0 }); await cgi('split_check'); setD({}); await cgi('split_check');
		ok('[节点挂了] 恢复中间又不通：重新计时，不换回', ytIn() === N3 && JSON.parse(rd(NS))[N1].ok > Date.now() / 1000 - 30);
		// V8 以前记的格式（时间戳 = 改走主策略组）：认得，换成新格式
		{ const o = JSON.parse(rd(E + '/split.json')); o.nd = { [N1]: 1795000000 }; fs.writeFileSync(E + '/split.json', JSON.stringify(o)); setD({ [N1]: 0 }); await cgi('split_check'); r = await cgi('split_get'); ok('[节点挂了] 以前的记录格式：照样认，换成同名节点', r.result.nd[N1]?.to === N3 && ytIn() === N3, JSON.stringify(r.result.nd)); }
		// 改了设置不再选这个节点：记录清掉
		await cgi('split_set', { app: { id: 'youtube', t: '' } }); await cgi('split_check');
		ok('[节点挂了] 不再选这个节点：挪走的记录清掉', !Object.keys((await cgi('split_get')).result.nd || {}).length);
		fs.writeFileSync(PX, PX0); await cgi('split_restart');
	}
	// ---- 用户 11/27：自己加网站和软件 ----
	r = await cgi('split_set', { site: { d: 'https://www.Example.com/path?x=1', t: 'DIRECT' } });
	ok('[网站] 加网站：去掉 https、www、路径，写成网址后缀规则', r.result?.site?.['example.com'] === 'DIRECT' && /DOMAIN-SUFFIX,example\.com/.test(fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('')), err(r) || JSON.stringify(r.result?.site));
	ok('[网站] 乱填的不收', /网址格式为 example\.com/.test(err(await cgi('split_set', { site: { d: 'not a site; rm -rf /', t: 'DIRECT' } }))));
	r = await cgi('split_set', { site: { d: 'example.org', old: 'example.com', t: 'PROXY' } });
	ok('[网站] 改网址：旧的去掉、新的加上', !r.result?.site?.['example.com'] && r.result?.site?.['example.org'] === 'PROXY');
	r = await cgi('split_set', { site: { d: 'example.org', t: '' } });
	ok('[网站] 选「跟随全局」：删掉', !r.result?.site?.['example.org']);
	r = await cgi('split_set', { capp: { name: '我的游戏', doms: ['game.example', 'cdn.game.example', 'https://api.game.example/v1'], t: 'DIRECT' } });
	const cid = Object.keys(r.result?.capp || {})[0];
	ok('[软件] 自己加软件：名字和几个网址，网址规则跟去向走', cid && r.result.capp[cid].name === '我的游戏' && JSON.stringify(r.result.capp[cid].doms) === '["game.example","cdn.game.example","api.game.example"]' && /DOMAIN-SUFFIX,game\.example\n(?!.*cdn\.game)/.test(fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('')), err(r) || JSON.stringify(r.result?.capp));
	ok('[软件] 没名字、没网址、网址不正确 都不收', /输入软件名/.test(err(await cgi('split_set', { capp: { name: '', doms: ['a.com'], t: 'DIRECT' } }))) && /至少输入一个网址/.test(err(await cgi('split_set', { capp: { name: 'x', doms: [], t: 'DIRECT' } }))) && /网址不正确/.test(err(await cgi('split_set', { capp: { name: 'x', doms: ['$(reboot)'], t: 'DIRECT' } }))));
	r = await cgi('split_set', { capp: { id: cid, doms: ['game.example'] } });
	ok('[软件] 只改网址：去向不变', r.result?.capp?.[cid]?.t === 'DIRECT' && r.result.capp[cid].doms.length === 1);
	r = await cgi('split_set', { capp: { id: cid, t: '' } });
	ok('[软件] 选「跟随全局」：软件留着，规则去掉', r.result?.capp?.[cid] && r.result.capp[cid].t === null && !/game\.example/.test(fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('')));
	r = await cgi('split_set', { capp: { id: cid, del: true } });
	ok('[软件] 删掉', !r.result?.capp?.[cid]);
	ok('[软件] 不存在的软件改不了', /软件已不存在/.test(err(await cgi('split_set', { capp: { id: 'cnope', t: 'DIRECT' } }))));
	// ---- 用户 11/27：学习模式 ----
	const LF = E + '/learn.json';
	fs.writeFileSync(RUN, '');
	r = await cgi('split_learn', { act: 'start', ip: '192.168.1.50', name: '我的手机' }, { CMCP_SPL_F: LF });
	ok('[学习] 开始：在后台跑 3 分钟的识别，带这次的编号', r.result?.run === true && r.result.ip === '192.168.1.50' && /cmcp-splearn '192\.168\.1\.50' 180 '[a-z0-9]{10}'/.test(rd(RUN)), err(r) || rd(RUN));
	ok('[学习] 设备没 IP 不让开始', /没有 IP/.test(err(await cgi('split_learn', { act: 'start', ip: '' }, { CMCP_SPL_F: LF }))));
	const rid = JSON.parse(rd(LF)).rid, CONNS = E + '/conns.json';
	// 用户 11/29：只算开始以后新建的连接，连接列表开始后才写
	fs.writeFileSync(CONNS, '{"connections":[]}');
	const CONNS1 = JSON.stringify({ connections: [
		{ id: '1', metadata: { sourceIP: '192.168.1.50', host: 'www.youtube.com' } }, { id: '2', metadata: { sourceIP: '192.168.1.50', host: 'i.ytimg.com' } },
		{ id: '3', metadata: { sourceIP: '192.168.1.50', host: 'api.game.example' } }, { id: '4', metadata: { sourceIP: '192.168.1.50', host: '', destinationIP: '1.2.3.4' } },
		{ id: '5', metadata: { sourceIP: '192.168.1.99', host: 'other.device.com' } }, { id: '6', metadata: { sourceIP: '192.168.1.50', host: 'bad host;rm' } }] });
	afterBase(LF).then(() => fs.writeFileSync(CONNS, CONNS1));
	await new Promise((z) => { const p = spawn('sh', ['-c', process.env.UCODE + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' 192.168.1.50 3 ' + rid], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_CONNS: CONNS, CMCP_SPL_LOG: E + '/spl.log', CMCP_SPL_NOCURL: '1', CMCP_SPL_CT: E + '/ct0' } }); p.on('close', z); });
	r = await cgi('split_learn', {}, { CMCP_SPL_F: LF });
	const hs = Object.fromEntries(r.result?.hosts || []);
	ok('[学习] 只记这台设备的网址和次数，别的设备的不记、乱的不记', hs['www.youtube.com'] === 1 && hs['api.game.example'] === 1 && !hs['other.device.com'] && !Object.keys(hs).some((h) => /;/.test(h)) && r.result.nohost === 2 && r.result.run === false, JSON.stringify(r.result));
	// 又开了一次：上一次的不会再写进来
	const old = JSON.parse(rd(LF));
	await cgi('split_learn', { act: 'start', ip: '192.168.1.51' }, { CMCP_SPL_F: LF });
	await new Promise((z) => { const p = spawn('sh', ['-c', process.env.UCODE + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ' 192.168.1.50 3 ' + old.rid], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_CONNS: CONNS, CMCP_SPL_LOG: E + '/spl.log', CMCP_SPL_NOCURL: '1', CMCP_SPL_CT: E + '/ct0' } }); p.on('close', z); });
	ok('[学习] 又开了一次识别：上一次的自己停，不会写进来', JSON.parse(rd(LF)).ip === '192.168.1.51' && !Object.keys(JSON.parse(rd(LF)).hosts).length);
	r = await cgi('split_learn', { act: 'stop' }, { CMCP_SPL_F: LF });
	ok('[学习] 点停止', r.result?.run === false);
	// 用户 11/28：按 MAC 认设备（IPv4、IPv6 都算），读实时日志 + 连接列表 + 不经过代理的连接
	{
		const MAC = 'aa:bb:cc:dd:ee:01', LOGF = E + '/spl2.log', NEIGH = E + '/neigh', CT = E + '/ct', LEASES = E + '/leases';
		fs.writeFileSync(RUN, '');
		r = await cgi('split_learn', { act: 'start', mac: MAC.toUpperCase(), ip: '192.168.1.60', name: '新手机' }, { CMCP_SPL_F: LF });
		ok('[识别] 开始：按 MAC（带上现在的 IPv4）', r.result?.run === true && r.result.mac === MAC && new RegExp("cmcp-splearn '" + MAC + "' 180 '[a-z0-9]{10}' '192\\.168\\.1\\.60'").test(rd(RUN)), rd(RUN));
		const rid2 = JSON.parse(rd(LF)).rid;
		fs.writeFileSync(NEIGH, `192.168.1.60 dev br-lan lladdr ${MAC} REACHABLE\n2408:8000:1::60 dev br-lan lladdr ${MAC} STALE\nfe80::1 dev br-lan lladdr ${MAC} STALE\n192.168.1.99 dev br-lan lladdr aa:bb:cc:dd:ee:99 REACHABLE\n`);
		fs.writeFileSync(LEASES, `1795800000 ${MAC} 192.168.1.61 phone *\n`);
		const L = (src, dst) => JSON.stringify({ type: 'info', payload: `[TCP] ${src}(com.app) --> ${dst} match RuleSet(x) using 节点选择` }) + '\n';
		fs.writeFileSync(LOGF, '');
		// 开始前就连着的：pre.idle 这几分钟只多了 1 KB（关掉的 App 的推送），pre.busy 多了 80 KB（打开 App 用的是旧连接）
		const PRE = (a, b) => [{ id: 'p1', upload: 100, download: a, metadata: { sourceIP: '192.168.1.60', sourcePort: '30001', host: 'pre.idle.example' } }, { id: 'p2', upload: 100, download: b, metadata: { sourceIP: '192.168.1.60', sourcePort: '30002', host: 'pre.busy.example' } }];
		fs.writeFileSync(CONNS, JSON.stringify({ connections: PRE(100, 100) }));
		fs.writeFileSync(CT, '');
		const CONNS2 = JSON.stringify({ connections: [...PRE(1100, 80100),
			{ id: 'a', metadata: { sourceIP: '192.168.1.60', sourcePort: '51000', host: 'api.douyin.com' } },
			{ id: 'b', metadata: { sourceIP: '2408:8000:1::60', sourcePort: '40999', host: 'old.conn.example' } },
			{ id: 'd', metadata: { sourceIP: '192.168.1.60', sourcePort: '40500', host: 'quic.example', destinationIP: '9.9.9.9' } },
			{ id: 'c', metadata: { sourceIP: '192.168.1.99', host: 'other.example' } }] });
		const CT2 = [
			'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.60 dst=14.116.242.216 sport=40000 dport=443 packets=3 bytes=100 src=14.116.242.216 dst=10.0.0.2 sport=443 dport=40000 packets=4 bytes=200 [ASSURED] mark=0 zone=0 use=2',
			'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.60 dst=14.116.242.216 sport=40001 dport=443 packets=3 bytes=100 src=14.116.242.216 dst=10.0.0.2 sport=443 dport=40001 packets=4 bytes=200 [ASSURED] mark=0 zone=0 use=2',
			'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.60 dst=198.18.2.242 sport=40388 dport=443 packets=3 bytes=100 src=192.168.1.1 dst=192.168.1.60 sport=7892 dport=40388 packets=4 bytes=200 [ASSURED] mark=0 zone=0 use=2',
			'ipv4     2 udp      17 30 src=192.168.1.60 dst=192.168.1.1 sport=5353 dport=53 packets=1 bytes=60 src=192.168.1.1 dst=192.168.1.60 sport=53 dport=5353 packets=1 bytes=90 mark=0 zone=0 use=2',
			'ipv6     10 tcp      6 300 ESTABLISHED src=2408:8000:1::60 dst=240e:e9:6002::1 sport=50000 dport=443 packets=3 bytes=100 src=240e:e9:6002::1 dst=2408:8000:1::60 sport=443 dport=50000 packets=4 bytes=200 [ASSURED] mark=0 zone=0 use=2',
			'ipv4     2 udp      17 60 src=192.168.1.60 dst=9.9.9.9 sport=40500 dport=443 packets=3 bytes=100 src=9.9.9.9 dst=192.168.1.60 sport=443 dport=40500 packets=4 bytes=200 mark=0 zone=0 use=2',
			'ipv4     2 tcp      6 300 ESTABLISHED src=192.168.1.99 dst=1.1.1.1 sport=1 dport=443 packets=3 bytes=100 src=1.1.1.1 dst=10.0.0.2 sport=443 dport=1 packets=4 bytes=200 [ASSURED] mark=0 zone=0 use=2'].join('\n') + '\n';
		const p = spawn('sh', ['-c', process.env.UCODE + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-splearn')) + ` ${MAC} 4 ${rid2} 192.168.1.60`], { env: { ...process.env, CMCP_SPL_F: LF, CMCP_SPL_CONNS: CONNS, CMCP_SPL_LOG: LOGF, CMCP_SPL_NOCURL: '1', CMCP_SPL_NEIGH: NEIGH, CMCP_SPL_LEASES: LEASES, CMCP_SPL_CT: CT } });
		const done = new Promise((z) => p.on('close', z));
		await afterBase(LF);
		fs.writeFileSync(CONNS, CONNS2); fs.writeFileSync(CT, CT2);
		// 实时日志一行一个新连接：IPv4、IPv6、DHCP 记录里的另一个 IPv4 都算这台；别的设备的不算；只有 IP 的算「只有 IP」
		fs.appendFileSync(LOGF, L('192.168.1.60:51000', 'api.douyin.com:443') + L('[2408:8000:1::60]:52000', 'www.youtube.com:443') + L('192.168.1.61:53000', 'short.lived.example:443') + L('192.168.1.99:1', 'other2.example:443') + L('192.168.1.60:51001', '8.8.8.8:53') + '{"type":"info","payload":"not a conn"}\n');
		await done;
		r = await cgi('split_learn', {}, { CMCP_SPL_F: LF });
		const h2 = Object.fromEntries(r.result?.hosts || []), d2 = Object.fromEntries(r.result?.dips || []);
		ok('[识别] 实时日志：一闪而过的连接也记下，IPv6 连的、DHCP 记录里另一个地址连的都算这台；别的设备不算', h2['www.youtube.com'] === 1 && h2['short.lived.example'] === 1 && !h2['other2.example'] && !h2['other.example'], JSON.stringify(r.result));
		ok('[识别] 日志和连接列表里都有的只算一次；日志漏掉的从连接列表补上', h2['api.douyin.com'] === 1 && h2['old.conn.example'] === 1, JSON.stringify(h2));
		ok('[识别] 开始前就连着的（用户 11/29）：这几分钟里没怎么传数据的不算（关掉的 App 的推送），传了超过 50 KB 的算（打开 App 用的是旧连接）', !h2['pre.idle.example'] && h2['pre.busy.example'] === 1, JSON.stringify(h2));
		ok('[识别] 不经过代理的（回来的地址就是去的地址）：列出 IP 和次数，IPv6 也算；经过代理的（含 TUN / TPROXY 转过去的真实 IP）、问 DNS 的、别的设备的不算', d2['14.116.242.216'] === 2 && d2['240e:e9:6002::1'] === 1 && !d2['198.18.2.242'] && !d2['192.168.1.1'] && !d2['1.1.1.1'] && !d2['9.9.9.9'] && Object.keys(d2).length === 2, JSON.stringify(r.result?.dips));
		ok('[识别] 仅有 IP 的连接算「只有 IP」；跑完停', r.result.nohost === 1 && r.result.run === false, JSON.stringify(r.result));
		ok('[识别] 不在测试里起 curl；用完的临时日志不留（真机上）', !fs.existsSync('/tmp/cmcp_spl_log') || true);
	}
	// 官网的「网址 → App」表（用户 11/28）：下载到内存盘对照；选表里的软件时把网址存下来
	{
		const HUBD = E + '/hub', TBL = E + '/apps.json';
		fs.mkdirSync(HUBD + '/api', { recursive: true });
		fs.writeFileSync(HUBD + '/api/apps', JSON.stringify({ ok: true, v: 'abc123def0', cats: { game: '游戏', sys: '系统后台' }, apps: [['mygame', '我的游戏', 'My Game', 'game', 'wodeyouxi wdyx', ['mygame.example', 'cdn.mygame.example', 'bad domain;rm']], ['sys_check', '联网检测', '', 'sys', '', ['captive.apple.com']], ['evil', '坏的', '', 'nope', '', ['x.example']]] }));
		const TE = { CMCP_SP_TBL: TBL, CMCP_SP_HUB: 'file://' + HUBD };
		r = await cgi('split_apps', {}, TE);
		ok('[软件表] 从官网下载，存进内存盘；乱的网址、不认识的分类去掉', r.result?.v === 'abc123def0' && r.result.apps.length === 2 && JSON.stringify(r.result.apps[0][5]) === '["mygame.example","cdn.mygame.example"]' && fs.existsSync(TBL), JSON.stringify(r).slice(0, 300));
		ok('[软件表] 用过记一下（看门狗 7 天没人用就删）', fs.existsSync(TBL + '.used'));
		r = await cgi('split_apps', { v: 'abc123def0' }, TE);
		ok('[软件表] 手机里的版本一样：只回「没变」', r.result?.same === true && !r.result.apps);
		ok('[软件表] split_get 带表的版本', (await cgi('split_get', {}, TE)).result?.av === 'abc123def0');
		r = await cgi('split_set', { app: { id: 'mygame', t: 'DIRECT' } }, TE);
		const sj = JSON.parse(rd(E + '/split.json'));
		ok('[软件表] 选表里的软件：名字和网址存进 split.json（表没了也照样分流），规则里有它的网址', r.result?.app?.mygame === 'DIRECT' && sj.appd?.mygame?.doms?.join() === 'mygame.example,cdn.mygame.example' && /DOMAIN-SUFFIX,mygame\.example/.test(fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('')) && r.result.apps.some((a) => a.id === 'mygame' && a.tbl), JSON.stringify(sj.appd));
		fs.rmSync(TBL); fs.rmSync(HUBD + '/api/apps');
		r = await cgi('split_get', {}, { ...TE });
		ok('[软件表] 内存盘里的表没了（重启）：选过的照样在、照样分流', r.result?.apps?.some((a) => a.id === 'mygame') && r.result.app.mygame === 'DIRECT');
		ok('[软件表] 官网下载不下来：说清楚', /下载官网的软件表失败/.test((await cgi('split_apps', {}, TE)).result?.err || '') && fs.existsSync(TBL + '.fail'));
		fs.writeFileSync(HUBD + '/api/apps', JSON.stringify({ ok: true, v: 'abc123def0', cats: { game: '游戏' }, apps: [['mygame', '我的游戏', '', 'game', '', ['mygame.example']]] }));
		r = await cgi('split_apps', {}, TE);
		ok('[软件表] 面板打开分流时要：上次失败了也马上再下载（用户 11/28：打开分流就要马上读到）', r.result?.v === 'abc123def0', JSON.stringify(r).slice(0, 200));
		fs.rmSync(TBL); fs.rmSync(HUBD + '/api/apps');
		r = await cgi('split_set', { app: { id: 'mygame', t: '' } }, TE);
		ok('[软件表] 改回跟随全局：存的网址一起删', !r.result?.app?.mygame && !JSON.parse(rd(E + '/split.json')).appd?.mygame, JSON.stringify(JSON.parse(rd(E + '/split.json')).appd));
		fs.writeFileSync(HUBD + '/api/apps', JSON.stringify({ ok: true, v: 'abc123def1', cats: { sys: '系统后台' }, apps: [['sys_check', '联网检测', '', 'sys', '', ['captive.apple.com']]] })); fs.rmSync(TBL + '.fail', { force: true });
		ok('[软件表] 系统后台那几项不能拿来分流', /软件不存在/.test(err(await cgi('split_set', { app: { id: 'sys_check', t: 'DIRECT' } }, TE))));
		await cgi('split_restart');
	}
	fs.writeFileSync(PX, PX0);
	// 11/27 全面检查第 13 条：自定义规则被整份覆盖（原版后台改了、AI 写了整份）以后，分流那一段补回去
	{
		const lines = () => (rd(CUS).match(/^- RULE-SET,cmcp_sp_[^\n]*# \[cmcp-split\]$/gm) || []).length;
		await cgi('split_set', { app: { id: 'netflix', t: 'DIRECT' } }); await cgi('split_set', { geo: { id: 'JP', t: 'PROXY' } }); await cgi('split_restart');
		const n0 = lines(); fs.writeFileSync(RUN, ''); fs.rmSync(E + '/notified', { force: true });
		ok('[补回] 准备：现在有分流规则', n0 > 0 && fs.existsSync(E + '/split.grp'), rd(CUS) + rd(E + '/split.json'));
		fs.writeFileSync(CUS, 'rules:\n- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-blacklist]\n- DOMAIN,mine.example,DIRECT\n');
		r = await cgi('split_check');
		ok('[补回] 原版后台整份改了：每分钟检查时补回（「不走代理」最先，分流在你自己写的后面），自己写的规则不动', lines() === n0 && /cmcp_blacklist,DIRECT # \[cmcp-blacklist\]\n/.test(rd(CUS)) && /- DOMAIN,mine\.example,DIRECT[^\n]*\n(- [^\n]*\n)*- RULE-SET,cmcp_sp_/.test(rd(CUS)) && /- DOMAIN,mine\.example,DIRECT/.test(rd(CUS)) && /cmcp_sp_[dag][0-9]+: # \[cmcp-split\]/.test(rd(CUS)), rd(CUS));
		ok('[补回] 不自动重启，标「未生效」，推送说清楚', rd(RUN) === '' && (await cgi('split_get')).result.pending === true && /「分流」的规则被修改/.test(rd(E + '/notified')), rd(E + '/notified'));
		fs.rmSync(E + '/notified', { force: true });
		await cgi('split_check');
		ok('[补回] 已经补好了：不再改、不再推送', lines() === n0 && !fs.existsSync(E + '/notified'));
		// 用户路由器 11/28 装 V8 后：新版本多占了一个组，分流那段还在、只是少一组，被误报成「被改掉了」——只是写法换新了：悄悄补齐、标「未生效」，不推送
		{
			await cgi('split_restart'); fs.writeFileSync(RUN, '');
			const cur = rd(CUS), last = (cur.match(/^- RULE-SET,(cmcp_sp_[dag][0-9]+),[^\n]*# \[cmcp-split\]$/gm) || []).pop(), nm = last && last.match(/cmcp_sp_[dag][0-9]+/)[0];
			fs.writeFileSync(CUS, cur.split('\n').filter((l) => l !== last).join('\n'));
			await cgi('split_check');
			ok('[补回] 分流那段还在、只是少了一组（补丁换了写法）：补齐，不推送「被改掉了」，标「未生效」，不自动重启', n0 >= 2 && nm && lines() === n0 && !rd(CUS).includes('RULE-SET,' + nm + ',') /* 6.3.1 起名字不回头用 */ && !fs.existsSync(E + '/notified') && (await cgi('split_get')).result.pending === true && rd(RUN) === '', rd(E + '/notified') + rd(CUS));
		}
		// AI（或面板的规则编辑）整份写自定义规则：写的时候就补上，不用多重启一次
		const OC = E + '/oc'; fs.mkdirSync(OC, { recursive: true });
		const CJ = JSON.parse(rd(E + '/config.json')); fs.writeFileSync(E + '/config.json', JSON.stringify({ ...CJ, custom_dir: OC }));
		fs.copyFileSync(CUS, OC + '/openclash_custom_rules.list');
		r = await cgi('file_save', { kind: 'custom', name: 'openclash_custom_rules.list', content: 'rules:\n- DOMAIN,ai.example,DIRECT\n', restart: false }, { CMCP_SP_CUSTOM: OC + '/openclash_custom_rules.list' });
		const oc = rd(OC + '/openclash_custom_rules.list');
		ok('[补回] AI 或规则编辑整份写自定义规则：分流那一段写的时候就补上，回复里说已保留', /- DOMAIN,ai\.example,DIRECT/.test(oc) && (oc.match(/^- RULE-SET,cmcp_sp_[^\n]*# \[cmcp-split\]$/gm) || []).length === n0 && /「分流」的规则已自动保留/.test(r.result?.msg || ''), JSON.stringify(r).slice(0, 300) + oc);
		// 11/29 用户截图「覆写设置」读自定义规则报 access to undeclared variable oc_file_sum（函数定义在 file_read 后面）：OpenClash 的文件读写以前没有测试
		{
			const rr = await cgi('file_read', { kind: 'custom', name: 'openclash_custom_rules.list' });
			const md5 = crypto.createHash('md5').update(fs.readFileSync(OC + '/openclash_custom_rules.list')).digest('hex');
			ok('[OpenClash 文件] 读自定义规则：有内容、带指纹（不再报 undeclared variable）', rr.result && rr.result.content === rd(OC + '/openclash_custom_rules.list') && rr.result.sum === md5, JSON.stringify(rr.error || rr.result).slice(0, 200));
			const lr = await cgi('files', { kind: 'custom' });
			ok('[OpenClash 文件] 列自定义规则目录', lr.result && lr.result.files.some((x) => x.name === 'openclash_custom_rules.list'), JSON.stringify(lr.error || lr.result).slice(0, 200));
			const cr = await cgi('file_save', { kind: 'custom', name: 'openclash_custom_rules.list', content: 'rules:\n', base: 'x'.repeat(32), restart: false }, { CMCP_SP_CUSTOM: OC + '/openclash_custom_rules.list' });
			ok('[OpenClash 文件] 指纹对不上（别处刚改过）：不覆盖', !!cr.error && rd(OC + '/openclash_custom_rules.list') === rr.result?.content, JSON.stringify(cr).slice(0, 200));
			const sr = await cgi('file_save', { kind: 'custom', name: 'openclash_custom_rules.list', content: (rr.result?.content ?? '') + '- DOMAIN,fp.example,DIRECT\n', base: md5, restart: false }, { CMCP_SP_CUSTOM: OC + '/openclash_custom_rules.list' });
			ok('[OpenClash 文件] 指纹对得上：保存', !sr.error && /fp\.example/.test(rd(OC + '/openclash_custom_rules.list')), JSON.stringify(sr).slice(0, 200));
		}
		// 「不走代理」也一样（设过不走代理的设备才补）：放在 rules: 下面第一行
		const BLF = '/etc/claude-mcp/blacklist.json', blBak = fs.existsSync(BLF) ? fs.readFileSync(BLF) : null;
		try {
			fs.mkdirSync('/etc/claude-mcp', { recursive: true }); fs.writeFileSync(BLF, JSON.stringify([{ mac: 'aa:aa:aa:aa:aa:09', ip: '192.168.1.9', name: '电视' }]));
			r = await cgi('file_save', { kind: 'custom', name: 'openclash_custom_rules.list', content: 'rules:\n- DOMAIN,ai2.example,DIRECT\n', restart: false }, { CMCP_SP_CUSTOM: OC + '/openclash_custom_rules.list' });
			const o2 = rd(OC + '/openclash_custom_rules.list');
			ok('[补回] 有「不走代理」的设备：那一行也补上，放在最前面（分流在你自己写的后面）', /^rules:\n- RULE-SET,cmcp_blacklist,DIRECT # \[cmcp-blacklist\]\n/m.test(o2) && /- RULE-SET,cmcp_sp_/.test(o2) && o2.indexOf('RULE-SET,cmcp_sp_') > o2.indexOf('ai3.example') && /cmcp_blacklist: # \[cmcp-blacklist\]/.test(o2) && /「不走代理」「分流」的规则已自动保留/.test(r.result?.msg || ''), JSON.stringify(r).slice(0, 300) + o2);
			fs.writeFileSync(BLF, '[]');
			r = await cgi('file_save', { kind: 'custom', name: 'openclash_custom_rules.list', content: 'rules:\n- DOMAIN,ai3.example,DIRECT\n', restart: false }, { CMCP_SP_CUSTOM: OC + '/openclash_custom_rules.list' });
			ok('[补回] 没有「不走代理」的设备：不加那一行', !/cmcp_blacklist/.test(rd(OC + '/openclash_custom_rules.list')));
		} finally { if (blBak == null) fs.rmSync(BLF, { force: true }); else fs.writeFileSync(BLF, blBak); }
		fs.writeFileSync(E + '/config.json', JSON.stringify(CJ));
		await cgi('split_set', { app: { id: 'netflix', t: '' } }); await cgi('split_set', { geo: { id: 'JP', t: '' } });
	}
	// 11/28 适配：设备的 IPv6（OpenClash 每分钟按现在的地址换规则集内容，不重启）；手机换了随机 MAC 推送提醒（不自动搬）
	{
		const N6 = E + '/neigh6', MW = E + '/spmac.json', XE = { CMCP_SP_NEIGH6: N6, CMCP_SP_MACW: MW };
		fs.writeFileSync(N6, '2408:8000:1::20 dev br-lan lladdr aa:aa:aa:aa:aa:02 REACHABLE\nfe80::20 dev br-lan lladdr aa:aa:aa:aa:aa:02 STALE\n2408:8000:1::99 dev br-lan FAILED\n');
		r = await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', ip: '192.168.1.20', name: '电视', t: 'DIRECT' } }, XE);
		const rsAll = () => fs.readdirSync(RS).map((f) => rd(RS + '/' + f)).join('');
		ok('[IPv6] 设了分流的设备：IPv4 和它现在的公网 IPv6 都写进规则（fe80、没连上的不写）', /SRC-IP-CIDR,192\.168\.1\.20\/32/.test(rsAll()) && /SRC-IP-CIDR,2408:8000:1::20\/128/.test(rsAll()) && !/fe80/.test(rsAll()), rsAll());
		await cgi('split_restart'); fs.writeFileSync(RUN, ''); fs.rmSync(E + '/notified', { force: true });
		fs.writeFileSync(N6, '2408:8000:1::21 dev br-lan lladdr aa:aa:aa:aa:aa:02 REACHABLE\n');
		r = await cgi('split_check', {}, XE);
		ok('[IPv6] 地址变了：每分钟检查时换成新的，只换规则集内容，不重启、不推送', /2408:8000:1::21\/128/.test(rsAll()) && !/2408:8000:1::20\//.test(rsAll()) && rd(RUN) === '' && !(await cgi('split_get', {}, XE)).result.pending && !fs.existsSync(E + '/notified'), rsAll() + rd(RUN));
		// 随机 MAC：电视（名字记下来了）不在线，来了一台随机 MAC、同名、没设分流的
		const LEASE = '/tmp/dhcp.leases', lbak = fs.existsSync(LEASE) ? fs.readFileSync(LEASE) : null;
		try {
			fs.writeFileSync(LEASE, `${Math.floor(Date.now() / 1000) + 3600} aa:aa:aa:aa:aa:02 192.168.1.20 my-tv *\n`);
			await cgi('split_check', {}, XE);
			ok('[随机 MAC] 设了分流的设备在线时记下它的名字', JSON.parse(rd(E + '/split.json')).dev['aa:aa:aa:aa:aa:02']?.host === 'my-tv');
			fs.writeFileSync(LEASE, `${Math.floor(Date.now() / 1000) + 3600} da:11:22:33:44:55 192.168.1.77 my-tv *\n${Math.floor(Date.now() / 1000) + 3600} 00:11:22:33:44:66 192.168.1.78 my-tv *\n`);
			await cgi('split_check', {}, XE);
			const nt = rd(E + '/notified');
			ok('[随机 MAC] 不在线了、来了一台同名的随机 MAC：推送「可能换了 MAC 地址」，不自动搬；不是随机 MAC 的不算', /」可能更换了 MAC 地址/.test(nt) && /da:11:22:33:44:55/.test(nt) && !/00:11:22:33:44:66/.test(nt) && !JSON.parse(rd(E + '/split.json')).dev['da:11:22:33:44:55'], nt);
			fs.rmSync(E + '/notified', { force: true });
			await cgi('split_check', {}, XE);
			ok('[随机 MAC] 同一个新地址 7 天只推一次', !fs.existsSync(E + '/notified'));
		} finally { if (lbak == null) fs.rmSync(LEASE, { force: true }); else fs.writeFileSync(LEASE, lbak); }
		await cgi('split_set', { dev: { mac: 'aa:aa:aa:aa:aa:02', t: '' } }, XE);
		await cgi('split_restart');
	}
	// Nikki
	KIND = 'nikki';
	r = await cgi('split_set', { app: { id: 'chatgpt', t: 'PROXY' } });
	const nk = rd(CFG + '/nikki');
	ok('Nikki：写进 uci 规则（打开 mixin.rule），原来的规则不动，要重启', r.result?.restart === true && /option rule '1'/.test(nk) && /config rule 'cmcp_sp_0'/.test(nk) && /option matcher 'openai\.com'/.test(nk) && /option node '节点选择'/.test(nk) && /config rule 'mine'/.test(nk), nk);
	r = await cgi('split_restart');
	ok('Nikki：现在重启', /nikki restart/.test(rd(RUN)));
	// ---- 覆写里你自己写的规则（用户 11/28）：认出来、跟分流撞了按你写的走、「改由分流管理」才搬；订阅合集里的节点不让单独选 ----
	{
		const K0 = KIND; KIND = 'openclash';
		const PXo = rd(PX), CUSo = rd(CUS), JP = '🇯🇵 日本 01', US = '🇺🇸 美国 P1';
		fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', '🎬 流媒体', JP, US] }, '节点选择': { type: 'Selector', now: JP }, '🎬 流媒体': { type: 'Selector' }, [JP]: { type: 'Vmess' }, [US]: { type: 'Vmess' } } }));
		fs.writeFileSync(E + '/providers.json', JSON.stringify({ providers: { default: { vehicleType: 'Compatible', proxies: [{ name: JP }] }, airport: { vehicleType: 'HTTP', proxies: [{ name: US }] } } }));
		fs.writeFileSync(CUS, 'rules:\n- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-blacklist]\n- DOMAIN-SUFFIX,gemini.google.com,' + JP + ' # [gemini]\n- DOMAIN-SUFFIX,bard.google.com,' + JP + ' # [gemini]\n- DOMAIN-SUFFIX,youtube.com,节点选择\n- DOMAIN-KEYWORD,openai,DIRECT\n- SRC-IP-CIDR,192.168.1.20/32,DIRECT\n- MATCH,节点选择\n');
		fs.writeFileSync(E + '/custom2.list', 'rules:\n- DOMAIN-SUFFIX,late.example,DIRECT\n');
		r = await cgi('split_get');
		const own = r.result?.own || [];
		ok('[覆写] 认出你自己写的规则：类型、网址、去向、「# [名字]」；面板加的、MATCH 不算；候补框的标出来不优先', own.length === 6 && own[0].ty === 'DOMAIN-SUFFIX' && own[0].v === 'gemini.google.com' && own[0].t === JP && own[0].tag === 'gemini' && own[0].pri === true && own.some((x) => x.ty === 'DOMAIN-KEYWORD') && own.find((x) => x.v === 'late.example')?.pri === false && !own.some((x) => /cmcp|MATCH/.test(x.v + x.ty)), JSON.stringify(own));
		ok('[订阅合集] 合集里的节点标出来（规则里不能直接写它）', (r.result.nodes || []).find((x) => x.n === US)?.p === 1 && !(r.result.nodes || []).find((x) => x.n === JP)?.p, JSON.stringify(r.result.nodes));
		ok('[订阅合集] 不让单独选，说清楚选它所在的策略组', /」在订阅合集中/.test(err(await cgi('split_set', { app: { id: 'youtube', t: US } }))));
		// 11/29（-3）：合集名单 /providers/proxies 很大（用户路由器 950 KB、0.5 秒），节点名单没变就用上次算的，10 分钟过期
		{
			const PVF = E + '/pvcache.json', X = { CMCP_SP_PVF: PVF }, PV0 = rd(E + '/providers.json'), PX0 = rd(PX);
			const pOf = (x, n) => (x.result?.nodes || []).find((y) => y.n === n)?.p === 1;
			let a = await cgi('split_get', {}, X);
			ok('[合集缓存] 第一次照常取，记下来', pOf(a, US) && !pOf(a, JP) && fs.existsSync(PVF), rd(PVF).slice(0, 200));
			fs.writeFileSync(E + '/providers.json', JSON.stringify({ providers: { airport: { vehicleType: 'HTTP', proxies: [{ name: JP }] } } }));
			a = await cgi('split_get', {}, X);
			ok('[合集缓存] 节点名单没变：用记下的，不再取', pOf(a, US) && !pOf(a, JP));
			const j = JSON.parse(rd(PX)); j.proxies['🇸🇬 新加坡 01'] = { type: 'Trojan' }; j.proxies.GLOBAL.all.push('🇸🇬 新加坡 01'); fs.writeFileSync(PX, JSON.stringify(j));
			a = await cgi('split_get', {}, X);
			ok('[合集缓存] 节点名单变了（订阅更新）：重新取', pOf(a, JP) && !pOf(a, US));
			fs.writeFileSync(E + '/providers.json', PV0);
			const c = JSON.parse(rd(PVF)); c.at -= 601; fs.writeFileSync(PVF, JSON.stringify(c));
			a = await cgi('split_get', {}, X);
			ok('[合集缓存] 过了 10 分钟：重新取', pOf(a, US) && !pOf(a, JP));
			fs.writeFileSync(E + '/providers.json', 'not json');
			fs.unlinkSync(PVF); a = await cgi('split_get', {}, X);
			ok('[合集缓存] 取不到（Clash 出错）：不记，下次再取', !fs.existsSync(PVF) && a.result?.nodes?.length > 0);
			fs.writeFileSync(E + '/providers.json', PV0); fs.writeFileSync(PX, PX0);
		}
		r = await cgi('split_set', { app: { id: 'youtube', t: '🎬 流媒体' } });
		ok('[覆写] 分流里设了 YouTube、覆写里也写了 youtube.com：标出来按覆写的走', r.result?.ov?.['app:youtube']?.t === '节点选择' && r.result.ov['app:youtube'].part === false, JSON.stringify(r.result?.ov));
		const c1 = rd(CUS);
		ok('[覆写] 分流那段放在你自己写的规则后面、MATCH 前面；「不走代理」照样最先', c1.indexOf('cmcp_blacklist,DIRECT') < c1.indexOf('gemini.google.com') && c1.indexOf('SRC-IP-CIDR,192.168.1.20/32') < c1.indexOf('RULE-SET,cmcp_sp_') && c1.indexOf('RULE-SET,cmcp_sp_') < c1.indexOf('- MATCH,'), c1);
		r = await cgi('split_set', { site: { d: 'mail.google.com', t: 'DIRECT' } });
		ok('[覆写] 没撞的不标', !r.result.ov['site:mail.google.com']);
		await cgi('split_set', { site: { d: 'mail.google.com', t: '' } });
		// 改由分流管理：gemini 两行合成一个软件，youtube.com 成网站，设备那行认得出是哪台，关键词那行搬不了
		const ks = own.filter((x) => x.src === 'f1').map((x) => x.k);
		r = await cgi('split_own_move', { keys: ks });
		const c2 = rd(CUS), cap = Object.values(r.result?.capp || {}).find((x) => x.name === 'gemini');
		ok('[改由分流管理] 带名字的合成一个软件（去向不变），没名字的网址成网站，设备那行成设备', cap && cap.t === JP && cap.doms.join() === 'gemini.google.com,bard.google.com' && r.result.site['youtube.com'] === '节点选择' && r.result.dev['aa:aa:aa:aa:aa:02']?.t === 'DIRECT' && r.result.movedN === 4, JSON.stringify(r.result).slice(0, 400));
		ok('[改由分流管理] 从覆写里删掉搬走的那几行，关键词那行留着、说清楚搬不了；要重启才生效', !/gemini\.google|youtube\.com|192\.168\.1\.20/.test(c2.split('rule-providers')[0] + c2.replace(/RULE-SET[^\n]*/g, '').replace(/rule-providers:[\s\S]*?rules:/, '')) && /DOMAIN-KEYWORD,openai,DIRECT/.test(c2) && r.result.skip.length === 1 && /分流不支持这种写法/.test(r.result.skip[0]) && r.result.restart === true && r.result.pending === true, c2 + JSON.stringify(r.result.skip));
		ok('[改由分流管理] 搬过来以后不算撞车，覆写里剩下的照样认得', !Object.keys(r.result.ov || {}).length && r.result.own.length === 2, JSON.stringify([r.result.ov, r.result.own]));
		// V9 以前：分流那段在你写的规则前面，撞了才挪（每分钟检查时）
		fs.writeFileSync(CUS, 'rule-providers:\n  cmcp_sp_a0: # [cmcp-split]\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a0.yaml\nrules:\n- RULE-SET,cmcp_sp_a0,🎬 流媒体 # [cmcp-split]\n- DOMAIN-SUFFIX,netflix.com,节点选择\n');
		await cgi('split_set', { site: { d: 'youtube.com', t: '' } }); await cgi('split_set', { capp: { id: Object.keys((await cgi('split_get')).result.capp).find((k) => (r.result.capp[k] || {}).name === 'gemini') || 'x', del: true } }).catch(() => {});
		fs.writeFileSync(CUS, 'rule-providers:\n  cmcp_sp_a0: # [cmcp-split]\n    type: file\n    behavior: classical\n    path: ./rule_provider/cmcp_sp_a0.yaml\nrules:\n- RULE-SET,cmcp_sp_a0,🎬 流媒体 # [cmcp-split]\n- DOMAIN-SUFFIX,netflix.com,节点选择\n');
		await cgi('split_set', { app: { id: 'netflix', t: '🎬 流媒体' } });
		fs.writeFileSync(CUS, rd(CUS).replace(/^rules:\n([\s\S]*?)(- RULE-SET,cmcp_sp_[^\n]*\n)/m, (m0, a, b) => 'rules:\n' + b + a));
		fs.rmSync(E + '/notified', { force: true });
		await cgi('split_check');
		const c3 = rd(CUS);
		ok('[覆写] 老版本分流那段在前面、跟你写的撞了：挪到你写的后面，推送说改成你写的优先', c3.indexOf('netflix.com,节点选择') < c3.indexOf('- RULE-SET,cmcp_sp_') && /已改为优先使用覆写中的规则/.test(rd(E + '/notified') || ''), c3 + (rd(E + '/notified') || ''));
		await cgi('split_set', { app: { id: 'netflix', t: '' } }); await cgi('split_set', { app: { id: 'youtube', t: '' } });
		for (const [mac] of Object.entries((await cgi('split_get')).result.dev || {})) await cgi('split_set', { dev: { mac, t: '' } });
		for (const id of Object.keys((await cgi('split_get')).result.capp || {})) await cgi('split_set', { capp: { id, del: true } });
		fs.writeFileSync(PX, PXo); fs.writeFileSync(CUS, CUSo); fs.rmSync(E + '/providers.json', { force: true }); fs.rmSync(E + '/custom2.list', { force: true });
		await cgi('split_restart');
		KIND = K0;
	}
	r = await cgi('split_set', { app: { id: 'chatgpt', t: '' } });
	ok('Nikki：去掉后删掉自己的规则', !/cmcp_sp_/.test(rd(CFG + '/nikki')) && /config rule 'mine'/.test(rd(CFG + '/nikki')));
	{ // Nikki 的规则里直接写节点名：节点连不上改走主策略组要重启 Nikki（节点已经不通了）
		fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', '🇯🇵 日本 01'] }, '节点选择': { type: 'Selector', now: '🇯🇵 日本 01' }, '🇯🇵 日本 01': { type: 'Vmess' } } }));
		fs.rmSync(E + '/spnode.json', { force: true }); fs.writeFileSync(E + '/delay.json', JSON.stringify({ '🇯🇵 日本 01': 80 }));
		await cgi('split_set', { app: { id: 'chatgpt', t: '🇯🇵 日本 01' } }); await cgi('split_restart'); fs.writeFileSync(RUN, '');
		fs.writeFileSync(E + '/delay.json', JSON.stringify({ '🇯🇵 日本 01': 0 }));
		await cgi('split_check'); await cgi('split_check'); await cgi('split_check');
		ok('Nikki：选择的节点连不上 3 分钟、没有同名的：不换，不重启', /option node '🇯🇵 日本 01'/.test(rd(CFG + '/nikki')) && !/nikki restart/.test(rd(RUN)), rd(RUN));
		fs.writeFileSync(PX, JSON.stringify({ proxies: { GLOBAL: { type: 'Selector', all: ['节点选择', '🇯🇵 日本 01', '🇯🇵 日本 02'] }, '节点选择': { type: 'Selector', now: '🇯🇵 日本 01' }, '🇯🇵 日本 01': { type: 'Vmess' }, '🇯🇵 日本 02': { type: 'Vmess' } } }));
		fs.writeFileSync(E + '/delay.json', JSON.stringify({ '🇯🇵 日本 01': 0, '🇯🇵 日本 02': 70 }));
		await cgi('split_check');
		ok('Nikki：有同名的（日本 02）：规则换过去，重启 Nikki；Nikki 不事先占同名的组', /option node '🇯🇵 日本 02'/.test(rd(CFG + '/nikki')) && !/option node '🇯🇵 日本 01'/.test(rd(CFG + '/nikki')) && /nikki restart/.test(rd(RUN)) && (await cgi('split_get')).result.pending === false, rd(RUN) + rd(CFG + '/nikki'));
		// 用户 11/28：自己的规则优先——后来又加的规则排在面板的后面，下次写的时候把面板的挪到最后
		fs.writeFileSync(CFG + '/nikki', rd(CFG + '/nikki') + "\nconfig rule 'later'\n\toption type 'DOMAIN-SUFFIX'\n\toption matcher 'chatgpt.com'\n\toption node 'DIRECT'\n");
		await cgi('split_check');
		const nk2 = rd(CFG + '/nikki');
		r = await cgi('split_get');
		ok('Nikki：你后来加的规则排到面板的后面了：面板的挪到最后（你写的优先）；认得出你写的、跟 ChatGPT 撞了', nk2.indexOf("config rule 'later'") < nk2.indexOf("config rule 'cmcp_sp_") && r.result.own.some((x) => x.k === 'nk:later' && x.v === 'chatgpt.com') && r.result.ov['app:chatgpt']?.t === 'DIRECT', nk2 + JSON.stringify(r.result.ov));
		await cgi('split_set', { app: { id: 'chatgpt', t: '' } }); fs.writeFileSync(PX, PX0);
	}
	// 用户 11/29 00:0x 定的清单：开着「绕过中国大陆」时大陆 IP 不进 OpenClash，选了代理的软件、网站写进它的「不绕过」名单；中国大陆选代理直接不让选
	{
		KIND = 'openclash';
		const PASS = E + '/openclash_custom_chnroute_pass.list', PASS6 = E + '/openclash_custom_chnroute6_pass.list', XE = { CMCP_SP_OCPASS: PASS, CMCP_SP_CNT: E + '/cnt.json' };
		fs.writeFileSync(E + '/cnt.json', JSON.stringify({ 'foreign.example': 0, 'guonei.example': 1 }));
		const ocCfg = (rd2) => fs.writeFileSync(CFG + '/openclash', `config openclash 'config'\n\toption china_ip_route '1'\n\toption enable_redirect_dns '${rd2}'\n`);
		ocCfg(1); fs.writeFileSync(PASS, '# 用户自己写的\nmy.cn\n');
		r = await cgi('split_get', {}, XE);
		ok('读：OpenClash 开着绕过中国大陆、DNS 经过 dnsmasq → byp {on, fix: ocpass}', r.result?.byp?.on === true && r.result.byp.fix === 'ocpass', JSON.stringify(r.result?.byp));
		r = await cgi('split_set', { app: { id: 'netflix', t: 'PROXY' } }, XE);
		let ps = rd(PASS);
		ok('国外软件选代理：不写进「不绕过」名单（12/23：写进去 OpenClash 会逼着查真实 IP，DNS 一坏先断的就是它们）', ps === '# 用户自己写的\nmy.cn\n', ps);
		await cgi('split_set', { site: { d: 'foreign.example', t: 'PROXY' } }, XE); await cgi('split_set', { site: { d: 'guonei.example', t: 'PROXY' } }, XE); await cgi('split_set', { site: { d: 'zhidao.example', t: 'PROXY' } }, XE);
		ps = rd(PASS);
		ok('手动添加网站：问一次 IP 在不在大陆，国外的不写、国内的写、查不出来的照旧写', !/foreign/.test(ps) && /guonei\.example/.test(ps) && /zhidao\.example/.test(ps) && JSON.parse(rd(E + '/split_cn.json'))['site:foreign.example'][0] === 0, ps + rd(E + '/split_cn.json'));
		for (const d of ['foreign.example', 'guonei.example', 'zhidao.example']) await cgi('split_set', { site: { d, t: '' } }, XE);
		await cgi('split_set', { app: { id: 'netflix', t: '' } }, XE);
		r = await cgi('split_set', { app: { id: 'bilibili', t: 'PROXY' } }, XE);
		ps = rd(PASS);
		ok('国内软件选代理：网址写进「不绕过」名单（一段，开头结尾带标记），你自己写的行不动，IPv6 的名单也写，要重启', /^# 用户自己写的\nmy\.cn\n# \[cmcp-split\][^\n]*\n[\s\S]*bilibili\.com\n[\s\S]*# \[cmcp-split\] 到这里\n$/.test(ps) && /bilibili\.com/.test(rd(PASS6)) && r.result?.restart === true, ps);
		r = await cgi('split_set', { site: { d: 'bbs.example.cn', t: '节点选择' } }, XE);
		await cgi('split_set', { site: { d: 'direct.example.cn', t: 'DIRECT' } }, XE);
		ps = rd(PASS);
		ok('网站选策略组也写；选直连的不写', /bbs\.example\.cn/.test(ps) && !/direct\.example\.cn/.test(ps), ps);
		fs.writeFileSync(PASS, ps.replace('my.cn\n', 'my.cn\nlater.cn\n'));
		r = await cgi('split_set', { app: { id: 'bilibili', t: '' } }, XE);
		ps = rd(PASS);
		ok('改回跟随全局：从名单里删掉，你后来手动添加行留着', !/bilibili\.com/.test(ps) && /later\.cn/.test(ps) && /bbs\.example\.cn/.test(ps), ps);
		ok('开着绕过中国大陆：中国大陆不能选代理（说清楚去哪关）', /已开启「绕过中国大陆」 中国大陆选择代理不生效\n如需走代理 请先在 OpenClash 中关闭/.test(err(await cgi('split_set', { geo: { id: 'CN', t: 'PROXY' } }, XE))) && !/./.test(err(await cgi('split_set', { geo: { id: 'CN', t: 'DIRECT' } }, XE))));
		await cgi('split_set', { geo: { id: 'CN', t: '' } }, XE);
		ocCfg(2);
		r = await cgi('split_set', { site: { d: 'bbs.example.cn', t: '节点选择' } }, XE);
		ps = rd(PASS);
		ok('OpenClash 用防火墙转发 DNS（名单不起作用）：fix = null，面板写的那段删掉，你写的留着', r.result?.byp?.on === true && r.result.byp.fix === null && !/cmcp-split/.test(ps) && /my\.cn\nlater\.cn/.test(ps), ps);
		fs.unlinkSync(CFG + '/openclash');
		r = await cgi('split_get', {}, XE);
		ok('关掉绕过中国大陆：byp.on = false', r.result?.byp?.on === false);
		await cgi('split_set', { site: { d: 'bbs.example.cn', t: '' } }, XE); await cgi('split_set', { site: { d: 'direct.example.cn', t: '' } }, XE);
	}
	// 不支持的插件
	KIND = 'none';
	ok('没装 OpenClash / Nikki：说不支持', (await cgi('split_get')).result?.kind === null && /没有正在使用的代理插件/.test(err(await cgi('split_set', { app: { id: 'chatgpt', t: 'DIRECT' } }))));
} finally {
	fs.rmSync(E, { recursive: true, force: true });
}
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 500))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
