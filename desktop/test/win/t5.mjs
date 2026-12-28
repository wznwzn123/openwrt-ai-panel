// 第 5 步：放大 125 到 200%、开着时改缩放、刚打开的图标、推进来的动画、深色的每一处、窄窗口、关机、断网。node win/t5.mjs
import { Pc, calm, W, win, ok, until, get, click, shot, tidy, wipe, trayIcon, done, DATA, OUT } from './kit.mjs'; import fs from 'fs'; import path from 'path';
await win('res', 1600, 1200); tidy(); await wipe(); await get('/__t?pc='); console.log('动画', await win('anim', 1)); console.log('缩放', await win('dpi', 0));
const L = [{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: Date.now() - 6e4 }, { url: 'https://w4t8n2hc.hub.test/panel/', name: '公司', at: Date.now() - 864e5 * 3 }];
const list = (h) => h.evaluate((l) => { App.saveRouters(l); refresh(); }, JSON.stringify(L)), clean = async (s) => { await s.evaluate(() => { for (const k of ['rp_tour', 'rp_tour6', 'rp_tour64', 'rp_tour711', 'rp_kiask', 'rp_axv']) localStorage.setItem(k, '1'); document.querySelectorAll('.tour,.modal').forEach((e) => e.remove()); }).catch(() => {}); };
const fit = (h) => h.evaluate(() => ({ dpr: devicePixelRatio, w: innerWidth, h: innerHeight, over: document.documentElement.scrollWidth - innerWidth }));
/* —— 每一种缩放 —— */
let pc, h, w, s; for (const z of [125, 150, 175, 200]) {
	const r = await win('dpi', z); if (/^err/.test(r)) { console.log('  缩放', z, r); continue; } await W(2500);
	pc = await Pc.start(); h = await pc.home(); await list(h); await W(700); w = await pc.main(); const f = await fit(h), k = z / 100;
	ok(z + '%：窗口跟着放大，字清楚，没有横向滚动', Math.abs(f.dpr - k) < .01 && Math.abs(w.w - f.w * k) < 6 && f.over <= 0 && Math.abs((w.hh - f.h * k) / k - 39) < 3, [w, f]); await shot(`50-${z}-第一页`, w);
	await h.click('[data-a=set]'); await W(700); await shot(`51-${z}-设置`, w); await h.keyboard.press('Escape'); await W(500);
	await h.locator('[data-i]').first().click(); s = await pc.site(/k7m3p9xa/); await until(() => s.locator('#mLive').isVisible(), 15000); await clean(s); await W(2500); w = await pc.main(); await win('move', w.x + (6 + 38 + 18) * k, w.y + 19 * k); await W(900); await shot(`52-${z}-面板`, w);
	await click(w.x + (6 + 38 + 18) * k, w.y + 19 * k); await W(900); ok(z + '%：顶栏按钮位置对', (await pc.main()).t === 'OpenWrt AI Panel'); await click(w.x + w.w - 23 * k, w.y + 19 * k); await W(900); ok(z + '%：点 × 问一次', (await pc.wins()).some((x) => x.t === '关闭窗口')); await shot(`53-${z}-关闭窗口`, w); await win('key', '{ESC}'); await W(500);
	if (z === 150) { const t = await trayIcon(); if (t) { await win('move', t.x, t.y); await W(200); await win('rclick'); await W(800); const m = (await pc.wins()).filter((x) => x.w > 100 && x.w < 500 && x.hh > 100 && !x.t)[0]; if (m) { await win('move', m.x + 60, m.y + 30); await W(300); await shot('54-150-托盘菜单', m); } await win('key', '{ESC}'); } }
	await pc.kill(); await fs.promises.rm(path.join(DATA, 'settings.json'), { force: true });
}
/* —— 开着时改缩放 —— */
await win('dpi', 100); await W(2500); pc = await Pc.start(); h = await pc.home(); await win('place', (await pc.main()).h, 100, 80, 914, 648); await W(700); const a = await pc.main(), fa = await fit(h); await win('dpi', 150); await W(3000); let b = await pc.main(), fb = await fit(h); ok('开着时改成 150%：窗口和字一起变大', Math.abs(b.w / a.w - 1.5) < .03 && Math.abs(fb.dpr - 1.5) < .01 && Math.abs(fb.w - fa.w) < 4, [a, b, fa, fb]); await shot('55-改缩放', b);
await win('dpi', 100); await W(3000); b = await pc.main(); ok('改回 100%：跟原来一样', Math.abs(b.w - a.w) <= 2 && Math.abs(b.hh - a.hh) <= 2, [a, b]);
/* —— 动画：点一台，面板从右边推进来 —— */
await win('res', 1440, 900); await W(1500); await list(h); await W(700); await h.locator('[data-i]').first().click(); s = await pc.site(/k7m3p9xa/); await until(() => s.locator('#mLive').isVisible(), 15000); await clean(s); await W(1500); w = await pc.main(); await click(w.x + 6 + 38 + 18, w.y + 19); await W(1200);
const box = await h.locator('[data-i]').first().boundingBox(); const slide = async (n, x, y) => { await win('move', x, y); await W(400); await win('down'); await W(60); const t = await win('burst', path.join(OUT, n), 16, w.x, w.y, w.w, w.hh, 1); console.log('  ' + n, t); await W(1500); };
await slide('56-推进来', w.x + box.x + 120, w.y + 38 + box.y + 25); ok('推进来以后是面板', /^家里/.test((await pc.main()).t)); await clean(s); await slide('57-返回', w.x + 6 + 38 + 18, w.y + 19); ok('返回以后是第一页', (await pc.main()).t === 'OpenWrt AI Panel');
/* —— 收到托盘、再打开：连拍看系统自己有没有动画 —— */
{ const cfg = path.join(DATA, 'settings.json'); await h.evaluate(() => { try { chrome.webview.postMessage({ op: 'set', k: 'close', v: 'tray' }); } catch (e) {} }); await W(600); await slide('59-收到托盘', w.x + w.w - 23, w.y + 19); ok('点关闭：收到托盘', !(await pc.main()) && !pc.exited);
	const { spawn } = await import('child_process'); const { EXE } = await import('./kit.mjs'); spawn(EXE, [], { detached: true, stdio: 'ignore' }).unref(); await W(150); const t = await win('burst', path.join(OUT, '5a-再打开'), 40, w.x, w.y, w.w, w.hh); console.log('  再打开', t); await W(1500); w = await pc.main(); ok('再打开：窗口回来', !!w, await pc.wins()); await h.evaluate(() => { try { chrome.webview.postMessage({ op: 'set', k: 'close', v: 'exit' }); } catch (e) {} }); await W(400); }
/* —— 关机：不问、不拦，位置记下来 —— */
await win('place', w.h, 60, 50, 1000, 700); await W(700); const q = await win('send', w.h, 0x11, 0, 0); ok('系统问能不能关机：能', q === 'ok 1', q); ok('别的程序不让关机时：还在', !pc.exited && !!(await pc.main())); await win('send', w.h, 0x16, 1, 0); await W(2500); ok('真的关机：自己退出', pc.exited); ok('位置记下来了', (() => { const x = JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')).bounds; return x && x[0] === 60 && x[1] === 50; })(), fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')); await pc.kill();
/* —— 刚打开 —— */
{ const f = path.join(DATA, 'settings.json'), x = JSON.parse(fs.readFileSync(f, 'utf8')); delete x.close; fs.writeFileSync(f, JSON.stringify(x)); } // 上面为了收到托盘改过「关闭窗口时」，后面要看它问一次
{ const { spawn } = await import('child_process'); const { EXE } = await import('./kit.mjs'); const p = spawn(EXE, [], { detached: true, stdio: 'ignore' }); p.unref(); const t = await win('burst', path.join(OUT, '58-刚打开'), 40, 0, 0, 1200, 800); console.log('  刚打开', t); await W(2500); pc = new Pc(); pc.p = p; await pc.link(); h = await pc.home(); }
/* —— 深色 —— */
await win('theme', 'dark'); await W(1200); await h.emulateMedia({ colorScheme: null }).catch(() => {}); w = await pc.main(); await W(500); await shot('60-深色-第一页', w); await h.click('[data-a=set]'); await W(700); await shot('61-深色-设置', w); await h.keyboard.press('Escape'); await W(500); await click(w.x + w.w - 23, w.y + 19); await W(1000); await shot('62-深色-关闭窗口', w); await win('key', '{ESC}'); await W(500);
{ const t = await trayIcon(); if (t) { await win('move', t.x, t.y); await W(200); await win('rclick'); await W(800); const m = (await pc.wins()).filter((x) => x.w > 100 && x.w < 300 && x.hh > 100 && !x.t)[0]; if (m) { await win('move', m.x + 60, m.y + 24); await W(300); await shot('63-深色-托盘菜单', m); } await win('key', '{ESC}'); await W(400); } }
await h.evaluate(() => pcFail('https://k7m3p9xa.hub.test/panel/', '家里')); await W(600); await shot('64-深色-打不开', w); await h.evaluate(() => closeDlg()); await W(400);
/* —— 最窄 —— */
await win('place', w.h, 100, 60, 300, 300); await W(900); w = await pc.main(); const fn = await fit(h); ok('最窄也放得下', w.w >= 380 && w.w <= 420 && fn.over <= 0, [w, fn]); await shot('65-最窄-第一页', w); await h.click('[data-a=set]'); await W(700); await shot('66-最窄-设置', w); await h.keyboard.press('Escape'); await W(500); await click(w.x + w.w - 23, w.y + 19); await W(1000); await shot('67-最窄-关闭窗口', w); await win('key', '{ESC}'); await W(400);
await h.locator('[data-i]').first().click(); s = await pc.site(/k7m3p9xa/); await until(() => s.locator('#mLive').isVisible(), 15000); await clean(s); await W(2000); await shot('68-最窄-面板', w);
await win('theme', 'light'); const lf = path.join(DATA, 'log.txt'), lg = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : ''; ok('程序没有记下出错', lg === '', lg.slice(0, 600)); await pc.kill(); await done();
