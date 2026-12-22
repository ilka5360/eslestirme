"""Windows programinda mac videosu kaydi (kamera goruntusu, elle ac/kapat).

Kareler ayri is parcaciginda yazilir, hamle takibi beklemez. Dosya sabit FPS'lidir: kamera yavaslarsa son
kare tekrarlanir, hizlanirsa fazlasi atlanir; boylece video gercek hizinda oynar.
"""

import os
import queue
import threading
import time

import cv2
import numpy as np

import video

FPS = 15
# H.264 her oynaticida ve tarayicida acilir; Windows'ta Media Foundation kodlar. Yoksa mp4v'ye dusulur.
ADAYLAR = ([("H.264", cv2.CAP_MSMF, "H264")] if os.name == "nt" else []) + [
    ("H.264", cv2.CAP_ANY, "avc1"), ("MPEG-4", cv2.CAP_ANY, "mp4v")]


def _yazici(aday, dosya, boyut):
    _, arka, kod = aday
    return cv2.VideoWriter(dosya, arka, cv2.VideoWriter_fourcc(*kod), FPS, boyut)


def _calisan_aday(klasor, boyut):
    """Bu bilgisayarda gercekten yazip geri okuyabilen ilk kodlayici."""
    deneme = os.path.join(klasor, "deneme" + video.YARIM)
    bulunan = None
    for aday in ADAYLAR:
        try:
            y = _yazici(aday, deneme, boyut)
            if y.isOpened():
                for i in range(FPS):
                    y.write(np.full((boyut[1], boyut[0], 3), 40 + 8 * i, np.uint8))
                y.release()
                o = cv2.VideoCapture(deneme)
                tamam = o.isOpened() and o.read()[0]
                o.release()
                if tamam:
                    bulunan = aday
                    break
        except cv2.error:
            pass
    try:
        os.remove(deneme)
    except OSError:
        pass
    return bulunan


class VideoKayit:
    def __init__(self, klasor=video.KLASOR, cozunurluk=video.VARSAYILAN_COZUNURLUK, masa="", beyaz="", siyah=""):
        os.makedirs(klasor, exist_ok=True)
        self.klasor, self.yukseklik = klasor, int(cozunurluk)
        self.ad = video.dosya_adi(masa, beyaz, siyah)
        self.dosya = os.path.join(klasor, self.ad)
        self.gecici = self.dosya[:-4] + video.YARIM
        self.basladi, self.hata, self.kare_sayisi = time.time(), None, 0
        self._kuyruk = queue.Queue(maxsize=8)
        self._bitir = threading.Event()
        self._is = threading.Thread(target=self._yaz, daemon=True)
        self._is.start()

    def ekle(self, kare):
        """Kameradan gelen kare (degistirilmeyecek goruntu). Disk yetismezse kare atlanir, bekletmez."""
        try:
            self._kuyruk.put_nowait((time.time(), kare))
        except queue.Full:
            pass

    def durum(self):
        return {"acik": self._is.is_alive() and not self._bitir.is_set(), "sure": int(time.time() - self.basladi),
                "ad": self.ad, "hata": self.hata}

    def durdur(self):
        """Dosyayi kapatir ve asil adini verir. Doner: dosya yolu, kayit olmadiysa None."""
        self._bitir.set()
        self._is.join(timeout=20)
        return self.dosya if os.path.exists(self.dosya) else None

    def _yaz(self):
        yazici, boyut, son, bas = None, None, None, None
        son_kare_zamani = time.time()
        try:
            while True:
                try:
                    zaman, kare = self._kuyruk.get(timeout=0.2)
                except queue.Empty:
                    if self._bitir.is_set():
                        break
                    zaman, kare = time.time(), None      # kamera sustu: son kare tekrarlanir
                    if zaman - son_kare_zamani > 60:
                        self.hata = "Kameradan goruntu gelmiyor, kayit durdu."
                        break
                if kare is not None:
                    son_kare_zamani = zaman
                    if yazici is None:
                        h, w = kare.shape[:2]
                        olcek = min(1.0, self.yukseklik / min(h, w))     # kucuk goruntu buyutulmez
                        boyut = (int(w * olcek) // 2 * 2, int(h * olcek) // 2 * 2)
                        aday = _calisan_aday(self.klasor, boyut)
                        if aday is None:
                            self.hata = "Bu bilgisayarda video yazilamiyor."
                            return
                        yazici, bas = _yazici(aday, self.gecici, boyut), zaman
                    son = kare if (kare.shape[1], kare.shape[0]) == boyut else cv2.resize(
                        kare, boyut, interpolation=cv2.INTER_AREA)
                if son is None:
                    continue
                while self.kare_sayisi <= (zaman - bas) * FPS:
                    yazici.write(son)
                    self.kare_sayisi += 1
                if self.kare_sayisi % (FPS * 10) == 0 and (video.bos_yer(self.klasor) or 1e12) < 300_000_000:
                    self.hata = "Diskte yer kalmadi, kayit durdu."
                    break
        except Exception as e:
            self.hata = f"Video yazilamadi: {e}"
        finally:
            if yazici is not None:
                yazici.release()
                if self.kare_sayisi:
                    os.replace(self.gecici, self.dosya)
