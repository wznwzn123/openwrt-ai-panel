/* ---------- かぐや 自己查资料（用户 12/24 00:02 定：不靠 AI、不靠搜索公司、不用 Key、不花钱）----------
   1 自己的资料库：官网常见问题 + 上网知识（tools/kb-net.txt，只在面板里，标 n）。kb.json 跟面板一起装（断网也能查），官网改过的由路由器拿新的（P.kg_faq，一天最多一次）
   2 天气：Open-Meteo（只准非商业用）。城市第一次问，存在路由器（家人存自己手机），不自动定位
   3 百科：维基百科中文
   天气和百科是这台手机直接去问，问的词会发给那两家；外面来的字只显示，不当成话来听，也不带给别的 AI */
const KB = { d: null, p: null, idx: null };
async function kbGet() {
	if (KB.d) return KB.d;
	return (KB.p = KB.p || (async () => {
		let c = null, base = []; try { c = JSON.parse(store.get('rp_faq') || 'null'); } catch (e) {} if (!c || !Array.isArray(c.items)) c = null;
		await Promise.all([
			fetch('kb.json').then((r) => r.json()).then((r) => { base = r.items || []; }).catch(() => {}),
			c && Date.now() - (c.t || 0) < 86400e3 ? null : P('kg_faq', { v: (c && c.v) || '' }, 20000).then((r) => { if (r.same && c) c.t = Date.now(); else if (Array.isArray(r.items) && r.items.length) c = { v: r.v, t: Date.now(), items: r.items }; else return; try { store.set('rp_faq', JSON.stringify(c)); } catch (e) {} }).catch(() => {}),
		]);
		// 官网后台改过的以官网为准；别的问法只有面板里这份有，按编号合起来
		const say = {}; base.forEach((x) => { say[x.id] = x.s; }); KB.d = c ? c.items.map((x) => Object.assign({}, x, { s: say[x.id] || [] })).concat(base.filter((x) => x.n)) : base; if (!KB.d.length) KB.d = null;
		KB.p = null; KB.idx = null; return KB.d || [];
	})());
}
/* ---- 找最像的几条：字的组合（两个字一组）加英文词，少见的分量重。kbFind 不碰页面，测试直接拿去考 ---- */
const KB_SYN = [[/客户端|软件版/g, 'app'], [/故障|崩了|崩溃/g, '出问题'], [/不动了|没动静|卡死了?/g, '卡住'], [/弄掉|踢掉|踢了|踢出去/g, '退出'], [/管理员|管理权/g, '主账号'], [/通不通|连不连得通/g, '通不通 ping'], [/(?:占满|抢)(?:了)?(?:网|带宽|网速)|把网占满/g, '占网速 限速'], [/清空重来|清空|格式化|重置路由器/g, '恢复出厂'], [/娃|小孩|儿子|女儿|宝宝/g, '孩子'], [/(?:红米|小米|华为|华硕|中兴|tplink|tp-link|网件|腾达|水星|京东云|gl\.?inet)[a-z0-9 ]*(?=.*(?:装|支持|能用))/g, '路由器 型号 能装 支持 '],[/老婆|老公|媳妇|爸妈?|妈妈|父母|室友|爷爷|奶奶|孩子(?=也|能看)/g, '家人'], [/也(?:能|想|要)用/g, '也想用 怎么加'], [/权限/g, '权限 子账号'], [/云上|云端/g, '云端备份'], [/ping/g, 'ping 网络诊断'], [/换个?图标|改个?名字/g, '改名 换图标'], [/换(?:个)?顺序|排顺序/g, '排 顺序'], [/苹果手机|苹果(?!公司|多少|价)|ios/g, 'iphone'], [/报错|出错|不成功|没成功|没装上|装不上/g, '失败'], [/删干净|删除面板|删掉面板/g, '卸载'], [/升级面板|更新面板/g, '更新'], [/挂了|挂掉/g, '坏了 打不开'], [/luci|原版后台|官方后台/g, '路由器后台'], [/微信群|钉钉群|飞书群/g, '微信 群 通知'], [/选哪个(?:好)?|哪个好/g, '区别'], [/(?:多少|几)(?:兆|m)\b/g, '闪存'], [/酒店|宿舍/g, '没有网线 中继'], [/指示灯|的灯|灯光/g, '指示灯'], [/每天凌晨|定时|到点/g, '定时'], [/报告/g, '报告'], [/passwall|homeproxy|ssr|nikki/g, (m) => m + ' 其他代理插件']];
const KB_STOP = /(?:是什么意思|什么意思|是啥意思|意思|是什么|是啥|是谁|给我|多少钱|请问|麻烦|帮我|帮忙|告诉我|我想(?:知道|问)?|想问一?下|问一?下|到底|一下|有没有|能不能|可不可以|可以吗|行不行|怎么办|咋办|咋整|怎么弄|怎么|咋|如何|为什么|为啥|是不是|什么|啥|吗|呢|啊|呀|吧|了|的|我家?|你|在哪里?|哪里|哪儿)/g;
const KB_ONE = /[把将给让被对跟和与或在从到有是要会能个这那它就也都还又再没不很太上下里外来去用人想说看买好找做]/; // 单独剩下的一个字，没有意思的不算
function kbNorm(s) { s = kgNorm(String(s || '')).toLowerCase(); for (const [a, b] of KB_SYN) s = s.replace(a, b); return s; }
function kbTok(s) {
	const o = [], t = kbNorm(s).replace(KB_STOP, ' '); (t.match(/[a-z][a-z0-9.+-]*|\d+/g) || []).forEach((w) => o.push(w));
	(t.match(/[\u4e00-\u9fff]+/g) || []).forEach((w) => { if (w.length === 1 && !KB_ONE.test(w)) o.push(w); for (let i = 0; i + 2 <= w.length; i++) o.push(w.slice(i, i + 2)); }); return o;
}
function kbIndex(items) {
	const df = new Map(), D = items.map((x) => {
		const f = new Map(), add = (s, w, cap) => { const c = new Map(); kbTok(s).forEach((t) => c.set(t, (c.get(t) || 0) + 1)); c.forEach((n, t) => f.set(t, Math.max(f.get(t) || 0, w * Math.min(cap, n)))); };
		add(String(x.a || '').replace(/\]\([^)]*\)/g, ']'), 0.7, 2); add(x.kw || '', 2.4, 1); (x.s || []).forEach((s) => add(s, 2.8, 1)); add(x.q, 3.2, 1); f.forEach((v, t) => df.set(t, (df.get(t) || 0) + 1));
		return { x, f, P: [x.q].concat(x.s || []).map((s) => new Set(kbTok(s))).filter((s) => s.size) };
	});
	return { D, df, N: items.length };
}
// 回 [{ x: 那一条, s: 0–1 有多像 }]，最像的在前。两种算法取高的：整条里认得的字占多少；跟某一种问法两边对起来有多像
function kbFind(q, ix) {
	const T = [...new Set(kbTok(q))]; if (!T.length) return []; const w = (t) => { const d = ix.df.get(t); return d ? Math.log(1 + ix.N / d) : Math.log(1 + ix.N) * 1.05; }, sum = (l) => { let n = 0; l.forEach((t) => { n += w(t); }); return n; }, all = sum(T);
	return ix.D.map(({ x, f, P }) => {
		let s = 0, hit = false; for (const t of T) { const v = f.get(t); if (v) { s += w(t) * (v / (v + 1.1)); if (v > 2) hit = true; } } s /= all; if (!hit) s *= 0.5; // 只在正文里提到过的不算找到
		let m = 0; for (const p of P) { let h = 0; for (const t of T) if (p.has(t)) h += w(t); if (h) m = Math.max(m, 2 * h / (all + sum(p))); }
		return { x, s: Math.max(s * 0.8 + m * 0.2, m * 0.92) };
	}).sort((a, b) => b.s - a.s).slice(0, 5);
}
// 有多像才直接答：很像，或者比第二名像得多；再差一点的列出来问「是不是想问」；都不像就说没有
const KB_NEAR = 0.15;
function kbSure(r) { if (r[0] && r[0].e != null) return knKbSure(r); const a = r[0], b = r[1] ? r[1].s : 0; return !!a && (a.s >= 0.5 || (a.s >= 0.32 && a.s >= b * 1.3) || (a.s >= 0.3 && a.s >= b * 2)); }
async function kbAsk(q) { const d = await kbGet(); if (!d || !d.length) return []; KB.idx = KB.idx || kbIndex(d); const l = kbFind(q, KB.idx); if (typeof KN !== 'object' || !KN.net) return l; await knKbPrep(d); return knKb(q, d, l); } // 新模型在：字面加意思一起比
const kbNear = (y) => (y.e != null ? y.e > KN.net.H.none - 0.1 : y.s >= KB_NEAR), kbTop = (y) => (y.e != null ? y.e > KN.net.H.none + 0.25 : y.s >= 0.6);
// 一条常见问题变成卡片：先放开头，长的点「看全部」。只认粗体、列表、站内页面，别的照原样当字
function kbHtml(a) {
	const inl = (t) => esc(t).replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)\s]*\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>'); let h = '', li = false;
	for (const l of String(a || '').split('\n')) { const m = /^\s*(?:[-·]|(\d+)\.)\s+(.*)$/.exec(l); if (m) { if (!li) { h += '<ul>'; li = true; } h += `<li${m[1] ? ` data-n="${m[1]}"` : ''}>${inl(m[2])}</li>`; } else { if (li) { h += '</ul>'; li = false; } if (l.trim()) h += `<p>${inl(l)}</p>`; } } return h + (li ? '</ul>' : '');
}
const kbEl = (x) => axEl('kycd kykb', `<h4>${esc(x.q)}</h4><div class="kbx">${kbHtml(x.a)}</div>`);
function kbCut(c) { const d = c.querySelector('.kbx'); d.classList.add('cut'); const g = axEl('kybs', kyBt('查看全部', () => axGrowBox(c, () => { d.classList.remove('cut'); g.remove(); }))); c.appendChild(g); }
function kbCard(b, x) { const c = kyAdd(b, kbEl(x)); if (c.querySelector('.kbx').scrollHeight > 250) kbCut(c); return c; }
const kbChips = (b, l) => kyChips(b, l.map((x) => [x.q, Object.assign(() => { kyMe(x.q); kbCard(kyRow(), x); }, { _q: x.q })]));
// 去资料库找：很像就直接答，有点像就列出来问，都不像回 false
async function kbSay(b, q, lk) { // lk：她自己猜到了几件事。这时资料库没把握就不列「你是想问」，让 kyLost 列她猜的（12/27 量过，91 句练习题里资料库没把握的没有一条是对的）
	const r = await kbAsk(q); if (kbSure(r)) { kbCard(b, r[0].x); const m = r.slice(1).filter((y) => y.s >= Math.max(0.3, r[0].s * 0.6)).slice(0, 2).map((y) => y.x); if (m.length) { kyAdd(b, axEl('kyh', '也可能是')); kbChips(b, m); } return true; }
	const l = r.filter(kbNear).slice(0, 3).map((y) => y.x); if (!l.length || lk) return false; kyTx(b, '你是想问：'); kbChips(b, l); return true;
}

/* ---- 网址名单：天气、新闻用哪几个网址由官网定（cloud/kysrc.js），路由器转给手机；拿不到用自带的 ---- */
const KY_SRC = { wx: { f: 'https://api.open-meteo.com/v1/forecast', g: 'https://geocoding-api.open-meteo.com/v1/search' } }, kyUrl = (u) => typeof u === 'string' && /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~/-]*$/.test(u);
let kySrcP = null;
const kySrc = () => (kySrcP = kySrcP || Promise.race([P('kg_src', {}, 12000), new Promise((ok) => setTimeout(ok, 3000))]).catch(() => null).then((r) => (r && r.wx && kyUrl(r.wx.f) && kyUrl(r.wx.g) ? r : KY_SRC)));

/* ---- 天气 ---- */
const WX_T = [[[0], '晴'], [[1], '大致晴'], [[2], '多云'], [[3], '阴'], [[45, 48], '雾'], [[51, 53, 55, 56, 57], '毛毛雨'], [[61, 80], '小雨'], [[63, 81], '中雨'], [[65, 82], '大雨'], [[66, 67], '冻雨'], [[71, 77, 85], '小雪'], [[73], '中雪'], [[75, 86], '大雪'], [[95], '雷雨'], [[96, 99], '雷雨夹冰雹']];
const wxT = (c) => (WX_T.find((x) => x[0].includes(+c)) || [0, '—'])[1];
async function kyJson(u, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 12000); try { const r = await fetch(u, { signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } }
const WX_HERE = '当前位置'; // 点了「使用当前位置」的：只存这台手机，每次重新取，取不到用上次的
const wxGet = () => { let v = KY.cfg.city; const l = store.get('rp_kycity'); if (!axOwn() || (l || '').startsWith(WX_HERE)) v = l || v; const m = /^(.+)\|(-?[\d.]+)\|(-?[\d.]+)$/.exec(v || ''); return m ? { n: m[1], la: +m[2], lo: +m[3] } : null; };
async function wxSave(c) { if (axOwn() && c.n !== WX_HERE) store.del('rp_kycity'); const v = c.n.slice(0, 8) + '|' + c.la.toFixed(2) + '|' + c.lo.toFixed(2); if (axOwn() && c.n !== WX_HERE) { const me = KY.cfg.me; KY.cfg = Object.assign(await P('kg_set', { city: v }), { me }); } else store.set('rp_kycity', v); }
// 手机、电脑浏览器自带的定位：要 https；老 App 没有定位权限，不给按钮。坐标只留一位小数（约 10 公里）
const wxGeo = () => !!navigator.geolocation && window.isSecureContext && (!IN_APP || !verNewer('6.7.0', APP_VER));
const wxPos = (ms) => new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => { const la = +p.coords.latitude.toFixed(1), lo = +p.coords.longitude.toFixed(1); isFinite(la) && isFinite(lo) ? ok({ n: WX_HERE, la, lo }) : no({ code: 2 }); }, no, { enableHighAccuracy: false, maximumAge: 6e5, timeout: ms || 15000 }));
async function wxHere(b) {
	try { const c = await kyDo(b, '正在定位', () => wxPos()); await wxSave(c).catch(() => {}); return c; }
	catch (e) { kyTx(b, e && e.code === 1 ? '未获得定位权限 可在系统设置中开启' : '定位失败'); return null; }
}
// 问城市：打字，或者点「使用当前位置」
async function wxWhich(b, q) {
	const typed = (t, x) => (/^(?:no|stop|keep)$/.test((x.acts[0] || {}).i || '') ? null : t.trim().replace(/天气|新闻|的/g, '').slice(0, 20) || undefined);
	const v = q.here !== false && wxGeo() ? await kyAsk(b, q.t, [['使用当前位置', WX_HERE]], typed) : (kyTx(b, q.t), await kyWait(typed));
	if (v !== WX_HERE) return v || null; const c = await wxHere(b); return c || wxWhich(b, { ...q, t: q.t, here: false });
}
async function wxCity(b, name) {
	const q = name.replace(/(?:市|县|区)$/, ''), get = async (n) => ((await kyJson((await kySrc()).wx.g + '?count=6&language=zh&format=json&name=' + encodeURIComponent(n))).results || []);
	const l = await kyDo(b, '正在搜索 ' + name, async () => { let r = await get(name); if (!r.length && q !== name && q.length > 1) r = await get(q); return r; });
	const seen = new Set(), L = l.map((x) => ({ n: String(x.name || '').slice(0, 20), la: +x.latitude, lo: +x.longitude, s: [x.admin1 !== x.name ? x.admin1 : '', x.country].filter(Boolean).join(' '), p: x.population || 0 })).filter((x) => { const k = x.n + x.s; if (seen.has(k) || !isFinite(x.la) || !isFinite(x.lo)) return false; seen.add(k); return true; }).slice(0, 5);
	if (!L.length) { kyTx(b, '没找到「' + name + '」，换个写法试试'); return null; } if (L.length === 1 || (L[0].p > 3e5 && L[0].p > (L[1].p || 1) * 8)) return L[0];
	const v = await kyAsk(b, '哪一个？', L.map((x) => [x.n + ' ' + x.s, x])); return v || null;
}
async function kyWx(b, a) {
	let c = null;
	if (a.city) c = await wxCity(b, a.city); else c = wxGet();
	if (!c && a.city) return false;
	if (!c) { const t = await wxWhich(b, { t: '看哪个城市？' }); if (!t) return false; if (t.la != null) c = t; else { c = await wxCity(b, t); if (!c) return false; await wxSave(c).catch(() => {}); } }
	else if (c.n === WX_HERE && !a.city && wxGeo()) { const p = await kyDo(b, '正在定位', () => wxPos(4000)).catch(() => null); if (p) { c = p; wxSave(c).catch(() => {}); } }
	else if (a.city && a.set) await wxSave(c);
	const d = await kyDo(b, '正在查看 ' + c.n + ' 的天气', async () => kyJson((await kySrc()).wx.f + `?latitude=${c.la.toFixed(2)}&longitude=${c.lo.toFixed(2)}&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=4`)).catch(() => null);
	const n = d && d.current, y = d && d.daily; if (!n || !y || !Array.isArray(y.time)) { kyErr(b, '天气现在查不到 可能是网络不通', { i: 'weather', city: a.city }); return false; }
	const R = (x) => Math.round(+x) + '°', day = (i) => (i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : '周' + '日一二三四五六'[new Date(y.time[i] + 'T12:00:00').getDay()]), rain = (i) => { const p = +(y.precipitation_probability_max || [])[i]; return p >= 20 ? ' 下雨 ' + p + '%' : ''; };
	const at = Math.min(+a.day || 0, y.time.length - 1);
	if (at) kyTx(b, c.n + day(at) + wxT(y.weather_code[at]) + '，' + R(y.temperature_2m_min[at]) + ' 到 ' + R(y.temperature_2m_max[at]) + (rain(at) ? '，' + rain(at).trim() + ' 出门带伞' : ''));
	const k = kyCard(b, [{ t: c.n + ' ' + R(n.temperature_2m), sub: wxT(n.weather_code) + ' 体感 ' + R(n.apparent_temperature), s: '湿度 ' + Math.round(+n.relative_humidity_2m) + '%' }].concat(y.time.slice(0, 4).map((t, i) => ({ t: day(i), sub: rain(i).trim(), s: wxT(y.weather_code[i]) + ' ' + R(y.temperature_2m_min[i]) + ' 到 ' + R(y.temperature_2m_max[i]) }))), [['更换城市', () => { kyMe('换城市'); return kyRun([{ i: 'weather', nc: 1 }]); }]]);
	k.appendChild(axEl('kysrc', '天气数据 <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>'));
}
KY_DO.weather = async function(b, a) { // nc：换城市，没换成的放回原来的
	if (!a.nc) return kyWx(b, a); const o = KY.cfg.city, l = store.get('rp_kycity'); KY.cfg.city = null; store.del('rp_kycity');
	try { return await kyWx(b, {}); } finally { if (!KY.cfg.city) { KY.cfg.city = o; if (!store.get('rp_kycity') && l) store.set('rp_kycity', l); } }
};

/* ---- 新闻：只有标题、来源、时间，点了去原网站看（路由器去拿，src/mcp/56-kynews.uc）---- */
const NW_C = [['top', '要闻'], ['now', '最新'], ['world', '国际'], ['tech', '科技'], ['hk', '港台'], ['fin', '财经'], ['soc', '社会']], nwT = (c) => (NW_C.find((x) => x[0] === c) || NW_C[0])[1];
const nwAgo = (t) => { const s = Date.now() / 1000 - t; if (!t) return ''; if (s < 3600) return s < 60 ? '刚刚' : Math.round(s / 60) + ' 分钟前'; if (s < 86400) return Math.round(s / 3600) + ' 小时前'; const d = new Date(t * 1000); return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; };
const nwRow = (x) => { const m = [x[2], nwAgo(x[3])].filter(Boolean).join(' · '), i = `<b>${esc(x[0])}</b><small>${esc(m)}</small>`; return /^https:\/\/[!-~]+$/.test(x[1]) ? `<a class="nwr" href="${esc(x[1])}" target="_blank" rel="noopener noreferrer">${i}</a>` : `<div class="nwr">${i}</div>`; };
// l：[[标题, 网址, 来源, 秒]…]，存对话、刷新以后也用它画（42-ktalk.js）
function nwEl(t, l, bad) {
	const N = 6, e = axEl('kycd kynw', `<h4>${esc(t)}</h4><div class="nwl">${l.slice(0, N).map(nwRow).join('')}</div>` + (bad ? `<p class="kysrc">${esc(bad)}</p>` : '')); e._nw = { t, l, bad }; e.dataset.sec = '新闻标题没带';
	if (l.length > N) { const g = axEl('kybs', kyBt('显示更多', () => axGrowBox(e, () => { e.querySelector('.nwl').insertAdjacentHTML('beforeend', l.slice(N).map(nwRow).join('')); g.remove(); }))); e.querySelector('.nwl').after(g); } return e;
}
const kyNwB = (w) => [`搜索${w}新闻`, () => { window.open('https://www.bing.com/news/search?q=' + encodeURIComponent(w + ' 新闻'), '_blank', 'noopener,noreferrer'); }];
KY_DO.news = async function(b, a) {
	let w = a.q || '';
	if (a.c === 'local') { const c = wxGet(); if (c && c.n !== WX_HERE) w = c.n.length > 2 ? c.n.replace(/市$/, '') : c.n; else { w = await wxWhich(b, { t: '看哪个城市的新闻？', here: false }); if (!w) return false; } }
	if (a.c === 'local' || a.c === 'find') { kyTx(b, w + '的新闻我这里没有，可以在浏览器里看'); return kyChips(b, [kyNwB(w), kySayB('要闻', '今天有什么新闻')]); }
	const c = a.c || 'top'; let r = null; try { r = await kyDo(b, '正在获取新闻', () => P('kg_news', { c }, 60000)); } catch (e) {}
	const seen = new Set(), L = ((r && r.l) || []).map((x) => [String(x.t || ''), String(x.u || ''), String(x.s || ''), Math.floor((Date.parse(x.d) || 0) / 1000)]).filter((x) => { const k = x[0].replace(/\s/g, ''); if (!k || seen.has(k) || (x[3] && Date.now() / 1000 - x[3] > 7 * 86400)) return false; seen.add(k); return true; }).sort((x, y) => y[3] - x[3]).slice(0, 20);
	if (!L.length) { kyErr(b, '新闻获取失败 请稍后重试', { i: 'news', c }); return false; }
	const bad = (r.bad || []).join('、'); kyAdd(b, nwEl(nwT(c), L, bad ? bad + ' 暂时无法访问' : ''));
	kyChips(b, [a.q && kyNwB(a.q), ...NW_C.slice(0, 5).filter((x) => x[0] !== c).map((x) => kySayB(x[1], x[1] + '新闻'))]);
};

/* ---- 百科 ---- */
async function wkFind(q) {
	const u = 'https://zh.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&redirects=1&converttitles=1&generator=search&gsrlimit=3&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exlimit=3&uselang=zh-cn&variant=zh-cn&gsrsearch=' + encodeURIComponent(q);
	const r = await kyJson(u, 12000), l = ((r.query || {}).pages || []).slice().sort((x, y) => (x.index || 9) - (y.index || 9)); return l.map((x) => ({ t: String(x.title || ''), x: String(x.extract || '').trim(), u: 'https://zh.wikipedia.org/zh-cn/' + encodeURIComponent(String(x.title || '').replace(/ /g, '_')) })).filter((x) => x.t && x.x);
}
function wkCard(b, x) {
	const t = x.x.length > 260 ? x.x.slice(0, 260).replace(/[^。！？]*$/, '') || x.x.slice(0, 260) + '…' : x.x, c = kyAdd(b, axEl('kycd kykb', `<h4>${esc(x.t)}</h4><div class="kbx"><p>${esc(t)}</p></div><div class="kybs">${kyBt('查看全文', () => { window.open(x.u, '_blank', 'noopener,noreferrer'); })}</div>`));
	c.appendChild(axEl('kysrc', '来自维基百科')); c.dataset.sec = '百科内容没带'; return c;
}
const kyWebB = (q) => ['搜「' + (q.length > 12 ? q.slice(0, 12) + '…' : q) + '」', () => { window.open('https://www.bing.com/search?q=' + encodeURIComponent(q), '_blank', 'noopener,noreferrer'); }];
// 查一样东西：先资料库，再百科，都没有就给搜索按钮
async function kyFind(b, q, o) {
	q = String(q || '').trim().slice(0, 60); if (!q) { kyTx(b, '要查什么？'); return; } o = o || {};
	// 「什么是 X」：资料库里有专门讲它的才用，只是提到过的去查百科
	if (!o.wiki) { const r = await kbAsk(q); if (kbSure(r) && (!o.def || kbTop(r[0]))) return kbSay(b, q); }
	let l = null; try { l = await kyDo(b, '正在搜索「' + q.slice(0, 16) + '」', () => wkFind(q)); } catch (e) {}
	if (l && l.length) { wkCard(b, l[0]); return kyChips(b, l.slice(1).map((x) => [x.t, () => { kyMe(x.t); wkCard(kyRow(), x); }]).concat([kyWebB(q)])); }
	if (!o.wiki && !o.def && (await kbSay(b, q))) return kyChips(b, [kyWebB(q)]);
	kyTx(b, l ? '没查到「' + q.slice(0, 16) + '」' : '维基百科现在打不开，国内的网络要走代理'); kyChips(b, [kyWebB(q)]);
}
KY_DO.wiki = async function(b, a) { return kyFind(b, a.q, { wiki: a.w === 'wiki', def: 1 }); };
