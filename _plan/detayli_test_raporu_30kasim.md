# Detaylı Test Raporu (30.11.2026) — v90/v91

Girdi: `uploads` altındaki 61 SM `.TUNx` dosyası (alt klasörler dahil). 674→337 tur karşılaştırması, her tur hem 'sm' hem 'fide2026' modunda yeniden eşlendi ve SM dosyasındaki eşleşmeyle karşılaştırıldı.

## 1. Dosya okuma
- 61 dosyanın 61'i okundu, okuma hatası 0.
- **Hata bulundu ve düzeltildi (v91):** `ÖĞRETMENLER GÜNÜ/10_yas_on_kayit.TUNx` dosyasında 25 sporcu var ama turlarda 26, 36, 38, 40 numaralı olmayan sporculara referans var (SM'de silinmiş sporcu izi). Okuyucu bunu yakalamıyordu, 3. tur eşlenirken `buildHistory` çöküyordu. Artık o kayıtlar atlanıyor, eşi sıfır puanlı bye'a dönüyor, uyarı veriliyor. Yeni test eklendi.
- Dosya, kendi içinde tutarsız olduğu için 6 turun hiçbiri SM ile karşılaştırılamıyor (beklenen).

## 2. Eşlendirme: SM karşılaştırması
| Mod | Birebir aynı tur | Toplam |
|---|---|---|
| sm (varsayılan) | 314 | 337 |
| fide2026 | 315 | 337 |

- **v89 ile karşılaştırma:** 'sm' modu v89 ile 337 turun 337'sinde **aynı** sonuç veriyor (gerileme yok).
- **fide2026 modu:** 'sm'e göre iki turda SM ile aynı hale geliyor (`2 mart/10yas` 5. tur, `10 KIZ` 5. tur), bir turda yalnız renk farklı (`14_BASLANGIC` 1. tur, TPN paritesi).
- Birebir aynı olmayan 23 tur (ÖĞRETMENLER GÜNÜ/10_yas hariç) şu dosyalarda: 0f17799b-10_BASLANGIC (2, 5), 22e94144-RİZE GENEL_2 (3, 4, 5), b3568853-14_BASLANGIC (6), d1aad3d7-10_onkayit (4) ve ardeşen 10_onkayit (4), 2 mart/10yas (3, 5), 2 mart/8 yas (3), RİZE GENEL (3, 4, 5, 6), 10_baslangic madenciler (3), 7_baslangic (5), yaş grupları 2024/10 GENEL (5), 10 KIZ (3, 5), 9_kiz (5).
  - 15 turda kaynak SM dosyasının önceki turlarında hükmen veya sıfır puanlı tur var. Bu, daha önce "JaVaFo ile eşleştirilen dosyalar Gacrux'tan ayrışıyor" diye kabul ettiğimiz türden.
  - 8 turda önceki turlarda hükmen yok (örn. `2 mart/8 yas` 3. tur, `10yas` 3. tur, `madenciler/10` 3. tur). Bunlarda eşleşmelerin **kalitesi (puan farkı toplamı) SM ile aynı**, yalnızca eşit kaliteli adaylar arasındaki seçim farklı. Bu dosyaların hangi programla eşlendiği bilinmediği için ayrışma "hata" mı "başka motor" mu belli değil.
  - **İncelenmesi gereken iki tur:** `yaş grupları 2024/10 GENEL` 5. tur: SM'in eşleşmesi toplam puan farkı 2, bizimki 3. Yani bizim motor burada SM'den daha kötü. `yaş grupları 2024/10 KIZ` 3. tur: bizimki 1, SM'inki 2 (bizimki daha iyi). İlki gerçek bir motor farkı olabilir (son tur, topscorer/renk kuralı), ayrıntılı inceleme gerekiyor.

## 3. Dışa aktarma gidiş-dönüşü (TUNx yaz → oku)
- 60 dosyanın 57'sinde sporcu, rating, FIDE no ve tüm sonuç kayıtları birebir aynı.
- 3 dosyada fark yalnızca SM'in kayıt kodlaması: kaynakta `42/65534/3`, bizde `42/65534/0`; kaynakta `14/65535/0`, bizde `14/65535/9`; son turda eşlenmeyen sporcular için bizim eklediğimiz sıfır puanlı kayıtlar (SM'in bozuk dosya boyutu hatası vermemesi için gerekli). Veri kaybı yok.

## 4. Sıralama / eşitlik bozma
- Her dosya × tüm eşitlik bozma anahtarları (`TB_DEFS`) için `computeStandings`: sıralama satır sayısı hatası 0, NaN/sonsuz değer 0.

## 5. TRF
- 60 dosyada TRF üretimi hatasız; 001 satır sayısı sporcu sayısına eşit, satırlar tam genişlikte.

## 6. Birim testleri
- `bash testler/run_all.sh`: tümü geçti (v91 testi dahil).

## 7. Yapılmayanlar
- SM'in kendi sıralama çıktısı (PDF/ekran) ile standings karşılaştırması bu turda yapılmadı, çünkü dosyalarda SM'in hesaplanmış sıralaması yok.
- Gerçek tarayıcıda arayüz testi yapılmadı.
- `yaş grupları 2024/10 GENEL` 5. tur ayrıntılı incelemesi açık.
