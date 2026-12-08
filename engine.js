/* =========================================================================
 * Eşlendirme motoru  (İsviçre / FIDE-Dutch ilkeleri + Berger + Eşitlik bozma)
 * Kaynak: TSF Yarışma Yönergeleri Hazırlama ve Uygulama Prosedürü, MHK eğitim
 * notları (Eşlendirme-1/2, Eşitlik Bozma), "Eşitlik bozma yöntemleri" belgesi.
 * Tarayıcıda window.Engine, Node'da module.exports olarak kullanılır.
 * ========================================================================= */
(function (root) {
  'use strict';
  const Matching = root.Matching || (typeof require !== 'undefined' ? require('./js/matching.js') : null);

  /* ------------------------------------------------------------------ *
   *  Yardımcılar
   * ------------------------------------------------------------------ */
  const TITLE_ORDER = ['GM', 'IM', 'WGM', 'FM', 'WIM', 'CM', 'WFM', 'WCM'];
  const trCollator = new Intl.Collator('tr', { sensitivity: 'base' });

  function titleRank(t) {
    const i = TITLE_ORDER.indexOf((t || '').toUpperCase());
    return i < 0 ? 99 : i;
  }
  function startRating(p) { return Math.max(+p.rating || 0, +p.elo || 0); }

  /** Başlangıç sıralaması: kuvvet puanı (UKD/ELO yüksek olan) > unvan (yalnız puanlılarda) > alfabetik (soyad, ad; Türkçe A–Z). UKD/ELO’su olmayanlar yalnız soyada göre. */
  function sortStartingList(players) {
    return players.slice().sort((a, b) =>
      startRating(b) - startRating(a) ||
      (startRating(a) > 0 ? titleRank(a.title) - titleRank(b.title) : 0) ||   // puansızlarda unvan değil, yalnız soyad A–Z
      trCollator.compare(a.surname || '', b.surname || '') ||
      trCollator.compare(a.firstname || '', b.firstname || ''));
  }

  /* ------------------------------------------------------------------ *
   *  Turnuva verisinden oyuncu geçmişi
   *
   *  state = { players:[{id,no,...,status,joinRound}], rounds:[{pairings:[{board,w,b,result}],
   *            byes:[{p,type}]}], settings:{ byePoints, totalRounds, ...} }
   *  result: '1-0' | '0-1' | '1/2' | '+-' (beyaz hükmen kazanır) | '-+' | '--' | null
   * ------------------------------------------------------------------ */
  function resultPoints(res, asWhite) {
    switch (res) {
      case '1-0': return asWhite ? 1 : 0;
      case '0-1': return asWhite ? 0 : 1;
      case '1/2': return 0.5;
      case '+-': return asWhite ? 1 : 0;
      case '-+': return asWhite ? 0 : 1;
      case '--': return 0;
      default: return null;
    }
  }
  const isForfeit = (res) => res === '+-' || res === '-+' || res === '--';

  /**
   * Her oyuncu için tur tur kayıt çıkarır.
   * kayıt: { r, kind:'game'|'fwin'|'floss'|'bye'|'half'|'none', opp, color:'W'|'B'|null, pts, played }
   * 'none' = eşlendirilmedi / tura katılmadı (0 puan).
   * Yalnızca sonucu girilmiş turlar (upto) dikkate alınır.
   */
  function buildHistory(state, upto) {
    const hist = new Map();
    state.players.forEach(p => hist.set(p.id, []));
    const nR = Math.min(upto == null ? state.rounds.length : upto, state.rounds.length);
    for (let r = 1; r <= nR; r++) {
      const rd = state.rounds[r - 1];
      const seen = new Set();
      for (const pr of rd.pairings) {
        const res = pr.result;
        const wp = resultPoints(res, true), bp = resultPoints(res, false);
        const mk = (me, opp, color, pts) => {
          let kind = 'game';
          if (isForfeit(res)) kind = pts === 1 ? 'fwin' : 'floss';
          return { r, kind, opp, color: kind === 'game' ? color : null, pts: pts == null ? 0 : pts,
                   played: kind === 'game', pending: pts == null, forfeitColor: color };
        };
        if (hist.has(pr.w)) { hist.get(pr.w).push(mk(pr.w, pr.b, 'W', wp)); seen.add(pr.w); }
        if (hist.has(pr.b)) { hist.get(pr.b).push(mk(pr.b, pr.w, 'B', bp)); seen.add(pr.b); }
      }
      for (const by of (rd.byes || [])) {
        // PAB puanı turnuva boyunca sabittir (C.04.1:3): tur kaydında 'pts' varsa o, yoksa (içe aktarılan/eski kayıtlar) ayardaki değer
        const pts = by.type === 'bye' ? (by.pts != null ? +by.pts : (state.settings.byePoints != null ? +state.settings.byePoints : 1))
                  : by.type === 'half' ? 0.5 : 0;
        hist.get(by.p).push({ r, kind: by.type === 'bye' ? 'bye' : by.type === 'half' ? 'half' : 'none',
                              opp: null, color: null, pts, played: false, skip: by.type === 'zero' });
        seen.add(by.p);
      }
      // bu turda hiçbir kaydı olmayan oyuncular (geç katılan, çekilen) -> 'none'
      for (const p of state.players) {
        if (!seen.has(p.id)) hist.get(p.id).push({ r, kind: 'none', opp: null, color: null, pts: 0, played: false });
      }
    }
    return hist;
  }

  const totalPoints = (h) => h.reduce((s, x) => s + x.pts, 0);

  /* ------------------------------------------------------------------ *
   *  Renk tercihi (FIDE Dutch)
   * ------------------------------------------------------------------ */
  function colorInfo(h) {
    const seq = h.filter(x => x.played).map(x => x.color);
    const W = seq.filter(c => c === 'W').length, B = seq.length - W;
    const cd = W - B;
    const last = seq[seq.length - 1] || null;
    const last2 = seq.length >= 2 && seq[seq.length - 1] === seq[seq.length - 2] ? last : null;
    let pref = null, strength = -1;
    if (seq.length === 0) { pref = null; strength = -1; }
    else if (Math.abs(cd) >= 2) { pref = cd > 0 ? 'B' : 'W'; strength = 2; }
    else if (last2) { pref = last2 === 'W' ? 'B' : 'W'; strength = 2; }
    else if (Math.abs(cd) === 1) { pref = cd > 0 ? 'B' : 'W'; strength = 1; }
    else { pref = last === 'W' ? 'B' : 'W'; strength = 0; }
    return { seq, cd, last, pref, strength };
  }
  const opposite = (c) => (c === 'W' ? 'B' : 'W');

  /* ------------------------------------------------------------------ *
   *  İSVİÇRE SİSTEMİ (FIDE Dutch ilkeleri)
   * ------------------------------------------------------------------ */

  /** Masa sırası (C.04.2 3.6): üstteki sporcunun puanı, çiftin toplam puanı, üstteki sporcunun TPN'i. x/y: { _hi, _lo } (sıralamada üstteki/alttaki). */
  function tableCmp(x, y) {
    const xs = Math.max(x._hi.score, x._lo.score), ys = Math.max(y._hi.score, y._lo.score);
    return ys - xs || (y._hi.score + y._lo.score) - (x._hi.score + x._lo.score) || x._hi.no - y._hi.no;
  }
  /** Bir tur kaydı için float işareti: 'D' aşağı, 'U' yukarı, '-' yok. a/b: oyuncunun ve rakibin tur öncesi puanı. */
  function floatMark(e, a, b, legacy) {
    if (legacy) {   // 'sm' (Swiss-Manager uyumu): yarım bye float değil, hükmen yenilgi puan farkına göre işaretlenir
      if (e.kind === 'bye' || e.kind === 'fwin') return 'D';
      if (e.opp == null || b == null) return '-';
      return b < a ? 'D' : b > a ? 'U' : '-';
    }
    if (e.kind === 'bye' || e.kind === 'fwin' || e.kind === 'half') return 'D';   // PAB, hükmen galibiyet, yarım bye (oynamadan kayıptan fazla puan)
    if (e.kind === 'floss' || e.opp == null || b == null) return '-';             // hükmen yenilgi float değildir
    return b < a ? 'D' : b > a ? 'U' : '-';
  }
  function floatMarks(hist, id) {
    const h = hist.get(id) || []; let sc = 0;
    return h.map(e => { const a = sc; sc += e.pts; const oh = e.opp != null ? hist.get(e.opp) : null; const b = oh ? oh.filter(z => z.r < e.r).reduce((q, z) => q + z.pts, 0) : null; return floatMark(e, a, b); });
  }

  /**
   * opts: { round, totalRounds, initialWhite:boolean (1 nolu sporcu 1. turda beyaz mı),
   *         nodeBudget }
   * dönüş: { pairs:[{w,b}], bye:id|null, notes:[], relaxed:bool }
   */
  function pairSwiss(state, opts) {
    const round = opts.round;
    const totalRounds = opts.totalRounds;
    // pairMode: 'sm' (varsayılan; Swiss-Manager ile uyumlu) | 'fide2026' (manual metnine birebir: topscorer '>', hükmenli çift tekrar eşlenebilir,
    // yarım bye PAB'ı engellemez, 1. tur rengi TPN paritesi). Bkz. _plan/uygulama_plani.md madde 1, 6, 7, 12.
    const fideP = !!(opts.pairMode ? opts.pairMode === 'fide2026' : (state.settings && state.settings.pairMode) === 'fide2026');
    const hist = buildHistory(state, round - 1);
    const active = state.players.filter(p => p.status !== 'withdrawn' && (p.joinRound || 1) <= round &&
                                             !(state.rounds[round - 1] && (state.rounds[round - 1].skip || []).includes(p.id)));
    // Bu tur oynamayacağını bildiren (bye 0) oyuncular dışarıda tutulur
    const info = new Map();
    for (const p of active) {
      const h = hist.get(p.id) || [];
      const ci = colorInfo(h);
      // SM UYUMU İÇİN BİLİNÇLİ SAPMA: SM'de hükmenle biten çift tekrar eşlenemez; manual C.04.3 [C1] notu serbest bırakır ('fide2026').
      const opps = new Set(h.filter(x => x.opp != null && (!fideP || x.kind === 'game')).map(x => x.opp));
      // [C2]: PAB, hükmen galibiyet (ve tam puanlı bye) alan tekrar PAB alamaz; PAB değeri 0 olsa da geçerlidir (pts şartı yok).
      // SM UYUMU İÇİN BİLİNÇLİ SAPMA: SM yarım puanlık (istek) bye'ı da engel sayar; 'fide2026'da sayılmaz (C.04.1:4).
      const gotUnplayedPoint = h.some(x => !x.played && (x.kind === 'bye' || x.kind === 'fwin' || (!fideP && x.kind === 'half')));
      // aşağı kayma geçmişi (son tur): önceki turda daha düşük puanlıyla eşlendiyse
      info.set(p.id, { p, no: p.no, score: totalPoints(h), ci, opps, gotUnplayedPoint, h, gp: h.filter(x => x.played).length });
    }
    // Float geçmişi (FIDE C.04.3 C12-C15): her tur için 'D' aşağı, 'U' yukarı, '-' float yok. PAB / hükmen galibiyet / yarım bye = aşağı float; hükmen yenilgi float değildir (C.04.1:4, 1.4.3).
    const scoreBefore = (id, idx) => (hist.get(id) || []).slice(0, idx).reduce((s, x) => s + x.pts, 0);
    for (const x of info.values()) {
      x.floatSeq = x.h.map((e, i) => floatMark(e, scoreBefore(x.p.id, i), e.opp != null && hist.has(e.opp) ? scoreBefore(e.opp, i) : null, !fideP));
    }
    // Aşağı kayacak oyuncular için ceza: bir önceki turda da aşağı kayanlar (C12) ağır, iki tur önce kayanlar (C14) hafif
    const floatPenalty = (F) => F.reduce((s, x) => {
      const q = x.floatSeq, n = q.length;
      return s + (n >= 1 && q[n - 1] === 'D' ? 10 : 0) + (n >= 2 && q[n - 2] === 'D' ? 1 : 0);
    }, 0);
    const list = active.map(p => info.get(p.id)).sort((a, b) => b.score - a.score || a.no - b.no);

    // Son turda topscorer (puanı %50'nin üstünde olan) için renk gevşetmesi (FIDE C3)
    const lastRound = round === totalRounds;
    // SM UYUMU İÇİN BİLİNÇLİ SAPMA: SM, %50'yi de topscorer sayar (coklu 10 yaş-40, 6. tur ile doğrulandı); manual 1.8 'over 50%' (> ) ister → 'fide2026'.
    const topscorer = (x) => (fideP ? x.score * 2 > (totalRounds - 1) : x.score * 2 >= (totalRounds - 1));

    // ------- Round 1 (veya hiç oynanmış maç yoksa): ortadan böl, çapraz eşle
    const firstRound = list.every(x => x.h.length === 0 || x.h.every(y => !y.played));

    const notes = [];
    let nodes = 0;
    const budget = opts.nodeBudget || 2500000;
    const LOCAL_CAP = 6000;

    // Renk çatışması maliyeti: aynı rengi isteyen iki oyuncu. Hafif=1, güçlü=4, mutlak=60.
    // Maliyet sözlüksel: her tercihi karşılanmayan çift 100 (C10), güçlü tercih de kaçıyorsa +1 (C11), mutlak çatışma +10000.
    function conflictCost(a, b) {
      if (a.ci.pref && b.ci.pref && a.ci.pref === b.ci.pref) {
        const m = Math.min(a.ci.strength, b.ci.strength);
        return m === 0 ? 100 : m === 1 ? 101 : 10101;
      }
      return 0;
    }
    // Atama problemi (Macar algoritması): satırlar (S1 kalanı) sütunlara (S2 boşları) en düşük maliyetle; uyumsuz = engel.
    const BIG = 1e7;
    const pcMemo = new Map();
    let forbidP = null;   // C13/C15 araması: belirli (MDP, yerleşik) çiftleri geçici olarak yasaklar
    function pairCost(a, b, absMode) {
      if (forbidP && forbidP(a, b)) return BIG;
      const k = (absMode + 1) * 1e9 + a.no * 1e4 + b.no;
      let v = pcMemo.get(k);
      if (v === undefined) { v = compat(a, b, absMode) ? conflictCost(a, b) : BIG; pcMemo.set(k, v); }
      return v;
    }
    // C: satır x sütun maliyet matrisi (önceden hesaplanmış); ri/ci: kullanılacak satır/sütun indisleri. En düşük toplam atama maliyeti.
    function assignMat(C, ri, ci) {
      const n = ri.length, m = ci.length;
      if (n === 0) return 0;
      if (n > m) return Infinity;
      const u = new Float64Array(n + 1), v = new Float64Array(m + 1), pm = new Int32Array(m + 1), way = new Int32Array(m + 1);
      const minv = new Float64Array(m + 1), usedc = new Uint8Array(m + 1);
      for (let i = 1; i <= n; i++) {
        pm[0] = i; let j0 = 0;
        minv.fill(Infinity); usedc.fill(0);
        do {
          usedc[j0] = 1; const i0 = pm[j0]; let delta = Infinity, j1 = 0;
          const row = C[ri[i0 - 1]];
          for (let j = 1; j <= m; j++) if (!usedc[j]) {
            const cur = row[ci[j - 1]] - u[i0] - v[j];
            if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
            if (minv[j] < delta) { delta = minv[j]; j1 = j; }
          }
          for (let j = 0; j <= m; j++) { if (usedc[j]) { u[pm[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
          j0 = j1;
        } while (pm[j0] !== 0);
        do { const j1 = way[j0]; pm[j0] = pm[j1]; j0 = j1; } while (j0);
      }
      let tot = 0;
      for (let j = 1; j <= m; j++) if (pm[j]) tot += C[ri[pm[j] - 1]][ci[j - 1]];
      return tot >= BIG ? Infinity : tot;
    }
    // absMode: 0 = mutlak renk çatışması yasak (son turda üst puanlılar hariç); -1 = hiçbir renk kısıtı yok (son çare)
    function compat(a, b, absMode) {
      if (a.opps.has(b.p.id)) return false;
      if (a.ci.pref && b.ci.pref && a.ci.pref === b.ci.pref && a.ci.strength === 2 && b.ci.strength === 2) {
        if (absMode <= -1) return true;
        if (lastRound && (topscorer(a) || topscorer(b))) return true;   // [C3] (manual 2.1.3): topscorer olmayan, topscorer ile mutlak tercih çakışmasında da eşlenebilir
        return false;
      }
      return true;
    }


    // ---- Yedek çözücü: Edmonds blossom ile tam eşleşme (sözlük sırası aramanın yetmediği büyük gruplar için)
    function matchingFallback(R, absMode) {
      const n = R.length;
      const adj = Array.from({ length: n }, () => []);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && compat(R[i], R[j], absMode)) adj[i].push(j);
      // renk çatışması az olan komşular önce
      for (let i = 0; i < n; i++) adj[i].sort((a, b) => conflictCost(R[i], R[a]) - conflictCost(R[i], R[b]) || Math.abs(a - i - n / 2) - Math.abs(b - i - n / 2));
      const match = new Array(n).fill(-1), p = new Array(n), base = new Array(n), used = new Array(n), blossom = new Array(n);
      let q = [];
      function lca(a, b) {
        const u = new Array(n).fill(false);
        for (;;) { a = base[a]; u[a] = true; if (match[a] === -1) break; a = p[match[a]]; }
        for (;;) { b = base[b]; if (u[b]) return b; b = p[match[b]]; }
      }
      function markPath(v, b, children) {
        while (base[v] !== b) {
          blossom[base[v]] = blossom[base[match[v]]] = true;
          p[v] = children; children = match[v]; v = p[match[v]];
        }
      }
      function findPath(root) {
        used.fill(false); p.fill(-1);
        for (let i = 0; i < n; i++) base[i] = i;
        used[root] = true; q = [root];
        for (let qh = 0; qh < q.length; qh++) {
          const v = q[qh];
          for (const to of adj[v]) {
            if (base[v] === base[to] || match[v] === to) continue;
            if (to === root || (match[to] !== -1 && p[match[to]] !== -1)) {
              const cb = lca(v, to);
              blossom.fill(false);
              markPath(v, cb, to); markPath(to, cb, v);
              for (let i = 0; i < n; i++) if (blossom[base[i]]) {
                base[i] = cb;
                if (!used[i]) { used[i] = true; q.push(i); }
              }
            } else if (p[to] === -1) {
              p[to] = v;
              if (match[to] === -1) return to;
              used[match[to]] = true; q.push(match[to]);
            }
          }
        }
        return -1;
      }
      // açgözlü başlangıç
      for (let i = 0; i < n; i++) if (match[i] === -1) for (const j of adj[i]) if (match[j] === -1) { match[i] = j; match[j] = i; break; }
      for (let i = 0; i < n; i++) {
        if (match[i] === -1) {
          let v = findPath(i);
          while (v !== -1) { const pv = p[v], ppv = match[pv]; match[v] = pv; match[pv] = v; v = ppv; }
        }
      }
      if (match.some(x => x === -1)) return null;
      const pairs = [], seen = new Array(n).fill(false);
      let cost = 0;
      for (let i = 0; i < n; i++) if (!seen[i]) { seen[i] = seen[match[i]] = true; pairs.push([R[i], R[match[i]]]); cost += conflictCost(R[i], R[match[i]]); }
      return { pairs, cost };
    }

    // ------- Kombinasyon üretici
    function* combos(arr, k, from) {
      from = from || 0;
      if (k === 0) { yield []; return; }
      for (let i = from; i <= arr.length - k; i++) {
        for (const rest of combos(arr, k - 1, i + 1)) yield [arr[i], ...rest];
      }
    }

    // Verilen R (2p oyuncu, sıralı) ve mdp sayısı için eşlendirmeleri sırayla üret: {pairs, cost}
    function* genPairings(R, m, absMode, maxCost, lim) {
      const cap = { n: 0, lim: lim || LOCAL_CAP };
      const p = R.length / 2;
      if (p === 0) { yield { pairs: [], cost: 0 }; return; }
      let produced = false;
      if (m > 0 && m < p) {
        const S1 = R.slice(0, m), rest = R.slice(m);
        for (const x of pairS1S2(S1, rest, absMode, maxCost, cap, (usedIdxSet, c0) => {
          const remain = rest.filter((_, i) => !usedIdxSet.has(i));
          return genHomog(remain, absMode, maxCost - c0, cap);
        })) { produced = true; yield x; }
      } else {
        for (const x of genHomog(R, absMode, maxCost, cap)) { produced = true; yield x; }
      }
      if (!produced && cap.n > cap.lim && maxCost >= 100000) {
        const fb = matchingFallback(R, absMode);
        if (fb) yield fb;
      }
    }
    function* genHomog(R, absMode, maxCost, cap) {
      const p = R.length / 2;
      if (p === 0) { yield { pairs: [], cost: 0 }; return; }
      const S1 = R.slice(0, p), S2 = R.slice(p);
      yield* pairS1S2(S1, S2, absMode, maxCost, cap, null);
      for (let k = 1; k <= Math.min(2, p); k++) {
        if (cap.n > cap.lim) return;
        const cand = [];
        for (const c1 of combos(S1.map((_, i) => i), k)) {
          for (const c2 of combos(S2.map((_, i) => i), k)) {
            const diff = c2.reduce((s, i) => s + i + p, 0) - c1.reduce((s, i) => s + i, 0);
            cand.push({ c1, c2, diff });
          }
          if (cand.length > 4000) break;
        }
        /* C.04.3 4.3.2: 1) en az sayıda oyuncu (k döngüsü), 2) en küçük toplam farkı, 3) S1'den taşınanların en büyük BSN'si büyük olan, 4) S2'den taşınanların en küçük BSN'si küçük olan */
        const cmpDesc = (u, v) => { const a2 = u.slice().sort((p2, q2) => q2 - p2), b2 = v.slice().sort((p2, q2) => q2 - p2); for (let i = 0; i < a2.length; i++) if (a2[i] !== b2[i]) return b2[i] - a2[i]; return 0; };
        const cmpAsc = (u, v) => { const a2 = u.slice().sort((p2, q2) => p2 - q2), b2 = v.slice().sort((p2, q2) => p2 - q2); for (let i = 0; i < a2.length; i++) if (a2[i] !== b2[i]) return a2[i] - b2[i]; return 0; };
        cand.sort((x, y) => x.diff - y.diff || (fideP ? (cmpDesc(x.c1, y.c1) || cmpAsc(x.c2, y.c2)) : 0));
        for (const { c1, c2 } of cand.slice(0, 250)) {
          if (cap.n > cap.lim) return;
          const n1 = S1.filter((_, i) => !c1.includes(i)).concat(c2.map(i => S2[i]));
          const n2 = c1.map(i => S1[i]).concat(S2.filter((_, i) => !c2.includes(i)));
          n1.sort((a, b) => R.indexOf(a) - R.indexOf(b));
          n2.sort((a, b) => R.indexOf(a) - R.indexOf(b));
          yield* pairS1S2(n1, n2, absMode, maxCost, cap, null);
        }
      }
    }
    // S1[i] ile S2 elemanlarını sırasıyla (transpozisyon, sözlük sırası) eşle; toplam maliyet <= maxCost
    function* pairS1S2(S1, S2, absMode, maxCost, cap, tail) {
      const used = new Array(S2.length).fill(false);
      const cur = [];
      // maliyet matrisi bir kez hesaplanır
      const C = S1.map(a => S2.map(b => pairCost(a, b, absMode)));
      const allCols = S2.map((_, k) => k);
      function lowerBound(i) {
        // ucuz sınır: kalan her satır için kullanılmamış sütunlardaki en küçük maliyetlerin toplamı
        let sum = 0;
        for (let r = i; r < S1.length; r++) {
          let mn = Infinity; const row = C[r];
          for (let k = 0; k < S2.length; k++) if (!used[k] && row[k] < mn) mn = row[k];
          if (mn >= BIG) return Infinity;
          sum += mn;
        }
        return sum;
      }
      function* rec(i, cost) {
        if (++nodes > budget || ++cap.n > cap.lim) return;
        if (i < S1.length && maxCost < 100000) {
          const cb = lowerBound(i);
          if (cost + cb > maxCost) return;
          // kesin (Macar) sınır: küçük/orta bracket'ta kökte ve her 3 derinlikte; büyükte yalnız kökte ve S1 <= 24 ise
          const hung = S1.length <= 14 ? (i === 0 || i % 3 === 0) : false;
          if (hung) {
            const free = allCols.filter(k => !used[k]);
            const ri = []; for (let r = i; r < S1.length; r++) ri.push(r);
            if (cost + assignMat(C, ri, free) > maxCost) return;
          }
        }
        if (i === S1.length) {
          if (tail) {
            const usedSet = new Set(); used.forEach((u, k) => { if (u) usedSet.add(k); });
            for (const t of tail(usedSet, cost)) yield { pairs: cur.concat(t.pairs), cost: cost + t.cost };
          } else yield { pairs: cur.slice(), cost };
          return;
        }
        for (let j = 0; j < S2.length; j++) {
          if (used[j]) continue;
          if (C[i][j] >= BIG) continue;
          const c = cost + C[i][j];
          if (c > maxCost) continue;
          used[j] = true; cur.push([S1[i], S2[j]]);
          yield* rec(i + 1, c);
          cur.pop(); used[j] = false;
          if (nodes > budget || cap.n > cap.lim) return;
        }
      }
      yield* rec(0, 0);
    }

    // ------- Puan gruplarına ayır
    const groups = [];
    for (const x of list) {
      const g = groups[groups.length - 1];
      if (g && g.score === x.score) g.items.push(x); else groups.push({ score: x.score, items: [x] });
    }

    // aşağı kayan oyuncu seçimi sırası: alttaki sakinler önce; son turda float etmiş olanlar sona
    function floatOrder(L, mdpSet) {
      const idx = L.map((x, i) => i);
      return idx.sort((i, j) => {
        const a = L[i], b = L[j];
        const am = mdpSet.has(a) ? 1 : 0, bm = mdpSet.has(b) ? 1 : 0;
        if (am !== bm) return am - bm;                 // önce sakinleri tercih et (MDP ikinci kez kayarsa sona)
        return j - i;                                   // alttakiler önce
      });
    }

    let byeReq = null;   // [C5] (C.04.3 2.3.1): PAB alacak oyuncunun puanı en düşük olmalı; fide2026'da en düşük uygun puan baştan belirlenir ve C6/C7'den önce gelir
    const COST_STEPS = [0, 1, 2, 4, 8, 16, 32, 100000];
    let subCache = new Map();
    function solveRest(gi, F, absMode) {
      // alt gruplar yalnızca aşağı kayanlara (F) bağlıdır -> önbellek
      const key = gi + '|' + F.map(x => x.p.id).join(',');
      if (subCache.has(key)) return subCache.get(key);
      const it = solveGroups(gi, F, absMode);
      const r = it.next();
      const val = r.done ? null : r.value;
      if (!(nodes > budget)) subCache.set(key, val);
      return val;
    }
    function* solveGroups(gi, floaters, absMode) {
      if (gi >= groups.length) {
        if (floaters.length === 0) yield { pairs: [], bye: null, chain: [] };
        else if (floaters.length === 1 && !floaters[0].gotUnplayedPoint && (byeReq === null || floaters[0].score === byeReq)) yield { pairs: [], bye: floaters[0], chain: [] };
        return;
      }
      const grp = groups[gi];
      const mdpSet = new Set(floaters);
      const L = floaters.concat(grp.items);
      const n = L.length;
      const isLast = gi === groups.length - 1;
      const maxP = Math.floor(n / 2);
      for (let p = maxP; p >= 0; p--) {
        const k = n - 2 * p;                     // aşağı kayacak sayısı
        if (isLast && k > 1) break;
        const order = floatOrder(L, mdpSet);
        const cands = [];
        for (const pick of combos(order, k)) {
          if (cands.length >= 400) break;
          if (isLast && k === 1 && (L[pick[0]].gotUnplayedPoint || (byeReq !== null && L[pick[0]].score !== byeReq))) continue;
          cands.push(pick);
        }
        // 1) tamamlanabilir adayları bul (renk maliyetinden bağımsız), en fazla 8 aday
        const feas = [];
        for (const pick of cands) {
          if (feas.length >= (fideP ? 40 : 8)) break;
          const pickSet = new Set(pick);
          const F = pick.map(i => L[i]).sort((a, b) => b.score - a.score || a.no - b.no);
          const R = L.filter((_, i) => !pickSet.has(i));
          const m = R.filter(x => mdpSet.has(x)).length;
          let any = null;
          for (const pr of genPairings(R, m, absMode, 100000, LOCAL_CAP)) { any = pr; break; }
          if (nodes > budget) return;
          if (!any) continue;
          const sub = solveRest(gi + 1, F, absMode);
          if (nodes > budget) return;
          if (!sub) continue;
          feas.push({ F, R, m, any, sub });
        }
        if (!feas.length) continue;
        // 2) Her aday için en düşük renk maliyetini bul (C10-C11), adaylar arasında: maliyet, sonra float geçmişi cezası (C12,C14), sonra sıra
        const ranked = [];
        // Küçük bracket'ta (<=20 oyuncu) en düşük renk maliyeti tam hesaplanır: bit-maske DP, MDP-MDP çifti yasak (MDP'ler yerleşiklerle eşlenir)
        const forbidMdp = (R, m) => m > 0 && m < R.length / 2;
        function exactMin(R, m) {
          const n = R.length; if (n > 20 || n % 2) return null;
          const W = R.map(x => R.map(y => ((forbidMdp(R, m) && mdpSet.has(x) && mdpSet.has(y)) ? BIG : pairCost(x, y, absMode))));
          const memo = new Map();
          const full = (1 << n) - 1;
          function f(mask) {
            if (mask === 0) return 0;
            let v = memo.get(mask); if (v !== undefined) return v;
            let i = 0; while (!((mask >> i) & 1)) i++;
            let best = Infinity; const rest = mask & ~(1 << i);
            for (let j = i + 1; j < n; j++) if ((rest >> j) & 1) {
              const w = W[i][j]; if (w >= BIG) continue;
              const r = f(rest & ~(1 << j)); if (w + r < best) best = w + r;
            }
            memo.set(mask, best); return best;
          }
          const t = f(full);
          return t === Infinity ? Infinity : t;
        }
        // Büyük homojen bracket (>20): S1xS2 atama probleminin (Macar) en düşük renk maliyeti
        function bigMin(R, m) {
          const n2 = R.length; if (n2 <= 20 || n2 % 2 || m > 0) return null;
          const h = n2 / 2; const C = [];
          for (let i = 0; i < h; i++) { const row = []; for (let j = 0; j < h; j++) row.push(pairCost(R[i], R[h + j], absMode)); C.push(row); }
          const idx = R.slice(0, h).map((_, i) => i);
          const t = assignMat(C, idx, idx);
          return (t === Infinity || t >= BIG) ? null : t;
        }
        // Büyük bracket (>20): genel çizgede en düşük maliyetli tam eşleşme (Edmonds blossom) = C10–C13 için gerçek en iyi maliyet
        function genMin(R, m) {
          const n2 = R.length; if (n2 <= 20 || n2 % 2 || !Matching) return null;
          const fm = forbidMdp(R, m);
          const r = Matching.minCostPerfect(n2, (i, j) => { const x = R[i], y = R[j]; if (fm && mdpSet.has(x) && mdpSet.has(y)) return null; const c0 = pairCost(x, y, absMode); return c0 >= BIG ? null : c0; });
          return r ? r.cost : null;
        }
        const targets = feas.map(c => { const e = exactMin(c.R, c.m); if (e !== null) return e; const g = genMin(c.R, c.m); return g !== null ? g : bigMin(c.R, c.m); });
        /* FIDE/Swiss-Manager: skor farkı (PSD: aşağı kayanın puanı) renk maliyetinden önce gelir; renk elemesi yalnız aynı kayan-puan grubundaki adaylar arasında yapılır. */
        const byeOf = (c) => (isLast && k === 1) ? c.F[0] : ((c.sub && c.sub.bye) || null);
        const psdKey = (c) => c.F.map(z => z.score).sort((a2, b2) => b2 - a2).join(',') + '|' + (byeOf(c) ? byeOf(c).score + (fideP ? ':' + byeOf(c).gp : '') : '') + (fideP ? '|' + JSON.stringify(c.sub.chain || []) : '');
        const bestByPsd = new Map();
        feas.forEach((c, idx) => { const t = targets[idx], kk = psdKey(c); if (t !== null && (!bestByPsd.has(kk) || t < bestByPsd.get(kk))) bestByPsd.set(kk, t); });
        feas.forEach((c, idx) => {
          if (c.R.length > 20 && idx >= (fideP ? 16 : 2)) return;   // büyük bracket'ta sınırlı sayıda aday (hız)
          const t = targets[idx];
          if (t !== null && bestByPsd.has(psdKey(c)) && t > bestByPsd.get(psdKey(c)) && !(isLast && k === 1)) return;   // daha pahalı aday elenir (son grupta bye sahibi renkten önce gelir)
          const tryCost = (maxCost, lim) => { for (const pr of genPairings(c.R, c.m, absMode, maxCost, lim || 1500)) return pr; return null; };
          const improveMdp = (best, t) => {
            if (best && c.m > 0) { // C13/C15: MDP ile eşleşen yerleşik, önceki turda da yukarı float yaptıysa ceza; sözlük sırasındaki ilk 60 çözüm arasından en az cezalı
              const upOf = (pairs) => { let u = 0; pairs.forEach(([x, y]) => { let r = null; if (mdpSet.has(x) && !mdpSet.has(y)) r = y; else if (mdpSet.has(y) && !mdpSet.has(x)) r = x; if (r) { const q = r.floatSeq, k = q.length; u += (k >= 1 && q[k - 1] === 'U' ? 10 : 0) + (k >= 2 && q[k - 2] === 'U' ? 1 : 0); } }); return u; };
              let bu = upOf(best.pairs), cnt = 0;
              /* Yukarı float (C13/C15): MDP ile eşleşen yerleşik, geçen turlarda yukarı float yaptıysa mümkünse başka yerleşik seçilir. Önce yasaklı çiftlerle (önce tüm cezalılar, sonra yalnız son tur) sözlük sırasındaki ilk çözüm aranır. */
              if (bu > 0) {
                const pen1 = (x) => { const q = x.floatSeq, kk = q.length; return (kk >= 1 && q[kk - 1] === 'U' ? 10 : 0) + (kk >= 2 && q[kk - 2] === 'U' ? 1 : 0); };
                const res = (a2, b2) => (mdpSet.has(a2) && !mdpSet.has(b2) ? b2 : mdpSet.has(b2) && !mdpSet.has(a2) ? a2 : null);
                for (const lim of [1, 10]) {
                  forbidP = (a2, b2) => { const r2 = res(a2, b2); return r2 ? pen1(r2) >= lim : false; };
                  let alt = null; try { alt = tryCost(t, 6000); } finally { forbidP = null; }
                  if (alt && upOf(alt.pairs) < bu) { best = alt; bu = upOf(alt.pairs); }
                  if (bu === 0) break;
                }
              }
              if (bu > 0) for (const pr of genPairings(c.R, c.m, absMode, t, 6000)) { if (++cnt > 3000) break; const u = upOf(pr.pairs); if (u < bu) { bu = u; best = pr; if (u === 0) break; } }
            }
            if (best && c.m > 0 && fideP && !(typeof process !== 'undefined' && process.env && process.env.NOC15)) {
              /* [C15],[C17],[C18]-[C21] (C.04.3 2.4): aynı aşağı kayan kümesi ve aynı renk maliyetinde, MDP eşlemelerinin float geçmişi (yukarı float sayıları, skor farkı vektörleri) en iyi olan eşlendirme; eşitlikte FIDE sözlük sırasındaki ilk */
              const resOf = (x, y) => (mdpSet.has(x) && !mdpSet.has(y) ? [x, y] : mdpSet.has(y) && !mdpSet.has(x) ? [y, x] : null);
              const sdvP = (pr, kind, fl) => { const prev = (kind === 1 || kind === 2) ? 1 : 2; const out = []; const has = (z) => { const q = z.floatSeq, kk = q.length; return kk >= prev && q[kk - prev] === fl; };
                if (kind === 1 || kind === 3) { c.F.forEach(f => { if (mdpSet.has(f) && has(f)) out.push(1e6); }); pr.pairs.forEach(([x, y]) => { const mr = resOf(x, y); if (mr && has(mr[0])) out.push(mr[0].score - mr[1].score); }); }
                else pr.pairs.forEach(([x, y]) => { const mr = resOf(x, y); if (mr && has(mr[1])) out.push(mr[0].score - mr[1].score); });
                return out.sort((p2, q2) => q2 - p2); };
              const keyOf = (pr) => { let u1 = 0, u2 = 0; pr.pairs.forEach(([x, y]) => { const mr = resOf(x, y); if (mr) { const q = mr[1].floatSeq, kk = q.length; if (kk >= 1 && q[kk - 1] === 'U') u1++; if (kk >= 2 && q[kk - 2] === 'U') u2++; } });
                return [[u1], [u2], sdvP(pr, 1, 'D'), sdvP(pr, 2, 'U'), sdvP(pr, 3, 'D'), sdvP(pr, 4, 'U')]; };
              const cmpK = (p2, q2) => { for (let i = 0; i < p2.length; i++) { const u = p2[i], v = q2[i]; for (let j = 0; j < Math.min(u.length, v.length); j++) if (u[j] !== v[j]) return u[j] - v[j]; if (u.length !== v.length) return u.length - v.length; } return 0; };
              let bk = keyOf(best), cnt = 0;
              const n0 = nodes;   // bu arama yalnızca karşılaştırma içindir; asıl arama bütçesini tüketmez
              if (bk.some(v => v.length && (v.length > 1 || v[0] !== 0 || true) && v.some(z => z !== 0))) for (const pr of genPairings(c.R, c.m, absMode, t, 6000)) { if (++cnt > 3000) break; const kk = keyOf(pr); if (cmpK(kk, bk) < 0) { best = pr; bk = kk; if (!bk.some(v => v.some(z => z !== 0))) break; } }
              nodes = n0;
            }
            return best;
          };
          let best = null;
          if (t !== null && t < BIG) {
            best = tryCost(t, 6000);                              // o maliyetteki sözlük sırasındaki ilk eşlendirme
            if (!best) best = tryCost(t, 400000);                 // sınır yetmediyse (yüksek maliyetli bracket) aramayı genişlet
            if (best && c.m > 0) best = improveMdp(best, t);
            if (!best) { // aday ailesinde yok: ikili arama (üstten sınırlı)
              let hi = c.any.cost, lo = t; best = c.any;
              while (lo < hi && nodes <= budget) { const mid = Math.floor((lo + hi) / 2); const pr = tryCost(mid, 800); if (pr) { best = pr; hi = pr.cost; } else lo = mid + 1; }
            }
          } else {
            // büyük bracket: sınırlı ikili arama
            let hi = c.any.cost, lo = 0; best = c.any;
            for (let it = 0; it < 4 && lo < hi && nodes <= budget; it++) { const mid = Math.floor((lo + hi) / 2); const pr = tryCost(mid, 500); if (pr) { best = pr; hi = pr.cost; } else lo = mid + 1; }
            if (hi < c.any.cost) { const pr = tryCost(hi, 500); if (pr) best = pr; }
            if (fideP && best && c.m > 0 && best.cost < 100000) best = improveMdp(best, best.cost);
          }
          // Eşleşme dizisi: sıradaki her oyuncu için (daha üstteki) eşinin sırası; FIDE transpozisyon sırasında küçük dizi öndedir
          const pos = new Map(L.map((x, i) => [x, i]));
          const part = new Map();
          best.pairs.forEach(([x, y]) => { const i = pos.get(x), j = pos.get(y); part.set(Math.min(i, j), Math.max(i, j)); });
          const seq = [...part.keys()].sort((a2, b2) => a2 - b2).map(k => part.get(k));
          // S1xS1 (değişim dalı) çiftleri: saf S1/S2 transpozisyonu her zaman önce gelir
          let ex = 0, exK = 0, exD = 0, exA = [], exB = [];
          { const mdpPaired = new Set();
            best.pairs.forEach(([x, y]) => { if (mdpSet.has(x) && !mdpSet.has(y)) mdpPaired.add(y); else if (mdpSet.has(y) && !mdpSet.has(x)) mdpPaired.add(x); });
            const lres = L.filter(x => !mdpSet.has(x) && !mdpPaired.has(x));
            const rp = best.pairs.filter(([x, y]) => !mdpSet.has(x) && !mdpSet.has(y) && !mdpPaired.has(x) && !mdpPaired.has(y));
            const s1 = new Set(lres.slice(0, rp.length));
            // saf transpozisyon: her yerleşik çift bir S1 + bir S2 oyuncusu, aşağı kayan S1'den olmaz
            rp.forEach(([x, y]) => { if (s1.has(x) === s1.has(y)) ex = 1; });
            c.F.forEach(f => { if (s1.has(f)) ex = 1; });
            /* FIDE değişim sırası (C.04.3 sıra üretimi): önce değişen oyuncu sayısı, sonra S1 sıra toplamındaki artış en küçük olan */
            const s1n = new Set(); rp.forEach(([x, y]) => s1n.add(pos.get(x) < pos.get(y) ? x : y));
            exK = [...s1n].filter(x => !s1.has(x)).length;
            exD = [...s1n].reduce((a2, x) => a2 + pos.get(x), 0) - [...s1].reduce((a2, x) => a2 + pos.get(x), 0);
            /* C.04.3 4.3.2 (3)-(4): eşit toplam farkında S1'den S2'ye taşınanların en büyük BSN'si büyük olan; sonra S2'den S1'e taşınanların en küçük BSN'si küçük olan üstün */
            exA = [...s1].filter(x => !s1n.has(x)).map(x => pos.get(x)).sort((p, q) => q - p);
            exB = [...s1n].filter(x => !s1.has(x)).map(x => pos.get(x)).sort((p, q) => p - q); }
          const sdv = (bp, cc, kind, fl) => {
            // kind 1/3: MDP'ler (önceki tur / iki tur önce downfloat) ; 2/4: MDP rakibi yerleşikler (upfloat)
            const prev = (kind === 1 || kind === 2) ? 1 : 2; const out = [];
            const has = (z) => { const q = z.floatSeq, kk = q.length; return kk >= prev && q[kk - prev] === fl; };
            if (kind === 1 || kind === 3) {
              cc.F.forEach(f => { if (mdpSet.has(f) && has(f)) out.push(1e6); });   // tekrar kayan MDP: farkı her yerleşik farkından büyük
              bp.pairs.forEach(([x, y]) => { let m = null, r = null; if (mdpSet.has(x) && !mdpSet.has(y)) { m = x; r = y; } else if (mdpSet.has(y) && !mdpSet.has(x)) { m = y; r = x; } if (m && has(m)) out.push(m.score - r.score); });
            } else {
              bp.pairs.forEach(([x, y]) => { let m = null, r = null; if (mdpSet.has(x) && !mdpSet.has(y)) { m = x; r = y; } else if (mdpSet.has(y) && !mdpSet.has(x)) { m = y; r = x; } if (m && has(r)) out.push(m.score - r.score); });
            }
            return out.sort((a, b) => b - a);
          };
          let upen = 0, u1 = 0, u2 = 0;
          best.pairs.forEach(([x, y]) => { let r = null; if (mdpSet.has(x) && !mdpSet.has(y)) r = y; else if (mdpSet.has(y) && !mdpSet.has(x)) r = x; if (r) { const q = r.floatSeq, k = q.length; if (k >= 1 && q[k - 1] === 'U') u1++; if (k >= 2 && q[k - 2] === 'U') u2++; } });
          let d1 = 0, d2 = 0; c.F.forEach(f => { if (mdpSet.has(f)) return; const q = f.floatSeq, k = q.length; if (k >= 1 && q[k - 1] === 'D') d1++; if (k >= 2 && q[k - 2] === 'D') d2++; });
          const mseq = []; { const pos2 = new Map(L.map((x, i) => [x, i]));
            best.pairs.forEach(([x, y]) => { const mx = mdpSet.has(x), my = mdpSet.has(y); if (mx && !my) mseq.push([pos2.get(x), pos2.get(y)]); else if (my && !mx) mseq.push([pos2.get(y), pos2.get(x)]); });
            mseq.sort((p, q) => p[0] - q[0]); }
          ranked.push({ c, mseq: mseq.map(p => p[1]), idx, cost: best.cost, pen: fideP ? 0 : floatPenalty(c.F), upen: fideP ? 0 : u1 * 10 + u2, d1, d2, u1, u2, v18: sdv(best, c, 1, 'D'), v19: sdv(best, c, 2, 'U'), v20: sdv(best, c, 3, 'D'), v21: sdv(best, c, 4, 'U'), pr: best, seq, ex, exK, exD, exA, exB, fp: c.F.map(x => L.indexOf(x)).sort((a2, b2) => b2 - a2) });
        });
        if (nodes > budget) return;
        if (ranked.length) {
          const cmpFp = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
          const cmpV = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
          const cmpSeq = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
          const byeG = (x, y) => { const a = byeOf(x.c), b = byeOf(y.c); return (a && b) ? b.gp - a.gp : 0; };
          const byeK = (x, y) => (isLast && k === 1) ? (x.c.F[0].score - y.c.F[0].score) : 0;
          const psdK = (x, y) => { const a = x.c.F.map(z => z.score).sort((p, q) => q - p), b = y.c.F.map(z => z.score).sort((p, q) => q - p); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
          /* PAB (bye) en düşük puanlıya: alt bracket'larda verilecek bye'nin puanı da (sub.bye) aday sıralamasında önce gelir */
          const byeS = (x) => (isLast && k === 1) ? x.c.F[0].score : (x.c.sub && x.c.sub.bye ? x.c.sub.bye.score : null);
          const byeK2 = (x, y) => { const a = byeS(x), b = byeS(y); return (a !== null && b !== null) ? a - b : 0; };
          /* [C8] (C.04.3 2.4.3): aşağı kayanlar, sonraki bracket(lar)da C6 (kayan sayısı) ve C7 (kayanların puanları) en iyi olacak biçimde seçilir */
          const chainK = (x, y) => { const a = x.c.sub.chain || [], b = y.c.sub.chain || []; for (let i = 0; i < Math.min(a.length, b.length); i++) { if (a[i].length !== b[i].length) return a[i].length - b[i].length; for (let j = 0; j < a[i].length; j++) if (a[i][j] !== b[i][j]) return a[i][j] - b[i][j]; } return 0; };
          ranked.sort((x, y) => byeK(x, y) || byeK2(x, y) || psdK(x, y) || (fideP ? chainK(x, y) : 0) || (!fideP ? (x.cost - y.cost || x.pen - y.pen || x.upen - y.upen) : (byeG(x, y) || x.cost - y.cost || x.d1 - y.d1 || x.u1 - y.u1 || x.d2 - y.d2 || x.u2 - y.u2 || cmpV(x.v18, y.v18) || cmpV(x.v19, y.v19) || cmpV(x.v20, y.v20) || cmpV(x.v21, y.v21))) || (x.mseq.length === y.mseq.length && x.mseq.length === mdpSet.size ? cmpSeq(x.mseq, y.mseq) : 0) || x.ex - y.ex || x.exK - y.exK || x.exD - y.exD || (fideP ? (cmpFp(x.exA, y.exA) || cmpV(x.exB, y.exB)) : 0) || cmpSeq(x.seq, y.seq) || x.idx - y.idx);
          const w = ranked[0];
          yield { pairs: w.pr.pairs.concat(w.c.sub.pairs), bye: w.c.sub.bye, chain: [w.c.F.map(z => z.score).sort((p, q) => q - p)].concat(w.c.sub.chain || []) };
          return;
        }
        yield { pairs: feas[0].any.pairs.concat(feas[0].sub.pairs), bye: feas[0].sub.bye, chain: [feas[0].F.map(z => z.score).sort((p, q) => q - p)].concat(feas[0].sub.chain || []) };
        return;
      }
    }

    let sol = null, usedLevel = null;
    const byeScores = (fideP && list.length % 2 === 1) ? [...new Set(list.filter(x => !x.gotUnplayedPoint).map(x => x.score))].sort((a2, b2) => a2 - b2) : [null];
    for (const absMode of [0, -1]) {
      for (const bs of byeScores) {
        byeReq = bs; nodes = 0; subCache = new Map();
        const it = solveGroups(0, [], absMode);
        const r = it.next();
        if (!r.done) { sol = r.value; usedLevel = absMode; break; }
      }
      byeReq = null;
      if (sol) break;
    }
    if (!sol) throw new Error('Eşlendirme bulunamadı (kısıtlar çok sıkı). Oyuncu durumlarını kontrol edin.');
    if (usedLevel < 0) notes.push('DİKKAT: Mutlak renk kuralı ihlal edilmeden eşlendirme bulunamadı; elle kontrol edin.');

    // ------- Renk dağıtımı + masa sıralaması
    const initW = opts.initialWhite !== false;
    const out = [];
    sol.pairs.forEach(([a, b]) => {
      let hi = (a.score !== b.score ? a.score > b.score : a.no < b.no) ? a : b, lo = hi === a ? b : a;       // hi: sıralamada üstteki (önce puan, sonra küçük no)
      let w, bl, rule, why;
      if (firstRound) {
        // pair index'e göre değil, S1'in sırasına göre: üstteki oyuncunun sırası tek ise ilk renk
        // 1. turda eşlenmeyen (gelmedi/geç) sporcu listeden çıkarılır; kalanlar yukarıdan aşağı TPN alır (SM ile aynı, 5.2.5). İki modda da liste sırası.
        const idxHi = list.indexOf(hi);
        const hiWhite = (idxHi % 2 === 0) ? initW : !initW;
        w = hiWhite ? hi : lo; bl = hiWhite ? lo : hi;
        rule = '5.2.5'; why = 'ilk tur: ' + (fideP ? 'üstteki sporcunun eşlenen sporcular arasındaki sıra numarası (TPN) paritesine' : 'üstteki sporcunun listedeki sırasına') + ' göre başlangıç rengi (1 numaralı sporcu ' + (initW ? 'beyaz' : 'siyah') + ' başlar)';
      } else {
        const col = assignColors(hi, lo, initW);
        w = col.w; bl = col.b; rule = col.rule; why = col.why;
      }
      out.push({ w: w.p.id, b: bl.p.id, _hi: hi, _lo: lo, _rule: rule, _why: why });
    });
    // masa sırası: üstteki oyuncunun puanı, toplam puan, üstteki oyuncunun no'su
    out.sort(tableCmp);
    const pairs = out.map((o, i) => ({ board: i + 1, w: o.w, b: o.b, result: null }));
    /* C.04.1:9 — 'neden bu eşleşme' açıklaması: eşlendirmeyi DEĞİŞTİRMEZ, sonuçtan sonradan üretilir */
    const mark = (x) => x.floatSeq.map((m, i) => (m === '-' ? '' : (i + 1) + '. tur ' + (m === 'D' ? 'aşağı' : 'yukarı') + ' float')).filter(Boolean).slice(-2);
    const explain = out.map((o, i) => {
      const lines = [], hi = o._hi, lo = o._lo;
      if (firstRound) { lines.push('1. tur: üst yarı (S1) ve alt yarı (S2) çapraz eşlendi: #' + hi.no + ' (S1) – #' + lo.no + ' (S2).'); }
      else if (hi.score === lo.score) lines.push('Aynı puan grubu (' + hi.score + ' puan); S1/S2 ortadan bölme ve transpozisyon sırasına göre eşlendi.');
      else lines.push(hi.score + ' puanlı gruptan aşağı kayan (float) #' + hi.no + ', ' + lo.score + ' puanlı #' + lo.no + ' ile eşlendi (puan grubunda uygun/yeterli rakip kalmadı).');
      lines.push('Renk (' + o._rule + '): ' + o._why + '.');
      if (!firstRound) {
        const cs = (x) => x.ci.pref ? ('#' + x.no + ' tercihi ' + (x.ci.pref === 'W' ? 'beyaz' : 'siyah') + (x.ci.strength === 2 ? ' (mutlak)' : x.ci.strength === 1 ? ' (güçlü)' : ' (hafif)')) : ('#' + x.no + ' renk tercihi yok');
        lines.push('Renk tercihleri: ' + cs(hi) + '; ' + cs(lo) + '.');
        if (lastRound && hi.ci.pref && hi.ci.pref === lo.ci.pref && hi.ci.strength === 2 && lo.ci.strength === 2) lines.push('Son tur istisnası: topscorer için mutlak renk tercihi çakışması serbest ([C3]).');
        const fl = mark(hi).concat(mark(lo)); if (fl.length) lines.push('Önceki float geçmişi: #' + hi.no + ' ' + (mark(hi).join(', ') || '–') + '; #' + lo.no + ' ' + (mark(lo).join(', ') || '–') + '.');
      }
      return { board: i + 1, w: o.w, b: o.b, lines };
    });
    if (sol.bye) { const bx = sol.bye; explain.push({ board: null, bye: bx.p.id, lines: ['PAB: puan grubu tek sayıda; en düşük puanlı (' + bx.score + ' puan) ve daha önce PAB / hükmen galibiyet almamış sporcu (#' + bx.no + ') seçildi ([C2]); [C9]: oynadığı oyun sayısı ' + bx.h.filter(z => z.played).length + '.'] }); }
    if (usedLevel < 0) explain.push({ board: null, lines: ['DİKKAT: mutlak renk kuralı ihlal edilmeden eşlendirme bulunamadı; elle kontrol edin.'] });
    return { pairs, bye: sol.bye ? sol.bye.p.id : null, notes, relaxedLevel: usedLevel, explain };
  }

  /** İki oyuncunun rengini belirler (FIDE Dutch E.1–E.5). a: sıralamada üstte. Dönüş: { w, b, rule, why } (rule: manual maddesi, why: Türkçe gerekçe). */
  function assignColors(a, b, initW) {
    const pa = a.ci, pb = b.ci;
    const give = (wa, rule, why) => (wa ? { w: a, b: b, rule, why } : { w: b, b: a, rule, why });
    const kind = (x) => (x.strength === 2 ? 'mutlak' : x.strength === 1 ? 'güçlü' : 'hafif');
    if (pa.pref && pb.pref && pa.pref !== pb.pref) return give(pa.pref === 'W', '5.2.1', 'iki sporcunun renk tercihi de karşılandı');
    if (pa.pref && !pb.pref) return give(pa.pref === 'W', '5.2.1', 'yalnız #' + a.no + ' sporcunun renk tercihi var; o karşılandı');
    if (pb.pref && !pa.pref) return give(pb.pref !== 'W', '5.2.1', 'yalnız #' + b.no + ' sporcunun renk tercihi var; o karşılandı');
    if (!pa.pref && !pb.pref) {
      const aOdd = a.no % 2 === 1;                   // TPN tek ise ilk renk
      return give(aOdd ? initW : !initW, '5.2.5', 'ikisinin de renk tercihi yok; üstteki sporcunun TPN paritesine göre başlangıç rengi');
    }
    // aynı rengi istiyorlar
    if (pa.strength !== pb.strength) {
      return pa.strength > pb.strength ? give(pa.pref === 'W', '5.2.2', 'aynı rengi istiyorlar; daha güçlü tercih (' + kind(pa) + ' > ' + kind(pb) + ') #' + a.no + ' için karşılandı')
                                       : give(pb.pref !== 'W', '5.2.2', 'aynı rengi istiyorlar; daha güçlü tercih (' + kind(pb) + ' > ' + kind(pa) + ') #' + b.no + ' için karşılandı');
    }
    // 5.2.2: iki mutlak tercih çakışırsa renk farkı (|cd|) daha geniş olan tercihini alır
    if (pa.strength === 2 && pb.strength === 2 && Math.abs(pa.cd) !== Math.abs(pb.cd)) {
      return Math.abs(pa.cd) > Math.abs(pb.cd) ? give(pa.pref === 'W', '5.2.2', 'iki mutlak tercih çakıştı; renk farkı daha geniş olan #' + a.no + ' karşılandı')
                                               : give(pb.pref !== 'W', '5.2.2', 'iki mutlak tercih çakıştı; renk farkı daha geniş olan #' + b.no + ' karşılandı');
    }
    // E.3: son farklı renk oynadıkları turu bul ve değiştir
    const ha = a.h.filter(x => x.played), hb = b.h.filter(x => x.played);
    let i = ha.length - 1, j = hb.length - 1;
    while (i >= 0 && j >= 0) {
      if (ha[i].color !== hb[j].color) return give(opposite(ha[i].color) === 'W', '5.2.3', 'tercihler eşit güçte; renkler son farklı oynandıkları turdaki renklerin tersine verildi');
      i--; j--;
    }
    // E.4: üstteki oyuncunun tercihi
    return give(pa.pref === 'W', '5.2.4', 'tercihler eşit güçte; sıralamada üstteki sporcunun (#' + a.no + ') tercihi karşılandı');
  }
  /** Verilen iki oyuncu için (upto. tura kadar geçmişle) renk önerisi: { w, b, rule, why } (id döner). 6.7(3) gibi elle eşleşmelerde kullanılır. */
  function colorFor(state, idA, idB, initW, upto) {
    const hist = buildHistory(state, upto);
    const mkI = (id) => { const p = state.players.find(x => x.id === id), h = hist.get(id) || []; return { p, no: p.no, score: totalPoints(h), ci: colorInfo(h), h }; };
    const a = mkI(idA), b = mkI(idB);
    const hiA = a.score !== b.score ? a.score > b.score : a.no < b.no;
    const col = assignColors(hiA ? a : b, hiA ? b : a, initW !== false);
    return { w: col.w.p.id, b: col.b.p.id, rule: col.rule, why: col.why };
  }
  /** 'Neden eşleşmedi?' (C.04.1:9): A ile B'nin bu turda eşlenemeyeceğinin gerekçeleri (boşsa engel görünmüyor). */
  function explainNot(state, opts, idA, idB) {
    const round = opts.round, hist = buildHistory(state, round - 1);
    const ha = hist.get(idA) || [], hb = hist.get(idB) || [], out = [];
    const sa = totalPoints(ha), sb = totalPoints(hb), ca = colorInfo(ha), cb = colorInfo(hb);
    const fideP = !!(opts.pairMode ? opts.pairMode === 'fide2026' : (state.settings && state.settings.pairMode) === 'fide2026');
    if (ha.some(x => x.opp === idB && (!fideP || x.kind === 'game'))) out.push('Daha önce karşılaştılar (aynı rakiple ikinci kez eşlenemez).');
    if (ca.pref && ca.pref === cb.pref && ca.strength === 2 && cb.strength === 2) out.push('İkisinin de aynı yönde mutlak renk tercihi var (' + (ca.pref === 'W' ? 'beyaz' : 'siyah') + ').');
    if (sa !== sb) out.push('Farklı puan grubundalar (' + sa + ' ve ' + sb + ' puan); yalnız aşağı kayan (float) olarak eşlenebilirler.');
    const unp = (h) => h.some(x => !x.played && (x.kind === 'bye' || x.kind === 'fwin' || (!fideP && x.kind === 'half')));
    if (unp(ha) || unp(hb)) out.push('Bir sporcu daha önce oynamadan puan aldı (PAB / hükmen galibiyet); tekrar bye alamaz.');
    return out;
  }

  /* ------------------------------------------------------------------ *
   *  BERGER (döner) SİSTEM
   * ------------------------------------------------------------------ */
  /**
   * n sporcu (kura numaraları 1..n) için tüm turların eşlendirmesi.
   * Tek sayıda sporcuda n+1 'dummy' eklenir; dummy ile eşleşen tur atlar (bye).
   * dönüş: [ [ {w:no,b:no} | {bye:no} ... ] , ... ]  (çift devrede ikinci devre renkler ters)
   */
  function bergerTable(n, doubleRound) {
    const N = n % 2 === 0 ? n : n + 1;
    const m = N - 1;
    const rounds = [];
    for (let k = 0; k < m; k++) {
      let c = ((k + 2 - 1) % m) + 1;           // 1..m
      // sabit oyuncu f: 2f ≡ c (mod m)
      let f = null;
      for (let x = 1; x <= m; x++) if ((2 * x - c) % m === 0) { f = x; break; }
      const pairs = [];
      // 1. masa: N ile f ; tek tur (k çift) N siyah, çift tur N beyaz
      pairs.push(k % 2 === 0 ? { w: f, b: N } : { w: N, b: f });
      for (let j = 1; j <= (N / 2) - 1; j++) {
        const lo = ((f - j - 1) % m + m) % m + 1;
        const hi = ((f + j - 1) % m + m) % m + 1;
        pairs.push({ w: hi, b: lo });
      }
      rounds.push(pairs);
    }
    let all = rounds;
    if (doubleRound) {
      all = rounds.concat(rounds.map(r => r.map(p => ({ w: p.b, b: p.w }))));
    }
    // dummy -> bye
    return all.map(r => r.map(p => {
      if (p.w === N && N !== n) return { bye: p.b };
      if (p.b === N && N !== n) return { bye: p.w };
      return p;
    }));
  }

  /* ------------------------------------------------------------------ *
   *  PUAN TABLOSU VE EŞİTLİK BOZMA
   * ------------------------------------------------------------------ */
  // FIDE dp tablosu (puan yüzdesi 50'den uzaklık → Elo farkı), B.02 Ek-1
  const DP = [0, 7, 14, 21, 29, 36, 43, 50, 57, 65, 72, 80, 87, 95, 102, 110, 117, 125, 133, 141, 149, 158, 166, 175, 184, 193, 202, 211, 220, 230, 240, 251, 262, 273, 284, 296, 309, 322, 336, 351, 366, 383, 401, 422, 444, 470, 501, 538, 589, 677, 800];
  const TB_DEFS = {
    pts:      { name: 'puanlar (masa puanı) [1]', short: 'Pu', desc: 'Sporcunun turnuvada topladığı puan (galibiyet 1, beraberlik ½, mağlubiyet 0). Sıralamanın ana ölçütüdür; ayrıca ölçüt olarak eklendiğinde yalnızca puanı kullanır.' },
    manual:   { name: 'Sporcu diyaloğunda sıra doğrulamak için elle giriş [5]', short: 'Elle', desc: 'Hakemin sporcu kartına yazdığı değer (kura, hakem kararı, play-off sonucu vb.). Büyük değer öndedir; girilmemişse 0 sayılır.' },
    direct:   { name: 'Eş puan grubundaki sporcuların sonuçları [11] (yerine [81] kullanılır)', short: 'DK', desc: 'Eş puanlı sporcuların birbirleriyle oynadıkları oyunlardan aldıkları puan (eski ölçüt; Swiss-Manager’da yerini [81] almıştır). Yalnızca eş puan grubunun TÜMÜ birbiriyle oynamışsa uygulanır (sıralamadaki Res. sütunu); oynamamışlarsa uygulanmaz ve sonraki ölçüte geçilir.' },
    sumopp1:  { name: 'rakiplerin ratinglerinin toplamı (bir sonuç çıkartılarak) [23]', short: 'ΣRtg-1', desc: 'Oynanan oyunlardaki rakiplerin başlangıç ratinglerinin toplamı; en düşük rating bir kez çıkarılır. Büyük değer öndedir.' },
    mp:       { name: 'Matchpoints (değişken) [44]', short: 'MP', desc: 'Maç puanı: galibiyet 2, beraberlik 1, mağlubiyet 0 (oynamadan alınan galibiyet/bye dahil). Puanın iki katıdır; farklı puanlama kullanan turnuvalarda ayrı ölçüt olarak eklenir.' },
    rrp:      { name: 'Recursive Ratingperformance [54]', short: 'RRP', desc: 'Özyinelemeli rating performansı: sporcunun performansı = rakiplerin performanslarının ortalaması + dp(puan yüzdesi). Başlangıçta rakiplerin ratingleri kullanılır, hesap birkaç kez yinelenir.' },
    perf:     { name: 'Performans (parametreyle değişken) [60]', short: 'Perf', desc: 'Turnuva performansı: rakip ratinglerinin ortalaması + FIDE dp tablosundan puan yüzdesine karşılık gelen fark (TPR ile aynı hesap; parametre ayarı yoktur).' },
    arranz:   { name: 'Arranz System (Win:1 / Draw: 0.6 black, 0.4 white, lost: 0) [61]', short: 'Arz', desc: 'Arranz sistemi: galibiyet 1, mağlubiyet 0; beraberlikte siyahla oynayan 0,6, beyazla oynayan 0,4 puan sayar. Oynamadan alınan puan olduğu gibi sayılır. Toplam büyük olan öndedir.' },
    gp:       { name: 'Maçlar azalan (Fazlası daha iyi) [65]', short: 'Oyn', desc: 'Gerçekten oynanan oyun sayısı (hükmen ve bye hariç). Daha çok oyun oynayan öndedir.' },
    wins:     { name: 'Galibiyet sayısı (WIN,WON,BPG,BWG) [68]', short: 'Gal', desc: 'Galibiyet sayısı (WIN): oynanarak kazanılan oyunlar, hükmen galibiyetler ve 1 puanlı bye dahildir. Büyük değer öndedir.' },
    mpbw:     { name: 'Siyah ve beyaz için masa puanları [76]', short: 'SyhP', desc: 'Siyah taşlarla oynanan oyunlardan alınan puan toplamı. Büyük değer öndedir.' },
    aob:      { name: 'Rakiplerin Buchholz Ortalaması (AOB) [77]', short: 'AOB', desc: 'Oynanan oyunlardaki rakiplerin Buchholz değerlerinin ortalaması. Büyük değer öndedir.' },
    rep:      { name: 'Rounds Oynamak İçin Seçildi (REP) [79]', short: 'REP', desc: 'Eşlendirmeye katıldığı tur sayısı (oynanan oyun, hükmen ve bye dahil; tamamen dinlenilen/çekilinen turlar hariç). Büyük değer öndedir.' },
    avgr:     { name: 'Rakiplerin Rating ortalaması (ARO) [80]', short: 'ARO', desc: 'Oynanan oyunlardaki rakiplerin başlangıç rating ortalaması. Büyük değer öndedir.' },
    directfide: { name: 'Doğrudan karşılaşma (DE) [81]', short: 'DE', desc: 'Doğrudan karşılaşma: eş puanlıların TÜMÜ birbiriyle oynamışsa aralarındaki sonuç; oynamamışlarsa uygulanmaz.' },
    buchc1:   { name: 'Buchholz Eşitlik Bozma Değişken (2023) [84]', short: 'Bh-1', desc: 'Buchholz: rakiplerin puanları toplamı. Alttan −1: en düşük rakip puanı çıkarılır (FIDE 2023). Oynanmayan oyunlar sanal rakipli (SM) hesaplanır.' },
    sb:       { name: 'Sonneborn Berger Eşitlik Bozma Değişken (2023) [85]', short: 'SB', desc: 'Sonneborn-Berger: yenilen rakiplerin puanları + berabere kalınanların puanlarının yarısı. Oynanmayan oyunlar sanal rakipli hesaplanır.' },
    fide86:   { name: 'FIDE eşitlik bozma dizisi (eski) [86]', short: 'F86', desc: 'FIDE eşitlik bozma dizisi: Buchholz alttan −1 → Buchholz → Sonneborn-Berger sırasıyla tek ölçüt olarak uygulanır.' },
    koya:     { name: 'Koya System (KS) [87]', short: 'Koya', desc: 'Koya: toplam puanın %50’si ve üzerini alan rakiplere karşı alınan puanların toplamı.' },
    tpr:      { name: 'Performans Eşitlik Bozma Kriterleri (TPR, PTP, APRO, APPO) [88]', short: 'TPR', desc: 'TPR (turnuva performans ratingi): rakip rating ortalaması + dp tablosu (puan yüzdesine göre). [88] ailesinden PTP, APRO, APPO ayrı satır olarak da eklenebilir. Not: ARO yuvarlaması yalnız ‘FIDE 2026’ modunda (0,5 yukarı) yapılır.' },
    ptp:      { name: 'Performans eşitlik bozma ölçütleri – PTP [88]', short: 'PTP', desc: 'PTP (mükemmel turnuva performansı): rakiplere karşı beklenen toplam puanı gerçek puana eşitleyen/aşan en küçük rating. Sıfır puanda (manual 10.3): en düşük rakip ratingi − 800.' },
    apro:     { name: 'Performans eşitlik bozma ölçütleri – APRO [88]', short: 'APRO', desc: 'APRO (manual 10.4): rakiplerin TPR (performans) değerlerinin ortalaması.' },
    appo:     { name: 'Performans eşitlik bozma ölçütleri – APPO [88]', short: 'APPO', desc: 'APPO (manual 10.5): rakiplerin PTP değerlerinin ortalaması.' },
    won:      { name: 'Galibiyet Sayısı (WON – hükmen kazançlar dahil)', short: 'Gal+', desc: 'Oynanarak ve hükmen kazanılan oyun sayısı (bye hariç).' },
    buch:     { name: 'Buchholz (kesmesiz, sanal rakipli)', short: 'Bh', desc: 'Tam Buchholz: tüm rakiplerin puanları toplamı; oynanmayan oyunlarda sanal rakip kullanılır.' },
    buchc2:   { name: 'Buchholz Alttan -2', short: 'Bh-2', desc: 'Buchholz: en düşük 2 rakip puanı çıkarılır.' },
    buchmed:  { name: 'Buchholz Medyan -1 (en düşük ve en yüksek hariç)', short: 'BhM-1', desc: 'Buchholz: en düşük ve en yüksek rakip puanı çıkarılır.' },
    buchmed2: { name: 'Buchholz Medyan -2', short: 'BhM-2', desc: 'Buchholz: en düşük 2 ve en yüksek 2 rakip puanı çıkarılır.' },
    bb:       { name: 'Buchholz’un Buchholzu', short: 'BB', desc: 'Oynanan rakiplerin Buchholz değerlerinin toplamı.' },
    prog:     { name: 'Fide eşitlik-bozma [86]', short: 'Kad', desc: 'Progressive Score (PS): her turdan sonraki toplam puanların toplamı; erken kazanılan puanlar daha değerlidir. Parametre: hesaba alınmayan en kötü sonuç sayısı (0–2; en düşük ara toplamlar, yani ilk turlar çıkarılır).' },
    avgrc1:   { name: 'Azaltarak Rating Ortalaması (en düşük rakip hariç)', short: 'ARO-1', desc: 'ARO hesabında en düşük ratingli rakip çıkarılır.' },
    blackwin: { name: 'Siyahla Kazanılan Oyun Sayısı', short: 'SyhG', desc: 'Siyah taşlarla oynanarak kazanılan oyun sayısı.' },
    progc1:   { name: 'Eksiltilmiş Kademeli – ilk 1 tur hariç', short: 'Kad-1', desc: 'Kademeli toplamda ilk tur sayılmaz.' },
    progc2:   { name: 'Eksiltilmiş Kademeli – ilk 2 tur hariç', short: 'Kad-2', desc: 'Kademeli toplamda ilk 2 tur sayılmaz.' },
    progc3:   { name: 'Eksiltilmiş Kademeli – ilk 3 tur hariç', short: 'Kad-3', desc: 'Kademeli toplamda ilk 3 tur sayılmaz.' },
    sbc1:     { name: 'Sonneborn-Berger alttan −1 (SB-C1; FIDE 14.1.1.d)', short: 'SB-1', desc: 'Sonneborn-Berger toplamından en küçük çarpım çıkarılır. Swiss-Manager gibi (‘sm’, ‘fide’): en küçük çarpım; ‘FIDE 2026’ modunda Madde 16 kuralı (en düşük puanlı rakibin çarpımı ile en küçük VUR çarpımından büyüğü) uygulanır.' },
    bpg:      { name: 'Siyahla oynanan oyun sayısı (BPG; manual 7.3)', short: 'BPG', desc: 'Siyah taşlarla fiilen oynanan oyun sayısı (hükmen ve bye hariç). Büyük değer öndedir.' },
    std:      { name: 'Standart puan (STD; manual 7.7)', short: 'STD', desc: 'Sonuçların 1 / ½ / 0 eşlemesiyle toplamı. Bu uygulamada puanlama sabit 1-½-0 olduğundan toplam puana eşittir (ölçüt olarak ayırt edici değildir; liste tamlığı için vardır).' },
    fb:       { name: 'Buchholz – son tur ½-½ sayılarak (FB; manual 8.3)', short: 'FB', desc: 'Buchholz, son turdaki tüm eşlenmiş oyunlar ½-½ sayılarak hesaplanır (son turun sonuçlarından bağımsızdır). Oynanmamış turlar Madde 16 kuralıyla (sanal rakip) değerlendirilir.' },
    fbc1:     { name: 'FB alttan −1 (FB-C1; manual 8.3)', short: 'FB-1', desc: 'FB Buchholz’undan alttan 1 değer (VUR varsa en küçük VUR katkısı) çıkarılır.' },
    tpn:      { name: 'Başlangıç sıra numarası – küçük önde (TPN; manual 7.8)', short: 'TPN', desc: 'Başlangıç sıra numarası küçük olan öndedir.' },
    tpnr:     { name: 'Başlangıç sıra numarası – büyük önde (TPN ters)', short: 'TPN↓', desc: 'Başlangıç sıra numarası büyük olan öndedir.' },
    rtng:     { name: 'Başlangıç rating – büyük önde (RTNG; manual 10.6)', short: 'RTNG', desc: 'Sporcunun başlangıç ratingi (UKD/ELO’dan yüksek olan) büyük olan öndedir. Puansız (rating 0) sporcu bulunan turnuvalarda rating tabanlı ölçütler önerilmez (manual Madde 10).' },
    rtngr:    { name: 'Başlangıç rating – küçük önde (RTNG ters)', short: 'RTNG↓', desc: 'Başlangıç ratingi küçük olan öndedir.' },
    kashdan:  { name: 'Kashdan (galibiyet 4, beraberlik 2, mağlubiyet 1, oynamadan alınan puan 2)', short: 'Kas', desc: 'Kashdan: galibiyet 4, beraberlik 2, mağlubiyet 1, oynamadan alınan puan 2 sayılır; oynamayan 0.' },
  };

  /* ---- Eşitlik bozma parametreleri (Swiss-Manager "Parametre değiştir" ekranları) ----
   * settings.tbParams[anahtar] varsa o ölçüt parametreli hesaplanır; yoksa (eski kayıtlar) önceki davranış aynen korunur.
   * directfide: forfP  → /P: hükmenle bitmiş oyunlar, eşlenen rakibe karşı oynanmış sayılır (doğrudan karşılaşmada)
   * buchc1 (Buchholz) : best/worst → hesaba alınmayan en iyi / en kötü sonuç sayısı (0-2); forfP → /P; fore → /F (Fore Buchholz)
   * sb (Sonneborn-B.) : best/worst (en büyük / en küçük çarpım atılır); forfP → /P
   * aob               : fore → /F (rakiplerin Fore Buchholz ortalaması)
   * wins              : variant WIN | WON | BWG | BPG; forfWin → hükmen galibiyetler sayılır
   * "1 Mart 2026'dan geçerli" kutusu settings.tbUnplayed ('fide2026' ↔ 'sm') ile aynıdır; ağırlık = masa puanları (sabit). */
  /** Eşitlik bozma ekranında görünen liste (Swiss-Manager “Kullanılabilir eşitlik bozmalar” ile aynı sıra). Listede olmayan anahtarlar eski kayıtlar için hesaplanır ama ekranda önerilmez. */
  const TB_LIST = ['pts', 'manual', 'sumopp1', 'mp', 'rrp', 'perf', 'arranz', 'gp', 'wins', 'mpbw', 'aob', 'rep', 'avgr', 'directfide', 'buchc1', 'sb', 'prog', 'koya', 'tpr'];
  const TB_PARAM_DEFS = {
    mp:         { def: { win: 3, draw: 1, loss: 0, forfLoss: 0, unplayed: false } },
    rrp:        { def: { minRating: 1400 } },
    perf:       { def: { mode: 1, def: 1400, limit400: false, special: false } },
    mpbw:       { def: { winW: 3, winB: 4, drawW: 1, drawB: 1, loss: 0 } },
    avgr:       { def: { best: 0, worst: 0, minRating: 1400 } },
    prog:       { def: { worst: 0 } },
    koya:       { def: { pct: 50 } },
    tpr:        { def: { type: 'TPR', minRating: 1400 } },
    directfide: { def: { forfP: true } },
    buchc1:     { def: { best: 0, worst: 1, forfP: false, fore: false } },
    sb:         { def: { best: 0, worst: 0, forfP: false } },
    aob:        { def: { fore: false } },
    wins:       { def: { variant: 'WIN', forfWin: true } },
  };
  const tbParamsOf = (settings, key) => ((settings && settings.tbParams && settings.tbParams[key] && TB_PARAM_DEFS[key]) ? Object.assign({}, TB_PARAM_DEFS[key].def, settings.tbParams[key]) : null);
  function defaultTbParams() { const o = {}; for (const k of Object.keys(TB_PARAM_DEFS)) o[k] = Object.assign({}, TB_PARAM_DEFS[k].def); return o; }
  /** Parametrelerin kısa özeti (listede ölçüt adının yanında): örn. "(0,1)", "(WIN,P)". */
  function tbParamLabel(key, pr) {
    if (!TB_PARAM_DEFS[key]) return '';
    const q = Object.assign({}, TB_PARAM_DEFS[key].def, pr || {});
    if (key === 'directfide') return q.forfP ? '(P)' : '(-)';
    if (key === 'buchc1') return '(' + q.best + ',' + q.worst + (q.forfP ? ',P' : '') + (q.fore ? ',F' : '') + ')';
    if (key === 'sb') return '(' + q.best + ',' + q.worst + (q.forfP ? ',P' : '') + ')';
    if (key === 'aob') return q.fore ? '(F)' : '(-)';
    if (key === 'wins') return '(' + q.variant + (q.forfWin ? ',P' : '') + ')';
    if (key === 'mp') return '(' + [q.win, q.draw, q.loss, q.forfLoss].join(',') + (q.unplayed ? ',+' : '') + ')';
    if (key === 'rrp') return '(' + q.minRating + ')';
    if (key === 'perf') return '(' + q.mode + ',' + q.def + (q.limit400 ? ',400' : '') + (q.special ? ',S' : '') + ')';
    if (key === 'mpbw') return '(' + [q.winW, q.winB, q.drawW, q.drawB, q.loss].join(',') + ')';
    if (key === 'avgr') return '(' + q.best + ',' + q.worst + ',' + q.minRating + ')';
    if (key === 'prog') return '(' + q.worst + ')';
    if (key === 'koya') return '(%' + q.pct + ')';
    if (key === 'tpr') return '(' + q.type + ',' + q.minRating + ')';
    return '';
  }


  /* ---- Madde 16 (FIDE Arbiter Manual 2026 C.07) saf yardımcıları ---- */
  /** hist (buildHistory) -> her oyuncu için sınıflandırılmış kayıtlar:
   *  cat: 'game' | '16.2.1' (PAB/tam bye) | '16.2.2' (hükmen galibiyet) | '16.2.4' (hükmen yenilgi, VUR) | '16.2.3' / '16.2.5' (istek bye'ı / gelmeme, VUR).
   *  Katılımdan önceki ('none', r < joinRound) turlar yok sayılır. İstek bye'ı: kendinden sonra VUR olmayan bir tur varsa 16.2.3, yoksa 16.2.5. */
  function f26Records(hist, players) {
    const out = new Map();
    for (const p of players) {
      const jr = p.joinRound || 1, recs = [];
      for (const e of (hist.get(p.id) || [])) {
        if (e.kind === 'game') recs.push({ e, cat: 'game', vur: false });
        else if (e.kind === 'none' && e.r < jr) continue;
        else if (e.kind === 'bye') recs.push({ e, cat: '16.2.1', vur: false });
        else if (e.kind === 'fwin') recs.push({ e, cat: '16.2.2', vur: false });
        else if (e.kind === 'floss') recs.push({ e, cat: '16.2.4', vur: true });
        else recs.push({ e, cat: 'req', vur: true });
      }
      recs.forEach((z, i) => { if (z.cat === 'req') z.cat = recs.slice(i + 1).some(y => !y.vur) ? '16.2.3' : '16.2.5'; });
      out.set(p.id, recs);
    }
    return out;
  }
  /** Katkı listeleri: Map id -> { adj, items:[{v,res,vur,played,opp,r,cat}] }. ptsOf(id): gerçek puan; N: ara sıralamada oynanan tur sayısı.
   *  adj (16.3) = puan + 16.2.5 turları için (½ − verilen puan). Oynanmış oyun: v = rakibin adj'ı. Oynanmamış: v = min(kendi puanı, tavan);
   *  tavan: hükmen (16.2.2/16.2.4) için planlanan rakibin adj'ı, diğerleri için ½·N. */
  function f26Contribs(recs, ptsOf, N) {
    const adj = new Map();
    for (const [id, rs] of recs) adj.set(id, ptsOf(id) + rs.filter(z => z.cat === '16.2.5').reduce((a, z) => a + (0.5 - z.e.pts), 0));
    const out = new Map();
    for (const [id, rs] of recs) {
      const own = ptsOf(id);
      const items = rs.map(z => {
        const e = z.e; let v;
        if (z.cat === 'game') v = adj.has(e.opp) ? adj.get(e.opp) : 0;
        else { const cap = ((z.cat === '16.2.2' || z.cat === '16.2.4') && adj.has(e.opp)) ? adj.get(e.opp) : 0.5 * N; v = Math.min(own, cap); }
        return { v, res: e.pts, vur: z.vur, played: z.cat === 'game', opp: e.opp, r: e.r, cat: z.cat, kind: e.kind };
      });
      out.set(id, { adj: adj.get(id), items });
    }
    return out;
  }
  /** 16.5: listeden n kez "en küçük"ü çıkar; listede VUR varsa en küçük VUR katkısı, yoksa en küçük değer. */
  function cutLeast(list, n) {
    let a = list.slice();
    for (let k = 0; k < n && a.length; k++) {
      const vs = a.filter(o => o.vur), pool = vs.length ? vs : a;
      const m = pool.reduce((q, o) => (o.v < q.v ? o : q), pool[0]);
      a.splice(a.indexOf(m), 1);
    }
    return a;
  }
  function dropMax(list, n) {
    const a = list.slice();
    for (let k = 0; k < n && a.length; k++) { const m = a.reduce((q, o) => (o.v > q.v ? o : q), a[0]); a.splice(a.indexOf(m), 1); }
    return a;
  }
  /** SB-C1 (Madde 16): L = en düşük puanlı rakibin çarpımı (eşitlikte en küçük çarpım), U = en küçük VUR çarpımı; VUR varsa max(L,U), yoksa L. */
  function sbCut26(items) {
    const mv = Math.min(...items.map(o => o.v));
    const L = Math.min(...items.filter(o => o.v === mv).map(o => o.res * o.v));
    const vs = items.filter(o => o.vur);
    return vs.length ? Math.max(L, Math.min(...vs.map(o => o.res * o.v))) : L;
  }

  /**
   * Sıralama hesapla.
   * opts: { upto, totalRounds, order:[anahtarlar], isBerger }
   * dönüş: satırlar (sıralı): { p, rank, pts, tb:{...}, hist }
   */
  function computeStandings(state, opts) {
    const upto = opts.upto != null ? opts.upto : state.rounds.length;
    const N = upto;                                // ara sıralamada N = oynanan tur sayısı
    const hist = buildHistory(state, upto);
    const byId = new Map(state.players.map(p => [p.id, p]));

    const pts = new Map(), adj = new Map();
    for (const p of state.players) {
      const h = hist.get(p.id);
      pts.set(p.id, totalPoints(h));
      // ayarlanmış puan: oynanmayan her tur ½
      adj.set(p.id, h.reduce((s, x) => s + (x.played || x.kind === 'game' ? x.pts : 0.5), 0));
    }
    // Swiss-Manager (Swiss, 28 sporcu / 6 tur, hükmen + bye + çekilen içeren gerçek turnuva ile birebir doğrulandı):
    //  - rakibin puanı = gerçek puanı + eşlenmediği (kaydı olmayan) her tur için ½  (hükmenle kaybedilen oyun sonucuyla sayılır)
    //  - oynanmamış oyunda (hükmen galibiyet / puanlı bye) değer oyuncunun kendi puanıdır; puansız oynanmamış oyunda 0 (Bh, Bh-1, SB için)
    const isBerg = !!(opts.isBerger || state.system === 'berger');
    // Oynanmamış oyunların Buchholz/SB hesabı: 'sm' (varsayılan, Swiss-Manager ile doğrulandı) | 'fide' (FIDE sanal rakip formülü, sunudaki örnek)
    const unpMode = opts.unplayed || (state.settings && state.settings.tbUnplayed);
    const fide = !isBerg && unpMode === 'fide';
    // 'fide2026': FIDE Arbiter Manual 2026 C.07 Madde 16 (oynanmamış turlar; sanal rakip yerine min(kendi puanı, tavan)). NOT: manual'ın Madde 16 başlığı
    // "(Until 28th February 2026)" der, fakat aynı sayfadaki örnekler "NEW (Mar-26)" ve 16.4 tavan cümleleri yeni davranışı anlatır; örnek sayılarıyla uyumlu
    // gövde metni uygulanmıştır. Resmî FIDE Handbook C.07 ile hakem teyit etmelidir.
    const f26 = !isBerg && unpMode === 'fide2026';
    const b26 = isBerg && unpMode === 'fide2026';       // Berger: hükmenli oyunlar normal oyun sayılır (C.07 15.2)
    const isForf = (x) => x.kind === 'fwin' || x.kind === 'floss';
    const koyaLimit = +((opts.koyaLimit != null ? opts.koyaLimit : (state.settings && state.settings.tbKoyaLimit)) || 0) || 0;
    function virtualOpp(h, idx) {
      let sp = 0; for (let i = 0; i < idx; i++) sp += h[i].pts;
      return sp + (1 - h[idx].pts) + 0.5 * (N - h[idx].r);
    }
    const unpaired = new Map();
    for (const p of state.players) {
      const jr = p.joinRound || 1;
      {
      const h = hist.get(p.id);
      let last = -1; h.forEach((x, k) => { if (!(x.kind === 'none')) last = k; });     // son gerçek kayıt (oyun, hükmen, bye)
      // kaydı olmayan her tur ½; 0 puanlı "tur atlama" kaydı yalnız oyuncunun SON kaydından sonra ise (çekilen/gelmeyen) ½ (SM: açık ve 10 yaş turnuvaları ile doğrulandı)
      unpaired.set(p.id, h.filter((x, k) => x.kind === 'none' && x.r >= jr && (!x.skip || k > last)).length);
    }
    }
    const oppPts = (id) => (fide ? adj.get(id) : isBerg ? pts.get(id) : pts.get(id) + 0.5 * (unpaired.get(id) || 0));
    // oyuncu için rakip puan dizisi (her tur) ve sonuç dizisi
    const oppVals = new Map();
    for (const p of state.players) {
      const h = hist.get(p.id);
      oppVals.set(p.id, h.map((x, i) => {
        const own = pts.get(p.id);
        const v = (x.played || (b26 && isForf(x))) ? oppPts(x.opp) : (fide ? virtualOpp(h, i) : isBerg ? own : (x.pts > 0 ? own : 0));
        return { v, res: x.pts, played: x.played, opp: x.opp, r: x.r, kind: x.kind, vur: false };
      }));
    }

    /* ---- Madde 16 (FIDE 2026) katkı üretimi. ptsOf: puan fonksiyonu (FB için son tur ½-½ projeksiyonu). Saf yardımcı: f26Contribs (API._t) */
    const rec26 = f26Records(hist, state.players);
    const f26build = (ptsOf) => f26Contribs(rec26, ptsOf, N);
    const F26 = f26 ? f26build((id) => pts.get(id)) : null;
    const projPts = (id) => hist.get(id).reduce((s2, x) => s2 + ((x.r === N && x.kind === 'game') ? 0.5 : x.pts), 0);
    const FBm = f26build(projPts);
    if (f26) for (const p of state.players) oppVals.set(p.id, F26.get(p.id).items);

    const sumv = (a) => a.reduce((s, x) => s + x, 0);
    const asc = (a) => a.slice().sort((x, y) => x - y);
    const buchVals = new Map();
    for (const p of state.players) buchVals.set(p.id, oppVals.get(p.id).map(o => o.v));

    const TB = new Map();
    for (const p of state.players) {
      const h = hist.get(p.id), ov = oppVals.get(p.id);
      const vals = f26 ? ov.map(o => o.v) : buchVals.get(p.id), sorted = asc(vals);
      const buch = sumv(vals);
      const t = {};
      t.buch = buch;
      t.buchOwn = oppVals.get(p.id).reduce((s2, o) => s2 + (o.played ? o.v : pts.get(p.id)), 0);
      if (f26) {   // 16.5: alttan kesmede VUR varsa en küçük VUR katkısı atılır; medyanda en büyük(ler) sade atılır
        t.buchc1 = ov.length > 1 ? sumv(cutLeast(ov, 1).map(o => o.v)) : 0;
        t.buchc2 = ov.length > 2 ? sumv(cutLeast(ov, 2).map(o => o.v)) : 0;
        t.buchmed = ov.length > 2 ? sumv(dropMax(cutLeast(ov, 1), 1).map(o => o.v)) : 0;
        t.buchmed2 = ov.length > 4 ? sumv(dropMax(cutLeast(ov, 2), 2).map(o => o.v)) : 0;
      } else {
        t.buchc1 = sorted.length > 1 ? sumv(sorted.slice(1)) : 0;
        t.buchc2 = sorted.length > 2 ? sumv(sorted.slice(2)) : 0;
        t.buchmed = sorted.length > 2 ? sumv(sorted.slice(1, -1)) : 0;
        t.buchmed2 = sorted.length > 4 ? sumv(sorted.slice(2, -2)) : 0;
      }
      t.sb = ov.reduce((s, o) => s + o.res * o.v, 0);
      t.sbc1 = ov.length > 1 ? t.sb - (f26 ? sbCut26(ov) : Math.min(...ov.map(o => o.res * o.v))) : 0;
      { const fi = FBm.get(p.id).items; t.fb = sumv(fi.map(o => o.v)); t.fbc1 = fi.length > 1 ? sumv(cutLeast(fi, 1).map(o => o.v)) : 0; }
      t.bpg = h.filter(x => x.played && x.color === 'B').length;
      t.std = h.reduce((a, x) => a + x.pts, 0);
      t.tpn = -p.no; t.tpnr = p.no;
      t.rtng = startRating(p); t.rtngr = -startRating(p);
      let cum = 0, prog = 0;
      h.forEach(x => { cum += x.pts; prog += cum; });
      t.prog = prog;
      // Eksiltilmiş kademeli (TSF): ilk k turun kademeli toplamları sayılmaz, puan birikimi ise k. turdan sonra da sürer
      { let c2 = 0; const cums = h.map(x => (c2 += x.pts)); [1, 2, 3].forEach(k => { t['progc' + k] = cums.slice(k).reduce((a, b) => a + b, 0); }); }
      // Kashdan: kazanılan oyun 4, berabere 2, kaybedilen 1; oynamadan alınan puan 2 (TSF "Eşitlik bozma yöntemleri")
      t.kashdan = h.reduce((a, x) => a + (x.played ? (x.pts === 1 ? 4 : x.pts === 0.5 ? 2 : 1) : x.kind === 'floss' ? 1 : x.pts > 0 ? 2 : 0), 0);
      t.wins = h.filter(x => (x.kind === 'game' || x.kind === 'fwin' || x.kind === 'bye') && x.pts === 1).length;   // Swiss-Manager: hükmen galibiyet de sayılır (17_G, 13_G final listeleri)
      // WON (manual 7.2): Swiss'te yalnız oynanan oyunlar ('fide2026'); Berger'de hükmen galibiyet dahil (15.2). 'sm': hükmen galibiyet de sayılır.
      t.won = h.filter(x => (x.kind === 'game' || (!(f26) && x.kind === 'fwin')) && x.pts === 1).length;
      t.blackwin = h.filter(x => x.kind === 'game' && x.color === 'B' && x.pts === 1).length;
      // Koya: %50 ve üzeri alan rakiplerden alınan puanlar
      const half = (Math.max(...[...state.players.map(q => hist.get(q.id).length), 1])) / 2 + 0.5 * koyaLimit;   // Koya limiti (14.5): yarım puanlık adımlarla yükseltilebilir
      t.koya = h.reduce((s, x) => {
        if (!(x.played || (b26 && isForf(x))) || x.opp == null) return s;
        return s + ((pts.get(x.opp) >= half) ? x.pts : 0);
      }, 0);
      // rating ortalamaları
      const rts = h.filter(x => x.played).map(x => startRating(byId.get(x.opp)));
      t.avgr = rts.length ? (f26 ? Math.round(sumv(rts) / rts.length) : sumv(rts) / rts.length) : 0;   // 10.1: 0,5 yukarı yuvarlama yalnız 'fide2026'
      const rs = asc(rts);
      {
        const rated = h.filter(x => x.played && startRating(byId.get(x.opp)) > 0);
        if (rated.length) {
          const avg = sumv(rated.map(x => startRating(byId.get(x.opp)))) / rated.length;
          const pr = Math.round(rated.reduce((a, x) => a + x.pts, 0) / rated.length * 100);
          t.tpr = Math.round(avg + (pr >= 50 ? 1 : -1) * DP[Math.abs(pr - 50)]);
        } else t.tpr = 0;
      }
      t.avgrc1 = rs.length > 1 ? sumv(rs.slice(1)) / (rs.length - 1) : t.avgr;
      t.pts = pts.get(p.id);
      t.manual = +p.tbManual || 0;
      t.sumopp1 = rs.length > 1 ? sumv(rs.slice(1)) : sumv(rs);
      t.mp = 2 * pts.get(p.id);
      t.arranz = h.reduce((a, x) => a + (x.played && x.pts === 0.5 ? (x.color === 'B' ? 0.6 : 0.4) : x.pts), 0);
      t.gp = h.filter(x => x.played).length;
      t.mpbw = h.reduce((a, x) => a + (x.played && x.color === 'B' ? x.pts : 0), 0);
      // REP (manual 7.6): 'fide2026'da tur sayısı − (yarım bye + sıfır bye + hükmen yenilgi); 'sm': yarım bye ve hükmen yenilgi de sayılır
      t.rep = f26 ? h.filter(x => x.kind === 'game' || x.kind === 'fwin' || x.kind === 'bye').length : h.filter(x => x.kind !== 'none').length;
      t.fide86 = ((t.buchc1 * 4) * 1e4 + t.buch * 4) * 1e4 + t.sb * 4;
      TB.set(p.id, t);
    }
    // FIDE dp tablosundan beklenen puan oranı (rating farkı d için) ve performans aileleri
    const pctOf = (d) => { const a = Math.abs(d); let i = 0; while (i < 50 && DP[i + 1] <= a) i++; const lo = DP[i], hi = DP[i + 1] == null ? lo + 1 : DP[i + 1]; const f = i >= 50 ? 0 : (a - lo) / ((hi - lo) || 1); const v = (50 + i + f) / 100; return d >= 0 ? Math.min(1, v) : Math.max(0, 1 - v); };
    const dpOf = (frac) => { const pc = Math.round(Math.max(0, Math.min(1, frac)) * 100); return (pc >= 50 ? 1 : -1) * DP[Math.abs(pc - 50)]; };
    {
      const opps = new Map(), rat = new Map(), tp = new Map();
      for (const p of state.players) { const h = hist.get(p.id).filter(x => x.played); opps.set(p.id, h.map(x => x.opp)); rat.set(p.id, startRating(p)); }
      for (const p of state.players) {
        const h = hist.get(p.id).filter(x => x.played), n = h.length;
        const pr = n ? h.reduce((a, x) => a + x.pts, 0) / n : 0;
        const avg = n ? sumv(h.map(x => rat.get(x.opp))) / n : 0;
        tp.set(p.id, { perf: n ? avg + dpOf(pr) : 0, n, sc: h.reduce((a, x) => a + x.pts, 0), pr });
        TB.get(p.id).perf = tp.get(p.id).perf;
        // PTP: beklenen toplam puanı gerçek puanı karşılayan en küçük rating
        let ptp = 0;
        if (n && tp.get(p.id).sc === 0) { ptp = Math.max(0, Math.min(...h.map(x => rat.get(x.opp))) - 800); }   // manual 10.3: sıfır puan → en düşük rakip rating − 800
        else if (n) { let lo = 0, hi = 4000; while (lo < hi) { const mid = (lo + hi) >> 1; const e = h.reduce((a, x) => a + pctOf(mid - rat.get(x.opp)), 0); if (e >= tp.get(p.id).sc) hi = mid; else lo = mid + 1; } ptp = lo; }
        TB.get(p.id).ptp = ptp;
      }
      for (const p of state.players) {
        const o = opps.get(p.id); const t = TB.get(p.id);
        // manual 10.4/10.5: APRO = rakiplerin TPR ortalaması, APPO = rakiplerin PTP ortalaması (önceki sürümde yer değiştirmişti)
        const rnd = (v) => (f26 ? Math.round(v) : v);
        t.apro = o.length ? rnd(sumv(o.map(id => tp.get(id).perf)) / o.length) : 0;
        t.appo = o.length ? rnd(sumv(o.map(id => TB.get(id).ptp)) / o.length) : 0;
      }
      // Recursive rating performance: P = ort(rakip P) + dp(yüzde); 10 yineleme
      let cur = new Map(state.players.map(p => [p.id, rat.get(p.id)]));
      for (let it = 0; it < 10; it++) {
        const nx = new Map();
        for (const p of state.players) { const o = opps.get(p.id), q = tp.get(p.id); nx.set(p.id, o.length ? sumv(o.map(id => cur.get(id))) / o.length + dpOf(q.pr) : cur.get(p.id)); }
        cur = nx;
      }
      for (const p of state.players) TB.get(p.id).rrp = Math.round(cur.get(p.id));
    }
    // Buchholz'un Buchholzu: oynanmış rakiplerin Buchholz değerlerinin toplamı
    for (const p of state.players) {
      const h = hist.get(p.id);
      const pl = h.filter(x => x.played);
      TB.get(p.id).bb = pl.reduce((s, x) => s + TB.get(x.opp).buch, 0);
      // AOB (Swiss-Manager [77]): rakiplerin tam Buchholz'unun ortalaması; bu Buchholz'da oynanmamış her oyun = oyuncunun kendi puanı.
      // SM'nin [77] ölçütünde "1 Mart 2026" seçeneği yoktur: TSF belgesi (26/11/2026) [77]'yi varsayılan SM ayarıyla istediği için
      // fide2026 modunda da SM'nin Buchholz'u kullanılır (54 turnuvalık SM karşılaştırmasında 26/26 İsviçre turnuvası birebir).
      TB.get(p.id).aob = pl.length ? pl.reduce((s, x) => s + (isBerg || fide ? TB.get(x.opp).buch : TB.get(x.opp).buchOwn), 0) / pl.length : 0;
    }

    /* ---- Parametreli ölçütler: yalnız settings.tbParams'ta kayıtlı olanlar (eski kayıtlar etkilenmez) ---- */
    const stg = state.settings || {};
    {
      const forf = (x) => x.kind === 'fwin' || x.kind === 'floss';
      const F26b = F26 || f26build((id) => pts.get(id));
      /* Performans ailesi (TPR/PTP/APRO/APPO/RRP) için verilen rating fonksiyonuyla yeniden hesap; rf(q) = 0 ise o rakiple oyun sayılmaz */
      const perfFam = (rf, lim) => {
        const G = new Map(), R = new Map(), out = new Map();
        for (const p of state.players) {
          const own = rf(p) || 0;
          G.set(p.id, hist.get(p.id).filter(x => x.played && x.opp != null && rf(byId.get(x.opp)) > 0).map(x => { let r = rf(byId.get(x.opp)); if (lim && own > 0) r = Math.max(own - 400, Math.min(own + 400, r)); return { r, pts: x.pts, opp: x.opp }; }));
        }
        for (const p of state.players) {
          const g = G.get(p.id), n = g.length, sc = sumv(g.map(x => x.pts)), pr0 = n ? sc / n : 0, avg = n ? sumv(g.map(x => x.r)) / n : 0;
          let ptp = 0;
          if (n && sc === 0) ptp = Math.max(0, Math.min(...g.map(x => x.r)) - 800);
          else if (n) { let lo = 0, hi = 4000; while (lo < hi) { const mid = (lo + hi) >> 1; const e = g.reduce((a, x) => a + pctOf(mid - x.r), 0); if (e >= sc) hi = mid; else lo = mid + 1; } ptp = lo; }
          R.set(p.id, { perf: n ? avg + dpOf(pr0) : 0, ptp, pr: pr0 });
        }
        let cur = new Map(state.players.map(p => [p.id, rf(p) || 0]));
        for (let it = 0; it < 10; it++) { const nx = new Map(); for (const p of state.players) { const g = G.get(p.id); nx.set(p.id, g.length ? sumv(g.map(x => cur.get(x.opp))) / g.length + dpOf(R.get(p.id).pr) : cur.get(p.id)); } cur = nx; }
        const rnd = (v) => (f26 ? Math.round(v) : v);
        for (const p of state.players) {
          const g = G.get(p.id), r = R.get(p.id);
          out.set(p.id, { perf: r.perf, ptp: r.ptp, rrp: Math.round(cur.get(p.id)), apro: g.length ? rnd(sumv(g.map(x => R.get(x.opp).perf)) / g.length) : 0, appo: g.length ? rnd(sumv(g.map(x => R.get(x.opp).ptp)) / g.length) : 0 });
        }
        return out;
      };
      const adjOf = (src, id) => (src ? src.get(id).adj : oppPts(id));
      const base = (p, pr) => {                          // katkı listesi: Madde 16 / Swiss-Manager (oyun durumuna göre) ya da Fore (son tur ½-½)
        let src = pr.fore ? FBm : (f26 ? F26b : null), items = pr.fore ? FBm.get(p.id).items : oppVals.get(p.id);
        if (pr.forfP) items = items.map(o => (forf(o) && o.opp != null) ? Object.assign({}, o, { v: adjOf(src, o.opp), played: true, vur: false }) : o);
        return { items, c26: !!(pr.fore || f26) };
      };
      for (const key of (opts.order || [])) {
        const pr = tbParamsOf(stg, key); if (!pr) continue;
        if (key === 'buchc1' || key === 'sb') {
          const w = Math.max(0, Math.min(2, +pr.worst || 0)), bst = Math.max(0, Math.min(2, +pr.best || 0));
          for (const p of state.players) {
            const t = TB.get(p.id), b = base(p, pr), it = b.items;
            if (key === 'buchc1') {
              if (it.length <= w + bst) { t.buchc1 = 0; continue; }
              if (b.c26) t.buchc1 = sumv(dropMax(cutLeast(it, w), bst).map(o => o.v));
              else { const a = asc(it.map(o => o.v)); t.buchc1 = sumv(a.slice(w, a.length - bst)); }
            } else {
              const full = it.reduce((a, o) => a + o.res * o.v, 0);
              if (it.length <= w + bst) { t.sb = w + bst === 0 ? full : 0; continue; }
              if (w === 1 && bst === 0 && b.c26) t.sb = full - sbCut26(it);
              else { const a = asc(it.map(o => o.res * o.v)); t.sb = sumv(a.slice(w, a.length - bst)); }
            }
          }
        } else if (key === 'mp') {
          for (const p of state.players) {
            TB.get(p.id).mp = hist.get(p.id).reduce((a, x) => {
              if (x.kind === 'game') return a + (x.pts === 1 ? pr.win : x.pts === 0.5 ? pr.draw : pr.loss);
              if (x.kind === 'fwin') return a + pr.win;
              if (x.kind === 'floss') return a + pr.forfLoss;
              if (x.kind === 'bye' && pr.unplayed) return a + (x.pts === 1 ? pr.win : x.pts === 0.5 ? pr.draw : 0);
              return a;
            }, 0);
          }
        } else if (key === 'mpbw') {
          for (const p of state.players) {
            TB.get(p.id).mpbw = hist.get(p.id).reduce((a, x) => {
              if (!x.played) return a;
              const b = x.color === 'B';
              return a + (x.pts === 1 ? (b ? pr.winB : pr.winW) : x.pts === 0.5 ? (b ? pr.drawB : pr.drawW) : pr.loss);
            }, 0);
          }
        } else if (key === 'prog') {
          const k = Math.max(0, Math.min(2, +pr.worst || 0));
          for (const p of state.players) { let c2 = 0; const cums = hist.get(p.id).map(x => (c2 += x.pts)); TB.get(p.id).prog = sumv(cums.slice(k)); }
        } else if (key === 'koya') {
          const maxR = Math.max(...[...state.players.map(q => hist.get(q.id).length), 1]), thr = maxR * (+pr.pct || 0) / 100;
          for (const p of state.players) {
            TB.get(p.id).koya = hist.get(p.id).reduce((s2, x) => ((!(x.played || (b26 && isForf(x))) || x.opp == null) ? s2 : s2 + (pts.get(x.opp) >= thr - 1e-9 ? x.pts : 0)), 0);
          }
        } else if (key === 'avgr') {
          const rf = (q) => startRating(q) || (+pr.minRating || 0);
          const w = Math.max(0, Math.min(2, +pr.worst || 0)), bs = Math.max(0, Math.min(2, +pr.best || 0));
          for (const p of state.players) {
            const a = asc(hist.get(p.id).filter(x => x.played && x.opp != null).map(x => rf(byId.get(x.opp)))), r = a.slice(w, a.length - bs);
            const av = r.length ? sumv(r) / r.length : 0;
            TB.get(p.id).avgr = f26 ? Math.round(av) : av;
          }
        } else if (key === 'perf' || key === 'rrp' || key === 'tpr') {
          const rf = key === 'perf'
            ? (q) => { const fi = +q.elo || 0, na = +q.rating || 0; return pr.mode === 3 ? fi : pr.mode === 2 ? (fi || (+pr.def || 0)) : (fi || na || (+pr.def || 0)); }
            : (q) => startRating(q) || (+pr.minRating || 0);
          const F = perfFam(rf, key === 'perf' && !!pr.limit400);
          for (const p of state.players) {
            const t = TB.get(p.id), f = F.get(p.id);
            if (key === 'perf') t.perf = f.perf; else if (key === 'rrp') t.rrp = f.rrp;
            else t.tpr = pr.type === 'APRO' ? f.apro : pr.type === 'MTP' ? f.ptp : pr.type === 'APPO' ? f.appo : Math.round(f.perf);
          }
        } else if (key === 'aob') {
          if (!pr.fore) continue;
          for (const p of state.players) { const pl = hist.get(p.id).filter(x => x.played); TB.get(p.id).aob = pl.length ? pl.reduce((s2, x) => s2 + TB.get(x.opp).fb, 0) / pl.length : 0; }
        } else if (key === 'wins') {
          for (const p of state.players) {
            const h = hist.get(p.id), t = TB.get(p.id), win = (x) => x.pts === 1;
            t.wins = pr.variant === 'WON' ? h.filter(x => win(x) && (x.kind === 'game' || (pr.forfWin && x.kind === 'fwin'))).length
              : pr.variant === 'BWG' ? h.filter(x => win(x) && x.kind === 'game' && x.color === 'B').length
              : pr.variant === 'BPG' ? t.bpg
              : h.filter(x => win(x) && (x.kind === 'game' || x.kind === 'bye' || (pr.forfWin && x.kind === 'fwin'))).length;
          }
        }
      }
    }
    const tpDE = tbParamsOf(stg, 'directfide'), deForfOn = tpDE ? !!tpDE.forfP : b26;   // DE: hükmenli oyun sayılsın mı (/P)

    // doğrudan karşılaşma (grup içi)
    function directEncounter(group, strict) {
      const ids = new Set(group.map(g => g.p.id));
      const res = new Map(group.map(g => [g.p.id, 0]));
      const met = new Map(group.map(g => [g.p.id, new Set()]));
      for (const g of group) {
        for (const x of hist.get(g.p.id)) {
          if ((x.played || (deForfOn && isForf(x))) && ids.has(x.opp)) { res.set(g.p.id, res.get(g.p.id) + x.pts); met.get(g.p.id).add(x.opp); }
        }
      }
      // tüm eş puanlılar birbiriyle oynamış olmalı
      if (strict) for (const g of group) if (met.get(g.p.id).size !== group.length - 1) return null;
      return res;
    }
    // DE 6.3 (Swiss): grup tümüyle oynamadıysa da, kalan oyunların sonucu ne olursa olsun tek başına lider olan sporcu birinci sayılır.
    function leaderByDE(group) {
      const d = directEncounter(group, false), ids = group.map(g => g.p.id);
      const pairs = [];   // oynanmamış çiftler
      const metSet = new Set(); group.forEach(g => hist.get(g.p.id).forEach(x => { if ((x.played || (deForfOn && isForf(x))) && ids.includes(x.opp)) metSet.add(g.p.id + '|' + x.opp); }));
      for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) if (!metSet.has(ids[a] + '|' + ids[b])) pairs.push([a, b]);
      const base = ids.map(id => d.get(id));
      if (pairs.length <= 10) {
        let lead = -2; const tot = Math.pow(3, pairs.length);
        for (let m = 0; m < tot; m++) {
          const sc = base.slice(); let mm = m;
          for (const [a, b] of pairs) { const r = mm % 3; mm = (mm - r) / 3; if (r === 0) sc[a] += 1; else if (r === 1) { sc[a] += 0.5; sc[b] += 0.5; } else sc[b] += 1; }
          const mx = Math.max(...sc); const who = sc.map((v, i) => (v === mx ? i : -1)).filter(i => i >= 0);
          if (who.length !== 1) return -1;
          if (lead === -2) lead = who[0]; else if (lead !== who[0]) return -1;
        }
        return lead < 0 ? -1 : lead;
      }
      const left = ids.map((_, i) => pairs.filter(([a, b]) => a === i || b === i).length);
      for (let i = 0; i < ids.length; i++) if (ids.every((_, j) => j === i || base[i] > base[j] + left[j])) return i;
      return -1;
    }

    const order = opts.order || [];
    const rows = state.players.map(p => ({ p, pts: pts.get(p.id), tb: TB.get(p.id), hist: hist.get(p.id), adj: adj.get(p.id) }));
    rows.sort((a, b) => b.pts - a.pts || a.p.no - b.p.no);

    function rankGroup(group, ci) {
      if (group.length <= 1) return group;
      if (ci >= order.length) return group.slice().sort((a, b) => a.p.no - b.p.no); // son çare: başlangıç no
      const key = order[ci];
      let vals;
      if (key === 'direct' || key === 'directfide') {
        const d = directEncounter(group, true);
        if (!d) {
          if (key === 'directfide' && !isBerg) {          // 6.3 (yalnız [81]; [11] Swiss-Manager davranışı aynen)
            const li = leaderByDE(group);
            if (li >= 0) { const lead = group[li]; lead._decidedBy = lead._decidedBy || key; return [lead].concat(rankGroup(group.filter((_, i) => i !== li), ci)); }
          }
          return rankGroup(group, ci + 1);      // uygulanamaz -> sonraki ölçüt
        }
        vals = group.map(g => d.get(g.p.id));
      } else vals = group.map(g => g.tb[key]);
      const parts = new Map();
      group.forEach((g, i) => {
        const k = Math.round(vals[i] * 1e6) / 1e6;
        if (!parts.has(k)) parts.set(k, []);
        parts.get(k).push(g);
      });
      const keys = [...parts.keys()].sort((x, y) => y - x);
      if (keys.length === 1) return rankGroup(group, ci + 1);
      const out = [];
      for (const k of keys) {
        const sub = parts.get(k);
        sub.forEach(s => { s._decidedBy = s._decidedBy || key; });
        // DE 6.2: ayrı sıralamada kalan beraberliklere madde yeniden uygulanır ([81]); [11] SM davranışı: sonraki ölçüt
        out.push(...rankGroup(sub, (key === 'directfide' && sub.length < group.length) ? ci : ci + 1));
      }
      return out;
    }
    const final = [];
    let i = 0;
    while (i < rows.length) {
      let j = i;
      while (j < rows.length && rows[j].pts === rows[i].pts) j++;
      final.push(...rankGroup(rows.slice(i, j), 0));
      i = j;
    }
    final.forEach((r, k) => { r.rank = k + 1; });
    // Swiss-Manager "Res." sütunu: aynı puandaki sporcuların tümü birbiriyle oynamışsa aralarındaki sonuç puanı, aksi halde 0
    for (let a = 0; a < final.length;) {
      let b = a; while (b < final.length && final[b].pts === final[a].pts) b++;
      const grp = final.slice(a, b), d = grp.length > 1 ? directEncounter(grp, true) : null;
      grp.forEach(g => { g.res = d ? d.get(g.p.id) : 0; });
      a = b;
    }
    // Tüm eşitlik bozma ölçütleri de eşitse (Swiss-Manager gibi) ortak sıra: r.tied = true, sıra bir öncekiyle aynı
    const numKeys = (opts.order || []).filter(k => k !== 'direct' && k !== 'directfide');
    const hasDirect = (opts.order || []).some(k => k === 'direct' || k === 'directfide');
    for (let k = 1; k < final.length; k++) {
      const a = final[k - 1], b = final[k];
      if (a.pts !== b.pts || !numKeys.every(key => (a.tb && a.tb[key]) === (b.tb && b.tb[key]))) continue;
      const hh = (x, y) => (hist.get(x.p.id) || []).filter(e => e.played && e.opp === y.p.id).reduce((t, e) => t + e.pts, 0);
      if (hasDirect && hh(a, b) !== hh(b, a)) continue;   // doğrudan karşılaşma ölçütü listede yoksa aralarındaki sonuç bakılmaz (SM)
      b.rank = a.rank; b.tied = true;
    }
    return final;
  }

  /** Eşlendir anahtarı ↔ Swiss-Manager eşitlik bozma numarası (TUNx ayar bloğu, ekrandaki [n]). */
  const SM_TB_NUM = { pts: 1, manual: 5, direct: 11, sumopp1: 23, mp: 44, rrp: 54, perf: 60, arranz: 61, gp: 65, wins: 68, mpbw: 76, aob: 77, rep: 79, avgr: 80, directfide: 81, buchc1: 84, sb: 85, prog: 86, koya: 87, tpr: 88 };
  const smTbNums = (order) => (order || []).map(k => SM_TB_NUM[k]).filter(Boolean);
  const tbKeysFromSm = (nums) => { const inv = {}; Object.keys(SM_TB_NUM).forEach(k => { inv[SM_TB_NUM[k]] = k; }); const r = []; (nums || []).forEach(n => { const k = inv[n]; if (k && k !== 'manual' && !r.includes(k)) r.push(k); }); return r; };
  /** Varsayılan eşitlik bozma sıraları (TSF "Eşitlik bozma yöntemleri" belgesindeki öneriye göre). */
  const DEFAULT_TB = {
    swiss:  ['directfide', 'buchc1', 'sb', 'aob', 'wins'],   // TSF "Eşitlik Bozma ve Sıralama Yöntemleri" (26/11/2026~): [81] → Bh-1 [84] → SB [85] → AOB [77] → WIN [68] → kura
    berger: ['directfide', 'sb', 'wins'],   // [81] → SB [85] → WIN [68] → kura
  };
  /** Eski sürümlerin varsayılan sıraları: kayıtlı turnuvada AYNEN bunlardan biri duruyorsa (hakem elle değiştirmemişse) yeni varsayılana taşınır. */
  const OLD_DEFAULT_TB = {
    swiss: [['buch'], ['direct', 'buchc1', 'sb', 'aob', 'wins']],
    berger: [['direct', 'sb', 'wins']],   // eski Berger varsayılanı ([11] ile)
  };

  const API = {
    sortStartingList, startRating, buildHistory, colorInfo, pairSwiss, assignColors,
    bergerTable, computeStandings, resultPoints, colorFor, explainNot, TB_DEFS, TB_LIST, TB_PARAM_DEFS, tbParamsOf, defaultTbParams, tbParamLabel, DEFAULT_TB, OLD_DEFAULT_TB, SM_TB_NUM, smTbNums, tbKeysFromSm, totalPoints, isForfeit,
    _t: { tableCmp, floatMark, floatMarks, f26Records, f26Contribs, cutLeast, dropMax, sbCut26 },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.Engine = API;
})(typeof window !== 'undefined' ? window : globalThis);
