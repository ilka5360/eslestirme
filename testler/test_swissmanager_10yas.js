/* Swiss-Manager (10yas_baslangic.TUNx) ile karşılaştırma: 52 sporcu, 6 tur, hükmen yenik (kod 5 = '-+'), çekilen/gelmeyen sporcular, bye. */
const { assert, t, done, M } = require('./_h');
const fx = require('./fix_10yas_baslangic.json');
const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+' };
const sm = fx.rounds.map(r => { const g = [], byes = []; r.forEach(([w, b, x]) => { if (b === 65535) byes.push({ n: w, type: 'bye' }); else if (b === 65534) byes.push({ n: w, type: 'zero' }); else g.push({ w, b, res: RES[x] }); }); return { g, byes }; });
const c = M.newCategory('10 YAŞ'); c.settings.pairMode = 'sm'; c.settings.tbUnplayed = 'sm'; // SM uyum testi
M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
M.setSystem(c, 'swiss'); M.setRounds(c, 6); M.startCategory(c);
const byNo = new Map(c.players.map(p => [p.no, p.id])), noOf = new Map(c.players.map(p => [p.id, p.no]));
t('başlangıç sırası Swiss-Manager dosyasıyla aynı', () => { assert.deepEqual(c.players.slice().sort((a, b) => a.no - b.no).map(p => p.surname + ' ' + p.firstname), fx.players.map(x => x[0] + ' ' + x[1])); });
sm.forEach((s, i) => {
  const r = i + 1;
  c.skipNext = {}; s.byes.filter(b => b.type === 'zero').forEach(b => { c.skipNext[byNo.get(b.n)] = 'zero'; });
  M.pairRound(c, r); const rd = c.rounds[i];
  t(`${r}. tur: masalar ve renkler Swiss-Manager ile aynı`, () => {
    assert.equal(rd.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' '), s.g.map(p => p.w + '-' + p.b).sort().join(' '));
    assert.equal(rd.byes.filter(b => b.type === 'bye').map(b => noOf.get(b.p)).join(), s.byes.filter(b => b.type === 'bye').map(b => b.n).join());
  });
  rd.pairings = s.g.map(p => ({ w: byNo.get(p.w), b: byNo.get(p.b), result: p.res }));
  rd.byes = s.byes.map(b => ({ p: byNo.get(b.n), type: b.type }));
});

/* Final sıralama + BH-C1, SB, AOB: Swiss-Manager PDF'i ile 52 sporcunun tamamı aynı (B.No → {rank,c1,sb,aob}).
   Kural: rakibin puanına, kaydı olmayan veya SON kaydından sonraki 0 puanlı turlar (çekilen/gelmeyen) için tur başına ½ eklenir. */
const E = require('../engine.js'), FIN = require('./fix_10yas_final.json');
t('52 sporcu: final sıra, BH-C1, SB, AOB Swiss-Manager ile aynı', () => {
  const rows = E.computeStandings(M.stateOf(c), { order: ['directfide', 'buchc1', 'sb', 'aob', 'wins'] });
  assert.equal(rows.length, 52);
  rows.forEach(r => { const n = noOf.get(r.p.id), x = FIN[n];
    assert.equal(r.rank, x.rank, `#${n} sıra`); assert.equal(r.tb.buchc1, x.c1, `#${n} BH-C1`); assert.equal(r.tb.sb, x.sb, `#${n} SB`);
    assert.ok(Math.abs(r.tb.aob - x.aob) < 0.006, `#${n} AOB`); });
});
done('test_swissmanager_10yas');
