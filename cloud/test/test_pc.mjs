// 接口程序预编译（用户 11/29 定，hot-6.0.2-2）：src/www/cgi-bin/mcp 开头两行的分派 + src/bin/cmcp-pc
// 要 UCODE（setup-test-env.sh 编的 ucode）。路由器上的路径（/usr/bin/ucode、/var/run、/etc/claude-mcp/pc_off）在测试里换成临时目录
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const UC = process.env.UCODE;
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const done = () => {
	console.log(results.map(([n, c, note]) => (c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '（' + String(note).slice(0, 400) + '）')).join('\n'));
	const pass = results.filter((x) => x[1]).length;
	console.log(`\n通过 ${pass}/${results.length}`);
	process.exit(pass === results.length ? 0 : 1);
};
if (!UC) { console.log('跳过：没有 UCODE（先 sh setup-test-env.sh）'); process.exit(0); }
const MCP = path.join(ROOT, 'src/www/cgi-bin/mcp'), LIB = path.join(ROOT, 'src/lib/lib.uc'), PC = path.join(ROOT, 'src/bin/cmcp-pc');
const sh = (cmd, env = {}, input) => spawnSync('sh', ['-c', cmd], { encoding: 'utf8', env: { ...process.env, ...env }, input });
const src = fs.readFileSync(MCP, 'utf8');
const lines = src.split('\n');
const hashOf = (rest, lib) => crypto.createHash('md5').update(Buffer.concat([Buffer.from(rest, 'utf8'), lib])).digest('hex').slice(0, 16);
const rest0 = lines.slice(2).join('\n');
const H0 = hashOf(rest0, fs.readFileSync(LIB));

// ---------- 开头两行 ----------
ok('第 1 行是 #!/bin/sh', lines[0] === '#!/bin/sh');
ok('第 2 行以 // 开头（ucode 当注释）、带校验值', lines[1].startsWith('//bin/true ') && lines[1].includes(`/var/run/cmcp_mcp.${H0}.ucb`), lines[1].slice(0, 160));
ok('校验值 = md5（第 3 行起 + lib.uc）前 16 位（路由器上 tail -n +3 | md5sum 算的一样）', sh(`{ tail -n +3 ${JSON.stringify(MCP)}; cat ${JSON.stringify(LIB)}; } | md5sum | cut -c1-16`).stdout.trim() === H0);
ok('第 2 行认面板自带的 ucode、认 pc_off', lines[1].includes('[ -x /usr/libexec/cmcp-ucode ] && U=/usr/libexec/cmcp-ucode') && lines[1].includes('[ ! -e /etc/claude-mcp/pc_off ]'));

// 分派：把路由器上的路径换成临时目录跑
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcp_pc_'));
const W = path.join(T, 'ucw'); fs.writeFileSync(W, `#!/bin/sh\nexec env ${UC} "$@"\n`); fs.chmodSync(W, 0o755);
const RUN2 = path.join(T, 'run2'); fs.mkdirSync(RUN2);
const OFF2 = path.join(T, 'pc_off');
const M2 = path.join(T, 'mcp');
fs.writeFileSync(M2, [lines[0], lines[1].replaceAll('/usr/bin/ucode', W).replaceAll('/var/run/', RUN2 + '/').replaceAll('/etc/claude-mcp/pc_off', OFF2).replaceAll('/usr/libexec/cmcp-ucode', path.join(T, 'no-priv')), ...lines.slice(2)].join('\n'));
fs.chmodSync(M2, 0o755);
const hc = (cmd) => sh(cmd, { PATH_INFO: '/hc', REQUEST_METHOD: '' }).stdout;
ok('没编好的：直接运行（sh 读第 2 行）跑源码，自检通过', /"ok": true/.test(hc(JSON.stringify(M2))));
ok('ucode 直接跑这个文件也行（跳过第 1 行，第 2 行是注释）', /"ok": true/.test(hc(`${UC} ${JSON.stringify(M2)}`)));
const tiny = path.join(T, 'tiny.uc'); fs.writeFileSync(tiny, 'print("跑的是编好的 ", getenv("PATH_INFO"), "\\n");\n');
sh(`${UC} -c -s -o ${JSON.stringify(path.join(RUN2, `cmcp_mcp.${H0}.ucb`))} ${JSON.stringify(tiny)}`);
ok('有这一版编好的：用编好的', /跑的是编好的 \/hc/.test(hc(JSON.stringify(M2))));
fs.writeFileSync(OFF2, '');
ok('有 pc_off：照旧跑源码', /"ok": true/.test(hc(JSON.stringify(M2))));
fs.unlinkSync(OFF2);
fs.renameSync(path.join(RUN2, `cmcp_mcp.${H0}.ucb`), path.join(RUN2, 'cmcp_mcp.0000000000000000.ucb'));
ok('别的版本编好的（文件名对不上）不用', /"ok": true/.test(hc(JSON.stringify(M2))));

// ---------- cmcp-pc ----------
const R = path.join(T, 'root'), RUN = path.join(T, 'run'), LOG = path.join(T, 'pc.log');
const mk = (p, s, mode) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); if (mode) fs.chmodSync(p, mode); };
const RM = path.join(R, 'www-claude-mcp/cgi-bin/mcp'), RL = path.join(R, 'usr/share/ucode/cmcp/lib.uc');
mk(RM, src, 0o755); mk(RL, fs.readFileSync(LIB)); mk(path.join(R, 'usr/lib/libucode.so.20230711'), ''); fs.mkdirSync(path.join(R, 'etc/claude-mcp'), { recursive: true });
fs.mkdirSync(RUN, { mode: 0o755 }); fs.chmodSync(RUN, 0o755);
const RQ = path.join(T, 'rq.sh'); mk(RQ, `#!/bin/sh\nPATH_INFO=/hc ${UC} "$1" | grep -q '"ok": true'\n`, 0o755);
const env = { CMCP_ROOT: R, CMCP_PC_RUN: RUN, CMCP_PC_UC: UC, CMCP_PC_LOG: LOG, CMCP_PC_MEM: '50000', CMCP_PC_FG: '1', CMCP_PC_RQ: 'sh ' + RQ, CMCP_PC_LIVE: 'true' };
const pc = (a, e = {}) => sh(`sh ${JSON.stringify(PC)} ${a}`, { ...env, ...e });
const log = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');
const ucb = (h) => path.join(RUN, `cmcp_mcp.${h}.ucb`);
const runLs = () => fs.readdirSync(RUN).sort().join(' ');

pc('check');
ok('编好了：文件名带这一版的校验值', fs.existsSync(ucb(H0)) && fs.statSync(ucb(H0)).size > 1000, runLs() + ' ' + log());
ok('编好的去掉了调试信息、只有 root 能读', (fs.statSync(ucb(H0)).mode & 0o077) === 0);
ok('编好的能跑，自检通过', /"ok": true/.test(hc(`${UC} ${JSON.stringify(ucb(H0))}`)));
ok('日志写了预编译好了', /接口程序预编译好了/.test(log()));
const n1 = log().split('\n').length;
pc('check');
ok('再跑一次：编好了就什么都不做', log().split('\n').length === n1 && fs.existsSync(ucb(H0)));

// 改了 lib.uc（没换接口程序）：ucode / 文件变了 → 删掉重新核对，校验值对不上就不编，照旧跑源码
fs.appendFileSync(RL, '\n// 手改\n');
pc('check');
ok('lib.uc 改过：编好的删掉、记下不编', !fs.existsSync(ucb(H0)) && fs.existsSync(path.join(RUN, `cmcp_pc.no.${H0}`)) && /对不上/.test(log()), runLs());
fs.writeFileSync(RL, fs.readFileSync(LIB));
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);

// 换了一版接口程序（热补丁）：旧的删掉、编新的
pc('check');
const rest1 = rest0.replace('// 运行在 OpenWrt 自带的 ucode', '// 运行在 OpenWrt 自带的 ucode（新补丁）'), H1 = hashOf(rest1, fs.readFileSync(LIB));
fs.writeFileSync(RM, [lines[0], lines[1].replace(H0, H1), rest1].join('\n'));
pc('check');
ok('换了一版：旧的删掉，编新的', !fs.existsSync(ucb(H0)) && fs.existsSync(ucb(H1)), runLs());

// 从网页服务问不通：删掉、这一版不再试
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);
pc('check', { CMCP_PC_LIVE: 'false' });
ok('换上以后打不开：马上删掉，记下这一版不再试', !fs.existsSync(ucb(H1)) && fs.existsSync(path.join(RUN, `cmcp_pc.no.${H1}`)) && /打不开/.test(log()), runLs());
pc('check');
ok('记下不再试的：不再编', !fs.existsSync(ucb(H1)));

// 编好的问 whoami 不通：不换上
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);
const RQ2 = path.join(T, 'rq2.sh'); mk(RQ2, `#!/bin/sh\ncase "$1" in *.tmp.*) exit 1 ;; esac\nPATH_INFO=/hc ${UC} "$1" | grep -q '"ok": true'\n`, 0o755);
pc('check', { CMCP_PC_RQ: 'sh ' + RQ2 });
ok('编好的问 whoami 不通：不换上', !fs.existsSync(ucb(H1)) && /没拿到结果/.test(log()) && !fs.readdirSync(RUN).some((f) => f.includes('.tmp.')), runLs());

// 源码也问不通：等 10 分钟，不记不编
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);
pc('check', { CMCP_PC_RQ: 'false' });
ok('源码也问不通：等 10 分钟再试', fs.existsSync(path.join(RUN, 'cmcp_pc.wait')) && !fs.existsSync(path.join(RUN, `cmcp_pc.no.${H1}`)));
pc('check');
ok('10 分钟内不再试', !fs.existsSync(ucb(H1)));

// 内存不够：等
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);
pc('check', { CMCP_PC_MEM: '8000' });
ok('可用内存不到 16 MB：不编、等 10 分钟', !fs.existsSync(ucb(H1)) && fs.existsSync(path.join(RUN, 'cmcp_pc.wait')) && /可用内存只有 7 MB/.test(log()));

// ucode 太旧
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);
fs.renameSync(path.join(R, 'usr/lib/libucode.so.20230711'), path.join(R, 'usr/lib/libucode.so.20220322'));
pc('check');
ok('libucode 2023 以前的：不编', !fs.existsSync(ucb(H1)) && /ucode 太旧（libucode 20220322）/.test(log()));
fs.renameSync(path.join(R, 'usr/lib/libucode.so.20220322'), path.join(R, 'usr/lib/libucode.so.20230711'));

// /var/run 别人能写
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o1777);
pc('check');
ok('目录别人也能写：不编', !fs.existsSync(ucb(H1)) && /别人也能写/.test(log()));
fs.chmodSync(RUN, 0o755); fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);

// 编译失败
pc('check', { CMCP_PC_UC: 'false' });
ok('编译失败：记下不编', !fs.existsSync(ucb(H1)) && /编译失败/.test(log()));
fs.rmSync(RUN, { recursive: true }); fs.mkdirSync(RUN); fs.chmodSync(RUN, 0o755);

// ucode 换过（ls -l 变了）：重新编
pc('check');
const before = fs.statSync(ucb(H1)).mtimeMs;
fs.appendFileSync(path.join(R, 'usr/lib/libucode.so.20230711'), 'x');
pc('check');
ok('ucode 换过：删掉重新编', fs.existsSync(ucb(H1)) && /ucode 或接口程序变了/.test(log()));

// 关掉
fs.writeFileSync(path.join(R, 'etc/claude-mcp/pc_off'), '');
pc('check');
ok('pc_off：编好的都删掉', !fs.readdirSync(RUN).some((f) => f.startsWith('cmcp_mcp.')), runLs());
fs.unlinkSync(path.join(R, 'etc/claude-mcp/pc_off'));

// 老版本接口程序（没有第 2 行）：不编、删掉留下的
pc('check');
fs.writeFileSync(RM, '#!/usr/bin/ucode\n' + rest0);
pc('check');
ok('老版本接口程序（退回旧版本）：留下的编好版本删掉', !fs.readdirSync(RUN).some((f) => f.startsWith('cmcp_mcp.')), runLs());

// 面板自带 ucode：第一行改回自带的
mk(path.join(R, 'usr/libexec/cmcp-ucode'), '#!/bin/sh\n', 0o755);
mk(path.join(R, 'usr/sbin/cmcp-a'), '#!/usr/bin/ucode\nprint(1);\n', 0o755);
mk(path.join(R, 'usr/sbin/cmcp-b'), '#!/bin/sh\necho 1\n', 0o755);
pc('fixsb');
ok('fixsb：ucode 小工具第一行改成自带的', fs.readFileSync(path.join(R, 'usr/sbin/cmcp-a'), 'utf8').startsWith('#!/usr/libexec/cmcp-ucode\nprint(1);'));
ok('fixsb：shell 小工具不动', fs.readFileSync(path.join(R, 'usr/sbin/cmcp-b'), 'utf8') === '#!/bin/sh\necho 1\n');
ok('fixsb：老版本接口程序第一行也改', fs.readFileSync(RM, 'utf8').startsWith('#!/usr/libexec/cmcp-ucode\n'));
fs.writeFileSync(RM, src);
pc('fixsb');
ok('fixsb：新接口程序（#!/bin/sh）不动', fs.readFileSync(RM, 'utf8') === src);
fs.rmSync(path.join(R, 'usr/libexec'), { recursive: true });
fs.writeFileSync(path.join(R, 'usr/sbin/cmcp-a'), '#!/usr/bin/ucode\n');
pc('fixsb');
ok('没有自带 ucode：fixsb 什么都不改', fs.readFileSync(path.join(R, 'usr/sbin/cmcp-a'), 'utf8') === '#!/usr/bin/ucode\n');

pc('clean');
ok('clean：都删掉', !fs.readdirSync(RUN).some((f) => /^cmcp_(mcp|pc)\./.test(f)), runLs());
fs.rmSync(T, { recursive: true, force: true });
done();
