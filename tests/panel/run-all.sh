#!/bin/sh
# 路由器面板全套浏览器测试（Playwright + 模拟的路由器接口 mock.js，不需要真路由器）
# 用法：sh tests/panel/run-all.sh            全部跑一遍，每个测试一行结果，最后打印 ALLDONE
#       sh tests/panel/run-all.sh notice chat 只跑指定的几个
# 截图放在 tests/panel/shots/（不进仓库）
# PANEL_WWW=某个目录 → 测那个目录里的面板（比如打包后精简过的那份：dist/tmp/.../src/www）
# 默认是加速模式（fast.js：动画 1 毫秒、1 秒以下的等待改成等动画停）；PANEL_REAL=1 用真动画（发正式版前再跑一遍全套）
cd "$(dirname "$0")" || exit 1
mkdir -p shots
ALL="main live todo dock me devname devcard heic busytext aiask oldbrowser cssfallback wifi guest plan own qnode quickedit lan edition apps store ndiag mon pf wan lanset wisp rl oaf sched svcsw fwup split splitpx sidesw apphome nikki subflow xpage hotui tour relay fileconflict leak topbar bigtitle svc auto pxs logincode update ufail updbanner verfix run nav side motion711 net dash wd toast push swpush asw pause traf menu sc back speed bk quick lock loginpw lfull sec daily lite theme hosted applan pair rotate svcexp barcolor smallfix forcepage fbreply notice chat files offline layout lay kylay kgneg kaguya kyweb kysub aichat aicnet openapi talk aiset aiweb"
[ $# -gt 0 ] && ALL="$*"
echo "模式：$([ "$PANEL_REAL" = 1 ] && echo 真动画 || echo 加速)"
T0=$(date +%s)
for t in $ALL; do
	s=$(date +%s)
	a=""; [ $t = offline ] && a=${PANEL_WWW:-../../src/www}/panel/sw.js
	r=$(timeout 1800 node -r ./batch-shim.js $t.js $a 2>&1 | grep -E "^通过|[0-9]+/[0-9]+ 通过|✗|Error" | head -3 | tr '\n' ' ')
	echo "$t: $(( $(date +%s) - s ))s $r" | cut -c1-220
done
echo "共 $(( $(date +%s) - T0 ))s"
echo ALLDONE
