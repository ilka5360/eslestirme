/* Yardım sayfası: kurulumdan sonuç listesine sade kullanım rehberi. */
(function () {
  'use strict';
  const A = window.App;
  const S = (title, body, open) => `<details class="gd" ${open ? 'open' : ''}><summary><b>${title}</b></summary><div class="gdb">${body}</div></details>`;
  function vGuide() {
    return `<div class="card help"><h2>Yardım</h2>
    <p class="muted" style="margin-top:0">Eşlendir, satranç turnuvalarında İsviçre ve Berger eşlendirme yapar; sonuçları, sıralamayı ve çapraz tabloyu tutar. Başlıklara dokunarak açın. Sürüm v${A.VERSION.no}${A.VERSION.label ? ' ' + A.VERSION.label : ''}.</p>
    ${A.PLAY ? S('1. Kurulum', `<ul><li>Eşlendir’i Google Play’den kurdunuz; güncellemeler de Google Play üzerinden gelir.</li><li>Aynı program bilgisayarda tarayıcıdan ve Windows uygulaması olarak da kullanılabilir.</li></ul><p><b>Önemli:</b> Veriler bu cihazda saklanır (başka cihaza kendiliğinden geçmez). Aşağıdaki “Yedek” başlığını okuyun.</p>`, true) : S('1. Kurulum', `
      <ul><li><b>İnternet tarayıcısı (en kolayı):</b> Uygulamanın adresini Chrome veya Edge ile açın. Adres çubuğundaki “Yükle” simgesiyle veya menüden “Ana ekrana ekle” ile uygulama gibi kurulur; sonra internetsiz de çalışır.</li>
      <li><b>Android telefon/tablet:</b> Projenin GitHub sayfasındaki “Releases” bölümünden <code>Esle.apk</code> dosyasını indirin, dokunup kurun (“bilinmeyen kaynaklara izin ver” sorulabilir). Yeni sürüm eskisinin üzerine, verileriniz silinmeden kurulur.</li>
      <li><b>Windows bilgisayar:</b> “Releases” bölümünden <code>Esle-Windows.zip</code> dosyasını indirin, sağ tık › “Tümünü ayıkla” deyin, açılan klasördeki <code>Esle.exe</code> dosyasına çift tıklayın. Kurulum gerekmez; masaüstüne kısayol yapabilirsiniz.</li></ul>
      <p><b>Önemli:</b> Veriler bu cihazda saklanır (başka cihaza kendiliğinden geçmez). Aşağıdaki “Yedek” başlığını okuyun.</p>`, true)}
    ${S('2. Hızlı başlangıç (5 adım)', `
      <ol><li><b>Anasayfa › Yeni turnuva.</b> Ad, tarih, yer, hakem ve tempo girilir.</li>
      <li><b>Sporcular:</b> “Şablonu indir (.xlsx)” ile Excel şablonunu alıp doldurun ve yükleyin; ya da sporcuları elle ekleyin. Başka bir Swiss-Manager dosyası varsa Anasayfa’daki “SM dosyası al (.TUNx)” ile turnuvayı olduğu gibi alabilirsiniz.</li>
      <li><b>Kategoriler:</b> Excel’deki “Gr” sütununa göre otomatik oluşur; adını değiştirebilir, birleştirebilir, yaş kategorisi ekleyebilirsiniz. “Turnuvayı oluştur” deyin.</li>
      <li><b>Kategori ve tur başlat:</b> Sistem (İsviçre/Berger) ve tur sayısı önerilir; gerekirse değiştirin, eşitlik bozma sırasını seçin ve kategoriyi başlatın.</li>
      <li><b>Eşlendirme ve sonuç:</b> “1. turu eşleştir” deyin, sonuçları girin, sonra “2. tur eşlendirmesine geç”. Son turdan sonra <b>Sıralama</b> ve <b>Çapraz Tablo</b> hazırdır.</li></ol>`, true)}
    ${S('3. Turnuva ekranı', `
      <p>Üstte iki bölüm vardır: <b>Ana sayfa</b> (turnuva bilgileri, ayarlar, yedek) ve her kategori için sekmeler:</p>
      <ul><li><b>Sporcular:</b> liste, ekleme, düzenleme, Excel/CSV yükleme, çekilme, kategori değiştirme.</li>
      <li><b>Kategori ve tur başlat:</b> sistem, tur sayısı, saatler, eşlendirme modu, eşitlik bozma ölçütleri.</li>
      <li><b>Eşlendirme ve sonuç:</b> tur tur eşleşmeler ve sonuç girişi; altında eşlendirmeden çıkarılan sporcular görünür.</li>
      <li><b>Sıralama:</b> puan durumu; Excel’e aktarma ve yazdırma. <b>Çapraz Tablo:</b> kim kiminle oynadı, sonuçlar.</li></ul>
      <p>Her kategorinin sekmeleri ayrıdır; üstteki kategori düğmeleriyle geçiş yapılır, “+ Kategori” ile yenisi eklenir.</p>`)}
    ${S('4. Eşlendirme ve sonuç girişi', `
      <ul><li>Bir tur eşlenmeden önce önceki turun <b>tüm sonuçları</b> girilmiş olmalıdır.</li>
      <li>Sonuç düğmeleri: <b>1-0</b>, <b>½-½</b>, <b>0-1</b>; hükmen için <b>+/-</b> (beyaz kazanır), <b>-/+</b> (siyah kazanır), <b>-/-</b> (ikisi de gelmedi). ⇄ düğmesi renkleri değiştirir (sonuç girilmeden).</li>
      <li>“ⓘ Neden bu eşleşme?” eşleşmenin gerekçesini gösterir.</li>
      <li>Tek sayıda sporcu varsa biri o turda <b>bye</b> alır (1 puan).</li>
      <li>Yanlış eşlenen son turu, sonuç girilmediyse “Bu turu sil / yeniden eşleştir” ile geri alabilirsiniz.</li>
      <li>Önceki tura ait bir sonucu değiştirirseniz program onay ister; sıralama kendiliğinden güncellenir.</li>
      <li>Son turun sonuçları girilince “Turnuva tamamlandı” uyarısı gelir ve turnuva Anasayfadaki <b>Tamamlanan</b> kartına taşınır. Anasayfada <b>Devam eden / Tamamlanan / Arşiv</b> kartlarına tıklayarak listeyi süzebilirsiniz (varsayılan son 10, “Tümü” düğmesiyle hepsi). İsterseniz turnuvayı arşive de taşıyabilirsiniz.</li></ul>`)}
    ${S('5. Sporcu çekilmesi, geç gelen, gelmeyen', `
      <ul><li><b>Sporcular › Çekilme:</b> “Sadece bu tur” (yalnız sıradaki turu atlar, 0 veya ½ puan) ya da “Bu tur ve sonraki turlar” (turnuvadan çekilir; listede ve sıralamada kalır, kalan turlarda eşleşmez).</li>
      <li>Dilekçe vermeden son turda hükmen yenik (gelmedi) sporcu, sonraki turda otomatik <b>çekilmiş</b> sayılır. Dilekçesi (mazereti) varsa eşlendirme ekranında “Dilekçesi var” ile işaretleyin; oynamaya devam eder.</li>
      <li>Eşlendirmeden çıkarılan herkes, eşlendirme ekranının altındaki listede hangi turdan itibaren ve tek tur mu tüm turlar mı çıktığıyla birlikte görünür.</li>
      <li>1. tur başlamadan gelen listeye girer; 1. tur başladıktan sonra gelen 2. turdan itibaren alınır.</li>
      <li>Eşlendirme başlamadan önce sporcu serbestçe silinebilir; sonra yalnız çekilebilir.</li></ul>`)}
    ${S('6. Sistem, tur sayısı, eşitlik bozma', `
      <p>Berger en çok 8 sporcuda, daha fazlasında İsviçre sistemi önerilir; tur sayısı da sporcu sayısına göre önerilir (Kurallar sayfasındaki tabloya bakın). Bunları “Kategori ve tur başlat” sekmesinde değiştirebilirsiniz; kategori başladıktan sonra sistem ve tur sayısı değişmez.</p>
      <p><b>Eşlendirme modu:</b> varsayılan <b>FIDE 2026</b> (FIDE Arbiter Manual 2026 kurallarına uyar). Swiss-Manager ile birebir benzer masa istiyorsanız “Swiss-Manager uyumlu” seçilir.</p>
      <p><b>Eşitlik bozma:</b> eşit puanlılar, seçtiğiniz ölçütlerle sırayla ayrılır (Buchholz, Sonneborn-Berger, galibiyet vb.). Sırayı yukarı/aşağı düğmeleriyle değiştirebilirsiniz. Yeni turnuvalarda TSF “Yeni Eşitlik Bozma ve Sıralama Yöntemleri” (26/11/2026) varsayılan gelir: bireysel İsviçre [81]→[84]→[85]→[77]→[68], bireysel Berger [81]→[85]→[68], takım İsviçre MP[13]→[14]→[56]→[15]→[1], takım Berger MP[13]→[14]→[1]→[15]; parametreler belgedeki Swiss-Manager ayarıyla aynıdır ve SM’ye verilen .TUNx dosyasına da yazılır. Ayrıntılar Kurallar sayfasındadır.</p>`)}
    ${S('7. Yazdırma ve dışa aktarma', `
      <ul><li><b>Yazdır:</b> eşlendirme listesi, sonuçlar, sıralama ve çapraz tablo sayfalarındaki “Yazdır” düğmesiyle (PDF olarak da kaydedilebilir).</li>
      <li><b>Excel’e aktar:</b> sıralama tablosu.</li>
      <li><b>SM dosyası (.TUNx):</b> turnuvayı Swiss-Manager’da açılacak biçimde verir; <b>TRF:</b> FIDE raporu/diğer eşlendirme programları için.</li>
      <li><b>Kartlar:</b> sporcu yakaları ve masa kartları. <b>Kayıt Kontrol:</b> kayıt masası için imza/telefon listesi (Excel/yazdır). <b>UKD/ELO:</b> federasyon listesinden puan eşleme.</li></ul>`)}
    ${S('8. Yedek ve veri güvenliği', `
      <ul><li>Veriler <b>bu cihazın tarayıcısında/uygulamasında</b> saklanır. Tarayıcı verisi temizlenir veya cihaz değişirse kaybolur.</li>
      <li><b>Anasayfa › Yedek al (JSON)</b> ile dosyayı kaydedin; <b>Yedekten yükle</b> ile geri alın. Turnuva içinde de “💾 Yedekle” vardır. Her turnuva gününün sonunda yedek almanız önerilir.</li>
      <li>Yedek dosyasında TC kimlik ve telefon bulunabilir (kişisel veri); güvenli yerde saklayın.</li>
      <li>Chrome/Edge masaüstünde “Otomatik JSON dosyası” seçeneği, değişiklikleri sizin seçtiğiniz dosyaya (örn. OneDrive klasörü) kendiliğinden yazar.</li>
      <li>“Anlık yedekler” tur sonuçları tamamlanınca otomatik alınır; hatalı bir işlemi bunlardan geri yükleyebilirsiniz.</li>
      <li>Turnuva bitince <b>Arşive taşı</b>: salt okunur olur; “Arşivden çıkar” ile geri açılır.</li></ul>`)}
    ${A.PLAY ? S('9. Güncelleme', `<p>Anasayfada sürüm numarası görünür. Yeni sürümler Google Play üzerinden gelir; Play Store’daki otomatik güncellemeyi açık tutun. Güncellemeden önce yedek almanız önerilir.</p>`) : S('9. Güncelleme', `
      <p>Anasayfada sürüm numarası görünür. “Güncellemeyi denetle” yeni sürüm olup olmadığına bakar; yeni sürüm varsa üstte bildirim çıkar ve tek dokunuşla güncellenir. Turnuva verileriniz korunur. Android ve Windows’ta güncelleme için yeni <code>Esle.apk</code> / <code>Esle-Windows.zip</code> dosyasını indirip aynı şekilde kurun (Windows’ta eski klasörün üzerine ayıklayın; veriler silinmez).</p>`)}
    ${S('Takım turnuvası', `
      <p>Üstteki <b>Takım</b> menüsü okul sporları takım turnuvaları içindir (yönerge: 4+2 sporcu, 4 masa).</p>
      <ol><li><b>Yeni takım turnuvası:</b> yönerge PDF’sinden bilgi ve kategorileri alın ya da elle girin; takım ve sporcuları Excel’den (TSF takım listesi) ya da elle ekleyin.</li>
      <li><b>Takımlar:</b> takım/sporcu düzenleme, yaş kontrolü ve terfi onayı, başlangıç sırası (TPN) ve eşitlik bozma ölçütleri.</li>
      <li><b>Maça çıkış listesi:</b> her tur için masa sırasıyla 4 sporcu seçilir; kaptan kartı ve form çıktıları buradan alınır.</li>
      <li><b>Turlar:</b> turu eşleyin; her eşleşmenin solunda <b>masa numarası</b> görünür. Karşılaşmanın başındaki [+] ile masa sonuçları açılır ve <b>1-0, 1/2-1/2, 0-1</b> seçilir; hükmen için +/-, -/+, -/-.</li>
      <li><b>Çıktılar:</b> eşlendirme, sonuç ve sıralama listeleri; SM (.TUMx) dosyası.</li>
      <li><b>Kartlar:</b> Takım turnuvası sayfasındaki “Kartlar” düğmesi veya menüdeki Kartlar: <b>sporcu kartı</b> (yaka), <b>sporcu masa kartı</b> ve <b>okul masa kartı</b> (takım adı, takım no, seçilen turdaki masa numarası).</li>
      <li><b>UKD/ELO:</b> takım sporcularının UKD ve ELO değerlerini TSF listesi ve FIDE listesiyle günceller; turnuva başladıktan sonra değer değiştirilemez.</li>
      <li><b>Yedek ve arşiv:</b> Takım sayfasında “Yedek indir (JSON)”; “Yedekten yükle” takım turnuvalarını da geri getirir. “Arşive taşı” turnuvayı salt okunur yapar ve <b>Tüm turnuvalar</b> sayfasında (Bireysel / Takım sekmeleri) listeler; oradan “Arşivden çıkar” ile geri alınır.</li></ol>
      <p>Kurallar sayfasının “Takım turnuvası kuralları” bölümünde puanlama ve eşlendirme ayrıntıları vardır.</p>`)}
    ${A.PLAY ? S('10. Lisans', `<p>Google Play (Android) sürümü ücretsizdir ve şu sınırlarla çalışır:</p><ul><li><b>Bireysel turnuva:</b> kategori başına en çok <b>10 sporcu</b> (kategori sayısı sınırsız).</li><li><b>Takım turnuvası:</b> turnuva başına en çok <b>5 takım</b>.</li></ul><p>Diğer bütün özellikler (eşlendirme, sonuçlar, sıralama, eşitlik bozma, çıktılar, yedek, Swiss-Manager dosyaları) sınırsızdır.</p>`) : S('10. Lisans', `
      <ul><li>Program kurulunca istediğiniz kadar turnuva başlatabilirsiniz. Lisanssız kullanımda her kategoride <b>ilk 3 tur</b> eşlendirilip sonuçları girilebilir; <b>4. tur ve sonrası için lisans anahtarı</b> gerekir. Bu kural web, Android ve Windows sürümlerinde aynıdır.</li>
      <li><b>1 hafta ücretsiz deneme:</b> Programı bütün turlarıyla denemek için Lisans sayfasındaki “1 hafta ücretsiz deneme iste” düğmesiyle cihaz kodunuzu gönderin; 1 haftalık tam deneme lisansı e-postayla gelir (her cihaz için bir kez). Deneme bitince program yine her kategoride ilk 3 turla çalışır.</li>
      <li>Lisans <b>yıllıktır ve cihaz başınadır</b> (1, 2 veya 3 cihaz paketi). Her cihaz için ayrı anahtar gerekir.</li>
      <li><b>Anasayfa › Lisans ve cihaz kodu</b> sayfasındaki cihaz kodunu <b>esle5360@gmail.com</b> adresine gönderin; lisans anahtarı e-postayı gönderdiğiniz adrese iletilir. Anahtarı aynı sayfaya yapıştırıp “Etkinleştir” deyin.</li>
      <li>Süre dolunca 30 gün ek süre tanınır; ardından program lisanssız kullanıma döner: her kategoride ilk 3 tur dışında yeni tur eşlendirilemez ve sonuç girilemez. Mevcut turnuvaları görüntüleme, yazdırma ve yedek alma açık kalır.</li></ul>
      <p><b>Cihaz kodu nasıl oluşur? (sürüme göre fark var)</b></p>
      <ul><li><b>Android uygulaması ve Windows uygulaması:</b> Cihaz kodu cihazın donanım kimliğinden üretilir. Programı silip yeniden kursanız kod <b>değişmez</b> ve aynı lisans anahtarı çalışmaya devam eder. Telefon ya da bilgisayar değişirse, fabrika ayarına dönülürse ya da Windows yeniden kurulursa kod değişir; yeni kodu gönderip yeni anahtar isteyin.</li>
      <li><b>Web (tarayıcı) sürümü:</b> Donanım kimliği okunamadığı için cihaz kodu tarayıcıda saklanır. Tarayıcı verisini silmek, başka tarayıcıya ya da cihaza geçmek yeni kod oluşturur; yeni anahtar gerekir.</li>
      <li>Her durumda <b>önce Yedek alın</b>; lisans yedeğe dahil değildir.</li></ul>`)}
    ${S('11. Sık sorulanlar', `
      <ul><li><b>Eşlendirme yapılamadı uyarısı:</b> önceki turun bütün sonuçları girilmemiştir ya da kurallara uygun eşleşme kalmamıştır (çok az sporcu/çok fazla tur). Tur sayısını azaltmayı deneyin.</li>
      <li><b>Sonucu yanlış girdim:</b> aynı düğmeye tekrar basarak veya doğrusunu seçerek düzeltin; sonraki tur eşlenmişse program onay ister.</li>
      <li><b>Sporcu numaraları nasıl verilir?</b> Güç puanına (UKD/ELO), unvana, sonra soyada göre; Berger’de kura ile.</li>
      <li><b>Swiss-Manager ile farklı çıktı:</b> Kurallar sayfasındaki “Eşlendirme modu” bölümüne bakın; mod Swiss-Manager uyumlu yapılabilir.</li>
      <li><b>Bu program resmî UKD/ELO bildirimi için kullanılmaz;</b> özel ve resmî turnuvalarda eşlendirme ve sonuç takibi içindir. Resmî sonuçlar için hakem kararı geçerlidir.</li></ul>`)}
    </div>`;
  }
  A.views.yardim = () => vGuide();
})();
