#!/bin/sh
# 闪存不够装不上时的提示（12/03 用户反馈：360 T7，ImmortalWrt 21.02，装了 OpenClash 和 PassWall，闪存可用 0 MB）：
# 写清还差几 MB、列出闪存里自己装的东西占得最多的 5 个（用户弹窗选的），上报里也带上
# 用法：sh tests/update/flashfull.sh（不用路由器，用假的 /overlay/upper）
. "$(dirname "$0")/nonet.inc"
cd "$(dirname "$0")/../.." || exit 1
pass=0 fail=0
ck() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; fi; }
T=$(mktemp -d)
# 只取出 install.sh 里的 big_list 和「闪存不够」那一段
{ sed -n '/^big_list() {/,/^}/p' install.sh; sed -n '/^if \[ "\$FREE" -lt 6 \]; then/,/^fi$/p' install.sh; } > "$T/f.sh"
grep -q '^big_list() {' "$T/f.sh" && grep -q 'FREE" -lt 6' "$T/f.sh" || { echo "✗ install.sh 里找不到 big_list 或闪存检查"; exit 1; }
mk() { mkdir -p "$(dirname "$U/$1")"; dd if=/dev/zero of="$U/$1" bs=1024 count="$2" 2>/dev/null; }
run() { ( die() { echo "DIE $*"; exit 3; }; df_raw() { echo "    (分区情况)"; }; FREE=$1; CMCP_OVERLAY=$U; . "$T/f.sh"; echo "过了" ) 2>&1; }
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
# 没有 /overlay/upper 的（比如 x86 整块 ext4）：不写「占得最多的」那一段
U=$T/none
o=$(run 2)
ck "没有 /overlay/upper：不写「占得最多的」，别的照旧" 'echo "$o" | grep -q "^DIE 闪存只剩 2 MB，还差 4 MB" && ! echo "$o" | grep -q "占得最多" && echo "$o" | grep -q "路由器上各分区的情况："'
# 装失败上报里也带上
ck "装失败上报里有「闪存占得最多」一项" 'sed -n "/^fail_report() {/,/^}/p" install.sh | grep -q "^闪存占得最多：$" && sed -n "/^fail_report() {/,/^}/p" install.sh | grep -q "^\$(big_list)$"'
rm -rf "${T:?}"
echo "通过 $pass/$((pass+fail))"
[ $fail = 0 ]
