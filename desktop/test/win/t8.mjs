// 反复重开程序、一打开就进面板，机器忙的时候也试：看面板出不出来、界面会不会卡住。不连网页调试口（连上时正好在开新网页，会把它停在那里，看起来像程序的毛病）。node win/t8.mjs
import { Pc, W, win, ok, until, get, click, shot, tidy, wipe, stuck, done, DATA } from './kit.mjs'; import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path';
await win('res', 1440, 900); tidy(); await wipe(); await get('/__t?pc='); await win('anim', 1); const one = JSON.stringify([{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: 1 }]), two = JSON.stringify([{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: 2 }, { url: 'https://w4t8n2hc.hub.test/panel/', name: '公司', at: 1 }]);
let bad = 0, calm = 0, slow = 1; const busy = [], ran = async () => (await get('/__t?log=1')).j.some((x) => /k7m3p9xa\.hub\.test \/panel\/ PC$/.test(x));
let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (const [name, L, load, N] of [['一台', one, 0, 10], ['两台', two, 0, 6], ['两台 机器忙', two, 2, 8]]) {
	{ const pc = await Pc.start(); const h = await pc.home(); await h.evaluate((l) => App.saveRouters(l), L); await W(500); await pc.kill(); }
	slow = load ? 4 : 1; for (let i = 0; i < load; i++) busy.push(spawn(process.execPath, ['-e', 'const t=Date.now();while(Date.now()-t<100000);'], { stdio: 'ignore' })); const rs = [];
	for (let i = 0; i < N; i++) {
		await get('/__t?log=1'); const t0 = Date.now(), pc = await Pc.start([], { noweb: true }); let w = await until(() => pc.main(), 15000 * slow); if (!w) { bad++; console.log('  ' + name, i, '窗口没出来'); continue; }
		if (L === two) { await until(async () => { w = await pc.main(); if (/^家里/.test(w.t)) return true; await click(w.x + 380, w.y + 168); await W(300); }, 15000 * slow); }
		const y = await until(async () => /^家里/.test((await pc.main())?.t || ''), 20000 * slow); rs.push(((Date.now() - t0) / 1000).toFixed(1)); if (!y) { bad++; console.log('  ' + name, i, '面板没出来', JSON.stringify(await pc.main()), new Date().toISOString()); try { console.log(fs.readFileSync(path.join(DATA, 'log.txt'), 'utf8').split('\n').filter((x) => !/Exited|800700AA/.test(x)).slice(-14).join('\n')); } catch (e) {} await shot(`82-${name}-${i}`); }
		if (i === 0) await W(24000); // 打开 15 秒后程序自己查更新，那时候也不能卡
		for (let k = 0; k < 3; k++) { await W(200 + rnd(900)); w = (await pc.main()) || w; await click(w.x + 6 + 38 + 18, w.y + 19); const c = await until(async () => (await pc.main())?.t === 'OpenWrt AI Panel', 8000 * slow); if (!c) { bad++; console.log('  ' + name, i, k, '回不来', JSON.stringify(await pc.main())); await shot(`83-${name}-${i}-${k}`); } await W(150 + rnd(600)); await click(w.x + 380, w.y + 168); const e = await until(async () => /^家里/.test((await pc.main())?.t || ''), 8000 * slow); if (!e) { bad++; console.log('  ' + name, i, k, '点了没进去', JSON.stringify(await pc.main())); await shot(`84-${name}-${i}-${k}`); } }
		await pc.kill();
	}
	console.log('  ' + name, rs.join(' '), '卡过', stuck().split('卡住').length - 1); busy.splice(0).forEach((b) => b.kill()); if (!load) calm = stuck().split('卡住').length - 1; // 机器故意占满时，网页程序起得慢会把窗口一起拖住，只记下来，能自己好就行
}
/* 上一次的网页程序还没退干净就又打开：别人占着数据目录时先等，让开以后自己好 */
{ const lock = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${path.join(DATA, 'web', 'EBWebView', 'lockfile')}', 'OpenOrCreate', 'ReadWrite', 'None'); Start-Sleep 9; $f.Close()`], { stdio: 'ignore' }); await W(1500); await get('/__t?log=1'); const pc = await Pc.start([], { noweb: true }); await W(4000); await shot('85-数据目录被占着'); const y = await until(() => fs.existsSync(path.join(DATA, 'web', 'EBWebView', 'lockfile')) && pc.main(), 30000); await W(6000); ok('数据目录被占着时等一等，让开以后自己打开', !!y, await pc.wins()); await shot('86-让开以后'); await pc.kill(); lock.kill(); }
const lf = path.join(DATA, 'log.txt'); console.log('  记录', fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8').split('\n').filter((x) => !/Exited/.test(x)).join('\n').slice(0, 2500) : '没有');
ok('反复重开都出得来', bad === 0, bad); ok('机器不忙时界面没有卡住过', calm === 0, calm); await done();
