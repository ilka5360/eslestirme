"""Otomatik surum kontrolu (bilgisayar programlari, telefon ve tablet uygulamasi icin ortak).

Eslendir programindaki duzenle ayni: surum bilgisi ve zip paketleri eslendir.com/kamera/'da, buyuk
APK'lar GitHub Releases'te (ilka5360/eslestirme, satranc-latest etiketi) durur. surum.json okunur; oradaki "kod" bu programinkinden buyukse yeni surum vardir.
Bilgisayarda paket indirilir, SHA-256 ozeti dogrulanir, eski dosyalar yedeklenip yenileri yazilir.
Telefon ve tablette yalniz haber verilir, APK'yi Android kurar.
Paketleri ve surum.json'u yayin_paketi.py hazirlar. Yalniz standart kutuphane; Python 3.10 uyumlu.
"""

import hashlib
import io
import json
import os
import re
import ssl
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import zipfile

# Bilgisayar programlarinin surumu. Her yayinda KOD bir artar (yayin_paketi.py bunlari okur).
KOD = 2
SURUM = "1.1"

ADRES = "https://eslendir.com/kamera/surum.json"
APK_ADRESI = "https://github.com/ilka5360/eslestirme/releases/download/satranc-latest/"
EN_BUYUK_PAKET = 50 * 1024 * 1024
# Paketten yalniz program dosyalari cikar; ayar, jeton ve oyun dosyalarinin uzerine yazilamaz
IZINLI_AD = re.compile(r"[A-Za-z0-9_]+\.(py|pyw|cmd|md)")


class GuncellemeHatasi(ValueError):
    pass


def _baglam():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _indir(adres, sinir, bekle):
    istek = urllib.request.Request(adres, headers={"User-Agent": "SatrancKamera", "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(istek, timeout=bekle, context=_baglam()) as y:
            # GitHub indirmeyi kendi dosya sunucusuna yonlendirir; https disina cikilmaz
            if urllib.parse.urlsplit(y.geturl()).scheme != urllib.parse.urlsplit(ADRES).scheme:
                raise GuncellemeHatasi("Güncelleme adresi güvenli değil.")
            veri = y.read(sinir + 1)
    except OSError as e:
        raise GuncellemeHatasi(f"Güncelleme sitesine ulaşılamadı: {e}") from e
    if len(veri) > sinir:
        raise GuncellemeHatasi("İndirilen dosya beklenenden büyük.")
    return veri


def _var_mi(adres):
    # HEAD olmaz: GitHub dosya varken de 401 yanitliyor. Yalniz ilk bayt istenir
    istek = urllib.request.Request(adres, headers={"User-Agent": "SatrancKamera", "Range": "bytes=0-0"})
    try:
        with urllib.request.urlopen(istek, timeout=10, context=_baglam()):
            return True
    except OSError:
        return False


def denetle(urun, kod=KOD):
    """urun: windows, masalar, telefon ya da tablet. Yeni surum yoksa None; ulasilamazsa GuncellemeHatasi."""
    try:
        bilgi = json.loads(_indir(ADRES, 100_000, 10).decode("utf-8"))
        u = bilgi.get(urun)
        if u is None or int(u["kod"]) <= int(kod):
            return None
        yeni = {"kod": int(u["kod"]), "surum": str(u["surum"]), "notlar": str(u.get("notlar", "")),
                "adres": (APK_ADRESI if str(u["dosya"]).endswith(".apk") else ADRES.rsplit("/", 1)[0] + "/")
                + str(u["dosya"]), "sha256": str(u.get("sha256", "")).lower()}
    except (AttributeError, KeyError, TypeError, UnicodeDecodeError, json.JSONDecodeError) as e:
        raise GuncellemeHatasi("Sitedeki sürüm bilgisi okunamadı.") from e
    if not re.fullmatch(r"[A-Za-z0-9._-]+", str(u["dosya"])):
        raise GuncellemeHatasi("Güncelleme adresi beklenen yerde değil.")
    if yeni["adres"].endswith(".apk") and not _var_mi(yeni["adres"]):
        return None          # surum duyuruldu ama GitHub APK'yi henuz derliyor
    return yeni


def denetle_json(urun, kod):
    """Kotlin icin: {"yeni": {...}|null} ya da {"hata": "..."}"""
    try:
        return json.dumps({"yeni": denetle(urun, kod)})
    except GuncellemeHatasi as e:
        return json.dumps({"hata": str(e)})


def kur(yeni, klasor):
    """Bilgisayar paketini indirip kurar; hata olursa eski dosyalar geri konur. Doner: yedek klasoru."""
    veri = _indir(yeni["adres"], EN_BUYUK_PAKET, 60)
    if hashlib.sha256(veri).hexdigest() != yeni["sha256"]:
        raise GuncellemeHatasi("İndirilen paket bozuk, güncelleme yapılmadı. Biraz sonra yeniden deneyin.")
    try:
        with zipfile.ZipFile(io.BytesIO(veri)) as z:
            if sum(i.file_size for i in z.infolist()) > EN_BUYUK_PAKET:
                raise GuncellemeHatasi("Paket beklenenden büyük.")
            dosyalar = {i.filename: z.read(i) for i in z.infolist()}
    except zipfile.BadZipFile as e:
        raise GuncellemeHatasi("İndirilen paket açılamadı.") from e
    if "guncelleme.py" not in dosyalar or not all(IZINLI_AD.fullmatch(ad) for ad in dosyalar):
        raise GuncellemeHatasi("Paketin içeriği beklenen gibi değil, güncelleme yapılmadı.")
    yedek = os.path.join(klasor, "yedek_" + time.strftime("%Y%m%d_%H%M%S"))
    degisen = []
    try:
        os.makedirs(yedek)
        for ad, icerik in dosyalar.items():      # once hepsi yan dosyaya: disk dolarsa program bozulmaz
            with open(os.path.join(klasor, ad + ".yeni"), "wb") as f:
                f.write(icerik)
        for ad in dosyalar:
            yol = os.path.join(klasor, ad)
            vardi = os.path.exists(yol)
            if vardi:
                with open(yol, "rb") as k, open(os.path.join(yedek, ad), "wb") as h:
                    h.write(k.read())
            degisen.append((ad, vardi))
            os.replace(yol + ".yeni", yol)
    except OSError as e:
        for ad, vardi in degisen:
            yol = os.path.join(klasor, ad)
            if vardi:
                os.replace(os.path.join(yedek, ad), yol)
            elif os.path.exists(yol):
                os.remove(yol)
        for ad in dosyalar:
            if os.path.exists(os.path.join(klasor, ad + ".yeni")):
                os.remove(os.path.join(klasor, ad + ".yeni"))
        raise GuncellemeHatasi(f"Dosyalar yazılamadı, eski sürüm duruyor: {e}") from e
    return yedek


def yeniden_baslat(klasor, komut):
    """Bu program kapandiktan 2 saniye sonra yeni surumu acar. komut: calisacak Python satiri."""
    kod = f"import sys, time; time.sleep(2); sys.path.insert(0, {klasor!r}); {komut}"
    subprocess.Popen([sys.executable, "-c", kod], cwd=klasor)
