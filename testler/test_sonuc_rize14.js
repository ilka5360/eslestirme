/* Rize 14 YAŞ turnuvası: "Sonuçlar" sekmesinin dayandığı değerler SM'in Tur 6 sonuç listesiyle aynı (Rating-Ø 1183, tur başı puanlar, masa sırası) */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
const c = T.toCategory(M, T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_14yas_rize.TUNx'))))).cat;
const noOf = new Map(c.players.map(p => [p.id, p.no]));
const hf = (v) => { const w = Math.floor(v + 1e-9); return Math.abs(v - w) > 0.25 ? (w ? String(w) : '') + '½' : String(w); };
t('Rating-Ø 1183', () => { const r = c.players.map(p => E.startRating(p)).filter(x => x > 0); assert.equal(Math.round(r.reduce((a, b) => a + b, 0) / r.length), 1183); });
t('6. tur masa listesi: B.No, tur başı puanlar ve sonuç SM ile aynı', () => {
  const hist = E.buildHistory(M.stateOf(c), 5);
  const got = c.rounds[5].pairings.map(p => [p.board, noOf.get(p.w), hf(E.totalPoints(hist.get(p.w))), p.result, hf(E.totalPoints(hist.get(p.b))), noOf.get(p.b)].join(' '));
  assert.deepEqual(got, ['1 4 4½ 1/2 4 2', '2 8 4 0-1 4 6', '3 1 3 0-1 3½ 5', '4 3 3 1-0 3 13', '5 15 3 1-0 3 10', '6 11 2½ 1-0 2 7', '7 21 2½ 1-0 2 18', '8 14 2 1-0 2 22', '9 9 2 1-0 1½ 16', '10 20 1 0-1 1½ 12', '11 19 1 1-0 0 17']);
});
done('test_sonuc_rize14');
