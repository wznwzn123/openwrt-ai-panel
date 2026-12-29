#!/bin/sh
# 这个版本的安装包里带着前几个补丁（先发尝鲜版、再重新打包的才有，写在 cloud/hotver.js 的 HOT_IN 里；没有就什么都不输出）
# 用法：sh tools/hot-in.sh 7.1.1 → 3。tools/pack.sh、repack.sh、golive.sh 都读这里
V=${1#v}; case "$V" in ''|*[!0-9.]*) exit 0 ;; esac
sed -n "/^export const HOT_IN = /s/.*'$(echo "$V" | sed 's/\./\\./g')': \([0-9][0-9]*\).*/\1/p" "$(dirname "$0")/../cloud/hotver.js"
