"""SM'nin dışa verdiği final sıralaması (TAB'lı TXT) ile Eşle sıralamasını karşılaştırır."""
import json, sys, os, re, glob
sim = {t['id']: t for t in json.load(open(sys.argv[1]))}
d = sys.argv[2]
KEYS = {'DE': 'directfide', 'BH': 'buchc1', 'SB': 'sb', 'AOB': 'aob', 'WIN': 'wins'}
def num(s):
    s = s.strip().replace('½', '.5').replace(',', '.')
    if s.startswith('.'): s = '0' + s
    return float(s) if s else 0.0
res = []
for f in sorted(glob.glob(os.path.join(d, 'SM_T*.TXT'))):
    i = int(re.search(r'SM_T(\d+)', f).group(1)); t = sim[i]
    lines = open(f, encoding='utf-8', errors='replace').read().splitlines()
    h = next(k for k, l in enumerate(lines) if l.startswith('SIRA') or l.startswith('Sıra') or l.upper().startswith('SIRA'))
    head = lines[h].split('\t'); rows = [l.split('\t') for l in lines[h + 1:] if l.strip() and len(l.split('\t')) > 3 and l.split('\t')[1].strip().isdigit()]
    ci = {c: k for k, c in enumerate(head)}
    bno = next(k for k, c in enumerate(head) if 'NO' in c.upper())
    pcol = next(k for k, c in enumerate(head) if c.upper().startswith('PUAN') or c.upper() == 'PTS.')
    tbcols = [(k, KEYS[c.split(':')[0].split('/')[0]]) for k, c in enumerate(head) if c.split(':')[0].split('/')[0] in KEYS]
    sm_order = [int(r[bno]) for r in rows]
    es = {x['no']: x for x in t['esle']}
    es_order = [x['no'] for x in t['esle']]
    diffs = []
    for r in rows:
        n = int(r[bno]); x = es[n]
        if abs(num(r[pcol]) - x['pts']) > 1e-6: diffs.append(f'#{n} puan SM {r[pcol]} / Eşle {x["pts"]}')
        for k, key in tbcols:
            if key == 'directfide': continue   # SM bu sütunda grup içi sırayı gösterir (Eşle puanı); sıralama ayrıca karşılaştırılır
            ev = x['res'] if key == 'directfide' else (x['tb'] or {}).get(key, 0)
            if key == 'directfide' and x['tb'] and 'directfide' in x['tb']: ev = x['tb']['directfide']
            if abs(num(r[k]) - (ev or 0)) > 0.011: diffs.append(f'#{n} {key} SM {r[k]} / Eşle {round(ev or 0, 2)}')
    pos = sum(1 for a, b in zip(sm_order, es_order) if a == b)
    res.append({'id': i, 'sys': t['sys'], 'n': t['n'], 'same': sm_order == es_order, 'pos': pos, 'diffs': diffs, 'sm': sm_order, 'es': es_order})
    print(f"T{i:02d} {t['sys']:6} n={t['n']:2} sıra {'AYNI' if sm_order == es_order else 'FARKLI'} ({pos}/{len(rows)}) değer farkı {len(diffs)}  {'; '.join(diffs[:6])}")
    if sm_order != es_order: print('   SM  :', sm_order); print('   Eşle:', es_order)
json.dump(res, open(os.path.join(os.path.dirname(sys.argv[1]), 'smcmp.json'), 'w'), ensure_ascii=False)
