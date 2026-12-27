// 测试共用：开程序、动鼠标、连网页的调试口、截图、记过没过
import { spawn, execFileSync } from 'child_process'; import fs from 'fs'; import path from 'path'; import readline from 'readline'; import https from 'https'; import { chromium } from 'playwright-core';
export const W = (ms) => new Promise((z) => setTimeout(z, ms)), OUT = path.resolve('shots'); fs.mkdirSync(OUT, { recursive: true });
const hand = spawn('win/bin/Release/net472/win.exe', { stdio: ['pipe', 'pipe', 'inherit'] }), q = []; readline.createInterface({ input: hand.stdout }).on('line', (l) => q.shift()(l));
export const win = (...a) => new Promise((z) => { q.push((l) => { if (l.startsWith('err')) console.log('  手', a.join(' '), l); z(l); }); hand.stdin.write(a.join('\t') + '\n'); });
const R = []; export const ok = (n, c, note = '') => { R.push(!!c); console.log((c ? '过  ' : '没过 ') + n + (c || note === '' ? '' : '　' + (typeof note === 'string' ? note : JSON.stringify(note)))); return !!c; };
export const until = async (f, ms = 10000) => { const t = Date.now(); let v; do { try { v = await f(); } catch (e) { v = null; } if (v) return v; await W(120); } while (Date.now() - t < ms); return v; };
export const get = (p, o = {}) => new Promise((z, no) => { const r = https.request('https://hub.test' + p, { rejectUnauthorized: false, method: o.body ? 'POST' : 'GET', headers: { ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) } }, (s) => { let b = ''; s.on('data', (d) => (b += d)); s.on('end', () => z({ st: s.statusCode, h: s.headers, j: (() => { try { return JSON.parse(b); } catch (e) { return b; } })() })); }); r.on('error', no); r.end(o.body ? JSON.stringify(o.body) : undefined); });
export const EXE = process.env.PCEXE || path.resolve('../bin/Release/net472/OpenWrt AI Panel.exe'), DATA = path.join(process.env.LOCALAPPDATA, 'OpenWrt AI Panel');
// 第一页画出来以后再点：刚打开还没画的那 0.1 秒，浏览器不收鼠标点击（12/28 查过）
export const calm = async (h) => { await until(() => h.evaluate(() => !document.documentElement.classList.contains('pre') && !!document.querySelector('[data-a]')), 8000); await W(450); };
export class Pc {
	static async start(args = [], o = {}) { const p = new Pc(); p.p = spawn(EXE, args, { detached: true, stdio: 'ignore' }); p.p.unref(); p.exited = false; p.p.on('exit', () => (p.exited = true)); if (!o.noweb) await p.link(); return p; }
	async link() { this.b = await until(() => chromium.connectOverCDP('http://127.0.0.1:9222'), 20000); if (!this.b) { await win('shot', path.join(OUT, '连不上.png')); console.log('窗口', JSON.stringify(await this.wins()), '退出了', this.exited, execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"name='msedgewebview2.exe'\" | Select-Object -First 1 -ExpandProperty CommandLine; netstat -ano | Select-String ':9222'"]).toString().slice(0, 1500)); try { console.log('记录', fs.readFileSync(path.join(DATA, 'log.txt'), 'utf8')); } catch (e) {} throw new Error('连不上网页调试口'); } }
	pages() { return this.b.contexts().flatMap((c) => c.pages()); }
	async home() { const h = await until(() => this.pages().find((p) => p.url().startsWith('https://home.invalid/'))); if (h) await calm(h); return h; }
	site(re = /hub\.test/) { return until(() => this.pages().find((p) => re.test(p.url()))); }
	async wins() { return JSON.parse(await win('wins', this.p.pid)); }
	async main() { return (await this.wins()).filter((w) => w.w > 200).sort((a, b) => b.w * b.hh - a.w * a.hh).find((w) => /OpenWrt AI Panel$/.test(w.t)); }
	async kill() { try { await this.b?.close(); } catch (e) {} try { execFileSync('taskkill', ['/F', '/T', '/PID', String(this.p.pid)], { stdio: 'ignore' }); } catch (e) {} await W(1200); }
}
export const click = async (x, y) => { await win('move', x, y); await W(90); await win('down'); await W(60); await win('up'); await W(60); };
export const shot = async (n, w) => { const f = path.join(OUT, n + '.png'); if (w) { const m = 14; await win('shot', f, w.x - m, w.y - m, w.w + 2 * m, w.hh + 2 * m); } else await win('shot', f); };
// 系统浏览器被打开过哪些网址；看完关掉
export const browsers = () => { let t = ''; try { t = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"name='msedge.exe'\" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object CommandLine"]).toString(); } catch (e) {} return t; };
export const closeBrowsers = () => { try { execFileSync('taskkill', ['/F', '/IM', 'msedge.exe', '/T'], { stdio: 'ignore' }); } catch (e) {} };
// 界面卡过没有（测试包自己记的）
export const stuck = () => { try { return fs.readFileSync(path.join(DATA, 'stuck.txt'), 'utf8'); } catch (e) { return ''; } };
export const done = async () => { const k = stuck(); if (k) { console.log('  卡住过', k.slice(0, 3000)); try { fs.copyFileSync(path.join(DATA, 'stuck.txt'), path.join(OUT, 'stuck-' + path.basename(process.argv[1], '.mjs') + '.txt')); } catch (e) {} } const n = R.filter((x) => !x).length; console.log(`\n过 ${R.length - n}，没过 ${n}`); hand.stdin.end(); setTimeout(() => process.exit(n ? 1 : 0), 300); };
// 把机器自己的窗口都收起来，桌面图标藏掉，截图干净
export const tidy = () => { try { execFileSync('powershell', ['-NoProfile', '-Command', "Get-Process | Where-Object { $_.MainWindowTitle -eq 'System Properties' } | Stop-Process -Force; (New-Object -ComObject Shell.Application).MinimizeAll()"]); } catch (e) {} };
// 清掉程序存的东西；网页程序退得慢，多试几次
export const wipe = async () => { try { execFileSync('taskkill', ['/F', '/T', '/IM', 'OpenWrt AI Panel.exe'], { stdio: 'ignore' }); } catch (e) {} await until(() => { try { fs.rmSync(DATA, { recursive: true, force: true }); return true; } catch (e) { return false; } }, 20000); };
// 官网和测试网站那边看到过哪个请求（真的浏览器打开的不带 PC 标记）
const LOG = []; export const peek = async () => { LOG.push(...(await get('/__t?log=1')).j); return LOG.slice(); };
// 浏览器真的打开了这个网址：测试网站收到了，或者浏览器是带着它启动的（Edge 会先自己换成 https）
export const opened = async (url) => { const u = new URL(url), r = await until(async () => { await peek(); return LOG.includes(u.host + ' ' + u.pathname) || browsers().includes(url); }, 15000); LOG.length = 0; if (!r) console.log('  浏览器', browsers().slice(0, 400)); return !!r; };
export const seen = async (re, ms = 15000) => { const r = await until(async () => { LOG.push(...(await get('/__t?log=1')).j); const i = LOG.findIndex((x) => re.test(x)); if (i < 0) return null; const x = LOG[i]; LOG.length = 0; return x; }, ms); if (!r) { console.log('  没看到', String(re), JSON.stringify(LOG.filter((x) => !/cgi-bin|\/api\//.test(x)).slice(-12)), '浏览器', browsers().slice(0, 300)); LOG.length = 0; } return r; };
// 让我们的托盘图标直接露在任务栏上（默认藏在「^」里），再按名字找它的位置
export const trayIcon = async () => {
	try { execFileSync('powershell', ['-NoProfile', '-Command', "Get-ChildItem 'HKCU:\\Control Panel\\NotifyIconSettings' | Where-Object { (Get-ItemProperty $_.PSPath).ExecutablePath -like '*OpenWrt AI Panel.exe' } | ForEach-Object { Set-ItemProperty $_.PSPath IsPromoted 1 -Type DWord }"]); } catch (e) {}
	await W(700); const r = await win('uia', 'OpenWrt AI Panel', 'Shell_TrayWnd'), p = r.split(' ').map(Number); return p.length === 4 && p.every((v) => !isNaN(v)) ? { x: p[0] + p[2] / 2, y: p[1] + p[3] / 2 } : (console.log('  托盘', r), null);
};
export const reg = (k, v) => { try { return execFileSync('reg', ['query', k, '/v', v], { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e) { return ''; } };
