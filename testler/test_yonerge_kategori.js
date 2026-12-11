const { assert, t, done } = require('./_h');
const Y = require('../js/yonerge.js'), M = require('../js/model.js');
console.log('T-YONERGE-KAT: aynı yaşta genel + kız kategorileri (Küçükler 7-8 yönergesi, sentetik metin)');
const r = Y.parse(require('./fix_yonerge_kucukler_items.json'));
const yc = M.yonCats(r.cats);
t('4 ayrı kategori, ayrı anahtar', () => {
  assert.deepEqual(yc.map(c => [c.key, c.name, c.birthFrom, c.birthTo, c.sex]), [
    ['y:0', '7 YAŞ', '2020-01-01', '2020-12-31', null], ['y:1', '7 YAŞ KIZ', '2020-01-01', '2020-12-31', 'K'],
    ['y:2', '8 YAŞ', '2019-01-01', '2019-12-31', null], ['y:3', '8 YAŞ KIZ', '2019-01-01', '2019-12-31', 'K']]);
  assert.equal(new Set(yc.map(c => c.key)).size, 4);
});
let n = 0; const P = (female, birthDate, gr) => ({ id: 'p' + (++n), src: { gr: gr || '' }, female, birthDate, birthYear: +birthDate.slice(0, 4), firstname: 'A' + n, surname: 'B' });
t('doğum aralığı ve cinsiyet uyumu', () => {
  assert.ok(M.catFit(P(true, '2020-06-01'), yc[1]).ok); assert.ok(!M.catFit(P(false, '2020-06-01'), yc[1]).ok);
  assert.ok(M.catFit(P(true, '2020-06-01'), yc[0]).ok); assert.ok(!M.catFit(P(false, '2019-12-31'), yc[0]).ok);
  assert.ok(M.catFit(P(null, '2020-06-01'), yc[1]).ok, 'cinsiyet bilinmiyorsa dışlanmaz');
});
t('Excel önerisi: kızlar -> kız, karışık -> genel, dosya adı ve Gr öncelikli', () => {
  const kiz7 = [P(true, '2020-02-01'), P(true, '2020-09-09')], gen7 = [P(false, '2020-02-01'), P(true, '2020-09-09')], gen8 = [P(false, '2019-04-04')];
  assert.equal(M.suggestCat(kiz7, yc, { fileName: 'liste.xlsx' }).best.key, 'y:1');
  assert.equal(M.suggestCat(gen7, yc, { fileName: 'liste.xlsx' }).best.key, 'y:0');
  assert.equal(M.suggestCat(gen8, yc, {}).best.key, 'y:2');
  assert.equal(M.suggestCat(kiz7, yc, { fileName: '7_yas.xlsx' }).best.key, 'y:0', 'dosya adı genel kategoriyi işaret ediyor');
  assert.equal(M.suggestCat(gen7, yc, { fileName: '7 Yaş Kız.xlsx' }).best.key, 'y:1', 'dosya adı kız kategorisi');
  assert.equal(M.suggestCat([P(true, '2019-04-04', '8 YAŞ KIZ KATEGORİSİ')], yc, { fileName: '7_yas.xlsx' }).best.key, 'y:3', 'Gr sütunu en güçlü');
});
t('ikinci dosya: dolu kategoriye kendiliğinden gitmez (free)', () => {
  const kiz7 = [P(true, '2020-02-01')];
  const s = M.suggestCat(kiz7, yc, { taken: new Set(['y:1']) });
  assert.equal(s.best.key, 'y:1'); assert.equal(s.free.key, 'y:0');
  const s2 = M.suggestCat(kiz7, yc, { taken: new Set(['y:0', 'y:1']) }); assert.equal(s2.free, null);
});
t('elle eklenen sporcu yerleşimi', () => {
  assert.equal(M.placeInCat(P(true, '2019-03-03'), yc), 'y:3'); assert.equal(M.placeInCat(P(false, '2019-03-03'), yc), 'y:2');
  assert.equal(M.placeInCat(P(false, '2017-03-03'), yc), null); assert.equal(M.placeInCat(P(false, '2017-03-03', '7 Yaş Kız'), yc), 'y:1');
});
t('kategori doğum aralığı ve cinsiyeti turnuvaya taşınır', () => {
  const tn = M.newTournament({ name: 'X' });
  M.addCategoriesTo(tn, yc.map(c => ({ name: c.name, kind: 'age', ageMax: c.ageMax, birthFrom: c.birthFrom, birthTo: c.birthTo, sex: c.sex, players: [] })));
  assert.deepEqual(tn.cats.map(c => c.name), ['7 YAŞ', '7 YAŞ KIZ', '8 YAŞ', '8 YAŞ KIZ']);
  assert.equal(tn.cats[1].birthFrom, '2020-01-01'); assert.equal(tn.cats[1].birthTo, '2020-12-31'); assert.equal(tn.cats[1].sex, 'K'); assert.equal(tn.cats[0].sex, null);
});
done('test_yonerge_kategori');
