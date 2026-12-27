// 反复打开面板、回第一页、重开程序，看界面会不会卡住。node win/t7.mjs [次数]
import { Pc, W, win, ok, until, click, shot, tidy, wipe, stuck, done } from './kit.mjs';
await win('res', 1440, 900); tidy(); await wipe(); console.log('动画', await win('anim', process.env.ANIM || 1)); const N = +process.argv[2] || 25;
const L = JSON.stringify([{ url: 'https://k7m3p9xa.hub.test/panel/', name: '家里', at: Date.now() }, { url: 'https://w4t8n2hc.hub.test/panel/', name: '公司', at: 1 }]);
let bad = 0; for (let r = 0; r < 4; r++) {
	const pc = await Pc.start(); const h = await pc.home(); await h.evaluate((l) => { App.saveRouters(l); refresh(); }, L); await W(600); let w = await pc.main();
	for (let i = 0; i < N; i++) {
		const b = await h.locator('[data-i]').nth(i % 2).boundingBox(); await click(w.x + b.x + 120, w.y + 38 + b.y + 25); const t0 = Date.now(); const a = await until(async () => /^(家里|公司)/.test((await pc.main())?.t || ''), 8000); if (!a) { bad++; console.log('  第', r, i, '次点了没进去', JSON.stringify(await pc.main())); await shot('80-没进去-' + r + '-' + i); }
		await W(i % 5 === 0 ? 2500 : 250 + (i * 137) % 700); w = (await pc.main()) || w; await click(w.x + 6 + 38 + 18, w.y + 19); const c = await until(async () => (await pc.main())?.t === 'OpenWrt AI Panel', 8000); if (!c) { bad++; console.log('  第', r, i, '次回不来', JSON.stringify(await pc.main())); await shot('81-回不来-' + r + '-' + i); } await W(500);
	}
	console.log('  第', r, '轮完', stuck().split('卡住').length - 1); await pc.kill();
}
ok('反复打开 ' + 4 * N + ' 次都有反应', bad === 0, bad); ok('界面没有卡住过', stuck() === ''); await done();
