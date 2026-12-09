# Eşlendir tanıtım sitesi

Statik site (derleme yok). Cloudflare Workers ile yayın (eslendir.com):
- Workers & Pages → Create application → From Git repository → `ilka5360/eslestirme`
- Proje adı: `eslendir`, üretim dalı: `main`
- Build command: boş · Deploy command: `npx wrangler deploy`
- Ayarlar depo kökündeki `wrangler.jsonc` dosyasındadır; yalnızca `site/` yayınlanır.
- Settings → Domains & Routes → Custom domain: `eslendir.com` ve `www.eslendir.com`

Uygulama bağlantıları `site.js` başındaki `APP`, `APK`, `WIN` sabitlerindedir; alan adı alınınca güncellenebilir.

Güvenlik:
- Sayfada satır içi (inline) betik veya stil yoktur; CSS `site.css`, JS `site.js` dosyasındadır.
- `_headers` dosyasını Cloudflare kendiliğinden uygular: CSP (yalnızca kendi alan adı + Google Fonts), çerçeveye gömmeyi engelleme, nosniff, HSTS, Referrer ve Permissions politikaları. Aynı CSP sayfalarda `<meta>` olarak da vardır.
- Form, çerez, analiz veya üçüncü taraf betik yoktur; site hiçbir kullanıcı verisi toplamaz.
