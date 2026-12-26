/* ---------- 6.1 上网统计（用户 11/30 18:16「单独统计 app 和网站使用情况，还能打开对应的设备查看」） ----------
   左边菜单「状态 → 上网统计」。默认关，主账号打开（用户 19:0x）。路由器每分钟记一次（cmcp-usage），这里读 usage_get：
   设备列表（今天在线多久、多少流量、最常用的 App）；点一台看它每个 App、每个网站用了多久、多少流量，每小时流量。
   网址对应哪个 App：对照官网的「网址 → App」表（跟分流的识别软件同一张，splTbl）；装了应用过滤（OAF 7）的 App 时间用它记的。
   家人：主账号给了「上网统计」才看得到这一页，看哪些设备按主账号给他选的（路由器上筛）。 */
const US = { d: null, det: null, tab: 'app' };
const usMin = (m) => { m = Math.round(+m || 0); if (m < 1) return '不到 1 分钟'; if (m < 60) return m + ' 分钟'; const h = Math.floor(m / 60), r = m % 60; return h + ' 小时' + (r ? ' ' + r + ' 分钟' : ''); };
const usB = (n) => bytes(n).join(' ');
// 网址 → App：从完整的网址往上一级一级找（a.b.douyin.com → b.douyin.com → douyin.com）
function usApp(h, tbl) {
	if (!tbl) return null;
	const p = h.split('.');
	for (let i = 0; i < p.length - 1; i++) { const a = tbl.idx.get(p.slice(i).join('.')); if (a) return a; }
	return null;
}
// 一台设备的网址归成 App：分钟取最多的那个网址（同一分钟开着好几个网址，不能相加），字节相加
function usGroup(doms, tbl) {
	const apps = new Map(), sites = new Map();
	for (const [h, mins, b, n] of doms) {
		const a = usApp(h, tbl);
		if (a) { const x = apps.get(a[0]) || { name: a[1], mins: 0, b: 0, hosts: [] }; x.mins = Math.max(x.mins, mins); x.b += b; x.hosts.push(h); apps.set(a[0], x); }
		const base = splBase(h), s = sites.get(base) || { name: base, mins: 0, b: 0, n: 0, app: a ? a[1] : '' };
		s.mins = Math.max(s.mins, mins); s.b += b; s.n += n; sites.set(base, s);
	}
	const by = (x, y) => y.mins - x.mins || y.b - x.b;
	return { apps: [...apps.values()].sort(by), sites: [...sites.values()].sort(by) };
}
/* 按服务器地址认（6.1，用户 11/30 18:45）：对不上网址的地址（App 自己查 DNS、写死地址的）对照官网的「服务器地址 → 公司」表，
   只认到公司；只有一个 App 的公司（Telegram、Netflix 这类）算进那个 App。表经路由器拿（usage_ips），按版本存在手机里，对照在手机上做 */
const usIp4 = (s) => { const p = String(s).split('.'); if (p.length !== 4) return null; let n = 0; for (const x of p) { if (!/^\d{1,3}$/.test(x) || +x > 255) return null; n = n * 256 + +x; } return n; };
// IPv6 只看前 64 位，拆成两个 32 位数（老浏览器没有 BigInt）
function usIp6(s) {
	s = String(s).toLowerCase().split('%')[0];
	const parts = s.split('::');
	if (parts.length > 2 || s.includes('.')) return null;
	const A = parts[0] ? parts[0].split(':') : [], Bs = parts.length === 2 ? (parts[1] ? parts[1].split(':') : []) : null;
	let w;
	if (!Bs) { if (A.length !== 8) return null; w = A; } else { const z = 8 - A.length - Bs.length; if (z < 1) return null; w = [...A, ...Array(z).fill('0'), ...Bs]; }
	const h = w.map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
	if (h.some((x) => Number.isNaN(x))) return null;
	return [h[0] * 65536 + h[1], h[2] * 65536 + h[3]];
}
function usIpsBuild(t) {
	const r4 = [], r6 = [], orgs = [];
	(t.orgs || []).forEach((o, i) => {
		orgs.push({ id: o[0], name: o[1], app: o[3] || '' });
		for (const c of String(o[4] || '').split(' ')) {
			const [a, l] = c.split('/'), n = usIp4(a), L = +l;
			if (n == null || !(L >= 8 && L <= 32)) continue;
			const sz = Math.pow(2, 32 - L), st = Math.floor(n / sz) * sz;
			r4.push([st, st + sz - 1, i, L]);
		}
		for (const c of String(o[5] || '').split(' ')) {
			const [a, l] = c.split('/'), v = usIp6(a), L = +l;
			if (!v || !(L >= 16 && L <= 64)) continue;
			if (L <= 32) { const sz = Math.pow(2, 32 - L), st = Math.floor(v[0] / sz) * sz; r6.push([st, 0, st + sz - 1, 4294967295, i, L]); }
			else { const sz = Math.pow(2, 64 - L), st = Math.floor(v[1] / sz) * sz; r6.push([v[0], st, v[0], st + sz - 1, i, L]); }
		}
	});
	return { v: t.v, orgs, r4, r6 };
}
// 一个地址属于哪个公司：最长的段优先
function usOrg(ip, T) {
	if (!T) return null;
	let best = null, bl = -1;
	const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip), n = usIp4(m ? m[1] : ip);
	if (n != null) { for (const r of T.r4) if (n >= r[0] && n <= r[1] && r[3] > bl) { best = r[2]; bl = r[3]; } }
	else {
		const v = usIp6(ip);
		if (v) for (const r of T.r6) {
			const ge = v[0] > r[0] || (v[0] === r[0] && v[1] >= r[1]), le = v[0] < r[2] || (v[0] === r[2] && v[1] <= r[3]);
			if (ge && le && r[5] > bl) { best = r[4]; bl = r[5]; }
		}
	}
	return best == null ? null : T.orgs[best];
}
let US_IPS = null;
async function usIps() {
	if (US_IPS) return US_IPS;
	let c = null, t = null;
	try { c = JSON.parse(localStorage.getItem('rp_ips') || 'null'); } catch (e) {}
	try {
		const r = await P('usage_ips', { v: (c && c.v) || '' }, 30000);
		if (r.same && c) t = c;
		else if (r.orgs) { t = { v: r.v, orgs: r.orgs }; try { localStorage.setItem('rp_ips', JSON.stringify(t)); } catch (e) {} }
		else t = c;
	} catch (e) { t = c; }
	if (!t || !Array.isArray(t.orgs)) return null;
	return (US_IPS = usIpsBuild(t));
}
// 对不上网址的地址按公司归：[{ name, app, n（几个地址）, mins, b }]，剩下认不出的原样
function usXGroup(xs, T) {
	const by = new Map(), rest = [];
	for (const x of xs) {
		const o = usOrg(x[0], T);
		if (!o) { rest.push(x); continue; }
		const g = by.get(o.id) || { name: o.name, app: o.app, n: 0, mins: 0, b: 0 };
		g.n++; g.mins = Math.max(g.mins, x[1]); g.b += x[2] || 0; by.set(o.id, g);
	}
	return { orgs: [...by.values()].sort((p, q) => q.mins - p.mins || q.b - p.b), rest };
}
async function loadUsage() {
	const box = $('usBody');
	let d;
	try { d = await P('usage_get', {}, 20000); } catch (e) { box.innerHTML = `<section class="card empty">${esc(e.message)}</section>`; throw e; }
	US.d = d;
	const tbl = d.on && d.devs.length ? await splTbl().catch(() => null) : null;
	box.innerHTML = usHead(d) + (d.on ? usList(d, tbl) : '');
	box.onclick = usClick;
}
// 记不了网站的原因；自己把后果写全了的（无法识别设备、稍后自动重试）不再接一句
const usWhy = (d) => esc(d.why) + (/(?:无法识别设备|稍后自动重试)$/.test(d.why) ? '' : ' 无法记录网站') + (d.oaf === 'fwx' ? '' : ' 识别的 App 不完整');
// 从 AdGuard Home 读的（7.1.1 第 38 项）：它攒够了才写，网站会晚一些
const usNote = (d) => (d.note ? `<div class="notice" style="margin-top:10px">${esc(d.note).replace(/\n/g, '<br>')}</div>` : '');
function usHead(d) {
	if (!d.on) {
		if (!d.owner) return '<section class="card empty">主账号未开启上网统计</section>';
		return `<section class="card"><div class="ushd"><b>上网统计</b><span class="pill">未开启</span></div>
			${d.dns === false && d.why ? `<div class="notice w" style="margin-top:10px">${usWhy(d)} 流量正常统计</div>` : usNote(d)}
			${d.busy ? '<div class="notice w" style="margin-top:10px">识别软件正在进行 请在结束后开启</div>' : ''}
			<button class="btn primary" data-uson type="button" style="width:100%;margin-top:12px"${d.busy ? ' disabled' : ''}>开启</button></section>`;
	}
	const at = d.at ? new Date(d.at * 1000).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
	let h = `<section class="card"><div class="ushd"><b>今天</b><span class="pill good">记录中</span></div>${at ? `<p class="muted" style="margin:6px 0 0;font-size:13px">${at} 更新</p>` : ''}`;
	if (d.dns === false && d.why) h += `<div class="notice w" style="margin-top:10px">${usWhy(d)}</div>`;
	else h += usNote(d);
	if (d.hw) h += '<div class="notice" style="margin-top:10px">已开启硬件加速 流量和时长可能偏少</div>';
	if (d.owner && d.oaf !== 'fwx') h += `<div class="usext"><div><b>扩展插件</b><span>识别更准确</span></div><button class="btn sm" data-usoaf type="button">${d.oaf === 'legacy' ? '更新应用过滤' : '安装应用过滤'}</button></div>`;
	return h + '</section>';
}
function usList(d, tbl) {
	if (!d.devs.length) return '<section class="card empty" style="margin-top:12px">暂无记录 请 1–2 分钟后查看</section>';
	const rows = d.devs.map((x) => {
		const g = usGroup(x.top || [], tbl), top = (g.apps.length ? g.apps.map((a) => a.name) : g.sites.map((s) => s.name)).slice(0, 3).join('、');
		return `<button class="file usrow" type="button" data-usdev="${esc(x.mac)}"><div style="flex:1;min-width:0;text-align:left"><b class="ell" style="display:block">${esc(x.name || x.mac)}</b><span class="muted ell" style="display:block;font-size:12.5px">在线 ${usMin(x.act)}${x.b ? ' · ' + usB(x.b) : ''}${top ? ' · ' + esc(top) : ''}</span></div><span class="muted">›</span></button>`;
	}).join('');
	return `<div class="sectitle"><b>设备 <span class="pill">${d.devs.length}</span></b></div><section class="card list">${rows}</section>
		${d.owner ? '<div class="btngrid" style="margin:14px 0 0;grid-template-columns:1fr"><button class="btn" data-usoff type="button">关闭上网统计</button></div>' : ''}`;
}
async function usClick(e) {
	const t = e.target;
	if (t.closest('[data-uson]')) {
		if (!(await confirmBox('开启上网统计', '路由器会记录全家每台设备访问的网址\n仅保存今天的记录 存放在路由器内存中 不上传\n开启时 DNS 中断不到 1 秒', '开启'))) return;
		return busy(t.closest('[data-uson]'), async () => { await P('usage_set', { on: true }, 40000); toast('已开启 1–2 分钟后有记录'); await loadUsage(); }, '正在开启…');
	}
	if (t.closest('[data-usoff]')) {
		if (!(await confirmBox('关闭上网统计', '今天的记录会删除\n关闭时 DNS 中断不到 1 秒', '关闭', true))) return;
		return busy(t.closest('[data-usoff]'), async () => { await P('usage_set', { on: false }, 40000); toast('已关闭'); await loadUsage(); }, '正在关闭…');
	}
	if (t.closest('[data-usoaf]')) {
		// 软件源里没有的固件：直接说装不了
		let o = null; try { o = await P('oaf_get', {}, 15000); } catch (x) {}
		if (o && o.avail === false) return toast('固件的软件源中没有应用过滤 无法安装', true);
		return stFind('luci-app-oaf');
	}
	const r = t.closest('[data-usdev]');
	if (r) return usOpen(r.dataset.usdev);
}
// 12/02 点进去先弹出：抽屉马上滑出来（名字和「在线」「流量」这些字先在，数字和列表是骨架），数据回来按过渡换上；按下去就开始读（39-motion.js preRead）
const usBars = () => `<div class="skel">${[86, 64, 48, 30, 18].map((w) => `<div class="ofu"><div class="ofu-t"><b class="sk">占位 App 名</b><span class="sk">0 小时 00 分</span></div><i class="sk" style="width:${w}%"></i></div>`).join('')}</div>`;
const usSk = () => `<div class="skel"><div class="usstat"><div><b class="sk">0 小时 00 分</b><span>在线</span></div><div><b class="sk">000 MB</b><span>流量</span></div></div><span class="sk" style="display:block;width:100%;height:56px;margin-bottom:14px;border-radius:10px"></span>${usBars()}</div>`;
async function usOpen(mac) {
	const d0 = ((US.d && US.d.devs) || []).find((x) => x.mac === mac) || { name: mac };
	let mm = null, gone = false;
	modal(`<div class="sheethead"><h3 class="ell">${esc(d0.name || mac)}</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div class="usbody">${usSk()}</div>`, (m) => {
		mm = m; m.dataset.hold = '1'; // 内容很长时停在 64% 屏高，往上拖再展开（跟快捷操作换节点一样）
		m.addEventListener('click', (e) => { if (e.target.closest('[data-usretry]')) { m.querySelector('.usbody').innerHTML = usSk(); fill(); } });
	}).then(() => { gone = true; });
	const fill = async () => {
	let r;
	try { r = await P('usage_get', { mac }, 20000); } catch (e) { if (!gone && mm) mm.querySelector('.usbody').innerHTML = `<div class="empty">${esc(e.message)}<div style="margin-top:10px"><button class="btn sm" data-usretry>重试</button></div></div>`; return; }
	const tbl = await splTbl().catch(() => null), det = r.det, dev = (r.devs || []).find((x) => x.mac === mac) || { name: mac, act: 0, b: 0 };
	const g = usGroup(det.doms || [], tbl);
	// 装了应用过滤（OAF 7）：它认得的 App 时间用它记的（秒），流量用网址对上的；它不认得的（12/01 用户：「App 怎么只有外网的」——
	// OAF 只认出 YouTube、Google 这几个，微信、抖音、哔哩哔哩都是网址表认出来的）照样按网址、按服务器地址列出来。名字去掉空格、不分大小写对
	const nk = (s) => String(s || '').toLowerCase().replace(/[\s·・_-]+/g, '');
	const apps = g.apps.map((a) => ({ ...a })), byN = new Map(apps.map((a) => [nk(a.name), a])), oafN = new Set();
	if (Array.isArray(det.apps)) for (const a of det.apps) {
		const k = nk(a.name), cur = byN.get(k);
		oafN.add(k);
		if (cur) { cur.mins = a.t / 60; cur.oaf = true; } else { const x = { name: a.name, mins: a.t / 60, b: 0, oaf: true }; apps.push(x); byN.set(k, x); }
	}
	// 对不上网址的地址：按服务器地址认公司；只有一个 App 的公司算进那个 App（应用过滤认得的 App 用它的时间，不再加）
	const xs = det.x || [], T = xs.length ? await usIps().catch(() => null) : null, xg = usXGroup(xs, T);
	for (const o of xg.orgs) {
		const a = o.app && tbl && tbl.byId.get(o.app);
		if (!a || oafN.has(nk(a[1]))) continue;
		const cur = byN.get(nk(a[1]));
		if (cur) { cur.mins = Math.max(cur.mins, o.mins); cur.b += o.b; } else { const x = { name: a[1], mins: o.mins, b: o.b }; apps.push(x); byN.set(nk(a[1]), x); }
	}
	// 一个 App 用的时间不会比这台设备今天在线的还长（应用过滤从 0 点算起、按它自己的办法算，会比面板记的在线时间长：12/01 YouTube 2 小时、在线 1 小时 10 分钟）
	if (dev.act > 0) for (const a of apps) a.mins = Math.min(a.mins, dev.act);
	apps.sort((x, y) => y.mins - x.mins || y.b - x.b);
	US.tab = 'app';
	const h = (det.h || []).slice(0, 24), hm = Math.max(1, ...h), hasH = h.some((x) => x > 0);
	const bars = (list, what) => {
		if (!list.length) return `<div class="empty">${what === 'app' ? (tbl ? '未识别到 App' : '网址表未下载完成 请先查看「网站」') : '暂无记录'}</div>`;
		const mx = Math.max(1, ...list.map((x) => x.mins));
		return `<div class="ofuse-l">${list.slice(0, 100).map((x) => `<div class="ofu"><div class="ofu-t"><b class="ell">${esc(x.name)}</b><span class="muted">${usMin(x.mins)}${x.b ? ' · ' + usB(x.b) : ''}</span></div><i style="width:${Math.max(3, Math.round((x.mins / mx) * 100))}%"></i></div>`).join('')}</div>${list.length > 100 ? `<p class="muted" style="font-size:12.5px;margin:8px 0 0">另有 ${list.length - 100} 个</p>` : ''}`;
	};
	// 没对上网址的地址（收起来）：q 是搜索的字，有字时只列对上的、展开
	const usx = (q) => {
		if (!xs.length) return '';
		const f = (v) => !q || String(v || '').toLowerCase().includes(q), os = xg.orgs.filter((o) => f(o.name)), rs = xg.rest.filter((x) => f(x[0]));
		if (q && !os.length && !rs.length) return '';
		return `<details class="usx"${q ? ' open' : ''}><summary>未匹配网址的地址 ${q ? os.length + rs.length : xs.length} 个</summary>${os.map((o) => `<div class="ofu-t"><span class="ell"><b>${esc(o.name)}</b> ${o.n} 个地址</span><span class="muted">${usMin(o.mins)}${o.b ? ' · ' + usB(o.b) : ''}</span></div>`).join('')}${rs.map((x) => `<div class="ofu-t"><span class="ell">${esc(x[0])}</span><span class="muted">${usMin(x[1])}${x[2] ? ' · ' + usB(x[2]) : ''}</span></div>`).join('')}</details>`;
	};
	if (gone || !mm || !mm.isConnected) return;
	const m0 = mm;
	m0.querySelector('.usbody').innerHTML = `<div class="usstat"><div><b>${usMin(dev.act)}</b><span>在线</span></div><div><b>${dev.b ? usB(dev.b) : '—'}</b><span>流量</span></div></div>
		${hasH ? `<div class="ushour" aria-label="每小时流量">${h.map((v, i) => `<i style="height:${v ? Math.max(4, Math.round((v / hm) * 100)) : 0}%" title="${i} 点 ${usB(v)}"></i>`).join('')}</div><div class="ushx"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>` : ''}
		<input class="input ussearch" type="search" data-usq placeholder="搜索 App 或网站" aria-label="搜索 App 或网站" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
		<div class="chips ustabs"><button type="button" class="chip on" data-ust="app">App ${apps.length}</button><button type="button" class="chip" data-ust="site">网站 ${g.sites.length}</button></div>
		<div data-usp="app">${bars(apps, 'app')}</div>
		<div data-usp="site" hidden>${bars(g.sites, 'site')}${usx('')}</div>`;
	{
		const m = m0, h3 = m.querySelector('.sheethead h3');
		if (h3 && dev.name && h3.textContent !== dev.name) h3.textContent = dev.name;
		m.querySelectorAll('[data-ust]').forEach((b) => (b.onclick = () => { m.querySelectorAll('[data-ust]').forEach((x) => x.classList.toggle('on', x === b)); m.querySelectorAll('[data-usp]').forEach((p) => (p.hidden = p.dataset.usp !== b.dataset.ust)); }));
		// 搜索（用户 12/01 16:40「每个设备里面的上网统计都要加个搜索」）：打字即出，App 和网站两边一起筛；网站也按它对上的 App 名字找；没对上网址的地址按公司名、地址找
		const qi = m.querySelector('[data-usq]');
		const run = () => {
			const q = qi.value.trim().toLowerCase(), f = (v) => String(v || '').toLowerCase().includes(q);
			const A = q ? apps.filter((x) => f(x.name)) : apps, S = q ? g.sites.filter((x) => f(x.name) || f(x.app)) : g.sites;
			const none = `<div class="empty">未找到「${esc(qi.value.trim())}」</div>`, ux = usx(q);
			m.querySelector('[data-ust="app"]').textContent = 'App ' + A.length;
			m.querySelector('[data-ust="site"]').textContent = '网站 ' + S.length;
			m.querySelector('[data-usp="app"]').innerHTML = q && !A.length ? none : bars(A, 'app');
			m.querySelector('[data-usp="site"]').innerHTML = (q && !S.length ? (ux ? '' : none) : bars(S, 'site')) + ux;
		};
		qi.addEventListener('input', (e) => { if (!e.isComposing) run(); });
		qi.addEventListener('compositionend', run);
	}
	};
	fill();
}
