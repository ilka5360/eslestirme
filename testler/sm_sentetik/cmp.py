import json, sys
sim = {t['id']: t for t in json.load(open(sys.argv[1]))}
ref = {r['id']: r for r in json.load(open(sys.argv[2]))}
tot = {'bir': [0, 0], 'tak': [0, 0]}
lines = []
for i, t in sim.items():
    r = ref[i]
    if t['kind'] == 'bireysel':
        eo = [x['no'] for x in t['esle']]
        same = eo == r['order']
        diffs = []
        for x in t['esle']:
            rv = r['tb'][str(x['no'])] if str(x['no']) in r['tb'] else r['tb'][x['no']]
            if abs(x['pts'] - r['pts'][str(x['no'])]) > 1e-9: diffs.append(f"#{x['no']} puan")
            if not r['unplayed']:
                for k in ('buchc1', 'sb', 'aob', 'wins'):
                    if k in t['order'] and abs((x['tb'].get(k) or 0) - rv[k]) > 1e-3: diffs.append(f"#{x['no']} {k} {x['tb'].get(k)}≠{rv[k]}")
            elif 'wins' in t['order'] and x['tb'].get('wins') != rv['wins']:
                diffs.append(f"#{x['no']} wins")
        ok = (same or r['unplayed']) and not diffs
        tot['bir'][0] += ok; tot['bir'][1] += 1
        lines.append(f"T{i:02d} bireysel {t['sys']:6} n={t['n']:2} tur={t['rounds']} oynanmamış={'E' if r['unplayed'] else 'H'} sıra={'aynı' if same else 'FARKLI'} {'; '.join(diffs[:4])}")
    else:
        eo = [x['tpn'] for x in t['esle']]
        same = eo == r['order']; diffs = []
        for x in t['esle']:
            rv = r['v'][str(x['tpn'])]
            for k in ('mp', 'mpsum', 'bt', 'gp'):
                if abs(x[k] - rv[k]) > 1e-6: diffs.append(f"#{x['tpn']} {k} {x[k]}≠{rv[k]}")
        ok = same and not diffs
        tot['tak'][0] += ok; tot['tak'][1] += 1
        lines.append(f"T{i:02d} takım {t['sys']:11} n={t['n']:2} tur={t['rounds']} sıra={'aynı' if same else 'FARKLI'} {'; '.join(diffs[:4])}")
print('\n'.join(lines)); print(tot)
