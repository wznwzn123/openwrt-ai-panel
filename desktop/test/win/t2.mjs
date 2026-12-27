// 第 2 步：设置、开机自动启动、第一次点 ×、托盘每一项、退出、记住窗口位置。node win/t2.mjs
import { Pc, W, win, ok, until, get, click, shot, tidy, trayIcon, reg, done, DATA, EXE } from './kit.mjs'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
await win('res', 1440, 900); tidy(); fs.rmSync(DATA, { recursive: true, force: true }); const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', APV = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', N = 'OpenWrt AI Panel';
let pc = await Pc.start(), h = await pc.home(), w; await until(() => h.locator('[data-a=set]').isVisible()); await W(600);
/* —— 设置 —— */
await h.click('[data-a=set]'); await W(700); w = await pc.main(); await shot('20-设置', w); const auto = () => h.getAttribute('[data-auto]', 'aria-checked'), cl = () => h.$$eval('[data-c]', (L) => L.filter((x) => x.classList.contains('on')).map((x) => x.textContent.trim()).join());
ok('开机自动启动默认关闭', (await auto()) === 'false' && !reg(RUN, N)); ok('关闭窗口时默认最小化到托盘', (await cl()) === '最小化到托盘');
await h.click('[data-auto]'); await W(700); ok('打开：写进系统的启动项，带 --tray', (await auto()) === 'true' && reg(RUN, N).includes(EXE) && /--tray/.test(reg(RUN, N)), reg(RUN, N)); await shot('21-设置打开', w);
execFileSync('reg', ['add', APV, '/v', N, '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f']); await h.reload(); await until(() => h.locator('[data-a=set]').isVisible()); await h.click('[data-a=set]'); await W(500); ok('在任务管理器里关掉的，这边也显示关着', (await auto()) === 'false');
await h.click('[data-auto]'); await W(600); ok('再打开：任务管理器那边也打开', (await auto()) === 'true' && !reg(APV, N)); await h.click('[data-auto]'); await W(600); ok('关掉：启动项删干净', (await auto()) === 'false' && !reg(RUN, N)); await h.keyboard.press('Escape'); await W(600); ok('按 Esc 关掉设置', !(await h.locator('.sheet').isVisible()));
/* —— 第一次点 × —— */
const X = () => click(w.x + w.w - 23, w.y + 19), dlg = async () => (await pc.wins()).find((x) => x.t === '关闭窗口'); await X(); let d = await until(dlg, 4000); await W(700); ok('第一次点 ×：问一次', !!d); await shot('22-关闭窗口', w); await shot('22-关闭窗口整屏');
await win('key', '{ESC}'); await W(600); ok('按 Esc：不关', !(await dlg()) && !!(await pc.main())); await X(); await until(dlg, 4000); await W(700); const cx = w.x + w.w / 2, by = w.y + 38 / 2 + w.hh / 2 + 18; // 按钮在卡片下半
await win('move', cx + 90, w.y + w.hh / 2 + 37); await W(400); await shot('23-关闭窗口经过', w); await click(cx + 90, w.y + w.hh / 2 + 37); await W(900); ok('点「最小化到托盘」：窗口收起来，程序还在', !(await pc.main()) && !pc.exited, await pc.wins()); ok('记住了选择', /"close":"tray"/.test(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')));
/* —— 托盘 —— */
let t = await trayIcon(); ok('右下角有图标', !!t);
if (t) {
	await click(t.x, t.y); await W(1200); w = await pc.main(); ok('点图标：窗口回来', !!w && w.front === 1, w); await X(); await W(800); ok('第二次点 ×：不问，直接收起', !(await dlg()) && !(await pc.main()));
	const menu = async () => { t = await trayIcon(); await win('move', t.x, t.y); await W(200); await win('rclick'); await W(700); return (await pc.wins()).filter((x) => x.w > 100 && x.w < 300 && x.hh > 100)[0]; }; let m = await menu(); ok('右键弹菜单', !!m, await pc.wins()); await shot('24-托盘菜单');
	const names = []; if (m) { const at = (i) => [m.x + 60, m.y + m.hh * [0.09, 0.25, 0.44, 0.60, 0.80][i] + 6]; await win('move', ...at(0)); await W(300); await shot('25-托盘菜单经过', { x: m.x - 60, y: m.y - 40, w: m.w + 200, hh: m.hh + 100 });
		const pick = async (n) => { const r = await win('uia', n, 'WindowsForms10.Window.808.app.0.141b42a_r6_ad1').catch(() => ''); m = (await pc.wins()).filter((x) => x.w > 100 && x.w < 300 && x.hh > 100)[0] || (await menu()); const i = ['打开', '路由器列表', '检查更新', '设置', '退出'].indexOf(n), k = 34, y = m.y + 6 + 7 + [0, 1, 2, 3, 4][i] * k + (i > 1 ? 6 : 0) + (i > 3 ? 6 : 0) + k / 2; await click(m.x + 60, y); await W(1300); };
		await pick('设置'); ok('菜单「设置」：打开窗口，弹出设置', !!(await pc.main()) && await h.locator('[data-auto]').isVisible()); await shot('26-菜单设置', await pc.main()); await h.keyboard.press('Escape'); await W(500);
		await pick('路由器列表'); ok('菜单「路由器列表」：在第一页', (await pc.main())?.t === N); await pick('检查更新'); await W(500); await shot('27-检查更新', await pc.main());
		await pick('退出'); await W(2500); ok('菜单「退出」：程序退出', pc.exited || (await pc.wins()).length === 0); ok('退出以后托盘图标没了', !(await trayIcon()));
	}
}
await pc.kill();
/* —— 开机自动启动的样子：只有托盘 —— */
pc = await Pc.start(['--tray'], { noweb: true }); await W(5000); const kids = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pc.p.pid}" | Measure-Object).Count; [math]::Round((Get-Process -Id ${pc.p.pid}).PrivateMemorySize64/1MB)`]).toString().trim().split(/\s+/); ok('--tray：没有窗口，网页没加载', !(await pc.main()) && kids[0] === '0', kids); console.log('  只在托盘时占内存 ' + kids[1] + ' MB');
const again = await Pc.start([], { noweb: true }); await W(3500); w = await pc.main(); ok('托盘里待着时再点图标：窗口出来，不开第二个', !!w && again.exited, w); await pc.link(); h = await pc.home();
/* —— 记住位置、最大化；设成直接退出 —— */
await win('place', w.h, 120, 80, 914, 640); await W(600); const a = await pc.main(); await until(() => h.locator('[data-a=set]').isVisible()); await h.click('[data-a=set]'); await W(500); await h.click('[data-c=exit]'); await W(400); await h.keyboard.press('Escape'); w = await pc.main(); await X(); await W(3000); ok('设成「退出程序」：点 × 就退出', pc.exited || (await pc.wins()).length === 0);
pc = await Pc.start(); await W(1500); w = await pc.main(); ok('再打开：位置和大小跟上次一样', w.x === a.x && w.y === a.y && w.w === a.w && w.hh === a.hh, [a, w]); await click(w.x + w.w - 46 - 23, w.y + 19); await W(800); w = await pc.main(); ok('最大化', w.max === 1); await click(w.x + w.w - 20, w.y + 15); await W(3000); pc = await Pc.start(); await W(1500); w = await pc.main(); ok('最大化也记得', w.max === 1, w); await click(w.x + w.w - 46 - 23, w.y + 15); await W(900); w = await pc.main(); ok('还原到最大化以前的大小', w.w === a.w && w.hh === a.hh && w.x === a.x, [a, w]);
const lf = path.join(DATA, 'log.txt'), lg = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : ''; ok('程序没有记下出错', lg === '', lg.slice(0, 600)); await pc.kill(); await done();
