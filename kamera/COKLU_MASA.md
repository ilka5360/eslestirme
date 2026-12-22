# Çok masa: 5 maçı aynı anda izleme ve yayınlama

Her masada Satranç Kamera açık bir telefon durur. Bilgisayar bütün masaları tek sayfada gösterir ve seçtiklerinizi aynı Lichess yayınında gönderir. Telefonlar ve bilgisayar aynı Wi-Fi'da olmalı.

## Kurulum (bir kez)
1. `SatrancMasalari.zip` dosyasını bilgisayarda bir klasöre çıkarın.
2. `coklu_masa_ac.pyw` dosyasına çift tıklayın. Sayfa tarayıcıda açılır. Windows ağ izni sorarsa "Özel ağlar" için izin verin.
3. **Lichess ayarları**'na yayının adını ve jetonu girin. Jeton yalnız bu bilgisayarda gerekir, telefonlara girmeyin.
4. Telefonlarda Lichess gönderimini kapalı tutun. Açık kalan telefon varsa sayfa o masada uyarır.

## Telefon ekleme
1. Telefonda uygulamayı açın, Başlat'a basın. **Diğer > Bilgisayardan yönet**'teki adresi ve PIN'i görün.
2. Sayfada **Telefon ekle**'ye basın. Bulunan telefonu seçin ya da adresi yazın, PIN'i girip **Ekle**'ye basın.
3. **Oyuncular** düğmesinden adları ve masa numarasını girin.

Masalar hatırlanır. Telefonun adresi sonradan değişirse Telefon ekle > Telefonları bul onu PIN'inden tanıyıp yeniden bağlar.

## Yayın
- Siz seçmeden hiçbir oyun gönderilmez. Masadaki **Lichess'te yayınla** o masayı, **Hepsini yayınla** hepsini gönderir.
- **Gecikme** 1, 5, 10, 15 ya da 30 dakika seçilebilir. Gecikme dolana kadar programı kapatmayın, bekleyen hamleler gitmez.
- **Yeni tur**: yeni oyunlar başlamadan önce basın. Süren oyunlar eski turda kalır, yeni başlayanlar yeni turda çıkar.
- **Yeni turnuva yayını** (Lichess ayarları içinde) Lichess'te yepyeni bir yayın açar.
- Kural dışı bir hamleden sonra oyun Lichess'te ayrı bir tahta olarak, gerçek konumdan sürer. Eski tahta da turda kalır.

## Video kaydı
1. Üstteki **Video** satırından çözünürlüğü seçin: 480p (saatte yaklaşık 0,5 GB), 720p (1 GB) ya da 1080p (2 GB). Seçim bir sonraki kayıtta geçerli olur.
2. Masadaki **Video kaydını başlat** o masayı, **Hepsini kaydet** bütün masaları kaydeder. Kayıt siz durdurana kadar sürer. Telefonda takip başlamış (Başlat'a basılmış) olmalı.
3. **Videoları izle** bütün videoları listeler. **İzle**'ye basınca video sayfada açılır, hızlı oynatılabilir.

Kaydı telefon yapar ve kendinde saklar. **Biten videoları bu bilgisayara da kopyala** işaretliyse (başlangıçta işaretlidir) biten video birkaç dakika içinde programın yanındaki `videolar` klasörüne de gelir. Kopyalama sırasında Wi-Fi koparsa kaldığı yerden sürer. Yer açmak için listeden telefondaki ya da bilgisayardaki kopyayı silebilirsiniz. Ses kaydedilmez. Video için telefonda 0.14 ya da daha yeni sürüm gerekir.

## Yanlış okunan tahtayı düzeltme
1. Masadaki **Tahtayı düzelt**'e basın. Tek telefonun kendi sayfasında da aynı düğme var.
2. Taşı seçip kareye tıklayın ya da tahtadaki taşı sürükleyin. Sağ tık ya da **Kareyi boşalt** taşı kaldırır. Yandaki kamera görüntüsüne bakarak düzeltebilirsiniz.
3. Sıranın kimde olduğunu seçip **Uygula**'ya basın. O sırada tahtanın üstünde el olmasın.

Önceki hamleler telefondaki kayıtta kalır. Lichess'te oyun düzeltilen konumdan yeni bir tahta olarak sürer. Eski telefon sürümünde (0.12 ve öncesi) sıra değiştirilemez.

## Masayı kapatma
Masanın köşesindeki **×** o masayı ekrandan kaldırır, **Biten masaları kapat** sonucu belli olanların hepsini kaldırır. O ana kadarki hamleler, gecikmeli olanlar dahil, yine gönderilir. Alttaki **Masa N aç** ile geri getirebilirsiniz.

## Uyarılar
Masa kırmızı çerçeveyle işaretlenir ve bilgisayar bip sesi verir (ses için sayfaya bir kez tıklamış olmalısınız):
- telefona 10 saniyedir ulaşılamıyor,
- kameradan görüntü gelmiyor,
- telefon kaydı ya da tahtanın önü 10 saniyeden uzun kapalı,
- video kaydı kendiliğinden durdu ya da telefonda yer azaldı,
- pil %20 veya altında ve telefon şarjda değil.

Bağlantı uyarısı her sürümde çalışır. Kamera, kayma ve pil uyarıları telefonda yeni sürümü ister.
