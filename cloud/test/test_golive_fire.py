# tools/golive_fire.py：到点前 2 秒收回、到点公开的先后和时间。本地假 GitHub，不连外网，约 30 秒。python3 cloud/test/test_golive_fire.py
import http.server, json, os, subprocess, sys, threading, time
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../tools/golive_fire.py'); P = B = 0
def ok(n, c, x=''):
    global P, B
    if c: P += 1
    else: B += 1; print('✗', n, x)
def go(slow=0, fail=0, un=True):
    log = []; st = {'draft': False, 'pre': True, 'pub': None}; n = [0]; T = int((time.time() + 6) * 1000)
    class S(http.server.BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        def log_message(s, *a): pass
        def out(s, c): s.send_response(c); s.send_header('content-length', '2'); s.end_headers(); s.wfile.write(b'{}')
        def do_GET(s): s.out(200)
        def do_PATCH(s):
            b = json.loads(s.rfile.read(int(s.headers['content-length']))); t = time.time() - T / 1000
            if s.path.endswith('/11'):
                if b == {'draft': True}:
                    n[0] += 1
                    if n[0] <= fail: return s.out(500)
                    time.sleep(slow); st['draft'] = True; log.append(('收回', t))
                else:
                    if st['draft']: st['pub'] = t
                    st.update(draft=False, pre=False); log.append(('公开', t))
            s.out(200)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), S); threading.Thread(target=srv.serve_forever, daemon=True).start()
    c = "import http.client,runpy,sys; C=http.client.HTTPConnection; http.client.HTTPSConnection=lambda h,timeout=30: C('127.0.0.1',%d,timeout=timeout); sys.argv=sys.argv[1:]; sys.dont_write_bytecode=True; runpy.run_path(sys.argv[0],run_name='__main__')" % srv.server_port
    r = subprocess.run([sys.executable, '-c', c, F, str(T), '正式版', 'PATCH', '/repos/x/y/releases/11', '{"draft":false}', 'V0', 'PATCH', '/repos/x/y/releases/12', '{}'], env={**os.environ, 'GH_TOKEN': 't', 'GH_REPO': 'x/y', 'UNPUB': '/repos/x/y/releases/11' if un else ''}, capture_output=True, text=True)
    srv.shutdown(); return r.returncode, log, st, r.stdout + r.stderr
r = go(); ok('到点前 2 秒收回，到点公开，日期是到点那一刻', r[0] == 0 and [x[0] for x in r[1]] == ['收回', '公开'] and -2.1 < r[1][0][1] < -1.5 and 0 <= r[2]['pub'] < 0.5, r)
r = go(slow=3.5); ok('收回办得慢：等它回来再公开，最后是公开的', r[0] == 0 and [x[0] for x in r[1]] == ['收回', '公开'] and not r[2]['draft'], r)
r = go(fail=2); ok('收回头两次没成：再试', r[0] == 0 and 0 <= (r[2]['pub'] or -1) < 0.5, r)
r = go(fail=99); ok('一直收不回：照常到点公开', r[0] == 0 and [x[0] for x in r[1]] == ['公开'] and 0 <= r[1][0][1] < 0.5 and not r[2]['pre'], r)
r = go(un=False); ok('不用收回的：只公开', r[0] == 0 and [x[0] for x in r[1]] == ['公开'], r)
print('没过 %d' % B if B else '全部通过', '%d/%d' % (P, P + B)); sys.exit(1 if B else 0)
