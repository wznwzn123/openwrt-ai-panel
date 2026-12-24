/* ---------------- 6.7 かぐや 的新闻标题（用户 12/24 定用哪几家）----------------
 * 只取标题、链接、时间，点了去原网站看，不抓正文。这些站不让网页直接读，所以由路由器去拿；每家存 10 分钟，家里几台手机共用。
 * 网址名单从官网拿（cloud/kysrc.js 的 /api/kysrc，一天一次），拿不到用下面自带的。直连不通再走本机代理。
 * 测试用 CMCP_KYS_D（放哪）、CMCP_KG_HUB（官网）、CMCP_KYS_T（假的新闻网站地址） */
const KYS0 = {
	v: 1,
	wx: { f: 'https://api.open-meteo.com/v1/forecast', g: 'https://geocoding-api.open-meteo.com/v1/search' },
	news: [
		{ id: 'cn-top', n: '中国新闻网', c: 'top', u: 'https://www.chinanews.com.cn/rss/importnews.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-now', n: '中国新闻网', c: 'now', u: 'https://www.chinanews.com.cn/rss/scroll-news.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-world', n: '中国新闻网', c: 'world', u: 'https://www.chinanews.com.cn/rss/world.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-fin', n: '中国新闻网', c: 'fin', u: 'https://www.chinanews.com.cn/rss/finance.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-soc', n: '中国新闻网', c: 'soc', u: 'https://www.chinanews.com.cn/rss/society.xml', h: 'chinanews.com.cn' },
		{ id: 'hk-world', n: '香港电台', c: 'world', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml', h: 'rthk.hk' },
		{ id: 'hk-local', n: '香港电台', c: 'hk', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_clocal.xml', h: 'rthk.hk' },
		{ id: 'hk-gc', n: '香港电台', c: 'hk', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_greaterchina.xml', h: 'rthk.hk' },
		{ id: 'ithome', n: 'IT之家', c: 'tech', u: 'https://www.ithome.com/rss/', h: 'ithome.com', no: '到手价|领券|补贴后|立减|直降|新低|包邮|发车|好价|元起|→|京东|天猫|淘宝|拼多多' },
	],
};
const KYS_D = getenv('CMCP_KYS_D') || '/tmp/cmcp_news', KYS_C = { top: 1, now: 1, world: 1, tech: 1, hk: 1, fin: 1, soc: 1 };
function kys_url(u) { return type(u) == 'string' && length(u) <= 300 && re_all(u, /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~\/?&=%+-]*$/); }
function kys_clean(j) { // 官网回的名单不对就不要（用自带的）
	if (type(j) != 'object' || type(j.news) != 'array' || type(j.wx) != 'object' || !kys_url(j.wx.f) || !kys_url(j.wx.g)) return null;
	let l = [], id = {};
	for (let x in slice(j.news, 0, 40)) {
		if (type(x) != 'object' || !re_all('' + (x.id ?? ''), /^[a-z0-9-]+$/) || length(x.id) > 20 || id[x.id] || !KYS_C[x.c ?? ''] || !kys_url(x.u) || type(x.n) != 'string' || !length(x.n) || length(x.n) > 40 || !re_all('' + (x.h ?? ''), /^[a-z0-9.-]+\.[a-z]+$/)) continue;
		id[x.id] = 1; let no = type(x.no) == 'string' && length(x.no) <= 300 ? x.no : null; if (no) try { regexp(no); } catch (e) { no = null; }
		push(l, { id: x.id, n: aic_u8(x.n, 40), c: x.c, u: x.u, h: x.h, ...(no ? { no } : {}) });
	}
	return { v: +(j.v ?? 0) || 0, wx: { f: j.wx.f, g: j.wx.g }, news: l };
}
function kys_dir() { if (!stat(KYS_D)) sh('mkdir -p ' + shq(KYS_D) + ' && chmod 700 ' + shq(KYS_D)); }
function kys_get() {
	kys_dir(); let f = KYS_D + '/src.json', st = stat(f), fl = KYS_D + '/src.fail';
	if ((!st || time() - st.mtime > 86400) && time() - (stat(fl)?.mtime ?? 0) > 600) {
		let tmp = KYS_D + '/src.dl'; sh(sprintf('curl -sf -m 8 --max-filesize 60000 -o %s %s', shq(tmp), shq((getenv('CMCP_KG_HUB') || CL.ann_hub()) + '/api/kysrc')));
		let o = kys_clean(cmcp_readj(tmp, null)); if (o) { cmcp_writej(f, o); unlink(fl); } else writefile(fl, '1'); unlink(tmp);
	}
	return kys_clean(cmcp_readj(f, null)) ?? KYS0;
}
function kys_text(s) { // 标题：去掉 CDATA、标签，&amp; 这些换回来
	s = trim(s ?? ''); if (substr(s, 0, 9) == '<![CDATA[') { s = substr(s, 9); let e = index(s, ']]>'); if (e >= 0) s = substr(s, 0, e); }
	s = replace(s, /<[^>]*>/g, ''); for (let k in [['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&#39;', "'"], ['&apos;', "'"], ['&nbsp;', ' '], ['&middot;', '·'], ['&amp;', '&']]) s = join(k[1], split(s, k[0]));
	s = replace(s, /&#[0-9]+;/g, (m) => { let n = +substr(m, 2, length(m) - 3); return n >= 32 && n < 1114112 ? uchr(n) : ''; });
	return aic_u8(trim(replace(s, /[[:cntrl:][:space:]]+/g, ' ')), 300);
}
function kys_tag(x, t) { let a = index(x, '<' + t + '>'); if (a < 0) return null; a += length(t) + 2; let b = index(substr(x, a), '</' + t + '>'); return b < 0 ? null : substr(x, a, b); }
function kys_rss(s, src) {
	let l = [], no = src.no ? regexp(src.no) : null;
	for (let x in slice(split(s, '<item>'), 1, 41)) {
		let t = kys_text(kys_tag(x, 'title')), u = kys_text(kys_tag(x, 'link')), d = trim(kys_tag(x, 'pubDate') ?? '');
		if (length(t) < 6 || length(u) > 400 || !re_all(u, /^https?:\/\/[A-Za-z0-9.-]+\/[!-~]*$/)) continue;
		let m = match(u, /^https?:\/\/([A-Za-z0-9.-]+)(\/.*)/);
		let h = lc(m[1]); if (h != src.h && substr(h, -length(src.h) - 1) != '.' + src.h) continue; // 链到别的网站的不要
		if (no && match(t, no)) continue;
		push(l, { t, u: 'https://' + m[1] + m[2], d: re_n(d, /^[A-Za-z0-9 ,:+-]+$/, 8, 40) ? d : '' });
		if (length(l) >= 25) break;
	}
	return l;
}
// 几家一起拿（同时开始）；px 空的是直连
function kys_pull(L, px) {
	let c = '', ua = 'Mozilla/5.0 (compatible; router-panel RSS)', cf = KYS_D + '/px';
	if (length(px)) { writefile(cf, 'proxy = "' + replace(replace(px, /\\/g, '\\\\'), /"/g, '\\"') + '"\n'); sh('chmod 600 ' + shq(cf)); }
	for (let x in L) { let u = getenv('CMCP_KYS_T') ? getenv('CMCP_KYS_T') + '/' + x.id : x.u; c += sprintf("(curl -sfL %s --proto-redir =https --max-redirs 3 --connect-timeout 6 -m 15 -A %s %s 2>/dev/null | head -c 1500000 > %s) & ", length(px) ? '-K ' + shq(cf) : '', shq(ua), shq(u), shq(KYS_D + '/' + x.id + '.dl')); }
	sh(c + 'wait'); unlink(cf);
	let bad = [];
	for (let x in L) { let f = KYS_D + '/' + x.id, l = kys_rss(readfile(f + '.dl') ?? '', x); unlink(f + '.dl'); if (length(l)) cmcp_writej(f + '.json', { l }); else push(bad, x); }
	return bad;
}
P.kg_src = function() { let o = kys_get(), c = {}; for (let x in o.news) c[x.c] = 1; return { wx: o.wx, c: keys(c) }; };
P.kg_news = function(a) {
	let c = '' + (a?.c ?? 'top'); if (!KYS_C[c]) die('没有这个分类');
	let L = filter(kys_get().news, (x) => x.c == c), now = time(), age = (x) => now - (stat(KYS_D + '/' + x.id + '.json')?.mtime ?? 0);
	if (!length(L)) die('这个分类暂不提供');
	let old = filter(L, (x) => age(x) > (a?.fresh === true ? 60 : 600));
	// 刚失败过的等一分钟，免得一直点一直卡
	old = filter(old, (x) => now - (stat(KYS_D + '/' + x.id + '.fail')?.mtime ?? 0) > 60);
	if (length(old)) {
		let bad = kys_pull(old, ''); if (length(bad)) { let px = aic_px(); if (length(px)) bad = kys_pull(bad, px); }
		for (let x in bad) writefile(KYS_D + '/' + x.id + '.fail', '1');
	}
	let l = [], bad = [];
	for (let x in L) { let o = cmcp_readj(KYS_D + '/' + x.id + '.json', null), g = age(x); if (type(o?.l) != 'array' || g > 86400) { if (index(bad, x.n) < 0) push(bad, x.n); continue; } for (let y in o.l) push(l, { ...y, s: x.n }); }
	return { c, l, bad };
};
