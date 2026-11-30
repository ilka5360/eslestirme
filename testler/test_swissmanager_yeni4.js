/* Swiss-Manager (.TUNx) ile karşılaştırma: 10 yaş (35 sporcu, 6 tur), 14 yaş (24, 6 tur; dosyadaki 6. tur başka motordan, Gacrux çıktısıyla karşılaştırılır), erkek (14, 4 tur), kız (6, 3 tur).
   - Puansız sporcularda başlangıç sırası Swiss-Manager'da kayıt sırasıdır (A–Z değil): numaralar dosyadan verilir.
   - Hükmen yenik olup sonraki turda eşlendirilen sporcu "dilekçeli/devam ediyor" sayılır (c.excuse).
   - Hükmen galibiyet, sonraki turlarda önceki turda "aşağı float" gibi sayılır (bye gibi). */
const { assert, t, done, M } = require('./_h');
const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+' };
for (const [ad, dosya, turSayisi, test] of [['10 yaş (35)', 'fix_10_35_baslangic.json', 6, 6], ['14 yaş (24)', 'fix_14_24b_baslangic.json', 6, 5], ['erkek (14)', 'fix_erkek_baslangic.json', 4, 4], ['kız (6)', 'fix_kiz_baslangic.json', 3, 3]]) {
  const fx = require('./' + dosya);
  const sm = fx.rounds.map(r => { const g = [], byes = []; r.forEach(([w, b, x]) => { if (b === 65535) byes.push({ n: w, type: 'bye' }); else if (b === 65534) byes.push({ n: w, type: 'zero' }); else g.push({ w, b, res: RES[x] }); }); return { g, byes }; });
  const c = M.newCategory(ad); c.settings.pairMode = 'sm'; c.settings.tbUnplayed = 'sm'; // SM uyum testi
  M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
  const r1 = sm[0].g.find(g => g.w === 1 || g.b === 1); c.settings.initialWhite = r1.w === 1;
  M.setSystem(c, 'swiss'); M.setRounds(c, turSayisi); M.startCategory(c);
  const idx = new Map(fx.players.map((x, i) => [x[0] + ' ' + x[1], i + 1])); c.players.forEach(p => { p.no = idx.get(p.surname + ' ' + p.firstname); });
  const byNo = new Map(c.players.map(p => [p.no, p.id])), noOf = new Map(c.players.map(p => [p.id, p.no]));
  sm.slice(0, test).forEach((s, i) => {
    const r = i + 1;
    c.skipNext = {}; s.byes.filter(b => b.type === 'zero').forEach(b => { c.skipNext[byNo.get(b.n)] = 'zero'; });
    c.excuse = {}; s.g.forEach(p => { c.excuse[byNo.get(p.w)] = true; c.excuse[byNo.get(p.b)] = true; }); s.byes.forEach(b => { c.excuse[byNo.get(b.n)] = true; });
    M.pairRound(c, r); const rd = c.rounds[i];
    t(`${ad} ${r}. tur: masalar, renkler, bye Swiss-Manager ile aynı`, () => {
      assert.equal(rd.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' '), s.g.map(p => p.w + '-' + p.b).sort().join(' '));
      assert.equal(rd.byes.map(b => noOf.get(b.p) + b.type[0]).sort().join(), s.byes.map(b => b.n + b.type[0]).sort().join());
    });
    rd.pairings = s.g.map(p => ({ w: byNo.get(p.w), b: byNo.get(p.b), result: p.res }));
    rd.byes = s.byes.map(b => ({ p: byNo.get(b.n), type: b.type }));
  });
  if (dosya === 'fix_14_24b_baslangic.json') {
    /* Dosyadaki 6. tur başka motorla/elle yapılmış (JaVaFo ayarlı; SM'nin Gacrux'u ve kendi motoru aynı durumdan bizimle AYNI eşlendirmeyi üretiyor).
       Aşağıdaki liste, dosya SM'de 5. turdan yeniden eşlendirilince Gacrux'un verdiği 6. tur (beyaz-siyah) ve bye #20'dir. */
    const GAC6 = '3-1 4-6 2-9 5-13 11-8 19-12 15-7 18-14 24-16 10-22 17-21';
    const s6 = sm[5];
    c.skipNext = {}; s6.byes.filter(b => b.type === 'zero').forEach(b => { c.skipNext[byNo.get(b.n)] = 'zero'; });
    c.excuse = {}; s6.g.forEach(p => { c.excuse[byNo.get(p.w)] = true; c.excuse[byNo.get(p.b)] = true; }); s6.byes.forEach(b => { c.excuse[byNo.get(b.n)] = true; });
    M.pairRound(c, 6); const rd6 = c.rounds[5];
    t('14 yaş (24) 6. tur: Gacrux ile aynı (bye en düşük puanlı #20, 23 çekilmiş)', () => {
      assert.equal(rd6.pairings.map(p => noOf.get(p.w) + '-' + noOf.get(p.b)).sort().join(' '), GAC6.split(' ').sort().join(' '));
      assert.equal(rd6.byes.map(b => noOf.get(b.p) + b.type[0]).sort().join(), '20b,23z');
    });
  }
}
done('test_swissmanager_yeni4');
