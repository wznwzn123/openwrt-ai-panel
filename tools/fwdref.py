# 找 ucode 程序里「先用、后定义」的顶层函数 / 变量（严格模式下运行到那里会报 access to undeclared variable）
# 11/29 修 oc_file_sum 时写的（6.0.0 起面板读不出 OpenClash 的文件，测试没测到）。打补丁、打安装包、安全检查都会跑（#113）
# 用法：python3 tools/fwdref.py 文件…    不写文件就扫全部：src/www/cgi-bin/mcp、src/lib/lib.uc、src/bin 里的 ucode 程序（shell 写的自动跳过）
# 有问题退出码 1。只认「名字(」这种调用；常量先引用后定义查不到，靠测试
import glob, os, re, sys


def strip(s):
    """去掉字符串和注释，保留换行（行号不变）"""
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if s.startswith('//', i):
            j = s.find('\n', i); j = n if j < 0 else j; out.append(' ' * (j - i)); i = j
        elif s.startswith('/*', i):
            j = s.find('*/', i + 2); j = n if j < 0 else j + 2; out.append(re.sub(r'[^\n]', ' ', s[i:j])); i = j
        elif c == '/' and re.search(r'(^|[(,=:\[!&|?{};+\-*%<>~^])\s*$', ''.join(out[-40:])):
            # 正则 /…/（12/08：08d4c01 里 /…='?([^']*)'?$/ 带了单引号，以前当成字符串开头，后面整段错位、报了不存在的「先用后定义」，打补丁会被挡住）
            j, cls = i + 1, False
            while j < n and s[j] != '\n' and (cls or s[j] != '/'):
                if s[j] == '\\': j += 1
                elif s[j] == '[': cls = True
                elif s[j] == ']': cls = False
                j += 1
            if j < n and s[j] == '/':
                out.append('/' + re.sub(r'[^\n]', ' ', s[i + 1:j]) + '/'); i = j + 1
            else:
                out.append(c); i += 1
        elif c in '\'"`':
            j = i + 1
            while j < n and s[j] != c:
                j += 2 if s[j] == '\\' else 1
            out.append(c + re.sub(r'[^\n]', ' ', s[i + 1:j]) + c); i = j + 1
        else:
            out.append(c); i += 1
    return ''.join(out)


# ucode 自带的函数：后面有同名的顶层常量（30-plugin-switch.uc 的 const int）时，前面调用的还是自带的，不算
BUILTIN = set('int length index rindex split join match replace substr sprintf printf keys values push pop shift unshift type sort filter map '
              'json trim ltrim rtrim uc lc min max abs time exists die exit hex b64enc b64dec uchr ord chr splice slice reverse wildcard regexp '
              'require include render warn print system sleep assert call proto getenv clock iptoarr arrtoip localtime gmtime timelocal timegm'.split())


def scan(src):
    lines = strip(src).split('\n')
    decl = {}
    for ln, l in enumerate(lines, 1):
        m = re.match(r'^(?:export\s+)?function\s+([A-Za-z_]\w*)\s*\(', l)
        if m: decl.setdefault(m.group(1), ln)
        for m in re.finditer(r'^(?:export\s+)?(?:let|const)\s+(.+)', l):
            for nm in re.findall(r'(?:^|,)\s*([A-Za-z_]\w*)\s*(?==|,|;|$)', m.group(1)):
                decl.setdefault(nm, ln)
    bad = []
    for ln, l in enumerate(lines, 1):
        for m in re.finditer(r'(?<![\w.$])([A-Za-z_]\w*)\s*\(', l):
            nm = m.group(1)
            if nm in decl and decl[nm] > ln and nm not in BUILTIN and not re.match(r'^(?:export\s+)?function\s+' + nm + r'\b', l):
                bad.append((ln, nm, decl[nm]))
    return bad


def is_ucode(f):
    if f.endswith('.uc') or f.endswith('cgi-bin/mcp'): return True
    with open(f, encoding='utf-8', errors='replace') as fh: return 'ucode' in fh.readline() + fh.readline()  # 接口程序第 1 行是 sh、第 2 行 exec ucode


root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
files = sys.argv[1:] or [os.path.join(root, 'src/www/cgi-bin/mcp'), os.path.join(root, 'src/lib/lib.uc')] + sorted(glob.glob(os.path.join(root, 'src/bin/cmcp-*')))
total = 0
for f in files:
    if not is_ucode(f): continue
    bad = scan(open(f, encoding='utf-8').read())
    for ln, nm, d in bad: print(f'{os.path.relpath(f, root)}:{ln}: {nm}() 用在第 {ln} 行，第 {d} 行才定义')
    total += len(bad)
print(f'先用后定义：共 {total} 处（{sum(1 for f in files if is_ucode(f))} 个 ucode 程序）')
sys.exit(1 if total else 0)
