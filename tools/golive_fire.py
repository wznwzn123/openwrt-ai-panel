# tools/golive.sh 到点那一下：几个请求提前 5 秒把连接建好，到时间同时发出去（临时建连接会让 GitHub 记晚 1 秒）
# 环境变量 UNPUB=/repos/…/releases/编号（尝鲜版才有）：到点前 2 秒先把它收回成草稿，到点公开的发布日期才是到点那一刻；没收回成也照常公开，只是日期还是尝鲜那天
# 用法：golive_fire.py <到点的毫秒> <名字> <方法> <路径> <JSON> [<名字> <方法> <路径> <JSON> …]；要 GH_TOKEN。没成的隔 1 秒重试，最多 60 次；全成了退出码 0
import http.client, json, os, sys, threading, time
T = int(sys.argv[1]) / 1000; J = [sys.argv[i:i + 4] for i in range(2, len(sys.argv), 4)]
H = {'Authorization': 'Bearer ' + os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json', 'User-Agent': 'router-panel-golive', 'Content-Type': 'application/json'}
okd = {}; UN = os.environ.get('UNPUB', '')
def conn(warm):
    c = http.client.HTTPSConnection('api.github.com', timeout=30)
    if warm: c.request('GET', '/repos/' + os.environ['GH_REPO'], headers=H); c.getresponse().read()
    else: c.connect()
    return c
UT = threading.Thread(target=lambda: unpub())
def unpub():
    c = None
    while time.time() < T - 5: time.sleep(min(1, max(0.01, T - 5 - time.time())))
    try: c = conn(True)
    except Exception as e: print('收回', '提前连接没成', e)
    while time.time() < T - 2: time.sleep(min(0.2, max(0.001, T - 2 - time.time())))
    # 离到点不到半秒就不收了，不跟公开那一下抢
    while time.time() < T - 0.5:
        try:
            if c is None: c = conn(False)
            c.sock.settimeout(8); c.request('PATCH', UN, '{"draft":true}', H); r = c.getresponse(); x = r.read()
            if r.status < 300: print('收回成草稿 成了 到点前 %.2f 秒' % (T - time.time())); return
            print('收回 没成', r.status, x[:200].decode('utf8', 'replace'))
        except Exception as e: print('收回 没成', repr(e))
        c = None; time.sleep(0.2)
    print('没收回成：发布日期会是尝鲜那天')
def run(k, n, m, p, b):
    c = None; T1 = T + 0.15 * k  # GitHub 对同一个仓库是一件一件办的：正式版排第一，后面的晚 0.15 秒发，不跟它抢
    while time.time() < T - 5: time.sleep(min(1, max(0.01, T - 5 - time.time())))
    try: c = conn(True)
    except Exception as e: print(n, '提前连接没成', e)
    # 没到时间绝不发
    while time.time() < T1: time.sleep(min(0.2, max(0.001, T1 - time.time())))
    # 收回那一下还没回来就等它（最多 10 秒）：先公开、后收回的话，正式版会变回草稿
    if UN and p == UN and UT.is_alive(): UT.join(10)
    for i in range(1, 61):
        try:
            if c is None: c = conn(False)
            t0 = time.time(); assert t0 >= T
            c.request(m, p, b, H); r = c.getresponse(); x = r.read()
            if r.status < 300: okd[n] = 1; print('%s 第 %d 次成了 到点后 %.2f 秒发出 %.2f 秒回来' % (n, i, t0 - T, time.time() - T)); return
            print(n, '第 %d 次没成' % i, r.status, x[:200].decode('utf8', 'replace'))
        except Exception as e: print(n, '第 %d 次没成' % i, repr(e))
        c = None; time.sleep(1)
L = [threading.Thread(target=run, args=[k] + j) for k, j in enumerate(J)]
if UN and time.time() < T - 0.5: L.insert(0, UT)
[t.start() for t in L]; [t.join() for t in L]; sys.stdout.flush()
sys.exit(0 if len(okd) == len(J) else 1)
