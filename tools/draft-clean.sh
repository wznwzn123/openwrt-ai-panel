#!/bin/bash
# 存草稿以前：同一个标签的旧草稿删掉（GitHub 允许同一个标签有好几份草稿，留着零点就不知道公开哪一份）；已经公开过的不动、停下
# 用法：tools/draft-clean.sh <标签>…（要 GH_TOKEN、GH_REPO）
set -euo pipefail
for t in "$@"; do
	gh api --paginate "repos/$GH_REPO/releases?per_page=100" --jq ".[] | select(.tag_name == \"$t\") | [.id, .draft] | @tsv" | while read -r id d; do
		[ "$d" = true ] || { echo "::error::$t 已经公开发过了"; exit 1; }
		gh api -X DELETE "repos/$GH_REPO/releases/$id"; echo "删掉旧草稿 $t（$id）"
	done
done
