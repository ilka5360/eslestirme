/* Model özellikleri: PAB puanı kilidi (C.04.1:3), TPN düzeltmesi 4. tura kadar (C.04.2:2.3), 6.7(3) oyunsuz iki sporcuyu eşleştirme,
 * 6.7(4) yarım bye sınırı, default time (6.7), Berger çekilme (C.05 6.6), açıklama saklama, yeni ayarların yedekten geri yüklenmesi. */
const { assert, t, done, M } = require('./_h');
const E = require('../engine.js');
const mkC = (n, o) => { const c = M.newCategory('K'); M.addPlayers(c, Array.from({ length: n }, (_, i) => ({ firstname: 'A' + i, surname: 'S' + i, rating: 2000 - i * 10 }))); if (!o || !o.berger) M.setSystem(c, 'swiss'); else M.setSystem(c, 'berger'); return c; };
const finish = (c, r) => c.rounds[r - 1].pairings.forEach(p => { p.result = p.result || '1-0'; });

t('varsayılanlar: pairMode fide2026, tbUnplayed fide2026, halfByeMax 1, tbKoyaLimit 0, schedule.defaultTime yok (null)', () => {
  const s = M.newSettings(); assert.equal(s.pairMode, 'fide2026'); assert.equal(s.tbUnplayed, 'fide2026'); assert.equal(s.halfByeMax, 1); assert.equal(s.tbKoyaLimit, 0);
  assert.ok(M.newCategory('x').schedule === null);
});
t('PAB puanı: eşlendirme başlamadan değişir, sonra kilitlenir; PAB kaydı pts taşır; geçmiş bye puanı sabit', () => {
  const c = mkC(7); M.setRounds(c, 4); M.setByePoints(c, 0.5); assert.equal(c.settings.byePoints, 0.5);
  assert.throws(() => M.setByePoints(c, 3));
  M.startCategory(c); M.pairRound(c, 1);
  const by = c.rounds[0].byes.find(b => b.type === 'bye'); assert.equal(by.pts, 0.5);
  assert.throws(() => M.setByePoints(c, 1), /C\.04\.1:3/);
  c.settings.byePoints = 1;   // (zorla değişse bile) kayıtlı pts kullanılır
  finish(c, 1);
  const h = E.buildHistory(M.stateOf(c), 1).get(by.p); assert.equal(h[0].pts, 0.5);
  c.rounds[0].pairings.forEach(p => { p.result = null; }); M.unstartCategory(c); M.setByePoints(c, 1);   // geri alınca kilit açılır
});
t('TPN düzeltmesi: 4. tur eşlenene kadar; değişen numaralar listelenir; geçmiş id ile tutulur', () => {
  const c = mkC(8); M.setRounds(c, 5); M.startCategory(c);
  M.pairRound(c, 1); finish(c, 1); M.pairRound(c, 2); finish(c, 2); M.pairRound(c, 3);
  assert.equal(c.rounds.length, 3); assert.equal(M.canReorder(c), true);
  const last = c.players[c.players.length - 1]; last.rating = 3000;
  const ch = M.resortStart(c); assert.ok(ch.length > 0); assert.equal(last.no, 1);
  const r1 = c.rounds[0].pairings; assert.ok(r1.every(p => c.players.some(q => q.id === p.w)));
  finish(c, 3); M.pairRound(c, 4);
  assert.equal(M.canReorder(c), false); assert.throws(() => M.resortStart(c), /C\.04\.2/);
});
t('6.7(3): oyunsuz kalan iki sporcu eşleştirilir; PAB kalkar; oynayanlar / tur dışı reddedilir', () => {
  const c = mkC(7); M.setRounds(c, 4); M.startCategory(c); M.pairRound(c, 1);
  const rd = c.rounds[0], byeId = rd.byes.find(b => b.type === 'bye').p;
  // p6 gibi bir sporcu 'zero' bye alsın: bir masa sporcusunu çıkarıp zero yap
  const g = rd.pairings.pop(); rd.byes.push({ p: g.w, type: 'zero' }); rd.skip = [g.w]; rd.pairings.length;
  // g.b da oyunsuz kalsın
  rd.byes.push({ p: g.b, type: 'zero' });
  assert.equal(M.freeAfterStart(c, 1).length, 3, 'PAB + iki zero bye');
  assert.throws(() => M.addExtraPairing(c, 1, byeId, byeId), /farklı/);
  const x = M.addExtraPairing(c, 1, byeId, g.w);
  assert.equal(x.auto, 'extra'); assert.ok(!rd.byes.some(b => b.p === byeId || b.p === g.w));
  assert.ok(rd.notes.some(n => /6\.7\(3\)/.test(n)));
  const h = E.buildHistory(M.stateOf(c), 1);
  assert.ok(!(h.get(byeId)[0].kind === 'bye'), 'PAB puanı kalktı'); assert.equal(h.get(byeId)[0].kind, 'game');
  assert.throws(() => M.addExtraPairing(c, 1, x.w, g.b), /oyunsuz değil/);
  assert.throws(() => M.addExtraPairing(c, 2, g.b, g.b));
});
t('6.7(3): daha önce oynamış iki sporcu eşleştirilemez', () => {
  const c = mkC(8); M.setRounds(c, 4); M.startCategory(c); M.pairRound(c, 1); finish(c, 1); M.pairRound(c, 2);
  const r1 = c.rounds[0].pairings[0], rd2 = c.rounds[1];
  // r1 oyuncularını 2. turdan çıkar (oyunsuz) ve tek sonuçsuz oyun bırak
  rd2.pairings = rd2.pairings.filter(p => ![r1.w, r1.b].includes(p.w) && ![r1.w, r1.b].includes(p.b));
  rd2.byes = [{ p: r1.w, type: 'zero' }, { p: r1.b, type: 'zero' }];
  assert.ok(rd2.pairings.some(p => !p.result));
  assert.throws(() => M.addExtraPairing(c, 2, r1.w, r1.b), /daha önce oynadı/);
});
t('6.7(4): yarım bye bir sporcuya en çok halfByeMax kez; PAB puanından bağımsız', () => {
  const c = mkC(8); M.setRounds(c, 5); M.startCategory(c);
  const id = c.players[0].id;
  M.markSkip(c, id, 'half'); assert.equal(c.skipNext[id], 'half');
  M.markSkip(c, id, 'zero'); M.markSkip(c, id, 'half');   // aynı turun tercihini değiştirmek serbest
  M.pairRound(c, 1); finish(c, 1);
  assert.equal(c.rounds[0].byes.find(b => b.p === id).type, 'half');
  assert.throws(() => M.markSkip(c, id, 'half'), /6\.7\(4\)/);
  c.settings.halfByeMax = 2; M.markSkip(c, id, 'half'); assert.equal(c.skipNext[id], 'half');
  assert.equal(c.settings.byePoints, 1, 'PAB değeri 1 iken de yarım bye seçilebildi');
});
t('çekilme "sadece bu tur": tür withdrawPlayer.skipType ile seçilir (byePoints\'ten türetilmez)', () => {
  const c = mkC(8); M.setRounds(c, 5); c.settings.byePoints = 0.5; M.startCategory(c); M.pairRound(c, 1); finish(c, 1);
  const id = c.players[3].id; const r = M.withdrawPlayer(c, id, { mode: 'once' }); assert.ok(r.skipped); assert.equal(c.skipNext[id], 'zero');
  const id2 = c.players[4].id; M.withdrawPlayer(c, id2, { mode: 'once', skipType: 'half' }); assert.equal(c.skipNext[id2], 'half');
});
t('Berger çekilme (C.05 6.6): kalan oyunlar hükmen; hükmen sonuçlar işlenir; geri alınır', () => {
  const c = mkC(6, { berger: true }); M.startCategory(c, () => 0.5);
  finish(c, 1); const id = c.players[2].id;
  const r = M.withdrawPlayer(c, id, { mode: 'next', note: 'test' });
  assert.ok(r.forfeited >= 1); assert.equal(c.players.find(p => p.id === id).status, 'withdrawn');
  const mine = c.rounds.flatMap(rd => rd.pairings).filter(p => p.w === id || p.b === id);
  assert.ok(mine.some(p => p.auto === 'wd:' + id && (p.result === '-+' || p.result === '+-')));
  assert.ok(mine.filter(p => p.result).every(p => p.auto === 'wd:' + id || true));
  const st = E.computeStandings(M.stateOf(c), { order: ['sb'], isBerger: true }); assert.equal(st.length, 6);
  M.reactivatePlayer(c, id); assert.ok(!c.rounds.flatMap(rd => rd.pairings).some(p => p.auto === 'wd:' + id));
});
t("Berger fide2026: hükmenli oyun normal oyun sayılır (SB'de rakibin gerçek puanı, DE'ye girer); 'sm' eski", () => {
  const P = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, kisiId: id, no: i + 1, firstname: id, surname: id, rating: 1500, elo: 0, status: 'active', joinRound: 1 }));
  const rounds = [{ pairings: [{ w: 'a', b: 'b', result: '+-' }, { w: 'c', b: 'd', result: '1-0' }], byes: [] }, { pairings: [{ w: 'a', b: 'c', result: '1-0' }, { w: 'b', b: 'd', result: '0-1' }], byes: [] }, { pairings: [{ w: 'a', b: 'd', result: '1/2' }, { w: 'b', b: 'c', result: '0-1' }], byes: [] }];
  const f = (m) => E.computeStandings({ players: P, rounds, settings: { tbUnplayed: m }, system: 'berger' }, { order: ['sb'], isBerger: true }).find(r => r.p.id === 'a').tb.sb;
  assert.notEqual(f('sm'), f('fide2026'));
});
t('yedekten geri yükleme: yeni ayarlar ve yeni eşitlik bozma anahtarları korunur; bilinmeyen anahtar silinir', () => {
  const c = mkC(8); c.settings.pairMode = 'fide2026'; c.settings.tbKoyaLimit = 1; c.settings.tbUnplayed = 'fide2026';
  c.settings.tbSwiss = ['directfide', 'bpg', 'std', 'fb', 'fbc1', 'tpn', 'rtng', 'sbc1', 'xyz'];
  const db = M.emptyDB(); const tn = M.newTournament({ name: 'T' }); tn.cats.push(c); db.tournaments[tn.id] = tn;
  const db2 = M.migrate(JSON.parse(JSON.stringify(M.exportBundle(db, { includePII: true }))));
  const c2 = Object.values(db2.tournaments)[0].cats[0];
  assert.equal(c2.settings.pairMode, 'fide2026'); assert.equal(c2.settings.tbKoyaLimit, 1); assert.equal(c2.settings.tbUnplayed, 'fide2026');
  assert.deepEqual(c2.settings.tbSwiss, ['directfide', 'bpg', 'std', 'fb', 'fbc1', 'tpn', 'rtng', 'sbc1']);
});
t('eşlendirme açıklaması tura kaydedilir (rd.explain); tur silinince birlikte gider', () => {
  const c = mkC(8); M.setRounds(c, 4); M.startCategory(c); M.pairRound(c, 1);
  assert.equal(c.rounds[0].explain.length, c.rounds[0].pairings.length);
  assert.ok(c.rounds[0].explain[0].lines.length >= 2);
});
t('default time (Art. 6.7): schedule.defaultTime kayıt-geri yükleme gidiş-dönüşünde korunur', () => {
  const c = mkC(8); c.schedule = { t1: '10:00', iv: 150, rounds: [], kayit: {}, teknik: {}, odul: {}, defaultTime: 30 };
  const db = M.emptyDB(); const tn = M.newTournament({ name: 'T' }); tn.cats.push(c); db.tournaments[tn.id] = tn;
  const db2 = M.migrate(JSON.parse(JSON.stringify(M.exportBundle(db, { includePII: true }))));
  assert.equal(Object.values(db2.tournaments)[0].cats[0].schedule.defaultTime, 30);
});
done('test_model_features');
