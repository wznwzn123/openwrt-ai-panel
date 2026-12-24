// 6.7 第 16 项：订阅更新失败、节点变少的提醒（src/bin/cmcp-guard 第 6 段）。日志照各插件真的脚本写的样子造
// UCODE="ucode 命令（含 -L 参数）" node test/test_guard_sub.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const mk = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
let E, T, BIN, R, NOTES, sec = 0;
const box = () => {
	E = mk('cmcps-'); T = mk('cmcpst-'); BIN = mk('cmcpsb-'); R = mk('cmcpsr-'); NOTES = T + '/notes'; sec = 0;
	fs.writeFileSync(BIN + '/cmcp-notify', `#!/bin/sh\nprintf '%s\\n' "$1|$2|$3|$4|$5" >> ${NOTES}\n`, { mode: 0o755 }); for (const x of ['logread', 'nft', 'ubus', 'df']) fs.writeFileSync(BIN + '/' + x, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
	fs.writeFileSync(BIN + '/uci', '#!/bin/sh\ncase "$3" in nikki.abc123.name) echo 我的机场;; esac\n', { mode: 0o755 });
	for (const d of ['/proc', '/tmp/log', '/var/log/nikki', '/var/run/homeproxy', '/etc/openclash/config', '/etc/nikki/subscriptions']) fs.mkdirSync(R + d, { recursive: true });
};
const run = () => { const r = spawnSync('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-guard'))], { env: { ...process.env, CMCP_GUARD_ETC: E, CMCP_GUARD_TMP: T, CMCP_TEST_PATH: BIN, CMCP_GUARD_ROOT: R, CMCP_GUARD_SYSUP: T + '/no' }, encoding: 'utf8' }); if (r.stdout || r.stderr || r.status) ok('没有报错', false, r.stdout + r.stderr); };
const notes = () => { let t = ''; try { t = fs.readFileSync(NOTES, 'utf8'); fs.rmSync(NOTES); } catch (e) {} return t; };
const ts = () => { const d = new Date(Date.UTC(2026, 11, 25, 3, 0, sec += 3)); return d.toISOString().slice(0, 19).replace('T', ' '); };
const add = (f, ...l) => fs.appendFileSync(R + f, l.map((x) => (typeof x === 'function' ? x(ts()) : ts() + ' ' + x) + '\n').join('')), W = () => JSON.parse(fs.readFileSync(E + '/subwatch.json', 'utf8'));
const yaml = (n, o = {}) => (o.pp ? 'proxy-providers:\n  a:\n    type: http\n' : '') + 'port: 7890\nproxies:\n' + Array.from({ length: n }, (_, i) => (o.block ? `${o.ind ?? '  '}- name: 节点 ${i}\n${o.ind ?? '  '}  type: vless\n${o.ind ?? '  '}  alpn:\n${o.ind ?? '  '}    - h2\n${o.ind ?? '  '}    - http/1.1\n` : `  - {name: 节点 ${i}, type: ss}\n`)).join('') + 'proxy-groups:\n  - name: A\n    proxies:\n      - 节点 1\n      - 节点 2\nrules:\n  - MATCH,A\n';
const OC = '/tmp/openclash.log', cfg = (n, t) => fs.writeFileSync(R + `/etc/openclash/config/${n}.yaml`, t);
const bad = (n) => [`[Tip] Config File【${n}】Downloading User-Agent【clash-verge】...`, `[Error] Config File【${n}】Subscribed Failed, Trying to Download Without Agent...`, `[Error] 【${n}】Update Error, Please Try Again Later...`], good = (n) => [`[Info] Config File【${n}】Are Updates, Start Replacing...`, `[Info] Config File【${n}】Update Successful!`], same = (n) => [`[Info] Config File【${n}】No Change, Do Nothing!`];

/* ---- OpenClash ---- */
box(); run(); ok('没装代理插件：什么都不做', notes() === '');
box(); add(OC, ...bad('机场'), ...bad('机场')); run(); ok('第一次装上：以前的失败不推', notes() === '', W());
add(OC, ...bad('机场')); run(); ok('失败 1 次：不推', notes() === ''); run(); ok('日志没变：不重复算', W()['openclash:机场'].f === 1, W());
add(OC, ...bad('机场')); run(); let n = notes(); ok('连续 2 次：推一条，写清楚', n === 'warn|subfail|订阅「机场」更新失败|连续失败 2 次\n节点仍为上次更新的版本|subfail-openclash\n', n);
add(OC, ...bad('机场')); run(); ok('一天只推一次', notes() === ''); { const w = W(); w['openclash:机场'].w -= 90000; fs.writeFileSync(E + '/subwatch.json', JSON.stringify(w)); } add(OC, ...bad('机场')); run(); ok('过了一天还失败：再推一次', /连续失败 4 次/.test(notes()));
cfg('机场', yaml(40)); add(OC, ...good('机场')); run(); ok('成功了：清零，记下节点数', notes() === '' && !W()['openclash:机场'].f && W()['openclash:机场'].n === 40, W()); add(OC, ...bad('机场')); run(); add(OC, ...same('机场')); run(); add(OC, ...bad('机场')); run(); ok('中间成功过：不算连续', notes() === '');
cfg('机场', yaml(25)); add(OC, ...good('机场')); run(); ok('节点少了一点（40 → 25）：不推', notes() === '' && W()['openclash:机场'].n === 25); cfg('机场', yaml(12)); add(OC, ...good('机场')); run(); n = notes(); ok('少了一半以上：马上推，写前后几个', n === 'warn|subfail|订阅「机场」节点减少|更新前 25 个\n更新后 12 个|subfail-openclash\n', n);
cfg('机场', yaml(0).replace('proxies:\n', 'proxies: []\n')); add(OC, ...good('机场')); run(); ok('一个节点都没有：推', /订阅「机场」没有节点\|更新前 12 个\n更新后 0 个/.test(notes()));
cfg('多行', yaml(9, { block: 1 })); add(OC, ...good('多行')); run(); ok('多行写法、里面还有小列表：数得对', W()['openclash:多行'].n === 9, W()); cfg('顶格', yaml(7, { block: 1, ind: '' })); add(OC, ...good('顶格')); run(); ok('顶格写的也数得对', W()['openclash:顶格'].n === 7, W()['openclash:顶格']);
cfg('远程', 'proxy-providers:\n  a:\n    type: http\nproxies:\nproxy-groups:\n  - name: A\n'); add(OC, ...good('远程')); run(); ok('节点在 proxy-providers 里：不数，不误报', !(W()['openclash:远程'] || {}).n && notes() === '', W());
add(OC, ...bad('甲 [x] $(touch ' + T + '/pwn)'), ...bad('甲 [x] $(touch ' + T + '/pwn)')); run(); n = notes(); ok('名字里带命令：当字，不执行', /甲 \[x\] \$\(touch/.test(n) && !fs.existsSync(T + '/pwn'), n);
add(OC, ...bad('乙')); run(); add(OC, ...bad('丙')); run(); ok('两个订阅分开算', notes() === '');
/* 日志被截短、重启 */
{ const all = fs.readFileSync(R + OC, 'utf8').split('\n').slice(-4).join('\n'); fs.writeFileSync(R + OC, all); run(); ok('日志被插件截短，留下的旧行不再算一次', notes() === '' && W()['openclash:丙'].f === 1, W()['openclash:丙']); add(OC, ...bad('丙')); run(); ok('截短以后新的照样算', /订阅「丙」更新失败/.test(notes())); }
fs.rmSync(T + '/cmcp_guard.json'); fs.writeFileSync(R + OC, ''); add(OC, ...bad('乙')); run(); ok('重启过：次数接着算', /订阅「乙」更新失败\|连续失败 2 次/.test(notes()), W()['openclash:乙']);
/* 面板里点的、关掉 */
fs.writeFileSync(T + '/cmcp_submanual', ''); add(OC, ...bad('丁'), ...bad('丁')); run(); ok('从面板点的更新失败：不推', notes() === '' && !(W()['openclash:丁'] || {}).f); fs.rmSync(T + '/cmcp_submanual');
fs.writeFileSync(E + '/off.subfail', ''); add(OC, ...bad('戊'), ...bad('戊')); run(); ok('关掉以后不推', notes() === ''); fs.rmSync(E + '/off.subfail');
/* ---- Nikki ---- */
box(); run(); const NK = '/var/log/nikki/app.log', nk = (t) => (d) => `[${d}] [Profile] ${t}`;
fs.writeFileSync(R + NK, ''); run(); add(NK, nk('Update subscription: abc123.'), nk('Download subscription.'), nk('Subscription download failed.'), nk('Subscription update failed.')); run(); ok('Nikki 失败 1 次不推', notes() === ''); add(NK, nk('Update subscription: abc123.')); run(); add(NK, nk('Subscription update failed.')); run(); n = notes(); ok('Nikki 连续 2 次：推，用设置里的名字（开始和结果隔了一分钟也对得上）', /订阅「我的机场」更新失败\|连续失败 2 次/.test(n) && /subfail-nikki/.test(n), n);
fs.writeFileSync(R + '/etc/nikki/subscriptions/abc123.yaml', yaml(30)); add(NK, nk('Update subscription: abc123.'), nk('Subscription update successful.')); run(); fs.writeFileSync(R + '/etc/nikki/subscriptions/abc123.yaml', yaml(5)); add(NK, nk('Update subscription: abc123.'), nk('Subscription update successful.')); run(); ok('Nikki 节点减少', /订阅「我的机场」节点减少\|更新前 30 个\n更新后 5 个/.test(notes()));
/* ---- PassWall、PassWall 2 ---- */
for (const [px, f, zh] of [['passwall', '/tmp/log/passwall.log', 1], ['passwall2', '/tmp/log/passwall2.log', 1], ['passwall2', '/tmp/log/passwall2.log', 0]]) {
	box(); run(); fs.writeFileSync(R + f, ''); run(); const c = px === 'passwall2' ? '，' : '', B = (x) => (zh ? `【${x}】订阅失败，可能是订阅地址无效，或是网络问题，请诊断！[404]` : `[${x}] Subscription failed. This could be due to an invalid subscription address or a network issue. Please diagnose the problem! [404]`), G = (x, k) => (zh ? `成功解析【${x}】节点${c}数量：${k}` : `Successfully resolved the [${x}] node, number: ${k}`), N = (x) => (zh ? `订阅:【${x}】没有变化，无需更新。` : `Subscription: [${x}] No changes, no update required.`);
	const T1 = px + (zh ? '' : '（英文日志）'); add(f, zh ? '正在订阅:【A】https://a.example/sub?token=SECRET' : 'Start subscribing: 【A】https://a.example/sub?token=SECRET', B('A')); run(); add(f, B('A')); run(); n = notes(); ok(T1 + '：连续 2 次失败', /订阅「A」更新失败\|连续失败 2 次/.test(n) && !/SECRET/.test(n), n);
	add(f, G('A', 50)); run(); add(f, N('A')); run(); add(f, G('A', 10)); run(); n = notes(); ok(T1 + '：节点减少', /订阅「A」节点减少\|更新前 50 个\n更新后 10 个/.test(n), n); if (zh) { add(f, '获取到的【B】订阅内容为空，可能是订阅地址无效，或是网络问题，请诊断！'); run(); add(f, '获取到的【B】订阅内容为空，可能是订阅地址无效，或是网络问题，请诊断！'); run(); ok(T1 + '：内容是空的也算失败', /订阅「B」更新失败/.test(notes())); }
}
/* ---- SSR Plus+、HomeProxy ---- */
{ box(); run(); const f = '/var/log/ssrplus.log'; fs.writeFileSync(R + f, ''); run(); add(f, '更新失败，没有可用的节点信息'); run(); add(f, '更新失败，没有可用的节点信息'); run(); ok('SSR Plus+：连续 2 次失败', /订阅「SSR Plus\+」更新失败/.test(notes())); add(f, '成功解析节点数量: 20', '成功解析节点数量: 10', '订阅更新成功'); run(); add(f, '订阅未变化，无需更新节点信息。'); run(); add(f, '成功解析节点数量: 6', '订阅更新成功'); run(); ok('SSR Plus+：几个订阅的节点加起来比', /更新前 30 个\n更新后 6 个/.test(notes())); }
{ box(); run(); const f = '/var/run/homeproxy/homeproxy.log', u = 'https://user:pw@sub.example.com:8443/api?token=SECRET'; fs.writeFileSync(R + f, ''); run(); add(f, `[SUBSCRIBE] Failed to fetch resources from ${u}.`); run(); add(f, `[SUBSCRIBE] No valid node found in https://sub.example.com/api?token=SECRET.`); run(); add(f, `[SUBSCRIBE] Failed to fetch resources from https://sub.example.com/x.`); run(); n = notes(); ok('HomeProxy：只写域名，不带地址里的密钥', /订阅「sub\.example\.com」更新失败/.test(n) && !/SECRET|pw@/.test(n), n); add(f, '[SUBSCRIBE] Successfully fetched 40 nodes of total 42 from https://sub.example.com/api?token=SECRET.'); run(); add(f, '[SUBSCRIBE] Successfully fetched 3 nodes of total 3 from https://sub.example.com/api?token=SECRET.'); run(); ok('HomeProxy：节点减少', /更新前 40 个\n更新后 3 个/.test(notes())); ok('存的文件里没有订阅地址', !/SECRET/.test(fs.readFileSync(E + '/subwatch.json', 'utf8') + fs.readFileSync(T + '/cmcp_guard.json', 'utf8'))); }
/* ---- 推送按钮 ---- */
{ const s = fs.readFileSync('worker.js', 'utf8'), a = s.indexOf("b.kind === 'subfail' ? ") + 23, b = s.indexOf("\n", a), f = new Function('b', 'return ' + s.slice(a, b)); const o = f({ tag: 'subfail-openclash' }), k = f({ tag: 'subfail-nikki' }), p = f({ tag: 'subfail-passwall' });
	ok('推送带「重新更新」「查看订阅」，去对应的页面', o.url === './?p=subs' && o.actions.map((x) => x.title).join() === '重新更新,查看订阅' && o.actions[0].url === './?p=subs&ask=subup' && k.actions[1].url === './?p=nksub' && p.actions.length === 1 && p.url === './?p=main', [o, k, p]); ok('手机认得这几个按钮', o.actions.every((x) => /^[a-z]{1,16}$/.test(x.action) && /^\.\/\?p=/.test(x.url))); }
const B = results.filter((x) => !x[1]); for (const x of B) console.log('✗ ' + x[0] + '：' + JSON.stringify(x[2] ?? '').slice(0, 500)); console.log(`订阅更新提醒：${results.length - B.length}/${results.length} 通过`); process.exit(B.length ? 1 : 0);
