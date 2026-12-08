/* Swiss-Manager (.TUNx) ile karşılaştırma: 8 yaş (37 sporcu), 10 yaş (40), 14 yaş (24). 1. turda 1 nolu sporcu SİYAH (initialWhite=false). 6 tur; son turda %50 puanlılar için renk gevşetmesi. */
const { assert, t, done, M } = require('./_h');
const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+' };
for (const [ad, dosya] of [['8 yaş (37)', 'fix_8yas_baslangic.json'], ['10 yaş (40)', 'fix_10_40_baslangic.json'], ['14 yaş (24)', 'fix_14yas_baslangic.json']]) {
  const fx = require('./' + dosya);
  const sm = fx.rounds.map(r => { const g = [], byes = []; r.forEach(([w, b, x]) => { if (b === 65535) byes.push({ n: w, type: 'bye' }); else if (b === 65534) byes.push({ n: w, type: 'zero' }); else g.push({ w, b, res: RES[x] }); }); return { g, byes }; });
  const c = M.newCategory(ad);
  M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
  const r1 = sm[0].g.find(g => g.w === 1 || g.b === 1); c.settings.initialWhite = r1.w === 1;
  M.setSystem(c, 'swiss'); M.setRounds(c, 6); M.startCategory(c);
  const byNo = new Map(c.players.map(p => [p.no, p.id])), noOf = new Map(c.players.map(p => [p.id, p.no]));
  t(ad + ': başlangıç sırası dosyayla aynı', () => { assert.deepEqual(c.players.slice().sort((a, b) => a.no - b.no).map(p => p.surname + ' ' + p.firstname), fx.players.map(x => x[0] + ' ' + x[1])); });
  sm.forEach((s, i) => {
    const r = i + 1;
    c.skipNext = {}; s.byes.filter(b => b.type === 'zero').forEach(b => { c.skipNext[byNo.get(b.n)] = 'zero'; });
    M.pairRound(c, r); const rd = c.rounds[i];
    t(`${ad} ${r}. tur: masalar, renkler, bye Swiss-Manager ile aynı`, () => {
      assert.equal(rd.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' '), s.g.map(p => p.w + '-' + p.b).sort().join(' '));
      assert.equal(rd.byes.filter(b => b.type === 'bye').map(b => noOf.get(b.p)).join(), s.byes.filter(b => b.type === 'bye').map(b => b.n).join());
    });
    rd.pairings = s.g.map(p => ({ w: byNo.get(p.w), b: byNo.get(p.b), result: p.res }));
    rd.byes = s.byes.map(b => ({ p: byNo.get(b.n), type: b.type }));
  });
}
done('test_swissmanager_coklu');
