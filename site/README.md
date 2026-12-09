# Eşlendir tanıtım sitesi

Statik site (derleme yok). Cloudflare Workers ile yayın (eslendir.com):
- Workers & Pages → Create application → From Git repository → `ilka5360/eslestirme`
- Proje adı: `eslendir`, üretim dalı: `main`
- Build command: boş · Deploy command: `npx wrangler deploy`
- Ayarlar depo kökündeki `wrangler.jsonc` dosyasındadır. Derlemede `tools/build-site.sh` çalışır ve `dist/` klasörünü üretir: tanıtım sitesi (`site/`) kökte, uygulama `/app/` altında. Testler, yönetici sayfası ve belgeler yayına girmez.
- `/app/*` için ayrı CSP `_headers` içindedir (uygulama satır içi stil kullanır).
- Settings → Domains & Routes → Custom domain: `eslendir.com` ve `www.eslendir.com`

Uygulama bağlantıları `site.js` başındaki `APP` (/app/), `APK`, `WIN` sabitlerindedir.

Güvenlik:
- Sayfada satır içi (inline) betik veya stil yoktur; CSS `site.css`, JS `site.js` dosyasındadır.
- `_headers` dosyasını Cloudflare kendiliğinden uygular: CSP (yalnızca kendi alan adı + Google Fonts), çerçeveye gömmeyi engelleme, nosniff, HSTS, Referrer ve Permissions politikaları. Aynı CSP sayfalarda `<meta>` olarak da vardır.
- Form, çerez, analiz veya üçüncü taraf betik yoktur; site hiçbir kullanıcı verisi toplamaz.
