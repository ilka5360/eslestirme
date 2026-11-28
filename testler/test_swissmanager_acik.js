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
done('test_swissmanager_acik');
