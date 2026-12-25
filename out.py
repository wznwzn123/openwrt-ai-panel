# 收尾：8 个各留最后练到的那份（半精度），写一张成绩表
import sys, os, json, glob, shutil, torch
k, d, mode = sys.argv[1:4]; o = 'out/' + mode; shutil.rmtree(o, ignore_errors=True); os.makedirs(o); R = []
for w in range(8):
    for s in 'cba':
        f = f'{k}/ck-{s}-{w}/ck.pt'
        if os.path.exists(f):
            c = torch.load(f, map_location='cpu', weights_only=False); torch.save({'m': {n: p.half() for n, p in c['e'].items()}, 'cfg': c['cfg'], 'st': c['st'], 'who': w}, f'{o}/{w + 1}.pt'); j = json.load(open(f'{k}/js-{s}-{w}/ck.pt.json')); j['练到'] = {'a': '四分之一', 'b': '一半', 'c': '练完'}[s]; R.append(j); break
shutil.copy(d + '/vocab.json', o + '/vocab.json'); json.dump(R, open(o + '/score.json', 'w'), ensure_ascii=False, indent=1); os.makedirs('/tmp/j', exist_ok=True); [json.dump(r, open(f"/tmp/j/{r['who']}.json", 'w')) for r in R]; os.system('python3 pick.py /tmp/j 1')
