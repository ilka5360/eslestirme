/* TSF'den indirilen sporcu şablonu (AD/SOYAD başlıklı, isim/KAYIT TAR./IP ADRES sütunlu) hatasız yüklenmeli;
 * Gr boş sporcular yaş kategorisine atanmalı; iki dosya birleşince aynı kişi tek sayılmalı (sihirbazdaki anahtarla). */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ctx = { window: {}, console }; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../vendor/xlsx.min.js'), 'utf8') + ';this.XLSX=XLSX;', ctx);
const X = ctx.XLSX, I = require('../js/importer.js'), M = require('../js/model.js');
const buf = fs.readFileSync(path.join(__dirname, 'fix_tsf_sablon.csv'));
const wb = I.readWorkbook(X, new Uint8Array(buf), buf.length);
const r = I.parseRegistration(I.sheetRows(X, wb.Sheets[wb.SheetNames[0]]), { maxYear: 2026 });
assert.strictEqual(r.notTemplate, undefined, 'şablon olarak tanınmalı');
assert.strictEqual(r.info.mode, 'sablon');
assert.strictEqual(r.errors.length, 0, 'hata olmamalı: ' + r.errors.join('|'));
assert.strictEqual(r.players.length, 1);
const p = r.players[0];
assert.strictEqual(p.firstname, 'ALİ'); assert.strictEqual(p.surname, 'ÖRNEK'); assert.strictEqual(p.club, 'RİZE');
assert.strictEqual(p.birthDate, '2016-11-03'); assert.strictEqual(p.rating, 1193);
// yaş kategorisine atama (Gr boş): 2026 referans, doğum 2016 -> 10 yaş ve altı
p.id = 'a'; const cz = M.categorize([p], { refYear: 2026, ageMaxes: [8, 10, 12] });
const c10 = cz.cats.find(c => c.ageMax === 10), c8 = cz.cats.find(c => c.ageMax === 8);
assert.strictEqual(c10.players.length, 1, '10 yaş kategorisine girmeli'); assert.strictEqual(c8.players.length, 0);
assert.ok(!cz.cats.some(c => c.kind === 'gr'), 'KATEGORİSİZ kalmamalı');
console.log('test_tsf_sablon OK');
