#!/bin/bash
# 重新打包（7.1.1，用户 12/28 23:06、12/29 23:5x 定）：先发的尝鲜版打了几个补丁，转正式版以前用现在的代码重新打一次安装包，版本号不变，
# 新装的和尝鲜的是同一份。release.yml 的「重新打包」叫它。电脑版、安卓 App 没改，还是原来那两个文件，这里不碰
# 用法：tools/repack.sh check v7.1.1   打包以前：发布还是尝鲜版，最后那个尝鲜补丁发了
#       tools/repack.sh same v7.1.1    打好以后：dist/ 里每个安装包的程序跟最后那个补丁一个字节都不差
#       tools/repack.sh save v7.1.1 目录   换以前把发布里现在的安装包存一份（换坏了能放回去）
#       tools/repack.sh swap v7.1.1    换掉发布里的安装包、校验值和签名，逐个核对，再把标签移到这个提交（GITHUB_SHA）。没换完再运行一次会接着换
# 要求：GH_TOKEN、GH_REPO（GitHub Actions 里现成的）
set -euo pipefail
A=$1; V=$2; R=$GH_REPO; cd "$(dirname "$0")/.."
die() { echo "::error::$*"; exit 1; }
K=$(sh tools/hot-in.sh "$V"); [ -n "$K" ] || die "cloud/hotver.js 的 HOT_IN 里没有 $V：不知道安装包里带到第几个补丁"
H="hot-${V#v}-$K"; T=$(mktemp -d); trap 'rm -rf "${T:?}"' EXIT
# 发布里归这里换的文件
mine() { grep -E '^(openwrt-claude-panel.*\.tar\.gz|SHA256SUMS(\.sig2?)?)$'; }
rel() { gh api "repos/$R/releases/tags/$1" > "$T/$2" || die "读不到 $1"; }
pre() { # 只换尝鲜版的：正式版已经有人在装，换了会对不上
	rel "$V" r
	[ "$(jq -r .draft "$T/r")" = false ] && [ "$(jq -r .prerelease "$T/r")" = true ] || die "$V 不是尝鲜版（预发布），不换"
}
case "$A" in
check)
	pre; rel "$H" h
	for f in hot.tar.gz SHA256SUMS SHA256SUMS.sig2; do jq -e --arg f "$f" '.assets[] | select(.name == $f and .state == "uploaded")' "$T/h" >/dev/null || die "$H 里没有 $f"; done
	gh api "repos/$R/releases/tags/hot-${V#v}-$((K + 1))" >/dev/null 2>&1 && die "已经有第 $((K + 1)) 个补丁了，安装包只带到第 $K 个：先改 cloud/hotver.js 的 HOT_IN"
	echo "$V 是尝鲜版，$H 发了，可以重新打包" ;;
same)
	gh release download "$H" -R "$R" -p hot.tar.gz -p SHA256SUMS -D "$T/h"; (cd "$T/h" && sha256sum -c SHA256SUMS >/dev/null) || die "$H 下载不完整"
	mkdir "$T/p" && tar xzf "$T/h/hot.tar.gz" -C "$T/p"
	[ "$(jq -r '.base + "-" + (.n | tostring)' "$T/p/hot.json")" = "${V#v}-$K" ] || die "$H 里写的不是这个版本"
	n=0
	for z in dist/openwrt-claude-panel*.tar.gz; do
		rm -rf "${T:?}/z"; mkdir "$T/z"; tar xzf "$z" -C "$T/z"; D="$T/z/openwrt-claude-panel"
		grep -qx "PKG_HOT=$K" "$D/EDITION" && grep -qx "PKG_VER=${V#v}" "$D/EDITION" || die "${z##*/} 的 EDITION 不对：$(tr '\n' ' ' < "$D/EDITION")"
		m=0
		while read -r f; do
			case "$f" in
				www-claude-mcp/*) g="src/www/${f#www-claude-mcp/}" ;;
				usr/share/ucode/cmcp/lib.uc) g=src/lib/lib.uc ;;
				usr/sbin/cmcp-luci-gate) g=src/etc/luci-gate ;;
				usr/sbin/cmcp-uninstall) g=uninstall.sh ;;
				usr/sbin/*) g="src/bin/${f#usr/sbin/}" ;;
				etc/claude-mcp/remote.json) g=src/etc/remote.json ;;
				*) die "补丁里有认不出的文件 $f" ;;
			esac
			cmp -s "$T/p/root/$f" "$D/$g" || die "${z##*/} 里的 $g 跟 $H 的不一样"
			m=$((m + 1))
		done < <(cd "$T/p/root" && find . -type f | sed 's|^\./||' | sort)
		[ "$m" -gt 10 ] || die "$H 里只有 $m 个文件"
		n=$((n + 1)); echo "${z##*/}：$m 个程序文件跟 $H 一样"
	done
	[ "$n" -ge 6 ] || die "只打出 $n 个安装包" ;;
save)
	pre; mkdir -p "$3"; jq -r '.assets[].name' "$T/r" | mine | while read -r f; do gh release download "$V" -R "$R" -p "$f" -D "$3" --clobber; done; ls -la "$3" ;;
swap)
	SHA=$GITHUB_SHA; pre; ID=$(jq -r .id "$T/r")
	(cd dist && ls) | mine | sort > "$T/new"; jq -r '.assets[].name' "$T/r" | mine | sort > "$T/old"
	# 上次换到一半的，发布里会少几个，多出来的不行
	[ -z "$(comm -13 "$T/new" "$T/old")" ] || die "发布里有、这次没打出来的：$(comm -13 "$T/new" "$T/old" | tr '\n' ' ')"
	grep -qx SHA256SUMS.sig2 "$T/new" || die "没有签名"; grep -qx SHA256SUMS.sig "$T/old" && ! grep -qx SHA256SUMS.sig "$T/new" && die "原来有旧密钥的签名，这次没有"
	(cd dist && sha256sum -c SHA256SUMS >/dev/null) || die "dist 里的安装包跟校验值对不上"
	jq -r '.assets[] | [.name, .digest] | @tsv' "$T/r" | sort > "$T/a0"
	while read -r f; do gh release upload "$V" "dist/$f" -R "$R" --clobber; done < "$T/new"
	rel "$V" r; [ "$(jq -r .id "$T/r")" = "$ID" ] || die "发布换成另一个了"
	while read -r f; do
		[ "$(jq -r --arg f "$f" '.assets[] | select(.name == $f and .state == "uploaded") | .digest' "$T/r")" = "sha256:$(sha256sum "dist/$f" | cut -d' ' -f1)" ] || die "$f 换上去以后对不上"
	done < "$T/new"
	# 没归这里换的（App、电脑版、它们的版本文件）一个字节都不能动
	jq -r '.assets[] | [.name, .digest] | @tsv' "$T/r" | sort > "$T/a1"
	diff <(grep -vE '^(openwrt-claude-panel|SHA256SUMS)' "$T/a0") <(grep -vE '^(openwrt-claude-panel|SHA256SUMS)' "$T/a1") || die "别的文件变了"
	echo "::notice::换好 $(wc -l < "$T/new") 个文件"
	# 标签移到打包的这个提交：GitHub 上的源代码、安装包的来源证明对得上
	if [ "$(gh api "repos/$R/git/ref/tags/$V" --jq .object.sha)" != "$SHA" ]; then gh api -X PATCH "repos/$R/git/refs/tags/$V" -f sha="$SHA" -F force=true --jq .object.sha >/dev/null || die "标签没移成"; fi
	rel "$V" r; [ "$(jq -r .id "$T/r")" = "$ID" ] && [ "$(jq -r .prerelease "$T/r")" = true ] && [ "$(jq -r .draft "$T/r")" = false ] || die "移完标签以后发布不对了"
	echo "::notice::$V 的标签在 ${SHA:0:7}，还是尝鲜版" ;;
*) die "不认识 $A" ;;
esac
