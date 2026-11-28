/* Swiss-Manager (acik_baslangic.TUNx) ile birebir karşılaştırma: 25 sporcu, 6 tur. Her turda motor, Swiss-Manager'ın önceki tur sonuçlarını görerek eşleştirir; masalar ve renkler aynı olmalı. */
const { assert, t, done, M } = require('./_h');
const fx = require('./fix_acik_baslangic.json');
const E = require('../engine.js');
const c = M.newCategory('AÇIK');
M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
M.setSystem(c, 'swiss'); M.setRounds(c, 6); M.startCategory(c);
const byNo = new Map(c.players.map(p => [p.no, p.id])), noOf = new Map(c.players.map(p => [p.id, p.no]));
t('başlangıç sırası Swiss-Manager dosyasıyla aynı', () => { assert.deepEqual(c.players.slice().sort((a, b) => a.no - b.no).map(p => p.surname + ' ' + p.firstname), fx.players.map(x => x[0] + ' ' + x[1])); });
fx.rounds.forEach((sm, i) => {
  const r = i + 1;
  c.skipNext = {}; sm.byes.filter(b => b.type === 'zero').forEach(b => { c.skipNext[byNo.get(b.n)] = 'zero'; });
  M.pairRound(c, r); const rd = c.rounds[i];
  t(`${r}. tur: masalar, renkler ve bye Swiss-Manager ile aynı`, () => {
    const ours = rd.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' ');
    const theirs = sm.g.map(p => p.w + '-' + p.b).sort().join(' ');
    assert.equal(ours, theirs);
    assert.deepEqual(rd.byes.map(b => noOf.get(b.p) + b.type[0]).sort(), sm.byes.map(b => b.n + b.type[0]).sort());
  });
  rd.pairings = sm.g.map(p => ({ w: byNo.get(p.w), b: byNo.get(p.b), result: p.res }));
  rd.byes = sm.byes.map(b => ({ p: byNo.get(b.n), type: b.type }));
});

/* Final sıralama + eşitlik bozma değerleri Swiss-Manager ekranıyla aynı (B.No: [sıra, BH-C1, SB, AOB]).
   #9'un 2. turdaki 0 puanlı "tur atlama" kaydı, rakiplerinin Buchholz'una ½ eklememeli. */
const SMS = { 3: [1, 18.5, 15.75, 20.08], 11: [2, 18.5, 13.5, 19.42], 6: [3, 17.5, 14.25, 19.83], 8: [4, 16.5, 13.75, 18.58], 1: [5, 16.5, 13.25, 20.67], 10: [6, 21.5, 15, 19.5], 2: [7, 14.5, 10, 19],
  5: [8, 19, 10, 19.25], 12: [9, 18.5, 8.25, 18.92], 17: [10, 17.5, 8.25, 19.58], 4: [11, 16.5, 10.25, 19], 9: [12, 17, 8, 18.5], 16: [13, 17, 7, 17.58], 15: [14, 17, 6, 17.08], 20: [15, 16, 7.5, 18.17],
  7: [16, 19, 8.25, 17.92], 13: [17, 18.5, 6.25, 17.67], 14: [18, 17, 5.75, 16.92], 18: [19, 16, 4.25, 18.25], 19: [20, 13.5, 4.75, 19.2], 21: [21, 14.5, 5, 18.17], 22: [22, 14, 4, 18], 25: [23, 13, 3, 18.4], 24: [24, 16.5, 1, 17.5], 23: [25, 14.5, 1, 16.6] };
const rows = E.computeStandings(M.stateOf(c), { order: ['directfide', 'buchc1', 'sb', 'aob', 'wins'] });
t('25 sporcu: final sıra, BH-C1, SB ve AOB Swiss-Manager ile aynı', () => {
  assert.equal(rows.length, 25);
  rows.forEach(r => { const n = noOf.get(r.p.id), x = SMS[n];
    assert.equal(r.rank, x[0], `#${n} sıra`); assert.equal(r.tb.buchc1, x[1], `#${n} BH-C1`); assert.equal(r.tb.sb, x[2], `#${n} SB`);
    assert.ok(Math.abs(r.tb.aob - x[3]) < 0.006, `#${n} AOB ${r.tb.aob} != ${x[3]}`); });
});
done('test_swissmanager_acik');
