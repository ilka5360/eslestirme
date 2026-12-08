/* Google Play sürümü sınırları: kategori başına 10 sporcu, takım turnuvası başına 5 takım (yalnız Model/Team.setLimits açılınca). */
const { assert, M, t, done } = require('./_h');
const Tm = require('../js/team.js');
const P = (i) => ({ firstname: 'A' + i, surname: 'S' + String.fromCharCode(65 + i), rating: 1500 - i });
console.log('T-PLAY: Play sürümü sınırları');
t('varsayılan sınırsız (web, Windows, yan yükleme APK)', () => { const c = M.newCategory('K'); M.addPlayers(c, Array.from({ length: 30 }, (_, i) => P(i))); assert.strictEqual(c.players.length, 30); });
t('kategori başına 10 sporcu', () => {
  M.setLimits({ players: 10 });
  try {
    const c = M.newCategory('K'); M.addPlayers(c, Array.from({ length: 10 }, (_, i) => P(i)));
    assert.throws(() => M.addPlayers(c, [P(11)]), /en çok 10 sporcu/); assert.strictEqual(c.players.length, 10);
    const d = M.newCategory('L'); assert.throws(() => M.addPlayers(d, Array.from({ length: 11 }, (_, i) => P(i))), /en çok 10/); assert.strictEqual(d.players.length, 0);
    const tn = M.newTournament({}); tn.cats.push(c, d); M.addPlayers(d, [P(20)]);
    assert.throws(() => M.movePlayer(tn, d.id, d.players[0].id, c.id), /en çok 10/); assert.strictEqual(d.players.length, 1);
    assert.throws(() => M.addCategoriesTo(M.newTournament({}), [{ name: 'X', players: Array.from({ length: 12 }, (_, i) => P(i)) }]), /“X”/);
  } finally { M.setLimits(null); }
});
t('takım turnuvası başına 5 takım', () => {
  Tm.setLimits({ teams: 5 });
  try {
    const tn = Tm.newTournament({ name: 'x' }); for (let i = 0; i < 5; i++) Tm.addTeam(tn, { name: 'OKUL ' + i });
    assert.throws(() => Tm.addTeam(tn, { name: 'OKUL 6' }), /en çok 5 takım/);
    const o = Tm.newTournament({ name: 'y' }); for (let i = 0; i < 3; i++) Tm.addTeam(o, { name: 'DIŞ ' + i });
    const tn2 = Tm.newTournament({ name: 'z' }); for (let i = 0; i < 4; i++) Tm.addTeam(tn2, { name: 'İÇ ' + i });
    const m = Tm.mergeTeams(tn2, o); assert.strictEqual(m.n, 1); assert.strictEqual(tn2.teams.length, 5); assert.strictEqual(m.warn.filter(w => /alınmadı/.test(w)).length, 2);
  } finally { Tm.setLimits(null); }
});
done && done();
