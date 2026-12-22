// 路由器取公告（共用库 ann_fetch）：没过期的全部留着（用户 12/23；6.2 以前只留 20 条），不认识的格式丢掉
// 需要本机能跑 ucode：UCODE="…" node test/test_ann_lib.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
const UC = process.env.UCODE; if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const R = []; const ok = (n, c, note) => R.push((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300)));
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpan-')), CA = '/tmp/cmcp_ann.json', had = fs.existsSync(CA) ? fs.readFileSync(CA) : null;
try {
	const AB = 'abcdefghijkmnpqrstuvwxyz23456789', id = (i) => 'abcdefgh' + AB[i >> 5] + AB[i & 31];
	const list = Array.from({ length: 60 }, (_, i) => ({ id: id(i), title: '第' + i + '条', body: 'b', level: i % 9 ? 'normal' : 'important', at: 1e12 + i, upd: 1e12 + i })); list.splice(3, 0, { id: 'BAD', title: 'x' }, { id: id(99), title: '' });
	fs.writeFileSync(E + '/r.json', JSON.stringify({ ok: true, list, hot: 0 }));
	fs.writeFileSync(E + '/curl', `#!/bin/sh\ncat ${E}/r.json\n`, { mode: 0o755 });
	fs.writeFileSync(E + '/t.uc', "import * as L from 'cmcp.lib';\nlet c = L.ann_fetch(3); printf('%J', { n: length(c.list), a: c.list[0].title, z: c.list[length(c.list) - 1].title, imp: length(filter(c.list, (x) => x.level == 'important')) });\n");
	// 共用库里写死了先找系统的命令：测试用一份改过查找顺序的拷贝，先找到上面假的 curl
	fs.mkdirSync(E + '/l/cmcp', { recursive: true }); const src = fs.readFileSync('../src/lib/lib.uc', 'utf8'); fs.writeFileSync(E + '/l/cmcp/lib.uc', src.replace('export PATH=/usr/sbin', 'export PATH=' + E + ':/usr/sbin'));
	const r = spawnSync('sh', ['-c', UC.replace(/ -L /, " -L '" + E + "/l/*.uc' -L ") + ' ' + E + '/t.uc'], { encoding: 'utf8' });
	let j = {}; try { j = JSON.parse(r.stdout); } catch (e) {}
	ok('官网给多少条没过期的就留多少（最多 50），顺序不变', j.n === 50 && j.a === '第0条' && j.z === '第49条' && j.imp === 6, r.stdout + r.stderr);
} finally { fs.rmSync(E, { recursive: true, force: true }); if (had) fs.writeFileSync(CA, had); else fs.rmSync(CA, { force: true }); }
console.log(R.join('\n')); const f = R.filter((x) => x.startsWith('✗')).length; console.log(`\n${R.length - f}/${R.length} 通过`); process.exit(f ? 1 : 0);
