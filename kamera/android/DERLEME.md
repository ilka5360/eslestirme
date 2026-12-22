# APK derleme (Claude oturumları ve Android Studio için)

- İmza: `android/imza/debug.keystore` (standart Android debug anahtarı, şifre `android`, takma ad
  `androiddebugkey`). `app/build.gradle.kts` bunu kullanır; her derleme aynı imzayı taşır, telefonda eski
  sürümün üstüne kurulur. Anahtarı değiştirmeyin.
- Sürüm: `app/build.gradle.kts` içinde `versionCode` (+1) ve `versionName`. Çıktı:
  `satranc/SatrancKamera-<sürüm>.apk` (eskisini silin, ANDROID_KURULUM.md'deki adı güncelleyin).
- Ortak Python dosyaları derlemede `satranc/`'dan kopyalanır (`ortakPythonKopyala` listesi). Yeni ortak
  .py eklerseniz listeye ekleyin.
- Konteynerde derleme: Android SDK (cmdline-tools; platforms;android-36, build-tools;36.0.0), Python 3.10
  PATH'te (Chaquopy için), ağda dl.google.com ve chaquo.com izinli. `satranc/` kopyası üzerinde:
  `echo sdk.dir=<SDK> > android/local.properties; chmod +x android/gradlew; cd android; ./gradlew assembleDebug`
- Derlemeden önce: 7 videoluk regresyon (tahta_kaydi 2-8) ve telefon taklidi (ham_kayit.mp4, 5 kare/sn).
