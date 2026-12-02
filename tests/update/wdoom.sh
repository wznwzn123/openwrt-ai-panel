#!/bin/sh
# 看门狗：内存耗尽只记一条（用户 12/02 19:00 收到「内存耗尽」和「内核报错了」两条，其实是同一次）
# 内核内存耗尽时打的那一段里有 Call trace，不再另算一次内核报错；标题写清楚结束了哪个程序；跟内存耗尽无关的内核报错照旧算
# 用法：sh tests/update/wdoom.sh
set -u
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT
WD=$(cd "$(dirname "$0")/../.." && pwd)/src/bin/cmcp-watchdog
pass=0; fail=0
ok() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; fi; }
# 从看门狗里取出 KERR_RE 和 kerr_lines、取被结束程序名字的那几行，配上假的 dmesg 单独跑
eval "$(grep -E '^KERR_RE=' "$WD")"
eval "$(grep -E '^kerr_lines\(\)' "$WD")"
dmesg() { cat "$W/dmesg"; }
cat > "$W/dmesg" <<'EOF'
[672939.778063] kmodloader: done loading kernel modules from /etc/modules.d/*
[1033280.445912] ucode invoked oom-killer: gfp_mask=0x140dca(GFP_HIGHUSER_MOVABLE|__GFP_COMP|__GFP_ZERO), order=0, oom_score_adj=0
[1033280.445985] CPU: 0 UID: 0 PID: 5393 Comm: ucode Tainted: G           O       6.12.108 #0
[1033280.445998] Hardware name: JDCloud RE-SS-01 (DT)
[1033280.446002] Call trace:
[1033280.446006]  dump_backtrace.part.0+0x98/0xc4
[1033280.446142] Mem-Info:
[1033281.747088] oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=/,mems_allowed=0,global_oom,task_memcg=/,task=clash,pid=16153,uid=0
[1033281.757612] Out of memory: Killed process 16153 (clash) total-vm:1392824kB, anon-rss:35196kB, file-rss:0kB, shmem-rss:0kB, UID:0 pgtables:356kB oom_score_adj:0
EOF
ok '内存耗尽那一段里的 Call trace 不算内核报错' '[ "$(kerr_lines | grep -c .)" = 0 ]'
kn=$(dmesg 2>/dev/null | grep -o -i 'killed process [0-9]* ([^)]*)' | tail -n 1 | sed 's/.*(\(.*\))/\1/')
ok '取到被结束的程序名字 clash' '[ "$kn" = clash ]'
ok '看门狗里取名字的写法跟这里一样' 'grep -qF "grep -o -i '"'"'killed process [0-9]* ([^)]*)'"'"'" "$WD"'
ok '标题写「内存不够，系统结束了 …」' 'grep -q "内存不够，系统结束了 \$kl" "$WD"'
ok 'clash 写成「代理插件名 内核（clash）」' 'grep -q "clash|mihomo\*|sing-box.*kl=\"\${PXNAME:-代理插件} 内核（\$kn）\"" "$WD"'
# 后面又来一次跟内存无关的内核报错：照旧算
cat >> "$W/dmesg" <<'EOF'
[1043281.000001] ath11k c000000.wifi: firmware crashed: MHI_CB_EE_RDDM
[1043281.000002] WARNING: CPU: 1 PID: 0 at net/core/dev.c:123
EOF
ok '内存耗尽以后别的内核报错照旧算（2 条）' '[ "$(kerr_lines | grep -c .)" = 2 ]'
# 内存耗尽前面就有的内核报错也照旧算
printf '%s\n' '[1.000001] WARNING: CPU: 0 PID: 1 at kernel/x.c:1' > "$W/d2"; cat "$W/dmesg" >> "$W/d2"; mv "$W/d2" "$W/dmesg"
ok '内存耗尽之前的内核报错也算（3 条）' '[ "$(kerr_lines | grep -c .)" = 3 ]'
# 内存耗尽那一段没打完（没有 Killed process）：最多跳 400 行，后面的照旧算
{ printf '%s\n' '[2.0] x invoked oom-killer: gfp_mask=0' '[2.1] Call trace:'; i=0; while [ $i -lt 405 ]; do echo "[2.$i] line $i"; i=$((i+1)); done; echo '[3.0] Call trace:'; } > "$W/dmesg"
ok '没打完的内存耗尽那一段最多跳 400 行，后面的 Call trace 照旧算' '[ "$(kerr_lines | grep -c .)" = 1 ]'
sh -n "$WD" && ok '看门狗语法没问题' true
echo "通过 $pass/$((pass+fail))"
[ "$fail" = 0 ]
