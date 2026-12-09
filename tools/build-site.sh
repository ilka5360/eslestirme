#!/bin/sh
# eslendir.com yayın klasörünü (dist/) hazırlar: tanıtım sitesi (site/) + uygulama (/app).
# Cloudflare Workers derlemesinde wrangler.jsonc "build.command" ile çalışır. Yerelde: sh tools/build-site.sh
set -e
cd "$(dirname "$0")/.."
rm -rf dist
cp -r site dist
mkdir -p dist/app
# Yalnızca uygulamanın çalışması için gereken dosyalar (testler, yönetici, belgeler ve paketleme klasörleri hariç)
cp index.html app.js engine.js style.css sw.js manifest.webmanifest version.json gizlilik.html \
   icon.svg icon-192.png icon-512.png logo-tsf.jpg logo-bakanlik.png dist/app/
cp -r js vendor dist/app/
rm -f dist/README.md
echo "dist hazır: $(find dist -type f | wc -l) dosya"
