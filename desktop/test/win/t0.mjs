// 查问题用：第一页刚打开就点，点了有没有反应。node win/t0.mjs
import { Pc, W, win, ok, until, shot, tidy, wipe, done } from './kit.mjs';
await win('res', 1440, 900); tidy(); await wipe();
const spy = () => { window.LOG = []; const t = (n) => LOG.push(Math.round(performance.now()) + ' ' + n); ['mousedown', 'mouseup', 'click', 'blur', 'focus', 'visibilitychange', 'keydown'].forEach((k) => addEventListener(k, (e) => t(k + ' ' + (e.target && e.target.className || '') + (e.key || '')), true)); addEventListener('DOMContentLoaded', () => { t('dcl'); new MutationObserver(() => t('html=' + document.documentElement.className + ' sheet=' + (document.querySelector('.sheet') || {}).className)).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['class'] }); if (window.chrome && chrome.webview) chrome.webview.addEventListener('message', (e) => t('< ' + JSON.stringify(e.data).slice(0, 80))); }); };
const go = async (h, n) => { const t0 = Date.now(); await h.click('[data-a=set]'); const c = Date.now() - t0; await W(600); const y = await h.locator('[data-auto]').count(); ok(n + ' 点「设置」有反应', y === 1, [c, await h.evaluate(() => window.LOG).catch((e) => String(e))]); if (!y) await shot('00-' + n); };
let pc = await Pc.start(), h = await pc.home(); await until(() => h.locator('[data-a=set]').isVisible()); await go(h, '刚打开'); await h.addInitScript(spy);
for (let i = 0; i < 5; i++) { await h.reload(); await until(() => h.locator('[data-a=set]').isVisible()); await go(h, '重新载入' + i); }
await pc.kill(); for (let i = 0; i < 3; i++) { pc = await Pc.start(); h = await pc.home(); await until(() => h.locator('[data-a=set]').isVisible()); await go(h, '再打开' + i); await pc.kill(); }
await done();
