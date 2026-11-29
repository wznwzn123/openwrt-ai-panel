# 接口程序的方法有没有测试真调过（#113，11/29：oc_file_sum 那次读文件接口从来没被测试真调过，所以没发现）
# 方法：面板接口（cgi-bin/mcp 里的 P.xxx）和 AI 工具（TOOLS 里的 name）；测试：cloud/test 里真跑接口程序的测试（文件里有 cgi-bin/mcp）
# 只看测试里有没有出现这个名字（'xxx' 或 "xxx"），不判断测得全不全。用法：python3 tools/apicov.py [--md]（--md 输出给 Actions 摘要用）
import glob, os, re, sys

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src = open(os.path.join(root, 'src/www/cgi-bin/mcp'), encoding='utf-8').read()
panel = sorted(set(re.findall(r'^P\.([a-z_0-9]+) = ', src, re.M)))
tools = sorted(set(re.findall(r"^\t\{ name: '([a-z_0-9]+)'", src, re.M)))
tests = ''
used = []
for f in sorted(glob.glob(os.path.join(root, 'cloud/test/*.mjs'))):
    t = open(f, encoding='utf-8').read()
    if 'cgi-bin/mcp' in t or 'cgi-bin/' in t:
        tests += t + '\n'; used.append(os.path.basename(f))


def hit(n):
    return re.search(r"['\"`/]" + re.escape(n) + r"['\"`]", tests) is not None


miss_p = [n for n in panel if not hit(n)]
miss_t = [n for n in tools if not hit(n)]
md = '--md' in sys.argv
if md: print('### 接口有没有测试真调过\n')
print(f'面板接口 {len(panel)} 个，测试里没出现过的 {len(miss_p)} 个；AI 工具 {len(tools)} 个，没出现过的 {len(miss_t)} 个（看了 {len(used)} 个真跑接口程序的测试）')
if md: print()
print(('**面板接口没测过：** ' if md else '面板接口没测过：') + ' '.join(miss_p))
if md: print()
print(('**AI 工具没测过：** ' if md else 'AI 工具没测过：') + ' '.join(miss_t))
