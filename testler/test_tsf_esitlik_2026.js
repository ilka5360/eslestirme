const { assert, M, t, done } = require('./_h');
const fs = require('fs'), path = require('path');
const E = require('../engine.js'), T = require('../js/tunx.js'), O = require('../js/tunxout.js');
const Tm = require('../js/team.js'), TE = require('../js/teamengine.js');
console.log('T-TSF-2026: TSF "Yeni Eşitlik Bozma ve Sıralama Yöntemleri" (26/11/2026) varsayılanları ve SM parametreleri');

t('bireysel yeni kategori: İsviçre [81]→[84]→[85]→[77]→[68], Berger [81]→[85]→[68]', () => {
  const c = M.newCategory('K');
  assert.deepStrictEqual(E.smTbNums(c.settings.tbSwiss), [81, 84, 85, 77, 68]);
  assert.deepStrictEqual(E.smTbNums(c.settings.tbBerger), [81, 85, 68]);
});
t('bireysel parametreler belgedeki SM ayarı: [81] /P, [84] en iyi 0 en kötü 1, [85] 0/0, [77] işaretsiz, [68] WIN + hükmenleri say, 1 Mart 2026 açık', () => {
  const s = M.newCategory('K').settings, p = (k) => E.tbParamsOf(s, k);
  assert.strictEqual(p('directfide').forfP, true);
  assert.deepStrictEqual([p('buchc1').best, p('buchc1').worst, p('buchc1').forfP], [0, 1, false]);
  assert.deepStrictEqual([p('sb').best, p('sb').worst, p('sb').forfP], [0, 0, false]);
  assert.strictEqual(p('aob').fore, false);
  assert.deepStrictEqual([p('wins').variant, p('wins').forfWin], ['WIN', true]);
  assert.strictEqual(s.tbUnplayed, 'fide2026');
});
t('eski Berger varsayılanı ([11] ile) yeni varsayılana taşınır; elle değişmiş sıra korunur', () => {
  const db = M.emptyDB(), tn = M.newTournament({ name: 'x' }), c = M.newCategory('K');
  c.settings.tbBerger = ['direct', 'sb', 'wins']; tn.cats.push(c);
  const c2 = M.newCategory('L'); c2.settings.tbBerger = ['sb', 'direct']; tn.cats.push(c2);
  db.tournaments[tn.id] = tn;
  const d2 = M.migrate(JSON.parse(JSON.stringify(db))), t2 = d2.tournaments[tn.id];
  assert.deepStrictEqual(t2.cats[0].settings.tbBerger, ['directfide', 'sb', 'wins']);
  assert.deepStrictEqual(t2.cats[1].settings.tbBerger, ['sb', 'direct']);
});
t('SM numara eşlemesi iki yönlü', () => {
  assert.deepStrictEqual(E.tbKeysFromSm([81, 84, 85, 77, 68]), ['directfide', 'buchc1', 'sb', 'aob', 'wins']);
  assert.deepStrictEqual(E.tbKeysFromSm([11, 5, 999]), ['direct']);
});
const rize = T.parse(fs.readFileSync(path.join(__dirname, 'sm_14yas_rize.TUNx')));
t('TUNx içe aktarma dosyadaki eşitlik bozma sırasını okur', () => {
  assert.deepStrictEqual(rize.meta.tb, [81, 84, 85, 77, 68]);
  const acik = T.parse(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx')));
  assert.deepStrictEqual(T.toCategory(M, acik).cat.settings.tbSwiss, ['direct', 'buchc1', 'sb', 'aob', 'wins']);
});
t('TUNx dışa aktarma: sıra ve parametre baytları SM’nin TSF ayarıyla kaydettiği dosyadakiyle aynı', () => {
  const acik = T.parse(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx')));
  const r = T.toCategory(M, acik); r.cat.settings.tbSwiss = E.DEFAULT_TB.swiss.slice();
  const out = Buffer.from(O.build(r.cat, r.info)), back = T.parse(out);
  assert.deepStrictEqual(back.meta.tb, [81, 84, 85, 77, 68]);
  const raw = fs.readFileSync(path.join(__dirname, 'sm_14yas_rize.TUNx')), tag = Buffer.from([0x95, 0xff, 0x89, 0x44]);
  const a = out.indexOf(tag), b = raw.indexOf(tag);
  for (let k = 600; k < 828; k++) assert.strictEqual(out[a + k], raw[b + k], 'ayar baytı ' + k);
  for (let k = 31; k < 47; k++) assert.strictEqual(out[a + k], raw[b + k], 'sıra baytı ' + k);
});
t('takım: yeni turnuva İsviçre varsayılanı MP[13] → [14] → [56] → [15] → [1]', () => {
  const tn = Tm.newTournament({ name: 'x' });
  assert.deepStrictEqual(tn.settings.tieOrder, ['res', 'mpsum', 'bt', 'gp']);
  assert.deepStrictEqual(TE.TB_DEFAULT.map(k => Tm.TB_NO[k]), [14, 56, 15, 1]);
  assert.deepStrictEqual(TE.TB_BERGER.map(k => Tm.TB_NO[k]), [14, 1, 15]);
});
const mkTeams = (n) => { const tn = Tm.newTournament({ name: 'x', refYear: 2026 }); for (let i = 0; i < n; i++) { const t = Tm.addTeam(tn, { name: 'OKUL ' + String.fromCharCode(65 + i) }); for (let k = 0; k < 4; k++) Tm.addPlayer(tn, t.id, { name: 'O ' + i + k, ukd: 1200 }); } return tn; };
t('takım: Berger olarak başlayan turnuva MP → [14] → [1] → [15] alır; elle değişmiş sıra korunur', () => {
  const a = mkTeams(6); Tm.start(a, {}); assert.strictEqual(a.settings.system, 'berger'); assert.deepStrictEqual(a.settings.tieOrder, ['res', 'gp', 'bt']);
  const b = mkTeams(6); Tm.setTieOrder(b, ['gp', 'res']); Tm.start(b, {}); assert.deepStrictEqual(b.settings.tieOrder, ['gp', 'res']);
  const c = mkTeams(12); Tm.start(c, {}); assert.strictEqual(c.settings.system, 'isvicre'); assert.deepStrictEqual(c.settings.tieOrder, ['res', 'mpsum', 'bt', 'gp']);
  const d = mkTeams(12); Tm.setSysPref(d, 'berger'); assert.deepStrictEqual(d.settings.tieOrder, ['res', 'gp', 'bt']); Tm.setSysPref(d, null); assert.deepStrictEqual(d.settings.tieOrder, ['res', 'mpsum', 'bt', 'gp']);
});
t('takım: çift Berger’de MPSum aynı rakibi her maç için ayrı sayar', () => {
  const ids = ['a', 'b', 'c'], m = (w, b, gw) => ({ w, b, gw, gb: 4 - gw, ff: false });
  const rounds = [{ pairings: [m('a', 'b', 3)], byes: ['c'] }, { pairings: [m('c', 'a', 2)], byes: ['b'] }, { pairings: [m('b', 'c', 1)], byes: ['a'] }, { pairings: [m('b', 'a', 2)], byes: ['c'] }];
  const tb = TE.tieBreaks(ids, rounds, { byeMP: 1, byeGP: 2 });
  // a: rakipler b, c, b (MP b=2, c=5) + 1 bye (SM gibi kendi MP = 5) → [2,5,2,5], en küçüğü çıkar → 12 (b iki kez sayılır)
  assert.strictEqual(tb.a.mp, 5); assert.strictEqual(tb.a.mpsum, 12);
});
t('Rize 14 yaş (gerçek SM dosyası): varsayılan sırayla final sıralaması SM final PDF’iyle 22/22 aynı', () => {
  const c = T.toCategory(M, rize).cat;
  const rows = E.computeStandings(M.stateOf(c), { order: c.settings.tbSwiss });
  assert.deepStrictEqual(rows.map(r => r.p.no), [4, 6, 2, 5, 3, 8, 15, 21, 11, 10, 1, 13, 14, 9, 12, 7, 22, 19, 18, 16, 20, 17]);
});
t('TUNx dışa aktarma: Berger sırası [81]→[85]→[68] ve parametreleri kendi sıra kaydına yazılır', () => {
  const c = M.newCategory('B'); M.addPlayers(c, ['A', 'B', 'C', 'D'].map((s, i) => ({ firstname: 'X', surname: s, rating: 1500 - i * 10 })));
  M.setSystem(c, 'berger'); M.startCategory(c, () => 0.3);
  c.rounds.forEach(r => r.pairings.forEach(p => { p.result = '1-0'; }));
  const out = Buffer.from(O.build(c, { name: 'x' })), a = out.indexOf(Buffer.from([0x95, 0xff, 0x89, 0x44]));
  assert.deepStrictEqual(T.parse(out).meta.tb, [81, 85, 68]);
  const r = (k, o) => out[a + 651 + 19 * k + o];
  assert.deepStrictEqual([r(0, 5), r(1, 4), r(1, 18), r(2, 5), r(2, 18)], [1, 0, 1, 129, 1]);   // DE /P; SB en kötü 0 + 2026; WIN + hükmen
});
done && done();
