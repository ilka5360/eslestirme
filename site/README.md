# Eşlendir tanıtım sitesi

Statik site (derleme yok). Cloudflare Pages ayarı:
- Framework preset: **None**
- Build command: *(boş)*
- Build output directory: **site**

Ekran görüntüleri programın kendisinden alınmıştır (örnek turnuva verisi).
Uygulama bağlantıları `site.js` başındaki `APP`, `APK`, `WIN` sabitlerindedir; alan adı alınınca güncellenebilir.

Güvenlik:
- Sayfada satır içi (inline) betik veya stil yoktur; CSS `site.css`, JS `site.js` dosyasındadır.
- `_headers` dosyasını Cloudflare Pages kendiliğinden uygular: CSP (yalnızca kendi alan adı + Google Fonts), çerçeveye gömmeyi engelleme, nosniff, HSTS, Referrer ve Permissions politikaları. Aynı CSP sayfalarda `<meta>` olarak da vardır.
- Form, çerez, analiz veya üçüncü taraf betik yoktur; site hiçbir kullanıcı verisi toplamaz.
