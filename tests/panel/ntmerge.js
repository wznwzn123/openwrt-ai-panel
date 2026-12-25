// 通知页：同一件事连着报几次、最后恢复了，几次都算已恢复（用户 12/02：「近 7 天分流 3 次，2 次未恢复」其实已经恢复了）
// 不开浏览器：从面板源码里取出 ntLabel / ntProb / ntMerge / ntSummary 和要用的小函数直接跑。用法：node tests/panel/ntmerge.js
const fs = require('fs'), path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '../../src/panel', f), 'utf8');
const pick = (s, head) => { const i = s.indexOf(head); if (i < 0) throw new Error('找不到 ' + head); let d = 0, j = s.indexOf('{', i); for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && !--d) break; } return s.slice(i, j + 1); };
const sys = src('39-system.js'), core = src('30-core.js');
const line = (s, head) => s.split('\n').find((l) => l.startsWith(head));
const code = [line(core, 'const esc = '), pick(core, 'function dur(s)'), line(sys, 'const NT_OUT'), line(sys, 'const NT_AUTO'), 'const pxAct = () => ({ name: "OpenClash" });', pick(sys, 'function ntCut(t)'), pick(sys, 'function ntLabel(x)'), line(sys, 'const ntProb = '), pick(sys, 'function ntMerge(all)'), pick(sys, 'function ntSummary(probs, merged)'), 'return { ntMerge, ntSummary, ntProb };'].join('\n');
const { ntMerge, ntSummary, ntProb } = new Function(code)();
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (d ? '\n   ' + d : '')); } };
const S = Date.now(), ev = (t, lvl, kind, title, body) => ({ c: 'sys', src: 'r', t: S - t * 1000, lvl, kind, title, body: body || '', k: kind + t });
// 用户路由器上那次：台湾03 连不上 → 换到台湾02 → 同地区都连不上 → 又换过去 → 恢复
const all = [ev(4000, 'warn', 'split', '分流 节点「台湾03」无法连接 已切换到「台湾02」'), ev(3800, 'warn', 'split', '分流 节点「台湾03」连不上', '同地区的节点也都连不上'), ev(3700, 'warn', 'split', '分流 节点「台湾03」无法连接 已切换到「台湾02」'), ev(2600, 'ok', 'split', '分流 节点「台湾03」恢复了')];
const mg = ntMerge(all), probs = all.filter(ntProb);
const sum = ntSummary(probs, mg.list);
ok('连着报 3 次、最后恢复：写「分流 3 次 均已恢复」', /分流 3 次 均已恢复/.test(sum), sum);
ok('没有「还没恢复」', !/未恢复/.test(sum), sum);
const m = mg.list.find((x) => x.merged);
ok('合成的那条从第一次出问题算起（23 分钟）', m && m.from === S - 4000e3 && /23 分/.test(m.title), m && m.title);
ok('前面两条还留在列表里（换节点的经过看得到）', mg.list.filter((x) => !x.merged && x.kind === 'split').length === 2);
ok('恢复以后不在待处理', !Object.keys(mg.open).length);
// 恢复以后又出问题、还没恢复：只算后面这次
const all2 = all.concat([ev(1000, 'warn', 'split', '分流 节点「台湾03」连不上')]);
const s2 = ntSummary(all2.filter(ntProb), ntMerge(all2).list);
ok('恢复以后又报一次没恢复：「分流 4 次，1 次未恢复」', /分流 4 次 1 次未恢复/.test(s2), s2);
ok('这次挂在待处理（open）', Object.keys(ntMerge(all2).open).length === 1);
// 只报一次、恢复了：照旧
const one = [ev(900, 'err', 'clash', 'OpenClash 停了'), ev(800, 'ok', 'clash', 'OpenClash 恢复正常')];
ok('只报一次的照旧：「OpenClash 停止 1 次 已自动重启」', /OpenClash 停止 1 次 已自动重启/.test(ntSummary(one.filter(ntProb), ntMerge(one).list)));
// 内存耗尽：一下子的事，不挂待处理
const mem = [ev(500, 'err', 'mem', '内存不足，系统结束了 OpenClash 内核（clash）')];
ok('内存耗尽不挂在待处理', !Object.keys(ntMerge(mem).open).length);
console.log(`通过 ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
