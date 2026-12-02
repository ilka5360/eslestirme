const { assert, t, done } = require('./_h');
const Y = require('../js/tmyon.js');
console.log('T-TAKIM-YONERGE: 2024-2025 Rize Küçükler-Yıldızlar takım yarışması yönergesi');
const r = Y.parse(require('./fix_takim_yonerge_items.json'));
t('turnuva bilgileri', () => { assert.equal(r.ok, true); assert.equal(r.info.name, '2024 – 2025 Öğretim Yılı Okullar Arası Mahalli Rize Küçükler-Yıldızlar Satranç Yarışması'); assert.equal(r.info.date, '2025-02-18'); assert.equal(r.info.dateEnd, '2025-02-19'); assert.equal(r.info.place, 'Yenişehir Spor Salonu'); assert.equal(r.info.tempo, '45+30'); assert.equal(r.info.deadline, '2025-02-14 17:00'); assert.equal(r.info.season, 2024); });
t('yönetim ve süreler', () => { assert.equal(r.info.director, 'Ulvi Güzel'); assert.equal(r.info.directorTel, '0554 3926689'); assert.equal(r.info.forfeitMin, 15); assert.equal(r.info.lineupMin, 30); assert.equal(r.info.minPlayers, 4); assert.equal(r.info.maxPlayers, 6); assert.equal(r.info.organizer, 'Rize GSİM & Rize Satranç İl Temsilciliği'); });
t('4 kategori ve doğum aralıkları', () => { assert.deepEqual(r.cats.map(c => [c.name, c.female, c.birthMin, c.birthMax]), [['Küçükler Genel', false, '2013-01-01', '2014-12-31'], ['Küçükler Kız', true, '2013-01-01', '2014-12-31'], ['Yıldızlar Genel', false, '2010-09-01', '2012-12-31'], ['Yıldızlar Kız', true, '2010-09-01', '2012-12-31']]); });
t('tur tablosu (8.2)', () => { assert.deepEqual(r.sysTable.map(x => [x.min, x.max, x.type, x.rMin, x.rMax]), [[2, 4, 'cift-berger', 2, 6], [5, 8, 'berger', 5, 7], [9, 16, 'isvicre', 5, 5], [17, 64, 'isvicre', 6, 6], [65, null, 'isvicre', 7, 7]]); });
t('program: kayıt, teknik toplantı, 6 tur, ödül', () => {
  assert.equal(r.schedule.length, 11); assert.deepEqual(r.schedule.filter(e => e.round).map(e => e.d + ' ' + e.t), ['2025-02-18 10:30', '2025-02-18 13:30', '2025-02-18 16:30', '2025-02-19 10:30', '2025-02-19 13:30', '2025-02-19 16:30']);
  assert.equal(r.schedule[0].t, '08:30'); assert.equal(r.schedule[0].t2, '09:15'); assert.equal(r.schedule[1].label, 'Teknik Toplantı'); assert.equal(r.schedule[10].label, 'ÖDÜL TÖRENİ'); assert.equal(r.schedule[10].d, '2025-02-19'); });
t('yönerge olmayan PDF reddedilir', () => { const x = Y.parse([{ w: 595, h: 842, items: [{ s: 'Merhaba', x: 50, y: 700, w: 40 }] }]); assert.equal(x.ok, false); });
done('test_takim_yonerge');
