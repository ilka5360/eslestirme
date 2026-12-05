/* Eşitlik bozma parametreleri (Swiss-Manager "Parametre değiştir"): varsayılanlar önceki davranışla aynı, parametreler sonucu değiştirir */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx'))));
const c = T.toCategory(M, px).cat;
const ORDER = ['directfide', 'buchc1', 'sb', 'aob', 'wins'];
const run = (tbParams, unp) => {
  const st = Object.assign({}, c.settings, { tbParams }); if (unp) st.tbUnplayed = unp;
  return E.computeStandings({ players: c.players, rounds: c.rounds, settings: st, system: c.system }, { order: ORDER });
};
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
done('test_tbparams');
