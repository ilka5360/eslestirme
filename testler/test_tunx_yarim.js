/* Turnuva ortasında (son tur eşlenmiş, sonuçlar eksik) alınan .TUNx yedeği yeniden okunabilmeli; eksik sonuçlar boş kalmalı. */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), O = require('../js/tunxout.js');
const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx')))), c = T.toCategory(M, px).cat;
const last = c.rounds[c.rounds.length - 1]; last.pairings.forEach((p, i) => { if (i % 2) p.result = null; });
const missing = last.pairings.filter(p => !p.result).length;
t('yarım turnuva yedeği okunur, eksik sonuç sayısı korunur', () => {
  const p2 = T.parse(O.build(c, { name: 'YARIM', date: '2026-12-05' }));
  assert.equal(p2.rounds.length, c.rounds.length); assert.equal(p2.players.length, c.players.length);
  const lr = p2.rounds[p2.rounds.length - 1].filter(g => g[1] < 1000);
  assert.equal(lr.filter(g => !g[2]).length, missing);
});
t('ilk tur eşlenmiş, hiç sonuç yok', () => {
  const c2 = JSON.parse(JSON.stringify(c)); c2.rounds = c2.rounds.slice(0, 1); c2.rounds[0].pairings.forEach(p => { p.result = null; });
  const p2 = T.parse(O.build(c2, { name: 'ILK', date: '2026-12-05' }));
  assert.equal(p2.rounds.length, 1);
});
done('test_tunx_yarim');
