"""Bağımsız referans hesap (Python): Eşle'nin JS kodunu kullanmadan, TSF belgesindeki yöntemlerle sıralama.
Bireysel: [81] DE(/P), [84] Bh-1, [85] SB, [77] AOB, [68] WIN; Berger [81],[85],[68].
Oynanmamış tur içeren bireysel turnuvalarda Bh-1/SB/AOB'nin FIDE 2026 (Madde 16) özel kuralı burada yeniden yazılmadı:
bu turnuvalar 'oynanmamis' diye işaretlenir ve gerçek SM ile karşılaştırılır.
Takım: MP[13] → [14] Res (kademeli) → [56] MPSum → [15] BT → [1] OP (İsviçre); Berger MP → [14] → [1] → [15]."""
import json, sys
from fractions import Fraction as F

sim = json.load(open(sys.argv[1]))
out = []

def pts_of(res, white):
    if res is None: return None
    m = {'1-0': (1, 0), '0-1': (0, 1), '1/2': (F(1, 2), F(1, 2)), '+-': (1, 0), '-+': (0, 1), '--': (0, 0)}[res]
    return F(m[0] if white else m[1])

def individual(t):
    ids = [p['id'] for p in t['players']]
    no = {p['id']: p['no'] for p in t['players']}
    hist = {i: [] for i in ids}   # (opp|None, pts, played(bool), forfeit(bool), kind)
    unplayed = False
    for rd in t['rds']:
        seen = set()
        for w, b, r in rd['pairings']:
            seen |= {w, b}
            ff = r in ('+-', '-+', '--')
            if ff: unplayed = True
            hist[w].append((b, pts_of(r, True), not ff, ff, 'g'))
            hist[b].append((w, pts_of(r, False), not ff, ff, 'g'))
        for p, typ in rd['byes']:
            seen.add(p); unplayed = True
            hist[p].append((None, F(1) if typ == 'bye' else (F(1, 2) if typ == 'half' else F(0)), False, False, typ))
        for i in ids:
            if i not in seen:
                hist[i].append((None, F(0), False, False, 'none'))
                if t['sys'] == 'swiss': unplayed = True
    pts = {i: sum(e[1] for e in hist[i]) for i in ids}
    berger = t['sys'] == 'berger'
    def opps(i): return [e for e in hist[i] if e[0] is not None and (e[2] or berger)]
    bh = {i: sum(pts[e[0]] for e in opps(i)) for i in ids}
    bh1 = {}
    for i in ids:
        v = sorted(pts[e[0]] for e in opps(i))
        bh1[i] = sum(v[1:]) if v else 0
    sb = {i: sum(pts[e[0]] * e[1] for e in opps(i)) for i in ids}
    aob = {i: (sum(bh[e[0]] for e in opps(i)) / len(opps(i)) if opps(i) else 0) for i in ids}
    win = {i: sum(1 for e in hist[i] if e[1] == 1) for i in ids}
    tbv = {'buchc1': bh1, 'sb': sb, 'aob': aob, 'wins': win}
    def de(group):
        g = set(group)
        def h2h(a, b):
            return sum(e[1] for e in hist[a] if e[0] == b)   # /P: hükmenli oyun da planlanan rakibe karşı oynanmış sayılır
        met = all(any(e[0] == b for e in hist[a]) for a in group for b in group if a != b)
        return {a: (sum(h2h(a, b) for b in group if b != a) if met else 0) for a in group}
    order = t['order']
    # kademeli: her ölçüt hâlâ eşit olan grupta uygulanır (DE grup içinde hesaplanır)
    groups = {}
    for i in ids: groups.setdefault(pts[i], []).append(i)
    groups = [groups[k] for k in sorted(groups, reverse=True)]
    vals = {i: {} for i in ids}
    for key in order:
        nxt = []
        for g in groups:
            if len(g) < 2:
                nxt.append(g); continue
            if key in ('directfide', 'direct'):
                d = de(g)
            else:
                d = {a: tbv[key][a] for a in g}
            for a in g: vals[a][key] = d[a]
            byv = {}
            for a in g: byv.setdefault(d[a], []).append(a)
            for k in sorted(byv, reverse=True): nxt.append(byv[k])
        groups = nxt
    rows = []
    for g in groups:
        for a in sorted(g, key=lambda x: no[x]): rows.append(a)
    return {'unplayed': unplayed, 'order': [no[a] for a in rows], 'pts': {no[a]: float(pts[a]) for a in ids},
            'tb': {no[a]: {'buchc1': float(bh1[a]), 'sb': float(sb[a]), 'aob': round(float(aob[a]), 4), 'wins': win[a]} for a in ids}}

def team(t):
    ids = [x['id'] for x in t['teams']]; tpn = {x['id']: x['tpn'] for x in t['teams']}
    mpf = lambda a, b, ff: 2 if a > b else (1 if a == b else 0)
    mp = {i: 0 for i in ids}; gp = {i: F(0) for i in ids}; bt = {i: F(0) for i in ids}
    opp = {i: [] for i in ids}; mm = {}; byes = {i: 0 for i in ids}
    W = [100, 94, 90, 88]; R = len(t['rds'])
    for rd in t['rds']:
        for p in rd['pairings']:
            w, b, gw, gb = p['w'], p['b'], F(p['gw']).limit_denominator(2), F(p['gb']).limit_denominator(2)
            mw, mb = mpf(gw, gb, p['ff']), mpf(gb, gw, p['ff'])
            mp[w] += mw; mp[b] += mb; gp[w] += gw; gp[b] += gb
            mm[(w, b)] = mm.get((w, b), 0) + mw; mm[(b, w)] = mm.get((b, w), 0) + mb
            opp[w].append(b); opp[b].append(w)
            for k, x in enumerate(p['bd'] or []):
                bt[w] += W[k] * F(x[0]).limit_denominator(2); bt[b] += W[k] * F(x[1]).limit_denominator(2)
        for x in rd['byes']:
            mp[x] += t['byeMP']; gp[x] += t['byeGP']; byes[x] += 1
    mpsum = {}
    for i in ids:
        v = [mp[o] for o in opp[i]] + [mp[i] + 1] * byes[i]
        v += [0] * (R - len(v))
        v.sort(); mpsum[i] = sum(v[1:])
    tbv = {'mpsum': mpsum, 'bt': bt, 'gp': gp}
    groups = {}
    for i in ids: groups.setdefault(mp[i], []).append(i)
    groups = [groups[k] for k in sorted(groups, reverse=True)]
    for key in t['order']:
        nxt = []
        for g in groups:
            if len(g) < 2: nxt.append(g); continue
            if key == 'res':
                met = all((a, b) in mm for a in g for b in g if a != b)
                d = {a: (sum(mm[(a, b)] for b in g if b != a) if met else 0) for a in g}
            else:
                d = {a: tbv[key][a] for a in g}
            byv = {}
            for a in g: byv.setdefault(d[a], []).append(a)
            for k in sorted(byv, reverse=True): nxt.append(byv[k])
        groups = nxt
    rows = [a for g in groups for a in sorted(g, key=lambda x: tpn[x])]
    return {'order': [tpn[a] for a in rows], 'v': {tpn[a]: {'mp': mp[a], 'mpsum': mpsum[a], 'bt': float(bt[a]), 'gp': float(gp[a])} for a in ids}}

for t in sim:
    r = individual(t) if t['kind'] == 'bireysel' else team(t)
    r['id'] = t['id']; out.append(r)
json.dump(out, open(sys.argv[2], 'w'))
print(len(out), 'referans hesaplandı')
