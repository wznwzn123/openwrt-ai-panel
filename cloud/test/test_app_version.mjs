// tools/app-version.sh：App 版本和强不强制（用户 11/28 14:35：只有 6.0.1 这一次强制，后面不强制）
// 在临时 git 仓库里造几个版本跑一遍，强制的判断要跟官网判断路由器的 mustUpdate 一样
import './nonet.mjs'; // 测试默认不许连外网（#113）
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0, fail = 0;
const ok = (name, c, extra) => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? '  ' + extra : '')); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appver-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
const commit = (msg) => { git('add', '-A'); git('commit', '-q', '-m', msg); };
const run = (v) => JSON.parse(execFileSync('sh', ['tools/app-version.sh', v], { cwd: dir, encoding: 'utf8' }));

try {
	git('init', '-q');
	put('tools/app-version.sh', fs.readFileSync(path.join(ROOT, 'tools', 'app-version.sh'), 'utf8'));
	put('android/app/a.txt', '1');
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.0【必须更新】（比 v6.0.0 旧的必须更新）\n');
	commit('6.0.0'); git('tag', 'v6.0.0');

	// 6.0.1：App 没改，路由器这版强制
	put('src/x', '1');
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】（比 v6.0.1 旧的必须更新）\n');
	commit('6.0.1');
	let r = run('v6.0.1');
	ok('App 没改：沿用 App 上次改的版本 6.0.0', r.version === '6.0.0', JSON.stringify(r.version));
	ok('App 没改：用 6.0.0 那份说明，6.0.0 本身是强制的（旧 App 要更新）', r.force === true && r.body.includes('v6.0.0'));
	git('tag', 'v6.0.1');

	// 6.1.0：App 改了，说明沿用「最低版本：v6.0.1【必须更新】」→ 不强制
	put('android/app/a.txt', '2');
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】（比 v6.0.1 旧的必须更新）\n\n- 新功能\n');
	commit('6.1.0');
	r = run('v6.1.0');
	ok('App 改了：版本 = 这次发布的 6.1.0', r.version === '6.1.0');
	ok('沿用上一版的「最低版本：v6.0.1【必须更新】」不算强制', r.force === false);
	git('tag', 'v6.1.0');

	// 6.2.0：App 改了，最低版本写成这一版 → 强制
	put('android/app/a.txt', '3');
	put('tools/release-notes.md', '说明\n\n最低版本：v6.2.0【必须更新】\n');
	commit('6.2.0');
	r = run('v6.2.0');
	ok('最低版本写的就是这一版：强制', r.version === '6.2.0' && r.force === true);

	// 说明里别处另外写了【必须更新】：强制；最低版本没带【必须更新】、别处也没写：不强制
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】\n\n- 修好一个安全问题【必须更新】\n');
	r = run('v6.2.0');
	ok('别处另外写了【必须更新】：强制', r.force === true);
	put('tools/release-notes.md', '说明\n\n最低版本：v6.2.0\n\n- 新功能\n');
	r = run('v6.2.0');
	ok('没写【必须更新】：不强制', r.force === false);
	put('tools/release-notes.md', '说明\n\n最低版本:6.2.0 【必须更新】\n');
	r = run('v6.2.0');
	ok('半角冒号、不带 v、中间有空格也认得', r.force === true);
	// 用户 12/23 19:23「必须更新」改叫「强制更新」：两种写法都认
	put('tools/release-notes.md', '说明\n\n最低版本：v6.2.0【强制更新】（比 v6.2.0 旧的强制更新）\n');
	r = run('v6.2.0');
	ok('新写法【强制更新】：强制', r.force === true);
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【强制更新】\n\n- 「必须更新」改叫「强制更新」\n');
	r = run('v6.2.0');
	ok('新写法 沿用上一版的那行：不强制', r.force === false);
	// 只让 App 强制（用户 11/28 16:17：App 6.0.2 强制，路由器不强制）：「App 最低版本：v6.2.0」
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】\n\nApp 最低版本：v6.2.0\n');
	r = run('v6.2.0');
	ok('「App 最低版本」写的就是这一版：App 强制', r.version === '6.2.0' && r.force === true);
	{
		// 跟 cloud/hub.js 的 mustUpdate 同一段（hub.js 要 Workers 环境才加载得了），先核对源码里还是这么写的
		const src = fs.readFileSync(path.join(ROOT, 'cloud', 'hub.js'), 'utf8');
		ok('hub.js 的 mustUpdate 没变', src.includes("const re = /最低版本[:：]\\s*v?(\\d+(?:\\.\\d+){0,2})\\s*【(?:强制|必须)更新】/, m = re.exec(body);"));
		const mustUpdate = (body, ver) => { ver = String(ver).replace(/^v/, ''); const re = /最低版本[:：]\s*v?(\d+(?:\.\d+){0,2})\s*【(?:强制|必须)更新】/, m = re.exec(body); return !!((m && m[1] === ver) || body.replace(re, '').match(/【(?:强制|必须)更新】/)); };
		ok('同一份说明路由器不强制（mustUpdate 不认「App 最低版本」那行）', mustUpdate(r.body, 'v6.2.0') === false && mustUpdate(r.body, 'v6.0.0') === false);
	}
	// 路由器强制、App 不强制（用户 12/23：6.4.0）：「App 最低版本」写的是旧版本，App 只看这一行
	put('tools/release-notes.md', '说明\n\n最低版本：v6.2.0【强制更新】\n\nApp 最低版本：v6.0.2\n');
	r = run('v6.2.0');
	ok('路由器这一版强制，App 最低版本是旧的：App 不强制', r.version === '6.2.0' && r.force === false);
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】\n\nApp 最低版本：v6.1.0\n');
	r = run('v6.2.0');
	ok('「App 最低版本」写的是旧版本：不强制', r.force === false);

	// 跟仓库里现在的更新说明对一遍：写了「App 最低版本：x.y.z」的就是 x.y.z 这一版 App 强制（6.0.2 这一次，用户 11/28 16:17）；
	// 下一版照抄这份不改那行：App 不强制（用户 14:35「后面不强制」）
	const cur = fs.readFileSync(path.join(ROOT, 'tools', 'release-notes.md'), 'utf8');
	const am = (/App 最低版本[:：]\s*v?(\d+\.\d+\.\d+)/.exec(cur) || [])[1];
	put('tools/release-notes.md', cur);
	put('android/app/a.txt', '4');
	commit('cur');
	if (am) {
		r = run('v' + am);
		ok('现在的 release-notes.md：App ' + am + ' 这一版强制', r.version === am && r.force === true, JSON.stringify({ v: r.version, f: r.force }));
		const mu = (body, ver) => { ver = String(ver).replace(/^v/, ''); const re = /最低版本[:：]\s*v?(\d+(?:\.\d+){0,2})\s*【(?:强制|必须)更新】/, m = re.exec(body); return !!((m && m[1] === ver) || body.replace(re, '').match(/【(?:强制|必须)更新】/)); };
		// 路由器最低版本那行：写的是哪一版就是那一版强制（6.2.0 这次强制，用户 12/02 23:38）；「App 最低版本」那行不会让路由器强制
		const rv = (/(?:^|\n)最低版本[:：]\s*v?(\d+\.\d+\.\d+)\s*【(?:强制|必须)更新】/.exec(cur) || [])[1];
		ok('现在的 release-notes.md：路由器只有最低版本那一版（' + rv + '）强制，App ' + am + ' 那行不让路由器强制', !!rv && mu(cur, 'v' + rv) === true && mu(cur, 'v' + am) === false, rv);
	}
	const nx = (am || '6.0.2').replace(/\d+$/, (d) => String(+d + 1));
	r = run('v' + nx);
	ok('现在的 release-notes.md 照抄到下一版（' + nx + '）：App 不强制', r.version === nx && r.force === false, JSON.stringify({ v: r.version, f: r.force }));

	// 只发 App（用户 12/01 22:2x）：App 改了以后先单独发 app-v6.3.1，路由器 6.3.0 不变；之后发路由器 6.3.2 时 App 没再改
	git('tag', 'v6.3.0');
	put('android/app/a.txt', '5');
	put('tools/app-notes.md', '只更新安卓 App\n\n## 这个版本的更新\n\n- App 的修复\n');
	put('tools/release-notes.md', '说明\n\n最低版本：v6.0.1【必须更新】\n\nApp 最低版本：v6.3.2\n');
	commit('app 6.3.1'); git('tag', 'app-v6.3.1');
	put('src/x', '2'); commit('6.3.2');
	r = run('v6.3.2');
	ok('[只发 App] 之后发路由器、App 没再改：App 版本沿用单独发的 6.3.1', r.version === '6.3.1', JSON.stringify(r.version));
	ok('[只发 App] 说明用 app-notes.md、不强制（release-notes 里别的行不算）', r.force === false && r.body.includes('App 的修复') && !r.body.includes('App 最低版本'), JSON.stringify(r));
	git('tag', 'v6.3.2');
	put('android/app/a.txt', '6'); put('tools/release-notes.md', '说明\n\n- 又改了 App\n'); commit('6.3.3');
	r = run('v6.3.3');
	ok('[只发 App] 单独发过以后 App 又改了、跟路由器一起发：App 版本 = 这次的 6.3.3', r.version === '6.3.3' && /又改了 App/.test(r.body), JSON.stringify(r.version));
} finally {
	fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`\n通过 ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
