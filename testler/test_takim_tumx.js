'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const T = require('../js/tmtumx.js');
// 6 gerçek Swiss-Manager takım paketi: takım/sporcu sayıları ve hiçbir sporcunun açıkta kalmaması
for (const k of ['yildizlar_genel', 'yildizlar_kizlar', 'gencler_genel', 'gencler_kizlar', 'kucukler_genel', 'kucukler_kizlar']) {
  const fx = require(`./fix_takim_tf_${k}.json`), r = T.parse(fs.readFileSync(path.join(__dirname, 'tumx', k + '.TUMX')));
  assert.strictEqual(r.teams.length, fx.n, k + ' takım sayısı');
  assert.strictEqual(r.players, fx.players, k + ' sporcu sayısı'); assert.strictEqual(r.unassigned, 0, k);
  assert.strictEqual(r.teams.reduce((a, t) => a + t.players.length, 0), fx.players);
  assert(r.teams.every(t => t.players.length >= 4 && t.players.length <= 6), k + ' kadro 4-6');
  assert(r.teams.every(t => t.players.every(p => p.name && p.tc && /^\d{4}-\d\d-\d\d$/.test(p.birth))), k + ' sporcu alanları');
  if (/kizlar/.test(k)) assert(r.teams.every(t => t.players.every(p => p.female)), k + ' kız');
}
{ // aynı okuldan iki takım (kulüp adı aynı) ayrı takımlarda kalır
  const r = T.parse(fs.readFileSync(path.join(__dirname, 'tumx', 'kucukler_kizlar.TUMX')));
  assert.deepStrictEqual(r.teams.filter(t => /VİZYON/.test(t.name)).map(t => t.players.length), [5, 4]);
}
assert.throws(() => T.parse(new Uint8Array(100)), /TUMX/);
console.log('takım TUMX okuyucu testi tamam');
