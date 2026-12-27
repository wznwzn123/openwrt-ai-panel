// #130 动效优化（用户 12/01 照视频「12 个交互小技巧」）：数字滚动、骨架屏、画出来的勾、按压回弹、液态滑块、弹性开关、星标、跟手波纹、分段式底部抽屉
// 在动画中间取值，看动效真的在动、动完回到原样、不留东西；开了「减少动态效果」全都不做
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const results = []; const problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const G = { groups: [
	{ name: 'Zou', type: 'Selector', now: '香港 02', nodes: [{ name: '香港 02', type: 'Trojan', delay: 88 }, { name: '日本 01', type: 'Vmess', delay: 260 }, { name: '美国 03', type: 'Trojan', delay: 120 }, { name: '新加坡 04', type: 'Trojan', delay: 90 }] }] };

async function setup(browser, o = {}) {
	const ctx = await browser.newContext({ viewport: { width: o.w || 390, height: o.h || 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: o.rm ? 'reduce' : 'no-preference', colorScheme: o.dark ? 'dark' : 'light' });
	const page = await ctx.newPage();
	const st = { delay: 30, cpu: null, fail: false };
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			await new Promise((r) => setTimeout(r, st.delay));
			if (st.fail) return route.fulfill({ status: 502, body: 'bad gateway' });
			let result = o.over && o.over[body.method] ? o.over[body.method](body.params || {}) : body.method === 'panel/groups' ? JSON.parse(JSON.stringify(G)) : respond(body.method, body.params || {});
			if (st.cpu != null && result && result.system) result.system.cpu = st.cpu;
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result }) });
		}
		if (o.cloud && u.pathname === '/cloud/push') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o.cloud(JSON.parse(route.request().postData() || '{}'))) });
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) });
	});
	await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour', '9'); });
	const cdp = await ctx.newCDPSession(page);
	const touch = async (x, y0, dys, gap = 16) => {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
		for (const d of dys) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + d }] }); await page.waitForTimeout(gap); }
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	};
	return { ctx, page, st, touch };
}

// 弹窗每一帧画出来的位置：requestAnimationFrame 里量，同一帧里 ResizeObserver（面板的先跑，改完 transform）再跑过的话用它量的覆盖
// （setInterval 量会量到「内容刚插进去、面板还没调整」那一瞬间的位置，那个位置从来不会画出来）
const frameTops = (page, ms) => page.evaluate((ms) => new Promise((res) => {
	const out = [], end = performance.now() + ms; let b = null, ro = null;
	const m = () => [Math.round(b.getBoundingClientRect().top), Math.round(b.offsetHeight)];
	const tick = () => {
		const nb = document.querySelector('.modal .modalbox');
		if (nb && nb !== b) { b = nb; if (ro) ro.disconnect(); ro = new ResizeObserver(() => { if (out.length) out[out.length - 1] = m(); }); ro.observe(b); }
		if (b) out.push(m());
		if (performance.now() < end) requestAnimationFrame(tick); else { if (ro) ro.disconnect(); res(out); }
	};
	requestAnimationFrame(tick);
}), ms);

(async () => {
	const browser = await chromium.launch();
	{
		const { ctx, page, st } = await setup(browser);
		// 1. 等高骨架屏：接口慢的时候设备页先放骨架，数据回来换掉
		st.delay = 1500;
		await page.goto('http://panel.test/panel/?p=dev'); await page.waitForTimeout(400);
		const sk = await page.evaluate(() => ({ n: document.querySelectorAll('#dvList > .skel').length, busy: document.getElementById('dvList').getAttribute('aria-busy'), h: Math.round(document.querySelector('#dvList > .skel')?.getBoundingClientRect().height || 0) }));
		ok('设备页加载时放 4 张骨架卡片', sk.n === 4, JSON.stringify(sk));
		ok('骨架卡片跟真的设备卡片差不多高（100–150）', sk.h >= 100 && sk.h <= 150, sk.h + 'px');
		ok('加载时标 aria-busy', sk.busy === 'true');
		await page.screenshot({ path: path.join(OUT, 'motion-skel.png') });
		await page.waitForTimeout(9000);
		const after = await page.evaluate(() => ({ sk: document.querySelectorAll('.skel').length, cards: document.querySelectorAll('#dvList .dvcard:not(.skel)').length, busy: document.getElementById('dvList').getAttribute('aria-busy') }));
		ok('数据回来后骨架没了、换成真的设备', after.sk === 0 && after.cards > 0, JSON.stringify(after));
		ok('数据回来后去掉 aria-busy', after.busy === null);
		// 读失败：骨架放回原来的样子
		st.fail = true;
		await page.goto('http://panel.test/panel/?p=usage'); await page.waitForTimeout(400);
		const f1 = await page.evaluate(() => document.querySelectorAll('#usBody .skel').length);
		await page.waitForTimeout(3500);
		const f2 = await page.evaluate(() => ({ sk: document.querySelectorAll('#usBody .skel').length, t: document.getElementById('usBody').textContent.trim().slice(0, 20) }));
		ok('上网统计加载时有骨架', f1 > 0, String(f1));
		ok('读失败：骨架去掉（页面自己写出错原因或放回「读取中…」）', f2.sk === 0 && f2.t.length > 0, JSON.stringify(f2));
		st.fail = false; st.delay = 30;

		// 2. 数字滚动：CPU 从 23 滚到 91，中间出现过别的数
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1800);
		const first = await page.textContent('#sCpu');
		ok('第一次显示直接写数（不从 0 滚）', /^\d+%$/.test(first), first);
		st.cpu = 91;
		const seen = await page.evaluate(() => new Promise((res) => { const v = new Set(); const t = setInterval(() => v.add(document.getElementById('sCpu').textContent), 30); setTimeout(() => { clearInterval(t); res([...v]); }, 9000); }));
		ok('数字从旧值滚到新值：中间出现过 3 个以上的数', seen.length >= 4 && seen[seen.length - 1] === '91%', seen.join(' '));
		const mid = seen.slice(1, -1).map((x) => parseInt(x, 10));
		// 模拟数据里 CPU 偶尔按负载估算（21%），所以只看滚向 91 的那一段：一路变大、不超过 91
		const up = mid.slice(Math.max(0, mid.findIndex((x, i) => i > 0 && x > mid[i - 1]) - 1));
		ok('滚的时候一路变大、不冲过新值', up.length >= 3 && up.every((x, i) => x < 91 && (i === 0 || x >= up[i - 1])), mid.join(','));

		// 3. 画出来的勾：复选框自己画、打勾时盖板退开
		await page.evaluate(() => { const c = document.createElement('section'); c.className = 'card'; c.id = 'tchk'; c.innerHTML = '<label class="mp-chk"><input type="checkbox" id="tc1"> 点一下</label>'; document.querySelector('#p-home').prepend(c); scrollTo(0, 0); });
		const cs0 = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('tc1')); return { ap: s.appearance || s.webkitAppearance, size: s.backgroundSize }; });
		ok('复选框换成自己画的（appearance none）', cs0.ap === 'none', JSON.stringify(cs0));
		const midAll = await page.evaluate(() => new Promise((z) => { const c = document.getElementById('tc1'), S = [], t0 = performance.now(), f = () => { S.push(getComputedStyle(c).backgroundSize); if (performance.now() - t0 < 600) requestAnimationFrame(f); else z(S); }; c.click(); f(); })); // 一帧一帧看，电脑忙时掐一个时刻会掐不准
		const midSize = midAll.find((v) => parseFloat(v) > 3 && parseFloat(v) < 97) || midAll[0];
		await page.waitForTimeout(200);
		const endSize = await page.evaluate(() => getComputedStyle(document.getElementById('tc1')).backgroundSize);
		const pct = (s) => parseFloat(String(s).split(',')[0]);
		ok('打勾时盖板正在退开（画到一半）', pct(midSize) > 3 && pct(midSize) < 97, midSize);
		ok('画完盖板退干净', pct(endSize) === 0, endSize);
		await page.evaluate(() => document.getElementById('tchk').remove());

		// 4. 弹性开关：点了以后圆钮压扁再弹回，动完去掉 .swa
		const swSel = '#p-home .sw';
		if (await page.locator(swSel).count()) {
			const sw = page.locator(swSel).first();
			await page.evaluate((s) => { const i = document.querySelector(s + ' input'); i.checked = !i.checked; i.dispatchEvent(new Event('change', { bubbles: true })); }, swSel);
			await page.waitForTimeout(110);
			const sq = await page.evaluate((s) => { const i = document.querySelector(s + ' i'); return { swa: i.parentElement.classList.contains('swa'), sc: getComputedStyle(i, '::after').scale }; }, swSel);
			ok('开关切换时圆钮压扁（scale 不是 1）', sq.swa && sq.sc && sq.sc !== 'none' && sq.sc !== '1', JSON.stringify(sq));
			await page.waitForTimeout(600);
			ok('动完去掉 .swa', !(await sw.evaluate((e) => e.classList.contains('swa'))));
			await page.evaluate((s) => { const i = document.querySelector(s + ' input'); i.checked = !i.checked; }, swSel);
			const mm = page.locator('.modal'); if (await mm.count()) { await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400); }
		}

		// 5. 按压回弹：按下 .1s 缩、松开用弹簧
		const btn = page.locator('.bell').first(); // 底栏 7.1.1 起是玻璃（39-dockglass.js），按下不缩小
		const tr = await btn.evaluate((e) => getComputedStyle(e).transitionTimingFunction);
		ok('按钮松开用弹簧（linear() 或冲过头的 cubic-bezier）', /linear\(|cubic-bezier\(0\.34, 1\.56/.test(tr), tr.slice(0, 40));

		// 6. 跟手波纹：按下时在手指位置放一个 x-rip，松开后去掉
		await page.goto('http://panel.test/panel/?p=conn'); await page.waitForTimeout(1500);
		const r = await page.locator('#cnList .file').first().boundingBox();
		await page.mouse.move(r.x + 50, r.y + 20); await page.mouse.down(); await page.waitForTimeout(120);
		const rip = await page.evaluate(() => { const w = document.querySelector('#cnList .file x-rip > x-ri'); if (!w) return null; const a = w.getBoundingClientRect(); return { cx: Math.round(a.left + a.width / 2), cy: Math.round(a.top + a.height / 2) }; });
		ok('按下列表行出现波纹', !!rip);
		ok('波纹从手指的位置扩散', rip && Math.abs(rip.cx - (r.x + 50)) < 3 && Math.abs(rip.cy - (r.y + 20)) < 3, JSON.stringify(rip));
		await page.screenshot({ path: path.join(OUT, 'motion-ripple.png'), clip: { x: 0, y: r.y - 10, width: 390, height: 100 } });
		await page.mouse.up(); await page.waitForTimeout(900);
		ok('松开后波纹去掉', (await page.locator('x-rip').count()) === 0);
		// 12/07：苹果手机上有时收不到 pointerup / pointercancel，波纹不能一直挂着（1.2 秒兜底）
		await page.evaluate(() => { const el = document.querySelector('#cnList .file'), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0, clientX: b.left + 40, clientY: b.top + 15 })); });
		await page.waitForTimeout(300); ok('收不到松开时先有波纹', (await page.locator('x-rip').count()) === 1);
		await page.waitForTimeout(1500); ok('收不到松开 1.2 秒后波纹也去掉', (await page.locator('x-rip').count()) === 0);
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400);
		// 6b（12/03 第 6b 项）：访客 Wi-Fi 卡片上能点的「密码」「限速」两行：跟手波纹从手指处扩散；密码抽屉的分段开关有白块、选「固定」白块滑过去
		await page.goto('http://panel.test/panel/?p=wifi'); await page.waitForTimeout(1800);
		const gr = page.locator('#wfGuest .wfgr').first(); await gr.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
		const rb = await gr.boundingBox();
		await page.mouse.move(rb.x + rb.width - 70, rb.y + rb.height / 2); await page.mouse.down(); await page.waitForTimeout(120);
		const rip2 = await page.evaluate(() => { const w = document.querySelector('#wfGuest x-rip > x-ri'); if (!w) return null; const a = w.getBoundingClientRect(); return { cx: Math.round(a.left + a.width / 2), cy: Math.round(a.top + a.height / 2) }; });
		ok('访客 Wi-Fi「密码」行：按下有波纹，从手指处扩散', rip2 && Math.abs(rip2.cx - (rb.x + rb.width - 70)) < 3 && Math.abs(rip2.cy - (rb.y + rb.height / 2)) < 3, JSON.stringify(rip2));
		await page.mouse.up(); await page.waitForTimeout(900);
		const th0 = await page.evaluate(() => { const t = document.querySelector('#guKeySeg .segthumb'); return t ? t.getBoundingClientRect().left : null; });
		await page.locator('.modal').last().locator('[data-m="1"]').click(); await page.waitForTimeout(700);
		const th1 = await page.evaluate(() => { const t = document.querySelector('#guKeySeg .segthumb'), on = document.querySelector('#guKeySeg .chip.on'); return t && on ? { l: t.getBoundingClientRect().left, ol: on.getBoundingClientRect().left, c: getComputedStyle(on).color } : null; });
		ok('访客 Wi-Fi 密码抽屉：分段白块滑到「固定」、字看得见', th0 != null && th1 && Math.abs(th1.l - th1.ol) < 4 && th1.l > th0 + 20 && !/255, 255, 255/.test(th1.c), JSON.stringify([th0, th1]));
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400);

		// 7. 液态滑块：分段白块用 translate 走、路上拉宽
		await page.goto('http://panel.test/panel/?p=traf'); await page.waitForTimeout(1500);
		const w0 = await page.evaluate(() => document.querySelector('#tfRange .segthumb').getBoundingClientRect().width);
		await page.click('#tfRange [data-r="month"]');
		let maxW = 0, maxR = 0;
		for (let i = 0; i < 10; i++) { const b = await page.evaluate(() => { const t = document.querySelector('#tfRange .segthumb').getBoundingClientRect(); return [t.width, t.right]; }); maxW = Math.max(maxW, b[0]); maxR = Math.max(maxR, b[1]); await page.waitForTimeout(40); }
		await page.waitForTimeout(600);
		const end = await page.evaluate(() => { const t = document.querySelector('#tfRange .segthumb').getBoundingClientRect(), o = document.querySelector('#tfRange .chip.on').getBoundingClientRect(); return { l: Math.round(t.left), r: Math.round(t.right), ol: Math.round(o.left), or: Math.round(o.right) }; });
		ok('白块路上拉宽了（液态）', maxW > w0 * 1.08, `${Math.round(w0)} → 最宽 ${Math.round(maxW)}`);
		ok('白块不冲过选中项（不盖到别的选项）', maxR <= end.or + 14, `最右 ${Math.round(maxR)}，选中项右边 ${end.or}`);
		ok('白块停在选中项上', Math.abs(end.l - end.ol) <= 2 && Math.abs(end.r - end.or) <= 2, JSON.stringify(end));

		// 8. 星标：点亮时弹一下撒点，节点排到最前面
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1500);
		await page.locator('.dock [data-d="quick"]').click(); await page.waitForTimeout(1500); await page.locator('.modal [data-qo]').click(); await page.waitForTimeout(1300);
		const m = page.locator('.modal').last();
		if (await m.locator('[data-qs="美国 03"]').count()) {
			await m.locator('[data-qs="美国 03"]').click(); await page.waitForTimeout(90);
			const sp = await page.evaluate(() => { const s = [...document.querySelectorAll('[data-qs]')].find((x) => x.dataset.qs === '美国 03'); return { pop: s.classList.contains('pop'), spk: s.querySelectorAll('x-spk').length, on: s.classList.contains('on'), first: document.querySelector('.lqnd [data-qs]').dataset.qs }; });
			ok('点亮星标：弹一下、撒 6 个点', sp.pop && sp.spk === 6 && sp.on, JSON.stringify(sp));
			ok('设为常用的节点排到最前面', sp.first === '美国 03', sp.first);
			await page.waitForTimeout(800);
			ok('动完小点都去掉', (await page.locator('x-spk').count()) === 0);
			await m.locator('[data-qs="美国 03"]').click(); await page.waitForTimeout(200);
			ok('取消常用不撒点', (await page.locator('x-spk').count()) === 0);
		} else ok('快捷操作里有换节点', false, '找不到节点');
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400);

		// 9. 提示里的勾：画出来（成功的有动画，出错的没有）
		await page.locator('.dock [data-d="quick"]').click(); await page.waitForTimeout(900);
		await page.locator('.modal [data-q="flush_dns"]').click(); await page.waitForTimeout(80);
		const ta = await page.evaluate(() => { const t = document.getElementById('toast'), i = t.querySelector('.tic'), p = i.querySelector('.tk'); return { cls: t.className, an: getComputedStyle(i).animationName, pn: p && getComputedStyle(p).animationName, dur: p && getComputedStyle(p).animationDuration, dl: p && getComputedStyle(p).animationDelay, pd: getComputedStyle(i).animationDuration }; });
		// 12/03 用户：「打勾动效整体出现 0.6 秒，打勾动效慢点」→ 绿圆 0.3 秒弹出，勾沿笔画从 0.15 秒画到 0.6 秒
		ok('成功提示：绿圆 0.3 秒弹出（tkPop），勾沿笔画 0.15 秒起画 0.45 秒（tkStroke）', /tkPop/.test(ta.an) && ta.pd === '0.3s' && /tkStroke/.test(ta.pn) && ta.dur === '0.45s' && ta.dl === '0.15s', JSON.stringify(ta));
		await page.screenshot({ path: path.join(OUT, 'motion-toast.png'), clip: { x: 0, y: 40, width: 390, height: 100 } });

		// 10. 顶栏状态点：在线 / 离线变了才轻弹一下（dotPop），没变不弹；放大时不被裁掉（12/03）
		const dot = () => page.evaluate(() => { const d = document.getElementById('statusDot'); return { cls: d.className, an: getComputedStyle(d).animationName }; });
		await page.route('**/cgi-bin/mcp/**', (r) => r.abort());
		await page.click('#statusPill'); await page.waitForTimeout(2500); const d1 = await dot();
		await page.unroute('**/cgi-bin/mcp/**');
		await page.click('#statusPill'); await page.waitForTimeout(2500); const d2 = await dot();
		ok('状态点：断网变「离线」时弹一下（dotPop）', /\boff\b/.test(d1.cls) && /\bpop\b/.test(d1.cls) && /dotPop/.test(d1.an), JSON.stringify(d1));
		ok('状态点：恢复「在线」时弹一下，接着呼吸（dotPop, dotBreath）', /\bon\b/.test(d2.cls) && /dotPop.*dotBreath/.test(d2.an), JSON.stringify(d2));
		const pad = await page.evaluate(() => { const d = document.getElementById('statusDot').getBoundingClientRect(); let e = document.getElementById('statusDot').parentElement, m = d.left; for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflowX !== 'visible') m = Math.min(m, d.left - e.getBoundingClientRect().left); return m; }); // 到会裁掉它的那一层（没有就到屏幕边）还有多远
		ok('状态点左边留了位置，放大 1.6 倍不被裁掉', pad >= 2.4, String(pad));
		await ctx.close();
	}
	// 10. 液态弹窗（7.1.1，更多的在 liquid.js）：矮屏上的设备「更多」不超出屏幕、里面能滑，内容在最上面时往下拖关掉
	{
		const { ctx, page, touch } = await setup(browser, { w: 320, h: 380 });
		await page.goto('http://panel.test/panel/?p=dev'); await page.waitForTimeout(1500);
		await page.locator('#dvList [data-more]').first().click(); await page.waitForTimeout(800);
		const s1 = await page.evaluate(() => { const b = document.querySelector('.modal .modalbox'), r = b.getBoundingClientRect(); return { top: Math.round(r.top), bot: Math.round(r.bottom), vh: innerHeight, sc: [b, ...b.querySelectorAll('*')].some((x) => /auto|scroll/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 2) }; });
		ok('矮屏的长弹窗不超出屏幕、里面能滑', s1.top >= 8 && s1.bot <= s1.vh - 8 && s1.sc, JSON.stringify(s1));
		await page.screenshot({ path: path.join(OUT, 'motion-sheet-half.png') });
		await touch(160, s1.top + 40, [10, 20, 30], 30); await page.waitForTimeout(500);
		ok('往下拖一点松手弹回去', (await page.evaluate(() => Math.round(document.querySelector('.modal .modalbox').getBoundingClientRect().top))) === s1.top);
		await touch(160, s1.top + 40, [30, 60, 90, 120, 150], 30); await page.waitForTimeout(600);
		ok('往下拖过 1/4 关掉', (await page.locator('.modal').count()) === 0);
		await ctx.close();
	}
	// 10b. 快捷操作换节点：节点后读到、内容变长到要顶到最高时，最高到 72%（12/01 用户「节点读完了又自己成全屏了」）
	{
		const { ctx, page, touch } = await setup(browser, { w: 390, h: 844 });
		const many = { groups: [{ name: 'Zou', type: 'Selector', now: '香港 01', nodes: Array.from({ length: 40 }, (_, i) => ({ name: '香港 ' + String(i + 1).padStart(2, '0'), type: 'Trojan', delay: 60 + i })) }] };
		await page.route('http://panel.test/cgi-bin/mcp/**', async (route) => {
			const body = JSON.parse(route.request().postData() || '{}');
			if (body.method !== 'panel/groups') return route.fallback();
			await new Promise((r) => setTimeout(r, 900));
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result: many }) });
		});
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1800);
		await page.locator('.dock [data-d="quick"]').click(); await page.waitForTimeout(600);
		const t0 = await page.evaluate(() => Math.round(document.querySelector('.modal .modalbox').getBoundingClientRect().top));
		const tops = (await frameTops(page, 1600)).map((x) => x[0]);
		const s1 = await page.evaluate(() => { const b = document.querySelector('.modal .modalbox'); return { top: Math.round(b.getBoundingClientRect().top), h: Math.round(b.offsetHeight), rows: b.querySelectorAll('[data-qnow]').length }; });
		ok('快捷操作：节点读完不占满屏幕', s1.rows === 1 && s1.h <= 844 * .72 + 1, JSON.stringify({ t0, ...s1 }));
		ok('快捷操作：节点读到那一下是滑过去的', tops.every((t, i) => !i || Math.abs(t - tops[i - 1]) < 60), tops.join(' '));
		await page.locator('.modal [data-qo]').click(); await page.waitForTimeout(1600); const s2 = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal .modalbox')].pop(), r = b.getBoundingClientRect(); return { h: r.height, top: r.top, rows: b.querySelectorAll('.lqnr').length }; }); ok('切换节点：40 个也不占满屏幕', s2.rows === 40 && s2.h <= 844 * .72 + 1, JSON.stringify(s2));
		await touch(195, s2.top + 300, [-20, -60, -120], 30); await page.waitForTimeout(500);
		ok('切换节点：里面能滑', await page.evaluate(() => { const b = [...document.querySelectorAll('.modal .modalbox')].pop(); return [b, ...b.querySelectorAll('*')].some((x) => x.scrollTop > 20); }));
		await ctx.close();
	}
	// 10c. 别的弹窗内容后读到、变长了：从原来的位置滑过去，不跳（IP 检查：先写「正在检查」，0.9 秒后出结果，这时弹出动画已经走完）
	{
		const { ctx, page, st } = await setup(browser, { w: 390, h: 844 });
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1800);
		st.delay = 900;
		await page.locator('.dock [data-d="ip"]').click(); await page.waitForTimeout(600);
		const v = await frameTops(page, 1500);
		const grew = v.length && v[v.length - 1][1] - v[0][1], jumps = v.slice(1).map((x, i) => v[i][0] - x[0]).filter((d) => d > 60);
		ok('内容后读到的弹窗：变长了（IP 检查出结果）', grew > 60, JSON.stringify(v.slice(0, 3)) + ' … ' + JSON.stringify(v.slice(-2)));
		ok('内容后读到的弹窗：变长时滑过去，一帧里往上跳不超过 60px', jumps.length === 0, v.map((x) => x[0]).join(' '));
		st.delay = 30;
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(400);
		await ctx.close();
	}
	// 10d. 开关灰着（读取中）时里面藏着的复选框不露出来（12/01 用户截图：概览读取中，代理开关的圆钮上有个方块）
	{
		const { ctx, page } = await setup(browser, { w: 390, h: 844, dark: true });
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1500);
		const sq = await page.evaluate(() => { const i = document.querySelector('#pxSw'); i.disabled = true; const c = getComputedStyle(i), r = i.getBoundingClientRect(), p = i.parentElement.getBoundingClientRect(); return { o: c.opacity, w: Math.round(r.width), h: Math.round(r.height), pw: Math.round(p.width), ph: Math.round(p.height) }; });
		ok('开关灰着时：里面的复选框看不见、铺满整个开关', sq.o === '0' && sq.w === sq.pw && sq.h === sq.ph, JSON.stringify(sq));
		const cb = await page.evaluate(() => { const i = document.createElement('input'); i.type = 'checkbox'; i.disabled = true; document.body.appendChild(i); const o = getComputedStyle(i).opacity; i.remove(); return o; });
		ok('普通复选框灰着照旧半透明（不受开关那条影响）', cb === '0.45', cb);
		await ctx.close();
	}
	// 11. 减少动态效果：都不做
	{
		const { ctx, page, st } = await setup(browser, { w: 320, h: 460, rm: true });
		await page.goto('http://panel.test/panel/?p=home'); await page.waitForTimeout(1800);
		st.cpu = 77;
		const seen = await page.evaluate(() => new Promise((res) => { const v = new Set(); const t = setInterval(() => v.add(document.getElementById('sCpu').textContent), 30); setTimeout(() => { clearInterval(t); res([...v]); }, 8000); }));
		ok('减少动态效果：数字直接跳成新值', seen.length <= 2 && seen.includes('77%'), seen.join(' '));
		await page.goto('http://panel.test/panel/?p=dev'); await page.waitForTimeout(1500);
		await page.locator('#dvList [data-more]').first().click(); await page.waitForTimeout(500);
		ok('减少动态效果：弹窗直接出来', await page.evaluate(() => { const b = document.querySelector('.modal .modalbox'); return !b.getAnimations().length && b.getBoundingClientRect().height > 100; }));
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x.remove())); await page.waitForTimeout(300);
		await page.goto('http://panel.test/panel/?p=conn').catch(() => page.goto('http://panel.test/panel/?p=conn')); await page.waitForTimeout(1500);
		const r = await page.locator('#cnList .file').first().boundingBox();
		await page.mouse.move(r.x + 50, r.y + 20); await page.mouse.down(); await page.waitForTimeout(100);
		ok('减少动态效果：没有波纹', (await page.locator('x-rip').count()) === 0);
		await page.mouse.up();
		await ctx.close();
	}
	// 12. 安卓 App 首页：按钮弹簧、底部面板往下拖关掉 / 没拖够弹回去、居中小卡片有进场
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => problems.push('App 首页错误：' + e.message));
		await page.addInitScript(() => {
			window.__opened = [];
			window.App = { version: () => '6.0.0', dark: () => false, hub: () => 'https://panel.example', routers: () => '[]', saveRouters() {}, open: (u) => window.__opened.push(u), external() {}, scan() {}, pickQr() {}, clipboard: () => '', update() {}, plainLaunch: () => false, discover() {} };
			window.fetch = async () => new Response('{}');
		});
		await page.goto('file://' + path.resolve(__dirname, '../../android/app/src/main/assets/home.html')); await page.waitForTimeout(900);
		const tf = await page.evaluate(() => getComputedStyle(document.querySelector('.btn')).transitionTimingFunction);
		ok('App 首页按钮松开用弹簧', /linear\(|cubic-bezier\(0\.34, 1\.56/.test(tf), tf.slice(0, 30));
		const cdp = await ctx.newCDPSession(page);
		const drag = async (dys) => {
			const r = await page.locator('#sheet').boundingBox();
			const y0 = r.y + 10;
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: y0 }] });
			for (const d of dys) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: y0 + d }] }); await page.waitForTimeout(30); }
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		};
		await page.click('#main [data-a=type]'); await page.waitForTimeout(450);
		await drag([10, 20, 30]); await page.waitForTimeout(450);
		ok('App 底部面板拖 30px 松手弹回去', await page.evaluate(() => { const s = document.getElementById('sheet'); return !s.classList.contains('hidden') && s.classList.contains('on') && !s.style.transform; }));
		const h = (await page.locator('#sheet').boundingBox()).height;
		await drag([30, 60, 90, 120, 150, Math.round(h / 3) + 20]); await page.waitForTimeout(500);
		ok('App 底部面板往下拖过 1/4 关掉', await page.evaluate(() => document.getElementById('sheet').classList.contains('hidden')));
		await ctx.close();
	}
	// 6.3（用户 12/23 问「特效动效你有加和优化吗」）：分流顶上的提示收起、节点卡片展开、群机器人的加签那一行
	for (const rm of [false, true]) {
		const at = Math.floor(Date.now() / 1000) - 3600, D = { kind: 'openclash', live: true, groups: ['Zou'], main: 'Zou', pending: false, moved: [{ g: '台湾 03', at, node: true, to: '台湾 01', n: 2 }, { g: '美国 01', at, node: true, to: 'PROXY', n: 1 }], dev: {}, app: {}, geo: {}, site: {}, capp: {}, geos: [], apps: [], nodes: [], pv: [{ n: '台湾 01', d: 90, sibs: 2, to: '台湾 02', td: 60 }, { n: '香港 01', d: 40, sibs: 2, to: '香港 02', td: 50 }], swl: [], devices: [{ mac: '42:c9:ea:c7:1a:54', name: 'A', ip: '192.168.1.8', online: true }] };
		let bot = { on: false };
		const { ctx, page } = await setup(browser, { rm, over: { 'panel/split_get': () => D, 'panel/split_set': () => ({ ...D, moved: [] }) }, cloud: (b) => { if (b.op === 'bot') bot = b.bot ? { on: true, k: 'ding', name: '钉钉', tail: 'abcd', ok: Date.now(), err: null } : { on: false }; return { ok: true, subs: [], wx: { on: false }, bot }; } });
		const rec = (click, sel) => page.evaluate(([click, sel]) => new Promise((z) => { const L = [], t0 = performance.now(), f = () => { L.push(Math.round(document.querySelector(sel).getBoundingClientRect().top)); if (performance.now() - t0 < 650) requestAnimationFrame(f); else z(L); }; L.push(Math.round(document.querySelector(sel).getBoundingClientRect().top)); if (click.fill) { const i = document.querySelector(click.fill); i.value = click.v; i.dispatchEvent(new Event('input', { bubbles: true })); } else document.querySelector(click).click(); f(); }), [click, sel]);
		// 平滑：从头到尾一直朝一个方向走，中间至少停在 5 个不同的位置，没有一步跳完一大半；减少动态效果：最多一步到位
		const smooth = (L) => { const a = L[0], b = L[L.length - 1], d = b - a, mid = new Set(L.filter((y) => y !== a && y !== b)).size, step = Math.max(...L.slice(1).map((y, i) => Math.abs(y - L[i]))), mono = L.slice(1).every((y, i) => (y - L[i]) * Math.sign(d) >= -1); return rm ? Math.abs(d) > 20 && mid <= 1 : Math.abs(d) > 20 && mid >= 5 && step < Math.abs(d) * .6 && mono; };
		const T = rm ? '减少动态效果：' : '';
		await page.goto('http://panel.test/panel/?p=split'); await page.waitForSelector('#splBody .splmv'); await page.waitForTimeout(1200);
		let L = await rec('#splPvH', '#splTab'); ok(T + (rm ? '分流节点卡片直接展开' : '分流「选择的节点」展开：下面的东西平滑移下去，不跳'), smooth(L), [...new Set(L)].join(' '));
		if (!rm) ok('箭头转过去（不是重画出来的）', await page.evaluate(() => getComputedStyle(document.querySelector('.splpva')).transitionProperty.includes('transform') && document.querySelector('.splpva').classList.contains('open')));
		L = await rec('#splPvH', '#splTab'); ok(T + '分流「选择的节点」收起也一样', smooth(L), [...new Set(L)].join(' '));
		L = await rec('#splMvX', '#splTab'); ok(T + (rm ? '点 × 直接去掉' : '点 ×：提示原地收起来，下面的东西平滑移上去'), smooth(L) && !(await page.locator('.splmv').count()), [...new Set(L)].join(' '));
		await page.goto('http://panel.test/panel/?p=wd'); await page.waitForSelector('[data-botin]'); await page.waitForTimeout(1200); await page.locator('[data-botin]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
		L = await rec({ fill: '[data-botin]', v: 'https://oapi.dingtalk.com/robot/send?access_token=' + 'a1b2'.repeat(16) }, '#pushCard .subhd:last-of-type'); ok(T + (rm ? '认出钉钉：加签那一行直接出现' : '认出钉钉：加签那一行平滑展开'), smooth(L), [...new Set(L)].join(' '));
		L = await rec('[data-boton]', '#pushCard .subhd:last-of-type'); ok(T + '群机器人开启后换成已开启的样子，下面的东西不跳', smooth(L) || Math.abs(L[L.length - 1] - L[0]) <= 20, [...new Set(L)].join(' '));
		if (!rm) { await page.waitForTimeout(500); ok('动完不留东西（没有多出来的残影、没有写死的高度）', await page.evaluate(() => !document.querySelector('#pushCard .mxg') && !document.querySelector('#pushCard').style.height)); }
		await ctx.close();
	}
	// 6.7 かぐや 的页面：话和卡片淡入、转圈那行不是一下子没了、看全部和确认框平滑、思考强度白块滑过去、勾画出来、删掉一句话收起、图片放大和关掉
	for (const rm of [false, true]) {
		const T = 'かぐや ' + (rm ? '减少动态效果：' : ''), K = { say: [{ id: 'a1', say: ['我要睡了', '睡觉模式'], acts: [{ i: 'pause', dev: ['AA:BB:CC:00:00:01'] }] }], first: true, ai: true, city: '台北市|25.05|121.53', av: null, me: null, cmds: {}, shell: true };
		const pub = { cur: null, list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', k4: '1234', ef: 'low', efs: ['off', 'low', 'high', 'max'] }, { v: 'kimi', n: 'Kimi', model: 'kimi-k3', k4: '5678', ef: null, efs: [] }], cap: 1e6, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false };
		const { ctx, page, st } = await setup(browser, { rm, over: { 'panel/whoami': () => ({ ...respond('panel/whoami', {}), ai: true }), 'panel/kg_get': () => K, 'panel/kg_set': () => K, 'panel/kg_faq': () => ({ none: true }), 'panel/aic_get': () => pub, 'panel/aic_eff': (p) => { pub.list[0].ef = p.e || null; return { ...pub, rt: 200 }; }, 'panel/aic_use': (p) => { pub.cur = p.v; return pub; } } });
		await ctx.route(/open-meteo\.com|wikipedia\.org/, async (r) => { await new Promise((z) => setTimeout(z, 500)); return r.abort(); });
		await page.addInitScript(() => { for (const [k, v] of Object.entries({ rp_ai: '1', rp_aic1: '1', rp_axv: '1', rp_tour: '99' })) localStorage.setItem(k, v); });
		const open = async () => { await page.goto('http://panel.test/panel/?p=main'); await page.waitForTimeout(1500); await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await page.waitForTimeout(1300); }; await open();
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); if (ms) await page.waitForTimeout(ms); };
		// 每一帧量一次：做一件事（点一下）以后 ms 毫秒里 expr 的值
		const rec = (sel, expr, ms, out) => page.evaluate(([sel, expr, ms, out]) => new Promise((z) => { const g = new Function('return (' + expr + ')'), L = [], t0 = performance.now(), f = () => { L.push(g()); if (performance.now() - t0 < ms) requestAnimationFrame(f); else z(L); }; L.push(g()); if (sel) [...document.querySelectorAll(sel)].pop().click(); requestAnimationFrame(f); }), [sel, expr, ms, out]);
		const steps = (L) => new Set(L.map((x) => Math.round(x * 10))).size, smooth = (L) => { const a = L[0], b = L[L.length - 1], d = Math.abs(b - a), mv = Math.max(...L.slice(1).map((y, i) => Math.abs(y - L[i]))); return rm ? d > 10 && steps(L) <= 3 : d > 10 && steps(L) >= 7 && mv < d * 0.6; }, S = (L) => [...new Set(L.map((x) => Math.round(x)))].join(' ');
		// 一句话进来：淡入
		await page.fill('#axText', '你好'); let L = await rec('#axSend', "+(getComputedStyle(document.querySelector('#axList .me:last-of-type')||[...document.querySelectorAll('#axList .me')].pop()||document.body).opacity)", 420);
		ok(T + (rm ? '自己说的话直接出现' : '自己说的话淡入，不是一下子冒出来'), rm ? steps(L.slice(2)) === 1 : L.some((x) => x > 0.05 && x < 0.95) && L[L.length - 1] === 1, S(L.map((x) => x * 100)));
		await page.waitForTimeout(700);
		// 转圈那行做完：有新内容就占它的位置，没一下子塌下去再顶开
		await say('今天天气怎么样', 250); const y0 = await page.evaluate(() => { const e = [...document.querySelectorAll('#axList .kyst')].pop(); return e ? Math.round(e.getBoundingClientRect().top - document.getElementById('axList').getBoundingClientRect().top) : -1; });
		L = await rec(null, "(()=>{const b=[...document.querySelectorAll('#axList .kyr')].pop().lastElementChild;return b.offsetHeight})()", 1300); const y1 = await page.evaluate(() => { const b = [...document.querySelectorAll('#axList .kyr')].pop().lastElementChild; return { y: Math.round(b.firstElementChild.getBoundingClientRect().top - document.getElementById('axList').getBoundingClientRect().top), st: b.querySelectorAll('.kyst').length }; });
		ok(T + '转圈那行：结果出来占它的位置，不留东西', y0 >= 0 && Math.abs(y1.y - y0) <= 7 && !y1.st && Math.min(...L) >= 20, JSON.stringify([y0, y1, S(L)]));
		// 看全部
		await say('AI 版和本地版有什么区别', 1300); L = await rec('#axList .kbx.cut + .kybs .btn', "[...document.querySelectorAll('#axList .kykb')].pop().offsetHeight", 600); ok(T + (rm ? '「看全部」直接展开' : '「看全部」卡片平滑变高'), smooth(L), S(L));
		// 确认框点取消
		await say('重启路由器', 1300); L = await rec('#axList .axok .btngrid .btn:first-child', "[...document.querySelectorAll('#axList .axok')].pop().offsetHeight", 600); ok(T + (rm ? '确认框直接收成一行' : '确认框平滑收成一行'), smooth(L), S(L));
		// 思考强度的白块
		pub.cur = 'deepseek'; await open(); await page.click('#axBody .axmd'); await page.waitForSelector('.modal .kyseg .segthumb'); await page.waitForTimeout(700);
		st.delay = 1000; const X = "document.querySelector('.modal .kyseg .segthumb').getBoundingClientRect().left"; // 真的要向厂家试一次，几秒才回来
		 L = await rec('.modal .kyseg [data-ef="max"]', X, 700); ok(T + (rm ? '思考强度白块直接到位' : '思考强度白块滑过去'), rm ? steps(L) <= 3 : steps(L) >= 6, S(L));
		await page.waitForTimeout(1400); st.delay = 30; const sg = await page.evaluate(() => { const b = document.querySelector('.modal .kyseg'), t = b.querySelector('.segthumb').getBoundingClientRect(), o = b.querySelector('.chip.on').getBoundingClientRect(), r = b.getBoundingClientRect(); return { dx: Math.abs(t.left - o.left), dw: Math.abs(t.width - o.width), n: b.querySelectorAll('.segthumb').length, over: [...b.querySelectorAll('.chip')].some((c) => c.scrollWidth > c.clientWidth + 1), in: t.right <= r.right + 1 }; });
		ok(T + '白块停在选中的那一个上，字放得下', sg.dx < 1.5 && sg.dw < 1.5 && sg.n === 1 && !sg.over && sg.in, JSON.stringify(sg)); if (!rm) await page.screenshot({ path: path.join(OUT, 'motion-kyseg.png') });
		await page.evaluate(() => document.querySelector('.modal [data-u="kimi"]').click()); await page.waitForTimeout(160); const tk = await page.evaluate(() => { const p = document.querySelector('.modal .kyrd.on svg path'); return { a: getComputedStyle(p).animationName, u: p.closest('[data-u]').dataset.u }; }); ok(T + '换一家：勾画出来', tk.u === 'kimi' && (rm || tk.a === 'aidraw'), JSON.stringify(tk));
		await page.click('.modal [data-v="close"]'); await page.waitForTimeout(500);
		// 教她：删掉一种说法
		await page.evaluate(() => document.querySelector('[data-kys="set"]').click()); await page.waitForTimeout(700); await page.click('.modal [data-e="a1"]'); await page.waitForTimeout(900);
		await page.evaluate(() => { window.__h = []; const t0 = performance.now(), f = () => { const h = [...document.querySelectorAll('.modal .kyh4')].pop(); if (h) window.__h.push(Math.round(h.getBoundingClientRect().top)); if (performance.now() - t0 < 1100) requestAnimationFrame(f); }; requestAnimationFrame(f); });
		L = await rec('.modal [data-rs="0"]', "[...document.querySelectorAll('.modal .kysf')].pop().getBoundingClientRect().top-[...document.querySelectorAll('.modal .kyh4')].pop().getBoundingClientRect().top", 700); ok(T + (rm ? '删掉一种说法直接收起' : '删掉一种说法：下面的平滑移上来'), smooth(L), S(L)); await page.waitForTimeout(300); { const H = await page.evaluate(() => window.__h), e = H[H.length - 1], over = Math.max(...H.map((y) => y - e)); if (!rm) ok(T + '动完不再跳一下', over <= 3, S(H)); } ok(T + '删完不留残影', await page.evaluate(() => !document.querySelector('.modal .mxg') && document.querySelectorAll('.modal [data-rs]').length === 1));
		await page.evaluate(() => document.querySelectorAll('.modal [data-v="close"]').forEach((b) => b.click())); await page.waitForTimeout(600);
		// 图片放大、关掉
		await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; const e = document.createElement('div'); e.className = 'chrow me'; e.innerHTML = '<div class="axas"><span class="axim"><img src="' + c.toDataURL() + '"></span></div>'; document.getElementById('axList').appendChild(e); e.querySelector('img').click(); }); await page.waitForTimeout(400); ok(T + '点图片放大', await page.locator('.axbig img').count() === 1);
		L = await rec('.axbig', "document.querySelector('.axbig')?+getComputedStyle(document.querySelector('.axbig')).opacity:0", 420); ok(T + (rm ? '再点直接关掉' : '再点淡出关掉'), !(await page.locator('.axbig').count()) && (rm || L.some((x) => x > 0.05 && x < 0.95)), S(L.map((x) => x * 100)));
		await ctx.close();
	}
	// 6.7 调整布局：弹窗里上移是滑过去、藏起来的滑到最下面；页面上的卡片换位置也是滑过去
	for (const rm of [false, true]) {
		const T = '调整布局 ' + (rm ? '减少动态效果：' : ''); let lay = null; const { ctx, page } = await setup(browser, { rm, over: { 'panel/layout_set': (p) => { lay = p.reset ? null : p.l; return { l: lay }; }, 'panel/layout_get': () => ({ l: lay }) } });
		await page.addInitScript(() => localStorage.setItem('rp_tour', '99')); await page.goto('http://panel.test/panel/?p=main'); await page.waitForTimeout(1500); await page.evaluate(() => document.getElementById('lyBtn').click()); await page.waitForTimeout(800);
		const rec = (click, sel, ms) => page.evaluate(([click, sel, ms]) => new Promise((z) => { const g = () => { const e = [...document.querySelectorAll(sel)].pop(); return e ? Math.round(e.getBoundingClientRect().top) : null; }, L = [g()], t0 = performance.now(), f = () => { L.push(g()); if (performance.now() - t0 < ms) requestAnimationFrame(f); else z(L); }; document.querySelector(click).click(); requestAnimationFrame(f); }), [click, sel, ms]);
		const mid = (L) => { const a = L[0], b = L[L.length - 1]; return Math.abs(a - b) > 30 && L.some((x) => x != null && x > Math.min(a, b) + 4 && x < Math.max(a, b) - 4); };
		let L = await rec('.lyrow[data-key="dev"] [data-ly="up"]', '.lyrow[data-key="dev"]', 700); ok(T + (rm ? '上移直接到位' : '上移滑过去'), rm ? !mid(L) && L[0] !== L[L.length - 1] : mid(L), [...new Set(L)].join(' '));
		L = await rec('.lyrow[data-key="live"] [data-ly="eye"]', '.lyrow[data-key="dev"]', 700); ok(T + (rm ? '藏一张直接到位' : '藏一张：下面的滑上来'), rm ? !mid(L) : mid(L), [...new Set(L)].join(' ')); await page.waitForTimeout(700);
		L = await page.evaluate(() => new Promise((z) => { const g = () => Math.round(document.getElementById('mToday').getBoundingClientRect().top), L = [g()], t0 = performance.now(), f = () => { L.push(g()); if (performance.now() - t0 < 700) requestAnimationFrame(f); else z(L); }; document.querySelector('.lyrow[data-key="today"] [data-ly="up"]').click(); requestAnimationFrame(f); })); ok(T + (rm ? '页面上的卡片直接到位' : '页面上的卡片滑过去'), rm ? !mid(L) : mid(L), [...new Set(L)].join(' '));
		await ctx.close();
	}
	// 7.1.1 首页三样：待办从上面下来、下面的卡片平滑让开；曲线两次数据之间也在往左走；底部玻璃滑过去不是跳过去、松手淡出，底栏没有波纹和按下缩小
	for (const rm of [false, true]) {
		const T = '首页三样 ' + (rm ? '减少动态效果：' : ''), who = { ...respond('panel/whoami', {}), role: 'owner', uid: '', perms: [] }; let t0 = Date.now() / 1000, rb = 1e9;
		const { ctx, page } = await setup(browser, { rm, over: { 'panel/whoami': () => who, 'panel/live': () => { const t = Date.now() / 1000 - t0 + 100; rb += 9e5 * (1 + Math.sin(t * 1.7)); return { dev: 'eth1', rx: 9e5, tx: 4e4, rb: Math.round(rb), tb: Math.round(rb / 20), t, fast: false }; } } });
		await page.addInitScript((u) => { localStorage.setItem('rp_tour', '99'); localStorage.setItem('rp_half', JSON.stringify({ id: 'x', u, q: '网速慢', a: { i: 'slow' }, k: ['a', 'b', 'c'], at: Date.now() - 3e5 })); window.__L = [];
			const f = () => { const h = document.getElementById('kmHome'), c = h && h.querySelector('.tdc'); if (c) __L.push([Math.round(document.getElementById('mLive').getBoundingClientRect().top - h.getBoundingClientRect().top), Math.round(c.getBoundingClientRect().top - h.getBoundingClientRect().top), +getComputedStyle(c).opacity]); requestAnimationFrame(f); }; requestAnimationFrame(f); }, who.role + '|' + (who.uid || ''));
		await page.goto('http://panel.test/panel/?p=main'); await page.waitForSelector('#kmHome .tdc'); await page.waitForTimeout(1500);
		const L = await page.evaluate(() => __L), top = L.map((x) => x[0]), end = top[top.length - 1], n = new Set(top).size, op = new Set(L.map((x) => x[1])).size;
		ok(T + (rm ? '待办直接在那里' : '待办进场：从上面滑下来，下面的卡片平滑让开'), end > 50 && (rm ? n <= 3 && op <= 2 : n >= 4 && op >= 4 && top.slice(1).every((y, i) => Math.abs(y - top[i]) < end * .85)), [n, op, end]);
		await page.waitForTimeout(3500); const pic = await page.evaluate(() => new Promise((z) => { const c = document.getElementById('mChart'), S = new Set(); let k = 0; const f = () => { S.add(c.toDataURL().length + c.toDataURL().slice(-4000)); if (++k < 40) requestAnimationFrame(f); else z(S.size); }; f(); }));
		ok(T + (rm ? '曲线画好不动，来了新数据才变' : '曲线两次数据之间也在平滑往左'), rm ? pic <= 3 : pic >= 6, pic);
		const g = await page.locator('#dock').boundingBox(), X = (i) => g.x + 6 + (g.width - 12) / 5 * (i + .5), y = g.y + g.height / 2; await page.mouse.move(X(0), y); await page.mouse.down(); await page.waitForTimeout(450);
		const sc = await page.evaluate(() => { const b = document.querySelector('#dock > [data-d]:not(.hidden)'); return [getComputedStyle(b).transform, getComputedStyle(b).scale, document.querySelectorAll('#dock x-rip').length]; }); ok(T + '底栏按下不缩小、没有波纹（玻璃代替）', sc[0] === 'none' && sc[1] === 'none' && sc[2] === 0, sc);
		await page.evaluate(() => { window.__D = []; const t0 = performance.now(), f = () => { const s = __dk(); __D.push([Math.round(s.x), +s.o.toFixed(2), Math.round(s.w)]); if (performance.now() - t0 < 1600) requestAnimationFrame(f); }; f(); }); await page.mouse.move(X(4), y); await page.waitForTimeout(700); await page.mouse.move(X(4), y - 200); await page.mouse.up(); await page.waitForTimeout(1100);
		const D = await page.evaluate(() => __D), xs = D.map((d) => d[0]), hop = Math.max(...xs.slice(1).map((v, i) => Math.abs(v - xs[i])));
		if (rm) ok(T + '底部没有玻璃', D.every((d) => d[1] === 0)); else { ok(T + '玻璃滑过去，不是跳过去', new Set(xs).size >= 8 && Math.max(...xs) > X(4) - g.x - 12 && hop < g.width * .45, [new Set(xs).size, hop]); ok(T + '滑得快时拉长，停下收回来', Math.max(...D.map((d) => d[2])) > (g.width - 12) / 5 * 1.45, Math.max(...D.map((d) => d[2]))); ok(T + '松手淡出，不是一下子没了', new Set(D.map((d) => d[1])).size >= 5 && D[D.length - 1][1] === 0, new Set(D.map((d) => d[1])).size); }
		await ctx.close();
	}
	// 7.1.1 新顶栏：大标题收成小标题、圆玻璃、换页时标题和右边那块、点标题刷新、教程
	for (const rm of [false, true]) {
		const T = '新顶栏 ' + (rm ? '减少动态效果：' : ''), { ctx, page } = await setup(browser, { rm }); await page.addInitScript(() => localStorage.setItem('rp_tour', '99')); await page.goto('http://panel.test/panel/?p=main'); await page.waitForTimeout(1800);
		const film = (ms, act) => page.evaluate(([ms, act]) => new Promise((z) => { const F = [], t0 = performance.now(), $ = (q) => document.querySelector(q), cs = (e, p) => getComputedStyle(e, p), f = () => { const x = [...document.querySelectorAll('.ltx.on, .ltx.out')].map((e) => +cs(e).opacity), g = [...document.querySelectorAll('#ltR .ltt')]; F.push({ mini: +cs($('#topMini')).opacity, mb: parseFloat((cs($('#topMini')).filter.match(/blur\(([\d.]+)/) || [])[1] || 0), bell: +cs($('#bellBtn'), '::before').opacity, logo: cs($('#menuBtn')).borderTopLeftRadius, big: g.map((e) => +cs(e).opacity), n: g.length, lx: x, fx: +cs($('#topfx i')).opacity }); if (performance.now() - t0 < ms) requestAnimationFrame(f); else z(F); }; if (act === 'down') scrollTo(0, 260); else if (act === 'top') scrollTo(0, 0); else document.querySelector(`#sidenav button[data-p="${act}"]`).click(); f(); }), [ms, act]);
		const mids = (F, k, lo, hi) => new Set(F.map((x) => x[k]).filter((v) => v > lo && v < hi)).size;
		let F = await film(700, 'down'), e = F[F.length - 1]; ok(T + (rm ? '小标题直接出来' : '往下滑：小标题从糊变清楚淡入，不是一下子冒出来'), e.mini === 1 && e.mb === 0 && (rm ? mids(F, 'mini', .02, .98) <= 1 : mids(F, 'mini', .02, .98) >= 3 && F.some((x) => x.mb > 1 && x.mb < 8)), [mids(F, 'mini', .02, .98), e.mini]);
		ok(T + (rm ? '圆玻璃和模糊直接换' : '圆玻璃和模糊淡入，左上角图标从方块变圆'), e.bell === 1 && e.fx === 1 && (rm ? mids(F, 'bell', .02, .98) <= 1 : mids(F, 'bell', .02, .98) >= 3 && mids(F, 'fx', .02, .98) >= 3 && new Set(F.map((x) => x.logo)).size >= 4), [mids(F, 'bell', .02, .98), mids(F, 'fx', .02, .98), new Set(F.map((x) => x.logo)).size, e.logo]);
		F = await film(700, 'top'); e = F[F.length - 1]; ok(T + '滑回去：小标题收走，按钮回到没有底', e.mini === 0 && e.bell === 0 && e.fx === 0 && (rm || mids(F, 'mini', .02, .98) >= 3), [mids(F, 'mini', .02, .98), e.mini]);
		F = await film(800, 'dev'); e = F[F.length - 1]; ok(T + (rm ? '换页：标题直接换' : '换页：旧标题糊着淡出、新标题淡入，右边「几台在线」淡入'), e.n === 1 && e.big[0] === 1 && e.lx.length === 1 && e.lx[0] === 1 && (rm ? F.every((x) => x.n === 1) : F.some((x) => x.n === 2) && new Set(F.map((x) => x.big[0])).size >= 4 && new Set(F.map((x) => x.lx[0])).size >= 4), [new Set(F.map((x) => x.big[0])).size, new Set(F.map((x) => x.lx[0])).size, e.n]);
		if (!rm) { const R = await page.evaluate(() => new Promise((z) => { const p = document.getElementById('dvOnline'), S = new Set(); p.textContent = '2 台在线'; setTimeout(() => { p.textContent = '9 台在线'; const t0 = performance.now(), f = () => { S.add(document.querySelector('.ltx.on').textContent.trim()); if (performance.now() - t0 < 800) requestAnimationFrame(f); else z([...S, document.querySelector('.ltx.on').textContent.trim()]); }; f(); }, 700); })); ok(T + '右边的数字变了：滚过去', R.length >= 5 && R[R.length - 1] === '9 台在线', R.join('|').slice(0, 80)); }
		await ctx.close();
	}
	// 12/28 点了以后整块重画的：开关的圆钮、分段的白块从原来的位置滑过去（用户指出 AI 设置里的开关没有动效）
	for (const rm of [false, true]) {
		const T = '重画的开关和分段 ' + (rm ? '减少动态效果：' : ''), { ctx, page } = await setup(browser, { rm }); await page.addInitScript(() => { localStorage.setItem('rp_tour', '99'); localStorage.setItem('rp_tour711', '1'); }); await page.goto('http://panel.test/panel/?p=aic'); await page.waitForTimeout(1800);
		await page.evaluate(() => [...document.querySelectorAll('button')].find((e) => /设置/.test(e.getAttribute('aria-label') || '') && e.offsetWidth).click()); await page.waitForTimeout(1200);
		const film = (i) => page.evaluate((i) => new Promise((z) => { const F = [], q = () => document.querySelectorAll('.modal .kset .sw')[i], old = q(), t0 = performance.now(), f = () => { const e = q().querySelector('i'), m = getComputedStyle(e, '::after').transform; F.push([m === 'none' ? 0 : +m.split(',')[4], getComputedStyle(e).backgroundColor, q() === old]); if (performance.now() - t0 < 800) requestAnimationFrame(f); else z(F); }; old.querySelector('input').click(); requestAnimationFrame(f); }), i);
		for (const w of ['关', '开']) { const F = await film(0), xs = F.map((x) => x[0]), mid = new Set(xs.filter((x) => x > 1 && x < 19).map((x) => x.toFixed(1))).size, cs = new Set(F.map((x) => x[1])).size, end = xs[xs.length - 1]; ok(T + 'AI 设置的开关点成' + w + (rm ? '：直接到位' : '：圆钮滑过去、颜色渐变'), !F[F.length - 1][2] && Math.abs(end - (w === '开' ? 20 : 0)) < .1 && (rm ? mid === 0 : mid >= 4 && cs >= 6), [mid, cs, end]); await page.waitForTimeout(300); }
		await page.waitForTimeout(3000); // 刚点的开关存好以后设置页会再画一次，等它画完
		const G = await page.evaluate(() => new Promise((z) => { const m = document.querySelector('.modal [data-b]'), h = (k) => '<section class="card list kyc" data-key="tt"><div class="kyseg" style="--n:3">' + [0, 1, 2].map((i) => `<button type="button" class="chip${i === k ? ' on' : ''}">第${i}</button>`).join('') + '</div></section>'; m.innerHTML = h(0); setTimeout(() => { m.innerHTML = h(2); const F = [], b = m.querySelector('.kyseg'), t0 = performance.now(), f = () => { const t = b.querySelector('.segthumb'); F.push(t ? Math.round(t.getBoundingClientRect().left - b.getBoundingClientRect().left) : -1); if (performance.now() - t0 < 900) requestAnimationFrame(f); else z([F, Math.round(b.querySelectorAll('.chip')[2].getBoundingClientRect().left - b.getBoundingClientRect().left)]); }; requestAnimationFrame(f); }, 900); }));
		{ const [F, e] = G, n = new Set(F.filter((x) => x > 6 && x < e - 4)).size; ok(T + '分段的白块' + (rm ? '直接到位' : '从原来那格滑到新的那格'), Math.abs(F[F.length - 1] - e) <= 2 && (rm ? n <= 1 : n >= 5), [n, F[F.length - 1], e]); }
		await ctx.close();
	}
	for (const [n, c, note] of results) console.log((c ? '✅ ' : '❌ ') + n + (note ? '  ' + note : ''));
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	await browser.close();
	process.exit(problems.length ? 1 : 0);
})();
