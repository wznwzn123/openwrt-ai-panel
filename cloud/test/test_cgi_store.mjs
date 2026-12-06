// 6.0 第 19 项（路由器）：软件中心——自动识别所有软件源（固件自带、第三方、iStore），标出来源；默认列插件，能搜；标出已装、可更新；
// 装之前算空间（连没装的依赖）；后台跑，同时只跑一个；系统组件不在这里更新；子账号不能装（opkg / apk）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_store.mjs
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import zlib from 'zlib';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpst-')), R = E + '/root', SD = E + '/store', RUN = E + '/run.log';
const TOKEN = 'tok' + 'a'.repeat(30);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: 'k'.repeat(40) }));
const mk = (f, s) => { fs.mkdirSync(path.dirname(R + f), { recursive: true }); fs.writeFileSync(R + f, s); };
// 真的路由器上 opkg 把软件源列表压缩着存（用户 11/27 的 Kwrt：软件中心一个都不显示）：固件自带的两个用压缩的，第三方那个用不压缩的，两种都要认
const mkgz = (f, s) => mk(f, zlib.gzipSync(Buffer.from(s)));
mk('/usr/lib/opkg/status', [
	'Package: base-files\nVersion: 1554\nStatus: install user installed\nInstalled-Time: 1700000000',
	'Package: luci-app-ddns\nVersion: 2.8-r1\nStatus: install user installed\nInstalled-Time: 1700000000',
	'Package: dnsmasq-full\nVersion: 2.89-1\nStatus: install user installed\nInstalled-Time: 1700000000',
].join('\n\n') + '\n');
mk('/etc/opkg/distfeeds.conf', 'src/gz openwrt_core https://downloads.openwrt.org/releases/23.05.3/targets/x/packages\nsrc/gz openwrt_luci https://downloads.openwrt.org/releases/23.05.3/packages/x/luci\n# src/gz old https://x\n');
mk('/etc/opkg/customfeeds.conf', 'src/gz kenzo https://op.dllkids.xyz/packages\n');
mkgz('/var/opkg-lists/openwrt_luci', [
	'Package: luci-app-wol\nVersion: 1.0-r1\nDepends: libc, etherwake\nSize: 10240\nInstalled-Size: 30720\nDescription: Wake on LAN',
	'Package: luci-app-ddns\nVersion: 2.9-r1\nSize: 20480\nDescription: Dynamic DNS',
	'Package: luci-app-adblock\nVersion: 4.1-r1\nDepends: adblock\nSize: 30000\nInstalled-Size: 9000000\nDescription: AdBlock',
	'Package: luci-i18n-wol-zh-cn\nVersion: 1\nSize: 1000',
].join('\n\n') + '\n');
mkgz('/var/opkg-lists/openwrt_core', [
	'Package: etherwake\nVersion: 1.09-r1\nSize: 8000\nInstalled-Size: 20480\nDescription: Send WoL packets',
	'Package: adblock\nVersion: 4.1\nSize: 50000\nInstalled-Size: 9000000\nDescription: blocker',
	'Package: dnsmasq-full\nVersion: 2.90-1\nSize: 200000\nDescription: dns',
	'Package: base-files\nVersion: 1600\nSize: 1000\nDescription: base',
].join('\n\n') + '\n');
mk('/var/opkg-lists/kenzo', 'Package: luci-app-evil\nVersion: 1\nSize: 1\nDescription: from a custom feed\n');
const cgi = (method, params, xenv = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' });
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: E + '/config.json', PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_APPS_ROOT: R, CMCP_APPS_PM: 'opkg', CMCP_STORE_DIR: SD, CMCP_STORE_RUN: RUN, CMCP_STORE_FREE: '20480', ...xenv } });
	let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const ran = () => (fs.existsSync(RUN) ? fs.readFileSync(RUN, 'utf8').trim() : '');
const finish = (rc) => fs.writeFileSync(SD + '/rc', String(rc));

let r = await cgi('store_list');
let L = r.result?.list || [];
ok('默认列插件（不列语言包）：固件自带的三个 + 第三方软件源 kenzo 里的一个', L.map((x) => x.name).join() === 'luci-app-adblock,luci-app-ddns,luci-app-evil,luci-app-wol', JSON.stringify(L.map((x) => x.name)));
ok('标出来源：固件自带的不标，第三方的标软件源名', L.find((x) => x.name === 'luci-app-evil').src === 'kenzo' && L.find((x) => x.name === 'luci-app-wol').src === null);
ok('中文名、版本、已装、可更新', L.find((x) => x.name === 'luci-app-wol').title === '网络唤醒' && L.find((x) => x.name === 'luci-app-ddns').installed === '2.8-r1' && L.find((x) => x.name === 'luci-app-ddns').upd === true && r.result.upd === 1, JSON.stringify(L).slice(0, 300));
ok('软件源：固件自带两个 + 第三方一个（注释掉的不算）；没装 iStore；多久没更新；剩多少空间', JSON.stringify(r.result.feeds) === '[{"name":"openwrt_core","kind":"dist"},{"name":"openwrt_luci","kind":"dist"},{"name":"kenzo","kind":"custom"}]' && r.result.istore === false && typeof r.result.age === 'number' && r.result.free === 20480, JSON.stringify(r.result.feeds));
r = await cgi('store_list', { q: 'dns' });
ok('搜索：插件以外的也搜（dnsmasq-full），系统组件不标可更新', r.result.list.some((x) => x.name === 'dnsmasq-full' && x.installed && x.upd === false) && r.result.list.some((x) => x.name === 'luci-app-ddns'), JSON.stringify(r.result.list.map((x) => [x.name, x.upd])));
r = await cgi('store_list', { q: 'Wake' });
ok('搜说明里的字', r.result.list.length >= 1 && r.result.list[0].name === 'luci-app-wol');
// 安装
r = await cgi('store_install', { name: 'luci-app-nothere' });
ok('软件源里没有的：不装', /软件源里没有/.test(r.error?.message || ''), JSON.stringify(r));
r = await cgi('store_install', { name: 'luci-app-ddns' });
ok('已经装了的：不重复装', /已经装了/.test(r.error?.message || ''));
r = await cgi('store_install', { name: 'luci-app-adblock' }, { CMCP_STORE_FREE: '15000' });
ok('空间不够（连依赖 adblock 一起算）：说要多少、剩多少', /空间不够：要 17\.2 MB，剩 14\.6 MB/.test(r.error?.message || '') && !fs.existsSync(RUN), JSON.stringify(r));
r = await cgi('store_install', { name: 'a; reboot' });
ok('包名里夹命令：拒绝', /包名不对/.test(r.error?.message || ''));
r = await cgi('store_install', { name: 'luci-app-wol' });
ok('装：后台跑 opkg install，算上没装的依赖（etherwake）', r.result?.started === true && ran() === "opkg install 'luci-app-wol'" && r.result.need.n === 2 && r.result.need.kb === 50, JSON.stringify(r) + ' / ' + ran());
r = await cgi('store_state');
ok('进度：正在安装', r.result?.state?.st === 'run' && /安装「网络唤醒」/.test(r.result.state.what));
r = await cgi('store_install', { name: 'luci-app-ddns' });
r = await cgi('store_refresh');
ok('正在装的时候：不能再开一个', /正在安装「网络唤醒」，等它做完/.test(r.error?.message || ''), JSON.stringify(r));
finish(0);
r = await cgi('store_state');
ok('做完：成功', r.result?.state?.st === 'ok');
// 更新
r = await cgi('store_upgrade', { name: 'dnsmasq-full' });
ok('系统组件：不在这里更新', /系统组件：升级固件来更新/.test(r.error?.message || ''));
r = await cgi('store_upgrade', { name: 'luci-app-ddns' });
ok('更新插件：opkg upgrade', r.result?.started && ran() === "opkg upgrade 'luci-app-ddns'", ran());
finish(1);
r = await cgi('store_state');
ok('失败：状态是失败', r.result?.state?.st === 'fail');
// #136⑧（12/06）：软件源下线（Kwrt 24.10 的 dl.openwrt.ai 全是 404）、连不上：从输出认出来，写清原因（以前只给最后一行「Cannot install package」）
const why = async (log) => { fs.writeFileSync(SD + '/log', log); return (await cgi('store_state')).result?.state; };
const K = 'https://dl.openwrt.ai/releases/24.10/packages/aarch64_cortex-a53/kiddin9';
let s = await why(`Installing luci-app-ddns (2.9-r1) to root...\nDownloading ${K}/luci-app-ddns_2.9-r1_all.ipk\nHTTP error 404\nCollected errors:\n * opkg_download: Failed to download ${K}/luci-app-ddns_2.9-r1_all.ipk, wget returned 8.\n * opkg_install_pkg: Failed to download luci-app-ddns. Perhaps you need to run 'opkg update'?\n * opkg_install_cmd: Cannot install package luci-app-ddns.`);
ok('软件源返回 404：写「软件源已下线」和哪个网站', s?.st === 'fail' && s.msg === '软件源已下线（dl.openwrt.ai）', JSON.stringify(s?.msg));
s = await why(`Downloading ${K}/x.ipk\n * opkg_download: Failed to download ${K}/x.ipk, curl returned 22.\n * opkg_install_cmd: Cannot install package x.`);
ok('只有「curl returned 22」（服务器回错误没写几号）：写软件源出错、可能已下线', s?.msg === '软件源出错（dl.openwrt.ai），可能已下线', JSON.stringify(s?.msg));
s = await why(`Downloading https://downloads.openwrt.org/releases/23.05.3/packages/x/luci/Packages.gz\nUpdated list of available packages in /var/opkg-lists/openwrt_luci\nDownloading ${K}/Packages.gz\nHTTP error 404\n*** Failed to download the package list from ${K}/Packages.gz\nCollected errors:\n * opkg_download: Failed to download ${K}/Packages.gz, wget returned 8.`);
ok('更新软件源：好几个源只有一个下线，写出下线的那个', s?.msg === '软件源已下线（dl.openwrt.ai）', JSON.stringify(s?.msg));
s = await why(`Downloading https://downloads.openwrt.org/releases/23.05.3/packages/x/luci/Packages.gz\nFailed to send request: Operation not permitted\n*** Failed to download the package list from https://downloads.openwrt.org/releases/23.05.3/packages/x/luci/Packages.gz\n * opkg_download: Failed to download https://downloads.openwrt.org/releases/23.05.3/packages/x/luci/Packages.gz, wget returned 4.`);
ok('连不上（wget returned 4）：写「连不上软件源」', s?.msg === '连不上软件源（downloads.openwrt.org）', JSON.stringify(s?.msg));
s = await why(`ERROR: https://dl.openwrt.ai/packages/x/kiddin9/packages.adb: remote server returned error (try 'apk update')\nERROR: unable to select packages:\n  luci-app-wol (no such package):`);
ok('apk：服务器回错误也认得出', s?.msg === '软件源出错（dl.openwrt.ai），可能已下线', JSON.stringify(s?.msg));
s = await why(`Installing luci-app-ddns (2.9-r1) to root...\nCollected errors:\n * check_data_file_clashes: Package luci-app-ddns wants to install file /etc/config/ddns\n\tBut that file is already provided by package  * ddns-scripts\n * opkg_install_cmd: Cannot install package luci-app-ddns.`);
ok('不是软件源的问题：不乱写原因（面板照旧显示最后一行）', s?.st === 'fail' && !s.msg && /Cannot install package/.test(s.log), JSON.stringify(s?.msg));
s = await why(`ERROR: wget: exited with error 8\nWARNING: updating and opening https://mirror.sjtu.edu.cn/openwrt/releases/25.12-SNAPSHOT/packages/x86_64/base/packages.adb: unexpected end of file\nERROR: unable to select packages:\n  luci-app-wol (no such package):`);
ok('apk「exited with error 8」（12/06 OprX 上报）：认成软件源出错', s?.msg === '软件源出错（mirror.sjtu.edu.cn），可能已下线', JSON.stringify(s?.msg));
fs.rmSync(SD + '/log', { force: true });
r = await cgi('store_refresh');
ok('更新软件源：opkg update', r.result?.started && ran() === 'opkg update');
finish(0);
// iStore：自己的软件源和列表；装 iStore 的应用用 is-opkg
mk('/tmp/is-root/etc/opkg/distfeeds.conf', 'src/gz openwrt_core https://downloads.openwrt.org/releases/23.05.3/targets/x/packages\n');
mk('/tmp/is-root/etc/opkg/meta.conf', 'src/gz istore_meta https://istore.istoreos.com/repo/all/meta\n');
mkgz('/tmp/is-root/tmp/opkg-lists/istore_meta', 'Package: app-meta-ddnsto\nVersion: 1.0.0\nDepends: luci-app-ddnsto\nSize: 2000\nDescription: DDNSTO 远程控制\n\nPackage: luci-app-wol\nVersion: 9.9\nSize: 1\nDescription: dup\n');
r = await cgi('store_list', {}, { CMCP_STORE_ISTORE: '1' });
const ddnsto = (r.result?.list || []).find((x) => x.name === 'app-meta-ddnsto');
ok('装了 iStore：认出它的软件源（拷过去的系统软件源不算两遍），它的应用标「iStore」、用它的中文名', r.result?.istore === true && r.result.feeds.filter((f) => f.kind === 'istore').length === 1 && ddnsto && ddnsto.src === 'iStore' && ddnsto.title === 'DDNSTO 远程控制' && ddnsto.plugin, JSON.stringify(r.result?.feeds) + JSON.stringify(ddnsto));
ok('同一个包两边都有：用固件自带的', r.result.list.find((x) => x.name === 'luci-app-wol').ver === '1.0-r1');
r = await cgi('store_install', { name: 'app-meta-ddnsto' }, { CMCP_STORE_ISTORE: '1' });
ok('装 iStore 的应用：is-opkg install', r.result?.started && ran() === "is-opkg install 'app-meta-ddnsto'", ran());
finish(0);
r = await cgi('store_refresh', {}, { CMCP_STORE_ISTORE: '1' });
ok('更新软件源：系统的和 iStore 的都更新', r.result?.started && /opkg update; .*is-opkg update/.test(ran()), ran());
finish(0);
// apk
fs.rmSync(R + '/usr/lib/opkg', { recursive: true, force: true });
mk('/lib/apk/db/installed', 'P:luci-app-ddns\nV:2.8-r1\n\nP:base-files\nV:1600-r1\n');
mk('/etc/apk/world', 'luci-app-ddns\n');
mk('/etc/apk/repositories.d/distfeeds.list', 'https://downloads.openwrt.org/snapshots/packages/x/luci/packages.adb\n');
mk('/etc/apk/repositories.d/customfeeds.list', '# 注释\nhttps://dl.openwrt.ai/packages/x/kiddin9/packages.adb\n');
fs.writeFileSync(E + '/apklist', 'luci-app-ddns-2.9-r1 noarch {luci-app-ddns} (GPL)\nluci-app-wol-1.0-r1 noarch {luci-app-wol} (GPL)\nbase-files-1700-r1 x86 {base-files} (GPL)\n');
r = await cgi('store_list', {}, { CMCP_APPS_PM: 'apk', CMCP_STORE_APKLIST: E + '/apklist' });
ok('apk：列出插件、已装、可更新；软件源认出固件自带和第三方', r.result && r.result.pm === 'apk' && r.result.list.length === 2 && r.result.list.find((x) => x.name === 'luci-app-ddns').upd === true && JSON.stringify(r.result.feeds.map((f) => [f.name, f.kind])) === '[["kiddin9","custom"],["luci","dist"]]', JSON.stringify(r).slice(0, 400));
r = await cgi('store_install', { name: 'luci-app-wol' }, { CMCP_APPS_PM: 'apk', CMCP_STORE_APKLIST: E + '/apklist' });
ok('apk：apk add', r.result?.started && ran() === "apk add 'luci-app-wol'", ran());
finish(0);
fs.rmSync(E, { recursive: true, force: true });
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 400))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
