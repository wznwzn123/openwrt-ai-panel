// 6.7 第 7 项 かぐや 的新闻标题和网址名单（src/mcp/56-kynews.uc、cloud/kysrc.js）：假的新闻网站和官网
// UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_kynews.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { KYSRC } from '../kysrc.js';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpnw-')), TOKEN = 'tok' + 'a'.repeat(30), D = E + '/news';
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'k'.repeat(40) }));
const hit = {}; let hub = 'ok', src = null, down = {}, slow = 0;
const rss = (l, cd) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>频道</title><link>https://x</link>` + l.map((x) => `<item><title>${cd ? '<![CDATA[' + x[0] + ']]>' : x[0]}</title>${cd ? '' : '<description>正文 <title>假</title></description>'}<guid>g</guid><link>${x[1]}</link><description>${cd ? '<![CDATA[正文]]>' : '&lt;p&gt;正文&lt;/p&gt;'}</description><pubDate>${x[2] || 'Fri, 25 Dec 2026 00:03:04 +0800'}</pubDate></item>`).join('') + '</channel></rss>';
const FEED = {
	'cn-top': () => rss([['中国成功发射遥感五十一号01-03星', 'https://www.chinanews.com.cn/gn/2026/12-25/1.shtml'], ['标题里有 &amp;lt;b&amp;gt; 和 &quot;引号&quot; &#183; 圆点', 'http://www.chinanews.com/gn/2.shtml'], ['A &amp; B &#20013;文标题', 'http://www.chinanews.com.cn/gn/3.shtml', '乱写的日期 <b>'], ['链到别处的标题一条', 'https://evil.example/x'], ['名字很像的域名一条', 'https://evilchinanews.com.cn/x'], ['短', 'https://www.chinanews.com.cn/4'], ['js 链接标题一条', 'javascript:alert(1)']]),
	'cn-world': () => rss([['国际新闻第一条标题', 'https://www.chinanews.com.cn/gj/1.shtml']]),
	'hk-world': () => rss([['國際新聞第一條　全形空格', 'https://news.rthk.hk/rthk/ch/component/k2/1.htm', 'Thu, 24 Dec 2026 23:06:27 +0800']], true),
	ithome: () => rss([['苹果可变光圈新专利获批', 'https://www.ithome.com/1/047/186.htm', 'Thu, 24 Dec 2026 12:04:36 GMT'], ['华为 Mate 80 到手价 5399 元', 'https://www.ithome.com/1/047/187.htm'], ['鼠标 8499 → 5399 限时', 'https://www.ithome.com/1/047/188.htm'], ['某电视京东自营补贴', 'https://www.ithome.com/1/047/189.htm']]),
	'hk-local': () => rss(Array.from({ length: 60 }, (_, i) => ['本地新聞標題第 ' + i + ' 條', 'https://news.rthk.hk/' + i])), 'hk-gc': () => '<html>不是 RSS</html>',
};
const sv = http.createServer(async (q, s) => {
	const p = q.url.slice(1); hit[p] = (hit[p] || 0) + 1;
	if (p === 'api/kysrc') { if (hub === '500') { s.writeHead(500); return s.end(); } return s.end(hub === 'html' ? '<html>' : JSON.stringify(src || { ok: true, ...KYSRC })); }
	if (slow) await new Promise((z) => setTimeout(z, slow)); if (down[p] || !FEED[p]) { s.writeHead(503); return s.end('x'); } s.end(FEED[p]());
});
await new Promise((z) => sv.listen(0, '127.0.0.1', z)); const B = 'http://127.0.0.1:' + sv.address().port;
const ENV = { CLAUDE_MCP_CONF: E + '/config.json', CMCP_KG_HUB: B, CMCP_KYS_T: B, CMCP_KYS_D: D, CMCP_AIC_PX: '', NO_PROXY: '', no_proxy: '', http_proxy: '', HTTP_PROXY: '', https_proxy: '', HTTPS_PROXY: '', all_proxy: '', ALL_PROXY: '', REQUEST_METHOD: 'POST' }; let id = 0;
const P = (m, a) => new Promise((z) => { const b = JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'panel/' + m, params: a || {}, client: 'panel' }), p = spawn('sh', ['-c', UC + ' ' + path.resolve('../src/www/cgi-bin/mcp')], { env: { ...process.env, ...ENV, PATH_INFO: '/' + TOKEN, CONTENT_LENGTH: String(Buffer.byteLength(b)) } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', () => { const i = o.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(o.slice(i + 4)); } catch (e) {} z(!j ? { raw: o } : j.error ? { err: j.error.message } : j.result); }); p.stdin.end(b); });
const age = (f, s) => { const t = Date.now() / 1000 - s; fs.utimesSync(D + '/' + f, t, t); }, wipe = () => fs.rmSync(D, { recursive: true, force: true });

let r = await P('kg_src'); ok('名单：天气网址和有哪几类', r.wx.f === KYSRC.wx.f && r.wx.g === KYSRC.wx.g && ['top', 'now', 'world', 'tech', 'hk', 'fin', 'soc'].every((c) => r.c.includes(c)), r);
r = await P('kg_news', { c: 'top' });
ok('要闻：标题、链接、来源、时间', r.l && r.l[0].t === '中国成功发射遥感五十一号01-03星' && r.l[0].u === 'https://www.chinanews.com.cn/gn/2026/12-25/1.shtml' && r.l[0].s === '中国新闻网' && r.l[0].d === 'Fri, 25 Dec 2026 00:03:04 +0800', r);
ok('链到别的网站、名字很像的域名、js 链接、太短的都不要', r.l && r.l.length === 2, r.l); ok('转义的字换回来，http 换成 https，乱写的日期去掉', r.l[1].t === 'A & B 中文标题' && r.l[1].u === 'https://www.chinanews.com.cn/gn/3.shtml' && r.l[1].d === '', r.l[1]);
ok('放新闻的文件夹只有 root 能进', (fs.statSync(D).mode & 0o777) === 0o700);
r = await P('kg_news', { c: 'top' }); ok('10 分钟内不再去拿', hit['cn-top'] === 1 && r.l.length === 2, hit); ok('名单一天只问官网一次', hit['api/kysrc'] === 1, hit);
age('cn-top.json', 700); await P('kg_news', { c: 'top' }); ok('过了 10 分钟再拿', hit['cn-top'] === 2, hit);
slow = 700; let t0 = Date.now(); r = await P('kg_news', { c: 'world' }); ok('国际：两家一起，同时去拿', r.l.length === 2 && r.l.some((x) => x.s === '香港电台' && x.t === '國際新聞第一條　全形空格') && !r.bad.length && Date.now() - t0 < 1700, [r, Date.now() - t0]); slow = 0;
r = await P('kg_news', { c: 'tech' }); ok('科技：推广的不要', r.l.length === 1 && r.l[0].t === '苹果可变光圈新专利获批' && r.l[0].d.endsWith('GMT'), r.l);
r = await P('kg_news', { c: 'hk' }); ok('一家坏了：另一家照样有，最多 25 条', r.l.length === 25 && !r.bad.length === false || (r.l.length === 25 && r.bad.length === 1), r.bad); ok('写出哪家没拿到', JSON.stringify(r.bad) === '["香港电台"]', r.bad);
const h0 = hit['hk-gc']; await P('kg_news', { c: 'hk' }); ok('刚失败过的一分钟内不再去拿', hit['hk-gc'] === h0, hit);
down['cn-top'] = 1; age('cn-top.json', 4000); r = await P('kg_news', { c: 'top' }); ok('拿不到：一天内的旧的先用', r.l.length === 2 && !r.bad.length, r); age('cn-top.json', 90000); fs.rmSync(D + '/cn-top.fail', { force: true }); r = await P('kg_news', { c: 'top' }); ok('太旧的不用，写没拿到', !r.l.length && r.bad[0] === '中国新闻网', r); delete down['cn-top'];
r = await P('kg_news', { c: '../x' }); ok('乱写的分类不收', !!r.err, r); r = await P('kg_news', {}); ok('不写分类就是要闻', r.c === 'top');
ok('用完不留下载的原文', !fs.readdirSync(D).some((x) => /\.dl$|^px$/.test(x)), fs.readdirSync(D));
/* 名单 */
wipe(); hub = '500'; r = await P('kg_src'); ok('官网拿不到：用自带的', r.wx.f === KYSRC.wx.f && r.c.length === 7, r); const h1 = hit['api/kysrc']; await P('kg_src'); ok('拿不到的 10 分钟内不再问', hit['api/kysrc'] === h1);
wipe(); hub = 'html'; r = await P('kg_src'); ok('回的不是名单：用自带的', r.c.length === 7, r); hub = 'ok';
wipe(); src = { v: 2, wx: { f: 'https://wx.example/v1/f', g: 'https://wx.example/v1/g' }, news: [KYSRC.news[0], { ...KYSRC.news[1], u: 'http://not-https/x' }, { ...KYSRC.news[2], u: 'https://a.b/x;reboot' }, { ...KYSRC.news[3], c: 'zz' }, { ...KYSRC.news[4], id: '../../etc/x' }, { ...KYSRC.news[5], no: '(' }] };
r = await P('kg_src'); ok('官网换了网址：跟着换；写错的一条条跳过', r.wx.f === 'https://wx.example/v1/f' && JSON.stringify(r.c.sort()) === '["top","world"]', r);
r = await P('kg_news', { c: 'tech' }); ok('官网拿掉的一类：说不提供', /暂不提供/.test(r.err), r); r = await P('kg_news', { c: 'world' }); ok('推广规则写坏了：不过滤，不出错', r.l && r.l.length === 1, r);
wipe(); src = { v: 3, wx: { f: 'http://a/b', g: 'https://wx.example/v1/g' }, news: KYSRC.news }; r = await P('kg_src'); ok('天气网址不是 https：整份不要', r.wx.f === KYSRC.wx.f, r); src = null;
/* 直连不通走本机代理 */
{ wipe(); await P('kg_src'); let px = 0; const pv = http.createServer((q, s) => { px++; s.end(FEED['cn-top']()); }); await new Promise((z) => pv.listen(0, '127.0.0.1', z)); down['cn-top'] = 1; ENV.CMCP_AIC_PX = 'http://user:p"w@127.0.0.1:' + pv.address().port; r = await P('kg_news', { c: 'top' }); ok('直连拿不到：走路由器的代理再试', px === 1 && r.l.length === 2, [px, r]); ok('代理的密码不留在文件里', !fs.existsSync(D + '/px')); ENV.CMCP_AIC_PX = ''; delete down['cn-top']; pv.close(); }
/* 自带的那份跟官网的一样 */
{ const t = fs.readFileSync('../src/mcp/56-kynews.uc', 'utf8'), a = t.indexOf('const KYS0 = ') + 13, b = t.indexOf('\n};\n', a) + 2; ok('路由器自带的名单跟官网的一样', JSON.stringify(new Function('return ' + t.slice(a, b))()) === JSON.stringify(KYSRC)); }
/* 官网接口 */
{ const { default: load } = await import('./load.mjs').catch(() => ({})); const s = fs.readFileSync('hub.js', 'utf8'); ok('官网有这个接口，给浏览器和路由器缓存 1 小时', /p === '\/api\/kysrc'/.test(s) && /\.\.\.KYSRC/.test(s)); }
sv.close(); fs.rmSync(E, { recursive: true, force: true });
const bad = results.filter((x) => !x[1]); for (const b of bad) console.log('✗ ' + b[0] + '：' + JSON.stringify(b[2] || '').slice(0, 500)); console.log(`かぐや 的新闻（路由器）：${results.length - bad.length}/${results.length} 通过`); process.exit(bad.length ? 1 : 0);
