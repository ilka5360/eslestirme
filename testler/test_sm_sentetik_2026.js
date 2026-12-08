/* 34 sentetik bireysel turnuva (Eşle'de eşlenip oynatıldı, .TUNx olarak Swiss-Manager 15.0.0.16'ya verildi, SM'nin final sıralaması TXT olarak alındı).
 * Her dosya içe aktarılır, dosyadaki eşitlik bozma sırasıyla (TSF 26/11/2026 varsayılanı) sıralanır ve SM çıktısıyla karşılaştırılır.
 * Not: Eşle Berger kategorisini SM'ye İsviçre tipi dosya olarak verir; SM bu dosyalarda dinlenme turunu "gelmedi", hükmeni İsviçre kuralıyla
 * sayar. Bu yüzden Berger dosyalarında SB değeri karşılaştırılmaz (sıra, puan ve WIN karşılaştırılır). Üretici: testler/sm_sentetik/gen.js */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
const D = path.join(__dirname, 'sm_sentetik');
const num = (s) => { s = String(s).trim().replace('½', '.5').replace(',', '.'); if (s.startsWith('.')) s = '0' + s; return +s || 0; };
const KEYS = { BH: 'buchc1', SB: 'sb', AOB: 'aob', WIN: 'wins' };
console.log('T-SM-SENTETIK: 34 turnuva, Eşle ↔ Swiss-Manager final sıralaması');
fs.readdirSync(D).filter(f => /^T\d\d_.*\.TUNx$/.test(f)).sort().forEach(f => {
  t(f, () => {
    const id = f.slice(1, 3), px = T.parse(fs.readFileSync(path.join(D, f))), r = T.toCategory(M, px), c = r.cat, berger = c.system === 'berger';
    const order = c.settings[berger ? 'tbBerger' : 'tbSwiss'];
    assert.deepStrictEqual(E.smTbNums(order), berger ? [81, 85, 68] : [81, 84, 85, 77, 68]);
    const rows = E.computeStandings(M.stateOf(c), { order });
    const lines = fs.readFileSync(path.join(D, 'SM_T' + id + '.TXT'), 'utf8').split(/\r?\n/), h = lines.findIndex(l => /^SIRA\t/.test(l)), head = lines[h].split('\t');
    const sm = lines.slice(h + 1).map(l => l.split('\t')).filter(x => x.length > 3 && /^\d+$/.test(x[1].trim()));
    assert.deepStrictEqual(rows.map(x => x.p.no), sm.map(x => +x[1]), 'sıra');
    const cols = head.map((c2, k) => [k, KEYS[c2.split(/[:/]/)[0]]]).filter(([, k]) => k && !(berger && k === 'sb'));
    sm.forEach((x, i) => { const e = rows[i]; assert(Math.abs(num(x[4]) - e.pts) < 1e-9, '#' + x[1] + ' puan');
      cols.forEach(([k, key]) => assert(Math.abs(num(x[k]) - (e.tb[key] || 0)) < 0.011, '#' + x[1] + ' ' + key + ' SM ' + x[k] + ' / Eşle ' + e.tb[key])); });
  });
});
done('test_sm_sentetik_2026');
