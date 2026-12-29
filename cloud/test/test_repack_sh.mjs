// tools/repack.sh：尝鲜期间的补丁打进安装包、换掉发布里的安装包（7.1.1）。假的 gh（发布存在临时目录里），不连外网。node cloud/test/test_repack_sh.mjs
import fs from 'fs'; import os from 'os'; import path from 'path'; import crypto from 'crypto'; import { spawnSync, execSync } from 'child_process'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'rpk-')), bin = path.join(T, 'bin'), W = path.join(T, 'w'); fs.mkdirSync(bin);
let pass = 0, bad = 0; const ok = (n, c, x) => { c ? pass++ : (bad++, console.log('✗', n, x === undefined ? '' : x)); };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'), w = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
fs.writeFileSync(path.join(bin, 'gh'), `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), cp = require('child_process'), S = ${JSON.stringify(path.join(T, 's'))}, a = process.argv.slice(2), sha = (f) => require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const meta = (t) => JSON.parse(fs.readFileSync(S + '/' + t + '.json')), opt = (k) => a.flatMap((x, i) => (x === k ? [a[i + 1]] : [])), die = (m) => { console.error(m); process.exit(1); };
const rel = (t) => { if (!fs.existsSync(S + '/' + t + '.json')) die('404'); return { ...meta(t), tag_name: t, assets: fs.readdirSync(S + '/' + t).map((n, i) => ({ id: t + '|' + n, name: n, state: 'uploaded', size: fs.statSync(S + '/' + t + '/' + n).size, digest: 'sha256:' + sha(S + '/' + t + '/' + n) })) }; };
if (a[0] === 'api') {
	const p = a.find((x) => x.startsWith('repos/')); let o, m;
	if ((m = /releases\\/tags\\/(.+)$/.exec(p))) o = rel(m[1]);
	else if ((m = /releases\\/assets\\/(.+)\\|(.+)$/.exec(p))) { process.stdout.write(fs.readFileSync(S + '/' + m[1] + '/' + m[2])); process.exit(0); }
	else if ((m = /git\\/refs?\\/tags\\/(.+)$/.exec(p))) { const f = S + '/tag-' + m[1]; if (a.includes('PATCH')) { if (!a.includes('force=true')) die('422'); fs.writeFileSync(f, opt('-f').find((x) => x.startsWith('sha=')).slice(4)); } o = { object: { sha: fs.readFileSync(f, 'utf8') } }; }
	const q = opt('--jq')[0]; if (!q) console.log(JSON.stringify(o)); else process.stdout.write(cp.spawnSync('jq', ['-r', q], { input: JSON.stringify(o) }).stdout);
} else if (a[1] === 'download') { const d = opt('-D')[0]; fs.mkdirSync(d, { recursive: true }); for (const p of opt('-p')) fs.copyFileSync(S + '/' + a[2] + '/' + p, d + '/' + p); }
else if (a[1] === 'upload') {
	const n = path.basename(a[3]), f = S + '/' + a[2] + '/' + n, c = S + '/upn', k = (fs.existsSync(c) ? +fs.readFileSync(c) : 0) + 1; fs.writeFileSync(c, '' + k);
	if (process.env.DIE_AT == k) { fs.rmSync(f, { force: true }); die('上传断了'); }
	if (process.env.CORRUPT === n) fs.writeFileSync(f, 'x'); else fs.copyFileSync(a[3], f);
	if (process.env.TOUCH) fs.writeFileSync(S + '/' + a[2] + '/router-panel.apk', 'changed');
}`, { mode: 0o755 });
// 一份假的代码目录：脚本用真的，程序文件是几个小文件
const KS = ['ai-lite', 'ai-full', 'noai-lite', 'noai-full', 'hosted-ai', 'hosted-noai', 'hosted', ''], bins = Array.from({ length: 9 }, (_, i) => 'cmcp-t' + i);
const tar = (src, out, what) => execSync(`tar -C ${src} -czf ${out} ${what}`);
function setup() {
	fs.rmSync(W, { recursive: true, force: true }); fs.rmSync(T + '/s', { recursive: true, force: true });
	for (const f of ['tools/repack.sh', 'tools/hot-in.sh']) { fs.mkdirSync(path.dirname(W + '/' + f), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), W + '/' + f); fs.chmodSync(W + '/' + f, 0o755); }
	w(W + '/cloud/hotver.js', "export const HOT_IN = { '7.1.1': 3 };\n");
	const p = T + '/hp'; fs.rmSync(p, { recursive: true, force: true });
	const F = { 'www-claude-mcp/panel/index.html': ['src/www/panel/index.html', 'P3'], 'www-claude-mcp/panel/index.zh': ['src/www/panel/index.zh', 'Z3'], 'www-claude-mcp/cgi-bin/mcp': ['src/www/cgi-bin/mcp', 'M3'], 'usr/share/ucode/cmcp/lib.uc': ['src/lib/lib.uc', 'L3'], 'usr/sbin/cmcp-luci-gate': ['src/etc/luci-gate', 'G'], 'usr/sbin/cmcp-uninstall': ['uninstall.sh', 'U'], 'etc/claude-mcp/remote.json': ['src/etc/remote.json', '{}'], ...Object.fromEntries(bins.map((b) => ['usr/sbin/' + b, ['src/bin/' + b, b]])) };
	for (const [a, [, c]] of Object.entries(F)) w(p + '/root/' + a, c); w(p + '/hot.json', '{"base":"7.1.1","n":3}');
	for (const [t, id, pre] of [['v7.1.1', 11, true], ['hot-7.1.1-3', 13, true]]) { fs.mkdirSync(T + '/s/' + t, { recursive: true }); w(T + '/s/' + t + '.json', JSON.stringify({ id, draft: false, prerelease: pre })); }
	w(T + '/s/tag-v7.1.1', 'oldcommit'); const h = T + '/s/hot-7.1.1-3'; tar(p, h + '/hot.tar.gz', '.'); w(h + '/SHA256SUMS', sha(h + '/hot.tar.gz') + '  hot.tar.gz\n'); w(h + '/SHA256SUMS.sig2', 's');
	const r = T + '/s/v7.1.1'; for (const k of KS) w(r + `/openwrt-claude-panel${k ? '-' + k : ''}.tar.gz`, '旧的 ' + k); for (const x of ['SHA256SUMS', 'SHA256SUMS.sig', 'SHA256SUMS.sig2', 'router-panel.apk', 'app-version.json', 'OpenWrt-AI-Panel-Setup.exe', 'pc-version.json', 'sbom.spdx.json']) w(r + '/' + x, '旧的 ' + x);
	fs.mkdirSync(W + '/dist'); for (const k of KS) { const d = T + '/pk/openwrt-claude-panel'; fs.rmSync(T + '/pk', { recursive: true, force: true }); for (const [, [g, c]] of Object.entries(F)) w(d + '/' + g, c); w(d + '/EDITION', 'PKG_VER=7.1.1\nPKG_HOT=3\n'); w(d + '/k', k); tar(T + '/pk', W + `/dist/openwrt-claude-panel${k ? '-' + k : ''}.tar.gz`, 'openwrt-claude-panel'); }
	sums();
}
const sums = () => { execSync('sha256sum *.tar.gz > SHA256SUMS', { cwd: W + '/dist' }); w(W + '/dist/SHA256SUMS.sig', 'n1'); w(W + '/dist/SHA256SUMS.sig2', 'n2'); };
const run = (a, env = {}) => { fs.rmSync(T + '/s/upn', { force: true }); const r = spawnSync('bash', [W + '/tools/repack.sh', ...a], { env: { ...process.env, PATH: bin + ':' + process.env.PATH, GH_REPO: 'x/y', GH_TOKEN: 't', GITHUB_SHA: 'newcommit', ...env } }); return { st: r.status, o: r.stdout.toString() + r.stderr }; };
const R = (f) => T + '/s/v7.1.1/' + f, same = () => fs.readdirSync(W + '/dist').every((f) => fs.existsSync(R(f)) && sha(W + '/dist/' + f) === sha(R(f))), tag = () => fs.readFileSync(T + '/s/tag-v7.1.1', 'utf8');
setup(); let r = run(['check', 'v7.1.1']); ok('能打', r.st === 0, r.o);
r = run(['same', 'v7.1.1']); ok('8 个安装包都跟第 3 个补丁一样', r.st === 0 && (r.o.match(/跟 hot-7\.1\.1-3 一样/g) || []).length === 8, r.o);
r = run(['save', 'v7.1.1', T + '/old']); ok('旧的存一份：11 个文件，不带 App 和电脑版', r.st === 0 && fs.readdirSync(T + '/old').length === 11 && fs.readFileSync(T + '/old/SHA256SUMS', 'utf8') === '旧的 SHA256SUMS', r.o);
r = run(['swap', 'v7.1.1']); ok('换好：安装包、校验值、签名都是新的，App 和电脑版没动，标签移过去', r.st === 0 && same() && fs.readFileSync(R('router-panel.apk'), 'utf8') === '旧的 router-panel.apk' && fs.readFileSync(R('OpenWrt-AI-Panel-Setup.exe'), 'utf8') === '旧的 OpenWrt-AI-Panel-Setup.exe' && tag() === 'newcommit', r.o);
r = run(['swap', 'v7.1.1']); ok('再运行一次：没事', r.st === 0 && same(), r.o);
setup(); r = run(['swap', 'v7.1.1'], { DIE_AT: 4 }); ok('换到一半断了：报错，标签没动', r.st !== 0 && !same() && tag() === 'oldcommit', r.o); r = run(['swap', 'v7.1.1']); ok('接着再运行：换完', r.st === 0 && same() && tag() === 'newcommit', r.o);
setup(); r = run(['swap', 'v7.1.1'], { CORRUPT: 'openwrt-claude-panel.tar.gz' }); ok('传上去的坏了：看得出来，标签没动', r.st === 1 && /openwrt-claude-panel\.tar\.gz 换上去以后对不上/.test(r.o) && tag() === 'oldcommit', r.o);
setup(); r = run(['swap', 'v7.1.1'], { TOUCH: '1' }); ok('别的文件变了：看得出来', r.st === 1 && /别的文件变了/.test(r.o), r.o);
setup(); fs.rmSync(W + '/dist/openwrt-claude-panel-hosted.tar.gz'); sums(); r = run(['swap', 'v7.1.1']); ok('少打一个：不换', r.st === 1 && /没打出来/.test(r.o) && fs.readFileSync(R('SHA256SUMS'), 'utf8') === '旧的 SHA256SUMS', r.o);
setup(); fs.rmSync(W + '/dist/SHA256SUMS.sig2'); r = run(['swap', 'v7.1.1']); ok('没签名：不换', r.st === 1 && fs.readFileSync(R('SHA256SUMS'), 'utf8') === '旧的 SHA256SUMS', r.o);
setup(); fs.rmSync(W + '/dist/SHA256SUMS.sig'); r = run(['swap', 'v7.1.1']); ok('少了旧密钥的签名：不换', r.st === 1 && fs.readFileSync(R('SHA256SUMS'), 'utf8') === '旧的 SHA256SUMS', r.o);
setup(); w(T + '/s/v7.1.1.json', '{"id":11,"draft":false,"prerelease":false}'); for (const a of [['check', 'v7.1.1'], ['swap', 'v7.1.1']]) { r = run(a); ok('已经是正式版：不换 ' + a[0], r.st === 1 && /不是尝鲜版/.test(r.o) && fs.readFileSync(R('SHA256SUMS'), 'utf8') === '旧的 SHA256SUMS', r.o); }
setup(); fs.rmSync(T + '/s/hot-7.1.1-3.json'); r = run(['check', 'v7.1.1']); ok('最后那个补丁没发：不打', r.st === 1, r.o);
setup(); fs.mkdirSync(T + '/s/hot-7.1.1-4'); w(T + '/s/hot-7.1.1-4.json', '{"id":14}'); r = run(['check', 'v7.1.1']); ok('又有新补丁：先停下', r.st === 1 && /第 4 个补丁/.test(r.o), r.o);
setup(); { const d = T + '/x'; fs.mkdirSync(d); execSync(`tar -C ${d} -xzf ${W}/dist/openwrt-claude-panel-ai-lite.tar.gz`); w(d + '/openwrt-claude-panel/src/www/panel/index.html', 'P2'); tar(d, W + '/dist/openwrt-claude-panel-ai-lite.tar.gz', 'openwrt-claude-panel'); } r = run(['same', 'v7.1.1']); ok('有一个安装包的面板跟补丁不一样：说是哪个', r.st === 1 && /ai-lite\.tar\.gz 里的 src\/www\/panel\/index\.html/.test(r.o), r.o);
r = run(['check', 'v7.2.0']); ok('没登记的版本：不打', r.st === 1 && /HOT_IN/.test(r.o), r.o);
fs.rmSync(T, { recursive: true, force: true }); console.log(bad ? '没过 ' + bad : '全部通过', pass + '/' + (pass + bad)); process.exit(bad ? 1 : 0);
