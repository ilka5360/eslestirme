/* Ana sayfa durum kartları: son 10 / Tümü mantığı, bitmiş turnuva tespiti */
const { assert, t, done, M } = require('./_h');
t('pickRecent: varsayılan son 10, all=true hepsi', () => {
  const l = Array.from({ length: 25 }, (_, i) => i);
  assert.equal(M.pickRecent(l, false).length, 10); assert.equal(M.pickRecent(l, false)[0], 0);
  assert.equal(M.pickRecent(l, true).length, 25); assert.equal(M.pickRecent(l.slice(0, 4), false).length, 4);
});
t('allDone: başlamamış / yarım / bitmiş kategori', () => {
  const tn = M.newTournament({ name: 'x' }); assert.equal(M.allDone(tn), false);
  const c = M.newCategory('A'); M.addPlayers(c, [1, 2, 3, 4].map(i => ({ surname: 'S' + i, firstname: 'A', rating: 1000 + i })));
  tn.cats.push(c); assert.equal(M.allDone(tn), false);
  M.setSystem(c, 'berger'); M.startCategory(c); assert.equal(M.allDone(tn), false);
});
t('setStatus: tamamlandi / arsiv damgası, aktife dönünce silinir', () => {
  const tn = M.newTournament({ name: 'x' });
  M.setStatus(tn, 'tamamlandi'); assert.ok(tn.completedAt); M.setStatus(tn, 'arsiv'); assert.ok(tn.archivedAt);
  M.setStatus(tn, 'aktif'); assert.equal(tn.archivedAt, undefined); assert.equal(tn.completedAt, undefined);
});
done('test_durum_listesi');
