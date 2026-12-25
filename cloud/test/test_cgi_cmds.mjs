// 第 31 项（12/25）：系统没有 nohup、timeout、base64、chmod --reference 时照样能用
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_cmds.mjs（在 cloud 目录里运行）
// 真的把系统命令拿掉跑全部测试看内部仓库 tools/1225/ow-cmds.sh；这里只查代码里没有再用、替代的写法对、改文件不丢权限
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpcmd-')), TOKEN = 'tok' + 'c'.repeat(30);
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: TOKEN }));
const P = (m, a) => new Promise((z) => { const b = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + m, params: a, client: 'panel' }), p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/' + TOKEN, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } }); let o = ''; p.stdout.on('data', (x) => (o += x)); p.on('close', () => { let j = null; try { j = JSON.parse(o.slice(o.indexOf('\r\n\r\n') + 4)); } catch (e) {} z(j || { raw: o }); }); p.stdin.end(b); });
const rd = (f) => fs.readFileSync(path.resolve('../' + f), 'utf8');
try {
	/* ---- 替代的写法：在一个都没有的 PATH 里跑 ---- */
	const src = rd('src/mcp/00-base.uc'), FB = (s) => /const SH_FB = \{[\s\S]*?\n\};/.exec(s)[0], S = new Function(FB(src) + ';return SH_FB')();
	ok('接口程序和共用库里的一样', FB(src) === FB(rd('src/lib/lib.uc')));
	const bin = D + '/bin'; fs.mkdirSync(bin); for (const c of ['sleep', 'sh', 'cat', 'true', 'echo']) fs.symlinkSync(spawnSync('sh', ['-c', 'command -v ' + c + ' | grep / || ls /bin/' + c]).stdout.toString().trim(), bin + '/' + c);
	const run = (s) => { const t = Date.now(), r = spawnSync('/bin/sh', ['-c', `PATH=${bin}; ${S.nohup}${S.timeout}${s}`]); return { out: r.stdout.toString(), code: r.status, ms: Date.now() - t }; };
	let r = run('timeout 5 sh -c "echo 好; exit 7"'); ok('timeout：没超时，输出和退出码照原来的', r.out === '好\n' && r.code === 7, r);
	r = run('timeout 1 sleep 9'); ok('timeout：到时间停掉', r.code === 143 && r.ms < 2500, r);
	r = run('echo 内容 | timeout 5 cat'); ok('timeout：输入照样传进去', r.out === '内容\n', r);
	r = run(`nohup sh -c "sleep 1; echo x > ${D}/bg" >/dev/null 2>&1 </dev/null &`); ok('nohup：马上返回，不等它做完', r.ms < 700 && !fs.existsSync(D + '/bg'), r);
	await new Promise((z) => setTimeout(z, 1600)); ok('nohup：后台照样做完', fs.existsSync(D + '/bg'));
	/* ---- 面板改文件 ---- */
	const f = D + '/run.sh'; fs.writeFileSync(f, '#!/bin/sh\n'); fs.chmodSync(f, 0o755);
	r = await P('fs_write', { path: f, content: '#!/bin/sh\necho 1\n', overwrite: true });
	ok('改脚本：还能执行（以前 BusyBox 上会丢掉）', r.result?.ok === true && (fs.statSync(f).mode & 0o777) === 0o755 && /echo 1/.test(fs.readFileSync(f, 'utf8')), r);
	const raw = Buffer.from([0, 1, 2, 250, 255, 10, 13]); r = await P('fs_write', { path: D + '/a.bin', b64: raw.toString('base64') });
	ok('上传文件：一个字节都不差', r.result?.ok === true && fs.readFileSync(D + '/a.bin').equals(raw), r);
	r = await P('fs_write', { path: D + '/b.bin', b64: '!!不是!!' }); ok('传坏了：说清楚，不留半截', /文件解码失败/.test(r.error?.message || '') && !fs.existsSync(D + '/b.bin') && !fs.existsSync(D + '/b.bin.cmcp_tmp'), r);
	/* ---- 别再用 ---- */
	const bad = []; for (const d of ['src/bin', 'src/mcp', 'src/lib', 'src/init.d']) for (const n of fs.readdirSync(path.resolve('../' + d))) rd(d + '/' + n).split('\n').forEach((l, i) => { const s = l.replace(/^\s*(#|\/\/|\*).*$/, '').replace(/\/\/ .*$/, ''); if (/\bpkill |chmod --reference|(^|[^.\w])base64 -d |(^|[;&|(]\s*)(od|diff) -/.test(s) && !/openssl base64|sm_b64|echo aGk=/.test(s)) bad.push(d + '/' + n + ':' + (i + 1)); if (d === 'src/bin' && /\b(nohup|timeout) /.test(s) && !/^cmcp-(ann)$/.test(n) && !/ipset|timeout %|connect-timeout|timeout \$\{WD_NSTO|timeout 1 true|timeout 0/.test(s)) bad.push(d + '/' + n + ':' + (i + 1)); });
	ok('路由器程序里不直接用很多系统没有的命令', !bad.length, bad.join(' '));
} catch (e) { ok('测试没跑完：' + e.stack, false); }
fs.rmSync(D, { recursive: true, force: true });
const no = results.filter((x) => !x[1]); for (const [n, , note] of no) console.log('✗', n, note === undefined ? '' : JSON.stringify(note));
console.log(`系统缺小命令：${results.length - no.length} / ${results.length} 通过`); process.exit(no.length ? 1 : 0);
