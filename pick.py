# 留下分数高的几个：python3 pick.py 目录 留几个 → 写进 GITHUB_OUTPUT
import sys, json, glob, os
r = sorted((json.load(open(f)) for f in glob.glob(sys.argv[1] + '/**/*.json', recursive=True)), key=lambda x: -x['总分'])
print('| 第几个 | 大小 | 步 | 总分 | 听懂话 | 不该做却做 | 资料库 | 想问题 | 原因对 | 做法对 | 闯祸 |\n|---|---|---|---|---|---|---|---|---|---|---|')
for x in r: print('|', ' | '.join([str(x['who'] + 1), x['hp']['size'], str(x['st'])] + [f"{x[k]:.4f}" for k in ('总分', '听懂话', '不该做却做', '资料库', '想问题', '原因对', '做法对', '闯祸')]), '|')
n = int(sys.argv[2]); k = [x['who'] for z in 'ms' for x in [y for y in r if y['hp']['size'] == z][:n // 2]] if n > 1 else [r[0]['who']]  # 小号学得快，半路上大小分开挑才公平; print('留下', [i + 1 for i in k])
if os.environ.get('GITHUB_OUTPUT'): open(os.environ['GITHUB_OUTPUT'], 'a').write('keep=' + json.dumps(k) + '\n')
