// かぐや 识别二维码：码里写的是什么（Wi-Fi、网址、订阅、节点、文字）；真的拿图去认（正的、斜的、小的、反色、拍糊的）；
// 没接 AI、接了 AI、家人三种情况；密码和码里的内容不带给别的 AI。ONE=1 只跑 390 深色；截图 tests/panel/shots/qr-*.png
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { respond } = require('./mock');
const ROOT = path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), results = [], problems = [];
const ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 420) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n); };
const W = (ms) => new Promise((r) => setTimeout(r, ms));
/* ---- 码里写的是什么 ---- */
{
	const { qrKind } = new Function('KY_DO', 'atob', 'escape', fs.readFileSync(path.join(__dirname, '../../src/panel/42-kyqr.js'), 'utf8') + ';return { qrKind };')({}, (x) => Buffer.from(x, 'base64').toString('latin1'), escape);
	const b64 = (s) => Buffer.from(s).toString('base64');
	const T = [
		['Wi-Fi', 'WIFI:T:WPA;S:Home;P:abc12345;;', { k: 'wifi', s: 'Home', p: 'abc12345', hid: false }], ['顺序不一样、隐藏的', 'WIFI:S:家里;H:true;P:12345678;T:WPA2;;', { k: 'wifi', s: '家里', p: '12345678', hid: true }],
		['名字密码里有分号冒号反斜杠', 'WIFI:T:WPA;S:a\\;b\\:c;P:p\\\\w\\;1\\,2;;', { k: 'wifi', s: 'a;b:c', p: 'p\\w;1,2', hid: false }], ['无密码', 'WIFI:T:nopass;S:Cafe;;', { k: 'wifi', s: 'Cafe', p: '', hid: false }], ['加了引号的', 'wifi:T:WPA;S:"1234";P:"abcd1234";;', { k: 'wifi', s: '1234', p: 'abcd1234', hid: false }],
		['没有名字的 Wi-Fi 当文字', 'WIFI:T:WPA;P:1;;', { k: 'text' }],
		['clash 订阅', 'clash://install-config?url=https%3A%2F%2Fa.example%2Fapi%2Fv1%2Fclient%2Fsubscribe%3Ftoken%3Dx1&name=%E6%9C%BA%E5%9C%BA', { k: 'sub', u: 'https://a.example/api/v1/client/subscribe?token=x1', n: '机场' }], ['sub:// 订阅', 'sub://' + b64('https://a.example/link/abcdefgh?sub=3') + '#n', { k: 'sub', u: 'https://a.example/link/abcdefgh?sub=3' }], ['小火箭', 'shadowrocket://add/sub://' + b64('https://a.example/s/1') + '?remark=x', { k: 'sub', u: 'https://a.example/s/1' }],
		['直接是订阅网址', 'https://a.example/api/v1/client/subscribe?token=abc', { k: 'sub', u: 'https://a.example/api/v1/client/subscribe?token=abc' }], ['clash 里不是网址的不当订阅', 'clash://install-config?url=javascript%3Aalert(1)', { k: 'text' }],
		['单个节点', 'vmess://' + b64('{"v":"2"}'), { k: 'node' }], ['ss 节点', 'ss://abc@1.2.3.4:443#x', { k: 'node' }],
		['普通网址', 'https://www.example.com/a?b=1', { k: 'url', h: 'www.example.com' }], ['藏了账号的假网址：写真正的域名', 'https://www.google.com@evil.example/x', { k: 'url', h: 'evil.example' }], ['中文域名写成 xn--', 'https://аррӏе.com/', { k: 'url', h: 'xn--80ak6aa92e.com' }],
		['面板的登录码', 'https://r.example/panel/#code=12345678', { k: 'login' }], ['脚本不当网址', 'javascript:alert(1)', { k: 'text' }], ['电话', 'tel:10086', { k: 'text' }], ['微信付款', 'wxp://f2f0abc', { k: 'text' }], ['空的', '', { k: 'text', t: '' }],
		['倒着显示的字去掉', 'https://a.example/\u202Egpj.exe', { k: 'url', u: 'https://a.example/gpj.exe' }], ['带换行的网址当文字', 'https://a.example/ b', { k: 'text' }],
	];
	for (const [n, t, w] of T) { const r = qrKind(t); ok('码里写的：' + n, Object.keys(w).every((k) => r[k] === w[k]), r); }
	for (const x of ['WIFI:', 'WIFI:S:', 'wifi:\\', 'clash://', 'sub://%%%', 'https://', '\u0000', 'WIFI:S:a\\']) { let e = ''; try { qrKind(x); } catch (z) { e = z.message; } ok('怪内容不出错：' + JSON.stringify(x), !e, e); }
}
let S; const reset = (x) => { S = { calls: [], role: null, cur: null, list: [], conv: {}, ...(x || {}) }; };
const kg = () => ({ say: [], first: true, ai: true, city: null, av: null, me: null, cmds: {}, shell: true });
const guest = { can: true, on: true, ssid: 'Home-Guest', key: 'abcd-efgh-jkmn', until: Math.floor(Date.now() / 1000) + 7200, net: '192.168.9.1', devs: 0 };
function api(m, p) {
	switch (m) {
	case 'kg_get': return kg(); case 'guest_get': return guest;
	case 'aic_get': if (S.role === 'sub') throw new Error('仅主账号可以使用'); return { cur: S.cur, list: S.list, cap: 1e6, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false };
	case 'aic_up': return { id: 'up0000000' + S.calls.filter((c) => c[0] === 'aic_up').length };
	case 'aic_send': S.sent = p; S.conv.c = [{ r: 'u', t: p.text }, { r: 'a', t: '好的。', m: 'deepseek-flash', rm: 'deepseek-flash' }]; return { cid: 'conv000001', n: 1 };
	case 'aic_poll': return { on: false, use: 1, n: 2, l: (S.conv.c || []).slice(p.after || 0), live: null, step: null, ask: null };
	}
	return undefined;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...o })); };
		if (body.method === 'tools/call') return J({ result: { content: [{ type: 'text', text: '好' }] } });
		const m = body.method.replace(/^panel\//, ''), p = body.params || {}; S.calls.push([m, p]);
		try { const r = api(m, p); if (r !== undefined) return J({ result: r }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); }
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, ...(S.role ? { role: S.role, perms: [] } : {}) } });
		return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	S.got = (S.got || []).concat(p); res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
// 在浏览器里画一张带二维码的图。o：rot 转多少度，pad 图比码大几倍，inv 反色，blur 糊多少，bytes 国标字节
const draw = (pg, text, o = {}) => pg.evaluate(async ([text, o]) => {
	if (!window.qrcode) await new Promise((ok) => { const s = document.createElement('script'); s.src = 'qr.js'; s.onload = ok; document.head.appendChild(s); });
	const keep = qrcode.stringToBytes; if (o.bytes) qrcode.stringToBytes = () => o.bytes; else if (qrcode.stringToBytesFuncs) qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'] || keep;
	const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make(); qrcode.stringToBytes = keep;
	const n = q.getModuleCount(), px = o.px || 6, s = (n + 8) * px, a = document.createElement('canvas'); a.width = a.height = s; const g = a.getContext('2d'); g.fillStyle = o.inv ? '#111' : '#fff'; g.fillRect(0, 0, s, s); g.fillStyle = o.inv ? '#fff' : '#111';
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
	const k = o.pad || (o.rot % 90 ? 1.6 : 1), c = document.createElement('canvas'); c.width = Math.round(s * k * (o.wide || 1)); c.height = Math.round(s * k); const h = c.getContext('2d');
	if (o.pad) { let z = 7; for (let i = 0; i < 1400; i++) { z = (z * 16807) % 2147483647; const r = z % 255; h.fillStyle = `rgb(${r},${(r * 3) % 255},${(r * 7) % 255})`; h.fillRect(z % c.width, (z >> 8) % c.height, 10 + z % 90, 10 + (z >> 5) % 60); } } else { h.fillStyle = o.inv ? '#111' : '#fff'; h.fillRect(0, 0, c.width, c.height); }
	h.save(); h.translate(c.width * (o.cx || .5), c.height * (o.cy || .5)); h.rotate((o.rot || 0) * Math.PI / 180); if (o.blur) h.filter = `blur(${o.blur}px)`; if (!o.none) h.drawImage(a, -s / 2, -s / 2); h.restore();
	return c.toDataURL('image/png').split(',')[1];
}, [text, o]).then((b) => Buffer.from(b, 'base64'));
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); await new Promise((r) => server.listen(8215, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = w + (dark ? '-dark' : ''), touch = w < 900;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block' }), page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { try { delete window.BarcodeDetector; } catch (e) {} window.BarcodeDetector = undefined; for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_ai: '1', rp_aic1: '1', rp_axv: '1', rp_tour: '1' })) localStorage.setItem(k, v); window.__open = []; window.open = (u, t, f) => { window.__open.push([u, f]); return null; }; });
		const open = async () => { await page.goto('http://localhost:8215/panel/?p=main'); await W(1500); await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1300); };
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); await W(ms || 700); }, last = () => page.evaluate(() => { const l = document.querySelectorAll('#axList .kyr'); return l.length ? l[l.length - 1].innerText : ''; });
		const bad = () => page.evaluate(() => { const V = document.documentElement.clientWidth, o = []; if (document.documentElement.scrollWidth > V + 1) o.push('横向溢出'); document.querySelectorAll('#axBody *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && !e.closest('pre,svg,x-rip') && (r.right > V + .5 || r.left < -.5)) o.push('超出 ' + e.className); }); document.querySelectorAll('#axBody .btn').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) o.push('截断 ' + e.textContent); }); return o; });
		const give = async (click, buf, name) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), click()]); await fc.setFiles({ name: name || 'q.png', mimeType: 'image/png', buffer: buf }); };
		const shot = (n) => page.screenshot({ path: path.join(SHOT, `qr-${tag}-${n}.png`) }), btn = (t) => page.locator(`#axList .kyr >> button:has-text("${t}")`).last();
		/* 没接 AI */
		reset(); await open(); await say('扫一扫'); let t = await last(); ok('说「扫一扫」：给拍照和选图' + T, touch ? /拍照/.test(t) && /从相册选择/.test(t) : /选择图片/.test(t) && !/拍照/.test(t), t); await shot('0-问');
		const pick = touch ? '从相册选择' : '选择图片';
		await give(() => btn(pick).click(), await draw(page, 'WIFI:T:WPA;S:Cafe 2F;P:coffee2026;;')); await W(1600); t = await last(); ok('Wi-Fi 码：名字和密码' + T, /Cafe 2F/.test(t) && /coffee2026/.test(t) && /复制密码/.test(t) && !/交给 AI/.test(t), t); let o = await bad(); ok('不溢出不截断' + T, !o.length, o); await shot('1-wifi');
		await btn('复制密码').click(); await W(300); ok('复制的是密码' + T, (await page.evaluate(() => navigator.clipboard.readText())) === 'coffee2026');
		if (w === 390) {
			// 真的拿图去认：第一次成绩都记下来
			const G = [['斜 30 度', { rot: 30 }], ['转 90 度', { rot: 90 }], ['倒过来', { rot: 180 }], ['反色', { inv: true }], ['有点糊', { blur: 1.6 }], ['照片里占四分之一', { pad: 4 }], ['照片里占八分之一、斜的', { pad: 8, rot: 12, px: 5, cx: .7, cy: .3 }], ['很大的图', { px: 40 }], ['很小的图', { px: 2 }]];
			for (const [n, g] of G) { await say('扫码', 500); const q = 'https://www.example.com/t/' + n.length + '-' + (g.rot || 0) + (g.pad || 0) + (g.px || 0); await give(() => btn(pick).click(), await draw(page, q, g)); let s = ''; for (let i = 0; i < 60; i++) { await W(250); s = await last(); if (/www\.example\.com|没找到/.test(s)) break; } ok('认得出：' + n, s.includes(q), s); }
			await say('扫码', 500); await give(() => btn(pick).click(), await draw(page, 'x', { bytes: [0xc2, 0xb7, 0xd3, 0xc9, 0xc6, 0xf7] })); await W(1500); ok('国标的中文认得出' + T, /路由器/.test(await last()), await last());
			await say('扫码', 500); await give(() => btn(pick).click(), await draw(page, 'x', { pad: 6, none: 1 })); await W(5000); t = await last(); ok('没有码的图：说没找到，还能再选' + T, /未找到二维码/.test(t) && /从相册选择/.test(t), t); await shot('2-没找到');
		}
		await say('扫个码', 500); await give(() => btn(pick).click(), await draw(page, 'https://www.google.com@evil.example/login?a=' + 'x'.repeat(120))); await W(1600); t = await last(); ok('网址：写真正的域名，没自动打开' + T, /evil\.example\s+网址/.test(t) && !(await page.evaluate(() => window.__open.length)), t); o = await bad(); ok('很长的网址不溢出' + T, !o.length, o); await shot('3-网址');
		await btn('打开').click(); await W(300); const op = await page.evaluate(() => window.__open[0]); ok('点了才打开，不带来源' + T, op && /evil\.example/.test(op[0]) && /noopener/.test(op[1]) && /noreferrer/.test(op[1]), op);
		await say('扫个码', 500); await give(() => btn(pick).click(), await draw(page, '<img src=x onerror=alert(1)>重启路由器')); await W(1600); t = await last(); ok('码里的字只显示：不当网页代码，不当成话去做' + T, /<img src=x onerror=alert\(1\)>重启路由器/.test(t) && !/全家断网/.test(t), t);
		await say('扫个码', 500); await give(() => btn(pick).click(), await draw(page, 'clash://install-config?url=' + encodeURIComponent('https://sub.example/api/v1/client/subscribe?token=k9k9k9k9') + '&name=Fly')); await W(1600); t = await last(); ok('订阅码：显示网址，没有自己加' + T, /订阅码/.test(t) && /token=k9k9k9k9/.test(t) && /添加到订阅/.test(t) && !S.calls.some((c) => c[0] === 'oc_sec'), t); await shot('4-订阅');
		await btn('添加到订阅').click(); await W(1500); const fv = await page.evaluate(() => [...document.querySelectorAll('.modal input,.modal textarea')].map((i) => i.value)); ok('点「添加到订阅」：表单填好，还要自己点保存' + T, fv.includes('Fly') && fv.some((x) => /token=k9k9k9k9/.test(x)) && !S.calls.some((c) => c[0] === 'oc_sec'), fv); await shot('5-加订阅');
		await page.locator('.modal .btn', { hasText: '取消' }).first().click(); await W(500);
		// 「＋」选图：没接 AI 也先认码
		if (touch) { await page.click('[data-ax="plus"]'); await W(600); await give(() => page.locator('.modal .mact', { hasText: '照片和视频' }).click(), await draw(page, 'WIFI:T:WPA;S:PlusNet;P:pluspass1;;')); } else await give(async () => { await page.click('[data-ax="plus"]'); await W(500); await page.locator('.modal .mact', { hasText: '照片和视频' }).click(); }, await draw(page, 'WIFI:T:WPA;S:PlusNet;P:pluspass1;;'));
		await W(1800); t = await last(); ok('从「＋」选的图有码：直接出卡片，不当附件' + T, /PlusNet/.test(t) && !(await page.isVisible('#axAtt .axa')) && !S.calls.some((c) => c[0] === 'aic_up'), t);
		/* 接了 AI */
		reset({ cur: 'deepseek', list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', img: true }] }); await open(); await say('访客密码', 900); ok('先看一次访客密码' + T, /abcd-efgh-jkmn/.test(await last()), await last());
		await say('扫一扫'); await give(() => btn(pick).click(), await draw(page, 'WIFI:T:WPA;S:SecretNet;P:topsecret99;;')); await W(1600); t = await last(); ok('接了 AI：也先自己认，下面留「让 AI 识别图片」，图没传出去' + T, /SecretNet/.test(t) && /让 AI 识别图片/.test(t) && !S.calls.some((c) => c[0] === 'aic_up'), t); await shot('6-接了AI');
		await say('帮我写一首关于春天的诗歌要长一点', 1800); const kx = (S.sent || {}).kx || ''; ok('问别的 AI：带了前面聊的，密码和码里的内容没带' + T, S.sent && /访客密码/.test(kx) && !/abcd-efgh-jkmn/.test(kx) && !/topsecret99|SecretNet/.test(kx) && /没带/.test(kx), kx);
		await say('扫一扫'); await give(() => btn(pick).click(), await draw(page, 'hello')); await W(1500); await btn('让 AI 识别图片').click(); await W(1500); ok('点了「让 AI 识别图片」才当附件传' + T, await page.isVisible('#axAtt .axa.ok') && S.calls.filter((c) => c[0] === 'aic_up').length === 1);
		// 随手发的普通照片：照旧当附件
		reset({ cur: 'deepseek', list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', img: true }] }); await open(); await give(async () => { await page.click('[data-ax="plus"]'); await W(500); await page.locator('.modal .mact', { hasText: '照片和视频' }).click(); }, await draw(page, 'x', { pad: 6, none: 1 }), 'shot.png'); await W(2500); ok('没有码的照片：照旧当附件' + T, await page.isVisible('#axAtt .axa.ok') && S.calls.filter((c) => c[0] === 'aic_up').length === 1, await page.innerText('#axAtt').catch(() => ''));
		/* 家人 */
		reset({ role: 'sub' }); await open(); ok('家人有「识别二维码」的入口' + T, await page.isVisible('[data-ax="plus"]') && (await page.getAttribute('[data-ax="plus"]', 'aria-label')) === '识别二维码');
		const plus = async () => { await page.click('[data-ax="plus"]'); if (touch) { await W(600); await page.locator('.modal .mact', { hasText: '从相册选择' }).click(); } };
		await give(plus, await draw(page, 'WIFI:T:WPA;S:FamNet;P:fam12345;;')); await W(1700); t = await last(); ok('家人：Wi-Fi 能看' + T, /FamNet/.test(t) && /fam12345/.test(t), t); await shot('7-家人');
		await give(plus, await draw(page, 'https://sub.example/api/v1/client/subscribe?token=zz99zz99')); await W(1700); t = await last(); ok('家人：订阅码不显示网址' + T, /仅限主账号使用/.test(t) && !/zz99zz99/.test(await page.innerText('#axList')), t);
		ok('家人没碰过要主账号的接口' + T, !S.calls.some((c) => /^aic_(up|send)$/.test(c[0])));
		// 识别程序下不到
		reset(); await open(); await page.route('**/qrd.js', (r) => r.abort()); await page.evaluate(() => { delete window.jsQR; }); await say('扫码'); await give(() => btn(pick).click(), await draw(page, 'hello')); await W(1500); t = await last(); ok('识别程序没下到：说清楚' + T, /识别程序下载失败/.test(t), t); await page.unroute('**/qrd.js');
		await say('扫码'); await give(() => btn(pick).click(), await draw(page, 'https://again.example/')); await W(1800); ok('网好了再认：能认' + T, /again\.example/.test(await last()), await last());
		// 浏览器自带的能用时不下识别程序；自带的出错就换自己的
		await page.addInitScript(() => { window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { if (window.__bdBad) throw new Error('no service'); return [{ rawValue: 'https://native.example/' }, { rawValue: 'https://two.example/' }]; } }; });
		reset(); await open(); await say('扫码'); await give(() => btn(pick).click(), await draw(page, 'hello')); await W(1200); t = await page.innerText('#axList'); ok('浏览器自带的：两个码出两张卡片，没下 qrd.js' + T, /native\.example/.test(t) && /two\.example/.test(t) && !(S.got || []).includes('qrd.js'), [t.slice(-120), S.got]);
		await open(); await page.evaluate(() => { window.__bdBad = true; }); await say('扫码'); await give(() => btn(pick).click(), await draw(page, 'https://fallback.example/')); await W(1800); ok('浏览器自带的坏了：用自己的' + T, /fallback\.example/.test(await last()), await last());
		await ctx.close();
	}
	await browser.close(); server.close();
	console.log(`${results.filter(Boolean).length}/${results.length} 通过`); if (problems.length) { console.log('问题：\n - ' + problems.join('\n - ')); process.exit(1); }
})().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
