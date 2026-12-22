"""Kamerayla canli satranc - kamera katmani (Windows ve Android ortak).

Program kamerayi hep buradan acar; hamle tanima kodu kameranin turunu bilmez.

Kaynak secimi (ayarlardaki "Kamera" alani, --kamera):
  oto                      : tak-calistir. Android'de telefonun kendi kamerasi. Windows'ta sirayla:
                             en son calisan kamera, ayni Wi-Fi'daki telefon kamerasi (IP Webcam,
                             DroidCam), harici USB kamera, bilgisayarin kendi kamerasi.
  0, 1, 2 ...              : USB kamera numarasi (Windows'ta DirectShow ile)
  http://.../video         : telefon kamerasi adresi (IP Webcam, DroidCam)
  192.168.1.107            : yalniz telefonun IP'si: IP Webcam adresi kendisi tamamlanir
  dosya.mp4                : video dosyasi (test)
  android                  : Android uygulamasi kareleri koy() ile verir

Python 3.10 ve OpenCV 4.5 ile uyumludur (Android'deki Chaquopy surumleri).
"""

import concurrent.futures
import json
import os
import socket
import sys
import threading
import time
import urllib.request

import cv2
import numpy as np

SON_KAMERA_DOSYASI = "kamera_son.json"   # en son calisan kamera (tak-calistir icin hatirlanir)

# Telefonu kamera yapan uygulamalar: (ad, port, goruntu yolu, kontrol yolu)
TELEFON_UYGULAMALARI = (
    ("IP Webcam", 8080, "/video", "/shot.jpg"),
    ("DroidCam", 4747, "/video", "/video"),
)


def android_mi():
    """Python Android'de mi calisiyor (Chaquopy)?"""
    return hasattr(sys, "getandroidapilevel") or "ANDROID_ROOT" in os.environ


# ---------------------------------------------------------------- Android: kareleri uygulama verir

class AndroidKamera:
    """Android uygulamasi (Kotlin, CameraX) her kareyi koy() ile verir; read() en yenisini doner.
    Boylece Python kamera donanimini bilmez, ayni hamle tanima dongusu calisir."""

    def __init__(self):
        self.kare = None
        self.yeni = False
        self.acik = True
        self.kosul = threading.Condition()

    def koy(self, veri, genislik, yukseklik, bicim="nv21", dondur=0):
        """veri: bayt dizisi. bicim: 'nv21' (CameraX YUV), 'rgba' ya da 'bgr'. dondur: 0/90/180/270."""
        dizi = np.frombuffer(bytes(veri), np.uint8)
        if bicim == "nv21":
            kare = cv2.cvtColor(dizi.reshape(yukseklik * 3 // 2, genislik), cv2.COLOR_YUV2BGR_NV21)
        elif bicim == "rgba":
            kare = cv2.cvtColor(dizi.reshape(yukseklik, genislik, 4), cv2.COLOR_RGBA2BGR)
        else:
            kare = dizi.reshape(yukseklik, genislik, 3).copy()
        if dondur in (90, 180, 270):
            kare = cv2.rotate(kare, {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180,
                                     270: cv2.ROTATE_90_COUNTERCLOCKWISE}[dondur])
        with self.kosul:
            self.kare, self.yeni = kare, True
            self.kosul.notify()

    def read(self):
        with self.kosul:
            if not self.yeni:
                self.kosul.wait(timeout=1.0)
            if not self.yeni:
                return False, None
            self.yeni = False
            return True, self.kare

    def isOpened(self):
        return self.acik

    def release(self):
        self.acik = False


ANDROID_KAMERA = None


def android_kamerasi():
    """Uygulamanin kare verdigi tek ortak kamera nesnesi."""
    global ANDROID_KAMERA
    if ANDROID_KAMERA is None:
        ANDROID_KAMERA = AndroidKamera()
    return ANDROID_KAMERA


# ---------------------------------------------------------------- acma

def _kaynak_coz(secim):
    """Ayardaki metni OpenCV kaynagina cevirir: int (USB), adres ya da dosya."""
    if isinstance(secim, int):
        return secim
    secim = str(secim).strip()
    if secim.isdigit():
        return int(secim)
    parcalar = secim.split(":")
    if all(p.isdigit() for p in parcalar[0].split(".")) and parcalar[0].count(".") == 3:
        port = parcalar[1] if len(parcalar) > 1 else "8080"   # yalniz IP: IP Webcam varsayilir
        return f"http://{parcalar[0]}:{port}/video"
    return secim


def _opencv_ac(kaynak):
    if isinstance(kaynak, int) and os.name == "nt":
        cap = cv2.VideoCapture(kaynak, cv2.CAP_DSHOW)
    else:
        cap = cv2.VideoCapture(kaynak)
    if isinstance(kaynak, int):
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1920)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 1080)
    if not cap.isOpened():
        cap.release()
        return None
    return cap


def _goruntu_var(cap, deneme=10):
    """Kamera gercekten goruntu veriyor mu (bazi sanal kameralar acilir ama siyah verir)?"""
    for _ in range(deneme):
        ok, kare = cap.read()
        if ok and kare is not None and kare.size and float(kare.std()) > 3:
            return True
        time.sleep(0.05)
    return False


def ac(secim="oto", sessiz=False):
    """Kamerayi acar. Doner: (cap, aciklama) - cap None ise acilamadi.
    cap: read() / isOpened() / release() olan nesne (OpenCV VideoCapture ya da AndroidKamera)."""
    secim = "oto" if secim in (None, "") else secim
    if secim == "android" or (secim == "oto" and android_mi()):
        return android_kamerasi(), "telefonun kendi kamerasi"
    if secim != "oto":
        kaynak = _kaynak_coz(secim)
        cap = _opencv_ac(kaynak)
        if cap is None:
            return None, f"acilamadi: {kaynak}"
        _son_kaydet(kaynak)
        return cap, _ad(kaynak)

    # Tak-calistir: once en son calisan kamera, sonra bulunanlar sirayla
    adaylar = []
    son = _son_oku()
    if son is not None:
        adaylar.append(son)
    if not sessiz:
        print("Kamera araniyor (telefon kamerasi ve USB kameralar)...")
    for k in bul(hizli=True):
        if k["kaynak"] not in adaylar:
            adaylar.append(k["kaynak"])
    for kaynak in adaylar:
        cap = _opencv_ac(kaynak)
        if cap is None:
            continue
        if isinstance(kaynak, int) and not _goruntu_var(cap):
            cap.release()
            continue
        _son_kaydet(kaynak)
        if not sessiz:
            print(f"Kamera bulundu: {_ad(kaynak)}")
        return cap, _ad(kaynak)
    return None, ("Kamera bulunamadi. Telefon kamerasi icin telefonda IP Webcam'i acip 'Start server' "
                  "deyin (bilgisayarla ayni Wi-Fi), ya da USB kamerayi takin.")


def _ad(kaynak):
    if isinstance(kaynak, int):
        return f"USB kamera {kaynak}" + (" (bilgisayarin kendi kamerasi olabilir)" if kaynak == 0 else "")
    if str(kaynak).startswith("http"):
        return f"telefon kamerasi {kaynak}"
    return str(kaynak)


def _son_kaydet(kaynak):
    if isinstance(kaynak, str) and not kaynak.startswith("http"):
        return   # video dosyasi hatirlanmaz
    try:
        with open(SON_KAMERA_DOSYASI, "w", encoding="utf-8") as f:
            json.dump({"kaynak": kaynak}, f)
    except OSError:
        pass


def _son_oku():
    try:
        with open(SON_KAMERA_DOSYASI, encoding="utf-8") as f:
            return json.load(f).get("kaynak")
    except (OSError, ValueError):
        return None


# ---------------------------------------------------------------- bulma

def yerel_ip():
    """Bilgisayarin yerel agdaki IP'si (or. 192.168.1.20); bulunamazsa None."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))   # paket gonderilmez, yalniz yol secilir
        ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None
    finally:
        s.close()


def _port_acik(ip, port, sure=0.3):
    try:
        with socket.create_connection((ip, port), timeout=sure):
            return True
    except OSError:
        return False


def _telefon_dogrula(ip, port, kontrol_yolu, sure=1.5):
    try:
        with urllib.request.urlopen(f"http://{ip}:{port}{kontrol_yolu}", timeout=sure) as yanit:
            return yanit.status == 200
    except Exception:
        return False


def telefon_kameralari_bul(sure=0.3):
    """Ayni Wi-Fi'daki (/24 ag) telefon kamera uygulamalarini bulur. ~1-3 sn surer."""
    ip = yerel_ip()
    if ip is None:
        return []
    ag = ip.rsplit(".", 1)[0]
    isler = [(f"{ag}.{i}", uyg) for i in range(1, 255) for uyg in TELEFON_UYGULAMALARI
             if f"{ag}.{i}" != ip]
    bulunan = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as havuz:
        acik = list(havuz.map(lambda x: _port_acik(x[0], x[1][1], sure), isler))
    for (hedef, (ad, port, yol, kontrol)), a in zip(isler, acik):
        if a and _telefon_dogrula(hedef, port, kontrol):
            bulunan.append({"kaynak": f"http://{hedef}:{port}{yol}", "ad": f"{ad} telefonu ({hedef})",
                            "tur": "telefon"})
    return bulunan


def usb_kameralari_bul(en_fazla=5):
    """Calisan USB kameralar. Harici kameralar genelde 1 ve sonrasi, dizustu kendi kamerasi 0'dir."""
    bulunan = []
    for i in range(en_fazla):
        cap = _opencv_ac(i)
        if cap is None:
            continue
        ok, kare = cap.read()
        if ok and kare is not None:
            h, w = kare.shape[:2]
            bulunan.append({"kaynak": i, "ad": f"USB kamera {i} ({w}x{h})", "tur": "usb"})
        cap.release()
    # oncelik: telefon > harici USB (1, 2, ...) > 0
    bulunan.sort(key=lambda k: (k["kaynak"] == 0, k["kaynak"]))
    return bulunan


def bul(hizli=False):
    """Kullanilabilir kameralar, tercih sirasiyla: [{"kaynak", "ad", "tur"}, ...]."""
    if android_mi():
        return [{"kaynak": "android", "ad": "Telefonun kendi kamerasi", "tur": "android"}]
    return telefon_kameralari_bul() + usb_kameralari_bul(3 if hizli else 5)


if __name__ == "__main__":
    print("Kameralar araniyor...")
    for k in bul():
        print(f"  {k['ad']:40s}  ->  {k['kaynak']}")
