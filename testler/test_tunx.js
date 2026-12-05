/* Swiss-Manager .TUNx okuyucu: gerçek dosyalardan sporcu, eşleşme, sonuç ve başlık bilgisi */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
for (const [dosya, ad, n, tur, tempo, sistem] of [['sm_kiz.TUNx', 'YURTLİG SATRANÇ TURNUVASI', 6, 3, '15+0', 'swiss'], ['sm_acik.TUNx', 'RİZE ATATÜRK HAFTASI SATRANÇ TURNUVASI', 25, 6, '35+30 EKLEMELİ TEMPO', 'swiss']]) {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, dosya))));
  t(dosya + ': başlık ve sayılar', () => { assert.equal(px.meta.name, ad); assert.equal(px.players.length, n); assert.equal(px.rounds.length, tur); assert.equal(px.meta.tempo, tempo); assert.equal(px.times.length >= tur - 1, true); });
  const r = T.toCategory(M, px), c = r.cat;
  t(dosya + ': kategori SM ile aynı numara ve eşleşmeleri taşır', () => {
    assert.equal(c.system, sistem); assert.equal(c.rounds.length, tur); assert.equal(c.started, true);
    const no = new Map(c.players.map(p => [p.id, p.no]));
    c.rounds.forEach((rd, i) => assert.equal(rd.pairings.map(p => no.get(p.w) + '-' + no.get(p.b)).sort().join(' '), px.rounds[i].filter(g => g[1] < 1000).map(g => g[0] + '-' + g[1]).sort().join(' ')));
    assert.equal(new Set(c.players.map(p => p.no)).size, n);
  });
  t(dosya + ': sıralama hesaplanır', () => {
    const st = E.computeStandings({ players: c.players, rounds: c.rounds, settings: c.settings, system: c.system }, c.settings.tbSwiss);
    assert.equal(st.length || (st.rows || []).length, n);
  });
}
t('soyadında (2019) gibi ek olan sporcular (8 yaş): 34 sporcu, ad/soyad ve UKD doğru', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_8yas.TUNx'))));
  assert.equal(px.players.length, 34);
  const a = px.players[15], b = px.players[33];
  assert.deepEqual([a.surname, a.firstname, a.elo, a.rating, a.birthDate], ['UZUN (2019)', 'GÜNALP', 0, 1004, '2019-06-04']);
  assert.deepEqual([b.surname, b.firstname, b.elo, b.rating], ['UZUN (2020)', 'GÜNALP', 0, 0]);
});
t('turnuva bilgileri (yer, düzenleyen, hakemler, e-posta, web, tarih) içe aktarılır', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_8yas.TUNx'))));
  const inf = T.toCategory(M, px).info;
  assert.equal(inf.place, 'Gençlik Merkezi'); assert.equal(inf.organizer, 'Rize GSİM, Rize Satranç İl Temsilciliği'); assert.equal(inf.email, 'rize@tsf.org.tr');
  assert.equal(inf.web, 'rize.tsf.org.tr'); assert.equal(inf.federation, 'TUR'); assert.equal(inf.date, '2026-12-05'); assert.equal(inf.dateEnd, '2026-12-06'); assert(/Derya/.test(inf.referees));
});
const O = require('../js/tunxout.js');
for (const dosya of ['sm_kiz.TUNx', 'sm_acik.TUNx']) {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, dosya)))), c = T.toCategory(M, px).cat;
  c.schedule = { rounds: [{ d: '2026-12-05', t: '10:00' }, { d: '2026-12-05', t: '12:30' }, { d: '2026-12-06', t: '10:00' }] };
  const out = O.build(c, { name: 'DENEME TURNUVASI', place: 'Rize', arbiter: 'Hakem', tempo: '15+0', date: '2026-12-05', dateEnd: '2026-12-06' });
  t(dosya + ': Eşle → .TUNx → yeniden okuma aynı', () => {
    const p2 = T.parse(out);
    assert.equal(p2.meta.name, 'DENEME TURNUVASI'); assert.equal(p2.meta.tempo, '15+0');
    assert.equal(JSON.stringify(p2.rounds), JSON.stringify(px.rounds));
    assert.deepEqual(p2.players.map(p => [p.surname, p.firstname, p.elo, p.rating, p.club, p.tc]), px.players.map(p => [p.surname, p.firstname, p.elo, p.rating, p.club, p.tc]));
  });
  t(dosya + ': bölüm konumları (d3) ve tarih alanları doğru', () => {
    const dv = new DataView(out.buffer, out.byteOffset, out.byteLength), pos = {};
    for (let i = 0; i + 4 <= out.length; i++) if (out[i + 1] === 0xff && out[i + 2] === 0x89 && out[i + 3] === 0x44) pos[out[i]] = i;
    const d3 = pos[0xd3] + 4;
    assert.deepEqual([dv.getUint32(d3, true), dv.getUint32(d3 + 4, true), dv.getUint32(d3 + 8, true), dv.getUint32(d3 + 12, true)], [pos[0xa3], pos[0xa5], pos[0xb3], pos[0xd3]]);
    assert.equal(out.length, pos[0xd3] + 36);
    assert.equal(dv.getUint32(pos[0x95] + 11, true), 20261205); assert.equal(dv.getUint32(pos[0x95] + 17, true), 20261206);
  });
}
t('FIDE No, cinsiyet, doğum tarihi, federasyon .TUNx içinde taşınır', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_kiz.TUNx')))), c = T.toCategory(M, px).cat;
  Object.assign(c.players[0], { fed: 'TUR', fideNo: '123456789', birthDate: '2012-03-05', female: true, elo: 1500 });
  c.players[1].female = false;
  const p2 = T.parse(O.build(c, { name: 'X', date: '2026-12-05' }));
  const q = p2.players[0];
  assert.equal(q.fed, 'TUR'); assert.equal(q.fideNo, 123456789); assert.equal(q.birthDate, '2012-03-05'); assert.equal(q.female, true); assert.equal(q.elo, 1500);
  assert.equal(p2.players[1].female, false); assert.equal(p2.players.length, px.players.length);
  assert.equal(JSON.stringify(p2.rounds), JSON.stringify(px.rounds));
});
t('eşleşmeyen sporcu her turda 0 puanlı kayıtla yazılır (SM her sporcuyu bekler)', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx')))), c = T.toCategory(M, px).cat;
  const last = c.rounds[c.rounds.length - 1]; last.pairings = last.pairings.slice(0, -1); last.byes = [];
  const p2 = T.parse(O.build(c, { name: 'X', date: '2026-12-05' })), r = p2.rounds[p2.rounds.length - 1];
  const s = new Set(); r.forEach(g => { s.add(g[0]); if (g[1] < 60000) s.add(g[1]); });
  assert.equal(s.size, c.players.length);
});
t('a3 tur kayıt sayısı b3 ile aynı (SM denetler)', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx')))), c = T.toCategory(M, px).cat;
  const last = c.rounds[c.rounds.length - 1]; last.pairings = last.pairings.slice(0, -1); last.byes = [];
  const out = O.build(c, { name: 'X', date: '2026-12-05' }), p2 = T.parse(out);
  let a = 0; while (!(out[a] === 0xa3 && out[a + 1] === 255 && out[a + 2] === 0x89)) a++;
  let p = a + 4; p2.rounds.forEach(r => { assert.equal(out[p + 48] + (out[p + 49] << 8), r.length); p += 118; });
});
t('TC boş ya da sıfırsa dosyada boş yazılır (SM aynı kimlik no uyarısı vermesin) ve geri okunur', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_kiz.TUNx')))), c = T.toCategory(M, px).cat;
  c.players[0].tc = '00000000000'; c.players[1].tc = ''; const keep = c.players[2].tc;
  const p2 = T.parse(O.build(c, { name: 'X', date: '2026-12-05' }));
  assert.equal(p2.players.length, px.players.length); assert.equal(p2.players[0].tc, ''); assert.equal(p2.players[1].tc, ''); assert.equal(p2.players[2].tc, keep);
});
t('çift hükmen (-/-) SM koduyla yazılır ve geri okunur (eşleşme sonucu boş kalmaz)', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_kiz.TUNx')))), c = T.toCategory(M, px).cat;
  c.rounds[0].pairings[0].result = '--';
  const p2 = T.toCategory(M, T.parse(O.build(c, { name: 'X', date: '2026-12-05' }))).cat;
  assert.equal(p2.rounds[0].pairings[0].result, '--');
});
t('yarım puanlık bye SM dosyasına 0 puanlı yazılır ve uyarı verilir (SM yarım bye kodu bilinmiyor)', () => {
  const c = T.toCategory(M, T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_kiz.TUNx'))))).cat;
  const rd = c.rounds[0], pr = rd.pairings.pop(); rd.byes = [{ p: pr.w, type: 'half' }, { p: pr.b, type: 'zero' }];
  const w = O.warnings(c); assert.equal(w.length, 1); assert.ok(/yarım puanlık bye/.test(w[0]) && /1\. tur/.test(w[0]));
  const back = T.toCategory(M, T.parse(O.build(c, { name: 'X', date: '2026-12-05' }))).cat;
  assert.ok(back.rounds[0].byes.every(b => b.type === 'zero'));
});
t('geçersiz dosya anlaşılır hata verir', () => { assert.throws(() => T.parse(new Uint8Array([1, 2, 3, 4, 5])), /Swiss-Manager/); });
t('dosyada olmayan sporcu numarasına referans: okuma çökmez, uyarı verir, sonraki tur eşlenir', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_acik.TUNx'))));
  px.rounds[1] = px.rounds[1].concat([[99, 65535, 9], [98, 3, 0]]);
  const r = T.toCategory(M, px);
  assert.ok(r.warnings.length >= 2);
  const c = r.cat; c.rounds = c.rounds.slice(0, 3);
  assert.doesNotThrow(() => M.pairRound(c, 4));
});
t('boş kulüp/federasyonlu 49 sporculu dosya: tüm sporcular, isim, doğum ve eşleşmeler okunur (kayıt kayması yok)', () => {
  const px = T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_8yas_bos_kulup.TUNx'))));
  assert.equal(px.players.length, 49);
  const r = T.toCategory(M, px), c = r.cat;
  assert.equal(r.warnings.length, 0); assert.equal(c.system, 'swiss'); assert.equal(c.rounds.length, 6);
  assert.equal(c.players[0].surname, 'İRHAN'); assert.equal(c.players[2].surname, 'ÖNER'); assert.equal(c.players[48].surname, 'ZENGİN');
  assert.ok(c.players.every(p => p.club === '' && /^\d{4}-\d\d-\d\d$/.test(p.birthDate)));
});
done('test_tunx');
