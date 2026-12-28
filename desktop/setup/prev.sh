#!/bin/bash
# 电脑版从上一次发布到现在改没改（.github/workflows/pc.yml 叫它，也能单独试）。要 GH_TOKEN、GH_REPO、VERSION（这次要发的）、PUB（公钥）、完整的 git 标签
# 写到 GITHUB_OUTPUT：build=true 要重新打包、ver=这次的版本；build=false 沿用 prev 那次发布里的两个文件，ver=那时的电脑版版本
# 上一次的：带 pc-version.json 的正式版或尝鲜版（v 开头）里，比这次小的最大的那个。它的签名必须用现在这把公钥验得过，不然装着旧版的人收不到更新，停下
set -euo pipefail
O=${GITHUB_OUTPUT:-/dev/stdout}; V=${VERSION#v}; cd "$(dirname "$0")/../.."
P=$(gh api --paginate "repos/$GH_REPO/releases?per_page=100" --jq '.[] | select(.draft == false and (.tag_name | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$")) and any(.assets[]; .name == "pc-version.json")) | .tag_name' | sed 's/^v//' | while read -r t; do [ "$t" != "$V" ] && [ "$(printf '%s\n%s\n' "$t" "$V" | sort -V | tail -1)" = "$V" ] && echo "$t" || :; done | sort -V | tail -1)
if [ -z "$P" ]; then echo "::notice::以前没发过电脑版，打 $V"; { echo build=true; echo "ver=$V"; echo prev=; } >> "$O"; exit 0; fi
T=$(mktemp -d); gh release download "v$P" -R "$GH_REPO" -p pc-version.json -D "$T"
node desktop/setup/sign.mjs --check "$PUB" "$T/pc-version.json" > /dev/null
W=$(jq -r '.info | fromjson | .version' "$T/pc-version.json"); rm -rf "${T:?}"
# 会编进程序的：desktop/ 里除了测试、更新说明、公钥，加上第一页
if git diff --quiet "v$P" HEAD -- desktop android/app/src/main/assets/home.html ':!desktop/test' ':!desktop/notes.md' ':!desktop/update.pub' ':!desktop/.gitignore'; then
	echo "::notice::电脑版从 v$P 到现在没改，沿用 $W"; { echo build=false; echo "ver=$W"; echo "prev=v$P"; } >> "$O"; exit 0
fi
if git diff --quiet "v$P" HEAD -- desktop/notes.md; then echo "::error::电脑版改了，desktop/notes.md（更新提示里显示的内容）还是上一版的，写好再发"; exit 1; fi
echo "::notice::电脑版从 v$P 到现在改过，打 $V"; { echo build=true; echo "ver=$V"; echo "prev=v$P"; } >> "$O"
