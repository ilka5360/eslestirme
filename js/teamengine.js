/* Takım turnuvası eşleme motoru (bireysel engine.js'ten bağımsız). FIDE C.04.6 (Takım İsviçre) + Berger.
 * Giriş: takımlar [{id,tpn}], önceki turlar [{pairings:[{w,b,gw,gb,ff}], byes:[takımId]}], seçenekler.
 * Maç puanı (MP): oyun puanı >2 = 2, =2 = 1, <2 = 0; hükmen: kazanan 2 MP. Bye: byeMP/byeGP (varsayılan 1 MP + 2 GP).
 * mode 'fide' = C.04.6 saf (Tip A renk tercihi); 'sm' = Swiss-Manager benzeri (Tip B tercih + seçilecek yüzenlerde renk). */
(function (root) {
  'use strict';

  /** Sistem seçimine göre tur sayısı önerisi: İsviçre (yönerge 8.2: ≤16 → 5, ≤64 → 6, üstü 7; en çok n-1), Berger (n çiftse n-1, tekse n), çift Berger (×2). Yönergenin kendi tipiyle aynıysa plan() değeri. */
  function roundsFor(type, n) {
    if (n < 2) return 0; const pl = plan(n); if (pl.type === type) return pl.rounds;
    if (type === 'isvicre') return Math.max(1, Math.min(n <= 16 ? 5 : n <= 64 ? 6 : 7, n - 1));
    const one = n % 2 ? n : n - 1; return type === 'cift-berger' ? one * 2 : one;
  }
  /** Takım sayısına göre turnuva tipi ve tur sayısı (yönerge 8.2). */
  function plan(n) {
    if (n < 2) return { type: 'none', rounds: 0 };
    if (n <= 4) return { type: 'cift-berger', rounds: Math.max(2, 2 * (n - 1)) > 6 ? 6 : 2 * (n - 1), min: 2, max: 6 };
    if (n <= 8) return { type: 'berger', rounds: n % 2 ? n : n - 1, min: 5, max: 7 };
    if (n <= 16) return { type: 'isvicre', rounds: 5 };
    if (n <= 64) return { type: 'isvicre', rounds: 6 };
    return { type: 'isvicre', rounds: 7 };
  }

  const mpOf = (gw, gb, ff) => (ff ? (gw > gb ? 2 : 0) : gw > 2 ? 2 : gw === 2 ? 1 : 0);

  /** Önceki turlardan durum. */
  function stateOf(ids, rounds, o) {
    const S = {};
    ids.forEach(t => { S[t] = { mp: 0, gp: 0, played: new Set(), cols: [], colRound: {}, pab: false, ffWin: false, n: 0, floatPrev: false }; });
    rounds.forEach((r, ri) => {
      const before = {}; ids.forEach(t => { before[t] = S[t].mp; });
      const last = ri === rounds.length - 1;
      for (const p of r.pairings || []) {
        if (!S[p.w] || !S[p.b]) continue;
        const gw = +p.gw || 0, gb = +p.gb || 0;
        S[p.w].mp += mpOf(gw, gb, p.ff); S[p.b].mp += mpOf(gb, gw, p.ff); S[p.w].gp += gw; S[p.b].gp += gb;
        S[p.w].played.add(p.b); S[p.b].played.add(p.w); S[p.w].n++; S[p.b].n++;
        if (p.ff) { if (gw > gb) S[p.w].ffWin = true; else S[p.b].ffWin = true; }
        else { S[p.w].cols.push('w'); S[p.b].cols.push('b'); S[p.w].colRound[ri + 1] = 'w'; S[p.b].colRound[ri + 1] = 'b'; }
        if (last) { const f = before[p.w] !== before[p.b]; S[p.w].floatPrev = f; S[p.b].floatPrev = f; }
      }
      for (const t of r.byes || []) { if (!S[t]) continue; S[t].mp += o.byeMP; S[t].gp += o.byeGP; S[t].pab = true; }
    });
    return S;
  }

  const cd = (c) => c.filter(x => x === 'w').length - c.filter(x => x === 'b').length;
  /** Renk tercihi: [renk|null, güçlü mü]. Tip A: yalnız güçlü; Tip B: hafif tercih de sayılır. */
  function prefs(cols, typeB, lastRound) {
    const d = cd(cols), n = cols.length;
    if (typeB) return n && cols[n - 1] === 'w' ? ['b', true] : [null, false];   // SM benzeri: beyaz oynayan takım siyah bekler
    if (d < -1 || (d <= 0 && d >= -1 && n >= 2 && cols[n - 1] === 'b' && cols[n - 2] === 'b')) return ['w', true];
    if (d > 1 || (d >= 0 && d <= 1 && n >= 2 && cols[n - 1] === 'w' && cols[n - 2] === 'w')) return ['b', true];
    return [null, false];
  }

  /** İki takımın renk dağılımı (C.04.6 Madde 4). {w,b} döner. */
  function colours(a, b, S, ctx) {
    const sa = S[a], sb = S[b];
    const aFirst = sa.mp !== sb.mp ? sa.mp > sb.mp : (sa.gp !== sb.gp ? sa.gp > sb.gp : ctx.tpn[a] < ctx.tpn[b]);
    const first = aFirst ? a : b, other = aFirst ? b : a, F = S[first], O = S[other];
    const res = (c) => (c === 'w' ? { w: first, b: other } : { w: other, b: first });
    const opp = (c) => (c === 'w' ? 'b' : 'w');
    if (!F.cols.length && !O.cols.length) return res(ctx.tpn[first] % 2 === 1 ? ctx.init : opp(ctx.init));
    const [pa] = prefs(F.cols, ctx.typeB, ctx.last), [pb] = prefs(O.cols, ctx.typeB, ctx.last);
    if (pa && !pb) return res(pa); if (pb && !pa) return res(opp(pb)); if (pa && pb && pa !== pb) return res(pa);
    const d1 = cd(F.cols), d2 = cd(O.cols);
    if (d1 < d2) return res('w'); if (d2 < d1) return res('b');
    for (let r = ctx.round - 1; r >= 1; r--) {   // en son farklı renkle oynadıkları turun tersi
      const x = F.colRound[r], y = O.colRound[r];
      if (x && y && x !== y) return res(opp(x));
    }
    if (pa) return res(pa);
    if (ctx.typeB) {   // SM: renk geçmişi tamamen eşitse başlangıç sırası (TPN) küçük olan takım beyaz alır
      const lo = ctx.tpn[a] < ctx.tpn[b] ? a : b, hi = lo === a ? b : a, ll = S[lo].cols[S[lo].cols.length - 1];
      const wantW = ll === 'b' || !ll;   // lo takımın son rengi siyahsa beyaz sırası ondadır
      return wantW ? { w: lo, b: hi } : { w: hi, b: lo };
    }
    const lf = F.cols[F.cols.length - 1]; return res(lf ? opp(lf) : ctx.init);
  }

  /** Verilen takımlardan hiç tekrar eşleşme olmadan tam eşleşme kurulabilir mi (C1)? */
  function completable(ts, S) {
    if (!ts.length) return true; if (ts.length % 2) return false;
    const [a, ...rest] = ts;
    for (let i = 0; i < rest.length; i++) { const b = rest[i]; if (!S[a].played.has(b) && completable(rest.filter((_, j) => j !== i), S)) return true; }
    return false;
  }
  function* matchings(items) {
    if (!items.length) { yield []; return; }
    const a = items[0];
    for (let i = 1; i < items.length; i++) for (const rest of matchings(items.slice(1, i).concat(items.slice(i + 1)))) yield [[a, items[i]]].concat(rest);
  }
  function* combos(arr, k, start) {
    start = start || 0; if (k === 0) { yield []; return; }
    for (let i = start; i <= arr.length - k; i++) for (const c of combos(arr, k - 1, i + 1)) yield [arr[i]].concat(c);
  }

  /** Bir sonraki turu İsviçre kurallarıyla eşler. teams: [{id,tpn}] (yalnız oynayacak takımlar). */
  function pairSwissClassic(teams, rounds, opt) {
    const o = Object.assign({ mode: 'sm', byeMP: 1, byeGP: 2, initialWhite: true, totalRounds: null }, opt || {});
    const round = rounds.length + 1, ids = teams.map(t => t.id), tpn = {}; teams.forEach(t => { tpn[t.id] = t.tpn; });
    const all = new Set(ids); rounds.forEach(r => { (r.pairings || []).forEach(p => { all.add(p.w); all.add(p.b); }); });
    const S = stateOf(Array.from(all), rounds, o), sm = o.mode === 'sm';
    const ctx = { tpn, init: o.initialWhite === false ? 'b' : 'w', typeB: sm, last: !!o.totalRounds && round === o.totalRounds, round };
    const last2 = !!o.totalRounds && round >= o.totalRounds - 1, byTpn = (a, b) => tpn[a] - tpn[b];
    let active = ids.slice().sort(byTpn), bye = null;
    if (active.length % 2) {   // PAB: C2 uygun, en düşük MP, en çok maç, en büyük TPN
      let c = active.filter(t => !S[t].pab && !S[t].ffWin && completable(active.filter(x => x !== t), S));
      if (!c.length) throw new Error('Eşleşmesi kalmamış takımlar var: bye verilecek uygun takım bulunamadı.');
      const mn = Math.min(...c.map(t => S[t].mp)); c = c.filter(t => S[t].mp === mn);
      const mx = Math.max(...c.map(t => S[t].n)); c = c.filter(t => S[t].n === mx);
      bye = c.sort(byTpn)[c.length - 1]; active = active.filter(t => t !== bye);
    }
    if (!completable(active, S)) throw new Error('Tekrar eşleşme olmadan tüm takımlar eşlenemiyor.');
    // Dutch usulü yukarıdan aşağı: her puan grubu = üstten inen (MDP) + o puandaki takımlar; en çok çift kurulur, kalanlar alta iner.
    const pairs = [], scores = Array.from(new Set(active.map(t => S[t].mp))).sort((a, b) => b - a);
    let carried = [];
    scores.forEach((sc, gi) => {
      const res = active.filter(t => S[t].mp === sc).sort(byTpn), car = carried.slice().sort((a, b) => S[b].mp - S[a].mp || byTpn(a, b));
      const G = car.concat(res), lower = active.filter(t => S[t].mp < sc), carSet = new Set(car), rk = new Map(G.map((t, i) => [t, i]));
      const pairG = (Gp, Lset) => {   // Gp içinde tekrar eşleşmesiz en iyi eşleşme: {key,p}
        const cost = (prs) => { let c8 = 0, c9 = 0; for (const [a, b] of prs) { const x = colours(a, b, S, ctx);
            [[x.w, 'w'], [x.b, 'b']].forEach(([t, cc]) => { const [pt, st] = prefs(S[t].cols, ctx.typeB, ctx.last); if (pt && pt !== cc) { c8++; if (st) c9++; } }); } return [c8, c9]; };
        // Dutch tanımlayıcı: önce üstten gelenler (MDP) sırayla kalan takımlarla; kalanlar S1/S2 yarılarına göre (yarı içi çiftler daha kötü)
        const ident = (prs) => {
          const pm = new Map(); prs.forEach(([a, b]) => { pm.set(a, b); pm.set(b, a); });
          const A = car.filter(t => pm.has(t)).map(t => rk.get(pm.get(t)));
          const mdpPartner = new Set(car.filter(t => pm.has(t)).map(t => pm.get(t)));
          const rem = Gp.filter(t => !carSet.has(t) && !mdpPartner.has(t)), half = rem.length / 2, S1 = rem.slice(0, half), S1s = new Set(S1);
          const nonCross = S1.filter(t => !pm.has(t) || S1s.has(pm.get(t)) || !rem.includes(pm.get(t))).length;
          return [nonCross].concat(A, S1.map(t => (pm.has(t) ? rk.get(pm.get(t)) : -1)));
        };
        if (Gp.length > 10) { const half = Gp.length / 2, tops = Gp.slice(0, half), bots = Gp.slice(half);
          const dfs = (i, used) => { if (i === half) return []; for (const b of bots) { if (used.has(b) || S[tops[i]].played.has(b)) continue; const r = dfs(i + 1, new Set(used).add(b)); if (r) return [[tops[i], b]].concat(r); } return null; };
          const p = dfs(0, new Set()) || firstMatching(Gp, S); return p ? { key: [0], p } : null; }
        let best = null;
        for (const m of matchings(Gp)) { if (m.some(([a, b]) => S[a].played.has(b))) continue;
          const prs = m.map(([a, b]) => (rk.get(a) < rk.get(b) ? [a, b] : [b, a])), [c8, c9] = cost(prs);
          const key = [c8, c9].concat(ident(prs)); if (!best || cmp(key, best.key) < 0) best = { key, p: prs }; }
        return best;
      };
      let pick = null;
      for (let m = G.length % 2; m <= G.length && !pick; m += 2) {
        if (!gi && false) break;
        const isLastGroup = gi === scores.length - 1; if (isLastGroup && m > 0) break;
        let best = null;
        const tryL = (L) => {
          const Lset = new Set(L), Gp = G.filter(t => !Lset.has(t)), rest = lower.concat(L);
          if (!completable(rest, S)) return;
          const e = pairG(Gp, Lset); if (!e) return;
          const key = [L.filter(t => carSet.has(t)).length, L.filter(t => S[t].floatPrev).length].concat(e.key);
          if (!best || cmp(key, best.key) < 0) best = { key, p: e.p, L };
        };
        if (G.length > 10 && m > 0) { // büyük torba: en alt sıradakiler alta iner (ilk uygun)
          for (const L of combos(G.slice().reverse(), m)) { tryL(L.slice().reverse()); if (best) break; }
        } else for (const L of combos(G, m)) tryL(L);
        pick = best;
      }
      if (!pick) throw new Error('Bu tur için geçerli eşleşme bulunamadı.');
      pairs.push(...pick.p); carried = pick.L;
    });
    const out = pairs.map(([a, b]) => colours(a, b, S, ctx));
    // masa sırası: yüksek MP, sonra düşük TPN'li takım
    out.sort((p, q) => Math.max(S[q.w].mp, S[q.b].mp) - Math.max(S[p.w].mp, S[p.b].mp) || (S[q.w].mp + S[q.b].mp) - (S[p.w].mp + S[p.b].mp) || Math.min(tpn[p.w], tpn[p.b]) - Math.min(tpn[q.w], tpn[q.b]));
    return { pairings: out.map(x => ({ w: x.w, b: x.b })), bye };
  }

  /** Takım İsviçre eşlemesi: bireysel Dutch motoru (engine.js) takımlara uyarlanır (puan = MP/2, renk = 1. masa rengi, TPN = başlangıç sırası).
   *  SM'in 6 gerçek takım turnuvasında eşleşmelerin %97'sini tutturur (eski takım motoru %73). mode 'sm' → SM uyumlu, 'fide' → FIDE 2026 metni, 'classic' → eski motor. */
  function pairSwiss(teams, rounds, opt) {
    const o = Object.assign({ mode: 'sm', byeMP: 1, byeGP: 2, initialWhite: true, totalRounds: null }, opt || {});
    if (o.mode === 'classic') return pairSwissClassic(teams, rounds, opt);
    const IE = (typeof module !== 'undefined' && module.exports) ? require('../engine.js') : root.Engine;
    const tpn = {}; teams.forEach(t => { tpn[t.id] = t.tpn; });
    const seen = new Set(teams.map(t => t.id)); (rounds || []).forEach(r => { (r.pairings || []).forEach(p => { seen.add(p.w); seen.add(p.b); }); (r.byes || []).forEach(b => seen.add(b)); });
    const players = Array.from(seen).map(id => ({ id, no: tpn[id] != null ? tpn[id] : 100000 + id, status: 'active', joinRound: 1, name: 'T' + id }));
    const res = (p) => { const gw = +p.gw || 0, gb = +p.gb || 0; if (p.ff) return gw > gb ? '+-' : '-+'; return gw > gb ? '1-0' : gw < gb ? '0-1' : '1/2'; };
    const rs = (rounds || []).map(r => ({ pairings: (r.pairings || []).map((p, i) => ({ board: i + 1, w: p.w, b: p.b, result: res(p) })), byes: (r.byes || []).map(id => ({ p: id, type: 'bye', pts: o.byeMP / 2 })), skip: [] }));
    let bye = null;
    if (teams.length % 2) {   // PAB (SM/C.04.6): C2 uygun, kalan takımlar tekrarsız eşlenebilen, en düşük MP, en çok maç, en büyük TPN
      const S = stateOf(Array.from(seen), rounds || [], o), ids = teams.map(t => t.id);
      let c = ids.filter(t => !S[t].pab && !S[t].ffWin && completable(ids.filter(x => x !== t), S));
      if (!c.length) throw new Error('Eşleşmesi kalmamış takımlar var: bye verilecek uygun takım bulunamadı.');
      const mn = Math.min(...c.map(t => S[t].mp)); c = c.filter(t => S[t].mp === mn);
      const mx = Math.max(...c.map(t => S[t].n)); c = c.filter(t => S[t].n === mx);
      bye = c.sort((a, b) => tpn[a] - tpn[b])[c.length - 1];
    }
    const act = new Set(teams.map(t => t.id).filter(id => id !== bye)), round = rs.length + 1;
    rs.push({ pairings: [], byes: [], skip: Array.from(seen).filter(id => !act.has(id)) });
    const st = { players, rounds: rs, settings: { byePoints: o.byeMP / 2, totalRounds: o.totalRounds } };
    const out = IE.pairSwiss(st, { round, totalRounds: o.totalRounds || round + 5, initialWhite: o.initialWhite !== false, pairMode: o.mode === 'fide' ? 'fide2026' : 'sm' });
    return { pairings: out.pairs.map(p => ({ w: p.w, b: p.b })), bye };
  }
  const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  function firstMatching(ts, S) {
    if (!ts.length) return []; const [a, ...rest] = ts;
    for (let i = 0; i < rest.length; i++) { const b = rest[i]; if (S[a].played.has(b)) continue; const r = firstMatching(rest.filter((_, j) => j !== i), S); if (r) return [[a, b]].concat(r); }
    return null;
  }

  /** Berger (FIDE tabloları): n takım, r. tur (1..), double: ikinci devrede renkler ters. TPN = başlangıç/çekiliş numarası. */
  function pairBerger(teams, round, double) {
    const list = teams.slice().sort((a, b) => a.tpn - b.tpn).map(t => t.id), real = list.length, n = real % 2 ? real + 1 : real;
    const per = n - 1, cycle = Math.floor((round - 1) / per), r = ((round - 1) % per) + 1;
    if (!double && cycle > 0) throw new Error('Berger turları tamamlandı.');
    const idx = (i) => (i <= real ? list[i - 1] : null), x = r % 2 ? (r + 1) / 2 : n / 2 + r / 2, pr = [];
    const wrap = (v) => ((v - 1) % per + per) % per + 1;
    pr.push(r % 2 ? [x, n] : [n, x]);
    for (let k = 1; k < n / 2; k++) pr.push([wrap(x + k), wrap(x - k)]);
    let pairings = [], bye = null;
    for (let [a, b] of pr) { if (cycle % 2) [a, b] = [b, a]; const A = idx(a), B = idx(b); if (A && B) pairings.push({ w: A, b: B }); else bye = A || B; }
    return { pairings, bye };
  }

  /** Eşitlik bozma (SM'nin 6 turluk gerçek turnuvasıyla 18/18 doğrulandı):
   *  MP; Res. = MP'si eşit takımlar kendi aralarında HEPSİ birbiriyle oynadıysa aralarındaki maçlardan alınan MP, yoksa 0;
   *  MPSum = rakiplerin son MP toplamı − en düşüğü (oynanmayan tur 0; bye girdisi = kendi toplam MP + 1);
   *  BT = masa sonucu × ağırlık (100/94/90/88). Pairing'de bd: [[beyazın, siyahın masa puanı], ...] varsa BT hesaplanır. */
  function tieBreaks(ids, rounds, opt) {
    const o = Object.assign({ byeMP: 1, byeGP: 2, weights: [100, 94, 90, 88] }, opt || {}), S = stateOf(ids, rounds, o), nR = rounds.length;
    const bt = {}, mm = {}, byeN = {}, sbl = {}, gsl = {}, wins = {}, draws = {}, brd = {}; const ent = {}, ffWins = {}; ids.forEach(t => { ent[t] = []; ffWins[t] = 0; }); ids.forEach(t => { brd[t] = [0, 0, 0, 0]; bt[t] = 0; byeN[t] = 0; sbl[t] = []; gsl[t] = []; wins[t] = 0; draws[t] = 0; });
    const runMp = {}; ids.forEach(t => { runMp[t] = 0; });   // MPSum sanal rakibi için: o turdan önceki MP
    rounds.forEach((r, ri) => {
      const gain = {};
      (r.pairings || []).forEach(p => {
        if (!S[p.w] || !S[p.b]) return; const gw = +p.gw || 0, gb = +p.gb || 0;
        gain[p.w] = mpOf(gw, gb, p.ff); gain[p.b] = mpOf(gb, gw, p.ff);
        mm[p.w + '|' + p.b] = mpOf(gw, gb, p.ff); mm[p.b + '|' + p.w] = mpOf(gb, gw, p.ff);
        gsl[p.w].push([p.b, gw]); gsl[p.b].push([p.w, gb]); if (mpOf(gw, gb, p.ff) === 2) wins[p.w]++; if (mpOf(gb, gw, p.ff) === 2) wins[p.b]++;
        if (mpOf(gw, gb, p.ff) === 1) { draws[p.w]++; draws[p.b]++; }
        sbl[p.w].push([p.b, mpOf(gw, gb, p.ff)]); sbl[p.b].push([p.w, mpOf(gb, gw, p.ff)]);
        if (p.ff) { const wW = gw > gb, W = wW ? p.w : p.b, L = wW ? p.b : p.w; ent[W].push([L, 'ffw', ri, runMp[W], 2]); ent[L].push([W, 'ffl', ri, runMp[L], 0]); ffWins[W]++; }
        else { ent[p.w].push([p.b, 'g']); ent[p.b].push([p.w, 'g']); }
        (p.bd || []).forEach((x, i) => { bt[p.w] += (o.weights[i] || 0) * x[0]; bt[p.b] += (o.weights[i] || 0) * x[1]; if (i < 4) { brd[p.w][i] += +x[0] || 0; brd[p.b][i] += +x[1] || 0; } });
      });
      (r.byes || []).forEach(t => { if (S[t]) { byeN[t]++; for (let i = 0; i < 4; i++) brd[t][i] += 1; ent[t].push([null, 'bye', ri, runMp[t], o.byeMP]); gain[t] = o.byeMP; } });   // FIDE C.07 md.12: bye'de her masa standart galibiyet sayılır
      Object.keys(gain).forEach(t => { if (t in runMp) runMp[t] += gain[t]; });
    });
    const out = {};
    const opps = (t) => sbl[t].map(([u]) => (S[u] ? S[u].mp : 0));
    ids.forEach(t => {
      // MPSum [56], oynanmamış maçlar Swiss-Manager gibi (7 gerçek SM takım turnuvasında 146/146 takım birebir):
      //  oynanan maç → rakibin MP'si; rakibin her hükmen galibiyeti beraberlik sayılır (MP − 1);
      //  kendi bye'ı ve hükmen galibiyeti → sanal rakip: o turdan önceki MP + (2 − o turda alınan MP) + kalan tur sayısı × 1;
      //  kendi hükmen yenilgisi → kazananın MP'si − 2; eşlenmediği/gelmediği tur → 0. Her maç bir girdi (çift Berger'de aynı rakip iki kez).
      const v = ent[t].map(([u, kind, r, before, got]) => kind === 'g' ? S[u].mp - ffWins[u] : kind === 'ffl' ? S[u].mp - 2 : before + (2 - got) + (nR - r - 1));
      const unplayed = nR - S[t].n - byeN[t]; for (let i = 0; i < unplayed; i++) v.push(0);
      // aynı rakibe iki kez karşı oynama (çift Berger) için played kümesi yetmez: maç sayısı kadar girdi
      while (v.length < nR) v.push(0);
      v.sort((a, b) => a - b); out[t] = { mp: S[t].mp, gp: S[t].gp, n: S[t].n, mpsum: v.slice(1).reduce((a, b) => a + b, 0), bt: bt[t], res: 0, wins: wins[t], draws: draws[t], losses: S[t].n - wins[t] - draws[t], bh: opps(t).reduce((a, x) => a + x, 0), bh1: opps(t).slice().sort((a, b) => a - b).slice(1).reduce((a, x) => a + x, 0), bhgp: gsl[t].reduce((a, [u]) => a + (S[u] ? S[u].gp : 0), 0), gsb: gsl[t].reduce((a, [u, g]) => a + (S[u] ? S[u].mp : 0) * g, 0), sb: sbl[t].reduce((a, [u, m]) => a + (S[u] ? S[u].mp : 0) * m / 2, 0),   // sb: Sonneborn-Berger (rakip MP × alınan MP/2)
        bc: brd[t].reduce((a, x, i) => a + (i + 1) * x, 0),   // BC (C.07 12.1): masa no × o masada alınan oyun puanı toplamı; DÜŞÜK iyi
        tbr: brd[t].slice(),   // TBR (12.2): 1., 2., 3., 4. masada alınan toplam puan; sırayla karşılaştırılır
        bbe: [brd[t][0] + brd[t][1] + brd[t][2], brd[t][0] + brd[t][1], brd[t][0]] };   // BBE (12.3): alt masa çıkarılarak toplam: 1-3, 1-2, 1. masa
    });
    const byMp = {}; ids.forEach(t => { (byMp[S[t].mp] = byMp[S[t].mp] || []).push(t); });
    Object.values(byMp).forEach(g => {
      if (g.length < 2) return;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (mm[g[i] + '|' + g[j]] == null) return;
      g.forEach(t => { out[t].res = g.reduce((a, u) => a + (u === t ? 0 : mm[t + '|' + u]), 0); });
    });
    Object.defineProperty(out, '__mm', { value: mm });   // rank(): Res. (aralarındaki maç) eşit kalan takımlar arasında hesaplanır
    return out;
  }
  /** Sıralama: MP, Res., MPSum, BT; tümü eşitse ortak sıra (rank) verilir. tpn: {id: sıra no}. */
  const TB_KEYS = ['res', 'mpsum', 'bt', 'gp', 'sb', 'wins', 'bh', 'bh1', 'bhgp', 'gsb', 'bc', 'tbr', 'bbe'], TB_LOWER = ['bc'], TB_DEFAULT = ['res', 'mpsum', 'bt', 'gp'], TB_BERGER = ['res', 'gp', 'bt'];   // TSF "Eşitlik Bozma ve Sıralama Yöntemleri" (26/11/2026'dan itibaren): İsviçre MP[13] → Res.[14] → MPSum[56] → BT[15] → OP[1] → kura; Berger MP[13] → Res.[14] → OP[1] → BT[15] → kura
  const cleanOrder = (o) => { const r = []; (Array.isArray(o) ? o : TB_DEFAULT).forEach(k => { if (TB_KEYS.includes(k) && !r.includes(k)) r.push(k); }); return r; };
  /** opt.order: MP'den sonra uygulanacak eşitlik bozma ölçütleri (sıralı); en sonda kura = başlangıç sırası. */
  function rank(ids, rounds, tpn, opt) {
    const order = cleanOrder(opt && opt.order), tb = tieBreaks(ids, rounds, opt), mm = tb.__mm || {};
    const val = (t, c) => [].concat(tb[t][c]).map(v => (TB_LOWER.includes(c) ? -v : v));
    const cmpDesc = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; };
    // Kademeli sıralama (SM gibi): önce MP; her ölçüt yalnızca önceki ölçütlerde hâlâ eşit kalan takımlar arasında uygulanır.
    // Res. (aralarındaki maç) da böyle: eşit kalan grubun tüm üyeleri birbiriyle oynadıysa o maçlardaki MP, yoksa 0.
    const hasRes = order.includes('res'); if (hasRes) ids.forEach(t => { tb[t].res = 0; });
    const byMp = {}; ids.forEach(t => { (byMp[tb[t].mp] = byMp[tb[t].mp] || []).push(t); });
    let groups = Object.keys(byMp).map(Number).sort((a, b) => b - a).map(m => byMp[m]);
    order.forEach(c => {
      const next = [];
      groups.forEach(g => {
        if (g.length < 2) { next.push(g); return; }
        const vals = new Map();
        if (c === 'res') {
          let all = true; for (let i = 0; i < g.length && all; i++) for (let j = i + 1; j < g.length; j++) if (mm[g[i] + '|' + g[j]] == null) { all = false; break; }
          g.forEach(t => { tb[t].res = all ? g.reduce((a, u) => a + (u === t ? 0 : mm[t + '|' + u]), 0) : 0; vals.set(t, [tb[t].res]); });
        } else g.forEach(t => vals.set(t, val(t, c)));
        const sg = g.slice().sort((a, b) => cmpDesc(vals.get(a), vals.get(b)));
        let run = [sg[0]]; for (let i = 1; i < sg.length; i++) { if (cmpDesc(vals.get(sg[i]), vals.get(run[0])) === 0) run.push(sg[i]); else { next.push(run); run = [sg[i]]; } } next.push(run);
      });
      groups = next;
    });
    const list = []; let r = 1;
    groups.forEach(g => { g.slice().sort((a, b) => tpn[a] - tpn[b]).forEach(t => { tb[t].rank = r; list.push(t); }); r += g.length; });
    return list.map(t => Object.assign({ id: t }, tb[t]));
  }

  const API = { roundsFor, TB_KEYS, TB_LOWER, TB_DEFAULT, TB_BERGER, cleanOrder, tieBreaks, rank, plan, pairSwiss, pairSwissClassic, pairBerger, stateOf, mpOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TeamEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
