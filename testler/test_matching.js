/* js/matching.js (Edmonds blossom, en düşük maliyetli tam eşleşme) — kaba kuvvet bit-maske DP ile karşılaştırma */
const { assert, t, done } = require('./_h');
const Mt = require('../js/matching.js');
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function brute(n, W) { // W[i][j] null: kenar yok
  const memo = new Map();
  const f = (mask) => { if (mask === (1 << n) - 1) return 0; if (memo.has(mask)) return memo.get(mask);
    let i = 0; while (mask & (1 << i)) i++; let best = Infinity;
    for (let j = i + 1; j < n; j++) if (!(mask & (1 << j)) && W[i][j] !== null) { const r = f(mask | (1 << i) | (1 << j)); if (W[i][j] + r < best) best = W[i][j] + r; }
    memo.set(mask, best); return best; };
  return f(0);
}
function rand(n, dens, maxc) { const W = Array.from({ length: n }, () => new Array(n).fill(null)); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (rnd() < dens) { W[i][j] = W[j][i] = Math.floor(rnd() * (maxc + 1)); } return W; }
t('rastgele çizgeler (n=2..16, farklı yoğunluk/maliyet): maliyet ve tam eşleşmenin varlığı kaba kuvvetle aynı', () => {
  let cnt = 0, perfect = 0;
  for (let it = 0; it < 1500; it++) {
    const n = 2 * (1 + Math.floor(rnd() * 8)), dens = [0.25, 0.4, 0.6, 0.9][it % 4], maxc = [1, 2, 5, 100][(it >> 2) % 4];
    const W = rand(n, dens, maxc), want = brute(n, W), got = Mt.minCostPerfect(n, (i, j) => W[i][j]);
    cnt++;
    if (want === Infinity) assert.equal(got, null, 'olmayan eşleşme bulundu, n=' + n);
    else { perfect++; assert.ok(got, 'tam eşleşme bulunamadı, n=' + n); assert.equal(got.cost, want, 'maliyet farklı, n=' + n);
      const seen = new Set(); got.mate.forEach((m, i) => { assert.equal(got.mate[m], i); assert.ok(W[i][m] !== null); seen.add(i); }); assert.equal(seen.size, n); }
  }
  assert.ok(perfect > 500, 'yeterli sayıda tam eşleşmeli örnek yok: ' + perfect);
});
t('büyük çizge (n=60): tam eşleşme geçerli ve bit-maske olmadan tutarlı (iki yönlü simetri)', () => {
  const W = rand(60, 0.5, 3), r = Mt.minCostPerfect(60, (i, j) => W[i][j]);
  assert.ok(r); let s = 0; r.mate.forEach((m, i) => { assert.equal(r.mate[m], i); if (m > i) s += W[i][m]; }); assert.equal(s, r.cost);
});
t('hız: n=60 yoğun çizge 1 saniyenin altında', () => { const W = rand(60, 0.8, 3), t0 = Date.now(); Mt.minCostPerfect(60, (i, j) => W[i][j]); assert.ok(Date.now() - t0 < 1000, (Date.now() - t0) + ' ms'); });
done('test_matching');
