#!/bin/bash
# 到点转正式版（用户 12/26 定：7.1.1 要 2027 年 1 月 1 日 00:00 整发出；12/28 改成先发尝鲜版）。release.yml 的「到点转正式版」叫它，也能单独试
# 草稿、尝鲜版（预发布）都行：草稿要是这个提交打的；尝鲜版可以是更早的提交打的（后面又加了补丁的提交），main 快进到现在这个提交
# 用法：tools/golive.sh <版本标签> <V0 标签> <到点的时间，date 认的写法> <快进哪个分支> <提交号>
#   只看对不对、不等不公开：CHECK=1 tools/golive.sh …（离到点多久都能查）
# 要求：GH_TOKEN、GH_REPO（GitHub Actions 里现成的）。草稿或尝鲜版要先做好
# 尝鲜版（预发布）直接转正式版，GitHub 的发布日期还是尝鲜那天；用户 12/30 定要写到点那天：到点前 2 秒先收回成草稿，到点再公开，日期就是到点那一刻（文件、标签都不变）。
# 收回以后机器坏了：再运行一次，认得出是收回的，接着公开
# 到点那一刻同时做三件：公开正式版（设成最新）、公开 V0、把分支快进到这个提交。哪件没成就重试，都成了再核对一遍；取消这次运行就不会发
set -uo pipefail
V=$1; H=$2; AT=$(date -d "$3" +%s) || exit 1; BR=$4; SHA=$5; R=$GH_REPO; NEED=${NEED:-router-panel.apk app-version.json SHA256SUMS SHA256SUMS.sig2 OpenWrt-AI-Panel-Setup.exe pc-version.json}
say() { echo "$*"; }; note() { echo "::notice::$*"; }; die() { echo "::error::$*"; exit 1; }
hm() { TZ=Asia/Taipei date -d "@${1%.*}" '+%-m 月 %-d 日 %H:%M:%S'; }
tmp=$(mktemp -d)
# 1. 草稿或尝鲜版：每个标签只能有一份，要的文件都在、都传完了
find_draft() { # 标签 → 编号
	gh api --paginate "repos/$R/releases?per_page=100" --jq ".[] | select(.tag_name == \"$1\") | [.id, .draft] | @tsv" > "$tmp/l" || return 1
	local n; n=$(wc -l < "$tmp/l"); [ "$n" = 1 ] || { say "$1 找到 $n 份，应该正好 1 份"; return 1; }
	awk '{print $1}' "$tmp/l"
}
ID=$(find_draft "$V") || die "$V 不对：$ID"
HID=$(find_draft "$H") || die "$H 不对：$HID"
check() { # 编号 要的文件…
	local id=$1; shift
	gh api "repos/$R/releases/$id" > "$tmp/r" || die "读不到 $id"
	local t c st; t=$(jq -r .tag_name "$tmp/r"); c=$(jq -r .target_commitish "$tmp/r")
	if [ "$c" != "$SHA" ]; then
		# 公开过又收回的草稿（上一次运行收回以后没来得及公开）有发布时间，从没公开过的没有
		[ "$(jq -r '.draft and .published_at == null' "$tmp/r")" = false ] || die "$t 的草稿不是从这个提交打的：草稿 $c，现在 $SHA"
		st=$(gh api "repos/$R/compare/$c...$SHA" --jq .status) || die "比不了 $t 和这个提交"
		[ "$st" = ahead ] || die "$t 是从 $c 打的，不在现在这个分支里（$st）"
		say "$t 是从 ${c:0:7} 打的，后面又有新的提交，$BR 快进到 ${SHA:0:7}"
	fi
	for f in "$@"; do jq -e --arg f "$f" '.assets[] | select(.name == $f and .state == "uploaded" and .size > 0)' "$tmp/r" >/dev/null || die "$t 里没有 $f"; done
	say "$(jq -r '.tag_name + (if .draft then " 草稿" elif .prerelease then " 预发布" else " 正式版" end) + "，" + (.assets | length | tostring) + " 个文件：" + ([.assets[].name] | join(" "))' "$tmp/r")"
}
check "$ID" $NEED
UNPUB=""; [ "$(jq -r '.prerelease and (.draft | not)' "$tmp/r")" = true ] && UNPUB="/repos/$R/releases/$ID"
# 安装包和校验值是同一次打的；先发尝鲜版又重新打包的版本（cloud/hotver.js 的 HOT_IN），安装包要真的是重新打过的
asset() { gh api -H 'Accept: application/octet-stream' "repos/$R/releases/assets/$(jq -r --arg f "$1" '.assets[] | select(.name == $f) | .id' "$tmp/r")" > "$2" || die "$V 的 $1 下不下来"; }
if jq -e '.assets[] | select(.name == "SHA256SUMS") | .digest // empty' "$tmp/r" >/dev/null; then
	asset SHA256SUMS "$tmp/sums"; n=0
	while read -r h f; do [ "$(jq -r --arg f "$f" '.assets[] | select(.name == $f) | .digest' "$tmp/r")" = "sha256:$h" ] || die "$V 的 $f 跟 SHA256SUMS 对不上"; n=$((n + 1)); done < "$tmp/sums"
	[ "$n" -ge 6 ] || die "$V 的 SHA256SUMS 只有 $n 行"
	say "$n 个安装包跟校验值对得上"
	K=$(sh "$(dirname "$0")/hot-in.sh" "$V")
	if [ -n "$K" ]; then
		asset openwrt-claude-panel.tar.gz "$tmp/pk"; tar xzOf "$tmp/pk" openwrt-claude-panel/EDITION > "$tmp/ed" 2>/dev/null; grep -qx "PKG_HOT=$K" "$tmp/ed" || die "$V 的安装包没带前 $K 个补丁：先运行「重新打包」"
		say "安装包带着前 $K 个补丁"
	fi
fi
check "$HID" ${HNEED:-hot.tar.gz SHA256SUMS SHA256SUMS.sig2}
OLD=$(gh api "repos/$R/git/ref/heads/$BR" --jq .object.sha) || die "读不到分支 $BR"
if [ "$OLD" != "$SHA" ]; then ST=$(gh api "repos/$R/compare/$OLD...$SHA" --jq .status) || die "比不了 $BR 和这个提交"; [ "$ST" = ahead ] || die "$BR 不能直接快进到这个提交（$ST）"; fi
# 2. 时间：机器的钟跟 GitHub 的钟对一下（GitHub 按它自己的钟记发布时间）
off() { # GitHub 比这台机器快几秒。它的时间只到秒，落在发出去和收到之间：问几次，把范围缩小；范围里有 0 就算一样
	# 12/30 假版本试出来的：以前只看收到的那一刻，GitHub 回得慢 4 秒，就当成它的钟慢 4 秒，晚了 4 秒才公开
	local d t0 t1 i lo=-1000000 hi=1000000
	for i in $(seq 1 12); do
		t0=$(date +%s.%N); d=$(curl -sI -m 5 -H "Authorization: Bearer ${GH_TOKEN:-}" https://api.github.com/rate_limit | tr -d '\r' | sed -n 's/^[Dd]ate: //p'); t1=$(date +%s.%N)
		[ -n "$d" ] && d=$(date -d "$d" +%s 2>/dev/null) || continue
		read -r lo hi < <(awk -v l="$lo" -v h="$hi" -v d="$d" -v a="$t0" -v b="$t1" 'BEGIN { x = d - b; y = d + 1 - a; printf "%.3f %.3f\n", (x > l ? x : l), (y < h ? y : h) }')
		sleep 0.3
	done
	awk -v l="$lo" -v h="$hi" 'BEGIN { if (l < -900000 || l > h || (l <= 0 && h >= 0)) print 0; else printf "%.2f", (l + h) / 2 }'
}
NOW=$(date +%s); LEFT=$((AT - NOW))
[ "${CHECK:-}" = 1 ] && [ "$LEFT" -ge -86400 ] && { note "检查通过，没有改动。离 $(hm $AT) 还有 $((LEFT / 60)) 分钟"; exit 0; }
[ "$LEFT" -gt 20700 ] && die "离 $(hm $AT) 还有 $((LEFT / 60)) 分钟，太早了：一次运行最多等 6 小时，到时间前 5 小时 45 分以内再开"
[ "$LEFT" -lt -86400 ] && die "$(hm $AT) 已经过了一天以上，不自动发：要现在发，把时间改成现在"
note "等到台北时间 $(hm $AT) 公开 $V 和 $H，把 $BR 快进到 ${SHA:0:7}。在那以前取消这次运行就不会发"
while :; do
	LEFT=$((AT - $(date +%s))); [ "$LEFT" -le 90 ] && break
	[ "$LEFT" -gt 900 ] && { say "还有 $((LEFT / 60)) 分钟"; sleep 600; } || sleep $((LEFT - 80))
done
O=$(off); case "$O" in ''|*[!0-9.-]*) O=0 ;; esac
say "GitHub 的钟比这台机器快 $O 秒（量出来有几百毫秒误差）"
awk -v o="$O" 'BEGIN { exit !(o > 30 || o < -30) }' && die "这台机器的钟跟 GitHub 差 $O 秒，不对劲，停下"
# 多等 0.05 秒：GitHub 的发布时间只记到秒，不能记成前一秒。GitHub 慢 2 秒以上的，再多等它
T_MS=$(awk -v a="$AT" -v o="$O" 'BEGIN { x = (o < -2) ? -o : 0; printf "%d", (a + 0.05 + x) * 1000 }')
[[ "$T_MS" =~ ^[0-9]{13}$ ]] && [ "$T_MS" -ge "$((AT * 1000))" ] || die "算不出等到什么时候（$T_MS），停下，没有公开"
# 没到时间绝不往下走（12/26 假版本试出来的：以前这里算错，直接往下走，提前 76 秒公开了）。golive_fire.py 里还会再看一次钟
# 3. 到点
B=0; UNPUB=$UNPUB python3 -u "$(dirname "$0")/golive_fire.py" "$T_MS" \
	正式版 PATCH "/repos/$R/releases/$ID" '{"draft":false,"prerelease":false,"make_latest":"true"}' \
	V0 PATCH "/repos/$R/releases/$HID" '{"draft":false,"prerelease":true,"make_latest":"false"}' \
	"$BR" PATCH "/repos/$R/git/refs/heads/$BR" "{\"sha\":\"$SHA\",\"force\":false}" || B=1
[ "$(date +%s)" -ge "$AT" ] || die "钟不对：还没到时间就跑完了"
# 4. 核对
# 收回那一下在 GitHub 那边办得慢，会把已经公开的又变回草稿：连着看两次都是正式版才算，不是就再公开一次
if [ -n "$UNPUB" ]; then
	k=0; for i in 1 2 3 4 5 6 7 8 9 10; do
		if [ "$(gh api "repos/$R/releases/$ID" --jq '"\(.draft) \(.prerelease)"')" = "false false" ]; then k=$((k + 1)); [ $k -ge 2 ] && break
		else k=0; say "$V 不是正式版，再公开一次"; gh api -X PATCH "repos/$R/releases/$ID" -F draft=false -F prerelease=false -f make_latest=true --jq .tag_name >/dev/null; fi
		sleep "${NAP:-3}"
	done
fi
for i in 1 2 3 4 5 6; do
	L=$(gh api "repos/$R/releases/latest" --jq .tag_name 2>/dev/null); [ "$L" = "$V" ] && break; sleep 2
done
for x in "$ID" "$HID"; do
	gh api "repos/$R/releases/$x" > "$tmp/r" || { B=1; continue; }
	P=$(jq -r .published_at "$tmp/r"); D=$(($(date -d "$P" +%s) - AT)); [ "$(jq -r .draft "$tmp/r")" = false ] || B=1
	[ "$x" != "$ID" ] || [ "$(jq -r .prerelease "$tmp/r")" = false ] || { B=1; say "$V 还是预发布"; }
	note "$(jq -r .tag_name "$tmp/r") 发布时间 $(hm "$(date -d "$P" +%s)")，差 $D 秒"
done
M=$(gh api "repos/$R/git/ref/heads/$BR" --jq .object.sha); [ "$M" = "$SHA" ] || { B=1; say "$BR 没到 $SHA"; }
[ "$L" = "$V" ] || { B=1; say "最新正式版显示的是 $L"; }
rm -rf "${tmp:?}"
[ $B = 0 ] || die "没全部成功，看上面哪一步没成。重新运行这个任务会接着做"
note "$V 是正式版了，$BR 在 ${SHA:0:7}"
