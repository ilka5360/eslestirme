#!/usr/bin/env bash
# Eşlendir Android APK derlemesi (GitHub Actions'ta çalışır). Web uygulaması telefona gömülür; internet gerekmez.
set -euo pipefail
cd "$(dirname "$0")"; ROOT="$(cd .. && pwd)"
rm -rf www out android node_modules; mkdir -p www out
for f in index.html style.css app.js engine.js manifest.webmanifest sw.js icon.svg icon-192.png icon-512.png logo-tsf.jpg logo-bakanlik.png; do cp "$ROOT/$f" www/; done
cp -r "$ROOT/js" "$ROOT/vendor" www/
# Google Play paketi (PLAY=1): uygulama içi lisans/indirme yönlendirmesi kapatılır (js: window.ESLE_PLAY)
if [ "${PLAY:-0}" = "1" ]; then sed -i 's#<script src="engine.js"></script>#<script>window.ESLE_PLAY = true;</script>\n<script src="engine.js"></script>#' www/index.html; grep -q 'ESLE_PLAY = true' www/index.html || { echo 'HATA: Play bayrağı eklenemedi'; exit 1; }; fi
npm install --no-audit --no-fund
npx cap add android
VN="$(grep -o 'no: [0-9]*' "$ROOT/app.js" | head -1 | grep -o '[0-9]*')"
VC="${RUN_NUMBER:-1}"
[ "${PLAY:-0}" = "1" ] && VC=$(( VN * 100 + ${RUN_NUMBER:-1} % 100 ))   # Play: sürümle birlikte artan versionCode (v148 → 148xx)
sed -i -E "s/versionCode [0-9]+/versionCode ${VC}/; s/versionName \"[^\"]*\"/versionName \"v${VN}\"/" android/app/build.gradle
grep -q "versionCode ${VC}" android/app/build.gradle || { echo 'HATA: versionCode yazılamadı'; exit 1; }
echo "Hedef SDK:"; grep -E "compileSdkVersion|targetSdkVersion|minSdkVersion" android/variables.gradle || true
cp -r res/* android/app/src/main/res/
mkdir -p "$HOME/.android"; cp debug.keystore "$HOME/.android/debug.keystore"   # sabit imza: yeni sürüm eskisinin üzerine kurulur
# Sabit imza: debug yapısına açıkça bu anahtarı bağla (CI'da ~/.android yolu değişse bile her sürüm aynı anahtarla imzalanır)
cat >> android/app/build.gradle <<GRADLE

android {
    signingConfigs {
        debug {
            storeFile file("$PWD/debug.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
}
GRADLE
npx cap sync android
if [ "${PLAY:-0}" = "1" ]; then
  # Play yükleme anahtarı (GitHub secret'ları): ESLE_UPLOAD_KEYSTORE_B64, ESLE_UPLOAD_PASSWORD; yoksa imzasız .aab üretilir
  if [ -n "${ESLE_UPLOAD_KEYSTORE_B64:-}" ] && [ -n "${ESLE_UPLOAD_PASSWORD:-}" ]; then
    echo "$ESLE_UPLOAD_KEYSTORE_B64" | base64 -d > "$PWD/upload.jks"
    cat >> android/app/build.gradle <<GRADLE

android {
    signingConfigs {
        release {
            storeFile file("$PWD/upload.jks")
            storePassword System.getenv("ESLE_UPLOAD_PASSWORD")
            keyAlias "esle-upload"
            keyPassword System.getenv("ESLE_UPLOAD_PASSWORD")
        }
    }
    buildTypes { release { signingConfig signingConfigs.release } }
}
GRADLE
  else echo 'UYARI: yükleme anahtarı yok, .aab imzasız üretilecek (Play Console kabul etmez).'; fi
  ( cd android && chmod +x gradlew && ./gradlew bundleRelease --no-daemon --console=plain )
  cp android/app/build/outputs/bundle/release/app-release.aab out/Esle-play.aab
  rm -f "$PWD/upload.jks"; ls -la out; exit 0
fi
( cd android && chmod +x gradlew && ./gradlew assembleDebug --no-daemon --console=plain )
cp android/app/build/outputs/apk/debug/app-debug.apk out/Esle.apk
# minSdk ≥ 24'te yalnız v2/v3 imza vardır (keytool -jarfile görmez): apksigner ile denetle
AS="$(ls -d "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1)"
CERT="$("$AS" verify --print-certs out/Esle.apk)"; echo "$CERT" | grep -E 'DN|SHA-256' || true
echo "$CERT" | grep -q 'CN=Esle Debug' || { echo 'HATA: APK sabit Esle anahtarıyla imzalanmadı'; exit 1; }
ls -la out
