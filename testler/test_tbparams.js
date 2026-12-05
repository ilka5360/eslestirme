/* Eşitlik bozma parametreleri (Swiss-Manager "Parametre değiştir"): varsayılanlar önceki davranışla aynı, parametreler sonucu değiştirir */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx'))));
const c = T.toCategory(M, px).cat;
const ORDER = ['directfide', 'buchc1', 'sb', 'aob', 'wins'];
const run = (tbParams, unp) => {
  const st = Object.assign({}, c.settings, { tbParams }); if (unp) st.tbUnplayed = unp;
  return E.computeStandings({ players: c.players, rounds: c.rounds, settings: st, system: c.system }, { order: ORDER.concat(Object.keys(tbParams || {}).filter(k => !ORDER.includes(k))) });   // parametreli ölçüt sıralamada kullanılıyor sayılır
};
const legacyFull = null;
const byNo = (rows, k) => new Map(rows.map(r => [r.p.no, r.tb[k]]));
const legacy = run(undefined);
t('yeni kategori varsayılan parametrelerle gelir (DE /P, Buchholz 0/1, SB 0/0, WIN)', () => {
  const d = c.settings.tbParams; assert.ok(d);
  assert.deepEqual(d.buchc1, { best: 0, worst: 1, forfP: false, fore: false }); assert.deepEqual(d.sb, { best: 0, worst: 0, forfP: false });
  assert.equal(d.wins.variant, 'WIN'); assert.equal(d.wins.forfWin, true); assert.equal(d.directfide.forfP, true); assert.equal(d.aob.fore, false);
});
t('varsayılan parametreler önceki sonuçları değiştirmez (Bh-1, SB, AOB, WIN, sıra)', () => {
  const def = run(E.defaultTbParams());
  for (const k of ['buchc1', 'sb', 'aob', 'wins']) assert.deepEqual([...byNo(def, k)], [...byNo(legacy, k)], k);
  assert.deepEqual(def.map(r => r.p.no), legacy.map(r => r.p.no));
});
t('Buchholz: en kötü 0 = tam Buchholz, en kötü 2 < en kötü 1, en iyi de çıkarılırsa küçülür', () => {
  const P = (best, worst) => run({ buchc1: { best, worst } });
  const full = P(0, 0), c1 = P(0, 1), c2 = P(0, 2), b1 = P(1, 1);
  for (const r of full) { const n = r.p.no; assert.equal(r.tb.buchc1, r.tb.buch); assert.ok(c1.find(x => x.p.no === n).tb.buchc1 <= r.tb.buchc1); assert.ok(c2.find(x => x.p.no === n).tb.buchc1 <= c1.find(x => x.p.no === n).tb.buchc1); assert.ok(b1.find(x => x.p.no === n).tb.buchc1 <= c1.find(x => x.p.no === n).tb.buchc1); }
});
t('SB: en iyi/en kötü çarpım çıkarılınca değer azalır (sonuçlar ≥ 0)', () => {
  const s0 = run({ sb: { best: 0, worst: 0 } }), s1 = run({ sb: { best: 1, worst: 0 } }), s2 = run({ sb: { best: 0, worst: 1 } });
  for (const r of s0) { const n = r.p.no; assert.equal(r.tb.sb, legacy.find(x => x.p.no === n).tb.sb); assert.ok(s1.find(x => x.p.no === n).tb.sb <= r.tb.sb + 1e-9); assert.ok(s2.find(x => x.p.no === n).tb.sb <= r.tb.sb + 1e-9); }
});
t('WIN/WON/BWG/BPG varyantları', () => {
  const W = (variant, forfWin) => run({ wins: { variant, forfWin: forfWin !== false } });
  const win = W('WIN'), won = W('WON'), bwg = W('BWG'), bpg = W('BPG');
  for (const r of win) { const n = r.p.no; assert.ok(won.find(x => x.p.no === n).tb.wins <= r.tb.wins); assert.ok(bwg.find(x => x.p.no === n).tb.wins <= won.find(x => x.p.no === n).tb.wins); assert.equal(bpg.find(x => x.p.no === n).tb.wins, r.tb.bpg); }
});
t('AOB /F: rakiplerin Fore Buchholz ortalaması', () => {
  const f = run({ aob: { fore: true } });
  for (const r of f) { const pl = r.hist.filter(x => x.played); const exp = pl.length ? pl.reduce((s, x) => s + f.find(y => y.p.id === x.opp).tb.fb, 0) / pl.length : 0; assert.ok(Math.abs(r.tb.aob - exp) < 1e-9); }
});
t('Bh /F kullanılınca Fore Buchholz alttan −1 (fbc1) ile aynı', () => {
  const f = run({ buchc1: { best: 0, worst: 1, fore: true } });
  for (const r of f) assert.ok(Math.abs(r.tb.buchc1 - r.tb.fbc1) < 1e-9);
});
t('etiket ve eski kayıt: parametresiz kayıt etiket üretmez, model eski kayda parametre eklemez', () => {
  assert.equal(E.tbParamLabel('buchc1', { best: 0, worst: 1 }), '(0,1)'); assert.equal(E.tbParamLabel('wins', { variant: 'WIN', forfWin: true }), '(WIN,P)'); assert.equal(E.tbParamLabel('directfide', { forfP: true }), '(P)');
  assert.equal(E.tbParamsOf({}, 'buchc1'), null);
  const tn = M.newTournament({ name: 'T' }), old = JSON.parse(JSON.stringify(M.newCategory('X'))); delete old.settings.tbParams; tn.cats.push(old);
  const db = M.migrate({ schema: M.SCHEMA, tournaments: { [tn.id]: tn }, teams: {} });
  assert.equal(db.tournaments[tn.id].cats[0].settings.tbParams, undefined);
  const nw = M.newCategory('Y'); tn.cats = [JSON.parse(JSON.stringify(nw))];
  assert.ok(M.migrate({ schema: M.SCHEMA, tournaments: { [tn.id]: tn }, teams: {} }).tournaments[tn.id].cats[0].settings.tbParams);
});

/* ---- SM listesindeki diğer ölçütlerin parametreleri (v143) ---- */
t('Eşitlik bozma listesi Swiss-Manager ile aynı 19 madde ve sıra', () => {
  assert.equal(E.TB_LIST.length, 19);
  assert.deepEqual(E.TB_LIST.map(k => +/\[(\d+)\]/.exec(E.TB_DEFS[k].name)[1]), [1, 5, 23, 44, 54, 60, 61, 65, 68, 76, 77, 79, 80, 81, 84, 85, 86, 87, 88]);
});
t('Matchpoints: 3-1-0-0 varsayılan; parametreyle değişir; hükmen yenilgi ayrı puan', () => {
  const d = run({ mp: { win: 3, draw: 1, loss: 0, forfLoss: 0 } }), e = run({ mp: { win: 2, draw: 1, loss: 0, forfLoss: 0 } });
  for (const r of d) { const n = r.p.no, H = r.hist.filter(x => x.kind === 'game' || x.kind === 'fwin'); const w = H.filter(x => x.pts === 1).length, dr = H.filter(x => x.pts === 0.5).length; assert.equal(r.tb.mp, 3 * w + dr); assert.equal(e.find(x => x.p.no === n).tb.mp, 2 * w + dr); }
});
t('Siyah/beyaz masa puanları 3-4 / 1-1 / 0', () => {
  for (const r of run({ mpbw: { winW: 3, winB: 4, drawW: 1, drawB: 1, loss: 0 } })) { const G = r.hist.filter(x => x.played); const exp = G.reduce((a, x) => a + (x.pts === 1 ? (x.color === 'B' ? 4 : 3) : x.pts === 0.5 ? 1 : 0), 0); assert.equal(r.tb.mpbw, exp); }
});
t('[86] Progressive Score: en kötü 0 = kademeli toplam, 1 ve 2 ilk turları çıkarır', () => {
  const a = run({ prog: { worst: 0 } }), b = run({ prog: { worst: 1 } }), c2 = run({ prog: { worst: 2 } });
  for (const r of a) { const n = r.p.no; assert.equal(r.tb.prog, legacy.find(x => x.p.no === n).tb.prog); assert.ok(b.find(x => x.p.no === n).tb.prog <= r.tb.prog); assert.ok(c2.find(x => x.p.no === n).tb.prog <= b.find(x => x.p.no === n).tb.prog); assert.equal(b.find(x => x.p.no === n).tb.prog, r.tb.prog - r.hist[0].pts); }
});
t('Koya yüzdelik sınır: 50 eski hesapla aynı, daha yüksek sınır değeri azaltır', () => {
  const a = run({ koya: { pct: 50 } }), hi = run({ koya: { pct: 90 } });
  for (const r of a) { assert.ok(Math.abs(r.tb.koya - legacy.find(x => x.p.no === r.p.no).tb.koya) < 1e-9); assert.ok(hi.find(x => x.p.no === r.p.no).tb.koya <= r.tb.koya + 1e-9); }
});
t('ARO: en iyi/en kötü rating çıkarma ve en düşük rating (1400) ile sayı üretir', () => {
  const a = run({ avgr: { best: 0, worst: 0, minRating: 1400 } }), b = run({ avgr: { best: 1, worst: 1, minRating: 1400 } });
  for (const r of a) { assert.ok(Number.isFinite(r.tb.avgr)); assert.ok(Number.isFinite(b.find(x => x.p.no === r.p.no).tb.avgr)); }
});
t('[88]: TPR / APRO / MTP / APPO türü seçilebilir; [60] ve [54] parametreyle sayı üretir', () => {
  const T0 = run({ tpr: { type: 'TPR', minRating: 1400 } }), M0 = run({ tpr: { type: 'MTP', minRating: 1400 } });
  for (const r of T0) { assert.ok(Number.isFinite(r.tb.tpr)); assert.ok(Number.isFinite(M0.find(x => x.p.no === r.p.no).tb.tpr)); }
  for (const ty of ['APRO', 'APPO']) for (const r of run({ tpr: { type: ty, minRating: 1400 } })) assert.ok(Number.isFinite(r.tb.tpr), ty);
  for (const mode of [1, 2, 3]) for (const r of run({ perf: { mode, def: 1400, limit400: true } })) assert.ok(Number.isFinite(r.tb.perf), 'perf' + mode);
  for (const r of run({ rrp: { minRating: 1400 } })) assert.ok(Number.isFinite(r.tb.rrp));
});
t('eski “FIDE sanal rakip (eski)” seçeneği: kayıt FIDE 2026’ya taşınır', () => {
  const tn = M.newTournament({ name: 'T' }), k = M.newCategory('X'); k.settings.tbUnplayed = 'fide'; tn.cats.push(JSON.parse(JSON.stringify(k)));
  assert.equal(M.migrate({ schema: M.SCHEMA, tournaments: { [tn.id]: tn }, teams: {} }).tournaments[tn.id].cats[0].settings.tbUnplayed, 'fide2026');
});
done('test_tbparams');
