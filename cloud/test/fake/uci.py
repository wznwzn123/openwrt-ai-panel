#!/usr/bin/env python3
# 测试用的假 uci 命令（云端测试环境里没有 uci）：只支持面板用到的 show / get / set / delete / add_list / reorder / commit / revert。
# set / delete 直接写进文件（不像真 uci 那样先暂存），commit / revert 什么都不做。删不存在的节或选项跟真 uci 一样退出码 1。
# dump 配置名：打印 JSON（给 fake/uci.uc 用：测试里代替 ucode 的 uci 模块，#113 补测试 11/30）
import os, re, shlex, sys
a = sys.argv[1:]
d = '/etc/config'; quiet = False; ext = False
while a and a[0].startswith('-'):
    f = a.pop(0)
    if f == '-c': d = a.pop(0)
    elif f == '-q': quiet = True
    elif f == '-X': ext = True
def die(msg):
    if not quiet: print('uci: ' + msg, file=sys.stderr)
    sys.exit(1)
def load(cfg):
    p = os.path.join(d, cfg)
    if not os.path.isfile(p): die('Entry not found')
    secs = []; n = 0
    buf = ''
    for ln in open(p, encoding='utf-8', errors='surrogateescape'):
        # 多行的值（PassWall 的 domain_list）：引号没配上就接着读下一行（真 uci 也是这样存的）
        buf += ln
        try: t = shlex.split(buf, comments=True)
        except ValueError: continue
        buf = ''
        if not t: continue
        if t[0] == 'config':
            n += 1
            secs.append({'type': t[1], 'name': t[2] if len(t) > 2 else None, 'anon': len(t) < 3, 'idx': n, 'o': []})
        elif t[0] in ('option', 'list') and secs:
            o = secs[-1]['o']
            if t[0] == 'list':
                for x in o:
                    if x[0] == t[1] and isinstance(x[1], list): x[1].append(t[2]); break
                else: o.append([t[1], [t[2]]])
            else: o.append([t[1], t[2] if len(t) > 2 else ''])
    for s in secs:
        if s['anon']: s['name'] = 'cfg%06x' % (s['idx'] * 4099)
    return secs
def q(v): return "'" + v.replace("'", "'\\''") + "'"
def save(cfg, secs):
    out = []
    for s in secs:
        out.append('config %s%s' % (s['type'], '' if s['anon'] else ' ' + q(s['name'])))
        for k, v in s['o']:
            if isinstance(v, list): out += ['\tlist %s %s' % (k, q(x)) for x in v]
            else: out.append('\toption %s %s' % (k, q(v)))
        out.append('')
    open(os.path.join(d, cfg), 'w', encoding='utf-8', errors='surrogateescape').write('\n'.join(out))
def find(secs, name):
    for s in secs:
        if s['name'] == name: return s
    m = re.match(r'^@([A-Za-z0-9_-]+)\[(-?\d+)\]$', name)
    if m:
        l = [s for s in secs if s['type'] == m.group(1)]
        try: return l[int(m.group(2))]
        except IndexError: pass
    return None
if not a: die('no command')
cmd = a.pop(0)
# batch：从标准输入一行一条命令（跟真 uci 一样：不认识的命令只打印一句，退出码还是 0）。一行失败不影响后面的
if cmd == 'batch':
    import subprocess
    pre = [sys.executable, os.path.abspath(__file__), '-c', d]
    memo = {}
    buf = ''
    for ln in sys.stdin.read().split('\n'):
        buf += ln
        try: t = shlex.split(buf)
        except ValueError: buf += '\n'; continue
        buf = ''
        if not t: continue
        if t[0] == 'commit': continue
        cfg = re.split(r'[.=]', t[1])[0] if len(t) > 1 else ''
        # set / add_list 直接在内存里改，几百条也快；别的命令交给自己再跑一次
        if t[0] in ('set', 'add_list') and os.path.isfile(os.path.join(d, cfg)):
            if cfg not in memo: memo[cfg] = load(cfg)
            key, _, val = t[1].partition('='); p = key.split('.'); secs = memo[cfg]
            if t[0] == 'set' and len(p) == 2:
                if not find(secs, p[1]): secs.append({'type': val, 'name': p[1], 'anon': False, 'idx': 0, 'o': []})
                continue
            s = find(secs, p[1]) if len(p) > 2 else None
            if not s: print('uci: Invalid argument', file=sys.stderr); continue
            if t[0] == 'set': s['o'] = [x for x in s['o'] if x[0] != p[2]] + [[p[2], val]]
            else:
                for x in s['o']:
                    if x[0] == p[2]:
                        if not isinstance(x[1], list): x[1] = [x[1]]
                        x[1].append(val); break
                else: s['o'].append([p[2], [val]])
            continue
        for c in list(memo): save(c, memo.pop(c))
        subprocess.run(pre + t)
    for c in memo: save(c, memo[c])
    sys.exit(0)
if cmd == 'show':
    cfg = a[0].split('.')[0]; secs = load(cfg)
    for s in secs:
        nm = s['name'] if (ext or not s['anon']) else '@%s[%d]' % (s['type'], [x for x in secs if x['type'] == s['type']].index(s))
        print('%s.%s=%s' % (cfg, nm, s['type']))
        for k, v in s['o']:
            print('%s.%s.%s=%s' % (cfg, nm, k, ' '.join(q(x) for x in v) if isinstance(v, list) else q(v)))
elif cmd == 'get':
    p = a[0].split('.'); secs = load(p[0]); s = find(secs, p[1]) if len(p) > 1 else None
    if not s: die('Entry not found')
    if len(p) == 2: print(s['type']); sys.exit(0)
    for k, v in s['o']:
        if k == p[2]: print(' '.join(v) if isinstance(v, list) else v); sys.exit(0)
    die('Entry not found')
elif cmd == 'add_list':
    key, _, val = a[0].partition('=')
    p = key.split('.'); secs = load(p[0]); s = find(secs, p[1]) if len(p) > 2 else None
    if not s: die('Invalid argument')
    for x in s['o']:
        if x[0] == p[2]:
            if not isinstance(x[1], list): x[1] = [x[1]]
            x[1].append(val); break
    else: s['o'].append([p[2], [val]])
    save(p[0], secs)
elif cmd in ('set', 'delete'):
    key, _, val = a[0].partition('=')
    p = key.split('.'); secs = load(p[0])
    if cmd == 'set' and len(p) == 2:
        if not find(secs, p[1]): secs.append({'type': val, 'name': p[1], 'anon': False, 'idx': 0, 'o': []})
        save(p[0], secs); sys.exit(0)
    s = find(secs, p[1]) if len(p) > 1 else None
    if not s: die('Invalid argument')
    if cmd == 'delete' and len(p) == 2: secs.remove(s)
    # 真 uci 删一个不存在的选项也是失败（退出码 1，-q 时什么都不打印）：12/03 用户路由器第一次开访客 Wi-Fi 就是栽在这
    elif cmd == 'delete' and not any(x[0] == p[2] for x in s['o']): die('Entry not found')
    else:
        s['o'] = [x for x in s['o'] if x[0] != p[2]]
        if cmd == 'set': s['o'].append([p[2], val])
    save(p[0], secs)
elif cmd == 'reorder':
    key, _, val = a[0].partition('=')
    p = key.split('.'); secs = load(p[0]); s = find(secs, p[1]) if len(p) == 2 else None
    if not s: die('Invalid argument')
    secs.remove(s); secs.insert(max(0, int(val)), s)
    save(p[0], secs)
elif cmd == 'dump':
    import json
    p = os.path.join(d, a[0])
    if not os.path.isfile(p): print('null'); sys.exit(0)
    secs = load(a[0]); out = []; cnt = {}
    for s in secs:
        o = {'.name': s['name'], '.type': s['type'], '.anonymous': s['anon'], '.index': cnt.get(s['type'], 0)}
        cnt[s['type']] = cnt.get(s['type'], 0) + 1
        for k, v in s['o']: o[k] = v
        out.append(o)
    print(json.dumps(out, ensure_ascii=False))
elif cmd in ('commit', 'revert'): pass
else: die('unknown command ' + cmd)
