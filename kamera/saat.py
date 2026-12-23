"""Satranc saati (DGT 2010 vb. 7 segment LCD) okuma - Faz 2.

Kamera tahtayla birlikte saati de goruyorsa:
  * ekran_bul(): tahtanin disinda kalan, koyu cerceveli acik LCD ekranin dort kosesini bulur (egik olabilir)
  * ekran_oku(): ekrani duzlestirir, iki gostergenin rakamlarini sablon benzerligiyle okur
  * SaatOkuyucu: her birkac karede okur, titresimi eler (ayni okuma 2 kez), hangi gostergenin
    beyaza ait oldugunu tahtanin konumundan bulur, yanip sonen iki noktadan hangi saatin aktigini
    anlar ve H:MM / M:SS bicimini sureklilikten cozer.
Saniye: DGT 2010 20 dakikanin ustunde H:MM gosterir (saniye yok), altinda M:SS.
"""
import threading

import cv2
import numpy as np

DESEN = {  # a b c d e f g
 0:(1,1,1,1,1,1,0),1:(0,1,1,0,0,0,0),2:(1,1,0,1,1,0,1),3:(1,1,1,1,0,0,1),4:(0,1,1,0,0,1,1),
 5:(1,0,1,1,0,1,1),6:(1,0,1,1,1,1,1),7:(1,1,1,0,0,0,0),8:(1,1,1,1,1,1,1),9:(1,1,1,1,0,1,1)}


def _gecerli(r):
    """okunan rakam dizisi bir saat degeri olabilir mi"""
    return 3 <= len(r) <= 4 and None not in r and r[-2] <= 5


# ---------------------------------------------------------------- egik ekran + sablonla okuma (v25)
# Telefon saati cogu zaman egik ve kucuk gorur (640x480'de ekran ~105x22 piksel). Bu yuzden ekranin dort
# kosesi bulunur, goruntu duzlestirilir ve rakamlar DGT 2010'un sabit yerlesimine gore sablonla okunur.
EN, BOY = 240, 60            # duzlestirilmis ekran
RAKAM_X = {"sol": (28.0, 57.0, 77.0), "sag": (161.5, 190.0, 209.5)}   # rakam kutularinin sol kenari
RAKAM_Y, RAKAM_W, RAKAM_H = 4.5, 20.0, 42.5
IKI_NOKTA_X, IKI_NOKTA_Y = 24.3, (20.5, 34.5)     # ilk rakamin sol ustune gore iki noktanin yeri
EN_AZ_UYUM, EN_AZ_FARK = 0.62, 0.02               # sablon benzerligi / ikinci en iyi rakamla fark
EN_AZ_KONTRAST = 0.035                            # rakam yoksa (saat kapali) okunmaz
_SABLON = {}


def _sablonlar(bulanik, olcek):
    """0-9 icin duzgelenmis sablonlar (10 x piksel) ve boyutlari. bulanik: kucuk ekranda yumusak cizgiler."""
    anahtar = (round(bulanik, 1), olcek)
    if anahtar in _SABLON:
        return _SABLON[anahtar]
    k = 8                                         # once buyuk cizilir, sonra kucultulur
    pay = 2.0
    w, h = int(round((RAKAM_W + 2 * pay) * olcek)), int(round((RAKAM_H + 2 * pay) * olcek))
    W, H = RAKAM_W, RAKAM_H

    def nokta(x, y):                              # rakam kutusunda (0-1); rakamlar hafif saga yatik
        px = pay + 2.0 + x * (W - 7.0) + (1 - y) * 3.0
        py = pay + 2.0 + y * (H - 4.0)
        return int(px * olcek * k), int(py * olcek * k)
    u, v = 0.17, 0.055                            # segment aralari
    cizgi = {"a": ((u, 0), (1 - u, 0)), "g": ((u, .5), (1 - u, .5)), "d": ((u, 1), (1 - u, 1)),
             "f": ((0, v), (0, .5 - v)), "b": ((1, v), (1, .5 - v)),
             "e": ((0, .5 + v), (0, 1 - v)), "c": ((1, .5 + v), (1, 1 - v))}
    satirlar = []
    for d in range(10):
        g = np.zeros((h * k, w * k), np.uint8)
        for ad, var in zip("abcdefg", DESEN[d]):
            if var:
                cv2.line(g, nokta(*cizgi[ad][0]), nokta(*cizgi[ad][1]), 255, int(4.0 * olcek * k))
        g = cv2.resize(g, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
        g = cv2.GaussianBlur(g, (0, 0), max(0.6, bulanik))
        g = (g - g.mean()).ravel()
        satirlar.append(-g / np.linalg.norm(g))   # rakam koyu, zemin acik
    _SABLON[anahtar] = (np.stack(satirlar), w, h, pay * olcek)
    return _SABLON[anahtar]


def _pencereler(g, x0, y0, w, h, dxler, dyler):
    """(x0+dx, y0+dy) kaydirmalarindaki pencereler, duzgelenmis: (kaydirma sayisi x piksel), kontrast."""
    P = np.empty((len(dyler) * len(dxler), h * w), np.float32)
    i = 0
    for dy in dyler:
        for dx in dxler:
            y, x = y0 + dy, x0 + dx
            P[i] = g[y:y + h, x:x + w].ravel()
            i += 1
    ort = P.mean(1, keepdims=True)
    P -= ort
    n = np.linalg.norm(P, axis=1, keepdims=True)
    kontrast = n[:, 0] / np.sqrt(w * h) / np.maximum(ort[:, 0], 1)
    return P / np.maximum(n, 1e-3), kontrast


PAY = 24   # duzlestirilmis ekranin cevresinde birakilan pay (kaydirma aramasi disari tasabilir)


def _duzlestir(gri, dortgen):
    hedef = np.float32([[PAY, PAY], [PAY + EN, PAY], [PAY + EN, PAY + BOY], [PAY, PAY + BOY]])
    d = np.float32(dortgen).reshape(4, 2)
    M = cv2.getPerspectiveTransform(d, hedef)
    kisa = (np.linalg.norm(d[3] - d[0]) + np.linalg.norm(d[2] - d[1])) / 2
    if kisa > 1.6 * BOY:      # buyuk ekran kucultulurken pirpir olmasin
        gri = cv2.GaussianBlur(gri, (0, 0), 0.4 * kisa / BOY)
    return cv2.warpPerspective(gri, M, (EN + 2 * PAY, BOY + 2 * PAY), flags=cv2.INTER_CUBIC,
                               borderMode=cv2.BORDER_REPLICATE).astype(np.float32), kisa


def _yari_oku(g, yan, kisa, yer=None):
    """Bir gostergeyi oku. yer: onceki (dx, dy, olcek); None = genis arama.
    Donus: (puan, rakamlar, iki_nokta, yer)"""
    if yer is None:
        olcekler, dxler, dyler = (0.88, 0.94, 1.0, 1.06, 1.12), range(-12, 13, 2), range(-6, 7, 2)
    else:
        dx0, dy0, o0 = yer
        olcekler, dxler, dyler = (o0,), range(dx0 - 3, dx0 + 4), range(dy0 - 1, dy0 + 2)
    dxler, dyler = list(dxler), list(dyler)
    # Rakamlar ortak hizadan en cok 2 px ayrilabilir: perspektif ve kose hatasi rakam araligini degistirir.
    esnek = 2 // (dxler[1] - dxler[0])
    ortak = range(len(dxler)) if yer is None else range(2, len(dxler) - 2)    # ortak hiza: en cok 1 px kayar
    bulanik = 0.35 * BOY / max(kisa, 8)
    en_iyi = None
    merkez = RAKAM_X[yan][1] + RAKAM_W / 2
    for o in olcekler:
        T, w, h, pay = _sablonlar(bulanik, o)
        toplam, uyumlar, kontrastlar = 0, [], []
        for x in RAKAM_X[yan]:
            px = int(round(PAY + merkez + (x - merkez) * o - pay))
            py = int(round(PAY + BOY / 2 + (RAKAM_Y - BOY / 2) * o - pay))
            P, kon = _pencereler(g, px, py, w, h, dxler, dyler)
            u = (P @ T.T).reshape(len(dyler), len(dxler), 10)
            k = kon.reshape(len(dyler), len(dxler))
            if not uyumlar:
                ilk = u.max(2)                      # ilk rakamin kendi yeri: iki nokta ve "1" ona gore aranir
            # her ortak hiza icin rakamin +-2 px icindeki en iyi yeri
            u = np.stack([u[:, max(0, j - esnek):j + esnek + 1].max(1) for j in ortak], 1)
            k = np.stack([k[:, max(0, j - esnek):j + esnek + 1].max(1) for j in ortak], 1)
            uyumlar.append(u)
            kontrastlar.append(k)
            toplam = toplam + u.max(2)
        # esit puanda ortadaki hiza (kaymayi onler)
        uzak = np.abs(np.arange(len(ortak)) - (len(ortak) - 1) / 2)
        i, j = np.unravel_index(int(np.argmax(toplam - 1e-3 * uzak)), toplam.shape)
        puan = float(toplam[i, j]) / 3
        if en_iyi is None or puan > en_iyi[0]:
            en_iyi = (puan, o, i, j, [u[i, j] for u in uyumlar], [float(c[i, j]) for c in kontrastlar], ilk)
    puan, o, i, j, uy, kon, ilk = en_iyi
    dx, dy = dxler[ortak[j]], dyler[i]
    bas = max(0, ortak[j] - esnek)
    ilk_dx = dxler[bas + int(np.argmax(ilk[i, bas:ortak[j] + esnek + 1]))]
    if yer is None:                                 # kaba aramadan sonra piksel piksel
        return _yari_oku(g, yan, kisa, (dx, dy, o))
    rakamlar = []
    for u, c in zip(uy, kon):
        s = np.argsort(u)[::-1]
        iyi = u[s[0]] >= EN_AZ_UYUM and u[s[0]] - u[s[1]] >= EN_AZ_FARK and c >= EN_AZ_KONTRAST
        rakamlar.append(int(s[0]) if iyi else None)
    # iki nokta ve bastaki "1" (19:59): cizgi koyuluguna gore
    x1 = PAY + merkez + (RAKAM_X[yan][0] - merkez) * o + ilk_dx
    y1 = PAY + BOY / 2 + (RAKAM_Y - BOY / 2) * o + dy
    kutu = g[int(y1):int(y1 + RAKAM_H * o), int(x1):int(x1 + 3 * RAKAM_W * o)]
    zemin, koyu = np.percentile(kutu, 75), np.percentile(kutu, 4)
    fark = max(zemin - koyu, 1.0)

    def koyuluk(x, y, yw, yh):
        a = g[max(0, int(y - yh)):int(y + yh) + 1, max(0, int(x - yw)):int(x + yw) + 1]
        return (zemin - a.mean()) / fark
    iki = min(koyuluk(x1 + IKI_NOKTA_X * o, y1 + yy * o, 1.5, 1.5) for yy in IKI_NOKTA_Y) > 0.33
    if None not in rakamlar:
        # "1": ilk rakamin solunda, boydan boya (ust ve alt yari) koyu, iki yani acik dik cizgi
        # (ekranin ayirici ve kenar cizgileri bu araligin disinda kalir)
        for x in np.arange(x1 - 16 * o, x1 - 3 * o, 1.0):
            ust = koyuluk(x + 1.5, y1 + 0.27 * RAKAM_H * o, 1, 6 * o)
            alt = koyuluk(x, y1 + 0.73 * RAKAM_H * o, 1, 6 * o)
            yanlar = max(koyuluk(x - 6, y1 + 0.5 * RAKAM_H * o, 1, 12 * o), 0)
            if min(ust, alt) > 0.42 and yanlar < 0.5 * min(ust, alt):
                rakamlar = [1] + rakamlar
                break
    return puan, rakamlar, iki, (dx, dy, o)


def ekran_oku(gri, dortgen, yer=None):
    """Dort kosesi bilinen saat ekranini oku. yer: onceki okumadaki {"sol", "sag"} hizalari (hizli).
    Donus: {"sol": (rakamlar, iki_nokta), "sag": ..., "puan", "yer"}"""
    g, kisa = _duzlestir(gri, dortgen)
    s = {"yer": {}, "puan": 0.0}
    for yan in ("sol", "sag"):
        puan, r, iki, y = _yari_oku(g, yan, kisa, yer[yan] if yer else None)
        s[yan], s["yer"][yan] = (r, iki), y
        s["puan"] += puan / 2
    return s


def _dortgen(kontur):
    h = cv2.convexHull(kontur)
    cevre = cv2.arcLength(h, True)
    for e in (.02, .03, .04, .05, .07, .09):
        a = cv2.approxPolyDP(h, e * cevre, True)
        if len(a) == 4:
            break
        if len(a) < 4:
            a = None
            break
    q = a[:, 0] if a is not None and len(a) == 4 else cv2.boxPoints(cv2.minAreaRect(h))
    q = q.astype(np.float32)
    o = q.mean(0)
    q = q[np.argsort(np.arctan2(q[:, 1] - o[1], q[:, 0] - o[0]))]      # saat yonunde
    u = [np.linalg.norm(q[(i + 1) % 4] - q[i]) for i in range(4)]
    return np.roll(q, -int(u[1] + u[3] > u[0] + u[2]), 0)              # 0-1 uzun kenar


def ekran_adaylari(kare, tahta_koseler=None, alan=None):
    """Koyu cerceve icindeki acik, uzun dortgenler (egik de olabilir): [(cevre/ic parlaklik orani, 4 kose)]."""
    ox = oy = 0
    if alan is not None:
        ox, oy = max(0, alan[0]), max(0, alan[1])
        kare = kare[oy:alan[3], ox:alan[2]]
    if kare.size == 0:
        return []
    olc = min(1.0, 960.0 / max(kare.shape[:2]))
    k = cv2.resize(kare, None, fx=olc, fy=olc, interpolation=cv2.INTER_AREA) if olc < 1 else kare
    V = k.max(2)
    H, W = V.shape
    if tahta_koseler is not None:
        maske = np.full((H, W), 255, np.uint8)
        p = (np.array(tahta_koseler, np.float32) - [ox, oy]) * olc
        cv2.fillPoly(maske, [p.astype(np.int32)], 0)
        V = cv2.bitwise_and(V, maske)
    en_az = 0.0012 * H * W if alan is None else 0.03 * H * W
    aday = []
    for esik in (45, 60, 75, 90, 110, 130, 150, 175):
        m = ((V > esik) * 255).astype(np.uint8)
        for kp in (0, 3, 5):       # koyu rakamlar ekrani bolmesin
            mm = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((kp, kp), np.uint8)) if kp else m
            for c in cv2.findContours(mm, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[-2]:
                if len(c) < 4:
                    continue
                (_, _), (a, b), _ = cv2.minAreaRect(c)
                uz, ki = max(a, b), min(a, b)
                if ki < 8 or not 2.6 < uz / ki < 7 or uz * ki < en_az or uz > 0.6 * max(H, W) and alan is None:
                    continue
                if cv2.contourArea(c) < 0.7 * uz * ki:
                    continue
                q = _dortgen(c)
                kenar = [np.linalg.norm(q[(i + 1) % 4] - q[i]) for i in range(4)]
                if min(kenar[0], kenar[2]) < 0.75 * uz or min(kenar[1], kenar[3]) < 0.6 * ki:
                    continue
                if any(np.abs(q - x[2]).max() < 1.5 for x in aday):
                    continue
                orta = q.mean(0)
                dis = orta + (q - orta) * [1, 1] + (q - orta) / np.linalg.norm(q - orta, axis=1, keepdims=True) * 0.35 * ki
                x0, y0 = np.maximum(dis.min(0).astype(int) - 1, 0)
                x1, y1 = dis.max(0).astype(int) + 2
                kes = V[y0:y1, x0:x1]
                ic = np.zeros(kes.shape, np.uint8)
                cv2.fillPoly(ic, [(q - [x0, y0]).astype(np.int32)], 1)
                hal = np.zeros(kes.shape, np.uint8)
                cv2.fillPoly(hal, [(dis - [x0, y0]).astype(np.int32)], 1)
                hal[cv2.dilate(ic, np.ones((3, 3), np.uint8)) > 0] = 0
                if hal.sum() < 10:
                    continue
                oran = float(np.median(kes[hal > 0])) / max(1.0, float(np.median(kes[ic > 0])))
                if oran < 0.7:
                    aday.append((oran, q / olc + [ox, oy], q))
    return [(a[0], a[1].astype(np.float32)) for a in aday]


def ekran_bul(kare, tahta_koseler=None, alan=None):
    """Saat ekranini bul. Donus: (dortgen, yer) - okunabildi / ("bos", None) - ekran var, rakam yok / None.
    dortgen: rakamlar duz okunacak sirada 4 kose (sol ust, sag ust, sag alt, sol alt)."""
    adaylar = ekran_adaylari(kare, tahta_koseler, alan)
    if alan is not None:
        x0, y0, x1, y1 = alan
        d = np.float32([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
        adaylar.append((0.0, d if x1 - x0 >= y1 - y0 else np.roll(d, 1, 0)))
    if not adaylar:
        return None
    gri = cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY)
    en_iyi = None
    for _, q in sorted(adaylar, key=lambda t: t[0])[:24]:
        for d in (q, np.roll(q, 2, 0)):
            s = ekran_oku(gri, d)
            if _gecerli(s["sol"][0]) and _gecerli(s["sag"][0]) and (en_iyi is None or s["puan"] > en_iyi[0]):
                en_iyi = (s["puan"], d, s["yer"])
        if en_iyi is not None and en_iyi[0] > 0.78:      # acikca okunuyor: kalan adaylara bakma
            break
    return ("bos", None) if en_iyi is None else (en_iyi[1], en_iyi[2])


def sure_metni(sn):
    if sn is None:
        return "--"
    sn = int(sn)
    if sn >= 3600:
        return f"{sn // 3600}:{sn % 3600 // 60:02d}:{sn % 60:02d}"
    return f"{sn // 60}:{sn % 60:02d}"


class SaatOkuyucu:
    """Kameradan saat okuma. guncelle() her karede cagrilir (kendisi her `adim` karede bir okur)."""

    MAKS_SICRAMA = 150   # sn: bundan buyuk ani degisim supheli
    ATLAMA_ONAY = 40     # supheli degerin kabulu icin ust uste kararli okuma sayisi (~8-10 sn)
    ONAY = 2             # ayni okuma kac kez ust uste gelince kabul edilir (telefonda saniyede ~4 okuma)
    YENIDEN_ARA = 12     # bu kadar okuma ust uste basarisizsa ekran yeniden aranir (~3 sn; sonra seyreklesir)
    EN_SEYREK = 120      # yeniden arama araligi en cok bu kadar okumaya uzar (~30 sn; telefonda arama pahali)
    EN_KUCUK = 12        # px: LCD'nin kisa kenari bundan kucukse rakamlar guvenilir okunamaz (yanlis deger
                         # gostermektense okunmaz; kamerayi yaklastirin ya da yuksek cozunurluk secin)

    def __init__(self, bolge=None, alan=None, adim=3):
        # Ekranin yeri: 4 kose (8 sayi), rakamlar duz okunacak sirada. Eski surumun (x, y, w, h, donus)
        # kaydi egik ekrani tutmadigi icin kullanilmaz, ekran yeniden aranir.
        self.bolge = tuple(float(v) for v in bolge) if bolge is not None and len(bolge) == 8 else None
        self.yer = None             # rakamlarin ekran icindeki hizasi (ekran_oku)
        self.arka_plan = False      # True (canli kamera): arama ayri is parcaciginda, hamle takibi beklemez
        self._is, self._sonuc = None, None
        self.bos_ekran = False      # saat ekrani goruldu ama uzerinde rakam okunamadi
        self.arama_araligi = self.YENIDEN_ARA
        self.alan = alan            # elle isaretlenen arama alani (x0, y0, x1, y1)
        self.adim = adim
        self.sayac = 0
        self.son_arama = -999
        self.beyaz_ekran = None     # "sol" / "sag" (dondurulmus ekranda)
        self.oy = 0                 # yanip sonmeden: + beyaz_ekran dogru, - ters
        self.gecmis = {"sol": [], "sag": []}     # son ham okumalar (rakamlar)
        self.iki_nokta = {"sol": [], "sag": []}  # son iki nokta durumlari
        self.kararli = {"sol": None, "sag": None}  # 3 kez ayni okunan rakamlar
        self.deger = {"sol": None, "sag": None}    # saniye
        self.bicim = {"sol": None, "sag": None}    # "HMM" / "MSS"
        self.okunamayan = 0
        self.aday = {"sol": None, "sag": None}     # sicrayan okuma: [rakamlar, kac kez goruldu]
        self.kilitli = False        # gosterge-renk eslestirmesi dogrulandi mi
        self.kucuk = False          # ekran goruntude cok kucuk: okunmuyor

    def sifirla(self):
        arka_plan = self.arka_plan
        self.__init__(None, self.alan, self.adim)
        self.arka_plan = arka_plan

    def _ara(self, kare, tahta_koseler):
        """Ekrani butun goruntude ara; bulunamadikca arama seyreklesir. Bulunduysa True."""
        self.son_arama = self.sayac
        if self.arka_plan:
            if self._is is None or not self._is.is_alive():
                kopya = kare.copy()

                def is_():
                    self._sonuc = (ekran_bul(kopya, tahta_koseler, self.alan),)
                self._is = threading.Thread(target=is_, daemon=True)
                self._is.start()
            return False
        return self._yerlestir(ekran_bul(kare, tahta_koseler, self.alan))

    def _yerlestir(self, yeni):
        self.bos_ekran = yeni is not None and isinstance(yeni[0], str)
        if yeni is None or self.bos_ekran:
            self.arama_araligi = min(self.EN_SEYREK, self.arama_araligi * 2)
            return False
        d, yer = yeni
        self.kucuk = min(np.linalg.norm(d[3] - d[0]), np.linalg.norm(d[2] - d[1])) < self.EN_KUCUK
        self.arama_araligi = self.YENIDEN_ARA
        if self.kucuk:
            return False
        self.bolge, self.yer = tuple(round(float(v), 1) for v in d.ravel()), yer
        print(f"Saat ekrani bulundu: {[int(v) for v in self.bolge]}")
        return True

    # -- yorumlama
    def _yorumla(self, ekran, r):
        onceki = self.deger[ekran]
        if len(r) == 4:
            mm, ss = r[0] * 10 + r[1], r[2] * 10 + r[3]
            if ss > 59:
                return None
            self.bicim[ekran] = "MSS"
            return mm * 60 + ss
        b, kk = r[0], r[1] * 10 + r[2]
        hmm, mss = b * 3600 + kk * 60, b * 60 + kk
        if onceki is None:
            sec = hmm if (b * 60 + kk) >= 20 else mss
        else:
            sec = hmm if abs(hmm - onceki) <= abs(mss - onceki) else mss
        self.bicim[ekran] = "HMM" if sec == hmm else "MSS"
        return sec

    def akan_ekran(self):
        """Iki noktasi yanip sonen gosterge (saati isleyen taraf)."""
        deg = {}
        for e in ("sol", "sag"):
            g = self.iki_nokta[e][-12:]
            deg[e] = sum(1 for i in range(1, len(g)) if g[i] != g[i - 1])
        if deg["sol"] >= 2 and deg["sag"] == 0:
            return "sol"
        if deg["sag"] >= 2 and deg["sol"] == 0:
            return "sag"
        return None

    def guncelle(self, kare, tahta_koseler=None, beyaz_nokta=None, sira_beyaz=None):
        """beyaz_nokta: ham goruntude beyazin 1. sirasinin ortasi (gosterge eslestirme icin).
        sira_beyaz: tahtaya gore sira beyazda mi (yanip sonen iki noktayla eslestirmeyi dogrulamak icin)."""
        self.sayac += 1
        if self.sayac % self.adim:
            return False
        if self._sonuc is not None:             # arka plandaki arama bitti
            (yeni,), self._sonuc = self._sonuc, None
            self._yerlestir(yeni)
        if self.bolge is None:
            if self.sayac - self.son_arama < self.arama_araligi * self.adim:
                return False
            if not self._ara(kare, tahta_koseler):
                return False
        gri = cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY)
        s = ekran_oku(gri, self.bolge, self.yer)
        if not (_gecerli(s["sol"][0]) or _gecerli(s["sag"][0])):
            # Iki gosterge de okunamiyor: el ustunde, saat kapali ya da saat/kamera kaydi
            self.okunamayan += 1
            if self.okunamayan >= self.arama_araligi:
                self.okunamayan = 0
                self._ara(kare, tahta_koseler)
            return False
        self.arama_araligi, self.bos_ekran = self.YENIDEN_ARA, False
        # hiza yalniz okunan gostergede guncellenir (el altindaki gostergenin hizasi kaymasin)
        self.yer = {e: s["yer"][e] if self.yer is None or _gecerli(s[e][0]) else self.yer[e] for e in ("sol", "sag")}
        self.okunamayan = 0
        if self.beyaz_ekran is None:
            self.beyaz_ekran = self._geometrik_eslesme(beyaz_nokta) or "sol"
        degisti = False
        for e in ("sol", "sag"):
            r, iki = s[e]
            self.iki_nokta[e] = (self.iki_nokta[e] + [iki])[-30:]
            r = tuple(r)
            # ilk deger (karsilastiracak onceki deger yok) bir okuma fazla onay ister
            onay = self.ONAY if self.deger[e] is not None else self.ONAY + 1
            self.gecmis[e] = (self.gecmis[e] + [r])[-(self.ONAY + 1):]
            son = self.gecmis[e][-onay:]
            ayni = len(son) == onay and len(set(son)) == 1
            if ayni and r == self.kararli[e]:
                self.aday[e] = None   # dogru deger yine goruldu: supheli aday sifirlanir
            # Isleyen saatin bir sonraki saniyesi (1-3 sn eksik) tek okumayla da kabul edilir:
            # saniyede birkac okumada ayni rakamlar ust uste gelmeyebilir.
            tik = False
            if not ayni and _gecerli(r) and self.deger[e] is not None and r != self.kararli[e]:
                eski_bicim0 = self.bicim[e]
                v0 = self._yorumla(e, r)
                self.bicim[e] = eski_bicim0
                tik = v0 is not None and 0 < self.deger[e] - v0 <= 3
            if (ayni or tik) and _gecerli(r) and r != self.kararli[e]:
                eski_bicim = self.bicim[e]
                v = self._yorumla(e, r)
                if v is None:
                    continue
                # Sureklilik: satranc saati bir anda birkac dakika sicramaz. Buyuk sicrama buyuk
                # olasilikla yanlis okumadir (or. "0:50." -> bastaki 0 kayip, nokta 1 sanilir -> "5:01").
                # Boyle bir deger ancak uzun sure (ATLAMA_ONAY okuma) hep ayni gorulurse kabul edilir.
                onceki = self.deger[e]
                if onceki is not None and abs(v - onceki) > self.MAKS_SICRAMA:
                    if self.aday[e] and self.aday[e][0] == r:
                        self.aday[e][1] += 1
                    else:
                        self.aday[e] = [r, 1]
                    if self.aday[e][1] < self.ATLAMA_ONAY:
                        self.bicim[e] = eski_bicim
                        continue
                self.aday[e] = None
                self.kararli[e], self.deger[e] = r, v
                degisti = True
        # Yanip sonen iki nokta tahtadaki siraya uymuyorsa gostergeler ters eslestirilmistir
        akan = self.akan_ekran()
        if akan is not None and sira_beyaz is not None:
            dogru = (akan == self.beyaz_ekran) == sira_beyaz
            self.oy = max(-40, min(20, self.oy + (1 if dogru else -1)))
            if self.oy >= 20:
                self.kilitli = True   # eslestirme dogrulandi: oyuncular saate gec bassa da artik degismez
            if self.oy <= -30 and not self.kilitli:
                self.beyaz_ekran = "sag" if self.beyaz_ekran == "sol" else "sol"
                self.oy = 0
                print(f"Saat: beyazin gostergesi {self.beyaz_ekran} olarak duzeltildi (yanip sonen iki nokta)")
        return degisti

    def _geometrik_eslesme(self, beyaz_nokta):
        """Beyazin tarafina yakin gosterge beyazindir."""
        if beyaz_nokta is None or self.bolge is None:
            return None
        d = np.array(self.bolge).reshape(4, 2)
        sol, sag = (d[0] + d[3]) / 2, (d[1] + d[2]) / 2
        merk = {"sol": sol * 0.75 + sag * 0.25, "sag": sol * 0.25 + sag * 0.75}
        bx, by = beyaz_nokta
        uz = {e: (m[0] - bx) ** 2 + (m[1] - by) ** 2 for e, m in merk.items()}
        return min(uz, key=uz.get)

    # -- disari
    def renk_degeri(self, beyaz):
        if self.beyaz_ekran is None:
            return None
        e = self.beyaz_ekran if beyaz else ("sag" if self.beyaz_ekran == "sol" else "sol")
        return self.deger[e]

    def akan_renk(self):
        a = self.akan_ekran()
        if a is None or self.beyaz_ekran is None:
            return None
        return "beyaz" if a == self.beyaz_ekran else "siyah"

    def renk_metni(self, beyaz):
        """Saatin kendi bicimiyle (20 dk ustu H:MM, alti M:SS)."""
        if self.beyaz_ekran is None:
            return "--"
        e = self.beyaz_ekran if beyaz else ("sag" if self.beyaz_ekran == "sol" else "sol")
        v = self.deger[e]
        if v is None:
            return "--"
        if self.bicim[e] == "HMM":
            return f"{v // 3600}:{v % 3600 // 60:02d}"
        return f"{v // 60}:{v % 60:02d}"

    def metin(self, beyaz_adi="Beyaz", siyah_adi="Siyah"):
        if self.bolge is None and self.bos_ekran:
            return "Saat: ekran goruluyor, rakamlar okunamiyor (saat acik mi, uzerinde parlama var mi?)"
        if self.bolge is None and not self.kucuk:
            return "Saat: bulunamadi (saat kadrajda mi?)"
        if self.kucuk:
            return "Saat: ekran goruntude cok kucuk, okunamiyor (yuksek cozunurluk secin / kamerayi yaklastirin)"
        akan = self.akan_renk()
        b = self.renk_metni(True) + (" *" if akan == "beyaz" else "")
        s = self.renk_metni(False) + (" *" if akan == "siyah" else "")
        return f"{beyaz_adi} {b}    {siyah_adi} {s}"


# ---------------------------------------------------------------- sanal saat (goruntuden okumadan)

def sure_coz(metin):
    """"5" (dakika), "4:30" (dk:sn) ya da "1:30:00" (sa:dk:sn) -> saniye. Uygun degilse ValueError."""
    p = [int(x) if x.isdigit() else -1 for x in str(metin).strip().split(":")]
    if not 1 <= len(p) <= 3 or min(p) < 0 or any(x > 59 for x in p[1:]):
        raise ValueError("Sure 5, 4:30 ya da 1:30:00 gibi olmali.")
    sn = p[0] * 60 if len(p) == 1 else p[0] * 60 + p[1] if len(p) == 2 else p[0] * 3600 + p[1] * 60 + p[2]
    if sn > 10 * 3600:
        raise ValueError("Sure en cok 10 saat olabilir.")
    return sn


class SanalSaat:
    """Kaydedilen hamlelerle isleyen saat: her hamlede oynayanin saati durur, ekleme alir, karsi tarafinki isler.

    Beyazin ilk hamlesiyle baslar (ilk hamle sureden yemez). Hamlelerin zamani saklanir ve sureler her
    seferinde bastan hesaplanir: hamle geri alininca saat de kendiliginden o ana doner. Sure bitince
    0:00'da durur, oyuna karismaz (program hakem degil)."""

    def __init__(self, sure, ekleme=0):
        self.ayarla(sure, ekleme)

    def ayarla(self, sure, ekleme):
        self.sure, self.ekleme = float(sure), float(ekleme)
        self.sifirla()

    def sifirla(self, beyaz=None, siyah=None):
        """Yeni oyun (ya da devam edilen oyunun kalan sureleri): saat durur, ilk hamleyi bekler."""
        self.taban = [self.sure if siyah is None else float(siyah),
                      self.sure if beyaz is None else float(beyaz)]   # [siyah, beyaz]: chess.BLACK/WHITE
        self.taban_hamle = None     # taban surelerinin gecerli oldugu yarim hamle sayisi
        self.taban_an = None        # o andan beri isleyen saatin baslangici (None: ilk hamle bekleniyor)
        self.taban_sira = True
        self.kok = None
        self.hamleler = []          # tabandan sonraki hamleler: (oyun saatindeki an, ekleme verilir mi)
        self.an = 0.0               # durdurulunca ilerlemeyen oyun saati
        self.son_simdi = None
        self.durdu = False
        self.kalan, self.sira = list(self.taban), True

    def _hesapla(self, adet=None):
        """Ilk `adet` hamleden (None: hepsi) hemen sonraki sureler, siranin kimde oldugu, son hamle ani."""
        kalan, sira, bas = list(self.taban), self.taban_sira, self.taban_an
        for an, ekle in self.hamleler[:adet]:
            if bas is not None:
                kalan[sira] = max(0.0, kalan[sira] - max(0.0, an - bas))
                if ekle and kalan[sira] > 0:
                    kalan[sira] += self.ekleme
            bas = an if bas is None else max(bas, an)
            sira = not sira
        return kalan, sira, bas

    def guncelle(self, hamleler, sira_beyaz, simdi, hamle_ani=None, duraklat=False, kok=None):
        """hamleler: bastan beri hamlelerin uci listesi ("0000": oynanmayan sira). simdi: saniye.
        hamle_ani: son hamlenin tahtada yapildigi an (kayit bir-iki saniye sonra gelir).
        kok: baslangic konumu; degisirse (elle konum duzeltme) sureler korunur. Yeni hamle varsa True."""
        gecen = 0.0 if self.son_simdi is None else max(0.0, simdi - self.son_simdi)
        self.son_simdi = simdi
        if not (self.durdu or duraklat):
            self.an += gecen
        n = len(hamleler)
        if self.taban_hamle is None:
            self.taban_hamle, self.kok = n, kok
            self.taban_sira = bool(sira_beyaz)
        elif kok != self.kok or n < self.taban_hamle:   # gecmis degisti: kalan surelerden devam
            self.sabitle(n, sira_beyaz)
            self.kok = kok
        adet = n - self.taban_hamle
        degisti = adet != len(self.hamleler)
        if adet < len(self.hamleler):
            del self.hamleler[adet:]
        elif degisti:
            gecikme = 0.0 if hamle_ani is None else max(0.0, simdi - hamle_ani)
            onceki = self.hamleler[-1][0] if self.hamleler else (self.taban_an or 0.0)
            an = self.an if (self.durdu or duraklat) else max(onceki, self.an - gecikme)
            for u in hamleler[self.taban_hamle + len(self.hamleler):]:
                self.hamleler.append((an, u != "0000"))
        self.kalan, self.sira, bas = self._hesapla()
        if bas is not None:
            self.kalan[self.sira] = max(0.0, self.kalan[self.sira] - max(0.0, self.an - bas))
        return degisti

    def sabitle(self, n, sira_beyaz, beyaz=None, siyah=None):
        """Su anki (ya da elle verilen) sureleri yeni baslangic yap."""
        basladi = self.taban_an is not None or bool(self.hamleler)
        self.taban = [self.kalan[0] if siyah is None else float(siyah),
                      self.kalan[1] if beyaz is None else float(beyaz)]
        self.taban_hamle, self.taban_sira, self.hamleler = n, bool(sira_beyaz), []
        self.taban_an = self.an if basladi else None
        self.kalan, self.sira = list(self.taban), bool(sira_beyaz)

    def hamle_sureleri(self):
        """Her hamleden sonra oynayanin kalan suresi: [(yarim hamle no, saniye)]."""
        if self.taban_hamle is None:
            return []
        return [(self.taban_hamle + i + 1, int(self._hesapla(i + 1)[0][self.taban_sira ^ bool(i % 2)]))
                for i in range(len(self.hamleler))]

    # -- SaatOkuyucu ile ayni disari yontemleri
    def isliyor(self):
        return not self.durdu and (self.taban_an is not None or bool(self.hamleler))

    def renk_degeri(self, beyaz):
        return int(self.kalan[bool(beyaz)])

    def akan_renk(self):
        return ("beyaz" if self.sira else "siyah") if self.isliyor() else None

    def renk_metni(self, beyaz):
        return sure_metni(self.renk_degeri(beyaz))

    def metin(self, beyaz_adi="Beyaz", siyah_adi="Siyah"):
        akan = self.akan_renk()
        return (f"{beyaz_adi} {self.renk_metni(True)}{' *' if akan == 'beyaz' else ''}    "
                f"{siyah_adi} {self.renk_metni(False)}{' *' if akan == 'siyah' else ''}    (sanal saat"
                f"{', durdu' if self.durdu else ''})")
