/* Fotoğraftan okuma: OCR çıktısından sporcu satırı ayrıştırma ve yönerge sayfa öğesi dönüşümü (OCR motoru tarayıcıda çalışır) */
const { assert, t, done } = require('./_h');
const O = require('../js/ocr.js'), Y = require('../js/yonerge.js');
const METIN = `SPORCU LİSTESİ - 8 YAŞ VE ALTI

Sıra Adı Soyadı D.Yılı Kulübü

1. — İRHAN AYAZ BULUT 2018 RİZE
2. “ÖNER ASELDURU 2018 TRABZON
3 ŞEKER MEHMET KAAN 2017 RİZE
8. — DİZDAR YİĞİT 2018 RİZE 1250
9) AHMET YILMAZ 12.05.2016 ARTVİN SPOR 61558344848
|
Hakem: Ali Veli`;
t('başlık, başlık satırı ve boş/gürültü satırları sporcu sayılmaz', () => { assert.equal(O.parsePlayers(METIN).length, 5); });
t('Soyad Ad sırası: ilk sözcük soyad, kalanı ad; no, yıl, kulüp ayrılır', () => {
  const p = O.parsePlayers(METIN)[0];
  assert.deepEqual([p.no, p.surname, p.firstname, p.birthYear, p.club], ['1', 'İRHAN', 'AYAZ BULUT', 2018, 'RİZE']);
});
t('Ad Soyad sırası: son sözcük soyad', () => { const p = O.parsePlayers(METIN, 'as')[0]; assert.equal(p.surname, 'BULUT'); assert.equal(p.firstname, 'İRHAN AYAZ'); });
t('rating, tam doğum tarihi, TC ve çok sözcüklü kulüp okunur', () => {
  const l = O.parsePlayers(METIN);
  assert.equal(l[3].rating, 1250);
  assert.equal(l[4].birthDate, '2016-05-12'); assert.equal(l[4].tc, '61558344848'); assert.equal(l[4].club, 'ARTVİN SPOR');
});
t('yıl ve sıra numarası olmayan satır sporcu sayılmaz', () => { assert.equal(O.parseLine('AHMET YILMAZ RİZE'), null); assert.equal(O.parseLine('Hakem: Ali Veli'), null); });
t('toYonPages: OCR satırları 595 pt genişlikli sayfa öğelerine çevrilir (y yukarı doğru)', () => {
  const ln = [{ bbox: { x0: 0, y0: 0, x1: 100, y1: 20 }, words: [{ text: 'RİZE', bbox: { x0: 10, y0: 0, x1: 60, y1: 20 } }] }];
  const p = O.toYonPages(ln, 1190, 1684)[0];
  assert.equal(p.w, 595); assert.equal(p.h, 842); assert.equal(p.items.length, 1);
  assert.ok(Math.abs(p.items[0].x - 5) < 1e-9 && p.items[0].y > 830);
});
t('yönerge ayrıştırıcı OCR sayfa öğelerinden başlık/tarih/yer bilgisini alır', () => {
  const words = (txt, y) => ({ bbox: { x0: 0, y0: y, x1: 1, y1: y + 20 }, words: txt.split(' ').map((s, i) => ({ text: s, bbox: { x0: 40 + i * 70, y0: y, x1: 100 + i * 70, y1: y + 20 } })) });
  const ln = [words('2 MART RİZE’NİN KURTULUŞU SATRANÇ TURNUVASI YÖNERGESİ', 20), words('1. TURNUVA BİLGİLERİ', 80),
    words('Rize Gençlik ve Spor İl Müdürlüğü tarafından, Rize ili, Merkez ilçesinde, 28.02-01.03.2026 tarihleri arasında, Rize Gençlik Merkezi Satranç Salonu’nda, İsviçre sistem ile, 35 dakika 30 saniye eklemeli zaman temposu kullanılarak', 120)];
  assert.doesNotThrow(() => Y.parse(O.toYonPages(ln, 1190, 1684)));
});
done('test_ocr');
