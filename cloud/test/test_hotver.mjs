// 第 42 项：补丁写成版本号最后一位（7.1.1 的第 1 个 = 7.1.2），四份换算（官网、后台、面板、路由器）结果一样；倒着换算能还原；7.1.1 以后正式版最后一位只能是 0
// 用法：cd cloud; node test/test_hotver.mjs（有 UCODE 环境变量才测路由器那份）
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { hotVer, hotOne, hotNew, hotOf, hotIn } from '../hotver.js';
import { fixVer, verTxt } from '../compat.js';
let pass = 0, bad = 0; const ok = (n, c, x) => { if (c) pass++; else { bad++; console.log('✗', n, x === undefined ? '' : x); } };
const R = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const T = [['7.1.1', 0, '7.1.1'], ['7.1.1', 1, '7.1.1'], ['7.1.1', 2, '7.1.1'], ['7.1.1', 3, '7.1.1'], ['7.1.1', 4, '7.1.2'], ['7.1.1', 5, '7.1.3'], ['7.1.1', 12, '7.1.10'], ['7.2.0', 1, '7.2.1'], ['7.2.0', 12, '7.2.12'], ['7.10.0', 3, '7.10.3'], ['8.0.0', 1, '8.0.1'], ['10.0.0', 1, '10.0.1'],
	['6.4.0', 0, '6.4.0'], ['6.4.0', 4, '6.4.0 V4'], ['6.0.2', 10, '6.0.2 V10'], ['7.0.0', 1, '7.0.0 V1'], ['7.1.0', 1, '7.1.0 V1'], ['5.3.1', 1, '5.3.1 V1']];
for (const [b, n, w] of T) ok('官网 ' + b + ' + ' + n, hotVer(b, n) === w, hotVer(b, n));
ok('带 v、空的、不是数字的', hotVer('v7.1.1', 4) === '7.1.2' && hotVer('', 0) === '' && hotVer('7.1.1', undefined) === '7.1.1' && hotVer('7.1.1', -1) === '7.1.1');
ok('单独说一个', hotOne('6.4.0', 4) === 'V4' && hotOne('6.4.0', 0) === 'V0' && hotOne('7.1.1', 4) === 'v7.1.2' && hotOne('7.1.1', 0) === 'v7.1.1 正式版' && hotOne('7.1.1', 3) === 'v7.1.1 补丁 3' && hotOne('7.2.0', 1) === 'v7.2.1');
// 倒着换算：每个都还原
for (const [b, n, w] of T) { const o = hotOf(w); ok('倒回来 ' + w, o && o.ver === b && o.hot === (n <= hotIn(b) ? 0 : n), o); } // 打进安装包的那几个都写 7.1.1，倒回来就是正式版
ok('v7.1.2、6.4.0-4、6.4.0 v4', hotOf('v7.1.2').hot === 4 && hotOf('7.1.1').hot === 0 && hotOf('7.2.1').hot === 1 && hotOf('6.4.0-4').hot === 4 && hotOf('6.4.0 v4').hot === 4 && hotOf('7.1.1 V1').ver === '7.1.1' && hotOf('7.1.1 V1').hot === 1);
ok('认不出的是 null', [null, '', 'abc', '7.1', '7.1.1.1', '7.1.1 V'].every((x) => hotOf(x) === null));
ok('后台标修好写 7.1.2', fixVer('7.1.2').ver === '7.1.1' && fixVer('7.1.2').hot === 4 && verTxt('7.1.1', 4) === 'v7.1.2' && verTxt('7.1.1', 3) === 'v7.1.1' && verTxt('6.0.2', 4) === 'v6.0.2 V4' && verTxt('7.2.0') === 'v7.2.0');
// 后台那份
{
	const m = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(R('cloud/admin/src/utils/hotver.ts'))).toString('base64'));
	for (const [b, n] of T) ok('后台跟官网一样 ' + b + ' + ' + n, m.hotVer(b, n) === hotVer(b, n) && m.hotOne(b, n) === hotOne(b, n) && m.hotNew(b) === hotNew(b));
	ok('退回的选项', JSON.stringify(m.pinChips('7.1.1', [5, 4, 3, 2, 1, 0])) === JSON.stringify([{ label: 'v7.1.3', value: '7.1.3' }, { label: 'v7.1.2', value: '7.1.2' }, { label: 'v7.1.1 正式版', value: '7.1.1' }]) && JSON.stringify(m.pinChips('7.2.0', [1, 0])) === JSON.stringify([{ label: 'v7.2.1', value: '7.2.1' }, { label: 'v7.2.0 正式版', value: '7.2.0' }]) && JSON.stringify(m.pinChips('6.4.0', [1, 0])) === JSON.stringify([{ label: 'V1', value: '1' }, { label: 'V0 正式版原样', value: '0' }]), m.pinChips('7.1.1', [2, 1, 0]));
	ok('输入的认成第几个', m.pinN('7.1.1', '7.1.3') === 5 && m.pinN('7.1.1', 'v7.1.1') === 3 && m.pinN('7.2.0', '7.2.1') === 1 && m.pinN('6.4.0', '3') === 3 && m.pinN('6.4.0', 'V3') === 3);
	ok('别的版本、只写数字的不认', m.pinN('7.1.1', '7.2.1') === -1 && m.pinN('7.1.1', '2') === -1 && m.pinN('7.1.1', '7.1.0') === -1 && m.pinN('6.4.0', '6.4.1') === -1 && m.pinN('7.1.1', '') === -1);
}
// 面板那份
{
	const s = R('src/panel/39-system.js'), a = s.indexOf('const hotSeg'), z = s.indexOf('\n', s.indexOf('const pverText'));
	const p = new Function(s.slice(a, z) + '\nreturn { hotVer, hotOne, hotNew, pverText, curVer };')();
	for (const [b, n] of T) ok('面板跟官网一样 ' + b + ' + ' + n, p.hotVer(b, n) === hotVer(b, n) && p.hotNew(b) === hotNew(b) && (!n || n <= hotIn(b) || p.hotOne(b, n) === hotOne(b, n)));
	ok('我的主页的版本', p.pverText('7.1.1-h4') === 'v7.1.2' && p.pverText('7.1.1-h3') === 'v7.1.1' && p.pverText('6.2.0-h4') === 'v6.2.0 V4' && p.pverText('7.1.1') === 'v7.1.1' && p.pverText('') === '—' && p.pverText('dev') === 'dev');
	ok('当前版本：7.1.1 起算上补丁，更早的只写正式版', p.curVer({ cur: '7.1.1', hot: 4 }, '旧版') === 'v7.1.2' && p.curVer({ cur: '7.1.1', hot: 2 }, '旧版') === 'v7.1.1' && p.curVer({ cur: '6.4.0', hot: 4 }, '旧版') === 'v6.4.0' && p.curVer({}, '旧版') === '旧版');
}
// 路由器那份
if (process.env.UCODE) {
	const s = R('src/lib/lib.uc'), a = s.indexOf('function hot_ver'), f = '/tmp/hotver_t.uc';
	fs.writeFileSync(f, s.slice(a, s.indexOf('\n}\n', a) + 3) + 'for (let x in ' + JSON.stringify(T) + ') print(hot_ver(x[0], x[1]), "\\n");');
	const o = execSync('env ' + process.env.UCODE + ' ' + f, { shell: '/bin/bash' }).toString().trim().split('\n');
	T.forEach(([b, n, w], i) => ok('路由器跟官网一样 ' + b + ' + ' + n, o[i] === w, o[i]));
} else console.log('（没设 UCODE，路由器那份没测）');
// 发版核对
const chk = (v) => { try { execSync('sh tools/ver-ok.sh ' + v, { cwd: new URL('../../', import.meta.url).pathname, stdio: 'pipe' }); return true; } catch (e) { return false; } };
ok('能发：7.1.1、7.2.0、8.0.0、6.4.0', ['7.1.1', 'v7.2.0', '8.0.0', '6.4.0', '7.10.0'].every(chk));
ok('不能发：7.1.2、7.2.1、8.0.1', !['7.1.2', 'v7.2.1', '8.0.1', 'x'].some(chk));
for (const f of ['release', 'app-release']) ok(f + '.yml 发之前核对', R('.github/workflows/' + f + '.yml').includes('tools/ver-ok.sh'));
console.log(`${pass} 过，${bad} 没过`); process.exit(bad ? 1 : 0);
