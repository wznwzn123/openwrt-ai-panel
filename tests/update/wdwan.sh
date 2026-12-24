#!/bin/sh
# 看门狗认宽带（用户 11/30 18:0x：以前只认叫 wan 的接口，旁路由、只用无线中继上网的路由器一直报「宽带断了、外网不通」，
# DNS 不查、隧道断了不自动重启、节点不自动换；弹窗定跟 -9 一起修）
# 外网口 = network.wan + 防火墙 wan 区域里的接口（去掉只管 IPv6 的）；一个连着就正常；都没连着但默认路由经网关走别的网口 = 旁路由，也正常
# 用法：sh tests/update/wdwan.sh
set -u
. "$(dirname "$0")/nonet.inc"
W=$(mktemp -d); [ -n "${KEEPW:-}" ] && echo "W=$W"
WD=$(cd "$(dirname "$0")/../.." && pwd)/src/bin/cmcp-watchdog
pass=0; fail=0
ok() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; echo "   $(cat "$W/last" 2>/dev/null | head -c 600)"; fi; }
mkdir -p "$W/bin" "$W/uci" "$W/ifs" "$W/ns"
# 假 uci：get 键 → $W/uci/键；show firewall → $W/uci/show.firewall
cat > "$W/bin/uci" <<EOF
#!/bin/sh
[ "\$1" = -q ] && shift
case "\$1" in
get) cat "$W/uci/\$2" 2>/dev/null || exit 1 ;;
show) cat "$W/uci/show.\$2" 2>/dev/null || exit 1 ;;
*) exit 1 ;;
esac
EOF
# 假 ubus：call network.interface.<名字> status → $W/ifs/<名字>（没有这个文件 = 没有这个接口）
cat > "$W/bin/ubus" <<EOF
#!/bin/sh
[ "\$1" = call ] || exit 1
n=\${2#network.interface.}
[ -f "$W/ifs/\$n" ] || { echo 'Command failed: Not found' >&2; exit 4; }
cat "$W/ifs/\$n"
EOF
# 假 jsonfilter：只认看门狗用到的两种写法
cat > "$W/bin/jsonfilter" <<'EOF'
#!/usr/bin/env python3
import json, sys
e = sys.argv[sys.argv.index('-e') + 1]
try: d = json.load(sys.stdin)
except Exception: sys.exit(1)
if e == '@.up': print('true' if d.get('up') else 'false')
elif e.startswith('@.route['):
    for r in d.get('route', []):
        if r.get('target') == '0.0.0.0': print(r.get('nexthop', ''))
EOF
printf '#!/bin/sh\necho "Nov 30 18:00:01 netifd: Interface '"'"'wan'"'"' has link connectivity loss"\n' > "$W/bin/logread"
# 假 nslookup：都能解析（这里不测 DNS，只看外网通了以后 DNS 会不会查）
printf '#!/bin/sh\n[ "${1#-type=}" != "$1" ] && shift\necho "$1 $2" >> %s/ns.calls\nprintf "Server:\\t%%s\\n\\nName:\\t%%s\\nAddress: 1.2.3.4\\n" "$2" "$1"\n' "$W" > "$W/bin/nslookup"
chmod 755 "$W/bin/"*
# 假官网 记下心跳（看门狗把系统目录排在 PATH 前面，换不掉 curl）
PORT=$((20000 + ($$ + 7) % 20000))
python3 -c '
import http.server, sys
W = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        b = self.rfile.read(int(self.headers.get("content-length") or 0))
        if "/beat/" in self.path: open(W + "/beat.json", "wb").write(b)
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(b"{\"ok\":true,\"m\":0}")
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[2])), H).serve_forever()
' "$W" "$PORT" &
SRV=$!
trap 'kill $SRV 2>/dev/null; [ -n "${KEEPW:-}" ] || rm -rf "${W:?}"' EXIT
sleep 1
echo '192.168.1.1/24' > "$W/uci/network.lan.ipaddr"
{ echo '  sl  local_address rem_address   st'; echo '   0: 0100007F:0035 00000000:0000 07'; } > "$W/udp"; : > "$W/udp6"
echo 'nameserver 127.0.0.1' > "$W/resolv"

# 场景：$1 防火墙 wan 区域的接口；$2 各接口 名字:协议:连没连（1/0）；$3 默认路由 「网口 网关十六进制」（空 = 没有）
setup() {
	rm -f "$W/uci/network."*.proto "$W/ifs/"*
	printf "firewall.@zone[0]=zone\nfirewall.@zone[0].name='lan'\nfirewall.@zone[0].network='lan'\nfirewall.@zone[1]=zone\nfirewall.@zone[1].name='wan'\nfirewall.@zone[1].network='%s'\n" "$1" > "$W/uci/show.firewall"
	echo "$1" > "$W/uci/firewall.@zone[1].network"
	for x in $2; do
		n=${x%%:*}; r=${x#*:}; p=${r%%:*}; u=${r#*:}
		[ -n "$p" ] && echo "$p" > "$W/uci/network.$n.proto"
		if [ "$u" = 1 ]; then printf '{"up": true, "route": [{"target": "0.0.0.0", "mask": 0, "nexthop": "10.9.8.1"}]}' > "$W/ifs/$n"
		else printf '{"up": false, "route": []}' > "$W/ifs/$n"; fi
	done
	{ printf 'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n'
	  printf 'br-lan\t0001A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0\n'
	  [ -n "$3" ] && printf '%s\t00000000\t%s\t0003\t0\t0\t%s\t00000000\t0\t0\t0\n' ${3%% *} ${3#* } "${4:-0}"
	  # 没有网关的拒绝路由（有的固件加的兜底）：不算默认路由
	  printf 'lo\t00000000\t00000000\t0201\t0\t0\t9999\t00000000\t0\t0\t0\n'; } > "$W/route"
}
run() { # 跑两轮；$1 场景目录；$2 = 外网 ping 通不通（1/0）；$3 = 网关 ping 通不通
	rm -f "$W/beat.json" "$W/ns.calls"; mkdir -p "$W/$1"; printf 'URL=http://127.0.0.1:%s\nRKEY=rk\n' "$PORT" > "$W/$1/cloud.conf"
	for i in 1 2; do
		[ -f "$W/$1/state" ] && sed -i 's/BEAT_T=[0-9]*/BEAT_T=0/' "$W/$1/state"
		PATH="$W/bin:$PATH" WD_DIR="$W/$1" WD_STATE="$W/$1/state" DRYRUN=1 WD_NSTO=1 WD_UDP="$W/udp $W/udp6" WD_RESOLV="$W/resolv" WD_ANNURL="file://$W/none" WD_ROUTE="$W/route" \
			WD_HOT=/bin/true FAKE_NET=${2:-1} FAKE_GW=${3:-1} FAKE_TPID=123 FAKE_READY=4 FAKE_CLASH=1 FAKE_PANEL=1 FAKE_OOM=0 FAKE_KERR=0 \
			sh "$WD" once > "$W/last" 2>&1
		rmdir /tmp/cmcp_wd.lock 2>/dev/null
	done
	sleep 1.5
}
st() { sed -n "s/^.*$2=\"\{0,1\}\([^\";]*\)\"\{0,1\}.*$/\1/p" "$W/$1/state" | head -n 1; }
evs() { cat "$W/$1/events.log" 2>/dev/null; }

# ---- 1. 普通路由器：wan 连着 ----
setup 'wan wan6' 'wan:dhcp:1 wan6:dhcpv6:1' 'wan 0105A8C0'
run a
ok '普通路由器：宽带、外网正常，WANIF=wan' '[ "$(st a WAN)" = ok ] && [ "$(st a NET)" = ok ] && [ "$(st a WANIF)" = wan ]'
ok '外网通了就查 DNS' '[ -s "$W/ns.calls" ] && [ "$(st a DNS)" = ok ]'
ok '心跳：宽带、外网 ok' 'grep -q "\"wan\":\"ok\"" "$W/beat.json" && grep -q "\"net\":\"ok\"" "$W/beat.json"'

# ---- 2. 旁路由：没有 wan 接口（只剩防火墙区域里的名字），默认路由经网关走 br-lan ----
setup 'wan wan6' '' 'br-lan 0101A8C0'
run b
ok '旁路由（没有 wan 接口）：不报宽带断了、外网不通，WANIF=none' '[ "$(st b WAN)" = ok ] && [ "$(st b NET)" = ok ] && [ "$(st b WANIF)" = none ] && ! evs b | grep -q "\"kind\":\"wan\""'
ok '旁路由：DNS 照常查' '[ -s "$W/ns.calls" ] && [ "$(st b DNS)" = ok ]'
ok '旁路由：心跳宽带、外网 ok' 'grep -q "\"wan\":\"ok\"" "$W/beat.json" && grep -q "\"net\":\"ok\"" "$W/beat.json"'

# ---- 3. 旁路由：wan 接口还留着（默认配置没删）、没插线，默认路由走 br-lan ----
setup 'wan wan6' 'wan:dhcp:0 wan6:dhcpv6:0' 'br-lan 0101A8C0'
run c
ok '旁路由（wan 留着没插线）：也算正常' '[ "$(st c WAN)" = ok ] && [ "$(st c WANIF)" = none ] && ! evs c | grep -q "宽带断开"'

# ---- 4. 面板加的无线中继 wan 没插线，wwan 连着 ----
setup 'wan wan6 wwan' 'wan:dhcp:0 wan6:dhcpv6:0 wwan:dhcp:1' 'phy0-sta0 0101A8C0'
run d
ok '只用无线中继上网：宽带正常，WANIF=wwan' '[ "$(st d WAN)" = ok ] && [ "$(st d WANIF)" = wwan ] && ! evs d | grep -q "宽带断开"'

# ---- 5. 多拨：wan 断了，wan2 连着 ----
setup 'wan wan2 wan6' 'wan:pppoe:0 wan2:pppoe:1 wan6:dhcpv6:0' 'pppoe-wan2 0A0A0A0A'
run e
ok '多个外网口：有一个连着就正常' '[ "$(st e WAN)" = ok ] && [ "$(st e WANIF)" = wan2 ]'

# ---- 6. 真断了：wan 没连着、没有默认路由（只剩只管 IPv6 的 wan6 连着、一条拒绝路由）----
setup 'wan wan6' 'wan:dhcp:0 wan6:dhcpv6:1' ''
run f 0 0
ok '真断了：宽带断开、外网不通' '[ "$(st f WAN)" = down ] && [ "$(st f NET)" = down ] && [ -z "$(st f WANIF)" ]'
ok '记录：宽带断开（WAN 口无连接）带网口日志' 'evs f | grep -q "宽带断开（WAN 口未连接）" && evs f | grep -q "connectivity loss"'
ok '只管 IPv6 的 wan6 连着不算宽带' '[ "$(st f WAN)" = down ]'
ok '没有网关的拒绝路由不算默认路由' '[ "$(st f WAN)" = down ]'
ok '外网不通时不查 DNS' '[ ! -s "$W/ns.calls" ]'
# 恢复
setup 'wan wan6' 'wan:dhcp:1 wan6:dhcpv6:1' 'wan 0105A8C0'
run f
ok '恢复：记「宽带恢复连接」「外网恢复」' 'evs f | grep -q "宽带已恢复" && evs f | grep -q "外网已恢复" && [ "$(st f WAN)" = ok ] && [ "$(st f WANIF)" = wan ]'

# ---- 7. 普通路由器宽带连着、外网不通：网关用 wan 接口给的 ----
setup 'wan wan6' 'wan:dhcp:1' 'wan 0105A8C0'
run g 0 1
ok '宽带连着上不了外网：写网关（wan 接口给的）' 'evs g | grep -q "宽带已连接 但无法访问外网" && evs g | grep -q "网关 10.9.8.1 可连接"'
run g2 0 0
ok '连不上光猫：写网关' 'evs g2 | grep -q "无法连接上级路由器或光猫（网关 10.9.8.1 无响应）"'

# ---- 8. 旁路由外网不通：说主路由，网关用默认路由的 ----
setup 'wan wan6' '' 'br-lan 0101A8C0'
run h 0 1
ok '旁路由外网不通：「主路由能连上，但上不了外网」，网关 192.168.1.1' 'evs h | grep -q "主路由可连接 但无法访问外网" && evs h | grep -q "网关 192.168.1.1 可连接"'
ok '旁路由外网不通：宽带不算断' '[ "$(st h WAN)" = ok ] && [ "$(st h NET)" = down ] && ! evs h | grep -q "宽带断开"'
run h2 0 0
ok '连不上主路由：写网关和「这台是旁路由」' 'evs h2 | grep -q "无法连接主路由（网关 192.168.1.1 无响应）" && evs h2 | grep -q "这台是旁路由"'

# ---- 9. 两条默认路由：取跳数小的 ----
setup 'wan wan6' '' 'br-lan 0101A8C0' 20
printf 'br-lan2\t00000000\t0201A8C0\t0003\t0\t0\t5\t00000000\t0\t0\t0\n' >> "$W/route"
run i 0 0
ok '两条默认路由取跳数小的那条的网关' 'evs i | grep -q "网关 192.168.1.2 无响应"'

# ---- 10. 防火墙里没有叫 wan 的区域、也没有 network.wan：只看默认路由 ----
printf "firewall.@zone[0]=zone\nfirewall.@zone[0].name='lan'\n" > "$W/uci/show.firewall"; rm -f "$W/uci/network."*.proto "$W/ifs/"*
run j
ok '没有 wan 区域：有默认路由就正常' '[ "$(st j WAN)" = ok ] && [ "$(st j WANIF)" = none ]'

# ---- 11. 状态文件面板读得出 WANIF ----
ok '状态文件有 WANIF（面板用）' 'grep -q "^WANIF=\"none\"$" "$W/j/state"'

echo
echo "通过 $pass/$((pass + fail))"
[ "$fail" = 0 ]
