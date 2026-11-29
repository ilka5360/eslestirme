/* Eşitlik bozma listesi: SM İsviçre varsayılanı ve görseldeki tüm ölçütler tanımlı, hesaplanıyor */
const { assert, t, done, M } = require('./_h');
const E = require('../engine.js');
t('İsviçre varsayılanı SM sırası: [11] → [84] → [85] → [77] → [68]', () => { assert.deepEqual(E.DEFAULT_TB.swiss, ['direct', 'buchc1', 'sb', 'aob', 'wins']); });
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
  const st = E.computeStandings({ players: c.players, rounds: c.rounds, settings: c.settings, system: c.system }, { order: Object.keys(E.TB_DEFS) });
  for (const r of st) for (const k of Object.keys(E.TB_DEFS).filter(x => x !== 'direct' && x !== 'directfide')) assert.ok(Number.isFinite(r.tb[k]), k + ' ' + r.p.no);
  const a = st[0].tb;
  assert.equal(a.mp, 2 * a.pts); assert.ok(a.ptp > 0 && a.rrp > 0 && a.perf > 0);
});
done('test_tbdefs');
