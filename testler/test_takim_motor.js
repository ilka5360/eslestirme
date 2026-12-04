'use strict';
const assert = require('assert');
const E = require('../js/teamengine.js');
const fx = require('./fix_takim_sm6tur.json');

// --- tur planı (yönerge 8.2)
assert.deepStrictEqual([2, 3, 4].map(n => E.plan(n).rounds), [2, 4, 6]);
assert.strictEqual(E.plan(4).type, 'cift-berger'); assert.strictEqual(E.plan(6).type, 'berger');
assert.deepStrictEqual([5, 6, 7, 8].map(n => E.plan(n).rounds), [5, 5, 7, 7]);
assert.deepStrictEqual([9, 16, 17, 64, 65].map(n => E.plan(n).rounds), [5, 5, 6, 6, 7]);

// --- Berger: FIDE tablosu (14 takım) ve tam devre
{
  const T = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, tpn: i + 1 }));
  const fmt = (r) => E.pairBerger(T, r).pairings.map(p => p.w + '-' + p.b).join(' ');
  assert.strictEqual(fmt(1), '1-14 2-13 3-12 4-11 5-10 6-9 7-8');
  assert.strictEqual(fmt(2), '14-8 9-7 10-6 11-5 12-4 13-3 1-2');
  assert.strictEqual(fmt(3), '2-14 3-1 4-13 5-12 6-11 7-10 8-9');
  for (const n of [5, 6, 7, 8]) {
    const TT = Array.from({ length: n }, (_, i) => ({ id: i + 1, tpn: i + 1 })), seen = new Set(); let byes = new Set();
    for (let r = 1; r <= (n % 2 ? n : n - 1); r++) { const o = E.pairBerger(TT, r); if (o.bye) byes.add(o.bye);
      const inRound = new Set(); o.pairings.forEach(p => { const k = Math.min(p.w, p.b) + '-' + Math.max(p.w, p.b); assert(!seen.has(k), 'tekrar'); seen.add(k); inRound.add(p.w); inRound.add(p.b); });
      assert.strictEqual(inRound.size + (o.bye ? 1 : 0), n); }
    assert.strictEqual(seen.size, n * (n - 1) / 2); if (n % 2) assert.strictEqual(byes.size, n);
  }
  const T4 = T.slice(0, 4), r4 = E.pairBerger(T4, 4, true).pairings, r1 = E.pairBerger(T4, 1, true).pairings;   // çift devre: renkler ters
  assert.deepStrictEqual(E.pairBerger(T4, 4, true).pairings, E.pairBerger(T4, 1, true).pairings.map(p => ({ w: p.b, b: p.w })));
}

// --- SM'nin oynanmış 6 turu: 1. tur ve bye birebir; sonraki turlarda uyum oranı geriye düşmesin
for (const [mode, min] of [['fide', 45], ['sm', 45]]) {
  const teams = Array.from({ length: fx.n }, (_, i) => ({ id: i + 1, tpn: i + 1 })); let same = 0;
  fx.rounds.forEach((R, ri) => {
    const act = new Set(); R.pairings.forEach(p => { act.add(p.w); act.add(p.b); }); R.byes.forEach(t => act.add(t));
    const out = E.pairSwiss(teams.filter(t => act.has(t.id)), fx.rounds.slice(0, ri), { mode, totalRounds: 6 });
    const k = (p) => Math.min(p.w, p.b) + '-' + Math.max(p.w, p.b), sm = new Map(R.pairings.map(p => [k(p), p]));
    let ok = 0; out.pairings.forEach(p => { const q = sm.get(k(p)); if (q) { ok++; assert.strictEqual(q.w, p.w, 'renk ' + k(p)); } });   // aynı eşleşmede renk de aynı
    if (ri === 0 || (ri === 1 && mode === 'sm')) assert.strictEqual(ok, R.pairings.length, (ri + 1) + '. tur birebir');
    assert.strictEqual(out.bye || null, R.byes[0] || null, 'bye tur ' + (ri + 1)); same += ok;
  });
  assert(same >= min, mode + ' uyum ' + same + ' < ' + min);
}

// --- Benzetim: rastgele sonuçlarla tüm turlar; tekrar yok, tek bye, herkes eşleşir
function sim(n, rounds, mode, seed) {
  let x = seed; const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const teams = Array.from({ length: n }, (_, i) => ({ id: i + 1, tpn: i + 1 })), hist = [], meet = new Set(), byes = new Set();
  for (let r = 0; r < rounds; r++) {
    const o = E.pairSwiss(teams, hist, { mode, totalRounds: rounds }), seen = new Set();
    o.pairings.forEach(p => { const k = Math.min(p.w, p.b) + '-' + Math.max(p.w, p.b); assert(!meet.has(k), `tekrar ${k} tur ${r + 1}`); meet.add(k); seen.add(p.w); seen.add(p.b); });
    if (o.bye) { assert(!byes.has(o.bye), 'ikinci bye'); byes.add(o.bye); seen.add(o.bye); }
    assert.strictEqual(seen.size, n, 'herkes eşleşmeli');
    hist.push({ pairings: o.pairings.map(p => { const g = Math.floor(rnd() * 5); return { w: p.w, b: p.b, gw: g, gb: 4 - g }; }), byes: o.bye ? [o.bye] : [] });
  }
}
for (const mode of ['fide', 'sm']) { for (let s = 1; s <= 4; s++) { sim(18, 6, mode, s); sim(13, 5, mode, s + 10); sim(9, 5, mode, s + 20); sim(40, 6, mode, s + 30); } }
console.log('takım motoru testi tamam');
// --- SM final sıralaması (6 tur, masa sonuçlarıyla): MP, Res., MPSum, BT ve sıra 18/18 birebir
{
  const ids = Array.from({ length: fx.n }, (_, i) => i + 1), tpn = {}; ids.forEach(t => { tpn[t] = t; });
  const rk = E.rank(ids, fx.rounds, tpn);
  assert.deepStrictEqual(rk.map(x => x.id), fx.final.map(x => x.id), 'sıralama');
  fx.final.forEach((f, i) => { const x = rk[i];
    assert.deepStrictEqual([x.mp, x.res, x.mpsum, Math.round(x.bt), x.n], [f.mp, f.res, f.mpsum, f.bt, f.n], 'takım ' + f.id); });
  // 2 tur sonrası ara sıralama da tutmalı (MPSum'da oynanmamış tur yok)
  const r2 = E.rank(ids, fx.rounds.slice(0, 2), tpn); assert.deepStrictEqual(r2.slice(0, 3).map(x => x.id), [8, 2, 1]); assert.strictEqual(Math.round(r2[0].bt), 647);
}
console.log('SM final sıralaması tamam');

// BC / TBR / BBE (FIDE C.07 md.12) ve Rtg-Ø alt sınırı
{
  const E2 = require('../js/teamengine.js'), Tm2 = require('../js/team.js');
  // A takımı B'yi 3-1 yener: masa puanları (A, B) = [1,0],[1,0],[0,1],[1,0]; C-D: 2-2 = [1,0],[0,1],[1,0],[0,1]
  const rounds = [{ pairings: [{ w: 'A', b: 'B', gw: 3, gb: 1, bd: [[1, 0], [1, 0], [0, 1], [1, 0]] }, { w: 'C', b: 'D', gw: 2, gb: 2, bd: [[1, 0], [0, 1], [1, 0], [0, 1]] }], byes: [] }];
  const tb = E2.tieBreaks(['A', 'B', 'C', 'D'], rounds, {});
  assert.deepStrictEqual(tb.A.tbr, [1, 1, 0, 1]); assert.deepStrictEqual(tb.B.tbr, [0, 0, 1, 0]);
  assert.strictEqual(tb.A.bc, 1 + 2 + 4); assert.strictEqual(tb.B.bc, 3);
  assert.deepStrictEqual(tb.A.bbe, [2, 2, 1]); assert.deepStrictEqual(tb.C.bbe, [2, 1, 1]); assert.deepStrictEqual(tb.D.tbr, [0, 1, 0, 1]);
  // C ve D eşit MP/GP: TBR C'yi (1. masa), BC de C'yi (daha düşük) öne alır
  const tpn = { A: 1, B: 2, C: 3, D: 4 };
  assert.deepStrictEqual(E2.rank(['A', 'B', 'C', 'D'], rounds, tpn, { order: ['tbr'] }).map(x => x.id), ['A', 'C', 'D', 'B']);
  assert.deepStrictEqual(E2.rank(['C', 'D'], rounds, { C: 2, D: 1 }, { order: ['bc'] }).map(x => x.id), ['C', 'D']);   // C: 1+3=4, D: 2+4=6 → C öne (düşük iyi), kura TPN D'yi öne alırdı
  assert.deepStrictEqual(E2.rank(['C', 'D'], rounds, { C: 2, D: 1 }, { order: ['bbe'] }).map(x => x.id), ['C', 'D']);
  // bye: her masa 1 puan
  const tb2 = E2.tieBreaks(['A', 'B', 'C'], [{ pairings: [{ w: 'A', b: 'B', gw: 2, gb: 2, bd: [[1, 0], [0, 1], [1, 0], [0, 1]] }], byes: ['C'] }], {}); assert.deepStrictEqual(tb2.C.tbr, [1, 1, 1, 1]); assert.strictEqual(tb2.C.bc, 10);
  // Rtg-Ø alt sınırı
  const team = { players: [{ ukd: 1500 }, { ukd: 0 }, { ukd: 0 }, { ukd: 0 }] };
  assert.strictEqual(Tm2.strength(team), Math.round((1500 + 3000) / 4)); assert.strictEqual(Tm2.strength(team, 800), Math.round((1500 + 2400) / 4)); assert.strictEqual(Tm2.strength(team, 0), 375);
  assert.strictEqual(Tm2.tbFmt('tbr', { tbr: [1, 0.5, 0, 1] }), '1 / 0,5 / 0 / 1');
  console.log('BC/TBR/BBE ve Rtg-Ø testleri tamam');
}

// +/=/- sayıları ve SM numaraları
{
  const E3 = require('../js/teamengine.js'), Tm3 = require('../js/team.js'), ids = Array.from({ length: fx.n }, (_, i) => i + 1), tpn = {}; ids.forEach(i => { tpn[i] = i; });
  E3.rank(ids, fx.rounds, tpn, {}).forEach(x => { assert.strictEqual(x.wins + x.draws + x.losses, x.n, 'takım ' + x.id); const nb = fx.rounds.reduce((c, r) => c + (r.byes || []).filter(id => id === x.id).length, 0); assert.strictEqual(x.wins * 2 + x.draws + nb, x.mp, 'takım ' + x.id); });   // bye'nin 1 MP'si +/=/- içinde sayılmaz
  assert.deepStrictEqual([Tm3.TB_NO.mp, Tm3.TB_NO.gp, Tm3.TB_NO.res, Tm3.TB_NO.bt, Tm3.TB_NO.bc, Tm3.TB_NO.tbr, Tm3.TB_NO.bbe], [13, 1, 14, 15, 78, 89, 90]);
  ['res', 'bt', 'gp', 'bc', 'tbr', 'bbe'].forEach(k => assert(new RegExp('\\[' + Tm3.TB_NO[k] + '\\]').test(Tm3.TB_LABEL[k]), k));
  console.log('+/=/- ve SM numara testleri tamam');
}

// SM 3. tur: renk geçmişi eşitse başlangıç sırası küçük takım beyaz alır (Yıldızlar genel önkayıt, 13 gelmedi)
{
  const mk = (a) => ({ pairings: a.map(([w, b, gw, gb]) => ({ w, b, gw, gb, ff: false })), byes: [], absent: [] });
  const hist = [mk([[1,8,4,0],[9,2,2,2],[3,10,4,0],[11,4,0.5,3.5],[5,12,2,2],[13,6,0,4],[7,14,4,0]]), mk([[4,1,1,3],[6,3,0,4],[2,7,2,2],[12,9,2,2],[8,5,1,3],[10,13,4,0],[14,11,2,2]])];
  const T = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, tpn: i + 1 })).filter(t => t.id !== 13);
  const r = E.pairSwiss(T, hist, { mode: 'sm', byeMP: 1, byeGP: 2, initialWhite: true, totalRounds: 5 });
  assert.strictEqual(r.pairings.map(p => p.w + '-' + p.b).join(' '), '1-3 5-7 6-2 9-4 11-10 14-12');
  assert.strictEqual(r.bye, 8);
  console.log('SM 3. tur renk testi tamam');
}

// Res. (aralarındaki maç) yalnız önceki ölçütlerde eşit kalan takımlar arasında uygulanır (SM final ayarı: MP, MPSum, Pts., Res.)
{
  const fk = require('./fix_takim_tf_gencler_kizlar.json'), nm = fk.teams.map(t => t.name || t);
  const id = (s) => nm.findIndex(n => n.startsWith(s)) + 1, ids = Array.from({ length: fk.n }, (_, i) => i + 1), tp = {}; ids.forEach(i => { tp[i] = i; });
  const rk = E.rank(ids, fk.rounds, tp, { order: ['mpsum', 'gp', 'res'] }), pos = (i) => rk.findIndex(x => x.id === i) + 1;
  assert(pos(id('HAYME')) < pos(id('CAĞALOĞLU')), 'Hayme (aralarındaki maçı kazandı) Cağaloğlu’nun önünde olmalı');
  assert.strictEqual(rk.find(x => x.id === id('HAYME')).res, 2);
  const fy = require('./fix_takim_tf_yildizlar_genel.json'), i2 = Array.from({ length: fy.n }, (_, i) => i + 1), t2 = {}; i2.forEach(i => { t2[i] = i; });
  E.rank(i2, fy.rounds, t2, { order: ['mpsum', 'gp', 'res'] }).forEach(x => { if (x.rank === 1 || x.rank > 1) assert(x.res >= 0); });
  console.log('Res kademeli sıralama testi tamam');
}

// SM'in 7 gerçek takım turnuvasında (6 TUMX paketi + Küçükler Genel 18) eşleşme uyumu: bireysel Dutch motoru uyarlaması
{
  const sets = ['yildizlar_genel', 'yildizlar_kizlar', 'gencler_genel', 'gencler_kizlar', 'kucukler_genel', 'kucukler_kizlar'].map(k => require('./fix_takim_tf_' + k + '.json'));
  let tot = 0, all = 0;
  sets.forEach(f => {
    const teams = Array.from({ length: f.n }, (_, i) => ({ id: i + 1, tpn: i + 1 }));
    f.rounds.forEach((R, ri) => {
      const act = new Set(); R.pairings.forEach(p => { act.add(p.w); act.add(p.b); }); (R.byes || []).forEach(t => act.add(t));
      const init = f.rounds[0].pairings.some(p => p.w === 1);
      const out = E.pairSwiss(teams.filter(t => act.has(t.id)), f.rounds.slice(0, ri), { mode: 'sm', totalRounds: f.rounds.length, initialWhite: init });
      const k = (p) => Math.min(p.w, p.b) + '-' + Math.max(p.w, p.b), ref = new Set(R.pairings.map(k));
      tot += out.pairings.filter(p => ref.has(k(p))).length; all += R.pairings.length;
    });
  });
  assert(tot >= 0.95 * all, 'SM uyumu ' + tot + '/' + all);
  console.log('SM 6 turnuva eşleşme uyumu ' + tot + '/' + all);
}
