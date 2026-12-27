// 电脑版第一页：拿安卓 App 那份 home.html（android/app/src/main/assets/home.html，一个字不改），换几处字、去掉扫码、加「设置」、接上程序。
// 找不到原句就报错停下：home.html 改过了，这里要跟着看一遍。用法：node home.cjs <home.html> <输出 html> <输出 csp>
const fs = require('fs'), crypto = require('crypto');
const [, , src, out, cspOut] = process.argv;
let s = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
const rep = (a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) { console.error(`home.cjs：home.html 里「${a.slice(0, 60)}」有 ${c} 处，应该是 ${n} 处`); process.exit(1); } s = s.split(a).join(b); };

/* ---------- 字（docs/1228-会话交接-2.md「新加的字」，用户点过头的） ---------- */
rep('<title>路由器面板</title>', '<title>OpenWrt AI Panel</title>\n<script type="application/json" id="rpst">/*STATE*/</script>\n<script>/*BRIDGE*/</script>');
rep('</svg><b>路由器面板</b>', '</svg><b>OpenWrt AI Panel</b>');
rep('<h1>路由器面板</h1>', '<h1>OpenWrt AI Panel</h1>');
rep('<span>家里 Wi-Fi</span>', '<span>家里网络</span>');
rep('连接家里 Wi-Fi 时打开', '连接家里网络时打开', 2);
// 没有扫码和相册
rep("\t+ `<button class=\"row\" data-a=\"scan\"><span class=\"ic\">${ic('scan')}</span><span class=\"tx\"><b>扫码</b></span>${CHEV}</button>`\n", '');
rep("\t+ `<button class=\"row\" data-a=\"album\"><span class=\"ic\">${ic('img')}</span><span class=\"tx\"><b>从相册识别二维码</b></span>${CHEV}</button>`\n", '');
// 设置：有路由器时放在最后一张卡片里，没有时单独一张
const row = "<button class=\"row\" data-a=\"set\"><span class=\"ic\">${ic('gear')}</span><span class=\"tx\"><b>设置</b></span>${CHEV}</button>";
rep("<b>官网账号</b></span>${CHEV}</button>` : ''}</div>`;", "<b>官网账号</b></span>${CHEV}</button>` : ''}" + row + '</div>`;');
rep("[\\s\\S]*?<\\/button>/, '')}</div>`;", "[\\s\\S]*?<\\/button>/, '')}</div><div class=\"lbl\"></div><div class=\"card mini\">" + row + '</div>`;');
rep("\ttrash: '", "\tgear: '<path d=\"M4 8h9M19 8h1M4 16h1M11 16h9\"/><circle cx=\"16\" cy=\"8\" r=\"2.6\"/><circle cx=\"8\" cy=\"16\" r=\"2.6\"/>',\n\tcheck: '<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>',\n\ttrash: '");
rep("type: () => typeAddr('') };", "type: () => typeAddr(''), set: () => setSheet() };\n" + fs.readFileSync(__dirname + '/home-extra.js', 'utf8'));
rep('</style></head>', fs.readFileSync(__dirname + '/home-extra.css', 'utf8') + '</style></head>');
rep('font:15px/1.4 -apple-system,"PingFang SC","Noto Sans SC",system-ui,sans-serif', 'font:15px/1.4 "Segoe UI","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif');
// 更新由程序查、验签名、下载、安装，第一页只显示（src/Updater.cs）
rep("const j = await (await fetch(HUB + '/api/app/version', { cache: 'no-store' })).json();", 'const j = await PC.check(manual);');
rep("const url = HUB + (j.apk || '/app/router-panel.apk');", '');
rep('A.update(url);', 'A.update();');
rep('checkUpdate(false);\n</script></body></html>', 'checkUpdate(false);\nif (PC.failed) setTimeout(PC.fail, 600);\n</script></body></html>');
rep('/*BRIDGE*/', fs.readFileSync(__dirname + '/bridge.js', 'utf8').trim());

s = s.replace(/\r\n/g, '\n'); // Windows 上取下来的代码是 CRLF：浏览器读网页时换成 LF 再算，这里不换就对不上，脚本全被拦（12/28 踩过）
/* ---------- 内容安全策略：只准跑这几段脚本，只准连官网 ---------- */
const hashes = [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => "'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
if (hashes.length !== 3) { console.error('home.cjs：脚本应该是 3 段，现在 ' + hashes.length); process.exit(1); }
if (/\son\w+=["']/.test(s.replace(/<script[\s\S]*?<\/script>/g, ''))) { console.error('home.cjs：有写在标签上的事件，内容安全策略会拦'); process.exit(1); }
fs.writeFileSync(out, s);
fs.writeFileSync(cspOut, `default-src 'none'; script-src ${hashes.join(' ')}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
