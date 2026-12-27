// 反复重开程序、一打开就进面板，机器忙的时候也试：看会不会卡住、网页出不来。node win/t8.mjs
import { Pc, W, win, ok, until, click, shot, tidy, wipe, stuck, done, DATA } from './kit.mjs'; import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path';
await win('res', 1440, 900); tidy(); await wipe(); await win('anim', 1); const one = JSON.stringify([{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: 1 }]), two = JSON.stringify([{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: 2 }, { url: 'https://w4t8n2hc.hub.test/panel/', name: '公司', at: 1 }]);
let bad = 0; const busy = []; const rs = [], N = 12;
for (const [name, L, load] of [['一台', one, 0], ['两台', two, 0], ['一台 机器忙', one, 4], ['两台 机器忙', two, 4]]) {
	for (let i = 0; i < load; i++) busy.push(spawn(process.execPath, ['-e', 'const t=Date.now();while(Date.now()-t<240000);'], { stdio: 'ignore' }));
	{ const pc = await Pc.start(); const h = await pc.home(); await h.evaluate((l) => App.saveRouters(l), L); await W(500); await pc.kill(); }
	for (let i = 0; i < N; i++) {
		const t0 = Date.now(), pc = await Pc.start(); let h; if (L === two) { h = await pc.home(); const b = await h.locator('[data-i]').first().boundingBox(), w = await pc.main(); await click(w.x + b.x + 120, w.y + 38 + b.y + 25); }
		const s = await until(() => pc.pages().find((p) => /k7m3p9xa/.test(p.url())), 20000), seen = s && await until(() => s.evaluate(() => document.body.innerText.length > 5), 10000); rs.push(((Date.now() - t0) / 1000).toFixed(1));
		if (!seen) { bad++; console.log('  ' + name, i, '面板没出来', pc.pages().map((p) => p.url()).join(' '), JSON.stringify(await pc.main())); await shot(`82-${name}-${i}`); }
		await W(300 + (i * 131) % 900); const w = await pc.main(); await click(w.x + 6 + 38 + 18, w.y + 19); const c = await until(async () => (await pc.main())?.t === 'OpenWrt AI Panel', 8000); if (!c) { bad++; console.log('  ' + name, i, '回不来', JSON.stringify(await pc.main())); await shot(`83-${name}-${i}`); } await W(300); await pc.kill();
	}
	console.log('  ' + name, rs.splice(0).join(' '), '卡过', stuck().split('卡住').length - 1); busy.splice(0).forEach((b) => b.kill());
}
const lf = path.join(DATA, 'log.txt'); console.log('  记录', fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8').slice(0, 2500) : '没有');
ok('反复重开 ' + 4 * N + ' 次都出得来', bad === 0, bad); ok('界面没有卡住过', stuck() === ''); await done();
