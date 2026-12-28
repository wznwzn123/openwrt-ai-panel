// 把拆开的源文件拼回路由器上用的两个文件（拼出来跟拆开前一模一样，功能不变）：
//   src/panel/*  → src/www/panel/index.html   （面板：页头、样式、页面结构、各页面的脚本）
//   src/mcp/*    → src/www/cgi-bin/mcp         （路由器服务：工具、各页面的接口；开头两行见下面 pcHead）
// 按文件名顺序拼接。改面板或路由器服务时改 src/panel、src/mcp 里的文件，再运行：
//   node tools/build-src.mjs          生成
//   node tools/build-src.mjs --check  只检查生成的文件是不是最新的（打包、发布前会检查）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const jobs = [
	{ dir: 'src/panel', out: 'src/www/panel/index.html', mode: 0o644 },
	{ dir: 'src/mcp', out: 'src/www/cgi-bin/mcp', mode: 0o755, pc: true },
];
// 接口程序预编译（用户 11/29 定，hot-6.0.2-2 起）：路由器每个请求都要把 56 万字的源码重新编译一遍（0.66 秒），
// 编好的版本（/var/run 里，看门狗用 cmcp-pc 编）只要 0.065 秒。开头两行换成：
//   第 1 行 #!/bin/sh；第 2 行 shell 读：有这一版编好的就用它，没有就照旧用 ucode 跑这个文件（ucode 跳过第 1 行、把第 2 行当注释）
// 编好的文件名带校验值 = md5（第 3 行起的源码 + 共用库 lib.uc）前 16 位：补丁、一键更新换了源码，名字就对不上，不会跑到旧的编好版本
// 面板自带 ucode（/usr/libexec/cmcp-ucode，固件的太旧时装的）的路由器用它（以前靠安装时改第 1 行，热补丁换上去又变回系统的）
function pcHead(text) {
	const nl = text.indexOf('\n'), first = text.slice(0, nl);
	if (first !== '#!/usr/bin/ucode') throw new Error('src/mcp 第一行应该是 #!/usr/bin/ucode');
	const rest = text.slice(nl + 1), lib = fs.readFileSync(path.join(root, 'src/lib/lib.uc'));
	const h = crypto.createHash('md5').update(Buffer.concat([Buffer.from(rest, 'utf8'), lib])).digest('hex').slice(0, 16);
	return '#!/bin/sh\n'
		+ `//bin/true 2>/dev/null; U=/usr/bin/ucode; [ -x /usr/libexec/cmcp-ucode ] && U=/usr/libexec/cmcp-ucode; B=/var/run/cmcp_mcp.${h}.ucb; [ -s "$B" ] && [ ! -e /etc/claude-mcp/pc_off ] && exec "$U" "$B" "$@"; exec "$U" "$0" "$@"; # 先用编好的（cmcp-pc），没有就跑源码\n`
		+ rest;
}
const check = process.argv.includes('--check');
let bad = 0;
for (const j of jobs) {
	const dir = path.join(root, j.dir);
	const files = fs.readdirSync(dir).filter((f) => /^\d\d-.+\.(html|css|js|uc)$/.test(f)).sort();
	let text = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
	if (j.pc) text = pcHead(text);
	const out = path.join(root, j.out);
	const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
	if (check) {
		if (cur !== text) { console.error(`✗ ${j.out} 不是最新的：改了 ${j.dir} 以后要运行 node tools/build-src.mjs`); bad++; }
		else console.log(`✓ ${j.out}（${files.length} 个源文件）`);
		continue;
	}
	if (cur !== text) fs.writeFileSync(out, text);
	fs.chmodSync(out, j.mode);
	console.log(`${j.out}：${files.length} 个源文件，${Buffer.byteLength(text)} 字节${cur === text ? '（没变）' : ''}`);
}
// かぐや 自己的资料库：官网常见问题（cloud/faq-default.js）+ 每条别的问法（tools/kb-say.txt）→ 面板里的 kb.json，断网也能查
{
	const { FAQ_DEFAULT: FAQ0 } = await import(path.join(root, 'cloud/faq-default.js')), { PC_ON } = await import(path.join(root, 'cloud/golive.js')), say = {};
	const FAQ_DEFAULT = PC_ON ? FAQ0 : FAQ0.filter((x) => !/^pc-/.test(x.id)).map((x) => (x.id === 'login-app' ? { ...x, a: x.a.replace('电脑用 [Windows 电脑版](/pc)。', '') } : x)); // 电脑版的入口关着时，她也不提
	for (const l of fs.readFileSync(path.join(root, 'tools/kb-say.txt'), 'utf8').split('\n')) { const m = /^([a-z0-9-]+):\s*(.+)$/.exec(l); if (m) say[m[1]] = m[2].split('|').map((x) => x.trim()).filter(Boolean); }
	const ids = new Set(FAQ_DEFAULT.map((x) => x.id)), lost = Object.keys(say).filter((k) => !ids.has(k) && (PC_ON || !/^pc-/.test(k))), none = FAQ_DEFAULT.filter((x) => !say[x.id]).map((x) => x.id);
	if (lost.length) { console.error('✗ tools/kb-say.txt 里这几条常见问题没有了：' + lost.join('、')); bad++; }
	if (none.length) { console.error('✗ 这几条常见问题还没写别的问法（tools/kb-say.txt）：' + none.join('、')); bad++; }
	// 上网知识（tools/kb-net.txt）：只在面板里，标 n: 1，官网改过的那份换进来时留着
	const net = fs.readFileSync(path.join(root, 'tools/kb-net.txt'), 'utf8').split(/^## /m).slice(1).map((t) => { const [h, s1, w1, ...b] = t.split('\n'), m = /^(net-[a-z0-9]+) (.+)$/.exec(h), sy = /^问: (.+)$/.exec(s1), kw = /^词: (.+)$/.exec(w1), a = b.join('\n').trim(); if (!m || !sy || !kw || !a || ids.has(m[1])) { console.error('✗ tools/kb-net.txt 这条写法不对或者编号重复：' + h); bad++; return null; } ids.add(m[1]); return { id: m[1], q: m[2], a, kw: kw[1], s: sy[1].split('|').map((x) => x.trim()).filter(Boolean), n: 1 }; }).filter(Boolean);
	const text = JSON.stringify({ v: 1, items: FAQ_DEFAULT.map(({ id, q, a, kw }) => ({ id, q, a, kw, s: say[id] || [] })).concat(net) }), out = path.join(root, 'src/www/panel/kb.json'), cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
	if (check) { if (cur !== text) { console.error('✗ src/www/panel/kb.json 不是最新的：改了常见问题要运行 node tools/build-src.mjs'); bad++; } else console.log(`✓ src/www/panel/kb.json（${FAQ_DEFAULT.length} 条常见问题，${net.length} 条上网知识）`); }
	else { if (cur !== text) fs.writeFileSync(out, text); console.log(`src/www/panel/kb.json：${FAQ_DEFAULT.length} 条常见问题，${net.length} 条上网知识，${Buffer.byteLength(text)} 字节${cur === text ? '（没变）' : ''}`); }
}
process.exit(bad ? 1 : 0);
