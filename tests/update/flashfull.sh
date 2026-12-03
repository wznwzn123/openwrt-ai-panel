#!/bin/sh
# 闪存不够装不上时的提示（12/03 用户反馈：360 T7，ImmortalWrt 21.02，装了 OpenClash 和 PassWall，闪存可用 0 MB）：
# 写清还差几 MB、列出闪存里自己装的东西占得最多的 5 个（用户弹窗选的），上报里也带上
# 升级（一键更新）只要 2 MB，缺依赖的、全新安装要 6 MB（12/03 用户弹窗选 A）；升级时压缩存放的直接写跳转页，压缩版用不了换回完整的
# 用法：sh tests/update/flashfull.sh（不用路由器，用假的 /overlay/upper）
. "$(dirname "$0")/nonet.inc"
cd "$(dirname "$0")/../.." || exit 1
pass=0 fail=0
ck() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; fi; }
T=$(mktemp -d)
# 只取出 install.sh 里的 big_list 和「闪存不够」那一段
{ sed -n '/^big_list() {/,/^}/p' install.sh; sed -n '/^MINF=6;/,/^fi$/p' install.sh; } > "$T/f.sh"
grep -q '^big_list() {' "$T/f.sh" && grep -q 'FREE" -lt "$MINF"' "$T/f.sh" || { echo "✗ install.sh 里找不到 big_list 或闪存检查"; exit 1; }
mk() { mkdir -p "$(dirname "$U/$1")"; dd if=/dev/zero of="$U/$1" bs=1024 count="$2" 2>/dev/null; }
# run 剩几MB [升级 1/0] [还缺的依赖]
run() { ( die() { echo "DIE $*"; exit 3; }; df_raw() { echo "    (分区情况)"; }; FREE=$1; UPGRADE=${2:-0}; need=${3:-}; CMCP_OVERLAY=$U; . "$T/f.sh"; echo "过了" ) 2>&1; }
# 像那台 360 T7：OpenClash 的内核和规则在 /etc/openclash，PassWall 在 /usr/share/passwall，还有几个小的
U=$T/upper
mk etc/openclash/core/clash_meta 12288
mk etc/openclash/GeoSite.dat 9216
mk usr/share/passwall/rules.bin 3072
mk usr/bin/xray 6144
mk usr/lib/lua/luci/x.lua 2048
mk usr/share/v2ray/geoip.dat 1536
mk etc/config/network 4
mk www/luci-static/a.js 512
o=$(run 0)
ck "闪存可用 0 MB：装不上，写「还差 6 MB」" 'echo "$o" | grep -q "^DIE 闪存只剩 0 MB，还差 6 MB（装面板至少要 6 MB）"'
ck "列出占得最多的，最大的在前：/etc/openclash 21 MB" 'echo "$o" | sed -n "/闪存里占得最多的：/{n;p;}" | grep -q "^    /etc/openclash 21 MB$"'
ck "/usr 下看到第三层（/usr/bin/xray、/usr/share/passwall），不是笼统的 /usr/share" 'echo "$o" | grep -q "^    /usr/bin/xray 6 MB$" && echo "$o" | grep -q "^    /usr/share/passwall 3 MB$" && ! echo "$o" | grep -q "^    /usr/share [0-9]"'
ck "最多 5 个，1 MB 以下的不列" 'n=$(echo "$o" | sed -n "/闪存里占得最多的：/,/路由器上各分区的情况：/p" | grep -c " MB$"); [ "$n" = 5 ] && ! echo "$o" | grep -q "/www/luci-static\|/etc/config"'
ck "路径不带 /overlay/upper 这一截" '! echo "$o" | grep -q "$U"'
ck "后面照样附分区情况" 'echo "$o" | grep -q "路由器上各分区的情况：" && echo "$o" | grep -q "(分区情况)"'
o=$(run 4)
ck "剩 4 MB：还差 2 MB" 'echo "$o" | grep -q "^DIE 闪存只剩 4 MB，还差 2 MB"'
o=$(run 6)
ck "剩 6 MB：照常往下装" 'echo "$o" | grep -q "^过了$" && ! echo "$o" | grep -q DIE'
# 升级（一键更新、夜里自动装）
o=$(run 2 1)
ck "升级、剩 2 MB：照常往下装（以前要 6 MB）" 'echo "$o" | grep -q "^过了$" && ! echo "$o" | grep -q DIE'
o=$(run 5 1)
ck "升级、剩 5 MB：照常往下装" 'echo "$o" | grep -q "^过了$"'
o=$(run 1 1)
ck "升级、剩 1 MB：装不上，写「还差 1 MB（更新至少要 2 MB）」「再更新一次」" 'echo "$o" | grep -q "^DIE 闪存只剩 1 MB，还差 1 MB（更新至少要 2 MB）。" && echo "$o" | grep -q "空出来再更新一次" && echo "$o" | grep -q "闪存里占得最多的："'
o=$(run 4 1 " ucode")
ck "升级但还缺依赖要装软件包：照旧要 6 MB" 'echo "$o" | grep -q "^DIE 闪存只剩 4 MB，还差 2 MB（装面板至少要 6 MB）"'
o=$(run 4 0)
ck "全新安装剩 4 MB：照旧要 6 MB" 'echo "$o" | grep -q "^DIE 闪存只剩 4 MB，还差 2 MB（装面板至少要 6 MB）" && echo "$o" | grep -q "空出来再装一次"'
# 没有 /overlay/upper 的（比如 x86 整块 ext4）：不写「占得最多的」那一段
U=$T/none
o=$(run 2)
ck "没有 /overlay/upper：不写「占得最多的」，别的照旧" 'echo "$o" | grep -q "^DIE 闪存只剩 2 MB，还差 4 MB" && ! echo "$o" | grep -q "占得最多" && echo "$o" | grep -q "路由器上各分区的情况："'
# 装失败上报里也带上
ck "装失败上报里有「闪存占得最多」一项" 'sed -n "/^fail_report() {/,/^}/p" install.sh | grep -q "^闪存占得最多：$" && sed -n "/^fail_report() {/,/^}/p" install.sh | grep -q "^\$(big_list)$"'
# ---- 复制面板：升级时压缩存放的直接写跳转页；核对压缩版用不了就换回完整的；取不到不让安装退出 ----
{ sed -n '/^pstub() {/p' install.sh; sed -n '/^ZPRE=0;/,/^done$/p' install.sh; sed -n '/^if \[ -f \$WWW\/panel\/index.zh \]; then/,/^fi$/p' install.sh | sed "s#/usr/sbin/cmcp-gz#\$FAKEGZ#"; } > "$T/c.sh"
grep -q '^ZPRE=0;' "$T/c.sh" && grep -q 'zok=0' "$T/c.sh" || { echo "✗ install.sh 里找不到复制面板或核对压缩版"; exit 1; }
FULL='<meta name="panel-ver" content="6.2.0">完整面板'
mkpkg() { rm -rf "$T/src" "$T/www"; mkdir -p "$T/src/www/panel" "$T/www/panel"; printf '%s' "$FULL" > "$T/src/www/panel/index.html"; printf '%s' "$FULL" | gzip -c > "$T/src/www/panel/index.zh"; echo sw > "$T/src/www/panel/sw.js"; }
# copy 升级1/0 原来有没有index.zh(1/0) 核对时面板服务（ok=回压缩版 / down=取不到）
copy() { ( set -e; ok() { echo "OK $*"; }; WWW=$T/www SRC=$T/src UPGRADE=$1 FAKEGZ=$T/gz; [ "$2" = 1 ] && echo old > "$T/www/panel/index.zh"; touch "$T/gz"; chmod 755 "$T/gz"
	curl() { [ "$SVC" = ok ] || return 7; case " $* " in *" -o "*) o=""; while [ $# -gt 0 ]; do [ "$1" = -o ] && o=$2; shift; done; cat "$T/www/panel/index.zh" > "$o" ;; *) gzip -dc "$T/www/panel/index.zh" ;; esac; }
	SVC=$3; . "$T/c.sh"; echo "装完了" ) 2>&1; }
stub=$(sed -n '/^pstub() {/p' install.sh > "$T/p.sh"; . "$T/p.sh"; pstub)
mkpkg; o=$(copy 1 1 ok)
ck "升级、原来就是压缩存放：index.html 直接是跳转页，index.zh 是新的，别的文件照常复制" '[ "$(cat "$T/www/panel/index.html")" = "$stub" ] && cmp -s "$T/www/panel/index.zh" "$T/src/www/panel/index.zh" && [ -f "$T/www/panel/sw.js" ] && echo "$o" | grep -q "OK 面板压缩存放"'
mkpkg; o=$(copy 1 1 down)
ck "升级时核对压缩版取不到（面板服务没回）：不让安装退出，删掉压缩版、换回完整的面板" 'echo "$o" | grep -q "^装完了$" && [ ! -f "$T/www/panel/index.zh" ] && [ "$(cat "$T/www/panel/index.html")" = "$FULL" ]'
mkpkg; o=$(copy 1 0 ok)
ck "升级、原来没用压缩存放：照旧先复制完整的，核对过了再换成跳转页" '[ "$(cat "$T/www/panel/index.html")" = "$stub" ] && [ -f "$T/www/panel/index.zh" ]'
mkpkg; o=$(copy 0 0 ok)
ck "全新安装：照旧（核对过了换成跳转页）" '[ "$(cat "$T/www/panel/index.html")" = "$stub" ] && echo "$o" | grep -q "^装完了$"'
mkpkg; o=$(copy 0 0 down)
ck "全新安装核对取不到：不退出，用完整的面板" 'echo "$o" | grep -q "^装完了$" && [ "$(cat "$T/www/panel/index.html")" = "$FULL" ] && [ ! -f "$T/www/panel/index.zh" ]'
ck "跳转页跟 cmcp-hot 里的一模一样" 'grep -qF "$(sed -n "/^pstub() {/p" install.sh)" src/bin/cmcp-hot'
rm -rf "${T:?}"
echo "通过 $pass/$((pass+fail))"
[ $fail = 0 ]
