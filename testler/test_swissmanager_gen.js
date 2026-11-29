/* Swiss-Manager ile birebir karşılaştırma: biz üretilen turnuvalar (9, 16, 23 sporcu; 6 tur) SM'de (Gacrux) oynatıldı.
   Her tur için masalar, renkler ve bye, SM'nin eşlendirmesiyle aynı olmalı (sonuçlar SM dosyasından verilir).
   23 sporcuda her turda bye var; 9 ve 16'da farklı bye/float senaryoları. */
const { assert, t, done, M } = require('./_h');
const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+' };
for (const [ad, dosya] of [['9 sporcu', 'fix_gen09.json'], ['16 sporcu', 'fix_gen16.json'], ['23 sporcu', 'fix_gen23.json']]) {
  const fx = require('./' + dosya);
  const sm = fx.rounds.map(r => { const g = [], byes = []; r.forEach(([w, b, x]) => { if (b === 65535) byes.push({ n: w, type: 'bye' }); else if (b === 65534) byes.push({ n: w, type: 'zero' }); else g.push({ w, b, res: RES[x] }); }); return { g, byes }; });
  const c = M.newCategory(ad);
  M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
  const r1 = sm[0].g.find(g => g.w === 1 || g.b === 1); c.settings.initialWhite = r1.w === 1;
  M.setSystem(c, 'swiss'); M.setRounds(c, 6); M.startCategory(c);
  const idx = new Map(fx.players.map((x, i) => [x[0] + ' ' + x[1], i + 1])); c.players.forEach(p => { p.no = idx.get(p.surname + ' ' + p.firstname); });
  const byNo = new Map(c.players.map(p => [p.no, p.id])), noOf = new Map(c.players.map(p => [p.id, p.no]));
  sm.forEach((s, i) => {
    c.skipNext = {}; c.excuse = {};
    M.pairRound(c, i + 1); const rd = c.rounds[i];
    t(`${ad} ${i + 1}. tur: masalar, renkler, bye Swiss-Manager ile aynı`, () => {
      assert.equal(rd.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' '), s.g.map(p => p.w + '-' + p.b).sort().join(' '));
      assert.equal(rd.byes.map(b => noOf.get(b.p) + b.type[0]).sort().join(), s.byes.map(b => b.n + b.type[0]).sort().join());
    });
    rd.pairings = s.g.map(p => ({ w: byNo.get(p.w), b: byNo.get(p.b), result: p.res }));
    rd.byes = s.byes.map(b => ({ p: byNo.get(b.n), type: b.type }));
  });
  if (dosya === 'fix_gen16.json') {
    /* SM varsayılan eşitlik bozma (yalnız Buchholz): final sıralama (B.No → sıra) SM ekranından */
    t('16 sporcu: Buchholz ile final sıralama SM ile aynı', () => {
      c.settings.tbSwiss = ['buch'];   /* bu SM dosyası yalnız Buchholz ile alınmıştı */
      const E = require('../engine.js');
      const rows = E.computeStandings(M.stateOf(c), { order: c.settings.tbSwiss });
      const got = rows.slice(0, 14).map(r => noOf.get(r.p.id) + ':' + r.rank).join(' ');
      assert.equal(got.split(' ').slice(0, 6).join(' '), '3:1 2:2 1:3 6:4 4:5 9:6');
      const ranks = new Map(rows.map(r => [noOf.get(r.p.id), r.rank]));
      assert.equal(ranks.get(10), 7); assert.equal(ranks.get(13), 7);
      assert.equal(ranks.get(11), 9); assert.equal(ranks.get(16), 9);
      assert.equal(ranks.get(7), 11); assert.equal(ranks.get(5), 12); assert.equal(ranks.get(12), 13); assert.equal(ranks.get(8), 14);
      assert.equal(ranks.get(14), 15);
    });
  }
}
done('test_swissmanager_gen');
