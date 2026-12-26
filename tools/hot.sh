#!/bin/sh
# 打热补丁到 dist-hot/：sh tools/hot.sh 基础版本 编号 "一句话说明"（例如 sh tools/hot.sh 6.0.0 3 "修了订阅页的显示问题"）
# 包里：hot.json（给哪个版本、第几个、说明）+ root/（要换的文件，路径跟路由器上一样）。路由器上的 cmcp-hot 只认白名单里的文件：
#   面板网页（www-claude-mcp/panel/）、接口（www-claude-mcp/cgi-bin/mcp）、共用库（usr/share/ucode/cmcp/lib.uc）、小工具（usr/sbin/cmcp-*）、远程数据（etc/claude-mcp/remote.json）
# 面板版本号写成「基础版本-h编号」（6.0.0-h3），手机上的面板发现跟路由器不一样就自己换新的
# 编号 0 = V0：正式版原样（release.yml 发版时自动打，后台退回用；面板版本号跟正式版一样写「6.0.1」）
# 第 4 个参数（选填，#109 尝鲜「调查问卷」）：要点，「面板页面名|要点」，几条用分号或换行隔开，最多 3 条（比如「ow|覆写设置里打开自定义规则」），写进 hot.json 的 checks
set -e
cd "$(dirname "$0")/.."
B=$1; N=$2; NOTES=$3; CHECKS=${4:-}
case "$B" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "基础版本写成 6.0.0 这样" >&2; exit 1 ;; esac
# 7.1.2 这种是补丁的写法，不是基础版本：7.1.1 的第 1 个补丁填 7.1.1 和 1（第 42 项）
sh tools/ver-ok.sh "$B" >&2 || { echo "基础版本填正式版的，例如 7.1.1" >&2; exit 1; }
case "$N" in ''|*[!0-9]*) echo "编号是数字" >&2; exit 1 ;; esac
[ -n "$NOTES" ] || { echo "写一句说明" >&2; exit 1; }
node tools/build-src.mjs --check
# ucode 程序「先用后定义」（运行到那里才报 access to undeclared variable，6.0.0 起 oc_file_sum 就是这样漏出去的）：有就不打包（#113）
python3 tools/fwdref.py >&2 || { echo "先把上面这几处挪到用之前" >&2; exit 1; }
rm -rf dist-hot && mkdir -p dist-hot/p/root/www-claude-mcp/cgi-bin dist-hot/p/root/usr/share/ucode/cmcp dist-hot/p/root/usr/sbin dist-hot/p/root/etc/claude-mcp dist-hot/s
# 跟正式包一样精简面板
cp -r src dist-hot/s/src
PV="$B-h$N"; [ "$N" = 0 ] && PV="$B"
sed -i "s/<meta name=\"panel-ver\" content=\"dev\">/<meta name=\"panel-ver\" content=\"$PV\">/" dist-hot/s/src/www/panel/index.html
if [ -d tools/minify/node_modules/esbuild ]; then node tools/minify/minify-panel.mjs dist-hot/s/src/www/panel; elif [ -n "$CI" ]; then echo "没装 tools/minify 的依赖" >&2; exit 1; fi
gzip -9 -n -c dist-hot/s/src/www/panel/index.html > dist-hot/s/src/www/panel/index.zh
cp -r dist-hot/s/src/www/panel dist-hot/p/root/www-claude-mcp/panel
cp dist-hot/s/src/www/cgi-bin/mcp dist-hot/p/root/www-claude-mcp/cgi-bin/mcp
cp src/lib/lib.uc dist-hot/p/root/usr/share/ucode/cmcp/lib.uc
for f in src/bin/cmcp-*; do cp "$f" dist-hot/p/root/usr/sbin/; done
# 门禁脚本（路由器上是 /etc/claude-mcp/luci-gate，补丁换不了）：带一份到 usr/sbin，面板打开原版页面前对一下、不一样就换上（12/01）
cp src/etc/luci-gate dist-hot/p/root/usr/sbin/cmcp-luci-gate
# 卸载脚本也带上（路由器上的 cmcp-uninstall 是安装时拷的，补丁加的新文件它不知道要删：11/27 全面检查第 5 条）
cp uninstall.sh dist-hot/p/root/usr/sbin/cmcp-uninstall
# 精简版没有云端备份：补丁里也不带（不给精简版加文件）
rm -f dist-hot/p/root/usr/sbin/cmcp-backup dist-hot/p/root/usr/sbin/cmcp-bkcrypt
[ -f src/etc/remote.json ] && cp src/etc/remote.json dist-hot/p/root/etc/claude-mcp/remote.json
node -e '
const [b, n, t, c] = process.argv.slice(1), o = { base: b, n: +n, notes: t };
const ck = String(c || "").split(/[\n;；]/).map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf("|"); return { p: l.slice(0, i).trim(), t: l.slice(i + 1).trim() }; });
for (const x of ck) if (!/^[a-z0-9_:-]{1,30}$/.test(x.p) || !x.t || x.t.length > 40) { console.error("要点写成「页面名|要点」，页面名是面板的页面（英文小写），要点 40 字以内：" + JSON.stringify(x)); process.exit(1); }
if (ck.length > 3) { console.error("要点最多 3 条"); process.exit(1); }
// 页面名要是面板里真有的（写错了尝鲜用户永远不会被问）
const core = require("fs").readFileSync("src/panel/30-core.js", "utf8");
for (const x of ck) if (!new RegExp("[{,] ?" + x.p + ": \x27|p: \x27" + x.p + "\x27").test(core)) { console.error("面板里没有「" + x.p + "」这一页：页面名看 src/panel/30-core.js 的 TITLES"); process.exit(1); }
if (ck.length) o.checks = ck;
process.stdout.write(JSON.stringify(o));' "$B" "$N" "$NOTES" "$CHECKS" > dist-hot/p/hot.json
tar -C dist-hot/p -czf dist-hot/hot.tar.gz .
cp dist-hot/p/hot.json dist-hot/hot.json
( cd dist-hot && sha256sum hot.tar.gz > SHA256SUMS )
rm -rf dist-hot/p dist-hot/s
echo "热补丁 hot-$B-$N：$(du -k dist-hot/hot.tar.gz | cut -f1) KB"
