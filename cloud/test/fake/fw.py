#!/usr/bin/env python3
# 测试用的假 ipset / nft（云端测试环境里没有）：集合存在 FAKE_FW 指的 JSON 文件里 {"ipset": {名字: [元素]}, "nft": {"表 集合": [元素]}}
# ipset：-n list、test、-! add、-! del。nft：list set、add element（fw4 的集合会合并：0.0.0.0/1 + 128.0.0.0/1 合成 0.0.0.0/0）、flush set、get element（看地址在不在某个元素里）、-f 文件（读 elements = { … }）
import ipaddress, json, os, re, sys
F = os.environ['FAKE_FW']
st = json.load(open(F)) if os.path.exists(F) else {}
st.setdefault('ipset', {}); st.setdefault('nft', {})
def save(): json.dump(st, open(F, 'w'))
def net(x):
    if '-' in x:
        a, b = x.split('-'); return [ipaddress.ip_network(n) for n in ipaddress.summarize_address_range(ipaddress.ip_address(a), ipaddress.ip_address(b))]
    return [ipaddress.ip_network(x, strict=False)]
tool = sys.argv[1]; a = sys.argv[2:]
if tool == 'ipset':
    a = [x for x in a if x != '-!']
    if a[0] == '-n' and a[1] == 'list':
        if a[2] in st['ipset']: print(a[2]); sys.exit(0)
        sys.exit(1)
    s = a[1]
    if s not in st['ipset']: sys.exit(1)
    if a[0] == 'test': sys.exit(0 if a[2] in st['ipset'][s] else 1)
    if a[0] == 'add':
        if a[2] not in st['ipset'][s]: st['ipset'][s].append(a[2])
    elif a[0] == 'del':
        if a[2] in st['ipset'][s]: st['ipset'][s].remove(a[2])
    save(); sys.exit(0)
# nft
if a[0] == '-f':
    t = open(a[1]).read()
    tb = re.search(r'table\s+(\S+\s+\S+)', t).group(1)
    for m in re.finditer(r'set\s+(\S+)\s*\{.*?elements\s*=\s*\{([^}]*)\}', t, re.S):
        k = tb + ' ' + m.group(1)
        if k not in st['nft']: st['nft'][k] = []
        st['nft'][k] += [x.strip() for x in m.group(2).split(',') if x.strip()]
    save(); sys.exit(0)
cmd = a[0] + ' ' + a[1]
k = ' '.join(a[2:5])
els = lambda s: [x.strip() for x in s.strip().strip('{}').split(',') if x.strip()]
if k not in st['nft']: sys.exit(1)
if cmd == 'list set':
    e = st['nft'][k]
    print('table %s {\n\tset %s {\n\t\ttype ipv4_addr\n\t\tflags interval\n%s\t}\n}' % (' '.join(a[2:4]), a[4], ('\t\telements = { ' + ',\n\t\t\t     '.join(e) + ' }\n') if e else ''))
elif cmd == 'add element':
    new = els(' '.join(a[5:]))
    cur = st['nft'][k] + [x for x in new if x not in st['nft'][k]]
    if 'fw4' in k and (('0.0.0.0/1' in cur and '128.0.0.0/1' in cur) or ('::/1' in cur and '8000::/1' in cur)):
        cur = ['0.0.0.0/0' if '.' in cur[0] or '0.0.0.0/1' in cur else '::/0']
    st['nft'][k] = cur; save()
elif cmd == 'flush set':
    st['nft'][k] = []; save()
elif cmd == 'get element':
    ip = ipaddress.ip_address(els(' '.join(a[5:]))[0])
    sys.exit(0 if any(ip in n for x in st['nft'][k] for n in net(x) if n.version == ip.version) else 1)
