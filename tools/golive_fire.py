# tools/golive.sh 到点那一下：几个请求提前 5 秒把连接建好，到时间同时发出去（临时建连接会让 GitHub 记晚 1 秒）
# 用法：golive_fire.py <到点的毫秒> <名字> <方法> <路径> <JSON> [<名字> <方法> <路径> <JSON> …]；要 GH_TOKEN。没成的隔 1 秒重试，最多 60 次；全成了退出码 0
import http.client, json, os, sys, threading, time
T = int(sys.argv[1]) / 1000; J = [sys.argv[i:i + 4] for i in range(2, len(sys.argv), 4)]
H = {'Authorization': 'Bearer ' + os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json', 'User-Agent': 'router-panel-golive', 'Content-Type': 'application/json'}
okd = {}
def conn(warm):
    c = http.client.HTTPSConnection('api.github.com', timeout=30)
    if warm: c.request('GET', '/repos/' + os.environ['GH_REPO'], headers=H); c.getresponse().read()
    else: c.connect()
    return c
def run(k, n, m, p, b):
    c = None; T1 = T + 0.15 * k  # GitHub 对同一个仓库是一件一件办的：正式版排第一，后面的晚 0.15 秒发，不跟它抢
    while time.time() < T - 5: time.sleep(min(1, max(0.01, T - 5 - time.time())))
    try: c = conn(True)
    except Exception as e: print(n, '提前连接没成', e)
    # 没到时间绝不发
    while time.time() < T1: time.sleep(min(0.2, max(0.001, T1 - time.time())))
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
[t.start() for t in L]; [t.join() for t in L]; sys.stdout.flush()
sys.exit(0 if len(okd) == len(J) else 1)
