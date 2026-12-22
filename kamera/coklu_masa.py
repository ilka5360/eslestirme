"""Cok masa: birden fazla telefondaki maci bilgisayarda tek sayfada izleme ve Lichess'te yayinlama.

Her masada Satranc Kamera uygulamasi acik bir telefon durur. Bu program telefonlarin web sunucusundan
(uzak.py, port 8080, PIN) maclari okur, hepsini tek sayfada gosterir ve secilen masalari ayni Lichess
yayininda birlikte gonderir. Lichess'e yalniz bu program gonderir: jeton bir kez buraya girilir,
telefonlarda Lichess kapali kalir.

    python coklu_masa.py            # sayfayi tarayicida acar (http://127.0.0.1:8090)

Lichess'te oyunlarin karismamasi icin (lila RelayUpdatePlan): bir turdaki oyunlar once GameId etiketiyle
eslestirilir. Her masa ve her oyun icin ayri GameId yazilir; gonderilmeyen oyunlar turda oldugu gibi kalir.
Baslangic konumu (FEN) degisen oyun yeni GameId alir, cunku Lichess hamleli bir bolumun kokunu degistirmez.

Mac videolarini telefonlar kaydeder; bu sayfadan baslatilir, durdurulur, izlenir. Biten videolar istenirse
bilgisayardaki videolar/ klasorune de kopyalanir (video.py).

Yalniz Python standart kutuphanesi, yayin.py, uzak.py ve video.py kullanilir. Ayarlar: masalar.json (jeton da burada, paylasmayin).
"""

import argparse
import json
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import guncelleme
import uzak
import video
import yayin

# Surum kontrolu: tablet uygulamasi (masalar_kopru.py) baslamadan once kendi degerlerini yazar
PROGRAM_KLASORU = os.path.dirname(os.path.abspath(__file__))
GUNCELLEME_URUN = "windows" if os.path.exists(os.path.join(PROGRAM_KLASORU, "arayuz.py")) else "masalar"
GUNCELLEME_KOD, GUNCELLEME_SURUM = guncelleme.KOD, guncelleme.SURUM

PORT = 8090
TELEFON_PORTU = 8080
KAYIT = "masalar.json"
PIL_SINIRI = 20            # yuzde; sarjda degilken bunun altinda uyari
KOPMA_SURESI = 10          # saniye; kisa Wi-Fi kesintileri uyari sayilmaz
VARSAYILAN_AD = "Canli satranc"
BASLANGIC_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
SAYFADAKI_DURUM = ("fen_simdi", "son_hamle", "sah_kare", "beyaz_adi", "siyah_adi", "saat_beyaz", "saat_siyah",
                   "saat_akan", "hamle_satirlari", "mesaj", "uyari", "uyumsuz", "sonuc", "duraklat",
                   "pil", "kayit")
VIDEO_HIZI = 2_500_000     # kopyalama siniri, bayt/sn: telefonun tanimasi ve Wi-Fi rahat kalsin

# Telefonlar yerel agda: sistemdeki vekil sunucu (proxy) ayari kullanilmaz
_yerel = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class TelefonHatasi(Exception):
    kod = None


# ---------------------------------------------------------------- PGN

def _etiket(ad, deger):
    deger = " ".join(str(deger).split()).replace("\\", "\\\\").replace('"', '\\"')
    return f'[{ad} "{deger}"]'


def pgn_ayir(pgn):
    """PGN metni -> (etiketler sozlugu, hamle metni)."""
    etiketler, satirlar = {}, pgn.replace("\r", "").strip().split("\n")
    i = 0
    while i < len(satirlar):
        # Telefondaki python-chess addaki tirnagi kacissiz yazar: [White "Ali "Usta""]
        m = re.match(r'\[(\w+)\s+"(.*)"\]\s*$', satirlar[i])
        if not m:
            break
        etiketler[m.group(1)] = re.sub(r'\\(["\\])', r"\1", m.group(2))
        i += 1
    return etiketler, "\n".join(satirlar[i:]).strip()


def pgn_birlestir(etiketler, hamleler):
    return "\n".join(_etiket(k, v) for k, v in etiketler.items()) + "\n\n" + (hamleler or "*")


def lichess_kabul_eder(pgn):
    """Eski telefon surumu ham kaydi verir: kural disi ya da bos hamle varsa Lichess kabul etmez."""
    return not re.search(r"(?:^|\s)--(?:\s|$)|(?:KURAL|SIRA) DISI", pgn)


# ---------------------------------------------------------------- masa (bir telefon)

class Masa:
    def __init__(self, kimlik, no, adres, pin, kayit=None):
        k = kayit or {}
        self.kimlik, self.no, self.adres, self.pin = kimlik, no, adres, pin
        self.kapali = bool(k.get("kapali", False))     # ekrandan kapatildi: okunmaz, uyarmaz
        # Kapatilan masanin bekleyen hamleleri program kapaninca kaybolur, yeniden acilista yayin baslamaz
        self.yayinda = bool(k.get("yayinda", False)) and not self.kapali
        self.duzeltme = None    # (hedef dizilis, son zaman): elle duzeltme telefonda tamamlanana kadar kayit alinmaz
        self.oyun_no = int(k.get("oyun_no", 1))
        self.oyun_turu = k.get("oyun_turu")            # bu oyunun ait oldugu Lichess turu
        self.uci = list(k.get("uci", []))              # yeni oyunu anlamak icin son gorulen hamleler
        self.fenler = list(k.get("fenler", []))        # bu oyunda gonderilen baslangic konumlari
        self.durum, self.hata, self.son_gorulme = {}, "Bağlanıyor...", 0.0
        self.pgn_uyari = None
        self.acilis, self._bilgi_zaman = time.time(), 0.0
        self._pgn, self._pgn_anahtar, self._pgn_zaman, self._yeni_yol = "", None, 0.0, True
        self.anlik = []         # [(zaman, tur, oyun kimligi, pgn)]: gecikmesi dolmamis kayitlar
        self.guncel = None      # gecikmesi dolmus son kayit (tur, oyun kimligi, pgn)
        self.bekleyen = {}      # Lichess'e gidecekler: oyun kimligi -> (tur, pgn)
        self.gonderilen = {}    # oyun kimligi -> son gonderilen pgn
        self.videolar, self._video_zaman, self._kayittaydi = [], 0.0, False   # telefondaki videolar
        self.kopyalanan = dict(k.get("kopyalanan", {}))    # telefondaki ad -> bilgisayardaki ad
        self.kopya = None                                  # suren kopyalama: (telefondaki ad, yuzde)
        self.kilit = threading.RLock()
        self.okuma_kilidi = threading.Lock()

    def kayit(self):
        return {"kimlik": self.kimlik, "no": self.no, "adres": self.adres, "pin": self.pin,
                "yayinda": self.yayinda, "kapali": self.kapali, "oyun_no": self.oyun_no, "oyun_turu": self.oyun_turu,
                "uci": self.uci, "fenler": self.fenler, "kopyalanan": self.kopyalanan}

    # -------------------------------------------------------- telefonla konusma

    def iste(self, yol, veri=None, bekle=4):
        return telefona_sor(self.adres, self.pin, yol, veri, bekle)

    def oku(self, tur_no):
        """Telefondan durum ve PGN okur. Doner: oyun bilgisi degistiyse True (kaydetmek icin)."""
        with self.okuma_kilidi:              # masa kapatilirken de okunur: eski yanit yenisini ezmesin
            return self._oku(tur_no)

    def _oku(self, tur_no):
        try:
            durum = json.loads(self.iste("/durum") or "{}")
            uci = durum.get("uci_listesi") or []
            anahtar = (uci, durum.get("beyaz_adi"), durum.get("siyah_adi"), durum.get("sonuc"),
                       durum.get("baslangic_fen"))
            if durum.get("fen_simdi"):
                if not uci:
                    # Telefondaki dosya onceki oyundan kalmis olabilir: hamlesiz PGN burada yazilir
                    self._pgn, self._pgn_zaman = self._bos_pgn(durum), time.time()
                elif anahtar != self._pgn_anahtar or time.time() - self._pgn_zaman > 5:
                    self._pgn, self._pgn_zaman = self._pgn_al(), time.time()
                self._pgn_anahtar = anahtar
        except TelefonHatasi as e:
            self.hata = str(e)
            return False
        except ValueError:
            self.hata = "Telefondan anlaşılmayan yanıt geldi."
            return False
        with self.kilit:
            if self.kapali:
                return False
            self.durum, self.hata, self.son_gorulme = durum, None, time.time()
            if not durum.get("fen_simdi"):
                return False                 # uygulama acik ama takip baslamamis
            degisti = self._oyunu_izle(uci, tur_no)
            self._kayda_al()
            return degisti

    def _bos_pgn(self, d):
        e = {"White": d.get("beyaz_adi") or "Beyaz", "Black": d.get("siyah_adi") or "Siyah", "Result": "*"}
        fen = d.get("baslangic_fen")
        if fen and fen != BASLANGIC_FEN:
            e.update({"SetUp": "1", "FEN": fen})
        return pgn_birlestir(e, "*")

    def _pgn_al(self):
        if self._yeni_yol:
            try:
                return self.iste("/lichess.pgn")
            except TelefonHatasi as e:
                if "404" not in str(e):
                    raise
                self._yeni_yol = False       # eski telefon surumu
        return self.iste("/oyun.pgn")

    # -------------------------------------------------------- mac videosu

    def videolari_oku(self, hemen=False):
        """Telefondaki video listesini arada bir ve kayit bitince yeniler. Eski surumde video yoktur."""
        kayitta = bool((self.durum.get("kayit") or {}).get("acik"))
        if self._kayittaydi and not kayitta:
            self._video_zaman = time.time() - 27       # dosyanin kapanmasi birkac saniye surebilir
        self._kayittaydi = kayitta
        if not hemen and time.time() - self._video_zaman < 30:
            return
        self._video_zaman = time.time()
        try:
            self.videolar = json.loads(self.iste("/videolar"))
        except (TelefonHatasi, ValueError):
            pass

    def video_kaydi(self, acik, cozunurluk):
        k = self.durum.get("kayit")
        if self.hata is not None:
            raise ValueError(f"Masa {self.no}: telefon bağlı değil.")
        if not k:
            raise ValueError(f"Masa {self.no}: video kaydı için telefona yeni sürümü (0.14) kurun.")
        try:
            if acik and k.get("cozunurluk") != cozunurluk:
                self.iste("/ayarlar", {"video_cozunurluk": cozunurluk})
            self.iste("/komut", {"tur": "video", "veri": acik})
        except TelefonHatasi as e:
            raise ValueError(f"Masa {self.no}: " + ("telefonda Başlat'a basın." if e.kod == 400 else str(e)))

    # -------------------------------------------------------- oyun takibi

    def _oyunu_izle(self, uci, tur_no):
        """Yeni oyun basladi mi? Geri alma ve duzeltme ayni oyundur."""
        if not self.uci and self.oyun_turu not in (None, tur_no):
            # Yeni tura gecildi ve bu masada henuz hamle yoktu: oyun yeni turda baslar
            self.oyun_no += 1
            self.oyun_turu, self.fenler, self.uci = tur_no, [], list(uci)
            return True
        if uci == self.uci and self.oyun_turu is not None:
            return False
        ortak = 0
        for a, b in zip(self.uci, uci):
            if a != b:
                break
            ortak += 1
        geri = len(self.uci) - ortak
        if (geri >= 2 and ortak == 0) or geri >= 10:
            self.oyun_no += 1
            self.oyun_turu, self.fenler = tur_no, []
        elif self.oyun_turu is None:
            self.oyun_turu = tur_no
        self.uci = list(uci)
        return True

    def _kayda_al(self):
        if not self._pgn.strip():
            return
        if self.duzeltme:
            if self.durum["fen_simdi"].split()[0] != self.duzeltme[0] and time.time() < self.duzeltme[1]:
                return
            self.duzeltme = None
        if not self._yeni_yol and not lichess_kabul_eder(self._pgn):
            self.pgn_uyari = ("Kural/sıra dışı hamle var. Telefondaki uygulama eski olduğu için yayın "
                              "duraklatıldı: uygulamayı güncelleyin.")
            return
        self.pgn_uyari = None
        e, hamleler = pgn_ayir(self._pgn)
        fen = e.get("FEN", "")
        if fen not in self.fenler:
            self.fenler.append(fen)
        oyun = f"masa{self.kimlik}-oyun{self.oyun_no}-{self.fenler.index(fen) + 1}"
        for k in ("Event", "Site", "Round", "Board", "GameId"):
            e.pop(k, None)
        for renk, varsayilan in (("White", "Beyaz"), ("Black", "Siyah")):
            if e.get(renk, "?").strip() in ("", "?", varsayilan):
                e[renk] = f"{varsayilan} (Masa {self.no})"
        yer = str((self.durum.get("turnuva") or {}).get("yer") or "").strip()
        bas = {"Site": yer or f"Masa {self.no}", "Round": str(self.oyun_turu), "Board": str(self.no), "GameId": oyun}
        pgn = pgn_birlestir({**bas, **e}, hamleler)
        son = self.anlik[-1][1:] if self.anlik else self.guncel
        if son != (self.oyun_turu, oyun, pgn):
            self.anlik.append((time.time(), self.oyun_turu, oyun, pgn))

    def bilgileri_esitle(self, etkinlik):
        """Etkinlik, tur ve masa no bilgisayardan telefona gider: telefondaki kayit da ayni bilgiyi tasir."""
        t = self.durum.get("turnuva")
        if not isinstance(t, dict) or self.oyun_turu is None or time.time() - self._bilgi_zaman < 10:
            return
        istenen = {"tur": str(self.oyun_turu), "masa": str(self.no)}
        if etkinlik:
            istenen["etkinlik"] = etkinlik
        fark = {k: v for k, v in istenen.items() if str(t.get(k) or "") != v}
        if fark:
            self._bilgi_zaman = time.time()
            try:
                self.iste("/ayarlar", fark)
            except TelefonHatasi:
                pass

    def uyarilar(self):
        """Mudahale isteyen durumlar (erken uyari), en onemlisi once."""
        d, u = self.durum, []
        if self.hata is not None:
            if time.time() - max(self.son_gorulme, self.acilis) >= KOPMA_SURESI:
                u.append(self.hata)
            return u
        if (d.get("goruntu_yasi") or 0) > 8:
            u.append("Kameradan görüntü gelmiyor. Telefonun ekranı açık ve uygulama önde mi?")
        elif d.get("tahta_uyari"):
            u.append(d["tahta_uyari"])
        pil = d.get("pil") or {}
        if pil and not pil.get("sarjda") and pil.get("yuzde", 100) <= PIL_SINIRI:
            u.append(f"Pil %{pil['yuzde']}: telefonu şarja takın.")
        k = d.get("kayit") or {}
        if k.get("hata"):
            u.append("Video: " + str(k["hata"]))
        elif k.get("acik") and (k.get("bos") or video.AZ_YER) < video.AZ_YER:
            u.append("Telefonda video için yer azaldı (1 GB'den az). Eski videoları silin.")
        return u

    def konum_uygula(self, konum):
        """Elle duzeltilen konumu ('dizilis w|b') telefondaki kayda isler; hamle gecmisi korunur."""
        konum = uzak.konum_denetle(konum)
        hedef, sira = konum.split()
        fen = self.durum.get("fen_simdi")
        if self.hata is not None or not fen:
            raise ValueError("Telefon bağlı değil ya da takip başlamamış.")
        with self.kilit:
            self.duzeltme = (hedef, time.time() + 15)
        try:
            try:
                self.iste("/komut", {"tur": "konum", "veri": konum})
                return
            except TelefonHatasi as e:
                if e.kod != 400:
                    raise
            # Eski telefon surumu: kareler tek tek duzeltilir, sira degistirilemez
            eski, yeni = _kareler(fen), _kareler(hedef)
            for kare in range(64):
                if eski[kare] != yeni[kare]:
                    self.iste("/komut", {"tur": "duzenle", "veri": [kare, yeni[kare]]})
        except TelefonHatasi as e:
            self.duzeltme = None
            raise ValueError(str(e))
        if fen.split()[1] != sira:
            raise ValueError("Taşlar düzeltildi ama sıra değiştirilemedi: telefona yeni sürümü kurun.")

    def olgunlastir(self, gecikme):
        """Gecikmesi dolan kayitlari siradan cikarir; yayindaysa gonderilecekler listesine koyar."""
        with self.kilit:
            sinir = time.time() - gecikme
            while self.anlik and self.anlik[0][0] <= sinir:
                _, tur, oyun, pgn = self.anlik.pop(0)
                self.guncel = (tur, oyun, pgn)
                if self.yayinda:
                    self.bekleyen[oyun] = (tur, pgn)

    def yayin_ac(self, acik):
        with self.kilit:
            self.yayinda = acik
            self.bekleyen = {}
            if acik and self.guncel:
                tur, oyun, pgn = self.guncel
                self.bekleyen[oyun] = (tur, pgn)

    def ozet(self, gecikme):
        with self.kilit:
            kalan = None
            if self.yayinda and self.anlik and gecikme:
                kalan = max(0, int(self.anlik[0][0] + gecikme - time.time()))
            ty = self.durum.get("yayin") or {}
            return {"kimlik": self.kimlik, "no": self.no, "adres": self.adres,
                    "yonet": f"{self.adres}/?pin={urllib.parse.quote(self.pin)}",
                    "bagli": self.hata is None, "hata": self.hata, "yayinda": self.yayinda, "kalan": kalan,
                    "uyarilar": self.uyarilar(), "pgn_uyari": self.pgn_uyari, "telefon_gonderiyor": bool(ty.get("calisiyor")),
                    "durum": {k: self.durum.get(k) for k in SAYFADAKI_DURUM}}


def _kareler(fen):
    """FEN dizilisi -> 64 kare (a1=0), bos kare None."""
    kareler = [None] * 64
    for i, sira in enumerate(fen.split()[0].split("/")):
        sutun = 0
        for c in sira:
            if c.isdigit():
                sutun += int(c)
            else:
                kareler[(7 - i) * 8 + sutun] = c
                sutun += 1
    return kareler


def adres_duzelt(metin):
    """'192.168.1.50', '192.168.1.50:8080' ya da telefonun paylastigi '...?pin=1234' -> (adres, pin)."""
    metin = metin.strip()
    if "://" not in metin:
        metin = "http://" + metin
    try:
        u = urllib.parse.urlparse(metin)
        host, port = u.hostname, u.port or TELEFON_PORTU
    except ValueError:
        host = None
    if not host or u.scheme != "http" or not re.fullmatch(r"[A-Za-z0-9.-]+", host):
        raise ValueError("Adres anlaşılmadı. Örnek: 192.168.1.50")
    return f"http://{host}:{port}", (urllib.parse.parse_qs(u.query).get("pin") or [""])[0]


def telefona_sor(adres, pin, yol, veri=None, bekle=4):
    govde = None if veri is None else json.dumps(veri).encode("utf-8")
    istek = urllib.request.Request(adres + yol, data=govde,
                                   headers={"X-Pin": pin, "Content-Type": "application/json"})
    try:
        with _yerel.open(istek, timeout=bekle) as y:
            return y.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        if e.code == 403:
            raise TelefonHatasi("PIN yanlış.")
        hata = TelefonHatasi(f"Telefon hatası {e.code}")
        hata.kod = e.code
        raise hata
    except (urllib.error.URLError, OSError):
        raise TelefonHatasi("Telefona ulaşılamıyor. Uygulama açık ve aynı Wi-Fi'da mı?")


def telefonlari_bul(ip=None):
    """Ayni agda (/24) Satranc Kamera acik telefonlarin adresleri."""
    if ip is None:
        ip = uzak.yerel_ip()
    if ip.startswith("127."):
        return []
    on = ip.rsplit(".", 1)[0]

    def dene(i):
        adres = f"{on}.{i}"
        try:
            socket.create_connection((adres, TELEFON_PORTU), timeout=0.6).close()
            with _yerel.open(f"http://{adres}:{TELEFON_PORTU}/", timeout=2) as y:
                if "Satranç Kamera" in y.read(2000).decode("utf-8", "replace"):
                    return f"http://{adres}:{TELEFON_PORTU}"
        except (OSError, ValueError):
            pass
        return None

    with ThreadPoolExecutor(64) as havuz:
        return [a for a in havuz.map(dene, range(1, 255)) if a]


# ---------------------------------------------------------------- tum masalar ve Lichess

class Salon:
    def __init__(self, klasor=".", lichess=yayin.LICHESS, aralik=3.0):
        self.yol = os.path.join(klasor, KAYIT)
        self.lichess, self.aralik = lichess, aralik
        try:
            with open(self.yol, encoding="utf-8") as f:
                k = json.load(f)
        except (OSError, ValueError):
            k = {}
        self.ayar = {"jeton": "", "yayin_adi": VARSAYILAN_AD, "gorunurluk": "public", "gecikme": 0,
                     "video_cozunurluk": video.VARSAYILAN_COZUNURLUK, "video_kopyala": True}
        self.ayar.update(k.get("ayar", {}))
        self.tur_no = int(k.get("tur_no", 1))
        self.lichess_kaydi = k.get("lichess", {})   # yayin_id, yayin_url, turlar {no: {id, url}}
        self.masalar = [Masa(m["kimlik"], m["no"], m["adres"], m["pin"], m) for m in k.get("masalar", [])]
        self.bulunan, self.araniyor = [], False
        self.mesaj, self.son_gonderim, self.hata_sayisi, self.bekle_kadar = "", 0.0, 0, 0.0
        self.video_klasoru = os.path.join(os.path.abspath(klasor), video.KLASOR)
        self.video_mesaj = ""
        self.guncelleme, self.guncelleme_hata, self.guncelleme_zaman = None, "", ""
        self.kilit = threading.RLock()
        self.calisiyor = False

    def kaydet(self):
        with self.kilit:
            veri = {"ayar": self.ayar, "tur_no": self.tur_no, "lichess": self.lichess_kaydi,
                    "masalar": [m.kayit() for m in self.masalar]}
            with open(self.yol + ".yeni", "w", encoding="utf-8") as f:
                json.dump(veri, f, indent=2, ensure_ascii=False)
            os.replace(self.yol + ".yeni", self.yol)

    # -------------------------------------------------------- masalar

    def masa(self, kimlik):
        for m in self.masalar:
            if m.kimlik == int(kimlik):
                return m
        raise ValueError("Masa bulunamadı.")

    def masa_ekle(self, metin, pin=""):
        adres, adres_pin = adres_duzelt(metin)
        pin = (pin or adres_pin).strip()
        if not re.fullmatch(r"\d{4}", pin):
            raise ValueError("Telefondaki 4 haneli PIN'i yazın (Diğer > Bilgisayardan yönet).")
        try:
            telefona_sor(adres, pin, "/durum")
        except TelefonHatasi as e:
            raise ValueError(str(e))
        with self.kilit:
            for m in self.masalar:
                if m.adres == adres:
                    if not m.kapali:
                        raise ValueError("Bu telefon zaten ekli.")
                    m.pin = pin
                    self.masa_kapat(m.kimlik, False)
                    return
            self.lichess_kaydi["son_kimlik"] = kimlik = max(
                [m.kimlik for m in self.masalar] + [int(self.lichess_kaydi.get("son_kimlik", 0))]) + 1
            nolar = {m.no for m in self.masalar}
            no = next(i for i in range(1, 1000) if i not in nolar)
            m = Masa(kimlik, no, adres, pin)
            self.masalar.append(m)
            self.masalar.sort(key=lambda x: x.no)
            self.bulunan = [a for a in self.bulunan if a != adres]
        self.kaydet()
        if self.calisiyor:
            self._izle(m)

    def masa_no(self, kimlik, no):
        no = int(no)
        if not 1 <= no <= 999:
            raise ValueError("Masa numarası 1-999 olmalı.")
        with self.kilit:
            m = self.masa(kimlik)
            for diger in self.masalar:
                if diger is not m and diger.no == no:
                    diger.no = m.no          # yer degistir
            m.no = no
            self.masalar.sort(key=lambda x: x.no)
        self.kaydet()

    def masa_kapat(self, kimlik, kapali):
        """Masayi ekrandan kaldirir (kimlik None: sonucu belli olan butun masalar) ya da geri getirir.
        O ana kadarki hamleler, gecikmeli olanlar dahil, Lichess'e gider; sonra o masanin yayini biter."""
        masalar = [x for x in self.masalar if x.durum.get("sonuc")] if kimlik is None else [self.masa(kimlik)]
        if kapali:
            # Son okumadan sonra oynanmis hamle kaybolmasin: kapatmadan once bir kez daha okunur
            with ThreadPoolExecutor(8) as havuz:
                list(havuz.map(lambda m: m.oku(self.tur_no), [m for m in masalar if m.yayinda and m.hata is None]))
        with self.kilit:
            for m in masalar:
                with m.kilit:
                    m.kapali = kapali
                    if not kapali:
                        m.hata, m.acilis = "Bağlanıyor...", time.time()
        self.kaydet()

    def masa_sil(self, kimlik):
        with self.kilit:
            self.masalar.remove(self.masa(kimlik))
        self.kaydet()

    def adlar(self, kimlik, beyaz, siyah):
        try:
            self.masa(kimlik).iste("/ayarlar", {"beyaz_adi": str(beyaz)[:80], "siyah_adi": str(siyah)[:80]})
        except TelefonHatasi as e:
            raise ValueError(str(e))

    def ara(self):
        """Telefonlari arar. Adresi degismis bilinen telefonlari PIN'inden taniyip yeniden baglar."""
        if self.araniyor:
            return
        self.araniyor = True

        def calis():
            try:
                adresler = telefonlari_bul()
                bilinen = {m.adres for m in self.masalar}
                yeni = []
                for a in adresler:
                    if a in bilinen:
                        continue
                    uyan = []
                    for m in self.masalar:
                        if m.hata is not None and m.adres not in adresler:
                            try:
                                telefona_sor(a, m.pin, "/durum")
                                uyan.append(m)
                            except TelefonHatasi:
                                pass
                    if len(uyan) == 1:
                        uyan[0].adres = a
                    else:
                        yeni.append(a)
                self.bulunan = yeni
                self.kaydet()
            finally:
                self.araniyor = False

        threading.Thread(target=calis, daemon=True).start()

    # -------------------------------------------------------- ayarlar ve yayin

    def ayarla(self, yeni):
        with self.kilit:
            a = self.ayar
            if str(yeni.get("jeton") or "").strip():
                a["jeton"] = str(yeni["jeton"]).strip()[:200]
            if "yayin_adi" in yeni:
                ad = " ".join(str(yeni["yayin_adi"]).split())[:70]
                if len(ad) < 3:
                    raise ValueError("Yayın adı en az 3 harf olmalı.")
                a["yayin_adi"] = ad
            if yeni.get("gorunurluk") in ("public", "unlisted", "private"):
                a["gorunurluk"] = yeni["gorunurluk"]
            if "gecikme" in yeni:
                a["gecikme"] = min(3600, max(0, int(yeni["gecikme"])))
            self.hata_sayisi, self.bekle_kadar = 0, 0.0
        self.kaydet()

    def yayinla(self, kimlik, acik):
        """kimlik None ise butun masalar."""
        if acik and not self.ayar["jeton"]:
            raise ValueError("Önce Lichess ayarlarına jetonu girin.")
        with self.kilit:
            for m in ([x for x in self.masalar if not x.kapali] if kimlik is None else [self.masa(kimlik)]):
                if m.yayinda != acik:
                    m.yayin_ac(acik)
        self.kaydet()

    def yeni_tur(self):
        """Suren oyunlar kendi turunda kalir; bundan sonra baslayan oyunlar yeni turda cikar."""
        with self.kilit:
            self.tur_no += 1
        self.kaydet()

    def yeni_yayin(self):
        """Yeni turnuva: bir sonraki gonderimde Lichess'te yeni yayin acilir, turlar 1'den baslar."""
        with self.kilit:
            for m in self.masalar:
                m.yayin_ac(False)
            self.lichess_kaydi = {"son_kimlik": self.lichess_kaydi.get("son_kimlik", 0)}
            self.tur_no = 1
            for m in self.masalar:
                with m.kilit:
                    m.anlik, m.guncel, m.gonderilen, m.oyun_turu = [], None, {}, 1
        self.kaydet()

    def _tur_hazirla(self, istemci, tur):
        """Yayin ve tur Lichess'te yoksa acar. Doner: tur kimligi."""
        k, a = self.lichess_kaydi, self.ayar
        if not k.get("yayin_id") or k.get("jeton_sonu") != a["jeton"][-4:] or k.get("gorunurluk") != a["gorunurluk"]:
            y = istemci._istek("/broadcast/new", form={
                "name": a["yayin_adi"], "visibility": a["gorunurluk"],
                "markdown": "Masalardaki tahtalardan kamerayla canli aktarim (Satranc Kamera)."})
            t = y.get("tour") or {}
            if not t.get("id"):
                raise yayin.LichessHatasi(f"Yayin olusturulamadi: {str(y)[:200]}")
            with self.kilit:
                self.lichess_kaydi = k = {"yayin_id": t["id"], "yayin_url": t.get("url"),
                                          "jeton_sonu": a["jeton"][-4:], "gorunurluk": a["gorunurluk"],
                                          "son_kimlik": k.get("son_kimlik", 0), "turlar": {}}
                for m in self.masalar:
                    m.gonderilen = {}
            self.kaydet()
        turlar = k.setdefault("turlar", {})
        if str(tur) not in turlar:
            y = istemci._istek(f"/broadcast/{k['yayin_id']}/new", form={"name": f"Tur {tur}"})
            r = y.get("round") or {}
            if not r.get("id"):
                raise yayin.LichessHatasi(f"Tur olusturulamadi: {str(y)[:200]}")
            turlar[str(tur)] = {"id": r["id"], "url": r.get("url")}
            self.kaydet()
        return turlar[str(tur)]["id"]

    def gonder(self):
        """Degisen oyunlari turlarina gore tek istekte gonderir. Doner: gonderilen oyun sayisi."""
        turlar = {}
        for m in list(self.masalar):
            with m.kilit:
                if not m.yayinda:
                    continue
                for oyun, (tur, pgn) in list(m.bekleyen.items()):
                    if m.gonderilen.get(oyun) == pgn:
                        del m.bekleyen[oyun]
                    else:
                        turlar.setdefault(tur, []).append((m, oyun, pgn))
        sayi, hatalar = 0, []
        istemci = yayin.LichessYayin(self.ayar["jeton"], os.path.dirname(self.yol) or ".", sunucu=self.lichess)
        for tur, liste in sorted(turlar.items()):
            kimlik = self._tur_hazirla(istemci, tur)
            metin = "\n\n".join(pgn_birlestir({"Event": self.ayar["yayin_adi"], **pgn_ayir(pgn)[0]},
                                              pgn_ayir(pgn)[1]) for _, _, pgn in liste)
            y = istemci._istek(f"/api/broadcast/round/{kimlik}/push", metin=metin)
            sonuclar = y.get("games") or []
            for i, (m, oyun, pgn) in enumerate(liste):
                hata = sonuclar[i].get("error") if i < len(sonuclar) else None
                if hata:
                    hatalar.append(f"Masa {m.no}: {hata}")
                # Reddedilen PGN tekrar gonderilmez; hamle degisince yenisi gider
                with m.kilit:
                    m.gonderilen[oyun] = pgn
                    if m.bekleyen.get(oyun) == (tur, pgn):
                        del m.bekleyen[oyun]
                sayi += not hata
        if hatalar:
            self.mesaj = "Lichess kabul etmedi: " + "; ".join(hatalar)[:300]
        elif sayi:
            self.mesaj = f"Lichess'e gönderildi {time.strftime('%H:%M:%S')} ({sayi} masa)"
        return sayi

    def _yayin_adimi(self):
        for m in list(self.masalar):
            m.olgunlastir(self.ayar["gecikme"])
            with m.kilit:
                bitti = m.kapali and m.yayinda and not m.anlik and not m.bekleyen
                if bitti:
                    m.yayin_ac(False)
            if bitti:
                self.kaydet()
        simdi = time.time()
        if simdi < self.bekle_kadar or simdi - self.son_gonderim < self.aralik:
            return
        if not any(m.yayinda and m.bekleyen for m in list(self.masalar)):
            return
        try:
            self.son_gonderim = simdi
            self.gonder()
            self.hata_sayisi = 0
        except yayin.LichessHatasi as e:
            self.hata_sayisi += 1
            cok_sik = str(e) == "429"
            self.mesaj = "Lichess çok sık gönderim dedi, bir dakika bekleniyor." if cok_sik else str(e)
            if self.mesaj.startswith("Lichess 404"):
                self.mesaj = ("Yayın Lichess'te bulunamadı (silinmiş olabilir). Lichess ayarları > "
                              "Yeni turnuva yayını ile yenisini açın.")
            self.bekle_kadar = time.time() + (60 if cok_sik else min(60, 5 * self.hata_sayisi))

    # -------------------------------------------------------- mac videolari

    def video_kaydi(self, kimlik, acik):
        """kimlik None: bagli butun masalar."""
        if kimlik is not None:
            return self.masa(kimlik).video_kaydi(acik, self.ayar["video_cozunurluk"])
        masalar = [m for m in self.masalar if not m.kapali and m.hata is None
                   and bool((m.durum.get("kayit") or {}).get("acik")) != acik]

        def dene(m):
            try:
                m.video_kaydi(acik, self.ayar["video_cozunurluk"])
            except ValueError as e:
                return str(e)
        with ThreadPoolExecutor(8) as havuz:
            hatalar = [h for h in havuz.map(dene, masalar) if h]
        if hatalar:
            raise ValueError(" ".join(hatalar))

    def video_listesi(self):
        """Bilgisayardaki ve telefonlardaki videolar tek listede, en yenisi once."""
        liste, sahipler = [], {}
        for m in list(self.masalar):
            telefonda = {v["ad"] for v in m.videolar}
            sahipler.update({pc: (m, ad) for ad, pc in m.kopyalanan.items() if ad in telefonda})
        yereller = set()
        for v in video.listele(self.video_klasoru):
            yereller.add(v["ad"])
            m, ad = sahipler.get(v["ad"], (None, None))
            liste.append({**v, "pc": True, "masa": m.no if m else None, "kimlik": m.kimlik if m else None,
                          "telefon_adi": ad, "adres": "/video/" + v["ad"]})
        for m in list(self.masalar):
            for v in m.videolar:
                if m.kopyalanan.get(v["ad"]) in yereller:
                    continue
                kopya = m.kopya
                liste.append({**v, "pc": False, "masa": m.no, "kimlik": m.kimlik, "telefon_adi": v["ad"],
                              "adres": f"{m.adres}/video/{v['ad']}?pin={urllib.parse.quote(m.pin)}",
                              "yuzde": kopya[1] if kopya and kopya[0] == v["ad"] else None})
        return sorted(liste, key=lambda v: v["ad"], reverse=True)

    def video_sil(self, ad, kimlik=None):
        """kimlik verilirse o masanin telefonundan, verilmezse bilgisayardan siler."""
        if kimlik is None:
            return video.sil(self.video_klasoru, ad)
        m = self.masa(kimlik)
        try:
            m.iste("/komut", {"tur": "video_sil", "veri": ad})
        except TelefonHatasi as e:
            raise ValueError(str(e))
        m.videolar = [v for v in m.videolar if v["ad"] != ad]
        if m.kopyalanan.pop(ad, None):
            self.kaydet()

    def _kopyalanacak(self):
        for m in list(self.masalar):
            if m.hata is None or m.kapali:
                for v in reversed(m.videolar):       # once eskiler
                    if v["ad"] not in m.kopyalanan:
                        return m, v
        return None

    def _video_kopyala(self, m, v):
        """Bir videoyu telefondan bilgisayara alir; yarim kalmissa kaldigi yerden surer."""
        ad = v["ad"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.mp4", ad):
            m.kopyalanan[ad] = ""                    # beklenmeyen ad: dosya yolu olarak kullanilmaz
            return
        hedef = ad if "_Masa" in ad else f"{ad[:19]}_Masa{m.no}{ad[19:]}"
        os.makedirs(self.video_klasoru, exist_ok=True)
        yol = os.path.join(self.video_klasoru, hedef)
        if os.path.exists(yol) and os.path.getsize(yol) != v["boyut"]:
            hedef = f"{hedef[:-4]}_{m.kimlik}.mp4"
            yol = os.path.join(self.video_klasoru, hedef)
        if not (os.path.exists(yol) and os.path.getsize(yol) == v["boyut"]):
            if (video.bos_yer(self.video_klasoru) or 0) < v["boyut"] + 500_000_000:
                raise ValueError("Bilgisayarda yer az: videolar kopyalanamıyor.")
            gecici = yol[:-4] + video.YARIM
            alinan = os.path.getsize(gecici) if os.path.exists(gecici) else 0
            if alinan > v["boyut"]:
                alinan = 0
            istek = urllib.request.Request(f"{m.adres}/video/{ad}",
                                           headers={"X-Pin": m.pin, "Range": f"bytes={alinan}-"})
            if alinan < v["boyut"]:
                with _yerel.open(istek, timeout=15) as y, open(gecici, "ab" if alinan else "wb") as f:
                    bas, bas_bayt = time.time(), alinan
                    while self.calisiyor and self.ayar["video_kopyala"]:
                        parca = y.read(262144)
                        if not parca:
                            break
                        f.write(parca)
                        alinan += len(parca)
                        m.kopya = (ad, int(100 * alinan / v["boyut"]))
                        time.sleep(max(0.0, (alinan - bas_bayt) / VIDEO_HIZI - (time.time() - bas)))
            if alinan != v["boyut"]:
                return                               # baglanti koptu ya da kapatildi: sonra surer
            os.replace(gecici, yol)
        m.kopyalanan[ad] = hedef
        self.kaydet()

    def _video_adimi(self):
        for m in list(self.masalar):
            if m.kapali:                             # kapatilan masanin son videosu da alinir
                m.videolari_oku()
        is_ = self._kopyalanacak() if self.ayar["video_kopyala"] else None
        if is_ is None:
            return False
        m, v = is_
        try:
            self._video_kopyala(m, v)
            self.video_mesaj = ""
            return m.kopyalanan.get(v["ad"]) is not None
        except (OSError, ValueError) as e:
            self.video_mesaj = str(e) if isinstance(e, ValueError) else f"Masa {m.no}: video kopyalanamadı, yeniden denenecek."
            m.videolari_oku(hemen=True)              # telefondan silinmis olabilir
            return False
        finally:
            m.kopya = None

    # -------------------------------------------------------- arka plan

    def _izle(self, m):
        def dongu():
            while self.calisiyor and m in self.masalar:
                if m.kapali:
                    time.sleep(0.5)
                    continue
                try:
                    if m.oku(self.tur_no):
                        self.kaydet()
                    if m.hata is None and m.durum.get("kayit"):
                        m.videolari_oku()
                    ad = self.ayar["yayin_adi"]
                    m.bilgileri_esitle(ad if ad != VARSAYILAN_AD else None)
                except Exception as e:       # bir masadaki hata digerlerini durdurmasin
                    m.hata = f"Beklenmeyen hata: {e}"
                time.sleep(1.0 if m.hata is None else 3.0)
        threading.Thread(target=dongu, daemon=True).start()

    # -------------------------------------------------------- surum kontrolu

    def guncelleme_denetle(self):
        """Yeni surum var mi? Internet yoksa sessiz kalir, son bilinen bilgi durur."""
        self.guncelleme_hata = ""
        try:
            self.guncelleme = guncelleme.denetle(GUNCELLEME_URUN, GUNCELLEME_KOD)
        except guncelleme.GuncellemeHatasi as e:
            self.guncelleme_hata = str(e)
        self.guncelleme_zaman = time.strftime("%H:%M")

    def guncelle(self):
        """Bilgisayarda yeni surumu kurup programi yeniden acar (tablette APK'yi Android kurar)."""
        if self.guncelleme is None or GUNCELLEME_URUN == "tablet":
            raise ValueError("Kurulacak yeni sürüm yok.")
        if any(m.yayinda for m in self.masalar):
            raise ValueError("Önce masaların Lichess yayınını durdurun. Güncelleme programı yeniden başlatır.")
        guncelleme.kur(self.guncelleme, PROGRAM_KLASORU)
        self.kaydet()
        guncelleme.yeniden_baslat(PROGRAM_KLASORU, "import coklu_masa; coklu_masa.main(['--tarayici-yok'])")
        threading.Timer(0.5, os._exit, (0,)).start()

    def baslat(self):
        self.calisiyor = True

        def surum_dongusu():
            while self.calisiyor:
                self.guncelleme_denetle()
                time.sleep(6 * 3600)
        threading.Thread(target=surum_dongusu, daemon=True).start()
        for m in self.masalar:
            self._izle(m)

        def yayin_dongusu():
            while self.calisiyor:
                try:
                    self._yayin_adimi()
                except Exception as e:
                    self.mesaj, self.bekle_kadar = f"Yayin hatasi: {e}", time.time() + 10
                time.sleep(0.5)
        threading.Thread(target=yayin_dongusu, daemon=True).start()

        def video_dongusu():
            while self.calisiyor:
                try:
                    kopyalandi = self._video_adimi()
                except Exception as e:
                    self.video_mesaj, kopyalandi = f"Video hatası: {e}", False
                time.sleep(0.5 if kopyalandi else 5)
        threading.Thread(target=video_dongusu, daemon=True).start()

    def ozet(self):
        k, a = self.lichess_kaydi, self.ayar
        tur = (k.get("turlar") or {}).get(str(self.tur_no)) or {}
        return {"masalar": [m.ozet(a["gecikme"]) for m in list(self.masalar) if not m.kapali],
                "kapali": [m.ozet(a["gecikme"]) for m in list(self.masalar) if m.kapali],
                "bulunan": self.bulunan, "araniyor": self.araniyor, "tur_no": self.tur_no, "mesaj": self.mesaj,
                "url": tur.get("url") or k.get("yayin_url"),
                "ayar": {"yayin_adi": a["yayin_adi"], "gorunurluk": a["gorunurluk"], "gecikme": a["gecikme"],
                         "jeton_sonu": a["jeton"][-4:],
                         "video_cozunurluk": a["video_cozunurluk"], "video_kopyala": a["video_kopyala"]},
                "surum": GUNCELLEME_SURUM, "guncelleme": self.guncelleme and {
                    "surum": self.guncelleme["surum"], "notlar": self.guncelleme["notlar"],
                    "adres": self.guncelleme["adres"] if GUNCELLEME_URUN == "tablet" else None},
                "guncelleme_hata": self.guncelleme_hata, "guncelleme_zaman": self.guncelleme_zaman,
                "video_mesaj": self.video_mesaj, "klasor_acilir": hasattr(os, "startfile")}

    def komut(self, v):
        tur = v.get("tur")
        if tur == "ara":
            self.ara()
        elif tur == "ekle":
            self.masa_ekle(str(v.get("adres", "")), str(v.get("pin", "")))
        elif tur == "sil":
            self.masa_sil(v["kimlik"])
        elif tur == "kapat_masa":
            self.masa_kapat(v.get("kimlik"), bool(v.get("kapali")))
        elif tur == "konum":
            self.masa(v["kimlik"]).konum_uygula(v.get("konum", ""))
        elif tur == "no":
            self.masa_no(v["kimlik"], v["no"])
        elif tur == "adlar":
            self.adlar(v["kimlik"], v.get("beyaz", ""), v.get("siyah", ""))
        elif tur == "yayinla":
            self.yayinla(v.get("kimlik"), bool(v.get("acik")))
        elif tur == "yeni_tur":
            self.yeni_tur()
        elif tur == "yeni_yayin":
            self.yeni_yayin()
        elif tur == "ayar":
            self.ayarla(v)
        elif tur == "video":
            self.video_kaydi(v.get("kimlik"), bool(v.get("acik")))
        elif tur == "video_ayar":
            if v.get("cozunurluk") in video.COZUNURLUKLER:
                self.ayar["video_cozunurluk"] = v["cozunurluk"]
            if "kopyala" in v:
                self.ayar["video_kopyala"] = bool(v["kopyala"])
            self.kaydet()
        elif tur == "video_sil":
            self.video_sil(str(v.get("ad", "")), v.get("kimlik"))
        elif tur == "video_klasor":
            os.makedirs(self.video_klasoru, exist_ok=True)
            if hasattr(os, "startfile"):
                os.startfile(self.video_klasoru)
        elif tur == "guncelleme_denetle":
            self.guncelleme_denetle()
        elif tur == "guncelle":
            self.guncelle()
        elif tur == "kapat":
            self.kaydet()
            threading.Timer(0.5, os._exit, (0,)).start()
        else:
            raise ValueError("Bilinmeyen komut.")


# ---------------------------------------------------------------- bilgisayardaki sayfa

def sunucu_ac(salon, port=PORT):
    """Sayfa yalniz bu bilgisayardan acilir (127.0.0.1)."""
    class Isleyici(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _gonder(self, kod, icerik, tur="application/json; charset=utf-8"):
            govde = icerik.encode("utf-8")
            self.send_response(kod)
            self.send_header("Content-Type", tur)
            self.send_header("Content-Length", str(len(govde)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(govde)

        def _yerel_mi(self):
            # Baska bir web sitesi bu sayfaya istek gonderemesin
            return (self.headers.get("Host") or "").split(":")[0] in ("127.0.0.1", "localhost")

        def do_GET(self):
            if not self._yerel_mi():
                return self._gonder(403, "{}")
            if self.path == "/":
                return self._gonder(200, SAYFA, "text/html; charset=utf-8")
            if self.path == "/masalar":
                return self._gonder(200, json.dumps(salon.ozet(), ensure_ascii=False))
            if self.path == "/videolar":
                return self._gonder(200, json.dumps(salon.video_listesi(), ensure_ascii=False))
            if self.path.startswith("/video/"):
                dosya = video.yol(salon.video_klasoru, urllib.parse.unquote(self.path[len("/video/"):]))
                return video.http_gonder(self, dosya) if dosya else self._gonder(404, "{}")
            return self._gonder(404, "{}")

        def do_POST(self):
            if not self._yerel_mi() or self.headers.get("X-Masa") != "1" or self.path != "/komut":
                return self._gonder(403, "{}")
            try:
                uzunluk = min(int(self.headers.get("Content-Length", "0")), 20000)
                salon.komut(json.loads(self.rfile.read(uzunluk).decode("utf-8")))
                return self._gonder(200, '{"tamam": true}')
            except (ValueError, KeyError, TypeError) as e:
                return self._gonder(400, json.dumps({"hata": str(e)}, ensure_ascii=False))

    s = ThreadingHTTPServer(("127.0.0.1", port), Isleyici)
    s.daemon_threads = True
    return s


SAYFA = r"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Satranç masaları</title>
<style>
 *{box-sizing:border-box}
 body{margin:0;background:#161512;color:#e0e0e0;font:15px system-ui,Segoe UI,Arial,sans-serif}
 header{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:10px 16px;background:#262421;position:sticky;top:0;z-index:5}
 header h1{font-size:18px;margin:0 8px 0 0} header .bos{flex:1}
 button,select,input{font:inherit;color:#fff;background:#3a3835;border:1px solid #666;border-radius:4px;padding:7px 10px}
 button{cursor:pointer} button:hover{background:#4a4845} button:disabled{opacity:.5;cursor:default}
 button.ana{background:#2e7d32;border-color:#2e7d32} button.dur{background:#a02c22;border-color:#a02c22}
 :focus-visible{outline:2px solid #7fb3ff;outline-offset:2px} a{color:#7fb3ff}
 #durum{padding:8px 16px;min-height:36px} .hata{color:#ff9d8f}
 main{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;padding:0 16px 20px}
 .masa{background:#262421;border-radius:6px;padding:10px;border:2px solid transparent;min-width:0} .masa.yayinda{border-color:#2e7d32} .masa.alarm{border-color:#e53935}
 .alarmlar{background:#a02c22;color:#fff;padding:8px 10px;border-radius:4px;margin-bottom:6px;overflow-wrap:anywhere} .alarmlar:empty{display:none}
 .ust button{padding:0 9px;font-size:18px;line-height:28px} #kapali{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:0 16px 24px} #kapali:empty{display:none}
 #guncelleme{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;background:#1f3d5c;padding:8px 16px} #guncelleme:empty{display:none} #guncelleme a{color:#fff;font-weight:600}
 #surum{color:#b9b5ae;font-size:13px;padding:0 16px 20px} #surum button{padding:4px 8px}
 #alarm{background:#a02c22;color:#fff;padding:8px 16px;font-weight:600} #alarm:empty{display:none}
 .ust{display:flex;align-items:center;gap:8px;margin-bottom:6px} .ust b{font-size:17px} .ust span{flex:1;text-align:right;font-size:13px;color:#b9b5ae}
 .oyuncu{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0}
 .oyuncu .ad{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
 .saat{font:18px ui-monospace,Consolas,monospace;padding:1px 8px;border-radius:4px;background:#3a3835} .saat.akan{background:#2e7d32;color:#fff}
 .tahta{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;container-type:inline-size}
 .k{display:flex;align-items:center;justify-content:center;font-size:10.5cqw;line-height:1;aspect-ratio:1;color:#000;background:#b58863;position:relative;overflow:hidden}
 .k.a{background:#f0d9b5}.k.son{box-shadow:inset 0 0 0 100px #9bc70069}.k.sah{box-shadow:inset 0 0 10px 4px #e00}
 .k i{position:absolute;right:2px;top:2px;width:8px;height:8px;border-radius:50%;background:#e00;border:1px solid #fff}
 .hamle{height:42px;overflow:hidden;color:#ffe066;font:14px/21px ui-monospace,Consolas,monospace}
 .not{min-height:20px;font-size:13px;color:#ffb74d;overflow-wrap:anywhere} .alt{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px} .alt .ana,.alt .dur{flex:1 1 100%}
 .alt a{padding:7px 4px}
 dialog{background:#262421;color:inherit;border:1px solid #666;border-radius:8px;width:min(440px,94vw)} dialog::backdrop{background:#000a}
 dialog label{display:block;margin:10px 0} dialog input,dialog select{width:100%;margin-top:3px} dialog h2{font-size:18px;margin:0 0 8px}
 #videocubugu{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 16px;background:#1f1d1a} #videocubugu input,#d_video input{width:auto}
 .alt .vid{flex:1 1 100%} .alt .vid.kayitta{background:#a02c22;border-color:#a02c22;font-variant-numeric:tabular-nums}
 #d_video{width:min(760px,96vw)} .vsatir{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:8px 0;border-top:1px solid #444} .vsatir>div{flex:1 1 260px;min-width:0;overflow-wrap:anywhere} .vsatir small{display:block;color:#b9b5ae}
 .bosluk{grid-column:1/-1;max-width:640px;margin:30px auto;line-height:1.6}
</style></head><body>
<header><h1>Satranç masaları</h1>
 <button id="telefon">Telefon ekle</button>
 <label>Gecikme <select id="gecikme"><option value="0">Yok</option><option value="60">1 dakika</option><option value="300">5 dakika</option><option value="600">10 dakika</option><option value="900">15 dakika</option><option value="1800">30 dakika</option></select></label>
 <button id="yenitur">Yeni tur</button><span id="turno"></span>
 <span class="bos"></span>
 <button id="hepsi" class="ana">Hepsini yayınla</button><button id="hepsidur">Hepsini durdur</button>
 <button id="ayar">Lichess ayarları</button> <button id="kapat">Programı kapat</button></header>
<div id="videocubugu"><b>Video</b>
 <button id="vhepsi">● Hepsini kaydet</button><button id="vdur">■ Kayıtları durdur</button>
 <label>Çözünürlük <select id="vcoz"><option value="480">480p (saatte 0,5 GB)</option><option value="720">720p (saatte 1 GB)</option><option value="1080">1080p (saatte 2 GB)</option></select></label>
 <button id="vliste">Videoları izle</button><span id="vmesaj" class="hata" role="status"></span></div>
<div id="guncelleme" role="status"></div><div id="alarm" role="alert"></div><div id="durum" role="status"></div>
<main id="masalar"></main>
<footer id="kapali"></footer>
<div id="surum"><span id="surum_no"></span> <button id="surum_bak">Güncelleme denetle</button></div>
<dialog id="d_telefon"><h2>Telefon ekle</h2>
 <p>Telefonda Satranç Kamera'yı açın. Diğer &gt; Bilgisayardan yönet'teki PIN'i yazın.</p>
 <button id="ara">Telefonları bul</button> <span id="arasonuc"></span>
 <label>Telefonun adresi<input id="t_adres" list="bulunan" placeholder="192.168.1.50" autocomplete="off"></label><datalist id="bulunan"></datalist>
 <div id="bulunanlar"></div>
 <label>PIN<input id="t_pin" inputmode="numeric" maxlength="4" autocomplete="off"></label>
 <p class="hata" id="t_hata"></p>
 <button class="ana" id="t_ekle">Ekle</button> <button data-kapat>Kapat</button></dialog>
<dialog id="d_ayar"><h2>Lichess ayarları</h2>
 <label>Yayının adı<input id="a_ad" maxlength="70"></label>
 <label>Jeton (study:write) <span id="a_son"></span><input id="a_jeton" type="password" autocomplete="off" placeholder="yeni jetonu yapıştırın"></label>
 <a href="https://lichess.org/account/oauth/token/create?scopes[]=study:write&description=Satranc+Kamera" target="_blank" rel="noopener">Lichess'ten jeton al</a>
 <label>Yayını kimler görsün<select id="a_gor"><option value="public">Herkes</option><option value="unlisted">Yalnız bağlantıyı bilenler</option><option value="private">Yalnız ben</option></select></label>
 <p>Yayın adı yeni açılan yayında geçerli olur. Görünürlüğü ya da hesabı değiştirmek Lichess'te yeni bir yayın açar.</p>
 <p class="hata" id="a_hata"></p>
 <button class="ana" id="a_kaydet">Kaydet</button> <button data-kapat>Kapat</button> <button id="a_yeni">Yeni turnuva yayını</button></dialog>
<dialog id="d_adlar"><h2>Oyuncular</h2><label>Beyaz<input id="n_beyaz" maxlength="80"></label><label>Siyah<input id="n_siyah" maxlength="80"></label>
 <label>Masa numarası<input id="n_no" type="number" min="1" max="999"></label><p class="hata" id="n_hata"></p>
 <button class="ana" id="n_kaydet">Kaydet</button> <button data-kapat>Kapat</button> <button class="dur" id="n_sil">Masayı kaldır</button></dialog>
<dialog id="d_video"><h2>Videolar</h2>
 <label><input type="checkbox" id="v_kopyala"> Biten videoları bu bilgisayara da kopyala</label>
 <p class="hata" id="v_hata"></p><div id="v_liste"></div>
 <p><button id="v_klasor">Klasörü aç</button> <button data-kapat>Kapat</button></p></dialog>
<script>
const TAS={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const $=i=>document.getElementById(i), yap=(ad,sinif,metin)=>{const e=document.createElement(ad);if(sinif)e.className=sinif;if(metin!=null)e.textContent=metin;return e;};
let son=null, secili=null, kartlar={}, hataMetni='';
async function komut(v,yer){try{const r=await fetch('/komut',{method:'POST',headers:{'Content-Type':'application/json','X-Masa':'1'},body:JSON.stringify(v)});
  const y=await r.json(); if(!r.ok)throw y.hata||'İstek reddedildi.'; if(yer)yer.textContent=''; else hataMetni=''; await yenile(); return true;}
 catch(e){const m=typeof e=='string'?e:'Program kapanmış görünüyor.'; if(yer)yer.textContent=m; else{hataMetni=m;durumYaz();} return false;}}
function durumYaz(){const d=$('durum');d.textContent='';d.className=hataMetni?'hata':'';
 if(hataMetni){d.textContent=hataMetni;return;} if(!son)return;
 if(son.url){const a=yap('a','','Lichess yayınını aç');a.href=son.url;a.target='_blank';a.rel='noopener';d.append(a,'  ');}
 const n=son.masalar.filter(m=>m.yayinda).length; d.append(son.mesaj||(n?n+' masa yayına hazırlanıyor.':son.masalar.length?'Şu an hiçbir masa Lichess\'e gönderilmiyor.':''));}
function kart(m){const k={kok:yap('section','masa')}; const ust=yap('div','ust'); k.no=yap('b');k.rozet=yap('span');const kap=yap('button','','×');kap.title=kap.ariaLabel='Bu masayı ekrandan kapat';
 kap.onclick=()=>{const m=k.m;if((m.durum.kayit||{}).acik&&!confirm('Masa '+m.no+' için video kaydı sürüyor. Masa kapansa da telefon kaydı sürdürür. Yine de kapatılsın mı?'))return;if(m.durum.sonuc||!m.yayinda||confirm('Masa '+m.no+' yayında ve oyunun sonucu henüz yok. Kapatılsın mı? Şimdiye kadarki hamleler gönderilir, sonrakiler gitmez.'))komut({tur:'kapat_masa',kimlik:m.kimlik,kapali:true});};
 ust.append(k.no,k.rozet,kap);
 const oyuncu=()=>{const s=yap('div','oyuncu'),a=yap('span','ad'),t=yap('span','saat');s.append(a,t);return [s,a,t];};
 [k.us,k.uad,k.ut]=oyuncu();[k.as,k.aad,k.at]=oyuncu(); k.tahta=yap('div','tahta');k.kareler=[];
 for(let i=0;i<64;i++){const r=7-(i>>3),f=i%8,e=yap('div','k');k.kareler[r*8+f]=e;k.tahta.append(e);}
 k.hamle=yap('div','hamle');k.not=yap('div','not');k.alarm=yap('div','alarmlar');const alt=yap('div','alt');
 k.yayin=yap('button');k.yayin.onclick=()=>komut({tur:'yayinla',kimlik:m.kimlik,acik:!k.m.yayinda});
 const duz=yap('button','','Oyuncular');duz.onclick=()=>{secili=k.m;$('n_beyaz').value=k.m.durum.beyaz_adi||'';$('n_siyah').value=k.m.durum.siyah_adi||'';$('n_no').value=k.m.no;$('n_hata').textContent='';$('d_adlar').showModal();};
 const td=yap('button','','Tahtayı düzelt');td.onclick=()=>{const m=k.m;if(!m.durum.fen_simdi){hataMetni='Masa '+m.no+': telefonda takip başlamamış.';durumYaz();return;}hataMetni='';
  tahtaDuzelt({baslik:'Masa '+m.no+': tahtayı düzelt',fen:m.durum.fen_simdi,cevrik:false,resim:m.yonet.replace('/?','/goruntu.jpg?'),canli:()=>k.m.durum.fen_simdi,
   uygula:async f=>{const h=yap('p');await komut({tur:'konum',kimlik:m.kimlik,konum:f},h);return h.textContent;}});};
 k.yonet=yap('a','','Telefonu yönet');k.yonet.target='_blank';k.yonet.rel='noopener';k.video=yap('button','vid');k.video.onclick=()=>komut({tur:'video',kimlik:m.kimlik,acik:!(k.m.durum.kayit||{}).acik});
 alt.append(k.yayin,k.video,td,duz,k.yonet);
 k.kok.append(ust,k.alarm,k.us,k.tahta,k.as,k.hamle,k.not,alt);return k;}
function guncelle(k,m){k.m=m;const d=m.durum;k.kok.className='masa'+(m.yayinda?' yayinda':'')+(m.uyarilar.length?' alarm':'');
 const al=m.uyarilar.join(' ');if(k.alarm.textContent!==al)k.alarm.textContent=al;k.no.textContent='Masa '+m.no;
 k.rozet.textContent=!m.bagli?'Bağlantı yok':m.yayinda?(m.kalan!=null?'Yayında, sıradaki '+Math.floor(m.kalan/60)+':'+String(m.kalan%60).padStart(2,'0')+' sonra':'Yayında'):d.sonuc?'Bitti '+d.sonuc:'Yayında değil';
 if(m.bagli&&d.pil)k.rozet.textContent+=' · Pil %'+d.pil.yuzde+(d.pil.sarjda?' (şarjda)':'');
 k.uad.textContent=d.siyah_adi||'Siyah';k.aad.textContent=d.beyaz_adi||'Beyaz';k.ut.textContent=d.saat_siyah||'--:--';k.at.textContent=d.saat_beyaz||'--:--';
 k.ut.className='saat'+(d.saat_akan=='siyah'?' akan':'');k.at.className='saat'+(d.saat_akan=='beyaz'?' akan':'');
 const iz=JSON.stringify([d.fen_simdi,d.son_hamle,d.sah_kare,d.uyumsuz]);
 if(iz!==k.iz){k.iz=iz;const sat=(d.fen_simdi||'8/8/8/8/8/8/8/8').split(' ')[0].split('/');
  sat.forEach((s,i)=>{let f=0;for(const c of s){const adet=/\d/.test(c)?+c:1;for(let n=0;n<adet;n++,f++){const no=(7-i)*8+f,e=k.kareler[no];
   e.textContent=TAS[c]?TAS[c]+'\uFE0E':'';e.className='k'+(((7-i+f)%2)?' a':'')+((d.son_hamle||[]).includes(no)?' son':'')+(d.sah_kare===no?' sah':'');
   if((d.uyumsuz||[]).includes(no))e.append(yap('i'));}}});}
 k.hamle.textContent=(d.hamle_satirlari||[]).slice(-2).join('   ');k.hamle.style.whiteSpace='pre-wrap';
 k.not.textContent=!m.bagli?(m.uyarilar.length?'':m.hata):m.telefon_gonderiyor?'Bu telefon Lichess\'e ayrıca kendisi de gönderiyor. Telefonda Lichess\'i kapatın.':m.pgn_uyari?m.pgn_uyari:d.uyari?d.uyari[0]+': '+(d.uyari[1]||[]).join(' '):!d.fen_simdi?'Telefonda Başlat\'a basın.':'';
 k.yayin.textContent=m.yayinda?'Yayını durdur':'Lichess\'te yayınla';k.yayin.className=m.yayinda?'dur':'ana';k.yonet.href=m.yonet;
 const v=d.kayit||{};k.video.textContent=v.acik?'■ Video kaydını durdur  '+videoSure(v.sure):'● Video kaydını başlat';k.video.className='vid'+(v.acik?' kayitta':'');k.video.disabled=!m.bagli;}
function kapaliYaz(y){const f=$('kapali'),biten=y.masalar.filter(m=>m.durum.sonuc).length;
 const iz=JSON.stringify([biten,y.kapali.map(m=>[m.kimlik,m.no,m.yayinda])]);if(f.dataset.iz===iz)return;f.dataset.iz=iz;f.replaceChildren();
 if(biten){const b=yap('button','','Biten masaları kapat ('+biten+')');b.onclick=()=>komut({tur:'kapat_masa',kimlik:null,kapali:true});f.append(b);}
 if(y.kapali.length)f.append(yap('span','','Kapatılan masalar:'));
 for(const m of y.kapali){const b=yap('button','','Masa '+m.no+' aç'+(m.yayinda?' (son hamleleri gönderiliyor)':''));b.onclick=()=>komut({tur:'kapat_masa',kimlik:m.kimlik,kapali:false});f.append(b);}}
async function yenile(){let y;try{y=await(await fetch('/masalar')).json();}catch(e){hataMetni='Program kapanmış görünüyor. coklu_masa_ac.pyw dosyasını yeniden açın.';durumYaz();return;}
 if(hataMetni.startsWith('Program'))hataMetni='';son=y;guncellemeYaz(y);kapaliYaz(y);const ana=$('masalar');
 if(!y.masalar.length){kartlar={};if(!ana.querySelector('.bosluk')||ana.dataset.k!=y.kapali.length)ana.dataset.k=y.kapali.length,ana.replaceChildren(yap('p','bosluk',y.kapali.length?'Bütün masalar kapatıldı. Aşağıdan yeniden açabilirsiniz.':'Henüz masa yok. Her masadaki telefonda Satranç Kamera\'yı açın, sonra "Telefon ekle"ye basın. Telefonlar ve bu bilgisayar aynı Wi-Fi\'da olmalı.'));}
 else{const yeni={};for(const m of y.masalar){yeni[m.kimlik]=kartlar[m.kimlik]||kart(m);guncelle(yeni[m.kimlik],m);}
  const sira=y.masalar.map(m=>yeni[m.kimlik].kok);if(sira.length!==ana.children.length||sira.some((e,i)=>ana.children[i]!==e))ana.replaceChildren(...sira);kartlar=yeni;}
 if(document.activeElement!==$('gecikme')){const g=$('gecikme'),v=String(y.ayar.gecikme);if(![...g.options].some(o=>o.value==v)){const o=yap('option','',y.ayar.gecikme+' saniye');o.value=v;g.append(o);}g.value=v;}
 $('turno').textContent='Tur '+y.tur_no;$('hepsi').disabled=!y.masalar.some(m=>!m.yayinda);$('hepsidur').disabled=!y.masalar.some(m=>m.yayinda);
 $('ara').disabled=y.araniyor;$('arasonuc').textContent=y.araniyor?'Aranıyor...':y.bulunan.length?y.bulunan.length+' yeni telefon bulundu.':'';
 const b=JSON.stringify(y.bulunan);if($('bulunanlar').dataset.b!==b){$('bulunanlar').dataset.b=b;$('bulunanlar').replaceChildren(...y.bulunan.map(a=>{const e=yap('button','',a.replace('http://','').replace(':8080',''));e.onclick=()=>{$('t_adres').value=a;$('t_pin').focus();};return e;}));}
 const al=y.masalar.filter(m=>m.uyarilar.length).map(m=>m.no),am=al.length?'Müdahale gerekiyor: Masa '+al.join(', '):'';
 if($('alarm').textContent!==am)$('alarm').textContent=am;document.title=(al.length?'('+al.length+' uyarı) ':'')+'Satranç masaları';
 const im=y.masalar.flatMap(m=>m.uyarilar.map(u=>m.kimlik+u.replace(/\d+/g,'')));if(im.some(u=>!eskiAlarm.has(u)))bip();eskiAlarm=new Set(im);
 const kv=y.masalar.filter(m=>m.bagli&&(m.durum.kayit||{}).acik).length;$('vhepsi').disabled=!y.masalar.some(m=>m.bagli&&!(m.durum.kayit||{}).acik);$('vdur').disabled=!kv;
 $('vdur').textContent='■ Kayıtları durdur'+(kv?' ('+kv+')':'');if(document.activeElement!==$('vcoz'))$('vcoz').value=y.ayar.video_cozunurluk;$('vmesaj').textContent=y.video_mesaj;
 $('v_kopyala').checked=y.ayar.video_kopyala;$('v_klasor').hidden=!y.klasor_acilir;if($('d_video').open)videolariYaz();
 durumYaz();}
async function videolariYaz(){let l;try{l=await(await fetch('/videolar')).json();}catch(e){return;}
 const iz=JSON.stringify(l),k=$('v_liste');if(k.dataset.iz===iz)return;k.dataset.iz=iz;
 k.replaceChildren(...(l.length?l.map(v=>{const s=yap('div','vsatir'),a=yap('div','',v.gorunen);
  a.append(yap('small','',videoBoyut(v.boyut)+' · '+(v.pc?(v.telefon_adi?'Bilgisayarda ve telefonda':'Bilgisayarda'):'Masa '+v.masa+' telefonunda'+(v.yuzde!=null?', kopyalanıyor %'+v.yuzde:''))));
  const iz=yap('button','ana','▶ İzle');iz.onclick=()=>videoIzle(v.gorunen,v.adres);s.append(a,iz);
  if(v.pc){const b=yap('button','','Bilgisayardan sil');b.onclick=()=>{if(confirm(v.gorunen+' bilgisayardan silinsin mi?'+(v.telefon_adi?' Telefondaki kalır.':' Geri alınamaz.')))komut({tur:'video_sil',ad:v.ad},$('v_hata'));};s.append(b);}
  if(v.telefon_adi){const b=yap('button','','Telefondan sil');b.onclick=()=>{if(confirm(v.gorunen+' telefondan silinsin mi?'+(v.pc?' Bilgisayardaki kalır.':' Bilgisayarda kopyası yok, geri alınamaz.')))komut({tur:'video_sil',ad:v.telefon_adi,kimlik:v.kimlik},$('v_hata'));};s.append(b);}
  return s;}):[yap('p','','Henüz video yok. Kayıt durdurulunca birkaç saniye içinde burada görünür.')]));}
let ilkSurum=null,sonraya=null;
function guncellemeYaz(y){const g=y.guncelleme,k=$('guncelleme');if(ilkSurum===null)ilkSurum=y.surum;else if(ilkSurum!==y.surum){location.reload();return;}
 const s='Sürüm '+y.surum+(y.guncelleme_hata?' · '+y.guncelleme_hata:g?' · Yeni sürüm: '+g.surum:y.guncelleme_zaman?' · Güncel (denetlendi: '+y.guncelleme_zaman+')':'');if($('surum_no').textContent!==s)$('surum_no').textContent=s;
 const iz=g&&sonraya!==g.surum?g.surum:'';if(k.dataset.iz===iz)return;k.dataset.iz=iz;k.replaceChildren();if(!iz)return;
 k.append(yap('b','','Yeni sürüm '+g.surum+' hazır'),yap('span','',g.notlar));
 if(g.adres){const a=yap('a','','APK\'yı indir');a.href=g.adres;k.append(a);}
 else{const b=yap('button','ana','Güncelle');b.onclick=async()=>{if(!confirm('Yeni sürüm indirilip kurulsun mu? Program kapanıp birkaç saniye içinde yeniden açılır. Masalar ve ayarlar korunur.'))return;b.disabled=true;b.textContent='Güncelleniyor...';if(!await komut({tur:'guncelle'})){b.disabled=false;b.textContent='Güncelle';}};k.append(b);}
 const d=yap('button','','Sonra');d.onclick=()=>{sonraya=g.surum;guncellemeYaz(son);};k.append(d);}
$('surum_bak').onclick=()=>{sonraya=null;komut({tur:'guncelleme_denetle'});};
let eskiAlarm=new Set(),ses=null;
document.addEventListener('click',()=>{ses=ses||new AudioContext();});
function bip(){if(!ses)return;for(const t of [0,.3]){const o=ses.createOscillator(),g=ses.createGain();o.frequency.value=880;g.gain.value=.2;o.connect(g).connect(ses.destination);o.start(ses.currentTime+t);o.stop(ses.currentTime+t+.18);}}
document.querySelectorAll('[data-kapat]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('vhepsi').onclick=()=>komut({tur:'video',kimlik:null,acik:true});$('vdur').onclick=()=>komut({tur:'video',kimlik:null,acik:false});
$('vcoz').onchange=e=>{const v=e.target.value;e.target.blur();komut({tur:'video_ayar',cozunurluk:v});};
$('vliste').onclick=()=>{$('v_hata').textContent='';$('d_video').showModal();videolariYaz();};
$('v_kopyala').onchange=e=>komut({tur:'video_ayar',kopyala:e.target.checked},$('v_hata'));$('v_klasor').onclick=()=>komut({tur:'video_klasor'},$('v_hata'));
$('telefon').onclick=()=>{$('t_hata').textContent='';$('d_telefon').showModal();komut({tur:'ara'},$('t_hata'));};
$('ara').onclick=()=>komut({tur:'ara'},$('t_hata'));
$('t_ekle').onclick=async()=>{if(await komut({tur:'ekle',adres:$('t_adres').value,pin:$('t_pin').value},$('t_hata'))){$('t_adres').value='';$('t_pin').value='';}};
$('gecikme').onchange=e=>{const v=+e.target.value;e.target.blur();komut({tur:'ayar',gecikme:v});};
$('yenitur').onclick=()=>{if(confirm('Yeni tura geçilsin mi? Süren oyunlar kendi turunda kalır, bundan sonra başlayan oyunlar yeni turda çıkar.'))komut({tur:'yeni_tur'});};
$('hepsi').onclick=()=>komut({tur:'yayinla',kimlik:null,acik:true});$('hepsidur').onclick=()=>komut({tur:'yayinla',kimlik:null,acik:false});
$('ayar').onclick=()=>{const a=son.ayar;$('a_ad').value=a.yayin_adi;$('a_gor').value=a.gorunurluk;$('a_jeton').value='';$('a_son').textContent=a.jeton_sonu?'(kayıtlı, sonu '+a.jeton_sonu+')':'(girilmemiş)';$('a_hata').textContent='';$('d_ayar').showModal();};
$('a_kaydet').onclick=async()=>{if(await komut({tur:'ayar',yayin_adi:$('a_ad').value,jeton:$('a_jeton').value,gorunurluk:$('a_gor').value},$('a_hata')))$('d_ayar').close();};
$('kapat').onclick=()=>{if(confirm('Program kapatılsın mı? Lichess\'e gönderim durur, gecikmesi dolmamış hamleler gitmez. Telefonlardaki maçlar sürer.'))komut({tur:'kapat'});};
$('a_yeni').onclick=async()=>{if(confirm('Bir sonraki gönderimde Lichess\'te yeni bir yayın açılsın mı? Tüm masaların gönderimi durur, turlar 1\'den başlar.')&&await komut({tur:'yeni_yayin'},$('a_hata')))$('d_ayar').close();};
$('n_kaydet').onclick=async()=>{const m=secili,y=$('n_hata');if(+$('n_no').value!==m.no&&!await komut({tur:'no',kimlik:m.kimlik,no:$('n_no').value},y))return;
 if(await komut({tur:'adlar',kimlik:m.kimlik,beyaz:$('n_beyaz').value,siyah:$('n_siyah').value},y))$('d_adlar').close();};
$('n_sil').onclick=async()=>{if(confirm('Masa '+secili.no+' bu listeden kaldırılsın mı? Telefondaki maç etkilenmez.')&&await komut({tur:'sil',kimlik:secili.kimlik},$('n_hata')))$('d_adlar').close();};
(async()=>{for(;;){await yenile();await new Promise(r=>setTimeout(r,1000));}})();
</script></body></html>""".replace("</body>", uzak.DUZENLEYICI + video.OYNATICI + "</body>")


def main(argv=None):
    p = argparse.ArgumentParser(description="Birden fazla masayi izleme ve Lichess'te yayinlama")
    p.add_argument("--port", type=int, default=PORT)
    p.add_argument("--klasor", default=".")
    p.add_argument("--lichess", default=yayin.LICHESS, help="deneme icin baska sunucu")
    p.add_argument("--tarayici-yok", action="store_true")
    a = p.parse_args(argv)
    adres = f"http://127.0.0.1:{a.port}"
    salon = Salon(a.klasor, a.lichess)
    try:
        # Windows'ta ayni port iki kez acilabilir: once calisan program var mi bak
        socket.create_connection(("127.0.0.1", a.port), timeout=0.5).close()
        acik = True
    except OSError:
        acik = False
    if acik:
        webbrowser.open(adres)      # program zaten calisiyor
        return
    sunucu = sunucu_ac(salon, a.port)
    salon.baslat()
    print("Satranc masalari:", adres)
    if not a.tarayici_yok:
        webbrowser.open(adres)
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
