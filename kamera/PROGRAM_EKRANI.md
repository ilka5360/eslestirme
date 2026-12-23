# Program ekranı

## Açma
Klasördeki **programi_ac.pyw** dosyasına çift tıklayın. Konsol açılmaz, doğrudan program ekranı gelir. Diğer yollar:
- **baslat.cmd** dosyasına çift tıklamak. Python'u kendisi bulur (Microsoft Store'un sahte python kısayolunu atlar), eksik paketleri kurar, hata olursa pencereyi açık tutar.
- Klasörün adres çubuğuna `cmd` yazıp Enter'a basmak, açılan pencerede `python arayuz.py` yazmak.

"Bu uygulama bilgisayarınızda çalışamıyor" uyarısı çıkarsa: baslat.cmd'yi Claude'un verdiği dosyayla değiştirin (elle yazılmış ya da eski baslat.bat/baslat.cmd'yi silin). Siyah pencerede "Python: ..." satırı hangi Python'un kullanıldığını gösterir. Uyarı yine çıkarsa programi_ac.pyw'ye çift tıklayın ve olanı (ekran görüntüsüyle) Claude'a bildirin.
Gerekenler, öncekiyle aynı: `pip install opencv-python chess numpy`. Ekran için ek bir şey gerekmez (Python'un kendi Tkinter'i kullanılır).

## Ayarlar (sağ üst)
- **Kamera:** `oto` bırakın (tak-çalıştır). Program sırayla en son çalışan kamerayı, aynı Wi-Fi'daki telefon kamerasını (IP Webcam ya da DroidCam açık olmalı) ve takılı USB kamerayı arar; bulduğunu hatırlar. **Bul** düğmesi bulunan kameraları listeler, istediğinizi seçebilirsiniz. Elle de yazılabilir: telefon adresi (`http://192.168.1.107:8080/video`), yalnız IP (`192.168.1.107`) ya da USB kamera numarası (`0`, `1`).
- **Beyaz taraf:** `oto` bırakın; program kendisi bulur.
- **Oyuncu adları ve PGN dosyası:** PGN'e yazılır.
- **Başlangıç konumu:** yeni oyun, önceki PGN'e devam ya da Lichess'ten kopyalanan FEN.
- **Sorun bildirme kaydı:** sorun olursa bana göndermek için tahta ve ham kamera videosunu kaydeder.
- **Test videosu:** boş bırakın. Doluysa kamera yerine o video oynatılır.

Ayarlar `ayarlar.json` dosyasında saklanır, bir sonraki açılışta hazır gelir.

## Kullanım
1. **BAŞLAT**.
2. Taşlar dizili ve el kadrajda değilken **Öğren / tahtayı bul (B)**.
3. Oynayın. Hamleler altta, uyarılar tahtanın üstünde büyük pano olarak görünür.
4. Bittiğinde **DURDUR**. Oyun PGN dosyasındadır. **PGN'i Lichess analizde aç** düğmesi PGN'i kopyalayıp Lichess'i açar.

## Maç videosu
**Video kaydını başlat** (BAŞLAT'tan sonra açılır) kameranın gördüğünü kaydeder, aynı düğme durdurur. Yanındaki kutudan çözünürlüğü seçin (480, 720, 1080; kameranın verdiğinden büyük olmaz). **Videolar** kayıtları listeler: çift tıklayınca video açılır. Dosyalar `videolar` klasöründedir. Ses kaydedilmez.

## Oyun sırasında
- **Son hamleyi geri al (U):** yanlış kaydedilen hamleyi siler (onay sorar).
- **Elle hamle:** kaçırılan hamleyi yazın (İngilizce harfler: `Nf3`, `exd5`, `O-O`), Enter.
- **Son terfi:** Vezir / Kale / Fil / At, son terfiyi düzeltir.
- **Yeni oyun:** kaydı sıfırlar, önceki oyunu ayrı bir PGN dosyasına saklar.
- **Bu konumdan başla:** FEN yapıştırıp herhangi bir konumdan devam.
- **Kamera testi / elle kalibrasyon:** kayıt durmuşken `kamera_test.py`'yi açar.

Klavye kısayolları (yazı kutusunda değilken): B, U, V, K, F, A.

## Tahta ve Kamera sekmeleri
- **Tahta** sekmesi, canlı yayın sitelerindeki oyun sayfasına benzer: solda dijital tahta (son hamle sarı-yeşil, şah çekilince şahın altı kırmızı), sağda koyu panelde üstte siyahın saati ve adı, ortada iki sütunlu hamle listesi, altta beyazın adı ve saati. Saati işleyen tarafın saati yeşil olur.
- Hamle listesinde bir hamleye tıklayınca o andaki konum gösterilir. ⏮ ◀ ▶ ⏭ düğmeleriyle gezilir, ⏭ canlıya döner. Gezinmek kaydı etkilemez.
- **Kamera** sekmesi, kameranın düzleştirilmiş görüntüsünü ve kare işaretlerini (yeşil = beklenenle aynı, kırmızı = farklı) gösterir. Sorun ararken buna bakın.
- İsimler sağdaki "Beyaz oyuncu / Siyah oyuncu" alanlarından gelir.

## Uyarılar
- KURAL DIŞI ya da SIRA DIŞI hamlede görüntünün altında büyük renkli bir uyarı şeridi çıkar, tahta görüntüsünün üstünde de büyük pano görünür. Durum değişse bile uyarı en az 5 saniye ekranda kalır (`hamle_kayit.py` içinde `UYARI_SURESI`).

## Saat

Kamera satranç saatini de görüyorsa üstteki durum satırında ve görüntünün altında iki saatin süresi görünür (`*` = saati işleyen taraf). Okunan süreler PGN'e `%clk` olarak yazılır. Ayrıntı: HAMLE_KAYIT.md, "Satranç saati" bölümü.

Ayarlar'daki **Saat** kutusundan seçilir: "Kameradan oku", "Sanal saat" (süre ve hamle başına ekleme yazılır, hamle yapıldıkça işler) ya da "Saat yok". Oyun sırasında da değiştirilebilir. "Sanal saati durdur / başlat" ve "Sanal saati düzelt" düğmeleri Oyun sırasında bölümündedir.

## Kamera bir kareyi yanlış görürse (oyunu durdurmadan)
Bazen ışık, gölge ya da taşma yüzünden boş bir kare dolu, dolu bir kare boş görünür (Kamera sekmesinde kırmızı işaret). Oyunu durdurmadan düzeltmek için:
- **Tek kare:** Tahta sekmesinde o kareye tıklayın, "kamera bu kareyi yanlış görüyor, düzelt"i seçin.
- **Hepsi:** "Hatalı kareleri düzelt (H)" düğmesi ya da H tuşu, şu an kırmızı olan bütün kareleri düzeltir.
Program o karenin şu anki görünüşünü, kayıttaki duruma (boş ya da taşlı) ait olarak yeniden öğrenir. Kayıt değişmez. Bunu el tahtanın üstünde değilken yapın. Kayıt yanlışsa (taş gerçekten başka yerdeyse) bu düğme değil, "Son hamleyi geri al" kullanılmalı.

## Kural uyarıları
- KURAL DIŞI ve SIRA DIŞI hamle: kırmızı/turuncu büyük uyarı (en az 5 sn). Oyun durmaz: hamle tahtada nasıl görünüyorsa hemen kayda notla yazılır, hamle listesinde kırmızı görünür. Oyuncu düzeltirse kayıt da düzelir.
- Aynı konum 2. kez oluşunca sarı uyarı: "bir kez daha olursa berabere". 3. kez oluşunca "3 KEZ AYNI KONUM: oyuncu isterse berabere" uyarısı çıkar, PGN'e not düşülür; oyun sürerse izleme devam eder.
- 50 hamle kuralı: son 10 hamlede sarı uyarıda kalan hamle sayısı görünür. 50 hamle dolunca "beraberlik istenebilir" uyarısı çıkar; oyun sürerse izleme devam eder.
- Mat ve pat da büyük panoyla gösterilir.



## Duraklat, konum düzeltme, günlük (20 Aralık)
- **DURAKLAT / DEVAM:** Hamle takibi durur, program ve kamera açık kalır. DEVAM'a basınca kayıtlı konumdan sürer. DURDUR'dan sonra "Başlangıç konumu" kendiliğinden "Önceki oyuna devam"a geçer, tekrar BAŞLAT'a basınca oyun baştan değil kaldığı yerden başlar (yeni oyun için "Yeni oyun" seçin).
- **Kayıt yanlışsa (tahtada olmayan taş görünüyor ya da olan taş yok):** Tahta sekmesinde kareye tıklayın, "Boş" ya da "Beyaz taş / Siyah taş > Şah, Vezir, Kale, Fil, At, Piyon" seçin. Hamle geçmişi silinmez, listede sarı "✎ a3: boş" satırı görünür, oyun buradan sürer. Yanlış düzeltmeyi "Son hamleyi geri al (U)" geri alır (düzeltmeden sonra hamle yoksa).
- **Kayıt doğru ama kamera yanlış görüyorsa:** aynı menüde "Kayıt doğru, kamera yanlış görüyor" ya da H düğmesi (kırmızı kareleri yeniden öğrenir, kaydı değiştirmez).
- Canlı PGN (oyun.pgn) düzeltmeden sonra yeni konumu FEN etiketiyle içerir; oyunlar klasöründeki dosyada tüm bölümler sırayla durur.
- **Günlük** artık Tahta sekmesinde hamle listesinin sağındaki geniş alanda.
