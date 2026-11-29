import './nonet.mjs'; // 测试默认不许连外网（#113）
// 核对 nonet.mjs 真的挡住外网、不挡本机：测试跑起来的 curl 连 GitHub 马上失败，连本机照常；测试进程里的 fetch 一样
// 用法：node test/test_nonet.mjs（在 cloud 目录里运行）
import http from 'http';
import { spawn, spawnSync } from 'child_process';
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const srv = http.createServer((req, res) => res.end('本机')).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const port = srv.address().port;
// 用异步的 spawn：同步的会卡住本进程，上面的本机服务就回不了
const curl = (url) => new Promise((done) => { const t = Date.now(), p = spawn('curl', ['-fsS', '-m', '20', url]); let out = ''; p.stdout.on('data', (d) => (out += d)); p.on('close', (code) => done({ code, out, ms: Date.now() - t })); });
const gh = await curl('https://github.com/wznwzn123/openwrt-ai-panel/releases/download/hot-6.0.0-9/SHA256SUMS');
ok('curl 连 GitHub 失败', gh.code !== 0, 'code=' + gh.code);
ok('失败得很快（不是等超时）', gh.ms < 5000, gh.ms + ' 毫秒');
const http1 = await curl('http://example.com/');
ok('curl 连 http 的外网也失败', http1.code !== 0, 'code=' + http1.code);
const loc = await curl('http://127.0.0.1:' + port + '/');
ok('curl 连本机照常', loc.code === 0 && loc.out === '本机', 'code=' + loc.code);
const loc2 = await curl('http://localhost:' + port + '/');
ok('curl 连 localhost 照常', loc2.code === 0, 'code=' + loc2.code);
let err = '';
try { await fetch('https://api.github.com/repos/wznwzn123/openwrt-ai-panel/releases'); } catch (e) { err = String(e.message); }
ok('fetch 连外网报「测试不许连外网」', /测试不许连外网/.test(err), err.slice(0, 60));
const lf = await fetch('http://127.0.0.1:' + port + '/').then((r) => r.text()).catch((e) => 'x' + e);
ok('fetch 连本机照常', lf === '本机', lf);
const env = spawnSync('sh', ['-c', 'echo "$https_proxy|$no_proxy"'], { encoding: 'utf8' }).stdout.trim();
ok('子进程继承了设置', env.startsWith('http://127.0.0.1:9|127.0.0.1'), env);
srv.close();
let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (note ? '  ' + note : '')); if (c) pass++; }
console.log((pass === results.length ? '通过 ' : '失败 ') + pass + '/' + results.length);
process.exit(pass === results.length ? 0 : 1);
