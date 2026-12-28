// 一组一组跑，每组最多 9 分钟（PC_T 能改，t9 装中文慢，24 分钟），超时就关掉接着跑下一组；总共不超过 32 分钟，留时间把结果推上去。node win/run.mjs（看 run.txt）
import { spawn, execFileSync } from 'child_process'; import fs from 'fs';
const L = fs.readFileSync('win/run.txt', 'utf8').split(/\s+/).filter(Boolean), T0 = Date.now(); let bad = 0; const left = () => 32 * 6e4 - (Date.now() - T0);
for (const t of L) {
	if (left() < 6e4) { console.log(`== ${t} 没时间跑`); fs.writeFileSync(`shots/${t}.txt`, '没时间跑\n没过 没时间跑\n'); bad = 1; continue; } console.log('== ' + t); const out = fs.createWriteStream(`shots/${t}.txt`);
	const c = await new Promise((z) => { const p = spawn(process.execPath, [`win/${t}.mjs`]); const put = (d) => { process.stdout.write(d); out.write(d); }; p.stdout.on('data', put); p.stderr.on('data', put); const k = setTimeout(() => { put(`\n没过 ${t} 超时，停在这里\n`); try { execFileSync('taskkill', ['/F', '/T', '/PID', String(p.pid)], { stdio: 'ignore' }); } catch (e) {} }, Math.min((+process.env.PC_T || (t === 't9' ? 24 : t === 't11' ? 14 : 9)) * 6e4, left())); p.on('exit', (x) => { clearTimeout(k); z(x); }); });
	out.end(); if (c !== 0) bad = 1; for (const n of ['win.exe', 'OpenWrt AI Panel.exe']) try { execFileSync('taskkill', ['/F', '/T', '/IM', n], { stdio: 'ignore' }); } catch (e) {} await new Promise((z) => setTimeout(z, 1500));
}
process.exit(bad);
