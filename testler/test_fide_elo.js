const { assert, M } = require('./_h');
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log('  ok  ' + n); } catch (e) { fail++; console.log('  HATA ' + n + '\n       ' + String(e.message).split('\n')[0]); } };
const done = () => { console.log(`T-FIDE: ${pass} geçti, ${fail} hata`); if (fail) process.exit(1); };
const zlib = require('zlib');
const RM = require('../js/ratingmatch.js');
console.log('T-FIDE: aylık Elo listesi (zip/txt akış okuma, FIDE No eşleme)');
const H = 'ID Number      Name                                                         Fed Sex Tit  WTit OTit           FOA NOV26 Gms K  B-day Flag';
const L = [
  "51667614       Ababay, Çymuça                                               TUR M                                1590  0   40 2012  i   ",
  "1401815        Aagaard, Jacob                                               DEN M   GM                           2429  0   10 1973      ",
  "34100001       Yilmaz, Ali                                                  TUR M                                    0   0   40 2010      ",
  "1074563        't Hart, Johan                                               NED M                                1829  0   40 1953  i   ",
];
const txt = [H, ...L, ''].join('\r\n');
const crc32 = (b) => { let c, crc = ~0; for (let i = 0; i < b.length; i++) { c = (crc ^ b[i]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; };
function mkZip(name, data, method) {
  const raw = Buffer.from(data), comp = method === 8 ? zlib.deflateRawSync(raw) : raw, nb = Buffer.from(name), crc = crc32(raw);
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(method, 10); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(0, 42);
  const off = lh.length + nb.length + comp.length, cdAll = Buffer.concat([cd, nb]);
  const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(cdAll.length, 12); eo.writeUInt32LE(off, 16);
  return Buffer.concat([lh, nb, comp, cdAll, eo]);
}
const file = (buf, name) => new File([buf], name);
const mk = () => {
  const c = M.newCategory('K');
  M.addPlayers(c, [
    { firstname: 'ÇYMUÇA', surname: 'ABABAY', fideNo: '51667614', elo: 1500 },
    { firstname: 'JACOB', surname: 'AAGAARD', fideNo: '1401815', elo: 2429 },
    { firstname: 'ALI', surname: 'YILMAZ', fideNo: '34100001', elo: 1200 },
    { firstname: 'AYSE', surname: 'LDOA', fideNo: '' },
    { firstname: 'ZEKI', surname: 'DEMIR', fideNo: '99999999' },
  ]);
  return c;
};
(async () => {
  for (const [nm, method] of [['deflate', 8], ['stored', 0]]) {
    await t(`zip (${nm}) okunur: TUR + istenen yabancı ID tutulur, diğerleri atılır`, async () => {
      const r = await RM.readFideFile(file(mkZip('standard_rating_list.txt', txt, method), 'a.zip'), { fed: 'TUR', wanted: new Set(['1401815']) });
      assert.equal(r.month, 'NOV26'); assert.equal(r.total, 4);
      assert.deepEqual([...r.list.keys()].sort(), ['1401815', '34100001', '51667614']);
      assert.equal(r.list.get('51667614').rating, 1590); assert.equal(r.list.get('1401815').title, 'GM'); assert.equal(r.list.get('34100001').rating, 0);
    });
  }
  await t('düz .txt de okunur; başlık tanınmayan dosya reddedilir', async () => {
    const r = await RM.readFideFile(file(Buffer.from(txt), 'a.txt'), {}); assert.equal(r.list.size, 2);
    await assert.rejects(() => RM.readFideFile(file(Buffer.from('foo\nbar\n'), 'x.txt'), {}), /FIDE standart/);
    await assert.rejects(() => RM.readFideFile(file(Buffer.from('xyz'), 'x.zip'), {}), /zip/);
  });
  await t('fideRows: değişen/aynı/puansız/listede yok/FIDE No yok; uygula + geri al', async () => {
    const fide = await RM.readFideFile(file(Buffer.from(txt), 'a.txt'), { wanted: new Set(['1401815']) });
    const c = mk(), rows = RM.fideRows([c], fide), by = (s) => rows.find(r => r.p.surname === s);
    assert.equal(by('ABABAY').status, 'degisecek'); assert.equal(by('ABABAY').newElo, 1590); assert(by('ABABAY').apply);
    assert.equal(by('AAGAARD').status, 'ayni');
    assert.equal(by('YILMAZ').status, 'puansiz');
    assert.equal(by('LDOA').status, 'fideno-yok'); assert.equal(by('DEMIR').status, 'listede-yok');
    const res = RM.applyMatches([c], rows, { src: 'fide:NOV26' });
    assert.equal(res.updated, 1); assert.equal(c.players.find(p => p.surname === 'ABABAY').elo, 1590);
    assert.equal(c.players.find(p => p.surname === 'YILMAZ').elo, 1200);        // puansız: mevcut korunur
    assert.equal(RM.undoBatch([c], res.batch), 1); assert.equal(c.players.find(p => p.surname === 'ABABAY').elo, 1500);
    const w = mk(); w.players[0].surname = 'BAMBAM';
    assert.match(RM.fideRows([w], fide).find(r => r.p.surname === 'BAMBAM').warn, /ad uyuşmuyor/);   // ad uyuşmazlığı otomatik seçilmez
  });
  await t('güncellik: liste ayı takvim ayıyla aynıysa güncel, değilse eski, yoksa yok', () => {
    assert.equal(RM.fideStatus(null), 'yok');
    assert.equal(RM.fideStatus({ month: 'NOV26' }, new Date(2026, 10, 29)), 'guncel');
    assert.equal(RM.fideStatus({ month: 'NOV26' }, new Date(2026, 11, 2)), 'eski');
    assert.equal(RM.fideStatus({ month: 'DEC25' }, new Date(2026, 11, 2)), 'eski');          // yıl da denetlenir
    assert.equal(RM.fideStatus({ month: 'bozuk' }, new Date(2026, 11, 2)), 'eski');
  });
  await t('liste saklama: kaydet/yükle gidiş-dönüş', () => {
    const mem = {}; const ls = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
    const f = { month: 'NOV26', at: 5, total: 3, list: new Map([['1', { id: '1', rating: 1500, name: 'A, B', fed: 'TUR', title: '', born: 2010 }]]) };
    assert(RM.saveFide(f, ls)); const g = RM.loadFide(ls); assert.equal(g.month, 'NOV26'); assert.equal(g.list.get('1').rating, 1500);
    assert.equal(RM.loadFide({ getItem: () => 'bozuk{' }), null);
  });
  done();
})().catch(e => { console.error(e); process.exit(1); });
