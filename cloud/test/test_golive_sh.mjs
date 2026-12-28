// tools/golive.sh：到点把草稿或尝鲜版变成正式版。假的 gh、curl、python3，不连外网。node cloud/test/test_golive_sh.mjs
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'glsh-')), bin = path.join(T, 'bin'); fs.mkdirSync(bin);
let pass = 0, bad = 0; const ok = (n, c, x) => { c ? pass++ : (bad++, console.log('✗', n, x === undefined ? '' : x)); };
// 假 gh：发布在 rel.json，分支在 ref，比较结果在 cmp；python3 收到的 PATCH 照做
fs.writeFileSync(path.join(bin, 'gh'), `#!/usr/bin/env node
const fs = require('fs'), T = ${JSON.stringify(T)}, a = process.argv.slice(2), q = a.indexOf('--jq'), p = a.find((x) => x.startsWith('repos/')), L = JSON.parse(fs.readFileSync(T + '/rel.json')); let o;
if (/releases\\?/.test(p)) o = L; else if (/releases\\/latest/.test(p)) o = L.find((x) => !x.draft && !x.prerelease) || {}; else if (/releases\\/(\\d+)$/.test(p)) o = L.find((x) => x.id === +/(\\d+)$/.exec(p)[1]); else if (/git\\/ref/.test(p)) o = { object: { sha: fs.readFileSync(T + '/ref', 'utf8') } }; else if (/compare/.test(p)) o = { status: (JSON.parse(fs.readFileSync(T + '/cmp', 'utf8')))[p.split('compare/')[1]] || 'diverged' };
if (q < 0) console.log(JSON.stringify(o)); else { const r = require('child_process').spawnSync('jq', ['-r', a[q + 1]], { input: JSON.stringify(o) }); process.stdout.write(r.stdout); process.exit(r.status); }`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'curl'), '#!/bin/bash\nLC_ALL=C date -u "+Date: %a, %d %b %Y %H:%M:%S GMT"\n', { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'python3'), `#!/usr/bin/env node
const fs = require('fs'), T = ${JSON.stringify(T)}, a = process.argv.slice(5); fs.writeFileSync(T + '/fired', JSON.stringify(a)); const L = JSON.parse(fs.readFileSync(T + '/rel.json')); if (process.env.NOFIRE) process.exit(1);
for (let i = 0; i < a.length; i += 4) { const p = a[i + 2], b = JSON.parse(a[i + 3]), m = /releases\\/(\\d+)$/.exec(p); if (m) { const x = L.find((y) => y.id === +m[1]); if (x.draft) x.published_at = new Date().toISOString(); Object.assign(x, b); } else fs.writeFileSync(T + '/ref', b.sha); } fs.writeFileSync(T + '/rel.json', JSON.stringify(L));`, { mode: 0o755 });
const NEED = ['router-panel.apk', 'app-version.json', 'SHA256SUMS', 'SHA256SUMS.sig2', 'OpenWrt-AI-Panel-Setup.exe', 'pc-version.json'], as = (l) => l.map((name) => ({ name, state: 'uploaded', size: 9 }));
const rel = (o = {}, h = {}) => [{ id: 11, tag_name: 'v7.1.1', draft: false, prerelease: true, target_commitish: 'aaaaaaaaaa', published_at: '2026-12-28T14:00:00Z', assets: as(NEED), ...o }, { id: 12, tag_name: 'hot-7.1.1-0', draft: false, prerelease: true, target_commitish: 'aaaaaaaaaa', published_at: '2026-12-28T14:00:00Z', assets: as(['hot.tar.gz', 'SHA256SUMS', 'SHA256SUMS.sig2']), ...h }, { id: 13, tag_name: 'v6.4.0', draft: false, prerelease: false, target_commitish: 'old', published_at: '2026-12-23T00:00:00Z', assets: [] }];
const run = (L, { sha = 'aaaaaaaaaa', ref = 'mainmainma', cmp = { 'mainmainma...aaaaaaaaaa': 'ahead', 'mainmainma...bbbbbbbbbb': 'ahead', 'aaaaaaaaaa...bbbbbbbbbb': 'ahead' }, env = {}, at = Math.floor(Date.now() / 1000) - 5 } = {}) => {
	fs.writeFileSync(T + '/rel.json', JSON.stringify(L)); fs.writeFileSync(T + '/ref', ref); fs.writeFileSync(T + '/cmp', JSON.stringify(cmp)); fs.rmSync(T + '/fired', { force: true });
	const r = spawnSync('bash', [path.join(ROOT, 'tools/golive.sh'), 'v7.1.1', 'hot-7.1.1-0', '@' + at, 'main', sha], { env: { ...process.env, PATH: bin + ':' + process.env.PATH, GH_REPO: 'x/y', GH_TOKEN: 't', ...env } });
	return { st: r.status, o: r.stdout.toString() + r.stderr, L: JSON.parse(fs.readFileSync(T + '/rel.json')), ref: fs.readFileSync(T + '/ref', 'utf8'), fired: fs.existsSync(T + '/fired') };
};
let r = run(rel()); ok('尝鲜版到点转正式版，main 快进', r.st === 0 && !r.L[0].prerelease && !r.L[0].draft && r.L[1].prerelease && r.ref === 'aaaaaaaaaa' && /v7\.1\.1 预发布，6 个文件/.test(r.o), r.o);
r = run(rel(), { sha: 'bbbbbbbbbb' }); ok('尝鲜以后又加了补丁的提交：照样转，main 到最新的提交', r.st === 0 && !r.L[0].prerelease && r.ref === 'bbbbbbbbbb' && /后面又有新的提交/.test(r.o), r.o);
r = run(rel(), { sha: 'cccccccccc', cmp: { 'mainmainma...cccccccccc': 'ahead' } }); ok('尝鲜版不在这个分支里：不转', r.st === 1 && !r.fired && r.L[0].prerelease, r.o);
r = run(rel({ draft: true, prerelease: false, published_at: null }, { draft: true, published_at: null })); ok('草稿照旧能公开', r.st === 0 && !r.L[0].draft && !r.L[1].draft && r.ref === 'aaaaaaaaaa', r.o);
r = run(rel({ draft: true, prerelease: false }), { sha: 'bbbbbbbbbb' }); ok('草稿不是这个提交打的：不公开', r.st === 1 && !r.fired, r.o);
for (const f of NEED) { r = run(rel({ assets: as(NEED.filter((x) => x !== f)) })); ok('缺 ' + f + '：不转', r.st === 1 && !r.fired && r.o.includes('没有 ' + f), r.o); }
r = run(rel(), { env: { CHECK: '1' } }); ok('只检查：什么都不改', r.st === 0 && !r.fired && r.L[0].prerelease, r.o);
r = run(rel(), { ref: 'xxxxxxxxxx' }); ok('main 不能快进：不转', r.st === 1 && !r.fired, r.o); r = run(rel({ prerelease: false }), { ref: 'aaaaaaaaaa' }); ok('已经是正式版了再运行：没事', r.st === 0, r.o);
r = run(rel(), { env: { NOFIRE: '1' } }); ok('没成的会说', r.st === 1 && /还是预发布/.test(r.o), r.o); r = run(rel(), { at: Math.floor(Date.now() / 1000) + 21600 }); ok('太早不开', r.st === 1 && /太早/.test(r.o), r.o); r = run([...rel(), rel()[0]]); ok('同一个标签有两份：停下', r.st === 1 && !r.fired, r.o);
fs.rmSync(T, { recursive: true, force: true }); console.log(bad ? '没过 ' + bad : '全部通过', pass + '/' + (pass + bad)); process.exit(bad ? 1 : 0);
