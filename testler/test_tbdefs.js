/* Eşitlik bozma listesi: SM İsviçre varsayılanı ve görseldeki tüm ölçütler tanımlı, hesaplanıyor */
const { assert, t, done, M } = require('./_h');
const E = require('../engine.js');
t('İsviçre varsayılanı TSF sırası: [81] → [84] → [85] → [77] → [68]', () => { assert.deepEqual(E.DEFAULT_TB.swiss, ['directfide', 'buchc1', 'sb', 'aob', 'wins']); assert.deepEqual(E.DEFAULT_TB.berger, ['directfide', 'sb', 'wins']); });
t('görseldeki tüm eşitlik bozmalar tanımlı ve açıklamalı', () => {
  for (const k of ['pts', 'manual', 'direct', 'sumopp1', 'mp', 'rrp', 'perf', 'arranz', 'gp', 'wins', 'mpbw', 'aob', 'rep', 'avgr', 'directfide', 'buchc1', 'sb', 'fide86', 'koya', 'tpr', 'ptp', 'apro', 'appo'])
    assert.ok(E.TB_DEFS[k] && E.TB_DEFS[k].name && E.TB_DEFS[k].desc && E.TB_DEFS[k].short, k);
  for (const code of ['[1]', '[5]', '[11]', '[23]', '[44]', '[54]', '[60]', '[61]', '[65]', '[68]', '[76]', '[77]', '[79]', '[80]', '[81]', '[84]', '[85]', '[86]', '[87]', '[88]'])
    assert.ok(Object.values(E.TB_DEFS).some(d => d.name.includes(code)), code);
});
t('tüm ölçütler sayı üretir (hesap hatasız)', () => {
  const T = require('../js/tunx.js'), fs = require('fs'), path = require('path');
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx'))));
  const c = T.toCategory(M, px).cat;
  const legacy = Object.assign({}, c.settings); delete legacy.tbParams;     // eski kayıt: parametresiz
  for (const settings of [legacy, c.settings]) {                              // parametresiz ve varsayılan parametreli
    const st = E.computeStandings({ players: c.players, rounds: c.rounds, settings, system: c.system }, { order: Object.keys(E.TB_DEFS) });
    for (const r of st) for (const k of Object.keys(E.TB_DEFS).filter(x => x !== 'direct' && x !== 'directfide')) assert.ok(Number.isFinite(r.tb[k]), k + ' ' + r.p.no);
    const a = st[0].tb;
    assert.ok(a.ptp > 0 && a.rrp > 0 && a.perf > 0);
    if (settings === legacy) assert.equal(a.mp, 2 * a.pts); else assert.ok(a.mp >= 0);
  }
});
t('[11] yalnız tüm grup birbiriyle oynadıysa uygulanır; değilse sonraki ölçüte (Bh-1) göre büyükten küçüğe sıralanır', () => {
  const mk = (id, no) => ({ id, kisiId: id, no, firstname: id, surname: id, rating: 1000, elo: 0, status: 'active', joinRound: 1 });
  /* 4 sporcu, 2 tur: A-B 1-0, C-D 1-0; sonra A-C 1/2, B-D 1/2 → hepsi 1½ puan; kimse herkesle oynamadı */
  const players = [mk('A', 1), mk('B', 2), mk('C', 3), mk('D', 4)];
  const rounds = [{ pairings: [{ w: 'A', b: 'B', result: '1-0' }, { w: 'C', b: 'D', result: '1-0' }], byes: [] }, { pairings: [{ w: 'A', b: 'C', result: '1/2' }, { w: 'D', b: 'B', result: '1/2' }], byes: [] }];
  const st = E.computeStandings({ players, rounds, settings: { byePoints: 1 }, system: 'swiss' }, { order: ['direct', 'buchc1', 'sb'] });
  for (let i = 1; i < st.length; i++) if (st[i - 1].pts === st[i].pts) assert.ok(st[i - 1].tb.buchc1 > st[i].tb.buchc1 || (st[i - 1].tb.buchc1 === st[i].tb.buchc1 && st[i - 1].tb.sb >= st[i].tb.sb), 'sıra bozuk: ' + st.map(r => r.p.id + r.tb.buchc1).join());
});
t('eski varsayılan sıra yeni TSF varsayılanına taşınır; elle değiştirilen korunur', () => {
  const run = (tb) => { const tn = M.newTournament({ name: 'T' }), c = M.newCategory('K', {}); c.settings.tbSwiss = tb; tn.cats.push(c); const db = M.emptyDB(); db.tournaments[tn.id] = tn; const d2 = M.migrate(JSON.parse(JSON.stringify(db))); return Object.values(d2.tournaments)[0].cats[0].settings.tbSwiss; };
  assert.deepEqual(run(['direct', 'buchc1', 'sb', 'aob', 'wins']), E.DEFAULT_TB.swiss);
  assert.deepEqual(run(['buch']), E.DEFAULT_TB.swiss);
  assert.deepEqual(run(['sb', 'wins']), ['sb', 'wins']);
});
done('test_tbdefs');
