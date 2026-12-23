"""Lichess canli yayini (Broadcast): bilgisayar olmadan da telefondan calisir.

Ortak modul: Android uygulamasi (android_kopru.py) ve Windows programi ayni kodu kullanir.
Yalniz Python standart kutuphanesi (urllib) kullanilir.

Kullanim (gonderim elle baslatilir, kullanici hangi oyunu isterse):
    y = LichessYayin(jeton, klasor, gorunurluk="public")
    y.baslat("oyun_lichess.pgn", "Ali - Veli", gecikme=300)   # yeni tur acar, PGN degistikce 5 dk gecikmeyle iter
    y.baslat("oyunlar/..._oyun.pgn", "Ali - Veli", tek_sefer=True)   # kayitli oyunu bir kez gonderir
    y.yeni_tur()                         # yeni oyun: ayni yayinda yeni tur
    y.durum()                            # {"url":..., "mesaj":..., "son_gonderim":...}
    y.durdur()

Jeton: https://lichess.org/account/oauth/token/create?scopes[]=study:write&description=Satranc+Kamera
Lichess API: POST /broadcast/new, POST /broadcast/{tur}/new, POST /api/broadcast/round/{id}/push
"""

import json
import os
import re
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

LICHESS = "https://lichess.org"
JETON_ADRESI = ("https://lichess.org/account/oauth/token/create?scopes[]=study:write"
                "&description=Satranc+Kamera")
KAYIT = "lichess_yayin.json"


def _ssl_baglami():
    """HTTPS sertifika dogrulamasi: certifi varsa onun guncel listesi (eski telefonlarda gerekli)."""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


_SSL = None     # olusturulan yayin ve turun kimlikleri (tekrar acilinca ayni yayin)


def _sure(sn):
    return f"{sn // 60} dk" if sn >= 60 else f"{sn} sn"


def _hamleler(pgn):
    """PGN'in saat ve yorumlari atilmis hali: yalniz saat mi degisti, yeni hamle mi var?"""
    return re.sub(r"\{[^}]*\}", "", pgn or "").split()


class LichessHatasi(Exception):
    pass


class LichessYayin:
    def __init__(self, jeton, klasor=".", gorunurluk="public", sunucu=LICHESS, aralik=3.0):
        self.jeton = (jeton or "").strip()
        self.klasor = klasor
        self.gorunurluk = gorunurluk if gorunurluk in ("public", "unlisted", "private") else "public"
        self.sunucu = sunucu.rstrip("/")
        self.aralik = aralik          # iki gonderim arasi en az bu kadar saniye (yalniz saat degistiyse)
        self.hamle_araligi = min(1.0, aralik)   # yeni hamle bekletilmez; Lichess "cok sik" derse aralik'a cikar
        self.kayit = self._kayit_oku()
        self.mesaj = "Lichess yayini hazirlaniyor..."
        self.son_gonderim = None      # zaman
        self.son_gonderilen = None    # PGN metni
        self.hata_sayisi = 0
        self._calisiyor = False
        self._is = None
        self._yeni_tur_istegi = False
        self.gecikme = 0
        self.tek_sefer = False
        self._kilit = threading.Lock()

    # ------------------------------------------------------------ HTTP

    def _istek(self, yol, veri=None, form=None, metin=None):
        url = self.sunucu + yol
        basliklar = {"Authorization": "Bearer " + self.jeton, "Accept": "application/json"}
        govde = None
        if form is not None:
            govde = urllib.parse.urlencode(form).encode("utf-8")
            basliklar["Content-Type"] = "application/x-www-form-urlencoded"
        elif metin is not None:
            govde = metin.encode("utf-8")
            basliklar["Content-Type"] = "text/plain; charset=utf-8"
        istek = urllib.request.Request(url, data=govde, headers=basliklar, method="POST" if govde else "GET")
        try:
            global _SSL
            if _SSL is None:
                _SSL = _ssl_baglami()
            with urllib.request.urlopen(istek, timeout=20, context=_SSL) as yanit:
                icerik = yanit.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            icerik = e.read().decode("utf-8", "replace")
            if e.code == 401:
                raise LichessHatasi("Lichess jetonu gecersiz (401). Ayarlar'dan yeni jeton girin.")
            if "scope" in icerik.lower():
                raise LichessHatasi("Jetonda 'study:write' izni yok. Ayarlar > Lichess'ten jeton al ile "
                                    "yeni jeton olusturun (izin hazir isaretli gelir) ve yapistirin.")
            if e.code == 429:
                raise LichessHatasi("429")
            raise LichessHatasi(f"Lichess {e.code}: {icerik[:200]}")
        except (urllib.error.URLError, OSError) as e:
            raise LichessHatasi(f"Lichess'e baglanilamadi: {getattr(e, 'reason', e)}")
        try:
            return json.loads(icerik) if icerik.strip() else {}
        except ValueError:
            return {"metin": icerik}

    # ------------------------------------------------------------ kayit

    def _kayit_yolu(self):
        return os.path.join(self.klasor, KAYIT)

    def _kayit_oku(self):
        try:
            with open(self._kayit_yolu(), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _kayit_yaz(self):
        with open(self._kayit_yolu(), "w", encoding="utf-8") as f:
            json.dump(self.kayit, f, indent=2, ensure_ascii=False)

    # ------------------------------------------------------------ yayin ve tur

    def _yayin_olustur(self, baslik):
        ad = (baslik or "Satranc Kamera")[:70]
        if len(ad) < 3:
            ad = "Satranc Kamera"
        y = self._istek("/broadcast/new", form={
            "name": ad,
            "visibility": self.gorunurluk,
            "markdown": "Masadaki tahtadan kamerayla canli aktarim (Satranc Kamera).",
        })
        tur = (y.get("tour") or {})
        if not tur.get("id"):
            raise LichessHatasi(f"Yayin olusturulamadi: {str(y)[:200]}")
        self.kayit = {"yayin_id": tur["id"], "yayin_url": tur.get("url"), "jeton_sonu": self.jeton[-4:],
                      "tur_no": 0, "gorunurluk": self.gorunurluk}
        self._kayit_yaz()

    def _tur_olustur(self):
        no = int(self.kayit.get("tur_no", 0)) + 1
        y = self._istek(f"/broadcast/{self.kayit['yayin_id']}/new", form={"name": f"Oyun {no}"})
        r = (y.get("round") or {})
        if not r.get("id"):
            raise LichessHatasi(f"Tur olusturulamadi: {str(y)[:200]}")
        self.kayit.update({"tur_no": no, "tur_id": r["id"], "tur_url": r.get("url")})
        self._kayit_yaz()
        self.son_gonderilen = None

    def _hazirla(self, baslik):
        # Jeton degistiyse (baska hesap) ya da gorunurluk degistiyse yeni yayin acilir
        if (not self.kayit.get("yayin_id") or self.kayit.get("jeton_sonu") != self.jeton[-4:]
                or self.kayit.get("gorunurluk", "public") != self.gorunurluk):
            self._yayin_olustur(baslik)

    def gonder(self, pgn):
        """PGN'i Lichess'e iter (turdaki oyunu gunceller)."""
        y = self._istek(f"/api/broadcast/round/{self.kayit['tur_id']}/push", metin=pgn)
        hatalar = [o.get("error") for o in (y.get("games") or []) if o.get("error")]
        if hatalar:
            raise LichessHatasi("Lichess PGN'i kabul etmedi: " + "; ".join(hatalar)[:200])
        return y

    # ------------------------------------------------------------ arka plan

    def baslat(self, pgn_yolu, baslik, gecikme=0, tek_sefer=False):
        """Bir oyunu Lichess'e gondermeye baslar (elle: kullanici hangi oyunu ne zaman isterse).
        Her gonderim ayni yayinda yeni bir tur ("Oyun N") acar.
        gecikme: saniye; hamleler Lichess'e bu kadar gec gider (or. 300 = 5 dakika).
        tek_sefer: kayitli (bitmis) bir oyun bir kez gonderilir, sonra durulur."""
        if not self.jeton:
            self.mesaj = "Lichess jetonu girilmemis (Ayarlar)."
            return
        self.gecikme = max(0, int(gecikme))
        self.tek_sefer = tek_sefer
        self._calisiyor = True
        self._is = threading.Thread(target=self._dongu, args=(pgn_yolu, baslik), daemon=True)
        self._is.start()

    def durdur(self):
        self._calisiyor = False
        if self.mesaj and not self.mesaj.startswith("Gonderim durduruldu"):
            self.mesaj = "Gonderim durduruldu " + time.strftime("%H:%M:%S")

    def yeni_tur(self):
        """Yeni oyun: ayni yayinda 'Oyun N+1' turu acilir."""
        self._yeni_tur_istegi = True

    def _dongu(self, pgn_yolu, baslik):
        bekle = 0.0
        hazir = False
        anlik = []          # gecikme icin: [(zaman, pgn)] sirayla
        gonderilecek = None # hazir ama henuz gidemeyen (internet yoksa kaybolmaz, sonra gider)
        while self._calisiyor:
            time.sleep(max(0.2, bekle))
            bekle = 0.0
            if not self._calisiyor:
                break
            try:
                if not hazir:
                    self._hazirla(baslik)
                    self._tur_olustur()      # her gonderilen oyun icin yeni tur
                    hazir = True
                    self.mesaj = "Lichess yayini acik: " + (self.kayit.get("tur_url") or "")
                if self._yeni_tur_istegi:
                    self._yeni_tur_istegi = False
                    self._tur_olustur()
                    anlik = []
                    self.mesaj = "Yeni oyun icin yeni tur: " + (self.kayit.get("tur_url") or "")
                try:
                    with open(pgn_yolu, encoding="utf-8") as f:
                        pgn = f.read().strip()
                except OSError:
                    continue
                simdi = time.time()
                if pgn and (not anlik or anlik[-1][1] != pgn):
                    anlik.append((simdi, pgn))
                # gecikme dolmus en yeni kayit gider (tek seferlik gonderimde beklenmez)
                hazir_olan = None
                while anlik and (self.tek_sefer or simdi - anlik[0][0] >= self.gecikme):
                    gonderilecek = anlik.pop(0)
                if gonderilecek is not None:
                    hazir_olan = gonderilecek[1]
                if hazir_olan is None:
                    if anlik and self.gecikme:
                        kalan = int(self.gecikme - (simdi - anlik[0][0]))
                        self.mesaj = (f"Gecikmeli yayin ({_sure(self.gecikme)}): siradaki hamleler "
                                      f"{kalan} sn sonra gidecek")
                    continue
                if hazir_olan == self.son_gonderilen:
                    gonderilecek = None
                    continue
                en_az = self.aralik if _hamleler(hazir_olan) == _hamleler(self.son_gonderilen) else self.hamle_araligi
                if self.son_gonderim and simdi - self.son_gonderim < en_az:
                    continue   # gonderilecek saklanir, sonraki turda gider
                self.gonder(hazir_olan)
                gonderilecek = None
                self.son_gonderilen, self.son_gonderim, self.hata_sayisi = hazir_olan, time.time(), 0
                self.mesaj = "Lichess'e gonderildi " + time.strftime("%H:%M:%S") + \
                    (f" ({_sure(self.gecikme)} gecikmeli)" if self.gecikme and not self.tek_sefer else "")
                if self.tek_sefer:
                    self._calisiyor = False
                    self.mesaj = "Kayitli oyun Lichess'e gonderildi: " + (self.kayit.get("tur_url") or "")
            except LichessHatasi as e:
                self.hata_sayisi += 1
                if str(e) == "429":
                    self.mesaj = "Lichess cok sik gonderim dedi, biraz bekleniyor..."
                    self.hamle_araligi = self.aralik
                    bekle = 30.0
                elif str(e).startswith("Lichess'e baglanilamadi") or str(e).startswith("Lichess 5"):
                    # Internet ya da Lichess gecici olarak yok: kayit telefonda suruyor, en guncel
                    # konum baglanti gelince tek seferde gider (birikmis hamlelerin hepsi)
                    bekleyen = len(anlik) + (1 if gonderilecek is not None else 0)
                    self.mesaj = (f"Baglanti yok ({time.strftime('%H:%M:%S')}): {bekleyen} guncelleme bekliyor, "
                                  f"baglanti gelince gonderilecek")
                    bekle = min(15.0, 3.0 * self.hata_sayisi)
                else:
                    self.mesaj = str(e)
                    bekle = min(60.0, 5.0 * self.hata_sayisi)
            except Exception as e:   # yayin hatasi hamle kaydini asla durdurmasin
                self.hata_sayisi += 1
                self.mesaj = f"Lichess hatasi: {e}"
                bekle = min(60.0, 5.0 * self.hata_sayisi)

    def durum(self):
        return {"url": self.kayit.get("tur_url") or self.kayit.get("yayin_url"),
                "mesaj": self.mesaj, "son_gonderim": self.son_gonderim,
                "calisiyor": self._calisiyor, "gecikme": getattr(self, "gecikme", 0)}
