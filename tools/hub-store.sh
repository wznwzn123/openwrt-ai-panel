#!/bin/bash
# #115 多线路下载：发完让官网先拿一次安装包和 V0，存进官网自己的存储（R2）。没拿到不要紧，用户第一次下载时官网会再拿
# 用法：HUB_URL=… tools/hub-store.sh <版本标签> [文件…]；不写文件就从 GitHub 上这个发布里读名单
V=$1; shift; B=${V#v}
[ -n "${HUB_URL:-}" ] || { echo "没设 HUB_URL，跳过"; exit 0; }
[ $# -gt 0 ] || set -- $(gh api "repos/$GH_REPO/releases/tags/$V" --jq '.assets[].name' | grep -E '^(.*\.tar\.gz|SHA256SUMS.*)$')
for n in "$@"; do
	curl -fsS --retry 3 --retry-all-errors --retry-delay 3 -m 180 -o /dev/null "$HUB_URL/dl/t/$V/$n" && echo "官网存好 $n" || echo "::warning::官网没拿到 $n（用户第一次下载时会再拿）"
done
# 电脑版安装包（7.1.1 起，没有就跳过）
curl -fsS --retry 3 --retry-all-errors --retry-delay 3 -m 180 -o /dev/null "$HUB_URL/app/pc-setup.exe" && echo "官网存好电脑版" || echo "::warning::官网没拿到电脑版安装包"
for n in hot.tar.gz SHA256SUMS SHA256SUMS.sig2; do curl -fsS --retry 3 --retry-all-errors --retry-delay 3 -m 120 -o /dev/null "$HUB_URL/dl/h/hot-$B-0/$n" || echo "::warning::官网没拿到 hot-$B-0/$n"; done
