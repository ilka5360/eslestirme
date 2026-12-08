const { assert, M, t, done } = require('./_h');
const E = require('../engine.js');
console.log('T-TB-TSF: TSF eğitim notlarındaki eşitlik bozma yöntemleri');
const mk = () => {
  const c = M.newCategory('K');
  M.addPlayers(c, [['A', 2200], ['B', 2100], ['C', 2000], ['D', 1900], ['E', 1800], ['F', 1700]].map(([s, r]) => ({ firstname: 'x', surname: s, rating: r })));
  M.setSystem(c, 'swiss'); M.setRounds(c, 3); M.startCategory(c);
  const no = (s) => c.players.find(p => p.surname === s).id;
  // sabit sonuçlar: 1. tur A-B 1-0, C-D 1/2, E-F 0-1; 2. tur A-C 1/2, B-F 1-0, D-E 1-0; 3. tur A-D 1-0, B-C 0-1, E-F 1/2
  const R = [[['A', 'B', '1-0'], ['C', 'D', '1/2'], ['E', 'F', '0-1']], [['A', 'C', '1/2'], ['B', 'F', '1-0'], ['D', 'E', '1-0']], [['A', 'D', '1-0'], ['B', 'C', '0-1'], ['E', 'F', '1/2']]];
  R.forEach((rd, i) => { c.rounds[i] = { pairings: rd.map(([w, b, res], k) => ({ board: k + 1, w: no(w), b: no(b), result: res })), byes: [] }; });
  return { c, no };
};
t('eksiltilmiş kademeli: ilk k turun toplamı sayılmaz (doküman Tablo 2 = 13)', () => {
  const { c, no } = mk();
  const rows = E.computeStandings(M.stateOf(c), { order: ['progc1'], totalRounds: 3 });
  const a = rows.find(r => r.p.id === no('A'));
  assert.equal(a.tb.prog, 1 + 1.5 + 2.5);       // A: 1, 1.5, 2.5 -> kademeli 5
  assert.equal(a.tb.progc1, 1.5 + 2.5);
  assert.equal(a.tb.progc2, 2.5);
  assert.equal(a.tb.progc3, 0);
});
t('Kashdan: galibiyet 4, beraberlik 2, mağlubiyet 1', () => {
  const { c, no } = mk();
  const rows = E.computeStandings(M.stateOf(c), { order: ['kashdan'], totalRounds: 3 });
  assert.equal(rows.find(r => r.p.id === no('A')).tb.kashdan, 4 + 2 + 4);   // A: kazandı, berabere, kazandı
  assert.equal(rows.find(r => r.p.id === no('E')).tb.kashdan, 1 + 1 + 2);   // E: kaybetti, kaybetti, berabere
});
t('TPR: rakip ortalaması + dp (%50 -> fark 0, %100 -> +800)', () => {
  const { c, no } = mk();
  const rows = E.computeStandings(M.stateOf(c), { order: ['tpr'], totalRounds: 3 });
  const a = rows.find(r => r.p.id === no('A'));       // 2.5/3 = %83 -> dp 273; rakipler B,C,D ort 2000
  assert.equal(a.tb.tpr, 2000 + 273);
});
t('yeni ölçütler TB_DEFS içinde (arayüz listesi)', () => { ['progc1', 'progc2', 'progc3', 'kashdan', 'tpr'].forEach(k => assert(E.TB_DEFS[k])); });
done && done();
