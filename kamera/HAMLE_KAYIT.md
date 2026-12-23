# Faz 1: Tahtadan hamle kaydı

`hamle_kayit.py` kamerayı izler, her hamleyi bulur ve `oyun.pgn` dosyasına yazar. Saat bu fazda yok.

## Kurulum (bir kez)

```
pip install opencv-python numpy chess
```

Kalibrasyon artık otomatik: kalibrasyon yoksa program açılışta tahtayı görüntünün herhangi bir yerinde kendisi arar (tahtanın kadrajı doldurması gerekmez; başlangıç dizilişinde ortadaki boş sıralar yeterli). Ayrıca **b** tuşuna her basıldığında program tahtanın kare köşelerini kendisi bulur ve `kalibrasyon.json` dosyasını günceller. Kamera ya da tahta biraz kaysa da **b** ile düzelir. Tek şart: tahta kadrajı doldurmalı ya da önceki kalibrasyon gerçek yerine yarım kareden yakın olmalı. Bulamazsa `kamera_test.py` ile **k** tuşuyla köşeleri kabaca tıklayın, sonra **a** ile otomatik iyileştirin.

## Çalıştırma

```
python hamle_kayit.py
```

(`--kamera` verilmezse `oto`: program telefon kamerasını ve USB kamerayı kendisi bulur. Hepsini görmek için `python kamera.py`. Elle vermek için: `--kamera 1` (USB), `--kamera 192.168.1.107` ya da `--kamera http://.../video` (telefon).)

Oyuncu adları için: `--beyaz-adi "Ali" --siyah-adi "Veli"`

Beyazın ekranın hangi tarafında olduğunu program **b** tuşunda başlangıç dizilişinden kendisi bulur. Elle vermek isterseniz: `--beyaz sol / sag / alt / ust`.

## Oyun sırasında

1. Taşları başlangıç dizilişine dizin, elinizi kadrajdan çekin.
2. **b** tuşuna basın. Program bu görüntüden boş, beyaz ve siyah kareleri öğrenir. Ekranın altında "şüphe: ..." yazarsa o karelere bakın (taş tam ortada mı, gölge var mı) ve tekrar **b** basın.
3. Normal oynayın. El kadrajdan çekilip görüntü durgunlaşınca hamle kaydedilir ve ekranda görünür (yaklaşık 1 saniye). Program bir hamleyi ancak iki ayrı kontrolde aynı sonucu bulursa ve hamleden sonra tahtada açıklanamayan kare kalmıyorsa yazar. El, kol ya da gölge kadrajdayken "tahta karışık" der ve bekler.
   Kayıt yine de bozulursa (hayalet hamle), program birkaç saniye içinde tahtadaki gerçek konumu arar ve yanlış hamleleri kendisi siler ("Otomatik düzeltme" mesajı).
   Aynı renk üst üste iki hamle yaparsa: birinci hamle kaydedilir, ikinci için ekranda "SIRA DIŞI HAMLE: ... geri alın" uyarısı çıkar. İkinci hamle tahtada geri alınırsa "Sıra dışı hamle geri alındı, tahta doğru. Devam." yazar. Geri alınmaz da oyun sürerse (rakip bu konumda hamlesini yaparsa) sıra dışı hamle kayda işaretli yazılır (bkz. "Oyun sonu ve kural dışı hamleler").
   Oyuncu kaydedilmiş son hamlesini tahtada geri alırsa (fikrini değiştirirse) program bunu görür ve hamleyi kayıttan da siler ("Son hamle geri alındı" mesajı).
   Oyuncular taşları kımıldatıp düzeltirse program bunu kısa sürede yeni hali olarak kabul eder.
   Tahtanın kenar karesine uzun süre bir cisim konursa (örn. alınan taş) program onu birkaç kontrol sonra yok sayar ve ekranda "Fazladan cisim: a4 (alınan taşları tahta dışına koyun)" yazar. Yine de alınan taşları tahtanın dışına koymak en sağlamıdır.
4. Yanlış bir hamle kaydedilirse **u** ile geri alın. Taşları da tahtada geri alıp hamleyi tekrar yapın.
5. Program bir hamleyi kaçırdıysa ya da ekranda "Uyumsuz: ..." yazıyorsa: gerekirse **u** ile yanlış hamleyi geri alın, sonra **m** tuşuna basıp komut penceresine doğru hamleyi yazın (örn. `Nf3`, `exd5`, `O-O`; birden fazlaysa boşlukla). Tahtadaki taşlara dokunmanız gerekmez.
6. **q** ile çıkın. Oyun `oyun.pgn` dosyasındadır; Lichess'e (Analiz > PGN yükle) yapıştırıp kontrol edebilirsiniz.

## Ara bir konumdan başlamak

Program taşların yalnızca rengini görür (türünü görmez). Bu yüzden ara konumu bir kez söylemeniz gerekir; sonrasını kendisi takip eder.

- **Önceki oyuna devam:** `python hamle_kayit.py --kamera ... --devam oyun.pgn`. Taşları PGN'in son konumuna dizip **b** basın. Yeni hamleler aynı oyunun devamı olarak yazılır.
- **Herhangi bir konum:** Lichess'te *Tahta düzenleyici* ile konumu kurun, alttaki FEN'i kopyalayın. Program açıkken **p** tuşuna basıp komut penceresine yapıştırın (ya da başlatırken `--fen "..."`). Yalnızca taş dizilişini yapıştırırsanız program sıranın kimde olduğunu sorar.
- Program öğrenirken gördüğü renkleri girilen konumla karşılaştırır. Uymayan kare varsa "DIKKAT: d4 girilen konuma uymuyor" yazar. Taşı düzeltip **b**'ye ya da FEN'i düzeltip **p**'ye tekrar basın.

## Terfi

Kamera taşın türünü değil yalnızca rengini görür. Bu yüzden terfi önce **vezir** olarak yazılır ve ekranda "TERFI: vezir yazildi" uyarısı çıkar. Başka taş seçildiyse tuşla düzeltin: **k** = kale, **f** = fil, **a** = at (**v** = vezir). Düzeltme sonraki hamlelerden sonra da yapılabilir. Telefon, bilgisayardaki sayfa ve Windows programı terfi olunca "tahtadaki taş hangisi?" diye kendisi sorar.
Terfi edilen taş sonra yalnızca o taşın yapabileceği bir hamle yaparsa (örn. at sıçrayışı), program bunu kendisi fark edip terfiyi düzeltir.

## Yeni oyun

Taşlar başlangıç dizilişine geri dizilip birkaç saniye beklenirse program "YENI OYUN" der ve kaydı sıfırlar. Önceki oyun `oyunlar` klasöründe kendi dosyasında kalır. Mat ve pat oyunu bitirir; ardından aynı şekilde yeni oyuna geçilir. 3 kez aynı konum ve 50 hamle kuralı oyunu bitirmez (FIDE kuralında beraberliği oyuncu ister): program büyük uyarı verir, PGN'e not düşer, oyun sürerse izlemeye devam eder.

## Oyun sonu ve kural dışı hamleler

- Mat ya da pat olunca tahtanın ortasında büyük **MAT! / PAT!** panosu çıkar ve kayıt durur. Taşlar toplanırken yanlış hamle yazılmaz. Kayıt hatalıysa **u** ile geri alınır ve izleme sürer.
Program hakem değil, izleme ve yayın aracıdır: uyarır, kayda not düşer, oyunu durdurmaz.

- Kurallara aykırı bir hamle yapılırsa (örn. vezir f6'dan h5'e, rok hakkı yokken rok) "KURAL DISI HAMLE: ..." büyük uyarısı çıkar ve hamle tahtada nasıl görünüyorsa hemen (iki kontrolde, ~1 sn) kayda yazılır, yanına `{ KURAL DISI HAMLE: ... }` notu düşülür. Oyun durmaz, takip sürer.
- Sıra dışı hamle de aynı şekilde yazılır; atlanan hamle `--` ile gösterilir (örn. `12. -- d5 { SIRA DISI ... } 13. exd5`).
- Oyuncu hamleyi düzeltirse (taşı geri koyarsa) kayıttan da silinir ("Son hamle geri alındı").
- Kamera bir hamleyi geç görüp rakibinkini sıra dışı sanırsa, gecikmiş hamle görülünce sıra kendiliğinden düzelir. Taş bir ara karede durup ilerlerse (a7-a6 ... a5) tek hamle (a5) olarak düzeltilir.
- Program ekranındaki hamle listesinde bu hamleler kırmızı ve altı çizili görünür.
- Oyuncular çok hızlı oynarsa (rakip, ilk hamleden sonra el kadrajdan çıkmadan oynarsa) program iki hamleyi birlikte görür ve ikisini de doğru sırayla kaydeder. Ara konum ekranda görünmez ama kayıt doğrudur.

## Ekrandaki işaretler

- Beyaz / siyah nokta: programın o karede gördüğü taş.
- Yeşil çerçeve: beklenen konumla uyumlu. Kırmızı çerçeve: uyumsuz, yani o kareyi yanlış görüyor ya da henüz kaydedilmemiş bir hamle var.

## Yan kareye taşan taşlar

Kamera tam tepede olmadığı için uzun taşların (şah, vezir, fil) başı görüntüde yan kareye taşar. Program boş tahtanın görünüşünü öğrenir ('b' anında, sonra boş kalan karelerle tazeler) ve her taşın kapladığı alanı bulur. Bir parça bir karenin ortasına hiç değmiyorsa ve aynı parçanın daha büyük kısmı yandaki karede duruyorsa, o kısım taşma sayılır ve değerlendirmeye alınmaz. Böylece taş, en çok kapladığı (tabanının durduğu) karede görünür. Kapatmak için `--tasma kapali`.

## Satranç saati (Faz 2)

Kamera saati de görüyorsa program saati kendisi bulur ve okur (ek ayar gerekmez, `saat.py`).

- Saat tahtanın yanında, kamerada görünür olmalı. Program tahtanın dışında, koyu çerçeveli açık gri LCD ekranı arar. Bulunca konumu `kalibrasyon.json` içine `saat_ekrani` olarak yazar. 90° dönük ya da eğik duran saat de okunur; saat ya da kamera kayarsa ekran yeniden aranır. Ekran, küçük çözünürlükte (640x480) en az 12 piksel yükseklikte görünmeli.
- Hangi göstergenin beyaza ait olduğunu tahtadaki beyazın yönünden bulur. Yanıp sönen iki nokta (saati işleyen taraf) tahtadaki sırayla uyuşmazsa eşleştirmeyi kendisi çevirir.
- Hamleyi yapanın saati rakip düşünürken durur. Program bu donmuş değeri o hamlenin süresi olarak PGN'e `[%clk 0:45:00]` biçiminde yazar (Lichess canlı yayını bunu gösterir).
- Ekranın altında `Saat  Beyaz 0:47   Siyah 0:51` satırı görünür. `*` işareti saati işleyen tarafı gösterir.
- DGT 2010, 20 dakikanın üstünde H:MM gösterir (saniye yok). Bu yüzden 20 dakikanın üstünde süreler dakika hassasiyetindedir, 20 dakikanın altında saniyeli okunur (M:SS).
- Saat bulunamazsa: `kamera_test.py` ile `k` yapıp saat ekranının iki köşesini işaretleyin; program o alanda arar. Saati okutmak istemezseniz `--saat yok`.
- **Sanal saat:** `--saat sanal --sure 10 --ekleme 5` saati görüntüden okumaz. Beyazın ilk hamlesiyle başlar, her hamlede oynayanın saati durur, ekleme alır ve rakibinki işler. Süre `10` (dakika), `4:30` ya da `1:30:00` yazılır. Geri alınan hamlede saat de geri döner. Duraklatınca ve oyun bitince durur. Süre bitince 0:00 gösterir, oyunu bitirmez. Hamle, kamera onu gördüğünde sayıldığı için gerçek saatle birkaç saniye fark olabilir; süreler "Sanal saati düzelt" ile elle düzeltilir.

## Kayıt (hata ayıklama için)

```
python hamle_kayit.py --kamera http://192.168.1.107:8080/video --kaydet
```

Her oyun `oyunlar` klasöründe kendi dosyalarına yazılır, hiçbir şeyin üzerine yazılmaz: `2026-12-19_21-29-03_oyun.pgn`. `--kaydet` (Kayıt al) ile aynı oyunun videoları da yanına yazılır: `..._tahta.mp4` (düzleştirilmiş tahta) ve `..._ham.mp4` (ham kamera, saat dahil). Yeni oyun başlayınca yeni dosyalar açılır. `oyun.pgn` ise canlı yayın için hep o anki oyunu tutar. Videoları kopyalamadan önce DURDUR'a basın, yoksa dosya yarım kalır. Programın her kararı da her zaman `gunluk.txt` dosyasına eklenir. Bu iki dosya, hataları birebir tekrar oynatıp düzeltmemi sağlar.

## Kamera yerleşimi notu

Son videoda 1. sıra (beyazın şahı, kaleleri) görüntünün alt kenarında yarı yarıya kesiliyor. Program şah hamlelerini yine de buldu ama kenardaki taşlar zor görünür. Telefonu biraz beyaz tarafına kaydırın ki tahtanın dört kenarında da 2–3 cm masa görünsün.

Taşları karelerin ortasına koymak da tanımayı belirgin şekilde kolaylaştırır.

## Hız

Program canlı kamerada her zaman en yeni kareyi işler, bu yüzden görüntü geriden gelmez. IP Webcam'de çözünürlüğü 1280x720 yapmak (Video preferences > Video resolution) hem telefonu hem bilgisayarı rahatlatır; tahta tanıma için bu yeterlidir.

## Bilinen sınırlar

- Terfide taş türü görüntüden ayırt edilmiyor, her zaman vezir yazılır.
- Kamera ya da tahta kayarsa hamleler bozulur: tahtanın köşelerini bantlayın.
- Işık çok değişirse **b** ile yeniden öğretin (konum o an doğruysa sorun olmaz, kayıt devam eder).

## Bana gönderin

Bir deneme oyunundan sonra:
- `oyunlar` klasöründeki o oyunun `_oyun.pgn`, `_tahta.mp4`, `_ham.mp4` dosyaları ve `gunluk.txt`
- Gerçekte oynanan hamleler (programın yazdığından farklıysa)
