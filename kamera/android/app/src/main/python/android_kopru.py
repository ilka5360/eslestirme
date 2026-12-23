"""Android uygulamasi (Kotlin) ile ortak hamle tanima kodu (hamle_kayit.py) arasindaki kopru.

Kotlin tarafi:
  baslat(klasor, argv_json)      -> tanima dongusunu ayri is parcaciginda baslatir
  kare_koy(veri, w, h, bicim, d) -> kameradan ya da videodan bir kare verir
  kare_bekliyor()                -> son kare henuz islenmediyse True (video modunda hiz ayari)
  goruntu()                      -> son cizim (JPEG bayt) ya da None
  durum_json()                   -> son durum (mesaj, hamleler, saat...) JSON metni
  komut(tur, veri)               -> "tus" b/u/v/k/f/a, "hamle" SAN, "duraklat" ...
  durdur(), calisiyor(), hata(), pgn_metni()
Windows'taki program ekrani (arayuz.py) da ayni goster/komut_al arayuzunu kullanir.
"""

import json
import os
import queue
import threading
import time
import traceback

import chess
import cv2

import hamle_kayit
import kamera
import saat
import uyari
import uzak
import video
import yayin


class _Arayuz:
    def __init__(self):
        self.calisiyor = True
        self.komutlar = queue.Queue()
        self.kilit = threading.Lock()
        self.jpeg = None
        self.durum = {}
        # Hiz: kamera goruntusu yalniz Kamera sekmesi (ya da bilgisayardaki sayfada kamera) acikken
        # cizilir; ekran en fazla saniyede 5 kez
        self.telefon_istegi = False
        self.uzak_zaman = 0.0
        self.cevrik_zaman = 0.0       # sayfada "Tahtayi cevir" acikken: siyah altta resim
        self.cevrik_jpeg = None
        self.degisim = 0              # hamle, mesaj ya da uyari degistikce artar (sayfa bunu bekler)
        self.degisim_anahtari = None
        self.degisti = threading.Condition()
        self.goster_zaman = time.time()
        self.goruntu_araligi = 0.5    # kamera resmi saniyede en fazla 2 kez (telefonda cizim + JPEG ~80 ms)
        self.durum_araligi = 0.3      # saatler icin; hamle/mesaj degisince hemen

    @property
    def goruntu_gerekli(self):
        return self.telefon_istegi or time.time() - self.uzak_zaman < 4.0

    @property
    def cevrik_gerekli(self):
        return time.time() - self.cevrik_zaman < 4.0

    @staticmethod
    def _jpeg_yap(goruntu):
        goruntu = cv2.resize(goruntu[:hamle_kayit.TAHTA], (480, 480), interpolation=cv2.INTER_AREA)
        ok, tampon = cv2.imencode(".jpg", goruntu, [cv2.IMWRITE_JPEG_QUALITY, 70])
        return tampon.tobytes() if ok else None

    def goster_cevrik(self, goruntu):
        self.cevrik_jpeg = self._jpeg_yap(goruntu)

    # hamle_kayit.main her karede cagirir
    def goster(self, goruntu, durum):
        # Alttaki yazi paneli telefonda ayrica gosteriliyor: yalniz tahta kismi
        self.goster_zaman = time.time()
        jpeg = self._jpeg_yap(goruntu) if goruntu is not None else None
        with self.kilit:
            if jpeg is not None:
                self.jpeg = jpeg
            self.durum = durum
        anahtar = (durum.get("uci_listesi"), durum.get("mesaj"), durum.get("uyari"), durum.get("sonuc"))
        if anahtar != self.degisim_anahtari:
            with self.degisti:
                self.degisim_anahtari = anahtar
                self.degisim += 1
                self.degisti.notify_all()

    def komut_al(self):
        try:
            return self.komutlar.get_nowait()
        except queue.Empty:
            return None


_ar = None
_is = None
_hata = None
_pgn = "oyun.pgn"


def baslat(klasor, argv_json):
    """Tanima dongusunu baslatir. klasor: uygulamanin dosya klasoru (PGN, gunluk burada)."""
    global _ar, _is, _hata, _pgn
    if _is is not None and _is.is_alive():
        durdur()
        _is.join(timeout=3)
    os.chdir(klasor)
    argv = json.loads(argv_json)
    if "--pgn" in argv:
        _pgn = argv[argv.index("--pgn") + 1]
    _ar = _Arayuz()
    _ar.telefon_istegi = _goruntu_istegi[0]
    _hata = None
    kam = kamera.android_kamerasi()
    kam.acik = True
    with kam.kosul:
        kam.kare, kam.yeni = None, False

    def calis():
        global _hata
        try:
            hamle_kayit.main(argv, arayuz=_ar)
        except Exception:
            _hata = traceback.format_exc()
            print(_hata)
        finally:
            _ar.calisiyor = False

    _is = threading.Thread(target=calis, daemon=True)
    _is.start()


def durdur():
    if _ar is not None:
        _ar.calisiyor = False


def calisiyor():
    return _is is not None and _is.is_alive()


def hata():
    return _hata


def goruntu_iste(evet):
    """Kamera sekmesi gorunurken True: tahta goruntusu cizilir. Kapaliyken cizilmez (daha hizli)."""
    _goruntu_istegi[0] = bool(evet)
    if _ar is not None:
        _ar.telefon_istegi = bool(evet)


_goruntu_istegi = [False]


def kare_koy(veri, genislik, yukseklik, bicim="rgba", dondur=0):
    kamera.android_kamerasi().koy(veri, int(genislik), int(yukseklik), str(bicim), int(dondur))


def kare_bekliyor():
    return bool(kamera.android_kamerasi().yeni)


def goruntu():
    if _ar is None:
        return None
    with _ar.kilit:
        return _ar.jpeg


# Windows'taki klavye tuslarindan soz eden mesajlar telefonda dugme adlariyla gosterilir
_CEVIRI = (
    ("'b' tusuna basin", '"Tahtayi bul"a basin'),
    ("'b' ile baslayin ('p': baska konum gir)", '"Tahtayi bul" ile baslayin'),
    ("(yanlissa 'u')", '(yanlissa "Geri al")'),
    ("Yanlis kayit varsa 'u', elle girmek icin 'm'", 'Yanlis kayit varsa "Geri al", eksik hamle icin Diger > Elle hamle'),
    ("'u' ile geri alin ya da 'p' ile dogru konumu girin", '"Geri al" ya da Diger > Konum gir'),
    (" Baska tassa tus: k=kale f=fil a=at (v=vezir)", " Baska tassa Diger > Son terfi tasi"),
    ("Baska tas ise: K = kale   F = fil   A = at", "Baska tas ise: Diger > Terfi"),
    ("sonra tekrar 'b'.", 'sonra tekrar "Tahtayi bul".'),
    ("el kadrajda degilken 'b' tusuna basin", 'el kadrajda degilken "Tahtayi bul"a basin'),
    ("Gerekirse kamera_test.py ile 'k' tusuyla elle kalibre edin.", "Telefonu tahtanin tam ustune alip tekrar deneyin."),
)


def _cevir(metin):
    if not isinstance(metin, str):
        return metin
    for eski, yeni in _CEVIRI:
        metin = metin.replace(eski, yeni)
    return metin


def _konum_bilgisi(d):
    """Dijital tahta icin: simdiki FEN, son hamlenin kareleri, sah cekilen kare, hamle satirlari."""
    try:
        board = chess.Board(d.get("baslangic_fen") or chess.STARTING_FEN)
        for u in d.get("uci_listesi") or []:
            if u.startswith("@"):        # elle konum duzeltmesi: yeni bolum
                board = chess.Board(u[1:])
            else:
                board.push(chess.Move.from_uci(u))   # push_uci kural disi hamlede hata verir
        son = board.peek() if board.move_stack and board.peek() else None
        d["fen_simdi"] = board.fen()
        d["son_hamle"] = [son.from_square, son.to_square] if son else None
        d["sah_kare"] = board.king(board.turn) if board.is_check() else None
    except Exception:
        d["fen_simdi"] = None
    # "1. e4 e5" biciminde satirlar
    try:
        b0 = chess.Board(d.get("baslangic_fen") or chess.STARTING_FEN)
        no, beyaz_sirada = b0.fullmove_number, b0.turn == chess.WHITE
        satirlar, satir = [], ""
        for san in d.get("san_listesi") or []:
            if san.startswith("\u270e"):
                if satir:
                    satirlar.append(satir)
                satirlar.append(san)
                satir = ""
                continue
            if beyaz_sirada:
                satir = f"{no}. {san}"
            else:
                satir = (satir + f" {san}") if satir else f"{no}... {san}"
                satirlar.append(satir)
                satir = ""
                no += 1
            beyaz_sirada = not beyaz_sirada
        if satir:
            satirlar.append(satir)
        d["hamle_satirlari"] = satirlar
    except Exception:
        d["hamle_satirlari"] = []
    return d


_durum_onbellek = [None, {}]   # (durum nesnesi, islenmis durum): durum degismediyse yeniden hesaplanmaz
_jpeg_son = [None]


def goruntu_yeni():
    """Son cizim, yalniz bir oncekinden beri degistiyse (yoksa None): telefon ayni resmi tekrar cozmez."""
    if _ar is None:
        return None
    with _ar.kilit:
        jpeg = _ar.jpeg
    if jpeg is None or jpeg is _jpeg_son[0]:
        return None
    _jpeg_son[0] = jpeg
    return jpeg


def durum_json():
    if _ar is None:
        return json.dumps({"yayin": _yayin.durum() if _yayin else None, "pil": uyari.pil(),
                           "kayit": dict(_video_durum)}, ensure_ascii=False)
    with _ar.kilit:
        ham = _ar.durum
    if ham is not _durum_onbellek[0]:
        _durum_onbellek[0], _durum_onbellek[1] = ham, _durum_isle(dict(ham))
    d = dict(_durum_onbellek[1])
    if _yayin is not None:
        d["yayin"] = _yayin.durum()
    d["degisim"] = _ar.degisim
    d["pil"] = uyari.pil()
    d["kayit"] = dict(_video_durum)
    # tanima calisirken goster() en gec durum_araligi'nda bir cagrilir: buyurse kamera kare vermiyor demektir
    d["goruntu_yasi"] = round(time.time() - _ar.goster_zaman, 1) if calisiyor() else None
    return json.dumps(d, default=str, ensure_ascii=False)


def _durum_isle(d):
    for k in ("mesaj", "hamleler"):
        d[k] = _cevir(d.get(k))
    if d.get("uyari"):
        baslik, satirlar = d["uyari"]
        d["uyari"] = (baslik, [_cevir(x) for x in satirlar])
    return _konum_bilgisi(d)


def yeni_oyun():
    komut("fen", (chess.STARTING_FEN, "beyaz"))
    if _yayin is not None:
        _yayin.yeni_tur()


def konum_gir(fen, sira):
    komut("fen", (str(fen), str(sira)))


def baslangic_mesaji():
    return _cevir("Tahta bilinen konumdayken 'b' tusuna basin.")


def komut(tur, veri=None):
    if str(tur) in ("adlar", "turnuva", "saat") and isinstance(veri, str):   # Kotlin JSON verir
        veri = json.loads(veri)
    if _ar is not None:
        _ar.komutlar.put((str(tur), veri))


def kare_duzenle(kare, tas=None):
    """Kayittaki konumu elle duzelt: kare 0-63, tas harfi (KQRBNP / kqrbnp) ya da None = bos."""
    komut("duzenle", (int(kare), str(tas) if tas else None))


def pgn_metni():
    try:
        with open(_pgn, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def pgn_yolu():
    return os.path.abspath(_pgn)


def tani_dosyalari():
    """Sorun bildirmek icin: gunluk.txt, o anki kamera goruntusu (ani.jpg) ve varsa son_kare.jpg yollari."""
    yollar = []
    kare = kamera.android_kamerasi().kare
    if kare is not None:
        cv2.imwrite("ani.jpg", kare)
    for ad in ("gunluk.txt", "ani.jpg", "son_kare.jpg", _pgn):
        if os.path.exists(ad):
            yollar.append(os.path.abspath(ad))
    return json.dumps(yollar)


# ---------------------------------------------------------------- bilgisayardan yonetim (uzak.py)

class _UzakKaynak:
    """uzak.UzakSunucu'nun istedigi arayuz: telefondaki maci web sayfasina verir."""

    def durum_json(self):
        return durum_json()

    def degisim_bekle(self, son, sure):
        """Yeni hamle/mesaj gelene kadar (en fazla sure sn) bekler: sayfa hamleyi aninda gorur."""
        ar = _ar
        if ar is None:
            time.sleep(sure)
            return
        with ar.degisti:
            ar.degisti.wait_for(lambda: ar.degisim != son, timeout=sure)

    def goruntu_jpeg(self, cevrik=False):
        if _ar is None:
            return None
        if cevrik:
            return _ar.cevrik_jpeg
        with _ar.kilit:
            return _ar.jpeg

    def goruntu_iste_uzak(self, cevrik=False):
        if _ar is not None:
            if cevrik:
                if not _ar.cevrik_gerekli:
                    _ar.cevrik_jpeg = None      # cok eski resim gosterilmesin
                _ar.cevrik_zaman = time.time()
            else:
                _ar.uzak_zaman = time.time()

    def komut(self, tur, veri):
        if tur == "yeni_oyun":
            yeni_oyun()
        elif tur in ("lichess_gonder", "lichess_dosya", "lichess_durdur"):
            _lichess_komutu(tur, veri)
        elif tur == "video":
            if veri and not calisiyor():
                raise ValueError("Önce telefonda Başlat'a basın.")
            _video_istekleri.put(bool(veri))
        elif tur == "video_sil":
            video.sil(_video_klasoru[0] or "", str(veri))
        else:
            komut(tur, veri)

    def lichess_pgn_metni(self):
        try:
            with open(hamle_kayit.lichess_yolu(_pgn), encoding="utf-8") as f:
                return f.read()
        except OSError:
            return pgn_metni()

    def video_klasoru(self):
        return _video_klasoru[0]

    def oyunlar_json(self):
        return kayitli_oyunlar(_klasor[0]) if _klasor[0] else "[]"

    def pgn_metni(self):
        return pgn_metni()

    def ayarlar_json(self):
        a = dict(_ayarlar)
        jeton = str(a.pop("lichess_jeton", "") or "")
        a["jeton_var"], a["jeton_sonu"] = bool(jeton), jeton[-4:] if jeton else ""
        return json.dumps(a, ensure_ascii=False)

    def ayarlar_koy(self, yeni):
        temiz = {}
        for k in ("beyaz_adi", "siyah_adi", "fen", "lichess_jeton", "etkinlik", "tur", "masa", "yer"):
            if k in yeni:
                temiz[k] = str(yeni[k]).strip()[:200]
        secenekler = {"beyaz": ("oto", "alt", "ust", "sol", "sag"), "baslangic": ("yeni", "devam", "fen"),
                      "cozunurluk": ("dusuk", "yuksek"), "lichess_gorunurluk": ("public", "unlisted", "private"),
                      "video_cozunurluk": video.COZUNURLUKLER, "saat_modu": ("oto", "sanal", "yok")}
        for k, izinli in secenekler.items():
            if yeni.get(k) in izinli:
                temiz[k] = yeni[k]
        for k, denetle in (("saat_sure", saat.sure_coz), ("saat_ekleme", int)):
            try:
                if denetle(yeni.get(k) or "") >= 0:
                    temiz[k] = str(yeni[k]).strip()
            except ValueError:      # bos ya da yanlis yazilmis: eski deger kalir
                pass
        for k in ("hemen", "lichess"):
            if k in yeni:
                temiz[k] = bool(yeni[k])
        if temiz:
            _ayarlar.update(temiz)
            _ayar_kuyrugu.put(temiz)


_ayarlar = {}                     # telefondaki ayarlarin kopyasi (Kotlin ayarlari_bildir ile verir)
_ayar_kuyrugu = queue.Queue()     # bilgisayardaki sayfadan gelen, telefona uygulanacak ayarlar


def ayarlari_bildir(ayar_json):
    """Kotlin: telefondaki guncel ayarlar (sayfada gostermek icin)."""
    _ayarlar.clear()
    _ayarlar.update(json.loads(ayar_json))


def uzak_ayar_al():
    """Kotlin her ekran guncellemesinde sorar: sayfadan gelen yeni ayar varsa JSON, yoksa None."""
    try:
        return json.dumps(_ayar_kuyrugu.get_nowait(), ensure_ascii=False)
    except queue.Empty:
        return None


# ---------------------------------------------------------------- mac videosu (kaydi Kotlin / CameraX yapar)

_video_klasoru = [None]
_video_durum = {"acik": False, "sure": 0, "boyut": 0, "hata": None, "bos": None,
                "cozunurluk": video.VARSAYILAN_COZUNURLUK}
_video_istekleri = queue.Queue()     # bilgisayardan gelen baslat (True) / durdur (False)


def video_hazirla(klasor):
    os.makedirs(klasor, exist_ok=True)
    _video_klasoru[0] = klasor


def video_adi(masa, beyaz, siyah):
    return video.dosya_adi(masa, beyaz, siyah)


def video_listesi():
    return json.dumps(video.listele(_video_klasoru[0] or ""), ensure_ascii=False)


def video_durumu(durum_metni):
    """Kotlin: kaydin son durumu (telefonun sayfasi ve cok masa bunu gosterir)."""
    _video_durum.update(json.loads(durum_metni))


def video_istegi():
    """Kotlin her ekran guncellemesinde sorar: True = baslat, False = durdur, None = istek yok."""
    try:
        return _video_istekleri.get_nowait()
    except queue.Empty:
        return None


_uzak = None
_klasor = [None]


def _lichess_komutu(tur, veri):
    """Bilgisayardaki sayfadan Lichess gonderimi: jeton telefondaki ayarlardan alinir."""
    if tur == "lichess_durdur":
        yayin_durdur()
        return
    jeton = str(_ayarlar.get("lichess_jeton") or "")
    gorunurluk = _ayarlar.get("lichess_gorunurluk", "public")
    baslik = f"{_ayarlar.get('beyaz_adi') or 'Beyaz'} - {_ayarlar.get('siyah_adi') or 'Siyah'}"
    if tur == "lichess_gonder":
        yayin_baslat(_klasor[0], jeton, gorunurluk, baslik, int(veri or 0))
    else:
        izinli = {o["yol"] for o in json.loads(kayitli_oyunlar(_klasor[0]))}
        if str(veri) in izinli:
            yayin_dosya_gonder(_klasor[0], jeton, gorunurluk, baslik, str(veri))


def uzak_baslat(klasor, port=8080):
    """Web sunucusunu baslatir (bir kez). Doner: JSON {adres, pin, hata}."""
    global _uzak
    _klasor[0] = klasor
    if _uzak is None:
        _uzak = uzak.UzakSunucu(_UzakKaynak(), klasor, int(port))
        if not _uzak.baslat():
            hata = _uzak.hata
            _uzak = None
            return json.dumps({"adres": None, "pin": None, "hata": hata})
    return json.dumps({"adres": _uzak.adres(), "pin": _uzak.pin, "hata": None})


# ---------------------------------------------------------------- Lichess canli yayin (yayin.py)

_yayin = None


def yayin_baslat(klasor, jeton, gorunurluk, baslik, gecikme=0):
    """Su anki oyunu Lichess'e gondermeye baslar (elle). Ayni yayinda yeni tur acar; gecikme saniye."""
    global _yayin
    yayin_durdur()
    _yayin = yayin.LichessYayin(jeton, klasor, gorunurluk)
    _yayin.baslat(hamle_kayit.lichess_yolu(os.path.join(klasor, _pgn)), baslik, gecikme=int(gecikme))
    return json.dumps(_yayin.durum())


def yayin_dosya_gonder(klasor, jeton, gorunurluk, baslik, yol):
    """Kayitli (bitmis) bir oyunu Lichess'e bir kez gonderir."""
    global _yayin
    yayin_durdur()
    _yayin = yayin.LichessYayin(jeton, klasor, gorunurluk)
    _yayin.baslat(_lichess_kopyasi(klasor, yol), baslik, tek_sefer=True)
    return json.dumps(_yayin.durum())


def _lichess_kopyasi(klasor, yol):
    """Kayitli PGN'in son oyunu, Lichess'in kabul edecegi bicimde (kural/sira disi hamle varsa
    gecerli ilk konumdan). Gecici dosya yolunu doner."""
    import chess.pgn
    with open(yol, encoding="utf-8") as f:
        oyun, son = None, None
        while True:
            o = chess.pgn.read_game(f)
            if o is None:
                break
            son = o
        oyun = son
    hedef = os.path.join(klasor, "gonderilecek_lichess.pgn")
    if oyun is None:
        metin = ""
    else:
        board = oyun.end().board()
        metin = hamle_kayit.lichess_pgn_metni(board, oyun.headers.get("White", "Beyaz"),
                                               oyun.headers.get("Black", "Siyah"))
        if not oyun.errors:   # hata yoksa saatlerle birlikte asli gider
            metin = str(oyun)
    with open(hedef, "w", encoding="utf-8") as f:
        f.write(metin)
    return hedef


def kayitli_oyunlar(klasor):
    """oyunlar/ klasorundeki kayitli oyunlar, en yenisi once: [{ad, yol, ozet}]."""
    import glob
    sonuc = []
    for yol in sorted(glob.glob(os.path.join(klasor, hamle_kayit.OYUNLAR_KLASORU, "*_oyun.pgn")), reverse=True):
        try:
            with open(yol, encoding="utf-8") as f:
                metin = f.read()
        except OSError:
            continue
        def baslik(ad):
            i = metin.rfind(f'[{ad} "')
            return metin[i + len(ad) + 3:metin.index('"', i + len(ad) + 3)] if i >= 0 else "?"
        govde = metin.split("\n\n")[-1] if "\n\n" in metin else ""
        hamle = sum(1 for p in govde.split() if p[:1].isdigit() and p.rstrip(".").isdigit() and p.endswith(".")
                    and not p.endswith("..."))
        ad = os.path.basename(yol)[:16].replace("_", " ")
        sonuc.append({"ad": ad, "yol": yol, "ozet": f"{baslik('White')} - {baslik('Black')}, {hamle} hamle"})
    return json.dumps(sonuc[:50], ensure_ascii=False)


def yayin_durdur():
    if _yayin is not None and _yayin.durum().get("calisiyor"):
        _yayin.durdur()


def yayin_durum_json():
    return json.dumps(_yayin.durum() if _yayin is not None else {}, ensure_ascii=False)


def yayin_jeton_adresi():
    return yayin.JETON_ADRESI
