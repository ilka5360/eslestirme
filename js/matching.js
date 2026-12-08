/* =========================================================================
 * Genel çizgede en düşük maliyetli TAM eşleşme (Edmonds blossom, ağırlıklı)
 * FIDE Dutch'ta C10–C13 (renk) için bir bracket'ın gerçek en iyi maliyetini büyük bracket'larda da bulmak için kullanılır.
 * Algoritma: Edmonds'ın çiçek (blossom) algoritması, Galil'in O(n^3) ikili (primal-dual) biçimi. Kendi gerçeklememiz;
 * doğruluğu testler/test_matching.js'de kaba kuvvet çözümle (bit-maske DP) karşılaştırılarak sınanır.
 * Tarayıcıda window.Matching, Node'da module.exports.
 * ========================================================================= */
(function (root) {
  'use strict';

  /** edges: [[i, j, w], ...] (i≠j, w tam sayı); maxCard=true: önce eşleşen sayısı, sonra toplam ağırlık en büyük. Dönüş: mate[v] (-1: eşsiz) */
  function maxWeightMatching(edges, maxCard) {
    const nedge = edges.length; let nv = 0, maxw = 0;
    for (const e of edges) { if (e[0] + 1 > nv) nv = e[0] + 1; if (e[1] + 1 > nv) nv = e[1] + 1; if (e[2] > maxw) maxw = e[2]; }
    if (!nedge) return [];
    const ep = []; for (let p = 0; p < 2 * nedge; p++) ep.push(edges[p >> 1][p & 1]);          // ep[p]: p. uç noktanın düğümü
    const nbr = Array.from({ length: nv }, () => []);                                           // nbr[v]: v'ye değen kenarların karşı uç noktaları
    for (let k = 0; k < nedge; k++) { nbr[edges[k][0]].push(2 * k + 1); nbr[edges[k][1]].push(2 * k); }
    const mate = new Array(nv).fill(-1), label = new Array(2 * nv).fill(0), labelend = new Array(2 * nv).fill(-1);
    const inb = Array.from({ length: nv }, (_, i) => i), bparent = new Array(2 * nv).fill(-1);
    const bchilds = new Array(2 * nv).fill(null), bbase = Array.from({ length: nv }, (_, i) => i).concat(new Array(nv).fill(-1));
    const bendps = new Array(2 * nv).fill(null), bestedge = new Array(2 * nv).fill(-1), bbest = new Array(2 * nv).fill(null);
    const unused = []; for (let b = nv; b < 2 * nv; b++) unused.push(b);
    const dual = new Array(nv).fill(maxw).concat(new Array(nv).fill(0)), allow = new Array(nedge).fill(false);
    let queue = [];
    const slack = (k) => dual[edges[k][0]] + dual[edges[k][1]] - 2 * edges[k][2];
    const at = (a, i) => a[i < 0 ? i + a.length : i];
    function leaves(b, out) { out = out || []; if (b < nv) out.push(b); else for (const t of bchilds[b]) leaves(t, out); return out; }
    function assignLabel(w, t, p) {
      const b = inb[w]; label[w] = label[b] = t; labelend[w] = labelend[b] = p; bestedge[w] = bestedge[b] = -1;
      if (t === 1) { for (const x of leaves(b)) queue.push(x); }
      else if (t === 2) { const base = bbase[b]; assignLabel(ep[mate[base]], 1, mate[base] ^ 1); }
    }
    function scanBlossom(v, w) {
      const path = []; let base = -1;
      while (v !== -1 || w !== -1) {
        let b = inb[v];
        if (label[b] & 4) { base = bbase[b]; break; }
        path.push(b); label[b] = 5;
        if (labelend[b] === -1) v = -1; else { v = ep[labelend[b]]; b = inb[v]; v = ep[labelend[b]]; }
        if (w !== -1) { const t = v; v = w; w = t; }
      }
      for (const b of path) label[b] = 1;
      return base;
    }
    function addBlossom(base, k) {
      let v = edges[k][0], w = edges[k][1]; const bb = inb[base]; let bv = inb[v], bw = inb[w];
      const b = unused.pop(); bbase[b] = base; bparent[b] = -1; bparent[bb] = b;
      const path = bchilds[b] = [], endps = bendps[b] = [];
      while (bv !== bb) { bparent[bv] = b; path.push(bv); endps.push(labelend[bv]); v = ep[labelend[bv]]; bv = inb[v]; }
      path.push(bb); path.reverse(); endps.reverse(); endps.push(2 * k);
      while (bw !== bb) { bparent[bw] = b; path.push(bw); endps.push(labelend[bw] ^ 1); w = ep[labelend[bw]]; bw = inb[w]; }
      label[b] = 1; labelend[b] = labelend[bb]; dual[b] = 0;
      for (const x of leaves(b)) { if (label[inb[x]] === 2) queue.push(x); inb[x] = b; }
      const bestto = new Array(2 * nv).fill(-1);
      for (const sub of path) {
        let lists;
        if (bbest[sub] === null) { lists = leaves(sub).map(x => nbr[x].map(p => p >> 1)); } else lists = [bbest[sub]];
        for (const lst of lists) for (const k2 of lst) {
          let i = edges[k2][0], j = edges[k2][1]; if (inb[j] === b) { const t = i; i = j; j = t; }
          const bj = inb[j];
          if (bj !== b && label[bj] === 1 && (bestto[bj] === -1 || slack(k2) < slack(bestto[bj]))) bestto[bj] = k2;
        }
        bbest[sub] = null; bestedge[sub] = -1;
      }
      bbest[b] = bestto.filter(k2 => k2 !== -1); bestedge[b] = -1;
      for (const k2 of bbest[b]) if (bestedge[b] === -1 || slack(k2) < slack(bestedge[b])) bestedge[b] = k2;
    }
    function expandBlossom(b, endStage) {
      for (const s of bchilds[b]) {
        bparent[s] = -1;
        if (s < nv) inb[s] = s;
        else if (endStage && dual[s] === 0) expandBlossom(s, endStage);
        else for (const x of leaves(s)) inb[x] = s;
      }
      if (!endStage && label[b] === 2) {
        const entry = inb[ep[labelend[b] ^ 1]]; const ch = bchilds[b], en = bendps[b];
        let j = ch.indexOf(entry), jstep, trick;
        if (j & 1) { j -= ch.length; jstep = 1; trick = 0; } else { jstep = -1; trick = 1; }
        let p = labelend[b];
        while (j !== 0) {
          label[ep[p ^ 1]] = 0; label[ep[at(en, j - trick) ^ trick ^ 1]] = 0;
          assignLabel(ep[p ^ 1], 2, p); allow[at(en, j - trick) >> 1] = true;
          j += jstep; p = at(en, j - trick) ^ trick; allow[p >> 1] = true; j += jstep;
        }
        let bv = at(ch, j);
        label[ep[p ^ 1]] = label[bv] = 2; labelend[ep[p ^ 1]] = labelend[bv] = p; bestedge[bv] = -1;
        j += jstep;
        while (at(ch, j) !== entry) {
          bv = at(ch, j);
          if (label[bv] === 1) { j += jstep; continue; }
          let v = -1; for (const x of leaves(bv)) { if (label[x] !== 0) { v = x; break; } }
          if (v !== -1) { label[v] = 0; label[ep[mate[bbase[bv]]]] = 0; assignLabel(v, 2, labelend[v]); }
          j += jstep;
        }
      }
      label[b] = labelend[b] = -1; bchilds[b] = bendps[b] = null; bbase[b] = -1; bbest[b] = null; bestedge[b] = -1; unused.push(b);
    }
    function augmentBlossom(b, v) {
      let t = v; while (bparent[t] !== b) t = bparent[t];
      if (t >= nv) augmentBlossom(t, v);
      const ch = bchilds[b], en = bendps[b]; const i = ch.indexOf(t); let j = i, jstep, trick;
      if (i & 1) { j -= ch.length; jstep = 1; trick = 0; } else { jstep = -1; trick = 1; }
      while (j !== 0) {
        j += jstep; t = at(ch, j); const p = at(en, j - trick) ^ trick;
        if (t >= nv) augmentBlossom(t, ep[p]);
        j += jstep; t = at(ch, j);
        if (t >= nv) augmentBlossom(t, ep[p ^ 1]);
        mate[ep[p]] = p ^ 1; mate[ep[p ^ 1]] = p;
      }
      bchilds[b] = ch.slice(i).concat(ch.slice(0, i)); bendps[b] = en.slice(i).concat(en.slice(0, i)); bbase[b] = bbase[bchilds[b][0]];
    }
    function augmentMatching(k) {
      for (const [s0, p0] of [[edges[k][0], 2 * k + 1], [edges[k][1], 2 * k]]) {
        let s = s0, p = p0;
        for (;;) {
          const bs = inb[s]; if (bs >= nv) augmentBlossom(bs, s);
          mate[s] = p;
          if (labelend[bs] === -1) break;
          const t = ep[labelend[bs]], bt = inb[t]; s = ep[labelend[bt]]; const j = ep[labelend[bt] ^ 1];
          if (bt >= nv) augmentBlossom(bt, j);
          mate[j] = labelend[bt]; p = labelend[bt] ^ 1;
        }
      }
    }
    for (let stage = 0; stage < nv; stage++) {
      label.fill(0); bestedge.fill(-1); for (let b = nv; b < 2 * nv; b++) bbest[b] = null; allow.fill(false); queue = [];
      for (let v = 0; v < nv; v++) if (mate[v] === -1 && label[inb[v]] === 0) assignLabel(v, 1, -1);
      let augmented = false;
      for (;;) {
        while (queue.length && !augmented) {
          const v = queue.pop();
          for (const p of nbr[v]) {
            const k = p >> 1, w = ep[p]; if (inb[v] === inb[w]) continue;
            let ks = 0;
            if (!allow[k]) { ks = slack(k); if (ks <= 0) allow[k] = true; }
            if (allow[k]) {
              if (label[inb[w]] === 0) assignLabel(w, 2, p ^ 1);
              else if (label[inb[w]] === 1) { const base = scanBlossom(v, w); if (base >= 0) addBlossom(base, k); else { augmentMatching(k); augmented = true; break; } }
              else if (label[w] === 0) { label[w] = 2; labelend[w] = p ^ 1; }
            } else if (label[inb[w]] === 1) { const b = inb[v]; if (bestedge[b] === -1 || ks < slack(bestedge[b])) bestedge[b] = k; }
            else if (label[w] === 0) { if (bestedge[w] === -1 || ks < slack(bestedge[w])) bestedge[w] = k; }
          }
        }
        if (augmented) break;
        let dtype = -1, delta = 0, dedge = -1, dblossom = -1;
        if (!maxCard) { dtype = 1; delta = Math.min(...dual.slice(0, nv)); }
        for (let v = 0; v < nv; v++) if (label[inb[v]] === 0 && bestedge[v] !== -1) { const d = slack(bestedge[v]); if (dtype === -1 || d < delta) { delta = d; dtype = 2; dedge = bestedge[v]; } }
        for (let b = 0; b < 2 * nv; b++) if (bparent[b] === -1 && label[b] === 1 && bestedge[b] !== -1) { const d = slack(bestedge[b]) / 2; if (dtype === -1 || d < delta) { delta = d; dtype = 3; dedge = bestedge[b]; } }
        for (let b = nv; b < 2 * nv; b++) if (bbase[b] >= 0 && bparent[b] === -1 && label[b] === 2 && (dtype === -1 || dual[b] < delta)) { delta = dual[b]; dtype = 4; dblossom = b; }
        if (dtype === -1) { dtype = 1; delta = Math.max(0, Math.min(...dual.slice(0, nv))); }
        for (let v = 0; v < nv; v++) { const l = label[inb[v]]; if (l === 1) dual[v] -= delta; else if (l === 2) dual[v] += delta; }
        for (let b = nv; b < 2 * nv; b++) if (bbase[b] >= 0 && bparent[b] === -1) { if (label[b] === 1) dual[b] += delta; else if (label[b] === 2) dual[b] -= delta; }
        if (dtype === 1) break;
        else if (dtype === 2) { allow[dedge] = true; let i = edges[dedge][0]; if (label[inb[i]] === 0) i = edges[dedge][1]; queue.push(i); }
        else if (dtype === 3) { allow[dedge] = true; queue.push(edges[dedge][0]); }
        else expandBlossom(dblossom, false);
      }
      if (!augmented) break;
      for (let b = nv; b < 2 * nv; b++) if (bparent[b] === -1 && bbase[b] >= 0 && label[b] === 1 && dual[b] === 0) expandBlossom(b, true);
    }
    for (let v = 0; v < nv; v++) if (mate[v] >= 0) mate[v] = ep[mate[v]];
    return mate;
  }

  /** n düğüm; cost(i,j): tam sayı maliyet veya Infinity/null (kenar yok). Dönüş: { cost, mate } (tam eşleşme yoksa null). Maliyetler negatif olmamalı. */
  function minCostPerfect(n, cost) {
    if (n % 2) return null;
    if (n === 0) return { cost: 0, mate: [] };
    const E = []; let mx = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const c = cost(i, j); if (c !== null && c !== Infinity && c !== undefined) { E.push([i, j, c]); if (c > mx) mx = c; } }
    const BIGW = mx + 1;
    const mate = maxWeightMatching(E.map(e => [e[0], e[1], BIGW - e[2]]), true);
    let total = 0;
    for (let i = 0; i < n; i++) { if (mate[i] === undefined || mate[i] < 0) return null; if (mate[i] > i) total += cost(i, mate[i]); }
    return { cost: total, mate };
  }

  const API = { maxWeightMatching, minCostPerfect };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Matching = API;
})(typeof window !== 'undefined' ? window : globalThis);
