#!/bin/sh
# 安装包里带着前几个补丁（7.1.1 重新打包，EDITION 里的 PKG_HOT）：装完版本文件记 HOT，没带的不写。用法：sh tests/update/pkghot.sh
cd "$(dirname "$0")/../.." || exit 1
T=$(mktemp -d); trap 'rm -rf "${T:?}"' EXIT; N=0; B=0
ok() { N=$((N + 1)); if [ "$2" = "$3" ]; then :; else B=$((B + 1)); echo "✗ $1：要 [$3]，得 [$2]"; fi; }
{ sed -n '/^printf .VER=%s/p' install.sh; sed -n '/^case "\$PKG_HOT" in/p' install.sh; } > "$T/f.sh"
[ "$(wc -l < "$T/f.sh")" = 2 ] || { echo "✗ install.sh 里找不到写版本文件的两行"; exit 1; }
go() { rm -f "$T/version"; D=$T PKG_VER=$1 PKG_HOT=$2 CODE=hosted-ai sh -e "$T/f.sh"; grep -v '^AT=' "$T/version" | tr '\n' ' '; }
ok "7.1.1 带 3 个补丁" "$(go 7.1.1 3)" "VER=7.1.1 CODE=hosted-ai HOT=3 "
ok "没带补丁的版本" "$(go 7.2.0 '')" "VER=7.2.0 CODE=hosted-ai "
ok "写 0 当没带" "$(go 7.2.0 0)" "VER=7.2.0 CODE=hosted-ai "
ok "不是数字的不认" "$(go 7.2.0 '3;x')" "VER=7.2.0 CODE=hosted-ai "
ok "EDITION 里没有 PKG_HOT 时先清空" "$(grep -c 'PKG_CODE=""; PKG_HOT=""' install.sh)" 1
ok "读 HOT_IN" "$(sh tools/hot-in.sh v7.1.1) $(sh tools/hot-in.sh 7.2.0) $(sh tools/hot-in.sh dev)" "3  "
[ $B = 0 ] && echo "全部通过 $N/$N" || { echo "没过 $B/$N"; exit 1; }
