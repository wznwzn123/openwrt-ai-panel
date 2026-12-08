#!/bin/sh
# 12/08：托管版开通请求的 JSON（install.sh 里 REGJ= 那一行）：AI 版、本地版都要是合法 JSON、安装码带到（本地版以前多了反斜杠，官网读不到安装码）
cd "$(dirname "$0")/../.." || exit 1
L=$(grep -m1 '^[[:space:]]*REGJ=' install.sh) || { echo "✗ install.sh 里找不到 REGJ="; exit 1; }
pass=0; fail=0
for SH in sh bash "busybox sh"; do
	command -v ${SH%% *} >/dev/null 2>&1 || continue
	for LOCAL in 0 1; do
		J=$($SH -c "inv=YMKHQAD7RZ; nm=Kwrt; md='JDCloud RE-SS-01'; RID=0123456789abcdef; LOCAL=$LOCAL; $L"'; printf %s "$REGJ"')
		if printf '%s' "$J" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(j.invite!=="YMKHQAD7RZ"||j.local!==(process.argv[1]==="1"?true:undefined))process.exit(1)})' "$LOCAL" 2>/dev/null; then
			echo "✓ $SH 本地版=$LOCAL：合法 JSON、带着安装码"; pass=$((pass+1))
		else echo "✗ $SH 本地版=$LOCAL：$J"; fail=$((fail+1)); fi
	done
done
echo "通过 $pass/$((pass+fail))"; [ $fail = 0 ]
