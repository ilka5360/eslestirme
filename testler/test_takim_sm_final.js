/* 6 gerçek Swiss-Manager takım turnuvası (Okul Sporları 2023-24, 128 takım): SM "Final sıralaması" (xlsx) ile karşılaştırma.
 * SM dosyalarındaki sıra: [13] MP → [56] MPSum → [1] Pts → [14] Res. Sıra, +/=/-, MP, MPSum, Pts, Res birebir olmalı.
 * Gençler Genel 6. turdaki iki maç tam hükmendir (fixture'da ff: true), Gençler Kızlar'da 3 bye ve 1 gelmeyen takım vardır. */
const assert = require('assert');
const E = require('../js/teamengine.js'), SM = require('./fix_takim_tf_sm_final.json');
const num = (s) => { s = String(s).trim().replace('½', '.5').replace(',', '.'); if (s.startsWith('.')) s = '0' + s; return +s || 0; };
let n = 0;
for (const k of Object.keys(SM)) {
  const fx = require('./fix_takim_tf_' + k + '.json'), ids = fx.teams.map((_, i) => i + 1), tpn = {}; ids.forEach(i => { tpn[i] = i; });
  const rk = E.rank(ids, fx.rounds, tpn, { byeMP: 1, byeGP: 2, order: ['mpsum', 'gp', 'res'] });
  assert.deepStrictEqual(rk.map(x => fx.teams[x.id - 1].trim()), SM[k].map(r => r.name.trim()), k + ' sıra');
  rk.forEach((x, i) => { const r = SM[k][i];
    assert.deepStrictEqual([x.wins, x.draws, x.losses, x.mp, x.mpsum, x.gp, x.res], [r.w, r.d, r.l, num(r.mp), num(r.mpsum), num(r.pts), num(r.res)], k + ' ' + r.name); n++; });
}
assert.strictEqual(n, 128);
console.log('takım SM final karşılaştırması: 128/128 takım birebir');
