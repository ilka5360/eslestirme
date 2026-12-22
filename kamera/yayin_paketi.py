"""Yeni surumu yayina hazirlar:  python yayin_paketi.py DEPO --notlar "Neler degisti"

DEPO: ilka5360/eslestirme deposunun kopyasi. Betik depoda sunlari gunceller (gonderme ve PR ayri yapilir):
  site/kamera/   bilgisayar paketleri (zip) ve surum.json; main'e girince eslendir.com/kamera'da yayina cikar
  kamera/        uygulamalarin kaynak kodu; main'e girince .github/workflows/satranc.yml APK'lari derleyip
                 GitHub Releases'te satranc-latest etiketine koyar (sitede dosya siniri 25 MB)
Once surumu artirin: bilgisayar icin guncelleme.py KOD + SURUM, uygulamalar icin build.gradle.kts versionCode + versionName.
Yalniz asagida adi yazili dosyalar girer: ayarlar.json, masalar.json, uzak_pin.txt ve imza anahtari girmez.
"""

import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import zipfile

import guncelleme

KLASOR = os.path.dirname(os.path.abspath(__file__))
MASALAR = ["coklu_masa.py", "coklu_masa_ac.pyw", "yayin.py", "uzak.py", "video.py", "guncelleme.py", "COKLU_MASA.md"]
WINDOWS = MASALAR + ["arayuz.py", "programi_ac.pyw", "baslat.cmd", "hamle_kayit.py", "kayit.py", "kamera.py",
                     "kamera_test.py", "saat.py", "uyari.py", "dijital_tahta.py", "lichess_penceresi.py",
                     "PROGRAM_EKRANI.md", "HAMLE_KAYIT.md"]
UYGULAMALAR = {"telefon": ("android", "SatrancKamera"), "tablet": ("android_masalar", "SatrancMasalari")}
JETON = re.compile(rb"lip_[A-Za-z0-9]{10,}")


def oku(yol):
    with open(yol, "rb") as f:
        icerik = f.read()
    if JETON.search(icerik):
        raise SystemExit(f"{yol} icinde Lichess jetonu var, paket yapilmadi.")
    return icerik


def paketle(cikti, ad, dosyalar):
    """Ayni icerikten hep ayni zip cikar (sabit tarih): degismeyen paket depoda degismez."""
    for eski in glob.glob(os.path.join(cikti, f"{ad}-*.zip")):
        os.remove(eski)
    yol = os.path.join(cikti, f"{ad}-{guncelleme.SURUM}.zip")
    with zipfile.ZipFile(yol, "w") as z:
        for d in dosyalar:
            z.writestr(zipfile.ZipInfo(d), oku(os.path.join(KLASOR, d)), zipfile.ZIP_DEFLATED)
    return {"kod": guncelleme.KOD, "surum": guncelleme.SURUM, "dosya": os.path.basename(yol),
            "sha256": hashlib.sha256(oku(yol)).hexdigest()}


def kaynaklari_kopyala(hedef, urunler):
    shutil.rmtree(hedef, ignore_errors=True)
    os.makedirs(hedef)
    dosyalar = set(WINDOWS) | {"yayin_paketi.py"}
    for proje in [p for u, (p, _) in UYGULAMALAR.items() if u in urunler]:      # listede olmayan uygulama derlenmez
        for kok, klasorler, adlar in os.walk(os.path.join(KLASOR, proje)):
            klasorler[:] = [k for k in klasorler if k not in ("imza", "build", ".gradle", ".idea", "__pycache__")]
            dosyalar.update(os.path.relpath(os.path.join(kok, a), KLASOR) for a in adlar if a != "local.properties")
    for d in sorted(dosyalar):
        oku(os.path.join(KLASOR, d))
        os.makedirs(os.path.dirname(os.path.join(hedef, d)), exist_ok=True)
        shutil.copyfile(os.path.join(KLASOR, d), os.path.join(hedef, d))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("depo")
    p.add_argument("--notlar", default="", help="yalniz surumu degisen urunlere yazilir")
    p.add_argument("--urunler", default="windows,masalar,telefon,tablet", help="yazilmayan urun sayfadan ve kamera/ klasorunden cikar")
    a = p.parse_args()
    site = os.path.join(a.depo, "site", "kamera")
    yol = os.path.join(site, "surum.json")
    with open(yol, encoding="utf-8") as f:
        eski = json.load(f)
    bilgi = {"windows": paketle(site, "SatrancProgrami", WINDOWS), "masalar": paketle(site, "SatrancMasalari", MASALAR)}
    for urun, (proje, ad) in UYGULAMALAR.items():
        g = oku(os.path.join(KLASOR, proje, "app", "build.gradle.kts")).decode("utf-8")
        surum = re.search(r'versionName = "([^"]+)"', g)[1]
        bilgi[urun] = {"kod": int(re.search(r"versionCode = (\d+)", g)[1]), "surum": surum,
                       "dosya": f"{ad}-{surum}.apk", "sha256": ""}      # APK'yi GitHub derler, imzayi Android denetler
    bilgi = {u: b for u, b in bilgi.items() if u in a.urunler.split(",")}
    for urun, b in bilgi.items():
        e = eski.get(urun, {})
        b["notlar"] = e.get("notlar", "") if e.get("kod") == b["kod"] else a.notlar
        if e.get("kod") == b["kod"] and e.get("sha256") != b["sha256"]:
            print(f"UYARI: {urun} degisti ama surumu ayni ({b['surum']}); kurulu programlar guncellenmez.")
    kaynaklari_kopyala(os.path.join(a.depo, "kamera"), bilgi)
    with open(yol, "w", encoding="utf-8") as f:
        f.write(json.dumps(bilgi, indent=2, ensure_ascii=False) + "\n")
    for urun, b in bilgi.items():
        print(f"{urun:8} {b['surum']:6} {b['dosya']}")


if __name__ == "__main__":
    main()
