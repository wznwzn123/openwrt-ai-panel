/* ---------- 6.0 第 69 项：分流——按设备、按软件、按网站、按国家和地区选直连 / 代理 / 某个策略组 / 某个节点 ----------
 * OpenClash、Nikki 什么都能选；PassWall 2 / PassWall / HomeProxy / SSR Plus+ 按路由器给的 cap 显示（用户 11/28，总表 #97）；要重启插件才生效的改动，顶上一直提示「现在重启」，用户点了才重启（用户 11/26 定）。
 * 订阅更新后选的策略组或节点没了：路由器自动改走主策略组并推送，这里列出来。
 * 用户 11/27 加：能选单个节点（按地区分组、带延迟）；自己加网站和软件；学习模式（识别一台设备几分钟里访问的网站，帮你认出软件用的网址）。 */
const SPL = { d: null, tab: 'dev', learn: null, lt: 0 };
async function loadSplit() {
	SPL.d = await P('split_get', {}, 20000);
	setStatus(true, '在线');
	splRender();
	// 一打开分流就去拿官网的「网址 → App」表（路由器没有就当场下载），到了再画一次（用户 11/28：不能点几次才出来）
	if (SPL.d.kind) splTbl().then((t) => {
		if (!t || page !== 'split' || SPL.tab !== 'app') return;
		// 只换列表和输入框的提示，正在打字的不打断
		const l = $('splAL'), qi = $('splQ');
		if (!l || !qi) return splRender();
		qi.placeholder = '搜索软件 共 ' + t.apps.filter((a) => a[3] !== 'sys').length + ' 个';
		l.innerHTML = splAppList();
	});
}
const SPL_PX = (d) => d.pxn || (d.kind === 'nikki' ? 'Nikki' : 'OpenClash');
const splClash = (d) => d.kind === 'openclash' || d.kind === 'nikki';
const SPL_REG = { HK: '香港', TW: '台湾', MO: '澳门', JP: '日本', SG: '新加坡', KR: '韩国', US: '美国', GB: '英国', DE: '德国', FR: '法国', NL: '荷兰', CA: '加拿大', AU: '澳大利亚', RU: '俄罗斯', IN: '印度', TR: '土耳其', MY: '马来西亚', TH: '泰国', VN: '越南', PH: '菲律宾', AE: '阿联酋', AR: '阿根廷', BR: '巴西' };
function splName(t) {
	if (!t) return '跟随全局';
	if (t === 'DIRECT') return '直连';
	if (t === 'PROXY') return '代理';
	if (t === 'REJECT' || t === 'REJECT-DROP') return '拒绝';
	return t;
}
const splPill = (t) => `<span class="pill${t ? ' on' : ''}">${esc(splName(t))}</span>`;
/* 覆写里你自己写的规则（用户 11/28：认出来显示在分流里，标「覆写里的」；跟分流撞了按你写的走；点「交给分流管」才搬过来）
 * 路由器 split_get 给 own：[{ k, ty, v, t, tag, src: f1|f2|nk, pri }]、ov：{ '种类:编号': { t, v, part } }（分流的这一条跟你写的撞了）
 * 带「# [名字]」的网址合成一个软件放软件栏；设备的固定 IP 对上了放设备栏；其他放网站栏 */
const SPL_SRC = { f1: 'OpenClash 自定义规则 · 优先匹配', f2: 'OpenClash 自定义规则 · 候补匹配', nk: 'Nikki 规则' };
const SPL_TY = { DOMAIN: '完整网址', 'DOMAIN-KEYWORD': '关键词', 'DOMAIN-REGEX': '正则', 'IP-CIDR': 'IP 段', 'IP-CIDR6': 'IP 段', 'SRC-IP-CIDR': '来源 IP', GEOIP: 'IP 归属地', GEOSITE: '网站分类', 'RULE-SET': '规则集', 'DST-PORT': '端口', 'PROCESS-NAME': '程序名' };
const splIsDom = (x) => x.ty === 'DOMAIN-SUFFIX' || x.ty === 'DOMAIN';
function splOwn() {
	const d = SPL.d, g = { app: [], site: [], dev: {} }, by = {}, ipMac = {};
	for (const x of d.devices || []) if (x.ip) ipMac[x.ip] = x.mac;
	for (const [mac, v] of Object.entries(d.dev || {})) if (v && v.ip && !ipMac[v.ip]) ipMac[v.ip] = mac;
	for (const x of d.own || []) {
		const ip = x.ty === 'SRC-IP-CIDR' && /^\d+\.\d+\.\d+\.\d+\/32$/.test(x.v) ? x.v.replace(/\/32$/, '') : '', mac = ip && ipMac[ip];
		if (mac) { const k = 'dev:' + mac; (by[k] = by[k] || { key: k, mac, name: x.v, t: x.t, items: [] }).items.push(x); g.dev[mac] = by[k]; continue; }
		if (splIsDom(x) && x.tag) { const k = 'app:' + x.tag + '|' + x.t; if (!by[k]) g.app.push((by[k] = { key: k, name: x.tag, t: x.t, items: [] })); by[k].items.push(x); continue; }
		const k = 'site:' + x.k;
		g.site.push((by[k] = { key: k, name: x.v, sub: SPL_TY[x.ty] ?? (x.ty === 'DOMAIN-SUFFIX' ? '' : x.ty), t: x.t, items: [x] }));
	}
	SPL.own = by;
	return g;
}
// 这条能不能交给分流管（跟路由器 split_own_move 一样的判断）：只有网址、能认出设备的来源 IP；去向要是直连、策略组或者不在订阅合集里的节点
function splOwnWhy(x, d) {
	if (!(x.t === 'DIRECT' || (d.groups || []).includes(x.t) || (d.nodes || []).some((n) => n.n === x.t && !n.p))) return `去向「${splName(x.t)}」不能在分流中选择`;
	if (splIsDom(x) || x.ty === 'SRC-IP-CIDR') return '';
	return (SPL_TY[x.ty] || x.ty) + ' 分流不支持这种写法';
}
// 撞车提示（分流自己的这一行下面）
/* 软件里的网址，网站栏或者自己加的软件也写了、去向不一样：那几个按它的走（网站 > 自己加的软件 > 软件；范围小的优先）。
 * 12/23：以前改了软件没用也不提示——用户路由器上网站里有 claude.ai，改软件 Claude 对它不生效 */
function splDup(k, id, t) {
	const d = SPL.d;
	if (!t || (k !== 'app' && k !== 'capp')) return '';
	const doms = k === 'app' ? (d.apps.find((a) => a.id === id) || {}).doms || [] : (d.capp[id] || {}).doms || [], hit = [];
	const see = (dm, to) => { if (to && to !== t && !hit.some((x) => x[0] === dm) && doms.some((x) => dm === x || dm.endsWith('.' + x))) hit.push([dm, to]); };
	for (const [dm, to] of Object.entries(d.site || {})) see(dm, to);
	if (k === 'app') for (const c of Object.values(d.capp || {})) for (const dm of c.doms || []) see(dm, c.t);
	if (!hit.length) return '';
	return `<span class="splov">${esc(hit.slice(0, 2).map((x) => x[0]).join('、'))}${hit.length > 2 ? ` 等 ${hit.length} 个` : ''} 单独设置为「${esc(splName(hit[0][1]))}」</span>`;
}
// 自己加的软件里全是家里局域网的名字（以前识别软件把 claude.ai.lan 认成了 ai.lan）：这条不起作用
const splLan = (ds) => ds.length > 0 && ds.every((x) => /(^|\.)(lan|local|localdomain|home|internal|arpa)$/.test(x));
function splOvLine(o) { return o ? `<span class="splov">${o.part ? `部分网址按覆写使用「${esc(splName(o.t))}」` : `覆写中设置为「${esc(splName(o.t))}」 以覆写为准`}</span>` : ''; }
/* 软件栏的搜索（用户 11/28：打字即出，内置软件扩到几百个，中文名、拼音、英文都能搜）：
 * 没搜的时候列自己加的、覆写里的、分流里已有的（内置的 + 从官网表里选过的）；搜的时候再加上官网「网址 → App」表里的（系统后台的不列），按像不像排，最多 60 个 */
function splScore(q, name, en, py, doms) {
	const n = String(name || '').toLowerCase(), p = String(py || '').split(' '), e = String(en || '').toLowerCase();
	if (n === q) return 100;
	if (n.startsWith(q)) return 90;
	if (n.includes(q)) return 80;
	if (p[1] && p[1].startsWith(q)) return 75;
	if (p[0] && p[0].startsWith(q)) return 70;
	if (e.split(/\s+/).some((w) => w.startsWith(q))) return 65;
	if (e.includes(q)) return 55;
	if (p[0] && p[0].includes(q)) return 50;
	if (q.length >= 3 && (doms || []).some((x) => x.includes(q))) return 40;
	return 0;
}
function splAppList() {
	const d = SPL.d, row = SPL.rowFn, ovOf = SPL.ovOf, q = String(SPL.q || '').trim().toLowerCase(), by = SPL.tbl ? SPL.tbl.byId : null, cats = (SPL.tbl && SPL.tbl.cats) || {};
	if (!q) return SPL.mine + SPL.ow.map((g) => row('own', g.key, g.name, g.items.map((x) => x.v).join('、'), g.t, '来自覆写')).join('') + d.apps.map((a) => row('app', a.id, a.name, '', d.app[a.id], '', ovOf('app', a.id))).join('');
	const hits = [];
	for (const [id, c] of Object.entries(d.capp || {})) { const sc = splScore(q, c.name, '', '', c.doms); if (sc) hits.push([sc + 1, row('capp', id, c.name, (c.doms || []).join('、'), c.t, '手动添加', ovOf('capp', id))]); }
	for (const g of SPL.ow) { const sc = splScore(q, g.name, '', '', g.items.map((x) => x.v)); if (sc) hits.push([sc + 1, row('own', g.key, g.name, g.items.map((x) => x.v).join('、'), g.t, '来自覆写')]); }
	const have = new Set();
	for (const a of d.apps) { have.add(a.id); const t = by && by.get(a.id), sc = splScore(q, a.name, t && t[2], t && t[4], a.doms); if (sc) hits.push([sc + 0.5, row('app', a.id, a.name, '', d.app[a.id], '', ovOf('app', a.id))]); }
	if (SPL.tbl) for (const a of SPL.tbl.apps) { if (a[3] === 'sys' || have.has(a[0])) continue; const sc = splScore(q, a[1], a[2], a[4], a[5]); if (sc) hits.push([sc, row('tapp', a[0], a[1], cats[a[3]] || '', '', '', null)]); }
	hits.sort((x, y) => y[0] - x[0]);
	return hits.length ? hits.slice(0, 60).map((x) => x[1]).join('') : `<div class="empty">${SPL.tbl ? '未找到' : '未找到 软件表正在下载'}</div>`;
}
// 开着「绕过中国大陆」时选了代理（用户 11/29 00:0x 定的清单；标签 12/02 17:0x 用户定统一写「可能受绕过大陆影响」，以前「部分直连」「大陆直连」会被当成识别出了大陆 IP）：中国大陆不让选（lock）；软件、网站、设备选的时候弹确认框（msg），列表那一行标出来（tag）
function splByp(k, id, t) {
	const d = SPL.d, b = d && d.byp, px = SPL_PX(d);
	if (!b || !b.on || !t || t === 'DIRECT' || k === 'own') return null;
	if ((d.fgn || []).includes(k + ':' + id)) return null; // 确定没有大陆网址（用户 12/23 选「只给有大陆网址的写」）
	const head = `${px} 已开启「绕过中国大陆」\n`;
	if (k === 'geo') return id === 'CN' ? { tag: '不生效', lock: `已开启「绕过中国大陆」 选择代理不生效\n如需走代理 请在 ${px} 中关闭` } : null;
	if (k === 'dev') return { tag: '可能受绕过大陆影响', msg: head + '设备访问大陆网站仍为直连' };
	if (b.fix === 'ocpass' || b.fix === 'pwproxy') return { tag: '可能受绕过大陆影响', msg: head + `网址将加入${b.fix === 'ocpass' ? '「不绕过」名单' : '代理列表 重启后生效'}\n自行查询 DNS 的 App（如微博）访问大陆 IP 的部分仍为直连` };
	if (b.fix === 'list') return { tag: '可能受绕过大陆影响', msg: head + '自行查询 DNS 的 App（如微博）访问大陆 IP 的部分仍为直连' };
	return { tag: '可能受绕过大陆影响', msg: head + `访问大陆 IP 的部分不走代理\n如需全部走代理 请在 ${px} 中关闭` };
}
// 还没生效的写什么时候生效：start 刚启动、busy 配置正在更新、mem 内存不够，路由器每分钟自己再试；别的要重启
const splWhen = (d, v) => d.why ? `稍后自动${v}` : `重启 ${SPL_PX(d)} 后${v}`;
function splPendHtml(d) {
	clearTimeout(SPL.pt);
	if (!d.pending) return '';
	const t = { start: `${SPL_PX(d)} 刚启动 1 分钟内自动生效`, busy: '配置正在更新 稍后自动生效', mem: '内存不足 稍后自动重试' }[d.why];
	// 自己会好的：开着这一页就隔一会儿看一次，好了提示自己收起来
	if (t) SPL.pt = setTimeout(async () => { if (page !== 'split' || document.hidden || document.querySelector('.modal')) { if (page === 'split') splRender(); return; } try { const n = await P('split_get', {}, 20000); if (page !== 'split') return; const ok = !n.pending; SPL.d = n; splRender(); if (ok) toast('分流已生效'); } catch (e) { if (page === 'split') splRender(); } }, 15000);
	return `<div class="notice w splpend" data-k="splpend" style="margin-top:12px"><span>${t || `重启 ${SPL_PX(d)} 后生效`}</span>${!t || d.why === 'mem' ? '<button class="btn sm" id="splRs" type="button">现在重启</button>' : ''}</div>`;
}
// 选了代理时弹确认框：点「照样设置」才保存
async function splBypOk(k, id, t, name, doms) {
	const w = splByp(k, id, t);
	if (!w || !w.msg) return true;
	// 还不知道有没有大陆网址：先问路由器，确定没有就不弹
	if (doms && doms.length) try { if ((await P('split_get', { cn: doms }, 12000)).cn === false) return true; } catch (e) { /* 问不到：照旧弹 */ }
	return confirmBox(`「${name}」走${splName(t)}`, w.msg, '仍然设置', false, { compact: true });
}
function splRows() {
	const d = SPL.d, own = splOwn(), OWN = '来自覆写';
	const row = (k, id, name, sub, t, tag, ov) => { const w = splByp(k, id, t); return `<button class="file splrow" type="button" data-sk="${k}" data-sid="${esc(id)}"><div style="flex:1;min-width:0"><b class="splnm"><span class="ell">${esc(name)}</span>${tag ? `<span class="spltag${tag === OWN ? ' own' : ''}">${tag}</span>` : ''}${w ? `<span class="spltag own">${w.tag}</span>` : ''}</b>${sub ? `<span class="muted ell" style="display:block;font-size:12.5px">${esc(sub)}</span>` : ''}${splOvLine(ov)}${ov ? '' : splDup(k, id, t)}${k === 'capp' && splLan((d.capp[id] || {}).doms || []) ? '<span class="splov">网址无效 不生效 可删除</span>' : ''}</div>${splPill(t)}</button>`; };
	const ovOf = (k, id) => (d.ov || {})[k + ':' + id];
	if (SPL.tab === 'app') {
		const mine = Object.entries(d.capp || {}).map(([id, c]) => row('capp', id, c.name, (c.doms || []).join('、'), c.t, '手动添加', ovOf('capp', id))).join('');
		const ow = own.app.map((g) => row('own', g.key, g.name, g.items.map((x) => x.v).join('、'), g.t, OWN)).join('');
		// 识别软件能看到设备访问了哪些网站：仅主账号可以用
		const owner = ME_ROLE.role !== 'sub', n = SPL.tbl ? SPL.tbl.apps.filter((a) => a[3] !== 'sys').length : 0;
		SPL.rowFn = row; SPL.ovOf = ovOf; SPL.mine = mine; SPL.ow = own.app;
		return `<div class="btngrid spltop${owner ? '' : ' one'}">${owner ? '<button class="btn sm" type="button" data-sa="learn">识别软件</button>' : ''}<button class="btn sm" type="button" data-sa="capp">添加软件</button></div>
			<input class="input splq" id="splQ" type="search" placeholder="${n ? `搜索软件 共 ${n} 个` : '搜索软件'}" value="${esc(SPL.q || '')}" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="搜索软件">
			<section class="card list" id="splAL" style="margin-top:10px">${splAppList()}</section>`;
	}
	if (SPL.tab === 'site') {
		const l = Object.entries(d.site || {});
		const ow = own.site.map((g) => row('own', g.key, g.name, g.sub, g.t, OWN)).join('');
		return `<div class="btngrid spltop one"><button class="btn sm" type="button" data-sa="site">添加网站</button></div>
			<section class="card list" style="margin-top:12px">${l.length || ow ? l.map(([dm, t]) => row('site', dm, dm, '包含子域名', t, '', ovOf('site', dm))).join('') + ow : '<div class="empty">暂无网站</div>'}</section>`;
	}
	// 国家地区（用户 11/28 去掉）：只列以前设过的，方便改回跟随全局；都改回去了这一栏就没了
	if (SPL.tab === 'geo') return `<section class="card list" style="margin-top:12px">${d.geos.filter((g) => d.geo[g.id]).map((g) => row('geo', g.id, g.name, '', d.geo[g.id])).join('')}</section>`;
	// 设备：设了分流的在前，再按在线、名字
	const seen = {}, list = [];
	for (const x of d.devices) { seen[x.mac] = 1; list.push(x); }
	for (const [mac, v] of Object.entries(d.dev)) if (!seen[mac]) list.push({ mac, name: v.name, ip: v.ip, online: false });
	// 覆写里写了这台设备（来源 IP 对上了）也排在前面；分流没设过的，这一行就是覆写里的那条
	const set = (m) => !!(d.dev[m] || own.dev[m]);
	list.sort((a, b) => (set(b.mac) - set(a.mac)) || (b.online - a.online) || String(a.name || '').localeCompare(String(b.name || '')));
	const sub = (x) => (d.dev[x.mac]?.ip || x.ip || '') + (x.online ? '' : (x.ip || d.dev[x.mac]?.ip ? ' · ' : '') + '离线');
	return `<section class="card list" style="margin-top:12px">${list.length ? list.map((x) => (!d.dev[x.mac] && own.dev[x.mac] ? row('own', own.dev[x.mac].key, x.name || x.mac, sub(x), own.dev[x.mac].t, OWN) : row('dev', x.mac, x.name || x.mac, sub(x), d.dev[x.mac]?.t, '', ovOf('dev', x.mac)))).join('') : '<div class="empty">暂无设备</div>'}</section>`;
}
function splRender() {
	const d = SPL.d;
	if (!d) return;
	if (!d.kind) { $('splBody').innerHTML = '<section class="card empty" style="margin-top:12px">没有正在使用的代理插件</section>'; return; }
	const cap = d.cap || {};
	// PassWall 主节点不是分流类型：先问一次，点了新建分流节点（默认走原来的节点），原设置备份（用户 11/28）
	if (cap.need === 'shunt') {
		$('splBody').innerHTML = `<section class="card" style="margin-top:12px"><b style="display:block;margin-bottom:6px">${esc(SPL_PX(d))} 的主节点需要更换为分流节点</b><p class="muted" style="margin:0 0 12px">当前使用「${esc(cap.cur || '未选择')}」</p><button class="btn primary" id="splPrep" type="button" style="width:100%">更换为分流节点</button></section>`;
		return;
	}
	// 节点、策略组没了（订阅更新后）：合成一条，重新选过就没了，点 × 不再显示（用户 12/23：「怎么一直在？不能直接取消吗？」）
	const ml = (d.moved || []).map((x) => `<div>${x.node ? '节点' : '策略组'}「${esc(x.g)}」已不存在 ${x.to && x.to !== 'PROXY' ? `暂时走同地区的「${esc(x.to)}」` : `已改走代理（${esc(d.main || '主策略组')}）`}</div>`).join('');
	const mv = ml ? `<div class="notice w splmv" data-k="splmv" style="margin-top:12px"><div class="splmvl">${ml}</div><button class="splx" type="button" id="splMvX" aria-label="不再提示"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>` : '';
	// 选的节点连不上，暂时改走主策略组（11/27 全面检查第 14 条）
	// 用户 11/28：只换同地区同名的（去掉编号后一样），都挂了不换
	const nd = Object.entries(d.nd || {}).map(([n, x]) => `<div class="notice w" style="margin-top:12px">${splBack(x) ? `节点「${esc(n)}」已恢复 ${splLeft(x)}切回 暂时走「${esc(x.to)}」` : `节点「${esc(n)}」无法连接 ${x && x.to ? `暂时走「${esc(x.to)}」` : '同地区的节点也无法连接 暂不切换'}`}</div>`).join('');
	// 国家地区这一栏只有设过的才显示（用户 11/28：没设过的看不到；设过的照常生效）
	const geo = Object.values(d.geo || {}).some(Boolean);
	if (!geo && SPL.tab === 'geo') SPL.tab = 'dev';
	$('splBody').innerHTML = `${splPendHtml(d)}
		${d.live || !splClash(d) ? '' : `<div class="notice" style="margin-top:12px">${SPL_PX(d)} 未运行 策略组来自配置文件 暂时不能选择节点</div>`}${nd}${mv}${splPvHtml(d)}
		${cap.dev === false && SPL.tab === 'dev' ? `<div class="notice" style="margin-top:12px">这个版本的 ${esc(SPL_PX(d))} 不支持按设备分流 请升级后再设置</div>` : ''}
		<div class="spltabs${geo ? '' : ' three'}" id="splTab" data-k="spltab" role="tablist">${[['dev', '设备'], ['app', '软件'], ['site', '网站'], ...(geo ? [['geo', '国家地区']] : [])].map(([k, t]) => `<button type="button" role="tab" aria-selected="${SPL.tab === k}" class="${SPL.tab === k ? 'on' : ''}" data-st="${k}">${t}</button>`).join('')}</div>
		${splRows()}`;
}
// 选的单个节点：现在多少毫秒、挂了换哪个（先同名、再同地区，都挂了不换）+ 最近切换（跟特色功能「节点自动切换」一样，用户 11/28）
const splMD = (t) => { const x = new Date(t * 1000); return `${x.getMonth() + 1}/${x.getDate()} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
// 原节点已经通了、在等换回（left 秒；连着的那一分钟内没断才算）
const splBack = (x) => !!(x && x.to && x.left != null);
const splLeft = (x) => { const m = Math.max(1, Math.ceil(x.left / 60)); return m >= 60 ? `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分钟` : ''}后` : `${m} 分钟后`; };
function splPvHtml(d) {
	const pv = d.pv || [], sw = (d.swl || []).slice(0, 5);
	if (!pv.length && !sw.length) return '';
	// 正连不上的：右边写「连不上」，下面写现在走哪个（跟顶上那条说的一样）
	// 又通了、在等换回的：右边写毫秒，下面写还要等多久，点「现在换回」不等（用户 12/23）
	const row = (x) => { const b = (d.nd || {})[x.n]; if (splBack(b)) return `<div class="splpv"><b class="ell">${esc(x.n)}</b><span class="okc">${x.d ? x.d + ' ms' : '已恢复'}</span></div><div class="splpvn splpvk muted"><span>暂时走「${esc(b.to)}」 ${splLeft(b)}切回</span><button class="btn sm" type="button" data-spback="${esc(x.n)}">立即切回</button></div>`; return `<div class="splpv"><b class="ell">${esc(x.n)}</b><span class="${b ? 'splbad' : 'muted'}">${b ? '无法连接' : x.d ? x.d + ' ms' : '未测试'}</span></div><div class="splpvn muted">${b ? (b.to ? `暂时走「${esc(b.to)}」` : '同地区的节点也无法连接 暂不切换') : x.to ? `失效时切换到「${esc(x.to)}」${x.td ? ' ' + x.td + ' ms' : ''}` : x.sibs ? '同地区的节点均未测通 失效时暂不切换' : '没有同地区的节点 失效时不切换'}</div>`; };
	const log = sw.length ? `<div class="mgt" style="margin:12px 0 4px">最近切换</div>${sw.map((x) => `<div class="splsw"><span class="muted">${splMD(x.at)}</span><span class="ell">${esc(x.a)} → ${esc(x.b)}</span></div>`).join('')}` : '';
	// 收成一行（用户 12/23：上面占了半个屏幕）：几个节点、有没有连不上的，点开看每个节点挂了换谁和最近切换
	const bad = pv.filter((x) => (d.nd || {})[x.n] && !splBack(d.nd[x.n])).length, wait = pv.filter((x) => splBack((d.nd || {})[x.n])).length, open = !!SPL.pvOpen;
	const sum = !pv.length ? '' : bad ? `<span class="splbad">${bad} 个无法连接</span>` : wait ? `<span class="splbad">${wait} 个等待切回</span>` : `<span class="okc">${pv.length} 个均正常</span>`;
	return `<section class="card splpvc" data-k="splpvc" style="margin-top:12px"><button class="splpvh" type="button" id="splPvH" aria-expanded="${open}"><b>选择的节点</b>${sum}<span class="splpva${open ? ' open' : ''}" aria-hidden="true">›</span></button><div class="splpvw${open ? ' on' : ''}"${open ? '' : ' inert'}><div><div class="splpvb">${pv.map(row).join('')}${log}</div></div></div></section>`;
}
// 选去向（用户 11/29 03:39–03:44 选方案 A）：上面只有「跟随全局」「直连」（只能选直连 / 代理的插件多一个「代理」）；下面是节点：搜索、地区小按钮、按地区分组、按延迟排。
// 策略组和「代理」不再列（PassWall 的负载均衡 / 自动选择组一样，用户 11/29 03:5x 定）：已经选了的照常生效，最上面写「现在走 X」。extra：底下多几个按钮（改网址、删除）
const splMsC = (x) => (x < 100 ? 'g' : x < 250 ? 'y' : 'r');
async function splChoose(title, cur, extra, lock) {
	// 订阅合集（proxy-providers）里的节点规则里不能直接写：灰掉（路由器 sp_nodes 标 p:1）；lock：只能选跟随全局、直连（开着绕过中国大陆时的中国大陆）
	const d = SPL.d, cap = d.cap || {}, c = cur || '', nodes = cap.two ? [] : d.nodes || [];
	const two = !!(cap.two && d.main), tops = [['', '跟随全局'], ['DIRECT', '直连'], ...(two ? [['PROXY', '代理']] : [])];
	const isNode = nodes.some((n) => n.n === c), known = tops.some(([t]) => t === c) || isNode;
	const nowName = c === 'PROXY' && d.main ? `代理（${d.main}）` : splName(c);
	const top = tops.map(([t, n]) => { const off = !!lock && t === 'PROXY'; return `<button class="spctb${t === c ? ' on' : ''}" type="button"${off ? ' disabled' : ` data-v="o:${esc(t)}"`}>${esc(n)}${t === c ? '<span class="splck">✓</span>' : ''}</button>`; }).join('');
	// 选着的节点：挂了先换哪个（路由器 pv 算好的，先同名再同地区，用户 11/28）；路由器还没算出来就不显示，免得写错
	const pv = isNode ? (d.pv || []).find((x) => x.n === c) : null, nxt = pv && pv.to;
	// 点这张卡片：「挂了不换到这些节点」勾选页（用户 11/29 选 C1；名单跟特色功能「节点自动切换」共用）
	const sk = d.skip || [], skL = sk.length ? `不切换到 ${sk.length} 个 ${sk.join('、')}` : '失效时不切换到这些节点';
	const fb = isNode ? `<button class="spcfb" type="button" data-v="skip"><span class="spcfbt">${pv ? `<b class="ell">${nxt ? `失效时先切换到「${esc(nxt)}」` : pv.sibs ? '同地区的节点均未测通 失效时暂不切换' : '没有同地区的节点 失效时不切换'}</b>` : ''}<span class="${pv ? 'muted ' : ''}ell">${esc(skL)}</span></span><span class="spcgo" aria-hidden="true">›</span></button>` : '';
	// 节点按地区分组：节点多的地区在前，认不出地区的放最后；组里按延迟排，连不上的放后面
	const by = {}, live = splClash(d) && d.live;
	for (const n of nodes) (by[n.reg] = by[n.reg] || []).push(n);
	const regs = Object.keys(by).sort((a, b) => (a === '?') - (b === '?') || by[b].length - by[a].length);
	const rn = (r) => SPL_REG[r] || (r === '?' ? '其他' : r);
	const ms = (n) => n.p ? '<span class="spcms x">订阅合集中的不能选择</span>' : n.d > 0 ? `<span class="spcms ${splMsC(n.d)}">${n.d} ms</span>` : live && n.d === 0 ? '<span class="spcms x">无法连接</span>' : '';
	const row = (n) => { const sel = n.n === c, off = n.p || !!lock; return `<button class="spcn${sel ? ' on' : ''}${live && n.d === 0 && !n.p ? ' dim' : ''}" type="button" data-q="${esc((n.n + ' ' + rn(n.reg)).toLowerCase())}"${off ? ' disabled' : ` data-v="o:${esc(n.n)}"`}><span class="ell">${esc(n.n)}</span>${n.n === nxt ? '<span class="spctag">失效时切换到它</span>' : ''}${sk.includes(n.n) ? '<span class="spctag no">不切换</span>' : ''}${ms(n)}${sel ? '<span class="splck">✓</span>' : ''}</button>`; };
	const ord = (l) => l.slice().sort((a, b) => (!!a.p - !!b.p) || ((a.d > 0 ? a.d : 1e9) - (b.d > 0 ? b.d : 1e9)));
	const list = regs.map((r) => `<div class="spcg" data-rg="${esc(r)}"><div class="mgt">${esc(rn(r))}</div><div class="spcrows">${ord(by[r]).map(row).join('')}</div></div>`).join('');
	const chips = regs.length > 1 ? `<div class="chips spcchips"><button class="chip on" type="button" data-rf="">全部 ${nodes.length}</button>${regs.map((r) => `<button class="chip" type="button" data-rf="${esc(r)}">${esc(rn(r))} ${by[r].length}</button>`).join('')}</div>` : '';
	const nsec = nodes.length ? `<div class="spcst"><b>节点</b><span class="muted">${live ? '按延迟排序 · ' : ''}${nodes.length} 个</span></div>
		<div class="spcsticky"><input class="input spcq" type="search" placeholder="搜索节点名或地区" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="搜索节点名或地区">${chips}</div>
		<div class="spclist">${list}<div class="empty spcnone" hidden>未找到</div></div>` : '';
	const v = await modal(`<div class="sheethead spchead"><h3 class="ell" style="margin:0">${esc(title)}</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		${cap.lim ? `<p class="muted splim">${esc(cap.lim).replace(/\n/g, '<br>')}${two ? `<br>代理使用「${esc(d.main)}」` : ''}</p>` : ''}${lock ? `<div class="notice w splim">${esc(lock).replace(/\n/g, '<br>')}</div>` : ''}
		${c && !known ? `<div class="notice splim spcnow">当前使用「${esc(nowName)}」<br>更改后无法再选择它</div>` : ''}
		<div class="spctop${two ? ' three' : ''}">${top}</div>${fb}${nsec}
		${extra ? `<div class="cfoot"><div class="btngrid">${extra.map(([k, t, danger]) => `<button class="btn${danger ? ' danger' : ''}" type="button" data-v="x:${k}">${t}</button>`).join('')}</div></div>` : ''}`, (m) => {
		splStick(m);
		const q = m.querySelector('.spcq'); let rf = '';
		const apply = () => {
			const s = (q.value || '').trim().toLowerCase(); let any = 0;
			m.querySelectorAll('.spcg').forEach((g) => {
				let n = 0;
				g.querySelectorAll('.spcn').forEach((b) => { const ok = (!rf || g.dataset.rg === rf) && (!s || b.dataset.q.includes(s)); b.hidden = !ok; n += ok; });
				g.hidden = !n; any += n;
			});
			m.querySelector('.spcnone').hidden = !!any;
		};
		if (q) q.oninput = apply;
		m.querySelectorAll('[data-rf]').forEach((b) => { b.onclick = () => { rf = b.dataset.rf; m.querySelectorAll('[data-rf]').forEach((x) => x.classList.toggle('on', x === b)); apply(); }; });
		// 再打开时滚到选着的节点（在下面看不到的话，用户 11/29 03:44）
		const on = m.querySelector('.spcn.on'), box = m.querySelector('.modalbox');
		if (on && box) requestAnimationFrame(() => { const r = on.getBoundingClientRect(), br = box.getBoundingClientRect(); if (r.bottom > br.bottom - 8) box.scrollTop += r.top - br.top - br.height / 2 + r.height / 2; });
	});
	if (v === 'skip') { await splSkipEdit(nodes, c); return splChoose(title, cur, extra, lock); }
	if (typeof v !== 'string') return null;
	if (v.startsWith('x:')) return { x: v.slice(2) };
	if (!v.startsWith('o:')) return null;
	return { t: v.slice(2) };
}
/* 「挂了不换到这些节点」（用户 11/29 02:11「同一国家同一地区，我不想让它切到哪个节点」；03:20 定一个名单两处都能设：分流选节点那页 + 特色功能「节点自动切换」）。
 * nodes：[{ n, d, reg?, p? }]；cur：正在用的（不能勾）。订阅里没有了的名字照样留着，放最上面一组，自己去掉。存到路由器 node_skip，返回新的名单 */
// 选去向、挂了不换到：标题那一行（关闭 / 完成）往下滑时固定在顶上，搜索框接在它下面（用户 11/29 14:14：只能滑回最上面才点得到「完成」）
function splStick(m) {
	const hd = m.querySelector('.spchead'), st = m.querySelector('.spcsticky');
	if (!hd || !st) return;
	// 吸顶的参照是弹窗的内容区（上面有 22px 留白）：标题贴着弹窗顶，搜索框贴着标题下沿
	const f = () => { st.style.top = (hd.offsetHeight - 22) + 'px'; };
	f();
	if (window.ResizeObserver) new ResizeObserver(f).observe(hd);
}
async function splSkipEdit(nodes, cur, have) {
	const sk = new Set(have || (SPL.d && SPL.d.skip) || []), names = new Set(nodes.map((n) => n.n));
	const gone = [...sk].filter((n) => !names.has(n));
	const by = {};
	for (const n of nodes) if (!n.p) (by[n.reg || ''] = by[n.reg || ''] || []).push(n);
	const regs = Object.keys(by).sort((a, b) => (a === '?' || a === '') - (b === '?' || b === '') || by[b].length - by[a].length);
	const rn = (r) => (r ? SPL_REG[r] || (r === '?' ? '其他' : r) : '节点');
	const ms = (x) => (x.d > 0 ? `<span class="spcms ${splMsC(x.d)}">${x.d} ms</span>` : '');
	const row = (x, isGone) => { const now = x.n === cur; return `<button class="spcn spck" type="button" data-sn="${esc(x.n)}" data-q="${esc((x.n + ' ' + rn(x.reg)).toLowerCase())}"${now ? ' disabled' : ''}><span class="spbox${sk.has(x.n) ? ' on' : ''}" aria-hidden="true"></span><span class="ell">${esc(x.n)}</span>${now ? '<span class="spcms x">正在使用</span>' : isGone ? '<span class="spcms x">订阅中已不存在</span>' : ms(x)}</button>`; };
	const list = (gone.length ? `<div class="spcg"><div class="mgt">订阅中已不存在</div><div class="spcrows">${gone.map((n) => row({ n }, true)).join('')}</div></div>` : '')
		+ regs.map((r) => `<div class="spcg"><div class="mgt">${esc(rn(r))}</div><div class="spcrows">${by[r].map((x) => row(x)).join('')}</div></div>`).join('');
	const v = await modal(`<div class="sheethead spchead"><h3 class="ell" style="margin:0">失效时不切换到这些节点</h3><button class="btn sm primary" type="button" data-ok>完成</button></div>
		<p class="muted splim">与特色功能「节点自动切换」共用</p>
		<div class="spcsticky"><input class="input spcq" type="search" placeholder="搜索节点名或地区" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="搜索节点名或地区"></div>
		<div class="spclist">${list || '<div class="empty">无节点</div>'}<div class="empty spcnone" hidden>未找到</div></div>`, (m, close) => {
		splStick(m);
		m.querySelectorAll('[data-sn]').forEach((b) => { b.onclick = () => { const n = b.dataset.sn, on = !sk.has(n); if (on) sk.add(n); else sk.delete(n); b.querySelector('.spbox').classList.toggle('on', on); b.setAttribute('aria-pressed', on); }; b.setAttribute('aria-pressed', sk.has(b.dataset.sn)); });
		const q = m.querySelector('.spcq');
		q.oninput = () => { const s = q.value.trim().toLowerCase(); let any = 0; m.querySelectorAll('.spcg').forEach((g) => { let k = 0; g.querySelectorAll('.spcn').forEach((b) => { const ok = !s || b.dataset.q.includes(s); b.hidden = !ok; k += ok; }); g.hidden = !k; any += k; }); m.querySelector('.spcnone').hidden = !!any; };
		m.querySelector('[data-ok]').onclick = () => close('ok');
	});
	if (v !== 'ok') return null;
	try {
		const r = await P('node_skip', { skip: [...sk] }, 15000);
		if (SPL.d) SPL.d.skip = r.skip;
		if (typeof ASW !== 'undefined' && ASW.st) ASW.st.skip = r.skip;
		toast(r.skip.length ? `失效时不切换到 ${r.skip.length} 个节点` : '已清空 任意节点失效时都可切换');
		return r.skip;
	} catch (e) { toast(e.message, true); return null; }
}
async function splSave(body, ok) {
	try { SPL.d = await P('split_set', body, 30000); splRender(); if (ok) toast(ok); return true; }
	// 出错（比如等太久超时）时路由器可能已经改好了：再读一次，免得要下拉刷新才看得到（用户 11/29 02:10）
	catch (e) { toast(e.message, true); P('split_get', {}, 20000).then((d) => { if (page === 'split') { SPL.d = d; splRender(); } }).catch(() => {}); return false; }
}
// 分流的这一条跟覆写里你写的撞了的那几条（跟路由器 sp_conflicts 一样：网址一样、你写的包住它、它包住你写的；设备看固定 IP）
const splCov = (a, b) => a === b || a.endsWith('.' + b);
function splOvKeys(k, id) {
	const d = SPL.d, ip = k === 'dev' ? d.dev[id]?.ip : '';
	const doms = k === 'site' ? [id] : k === 'capp' ? d.capp[id]?.doms || [] : k === 'app' ? d.apps.find((a) => a.id === id)?.doms || [] : [];
	return (d.own || []).filter((x) => x.pri && (k === 'dev' ? ip && x.ty === 'SRC-IP-CIDR' && x.v === ip + '/32' : splIsDom(x) && doms.some((dm) => splCov(dm, x.v) || (x.ty === 'DOMAIN-SUFFIX' && splCov(x.v, dm))))).map((x) => x.k);
}
// 点「覆写里的」那一行：写在哪、走哪、原文；能搬的给「交给分流管」
async function splOwnCard(key) {
	const d = SPL.d, g = SPL.own && SPL.own[key];
	if (!g) return;
	const why = g.items.map((x) => splOwnWhy(x, d)), canN = why.filter((x) => !x).length;
	const src = [...new Set(g.items.map((x) => SPL_SRC[x.src] || x.src))].join('\n');
	const v = await modal(`<h3 class="ell" style="margin:0 0 10px">${esc(g.name)}</h3>
		<div class="splown"><div><span class="muted">写在</span><span style="white-space:pre-line">${esc(src)}</span></div><div><span class="muted">走</span><span class="ell">${esc(splName(g.t))}</span></div></div>
		<pre class="splraw">${esc(g.items.map((x) => x.ty + ',' + x.v + ',' + x.t).join('\n'))}</pre>
		${canN ? '' : `<div class="notice" style="margin-top:10px">${esc(why[0])}</div>`}
		<div class="btngrid${canN ? '' : ' one'}" style="margin:14px 0 0"><button class="btn" data-v="close">关闭</button>${canN ? '<button class="btn primary" data-v="move">改由分流管理</button>' : ''}</div>`, null, { compact: true });
	if (v === 'move') splOwnMove(g.items.filter((x, i) => !why[i]).map((x) => x.k));
}
async function splOwnMove(keys) {
	if (!keys.length) return;
	if (!(await confirmBox('改由分流管理', '从覆写中删除这几行 改在分流中管理 原文件自动备份', '改由分流管理', false, { compact: true }))) return;
	try {
		const r = await P('split_own_move', { keys }, 30000);
		SPL.d = r; splRender();
		const sk = r.skip || [];
		toast(`已改由分流管理 ${r.movedN || 0} 条` + (r.pending ? ' ' + splWhen(r, '生效') : '') + (sk.length ? ` ${sk.length} 条无法迁移 ${sk[0]}` : ''));
	} catch (e) { toast(e.message, true); }
}
async function splPick(k, id) {
	const d = SPL.d;
	if (k === 'own') return splOwnCard(id);
	// 跟覆写里你写的撞了：先问要不要交给分流管（用户 11/28）。全撞了在分流里改不生效，只给「取消」；部分撞了能「改没撞的网址」（用户 11/28 02:3x 选）
	const ov = (d.ov || {})[k + ':' + id];
	if (ov) {
		const keys = splOvKeys(k, id), nm = k === 'app' ? d.apps.find((a) => a.id === id)?.name : k === 'capp' ? d.capp[id]?.name : k === 'site' ? id : (d.devices.find((x) => x.mac === id)?.name || d.dev[id]?.name || id);
		const v = await modal(`<h3 class="ell" style="margin:0 0 10px">${esc(nm || id)}</h3><div class="notice w">${ov.part ? `部分网址按覆写使用「${esc(splName(ov.t))}」` : `覆写中设置为「${esc(splName(ov.t))}」 以覆写为准`}</div>
			<div class="btngrid" style="margin:14px 0 0">${ov.part ? '<button class="btn" data-v="edit">修改未冲突的网址</button>' : '<button class="btn" data-v="close">取消</button>'}<button class="btn primary" data-v="move"${keys.length ? '' : ' disabled'}>改由分流管理</button></div>`, null, { compact: true });
		if (v === 'move') return splOwnMove(keys);
		if (v !== 'edit') return;
	}
	if (k === 'capp') return splCappEdit(id);
	const name = k === 'app' ? d.apps.find((a) => a.id === id)?.name : k === 'geo' ? d.geos.find((g) => g.id === id)?.name : k === 'site' ? id : (d.devices.find((x) => x.mac === id)?.name || d.dev[id]?.name || id);
	const cur = k === 'dev' ? d.dev[id]?.t || '' : d[k][id] || '';
	const r = await splChoose(name, cur, k === 'site' ? [['edit', '修改网址'], ['del', '删除', true]] : null, k === 'geo' ? splByp('geo', id, 'PROXY')?.lock : null);
	if (!r) return;
	if (r.x === 'del') { if (await confirmBox('删除 ' + id, '这个网站以后跟随全局', '删除', true)) splSave({ site: { d: id, t: '' } }, '已删除'); return; }
	if (r.x === 'edit') { const nd = await promptBox('修改网址', '比如 example.com', id); if (nd && nd !== id) splSave({ site: { d: nd, old: id, t: cur } }, '网址已修改'); return; }
	if (r.t === cur) return;
	if (!(await splBypOk(k, id, r.t, name, k === 'site' ? [id] : k === 'app' ? d.apps.find((a) => a.id === id)?.doms : null))) return;
	const body = k === 'dev' ? { dev: { mac: id, ip: d.devices.find((x) => x.mac === id)?.ip, name, t: r.t } } : { [k]: k === 'site' ? { d: id, t: r.t } : { id, t: r.t } };
	splSave(body, `已设置 ${name} → ${splName(r.t)}`);
}
// 网址：一行一个，也可以用空格、逗号隔开
const splDoms = (s) => String(s || '').split(/[\s,，、;；]+/).map((x) => x.trim()).filter(Boolean);
async function splSiteAdd() {
	const v = await promptBox('添加网站', '网址 如 example.com');
	if (!v) return;
	const l = splDoms(v);
	if (!l.length) return;
	const r = await splChoose(l.length > 1 ? l.length + ' 个网站的去向' : l[0] + ' 的去向', '');
	if (!r || r.x || !r.t) return;
	for (const dm of l) if (!(await splSave({ site: { d: dm, t: r.t } }))) return;
	toast(`已添加 ${l.length > 1 ? l.length + ' 个网站' : l[0]}`);
}
// 添加或修改自己的软件：名字 + 网址（学习模式认出来的网址会填进来）
function splCappForm(c) {
	return modal(`<div class="sheethead"><h3 style="margin:0">${c && c.id ? '修改软件' : '添加软件'}</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		<div class="cscroll"><div class="mgt" style="margin:0 2px 6px">名字</div><input class="input" data-cn maxlength="20" placeholder="如 我的游戏" value="${esc(c?.name || '')}">
		<div class="mgt" style="margin:12px 2px 6px">网址</div><textarea class="input" data-cd rows="5" placeholder="每行一个 如&#10;game.example.com&#10;cdn.example.com" autocapitalize="off" spellcheck="false">${esc((c?.doms || []).join('\n'))}</textarea></div>
		<div class="cfoot"><div class="btngrid"><button class="btn" data-v="close">取消</button><button class="btn primary" data-ok>${c && c.id ? '保存' : '下一步'}</button></div></div>`,
	(m, close) => { m.querySelector('[data-ok]').onclick = () => close({ name: m.querySelector('[data-cn]').value.trim(), doms: splDoms(m.querySelector('[data-cd]').value) }); });
}
async function splCappAdd(pre) {
	const f = await splCappForm(pre || null);
	if (!f || typeof f !== 'object') return;
	if (!f.name) return toast('输入软件名', true);
	if (!f.doms.length) return toast('至少输入一个网址', true);
	const r = await splChoose(f.name + ' 的去向', '');
	if (!r || r.x) return;
	if (!(await splBypOk('capp', '', r.t, f.name, f.doms))) return;
	splSave({ capp: { name: f.name, doms: f.doms, t: r.t } }, '已添加 ' + f.name);
}
async function splCappEdit(id) {
	const c = SPL.d.capp?.[id]; if (!c) return;
	const r = await splChoose(c.name, c.t || '', [['edit', '修改名字和网址'], ['del', '删除', true]]);
	if (!r) return;
	if (r.x === 'del') { if (await confirmBox('删除 ' + c.name, '这个软件的网址以后跟随全局', '删除', true)) splSave({ capp: { id, del: true } }, '已删除'); return; }
	if (r.x === 'edit') { const f = await splCappForm({ id, ...c }); if (f && typeof f === 'object') splSave({ capp: { id, name: f.name, doms: f.doms } }, '已保存'); return; }
	if (r.t === (c.t || '')) return;
	if (!(await splBypOk('capp', id, r.t, c.name, c.doms))) return;
	splSave({ capp: { id, t: r.t } }, `已设置 ${c.name} → ${splName(r.t)}`);
}
/* 识别软件：选设备 → 路由器记 3 分钟它访问的网址（实时日志 + 连接列表，按 MAC 认 IPv4 和 IPv6）→ 按官网的「网址 → App」表认出软件，
 * 认不出的按主域名合在一起，勾选后加成自己的软件；系统后台的网址、不经过代理的 IP 单独一组默认收起；每秒刷新，上面有搜索框（用户 11/28） */
const SPL_2LD = /\.(com|net|org|gov|edu|co|ac|or|ne|go)\.(cn|hk|tw|jp|kr|uk|au|sg|my|th|in|nz|br)$/;
function splBase(h) { const p = h.split('.'); return p.slice(SPL_2LD.test(h) ? -3 : -2).join('.'); }
// 官网的「网址 → App」表：路由器下载在内存里，面板按版本存在手机里（版本一样就不再传）
function splTbl() {
	if (SPL.tbl && (!SPL.d?.av || SPL.tbl.v === SPL.d.av)) return Promise.resolve(SPL.tbl);
	// 同时几处要表只问一次
	return (SPL.tblP = SPL.tblP || splTblGet().finally(() => { SPL.tblP = null; }));
}
async function splTblGet() {
	let c = null, t = null;
	try { c = JSON.parse(localStorage.getItem('rp_apps') || 'null'); } catch (e) {}
	try {
		const r = await P('split_apps', { v: (c && c.v) || '' }, 30000);
		if (r.same && c) t = c;
		else if (r.apps) { t = { v: r.v, cats: r.cats || {}, apps: r.apps }; try { localStorage.setItem('rp_apps', JSON.stringify(t)); } catch (e) {} }
		else t = c;
	} catch (e) { t = c; }
	if (!t || !Array.isArray(t.apps)) return null;
	const idx = new Map(), byId = new Map();
	for (const a of t.apps) { byId.set(a[0], a); for (const dm of a[5] || []) idx.set(dm, a); }
	SPL.tbl = { ...t, idx, byId };
	return SPL.tbl;
}
// 认网址：先看分流里已经有的软件（内置的、从表里选过的），再看官网的表。按最长的后缀认
function splKnown(h) {
	for (const a of SPL.d.apps || []) for (const dm of a.doms || []) if (h === dm || h.endsWith('.' + dm)) return { id: a.id, name: a.name, cat: '' };
	const ix = SPL.tbl && SPL.tbl.idx;
	if (!ix) return null;
	const p = h.split('.');
	for (let i = 0; i < p.length - 1; i++) { const a = ix.get(p.slice(i).join('.')); if (a) return { id: a[0], name: a[1], en: a[2], cat: a[3], py: a[4] }; }
	return null;
}
async function splLearn() {
	const d = SPL.d, devs = (d.devices || []).filter((x) => x.online && x.ip);
	if (!devs.length) return toast('无在线设备', true);
	const v = await modal(`<div class="sheethead"><h3 style="margin:0">选择要识别的设备</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		<div class="cscroll"><div class="mgrp"><div class="mlist">${devs.map((x) => `<button class="mact" type="button" data-v="d:${esc(x.mac)}"><span><b class="ell" style="display:block">${esc(x.name || x.mac)}</b><span class="muted" style="font-size:12.5px">${esc(x.ip)}</span></span></button>`).join('')}</div></div></div>`);
	if (typeof v !== 'string' || !v.startsWith('d:')) return;
	const dv = devs.find((x) => x.mac === v.slice(2)); if (!dv) return;
	try { SPL.learn = await P('split_learn', { act: 'start', mac: dv.mac, ip: dv.ip, name: dv.name || dv.mac }, 20000); } catch (e) { return toast(e.message, true); }
	splTbl(); // 先去拿官网的表（第一次要下载，不等它）
	splLearnSheet();
}
// 识别出来的软件点一下：分流里有的照常选去向；官网表里的选了以后路由器把它的网址存下来
async function splPickKnown(k) {
	if ((SPL.d.apps || []).some((a) => a.id === k.id)) return splPick('app', k.id);
	const r = await splChoose(k.name, '');
	if (!r || r.x || !r.t) return;
	if (!(await splBypOk('app', k.id, r.t, k.name, SPL.tbl?.apps.find((a) => a[0] === k.id)?.[5]))) return;
	splSave({ app: { id: k.id, t: r.t } }, `已设置 ${k.name} → ${splName(r.t)}`);
}
function splLearnSheet() {
	let timer = 0;
	const pick = new Set(), open = new Set(), q = { v: '' };
	modal(`<div class="sheethead"><h3 class="ell" style="margin:0" data-lh>正在识别</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		<p class="muted" style="margin:0 0 8px;font-size:13px" data-ls></p>
		<input class="input splq" data-lq type="search" placeholder="搜索网址或软件" autocapitalize="off" autocomplete="off" spellcheck="false">
		<div class="cscroll" data-lb></div>
		<div class="cfoot"><div class="btngrid"><button class="btn" type="button" data-stop>停止</button><button class="btn primary" type="button" data-add disabled>添加为软件</button></div></div>`,
	(m, close) => {
		const hit = (...xs) => !q.v || xs.some((x) => x && String(x).toLowerCase().includes(q.v));
		const grp = (key, title, n, body, fold) => `<div class="mgrp${fold ? ' splfold' : ''}${fold && !open.has(key) && !q.v ? ' shut' : ''}" data-g="${key}"><div class="mgt">${fold ? `<button class="splgt" type="button" data-gt="${key}"><span>${title}</span><span class="muted">${n}</span></button>` : title}</div><div class="mlist">${body}</div></div>`;
		const draw = () => {
			const L = SPL.learn || {}, left = Math.max(0, Math.round((L.until || 0) - Date.now() / 1000));
			m.querySelector('[data-lh]').textContent = (L.run ? '正在识别 ' : '识别完成 ') + (L.name || L.ip || '');
			const any = (L.hosts || []).length || (L.dips || []).length;
			m.querySelector('[data-ls]').textContent = L.err ? L.err : L.run ? `请先关闭要识别的 App 再打开 · 剩余 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : any ? '选择要添加的网址' : '未发现这台设备的连接';
			// 认得的按软件合在一起（系统后台另放）；其他的按主域名合在一起
			const known = {}, sys = {}, other = {};
			for (const [h, n] of L.hosts || []) {
				const a = splKnown(h);
				if (a && a.cat === 'sys') { const x = (sys[a.id] = sys[a.id] || { a, n: 0, hs: [] }); x.n += n; x.hs.push(h); }
				else if (a) { const x = (known[a.id] = known[a.id] || { a, n: 0, hs: [] }); x.n += n; x.hs.push(h); }
				else { const b = splBase(h), x = (other[b] = other[b] || { n: 0, hs: new Set() }); x.n += n; x.hs.add(h); }
			}
			const ks = Object.values(known).filter((x) => hit(x.a.name, x.a.en, x.a.py, ...x.hs)).sort((x, y) => y.n - x.n);
			const os = Object.entries(other).filter(([b, x]) => hit(b, ...x.hs)).sort((x, y) => y[1].n - x[1].n).slice(0, 100);
			const ss = Object.values(sys).filter((x) => hit(x.a.name, ...x.hs)).sort((x, y) => y.n - x.n);
			const ds = (L.dips || []).filter(([ip]) => hit(ip));
			const sub = (t) => `<span class="muted ell" style="display:block;font-size:12.5px">${t}</span>`;
			let h = '';
			if (ks.length) h += grp('app', '已识别的软件', ks.length, ks.map((x) => `<button class="mact" type="button" data-la="${esc(x.a.id)}"><span style="flex:1;min-width:0"><b class="ell" style="display:block">${esc(x.a.name)}</b>${sub(x.n + ' 次 · ' + esc(x.hs.slice(0, 3).join('、')))}</span>${splPill(SPL.d.app[x.a.id])}</button>`).join(''));
			if (os.length) h += grp('other', '其他网址', os.length, os.map(([b, x]) => `<label class="mact splchk"><input type="checkbox" data-lo="${esc(b)}"${pick.has(b) ? ' checked' : ''}><span><b class="ell" style="display:block">${esc(b)}</b>${sub(x.n + ' 次' + (x.hs.size > 1 || !x.hs.has(b) ? ' · ' + esc([...x.hs].slice(0, 3).join('、')) : ''))}</span></label>`).join(''));
			if (ss.length) h += grp('sys', '系统后台', ss.length, ss.map((x) => `<div class="mact splro"><span style="flex:1;min-width:0"><b class="ell" style="display:block">${esc(x.a.name)}</b>${sub(x.n + ' 次 · ' + esc(x.hs.slice(0, 3).join('、')))}</span></div>`).join(''), true);
			// 自己查 DNS 的 App 看不到网址：没装 OAF、又没法临时关掉绕过大陆的（PassWall 这类、用防火墙转发 DNS 的 OpenClash）提示一句（用户 11/29 00:0x 清单第 6 条）
			const ipn = !L.oaf && (L.mode === 'dns' || L.byp === 'on') ? '<p class="muted splipn">自行查询 DNS 的 App 仅显示 IP<br>安装应用过滤（OAF）后可识别网址</p>' : '';
			if (ds.length) h += grp('ip', L.mode === 'dns' ? '仅有 IP 的连接' : '直连的 IP', ds.length, ipn + ds.map(([ip, n]) => `<div class="mact splro"><span style="flex:1;min-width:0"><b class="ell" style="display:block">${esc(ip)}</b>${sub(n + ' 次')}</span></div>`).join(''), true);
			if (L.nohost && !q.v && L.mode !== 'dns') h += `<p class="muted" style="font-size:12.5px;margin:8px 2px 0">另有 ${L.nohost} 个连接仅有 IP 没有网址</p>`;
			if (!h && q.v) h = '<div class="empty">未找到</div>';
			const lb = m.querySelector('[data-lb]'), st = lb.scrollTop;
			lb.innerHTML = h;
			lb.scrollTop = st;
			m.querySelector('[data-stop]').textContent = L.run ? '停止' : '重新识别';
			m.querySelector('[data-add]').disabled = !pick.size;
		};
		// 每秒刷新（用户 11/28）
		const poll = async () => {
			if (!m.isConnected) return;
			try { SPL.learn = await P('split_learn', {}, 15000); } catch (e) {}
			if (!m.isConnected) return;
			// 官网的表还没拿到（刚才下载失败）：每 10 秒再要一次，到了马上认
			if (!SPL.tbl && Date.now() - (SPL.tblAt || 0) > 10000) { SPL.tblAt = Date.now(); splTbl().then(() => { if (m.isConnected) draw(); }); }
			draw();
			if (SPL.learn && SPL.learn.run) timer = setTimeout(poll, 1000);
		};
		draw(); timer = setTimeout(poll, 1000);
		// 官网的表来了再画一次（第一次要下载）
		splTbl().then(() => { if (m.isConnected) draw(); });
		m.querySelector('[data-lq]').addEventListener('input', (e) => { q.v = e.target.value.trim().toLowerCase(); draw(); });
		m.addEventListener('change', (e) => { const c = e.target.closest('[data-lo]'); if (!c) return; if (c.checked) pick.add(c.dataset.lo); else pick.delete(c.dataset.lo); m.querySelector('[data-add]').disabled = !pick.size; });
		m.addEventListener('click', async (e) => {
			const gt = e.target.closest('[data-gt]');
			if (gt) { const k = gt.dataset.gt; if (open.has(k)) open.delete(k); else open.add(k); return draw(); }
			const a = e.target.closest('[data-la]');
			if (a) {
				let k = null;
				for (const [h] of SPL.learn?.hosts || []) { const x = splKnown(h); if (x && x.id === a.dataset.la) { k = x; break; } }
				clearTimeout(timer); close(null);
				return k && splPickKnown(k);
			}
			if (e.target.closest('[data-stop]')) {
				clearTimeout(timer);
				if (SPL.learn && SPL.learn.run) { try { SPL.learn = await P('split_learn', { act: 'stop' }, 15000); } catch (er) {} return draw(); }
				close(null); return splLearn();
			}
			if (e.target.closest('[data-add]')) { clearTimeout(timer); close(null); return splCappAdd({ name: '', doms: [...pick] }); }
		});
	}, { compact: true });
}
$('splBody').addEventListener('click', async (e) => {
	const tb = e.target.closest('[data-st]');
	if (tb) { SPL.tab = tb.dataset.st; return splRender(); }
	const sa = e.target.closest('[data-sa]');
	if (sa) {
		if (sa.dataset.sa === 'learn') return splLearn();
		if (sa.dataset.sa === 'capp') return splCappAdd();
		if (sa.dataset.sa === 'site') return splSiteAdd();
	}
	// 展开、收起不重画：高度平滑变，箭头转过去，下面的东西跟着移（用户 12/23 问动效）
	const ph = e.target.closest('#splPvH');
	if (ph) {
		const on = (SPL.pvOpen = !SPL.pvOpen), w = ph.parentElement.querySelector('.splpvw');
		ph.setAttribute('aria-expanded', on); ph.querySelector('.splpva').classList.toggle('open', on); w.classList.toggle('on', on); w.toggleAttribute('inert', !on);
		return;
	}
	const bk = e.target.closest('[data-spback]');
	if (bk) return busy(bk, async () => {
		const n = bk.dataset.spback;
		if (await splSave({ back: n })) toast(SPL.d.pending ? splWhen(SPL.d, '切回') : `已切回「${n}」`);
	}, '测试中');
	if (e.target.closest('#splMvX')) {
		const old = SPL.d.moved;
		SPL.d.moved = [];
		// 原地收起来再拿掉，下面的东西平滑移上去。不整页重画：重画时外边距算法不一样，下面会多弹 12 像素
		const m = e.target.closest('.splmv'), done = () => m.remove();
		if (m && m.animate && !RM()) { m.style.overflow = 'hidden'; m.style.pointerEvents = 'none'; const a = m.animate([{ height: m.offsetHeight + 'px', opacity: 1 }, { opacity: 0, offset: .6 }, { height: 0, opacity: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }); a.onfinish = done; } else done();
		return P('split_set', { ack: true }, 15000).catch((er) => { SPL.d.moved = old; splRender(); toast(er.message, true); });
	}
	if (e.target.id === 'splPrep') {
		const c = SPL.d.cap || {};
		if (!(await confirmBox('更换为分流节点', `新建分流节点 默认使用「${c.cur || '当前节点'}」 原来的设置自动备份`, '更换为分流节点'))) return;
		return busy(e.target, async () => { try { SPL.d = await P('split_prep', {}, 30000); splRender(); toast('已更换为分流节点 重启 ' + SPL_PX(SPL.d) + ' 后生效'); } catch (er) { toast(er.message, true); } });
	}
	if (e.target.id === 'splRs') {
		if (!(await confirmBox('重启 ' + SPL_PX(SPL.d), '断网十几秒', '重启'))) return;
		return busy(e.target, async () => { try { await P('split_restart'); SPL.d.pending = false; splRender(); toast('正在重启 ' + SPL_PX(SPL.d)); } catch (er) { toast(er.message, true); } });
	}
	const r = e.target.closest('[data-sk]');
	if (r && r.dataset.sk === 'tapp') { const a = SPL.tbl && SPL.tbl.byId.get(r.dataset.sid); return a && splPickKnown({ id: a[0], name: a[1] }); }
	if (r) splPick(r.dataset.sk, r.dataset.sid);
});
// 软件栏搜索：打字即出，只换下面的列表（输入框不重画，不丢光标）
$('splBody').addEventListener('input', (e) => {
	if (e.target.id !== 'splQ') return;
	SPL.q = e.target.value;
	const l = $('splAL');
	if (l) l.innerHTML = splAppList();
});
