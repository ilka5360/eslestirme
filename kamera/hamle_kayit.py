"""
Kamerayla canli satranc tahtasi - Faz 1: tahtadan hamle kaydi

Nasil calisir:
  1. kamera_test.py ile yapilan kalibrasyondaki tahta koselerini kullanir (kalibrasyon.json).
  2. Oyun baslamadan once 'b' tusuna basilir: program baslangic dizilisini (ya da --fen ile
     verilen konumu) bildigi icin her karenin "bos / beyaz / siyah" gorunusunu bu goruntuden ogrenir.
     Egitim verisi ya da yapay zeka modeli gerekmez.
  3. Goruntu durgunlasinca (el cekilince) 64 kare siniflandirilir.
  4. python-chess ile tum yasal hamleler denenir; goruntuye en iyi uyan hamle kaydedilir.
  5. Hamleler ekrana ve oyun.pgn dosyasina yazilir.

Kullanim:
  python hamle_kayit.py --kamera 1
  python hamle_kayit.py --kamera http://192.168.1.35:8080/video --beyaz sol
  python hamle_kayit.py --video deneme.mp4        # kayitli video ile deneme

Tuslar:
  b : baslat / yeniden ogren (tahta su an bilinen konumdayken basin)
  u : son hamleyi geri al
  q : cikis
"""

import argparse
import json
import os
import threading
import time

import chess
import chess.pgn
import cv2
import numpy as np

import kamera as kamera_modulu
import uyari as uyari_modulu
import saat as saat_modulu

UYARI_SURESI = 5.0   # KURAL DISI / SIRA DISI uyarisi ekranda en az kac saniye kalsin
TAHTA = 640          # duzlestirilmis tahta 640x640
KARE = TAHTA // 8    # her kare 80x80
ORTA = 0.20          # karenin ortasindaki bolge: kenarlardan %20 iceri (orta %60'lik alan)
DEGISIM_ORTA = 0.15  # degisim olcumu icin bolge (orta %70)
BOS, BEYAZ, SIYAH = 0, 1, 2
SINIF_ADI = {BOS: "bos", BEYAZ: "beyaz", SIYAH: "siyah"}
# ozellik olceklerinin alt siniri: [parlaklik, doku, a, b, koyu oran, kenar]
ALT_OLCEK = np.array([6.0, 2.0, 2.0, 2.0, 3.0, 2.0], dtype=np.float32)


# ---------------------------------------------------------------- goruntu -> kareler

def duzlestir(kare, koseler):
    kaynak = np.array(koseler, dtype=np.float32)
    hedef = np.array([[0, 0], [TAHTA, 0], [TAHTA, TAHTA], [0, TAHTA]], dtype=np.float32)
    return cv2.warpPerspective(kare, cv2.getPerspectiveTransform(kaynak, hedef), (TAHTA, TAHTA))


HEDEF_KOSELER = np.float32([[0, 0], [TAHTA, 0], [TAHTA, TAHTA], [0, TAHTA]])
KUCUK = 160          # durgunluk olcumu icin kucuk gri tahta


def kucuk_gri(kare, koseler=None):
    """Tahtanin KUCUK x KUCUK gri hali. koseler verilirse ham kareden dogrudan duzlestirilir: buyuk
    (640x640) duzlestirme yalniz tahtaya bakilacagi zaman yapilir, el hareket ederken yapilmaz."""
    if koseler is None:
        kucuk = cv2.resize(kare, (KUCUK, KUCUK))
    else:
        o = KUCUK / TAHTA
        olcek = np.array([[o, 0, (o - 1) / 2], [0, o, (o - 1) / 2], [0, 0, 1]])
        H = olcek @ cv2.getPerspectiveTransform(np.float32(koseler), HEDEF_KOSELER)
        kucuk = cv2.warpPerspective(kare, H, (KUCUK, KUCUK))
    return cv2.cvtColor(kucuk, cv2.COLOR_BGR2GRAY)


def kareler_ortalamasi(kareler):
    toplam = kareler[0].astype(np.uint16)
    for k in kareler[1:]:
        toplam += k
    return (toplam // len(kareler)).astype(np.uint8)


class _RefBilgisi:
    """Referans goruntuden hesaplananlar: referans degismedikce her kontrolde yeniden hesaplanmaz."""

    def __init__(self):
        self.ref = self.bulanik = self.lab = self.kenar = None

    def al(self, ref):
        if ref is not self.ref:
            lab = cv2.cvtColor(ref, cv2.COLOR_BGR2LAB)
            self.bulanik = _bulanik_parlaklik(lab[..., 0])
            self.lab = cv2.GaussianBlur(lab, (5, 5), 0)
            self.kenar = _kenar_gucu(self.lab[..., 0])
            self.ref = ref
        return self


def _bulanik_parlaklik(L):
    # Buyuk olcekli bulaniklik 1/8 boyutta hesaplanir (ayni sonuc, ~50 kat hizli)
    h, w = L.shape
    kucuk = cv2.resize(L.astype(np.float32), (w // 8, h // 8), interpolation=cv2.INTER_AREA)
    return cv2.GaussianBlur(kucuk, (0, 0), 5) + 1.0


def _kenar_gucu(L):
    return cv2.magnitude(cv2.Sobel(L, cv2.CV_32F, 1, 0), cv2.Sobel(L, cv2.CV_32F, 0, 1))


_REF = _RefBilgisi()
DESENLER = [(7, 7), (7, 6), (6, 7), (7, 5), (5, 7), (7, 4), (4, 7), (7, 3), (3, 7), (6, 3), (3, 6), (5, 3), (3, 5)]


def koseleri_iyilestir(kare, koseler, tur=3):
    """Otomatik kalibrasyon: yaklasik koselerden (onceki kalibrasyon ya da goruntunun kenarlari)
    baslar, duzlestirilmis goruntude karelerin ic koselerini bulur ve tahtanin gercek koselerini hesaplar.
    Yaklasik koseler gercegine yarim kareden (~5 cm) yakin olmali.
    Doner: (yeni_koseler, bulunan_ic_kose_sayisi) ya da (None, 0)."""
    gri = cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY)
    kos = np.float32(koseler)
    bulunan_sayi = 0
    for _ in range(tur):
        H = cv2.getPerspectiveTransform(kos, HEDEF_KOSELER)
        duz = cv2.warpPerspective(gri, H, (TAHTA, TAHTA))
        noktalar = None
        for desen in DESENLER:
            ok, pts = cv2.findChessboardCornersSB(duz, desen, flags=cv2.CALIB_CB_EXHAUSTIVE)
            if ok:
                noktalar = pts.reshape(-1, 2)
                break
        if noktalar is None:
            break
        ideal = np.round(noktalar / KARE) * KARE
        yakin = (np.linalg.norm(noktalar - ideal, axis=1) < 35) & (ideal.min(axis=1) >= KARE) & (ideal.max(axis=1) <= 7 * KARE)
        if yakin.sum() < 8:
            break
        Hw, _ = cv2.findHomography(ideal[yakin], noktalar[yakin])
        if Hw is None:
            break
        gercek = cv2.perspectiveTransform(HEDEF_KOSELER.reshape(-1, 1, 2), Hw)
        kos = cv2.perspectiveTransform(gercek, np.linalg.inv(H)).reshape(-1, 2).astype(np.float32)
        bulunan_sayi = int(yakin.sum())
    if bulunan_sayi == 0:
        return None, 0
    return kos.tolist(), bulunan_sayi


def sigdir(kare):
    """Ham goruntuyu oranini bozmadan TAHTA x TAHTA kareye sigdirir (kenarlar koyu)."""
    h, w = kare.shape[:2]
    olcek = TAHTA / max(h, w)
    kucuk = cv2.resize(kare, (max(1, int(w * olcek)), max(1, int(h * olcek))), interpolation=cv2.INTER_AREA)
    tuval = np.full((TAHTA, TAHTA, 3), 30, np.uint8)
    y0, x0 = (TAHTA - kucuk.shape[0]) // 2, (TAHTA - kucuk.shape[1]) // 2
    tuval[y0:y0 + kucuk.shape[0], x0:x0 + kucuk.shape[1]] = kucuk
    return tuval


def merkez_kare(h, w):
    """Kalibrasyon yokken baslangic tahmini: goruntunun ortasindaki en buyuk kare (tahta karedir;
    dikey telefon goruntusunu kareye sikistirmak tahtayi yandan cekilmis gibi gosterir)."""
    k = min(h, w) - 1
    x0, y0 = (w - 1 - k) / 2, (h - 1 - k) / 2
    return [[x0, y0], [x0 + k, y0], [x0 + k, y0 + k], [x0, y0 + k]]


def koseleri_sirala(koseler):
    """Koseleri ekranda saat yonunde, sol ustten baslayarak sirala (ayna goruntuyu onler)."""
    k = np.float32(koseler)
    alan = sum(k[i][0] * k[(i + 1) % 4][1] - k[(i + 1) % 4][0] * k[i][1] for i in range(4))
    if alan < 0:   # goruntu koordinatlarinda (y asagi) saat yonunun tersi -> cevir
        k = k[[0, 3, 2, 1]]
    ilk = int(np.argmin(k.sum(axis=1)))
    return np.roll(k, -ilk, axis=0).tolist()


def dama_puani(gri, koseler):
    """Koselerle duzlestirilen bolge ne kadar 8x8 dama tahtasina benziyor? Her karenin kenar seridinin
    (taslar genelde ortadadir) parlakligi acik/koyu sirayla degismeli. Tahta disina tasan bir sira
    (masa, cerceve) bu sirayi bozar, puan duser."""
    duz = cv2.warpPerspective(gri, cv2.getPerspectiveTransform(np.float32(koseler), HEDEF_KOSELER), (TAHTA, TAHTA))
    m = KARE // 8
    v = np.zeros((8, 8), np.float32)
    for r in range(8):
        for c in range(8):
            p = duz[r * KARE:(r + 1) * KARE, c * KARE:(c + 1) * KARE]
            serit = np.concatenate([p[m:2 * m].ravel(), p[-2 * m:-m].ravel(), p[:, m:2 * m].ravel(), p[:, -2 * m:-m].ravel()])
            v[r, c] = np.median(serit)
    isaret = np.fromfunction(lambda r, c: 1 - 2 * ((r + c) % 2), (8, 8))
    fark = (v - np.median(v)) * isaret
    return float(abs(fark.mean()))   # 64 karenin ortalama acik/koyu farki (taslar puani biraz dusurur)


def tahtayi_bul(kare):
    """Tahtayi goruntunun herhangi bir yerinde arar (tak-calistir): karelerin ic koselerinin bir bolumunu
    tum goruntude bulur, bolumun tahtadaki yerini dama_puani ile secip 8x8 tahtaya tamamlar ve
    koseleri_iyilestir ile duzeltir. Baslangic dizilisinde ortadaki bos siralar yeterlidir.
    Doner: (koseler, ic_kose_sayisi) ya da (None, 0)."""
    gri = cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY)
    h, w = gri.shape
    adaylar = []
    olcekler = sorted({min(1.0, 1000.0 / max(h, w)), min(1.0, 640.0 / max(h, w))}, reverse=True)
    for olcek in olcekler:   # kucuk goruntude (or. telefon 640x480) ayni olcek iki kez denenmez
        kucuk = cv2.resize(gri, (int(w * olcek), int(h * olcek)), interpolation=cv2.INTER_AREA) if olcek < 1 else gri
        for desen in ((7, 7), (7, 5), (5, 7), (7, 4), (4, 7), (7, 3), (3, 7)):
            ok, pts = cv2.findChessboardCornersSB(kucuk, desen, flags=0)
            if not ok:
                continue
            pts = pts.reshape(-1, 2).astype(np.float32) / olcek
            nx, ny = desen
            for ox in range(-1, 9 - nx):   # -1 ve 8-nx: desen tahta kenarina tasmis olabilir
                for oy in range(-1, 9 - ny):
                    ideal = np.float32([[(i + 1 + ox) * KARE, (j + 1 + oy) * KARE]
                                        for j in range(ny) for i in range(nx)])
                    H, _ = cv2.findHomography(ideal, pts)
                    if H is None:
                        continue
                    hata = np.linalg.norm(cv2.perspectiveTransform(ideal.reshape(-1, 1, 2), H).reshape(-1, 2) - pts,
                                          axis=1).mean()
                    aralik = np.linalg.norm(np.diff(pts.reshape(ny, nx, 2), axis=1), axis=2).mean()
                    if hata > 0.12 * aralik:   # duzgun bir kare izgarasi degil
                        continue
                    tahmin = cv2.perspectiveTransform(HEDEF_KOSELER.reshape(-1, 1, 2), H).reshape(-1, 2)
                    adaylar.append((dama_puani(gri, tahmin), koseleri_sirala(tahmin)))
        if adaylar:
            break
    # En iyi birkac adayi duzeltip duzeltilmis halleriyle karsilastir (bir kare kaymis aday da
    # duzeltmeden once yuksek puan alabilir)
    adaylar.sort(key=lambda a: -a[0])
    en_iyi, denenen = (0.0, None, 0), []
    for puan, tahmin in adaylar:
        if puan <= 8 or len(denenen) >= 4:
            break
        if any(np.abs(np.float32(tahmin) - np.float32(d)).max() < KARE * 0.25 for d in denenen):
            continue
        denenen.append(tahmin)
        yeni, sayi = koseleri_iyilestir(kare, tahmin, tur=1)   # hizli on duzeltme
        aday = (dama_puani(gri, yeni), koseleri_sirala(yeni), sayi) if yeni is not None else (puan, tahmin, 0)
        if aday[0] > en_iyi[0]:
            en_iyi = aday
    if en_iyi[1] is None:
        return None, 0
    yeni, sayi = koseleri_iyilestir(kare, en_iyi[1])
    if yeni is not None and dama_puani(gri, yeni) >= 0.9 * en_iyi[0]:
        return koseleri_sirala(yeni), sayi
    return en_iyi[1], en_iyi[2]


def kare_haritasi(beyaz_yonu, ayna):
    """Ekrandaki (satir, sutun) -> python-chess kare numarasi."""
    harita = {}
    for r in range(8):
        for c in range(8):
            cc = 7 - c if ayna else c
            if beyaz_yonu == "alt":
                dosya, sira = cc, 7 - r
            elif beyaz_yonu == "sol":
                dosya, sira = r, cc
            elif beyaz_yonu == "sag":
                dosya, sira = 7 - r, 7 - cc
            else:  # ust
                dosya, sira = 7 - cc, r
            harita[(r, c)] = chess.square(dosya, sira)
    return harita


def ozellikler(tahta):
    """Her kare icin ozellik vektoru: {kare_no_ekran (r,c): vektor}."""
    lab = cv2.cvtColor(tahta, cv2.COLOR_BGR2LAB)
    gri = cv2.cvtColor(tahta, cv2.COLOR_BGR2GRAY)
    kenar = cv2.Canny(cv2.GaussianBlur(gri, (5, 5), 0), 40, 120)
    p = int(KARE * ORTA)
    sonuc = {}
    for r in range(8):
        for c in range(8):
            y0, x0 = r * KARE + p, c * KARE + p
            y1, x1 = (r + 1) * KARE - p, (c + 1) * KARE - p
            bolge = lab[y0:y1, x0:x1]
            ort, sapma = cv2.meanStdDev(bolge)
            alan = (y1 - y0) * (x1 - x0)
            sonuc[(r, c)] = np.array([
                ort[0, 0],
                np.log1p(sapma[0, 0]) * 10,     # doku: bos kare duzdur, tasin uzerinde golge/kontur vardir
                ort[1, 0], ort[2, 0],
                np.count_nonzero(bolge[..., 0] < 60) / alan * 100,          # koyu piksel orani
                np.log1p(cv2.countNonZero(kenar[y0:y1, x0:x1]) / alan * 100) * 10,  # kenar yogunlugu
            ], dtype=np.float32)
    return sonuc


# ---------------------------------------------------------------- tasma temizligi

_KARE_NO = (np.arange(TAHTA)[:, None] // KARE) * 8 + (np.arange(TAHTA)[None, :] // KARE)  # piksel -> ekran karesi
_CEKIRDEK = np.zeros((TAHTA, TAHTA), bool)   # her karenin orta %40'i (tasin tabani buradadir)
for _r in range(8):
    for _c in range(8):
        _p = int(KARE * 0.3)
        _CEKIRDEK[_r * KARE + _p:(_r + 1) * KARE - _p, _c * KARE + _p:(_c + 1) * KARE - _p] = True
_CEKIRDEK_ALAN = (KARE - 2 * int(KARE * 0.3)) ** 2
_KOMSU = {s: [t for t in range(64) if t != s and abs(t // 8 - s // 8) <= 1 and abs(t % 8 - s % 8) <= 1]
          for s in range(64)}


class BosTahta:
    """Bos tahtanin piksel piksel gorunusu. Kamera acisi yuzunden uzun taslarin basi yan kareye
    tasar; bu sinif her tasi kapladigi alanin cogunun bulundugu karede birakir, yan kareye tasan
    kismi bos tahta rengiyle boyar ("tasan kisim degerlendirmeye alinmaz")."""

    ESIK = 14.0          # bos tahtadan bu kadar farkli piksel "tas"
    CEKIRDEK_ORAN = 0.10 # bir parca karenin ortasinin bu kadarini kaplamiyorsa o karede tas yok sayilir

    def __init__(self):
        self.lab = None
        self.bgr = None

    def ogren(self, tahta, board, harita, haric=()):
        """haric: kayitli konuma uymayan kareler; bos sanilip ogrenilmez (sablonla doldurulur)."""
        lab = cv2.cvtColor(tahta, cv2.COLOR_BGR2LAB).astype(np.float32)
        sablon = {0: [], 1: []}
        for (r, c), sq in harita.items():
            if board.piece_at(sq) is None and sq not in haric:
                sablon[KareSiniflandirici.kare_rengi(sq)].append(lab[r * KARE:(r + 1) * KARE, c * KARE:(c + 1) * KARE])
        if not sablon[0] or not sablon[1]:
            self.lab = None
            return
        ort = {k: np.median(np.stack(v), 0) for k, v in sablon.items()}
        for (r, c), sq in harita.items():
            if board.piece_at(sq) is not None or sq in haric:
                lab[r * KARE:(r + 1) * KARE, c * KARE:(c + 1) * KARE] = ort[KareSiniflandirici.kare_rengi(sq)]
        self.lab = lab
        self.bgr = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)

    def guncelle(self, tahta, board, harita, oran=0.5):
        """Kendisi ve tum komsulari bos olan kareleri yeni goruntuden tazele (isik degisimi)."""
        if self.lab is None:
            return
        bos = {(r, c) for (r, c), sq in harita.items() if board.piece_at(sq) is None}
        lab = cv2.cvtColor(tahta, cv2.COLOR_BGR2LAB)
        for (r, c) in bos:
            if all((r + dr, c + dc) in bos for dr in (-1, 0, 1) for dc in (-1, 0, 1)
                   if 0 <= r + dr < 8 and 0 <= c + dc < 8):
                s = np.s_[r * KARE:(r + 1) * KARE, c * KARE:(c + 1) * KARE]
                self.lab[s] = (1 - oran) * self.lab[s] + oran * lab[s]
                self.bgr[s] = cv2.cvtColor(np.clip(self.lab[s], 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)

    def maske(self, tahta):
        f = cv2.subtract(cv2.cvtColor(tahta, cv2.COLOR_BGR2LAB), self.lab, dtype=cv2.CV_32F)
        f = cv2.transform(cv2.multiply(f, f), np.float32([[0.25, 1, 1]]))
        m = (f > self.ESIK ** 2).astype(np.uint8)
        return cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    def temizle(self, tahta):
        """Donus: (temiz goruntu, tasan parca sayisi)."""
        if self.lab is None:
            return tahta, 0
        n, etiket = cv2.connectedComponents(self.maske(tahta))
        if n <= 1:
            return tahta, 0
        yer = np.flatnonzero(etiket)      # yalniz tas pikselleri (tahtanin cogu bostur)
        anahtar = etiket.ravel()[yer] * 64 + _KARE_NO.ravel()[yer]
        alan = np.bincount(anahtar, minlength=n * 64).reshape(n, 64)
        cekirdek = np.bincount(anahtar[_CEKIRDEK.ravel()[yer]], minlength=n * 64).reshape(n, 64)
        tas_var = cekirdek >= self.CEKIRDEK_ORAN * _CEKIRDEK_ALAN
        silinecek = np.zeros(n * 64, bool)
        for C in range(1, n):
            for s in np.nonzero(alan[C])[0]:
                if tas_var[C, s]:
                    continue
                if any(tas_var[C, t] and alan[C, t] > alan[C, s] for t in _KOMSU[s]):
                    silinecek[C * 64 + s] = True
        if not silinecek.any():
            return tahta, 0
        sil = yer[silinecek[anahtar]]
        temiz = tahta.copy()
        temiz.reshape(-1, 3)[sil] = self.bgr.reshape(-1, 3)[sil]
        return temiz, int(silinecek.sum())


# ---------------------------------------------------------------- siniflandirici

class KareSiniflandirici:
    """Bilinen bir konumdaki goruntuden her sinifin ortalamasini ogrenir.
    Acik ve koyu kareler ayri ogrenilir cunku bos halleri farkli gorunur."""

    def __init__(self):
        self.merkez = {}   # (kare_rengi, sinif) -> vektor
        self.olcek = None
        # Kareye ozel hafiza: {kare_no: {sinif: vektor}}. Kenardaki, golgedeki ya da kadrajdan
        # tasan kareler genel ortalamadan farkli gorunur; her kare kendi gorunusunu da hatirlar.
        self.hafiza = {}

    @staticmethod
    def beklenen(board, kare_no):
        tas = board.piece_at(kare_no)
        if tas is None:
            return BOS
        return BEYAZ if tas.color == chess.WHITE else SIYAH

    @staticmethod
    def kare_rengi(kare_no):
        return (chess.square_file(kare_no) + chess.square_rank(kare_no)) % 2  # 0 koyu, 1 acik

    def ogren(self, ozl, harita, board, oran=1.0, haric=()):
        """haric: kayitli konuma uymayan kareler (yanlis kayit ya da yanlis dizilis); bunlardan
        ogrenilmez, yoksa yanlis konum "dogru" diye ezberlenir ve hata ekranda hic gorunmez."""
        ozl = {rc: v for rc, v in ozl.items() if harita[rc] not in haric}
        for sq in haric:
            self.hafiza.pop(sq, None)
        gruplar = {}
        for rc, v in ozl.items():
            sq = harita[rc]
            anahtar = (self.kare_rengi(sq), self.beklenen(board, sq))
            gruplar.setdefault(anahtar, []).append(v)
        # Olcek: siniflarin KENDI ICINDEKI yayilim (siniflar arasi fark degil).
        # Boylece ornegin "acik karede beyaz tas" ile "bos acik kare" arasindaki kucuk ama
        # tutarli fark (doku, kenar) da onemli sayilir.
        sapmalar = np.concatenate([np.array(l) - np.mean(l, axis=0) for l in gruplar.values()])
        yeni_olcek = np.maximum(np.sqrt((sapmalar ** 2).mean(axis=0)) * 1.5, ALT_OLCEK)
        self.olcek = yeni_olcek if self.olcek is None else (1 - oran) * self.olcek + oran * yeni_olcek
        for anahtar, liste in gruplar.items():
            m = np.mean(liste, axis=0)
            if anahtar in self.merkez and oran < 1.0:
                self.merkez[anahtar] = (1 - oran) * self.merkez[anahtar] + oran * m
            else:
                self.merkez[anahtar] = m
        for rc, v in ozl.items():
            sq = harita[rc]
            sinif = self.beklenen(board, sq)
            kh = self.hafiza.setdefault(sq, {})
            if sinif in kh and oran < 1.0:
                kh[sinif] = (1 - oran) * kh[sinif] + oran * v
            else:
                kh[sinif] = v.copy()

    def log_olasiliklar(self, ozl, harita, kare_bazli=True):
        """{kare_no: [log p(bos), log p(beyaz), log p(siyah)]}"""
        sonuc = {}
        for rc, v in ozl.items():
            sq = harita[rc]
            renk = self.kare_rengi(sq)
            d = []
            for sinif in (BOS, BEYAZ, SIYAH):
                m = self.merkez.get((renk, sinif))
                if m is None:  # bu renkte bu sinif hic gorulmediyse diger rengi kullan
                    m = self.merkez.get((1 - renk, sinif))
                uzaklik = np.sum(((v - m) / self.olcek) ** 2)
                if kare_bazli and sinif in self.hafiza.get(sq, {}):
                    uzaklik = min(uzaklik, np.sum(((v - self.hafiza[sq][sinif]) / self.olcek) ** 2))
                d.append(uzaklik)
            d = np.array(d)
            lp = -0.5 * d
            lp = lp - np.logaddexp.reduce(lp)
            sonuc[sq] = np.maximum(lp, -12.0)   # tek bir hatali kare kararlari bozmasin
        return sonuc


def yon_bul(tahta, board, ayna=False):
    """Beyazin ekranda hangi tarafta oldugunu, bilinen konumdan (or. baslangic dizilisi) bulur:
    her yon icin siniflandiriciyi egitir, konuma en iyi uyan yonu secer."""
    ozl = ozellikler(tahta)
    sonuclar = []
    for yon in ("sol", "sag", "alt", "ust"):
        harita = kare_haritasi(yon, ayna)
        sinif = KareSiniflandirici()
        sinif.ogren(ozl, harita, board)
        lp = sinif.log_olasiliklar(ozl, harita, kare_bazli=False)
        # Siniflandirici "beyaz" ve "siyah" adlarini ayirt edemez (ters cevrilmis yon ayni puani alir);
        # bu yuzden beyaz taslarin gercekten daha parlak gorundugu yon secilir.
        parlak_beyaz = np.mean([v[0] for (r, c), v in ozl.items()
                                if KareSiniflandirici.beklenen(board, harita[(r, c)]) == BEYAZ])
        parlak_siyah = np.mean([v[0] for (r, c), v in ozl.items()
                                if KareSiniflandirici.beklenen(board, harita[(r, c)]) == SIYAH])
        dogru_renk = parlak_beyaz > parlak_siyah
        sonuclar.append((dogru_renk, konum_puani(board, lp), yon))
    sonuclar.sort(reverse=True)
    sonuclar = [(p, y) for _, p, y in sonuclar]
    return sonuclar[0][1], sonuclar


# ---------------------------------------------------------------- hamle bulma

def golge_duzelt(goruntu, ref):
    """Kol/el golgesi ya da isik degisimi tahtanin genis bir bolgesini karartir.
    Referans goruntuye gore buyuk olcekli parlaklik oranini bulup duzeltir;
    tas gibi kucuk degisimler bu buyuk olcekte neredeyse hic etkilenmez."""
    if ref is None:
        return goruntu
    lab = cv2.cvtColor(goruntu, cv2.COLOR_BGR2LAB)
    h, w = lab.shape[:2]
    bulanik = _bulanik_parlaklik(lab[..., 0])
    oran = cv2.resize(np.clip(_REF.al(ref).bulanik / bulanik, 0.6, 1.6), (w, h), interpolation=cv2.INTER_LINEAR)
    lab[..., 0] = np.minimum(lab[..., 0] * oran, 255).astype(np.uint8)
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def kare_degisimleri(ref, simdi, harita):
    """Son kaydedilen goruntuye gore her karenin ne kadar degistigini olcer.
    Parlakliga az, renge ve kenarlara cok agirlik verir: golge parlakligi degistirir
    ama renk ve kontur pek degismez; tasin gelip gitmesi ise ikisini de degistirir.
    Doner: {kare_no: (log p(degismedi), log p(degisti), p(degisti))}"""
    r_ = _REF.al(ref)
    b = cv2.GaussianBlur(cv2.cvtColor(simdi, cv2.COLOR_BGR2LAB), (5, 5), 0)
    fark_goruntu = cv2.transform(cv2.absdiff(r_.lab, b).astype(np.float32), np.float32([[0.5, 1.5, 1.5]]))
    fark_goruntu += 0.25 * cv2.absdiff(r_.kenar, _kenar_gucu(b[..., 0]))
    p = int(KARE * DEGISIM_ORTA)
    d = {}
    for (r, c), sq in harita.items():
        bolge = fark_goruntu[r * KARE + p:(r + 1) * KARE - p, c * KARE + p:(c + 1) * KARE - p]
        d[sq] = float(np.mean(bolge))
    gurultu = float(np.median(list(d.values())))
    esik = max(3.0 * gurultu, 10.0)
    genislik = esik / 4.0
    sonuc = {}
    for sq, v in d.items():
        z = (v - esik) / genislik
        lp_degisti = -np.logaddexp(0.0, -z)
        lp_degismedi = -np.logaddexp(0.0, z)
        sonuc[sq] = (max(lp_degismedi, -6.0), max(lp_degisti, -6.0), float(np.exp(lp_degisti)))
    return sonuc


# ---- hizli (numpy) puanlama: hamle aramasinda binlerce konum denenir
_KARELER = np.arange(64)
_dizi_onbellek = {}


def siniflar(board):
    """64 karenin beklenen sinifi (0 bos, 1 beyaz, 2 siyah) tek seferde, bitboard'dan."""
    b = np.unpackbits(np.frombuffer(board.occupied_co[chess.WHITE].to_bytes(8, "little"), np.uint8),
                      bitorder="little")
    s = np.unpackbits(np.frombuffer(board.occupied_co[chess.BLACK].to_bytes(8, "little"), np.uint8),
                      bitorder="little")
    return b.astype(np.int8) * BEYAZ + s.astype(np.int8) * SIYAH


def _dizi(nesne, sutun=3):
    """{kare: degerler} sozlugunu (64, n) diziye cevirir; ayni sozluk icin onbellekten verir."""
    if nesne is None or isinstance(nesne, np.ndarray):
        return nesne
    k = id(nesne)
    kayit = _dizi_onbellek.get(k)
    if kayit is not None and kayit[0] is nesne:
        return kayit[1]
    if len(_dizi_onbellek) > 8:
        _dizi_onbellek.clear()
    ilk = next(iter(nesne.values()))
    if np.ndim(ilk) == 0:
        arr = np.array([nesne[sq] for sq in chess.SQUARES])
    else:
        arr = np.array([nesne[sq] for sq in chess.SQUARES], dtype=np.float64)
    _dizi_onbellek[k] = (nesne, arr)
    return arr


def konum_puani(board, lp, degisim=None, onceki=None):
    """Goruntunun bu konuma ne kadar uydugu (buyuk = iyi).
    lp: kare siniflandirmasi. degisim + onceki: son kayittan bu yana degisen karelerle uyum."""
    sinif = siniflar(board)
    lpa = _dizi(lp)
    puan = lpa[_KARELER, sinif].sum()
    if degisim is not None:
        dg = _dizi(degisim)
        degisti = sinif != _dizi(onceki)
        puan += np.where(degisti, dg[:, 1], dg[:, 0]).sum()
    return float(puan)


UYUMSUZ_ESIK = np.log(0.15)
UYARILAR = ("SIRA DISI", "KURAL DISI")   # oyuncunun geri almasi gereken durumlar
# Uyari mesaji -> tahtadaki durumu aciklayan hamleler (sira disi: [bos hamle, hamle]; kural disi: [ham hamle]).
# Oyuncular uyariyi fark etmeyip oyuna devam ederse bu hamleler isaretlenerek kayda islenir.
ANOMALI = {}
YORUMLAR = {}        # yarim hamle no -> (uci, yorum): PGN'e { } yorumu olarak yazilir


def guvenli_san(board, m):
    """Kural disi hamleler icin de yazilabilir hamle metni."""
    if m == chess.Move.null():
        return "--"
    try:
        return board.san(m)
    except (ValueError, AssertionError):
        tas = board.piece_at(m.from_square)
        harf = tas.symbol().upper() if tas and tas.piece_type != chess.PAWN else ""
        return f"{harf}{chess.square_name(m.from_square)}-{chess.square_name(m.to_square)}"


def ara_kare_birlestir(board, hamleler):
    """Sira disi [bos, m] aslinda son hamlenin devami mi? (tas ara karede durup sonra ilerledi,
    or. a7-a6 ... a6-a5). Oyleyse son hamle birlesik hamleyle degistirilir. Doner: yeni hamle ya da None."""
    if len(hamleler) != 2 or hamleler[0] != chess.Move.null() or not board.move_stack:
        return None
    son, m = board.move_stack[-1], hamleler[1]
    if son == chess.Move.null() or son.to_square != m.from_square:
        return None
    once = board.copy()
    once.pop()
    tas = once.piece_at(son.from_square)
    if tas is None:
        return None
    terfi = chess.QUEEN if tas.piece_type == chess.PAWN and chess.square_rank(m.to_square) in (0, 7) else None
    birlesik = chess.Move(son.from_square, m.to_square, promotion=terfi)
    if birlesik.from_square == birlesik.to_square or not once.is_legal(birlesik):
        return None
    board.pop()
    board.push(birlesik)
    return birlesik


def sira_duzelt(board):
    """Kayit [.., bos, a, b] ile bitiyorsa ve ayni konum yasal sirayla (b, a) elde ediliyorsa
    (kamera bir hamleyi gec gordu, rakibin hamlesi sira disi sanildi) sira duzeltilir.
    Doner: (b, a) ya da None."""
    st = board.move_stack
    if len(st) < 3 or st[-3] != chess.Move.null() or chess.Move.null() in st[-2:]:
        return None
    a, b = st[-2], st[-1]
    p = board.copy()
    for _ in range(3):
        p.pop()
    if not p.is_legal(b):
        return None
    p.push(b)
    if not p.is_legal(a):
        return None
    for _ in range(3):
        board.pop()
    board.push(b)
    board.push(a)
    return b, a


def isaretli_bu_bolum(board):
    return [i for i in range(len(board.move_stack))
            if YORUMLAR.get(i + 1, (None,))[0] == board.move_stack[i].uci()]


def isaretli_hepsi(board):
    """Tum bolumlerde kural/sira disi isaretli hamlelerin sirasi (duzeltme satirlari da sayilir)."""
    sonuc, kaydir = [], 0
    for b in BOLUMLER:
        sonuc += [kaydir + i for i in b["isaretli"]]
        kaydir += len(b["uci"]) + 1
    return sonuc + [kaydir + i for i in isaretli_bu_bolum(board)]


def hamle_listesi(baslangic, hamleler):
    """(san listesi, numarali metin) - kural disi / bos hamle olsa da hata vermez."""
    b = baslangic.copy(stack=False)
    sanlar, parcalar = [], []
    for m in hamleler:
        san = guvenli_san(b, m)
        if b.turn == chess.WHITE:
            parcalar.append(f"{b.fullmove_number}. {san}")
        elif not parcalar:
            parcalar.append(f"{b.fullmove_number}... {san}")
        else:
            parcalar.append(san)
        sanlar.append(san)
        b.push(m)
    return sanlar, " ".join(parcalar)
# Uzun sure ayni kalan, hicbir hamleyle aciklanamayan kareler (tahta kenarina birakilmis alinan tas,
# kol saati, kalem...). Bunlar hamle kontrolunde yok sayilir, yoksa sonraki tum hamleleri engeller.
YOK_SAYILAN = set()


def artik_hata(board, lp, degisim=None, onceki=None):
    """Bu konum kabul edilirse aciklanamayan kac kare kalir?
    Doner: (siniflandirmaya uymayan kare sayisi, degisip de aciklanmayan kare sayisi)."""
    sinif = siniflar(board)
    onc = _dizi(onceki)
    gecerli = np.ones(64, bool)
    if YOK_SAYILAN:
        yok = np.zeros(64, bool)
        yok[list(YOK_SAYILAN)] = True
        # hamle bu kareye dokunmuyorsa fazladan cismi hesaba katma
        gecerli = ~(yok & ((sinif == onc) if onc is not None else True))
    uymayan = int(((_dizi(lp)[_KARELER, sinif] < UYUMSUZ_ESIK) & gecerli).sum())
    aciklanmayan = 0
    if degisim is not None:
        aciklanmayan = int(((_dizi(degisim)[:, 2] > 0.9) & (sinif == onc) & gecerli).sum())
    return uymayan, aciklanmayan


def en_iyi_hamle(board, lp, degisim=None, esik=6.0, fark=3.0, max_uymayan=1, max_aciklanmayan=2, ref_board=None):
    """Goruntuye en iyi uyan yasal hamleyi bulur.
    Bir hamle ancak (1) mevcut konumdan belirgin sekilde daha iyi uyuyorsa, (2) ikinci adaydan
    ayrisiyorsa ve (3) kabul edildiginde tahtada aciklanamayan kare kalmiyorsa kabul edilir.
    (3) el, kol ve golgeyi eler: el kadrajdayken hicbir yasal hamle tum tahtayi aciklayamaz.
    Doner: (hamle_listesi, aciklama). Hamle yoksa ([], sebep)."""
    ANOMALI.clear()
    # ref_board: referans goruntunun ait oldugu konum (varsayilan: board). Kayda islenmemis bir
    # uyari hamlesinden sonraki devam hamlesi aranirken board = kayit + uyari hamlesi olur.
    onceki = siniflar(board if ref_board is None else ref_board)
    # Supheli kareler: degismis gorunen ya da siniflandirmaya uymayan kareler. Gercek bir hamle
    # mutlaka bunlardan birine dokunur; coklu hamle aramasi yalniz bunlarla sinirlanir (hiz).
    lpa = _dizi(lp)
    supheli = lpa[_KARELER, onceki] < np.log(0.3)
    if degisim is not None:
        supheli |= _dizi(degisim)[:, 2] > 0.3

    # Kural disi rok (once bakilir: sah tek basina bir kare gitmis gibi de aciklanabilir): sah ve kale rok yapmis gibi yer degistirmis ama rok hakki yok / sah tehditte / arada tas
    gorulen = np.argmax(lpa, axis=1)
    benim = BEYAZ if board.turn == chess.WHITE else SIYAH
    rok_fark = np.nonzero(gorulen != onceki)[0]
    sira = 0 if board.turn == chess.WHITE else 7
    for sah_k, kale_k, sah_h, kale_h, ad in ((4, 7, 6, 5, "O-O"), (4, 0, 2, 3, "O-O-O")):
        s0, k0 = chess.square(sah_k, sira), chess.square(kale_k, sira)
        s1, k1 = chess.square(sah_h, sira), chess.square(kale_h, sira)
        tas_s, tas_k = board.piece_at(s0), board.piece_at(k0)
        if not (tas_s and tas_s.piece_type == chess.KING and tas_s.color == board.turn
                and tas_k and tas_k.piece_type == chess.ROOK and tas_k.color == board.turn):
            continue
        rok_kareleri = {s0, k0, s1, k1}
        if gorulen[s0] == BOS and gorulen[k0] == BOS and gorulen[s1] == benim and gorulen[k1] == benim \
                and all(int(sq) in rok_kareleri or sq in YOK_SAYILAN
                        or any(chess.square_distance(int(sq), r) == 1 for r in (s1, k1)) for sq in rok_fark):
            m = chess.Move(s0, s1)
            if not board.is_legal(m):
                renk = "Beyaz" if board.turn == chess.WHITE else "Siyah"
                if not (board.has_kingside_castling_rights(board.turn) if ad == "O-O"
                        else board.has_queenside_castling_rights(board.turn)):
                    neden = "sah ya da kale daha once oynadi, rok hakki yok"
                elif board.is_check():
                    neden = "sah tehdit altinda (sahtayken rok yapilmaz)"
                elif any(board.piece_at(chess.square(f, sira)) for f in
                         (range(5, 7) if ad == "O-O" else range(1, 4))):
                    neden = "sahla kale arasinda tas var"
                else:
                    neden = "sah tehdit altindaki bir kareden geciyor ya da oraya gidiyor"
                _msj = f"KURAL DISI HAMLE: {renk} rok ({ad}) gecerli degil: {neden}. Taslari geri koyun."
                ANOMALI[_msj] = [m]
                return [], _msj

    def ilgili(m):
        return bool(supheli[m.from_square] or supheli[m.to_square])

    def puan(b, l):  # siniflandirma + degisim uyumu
        return konum_puani(b, l, degisim, onceki)

    def temiz_mi(hamleler, gevsek=True):
        for m in hamleler:
            board.push(m)
        uymayan, aciklanmayan = artik_hata(board, lp, degisim, onceki)
        for _ in hamleler:
            board.pop()
        # Siniflandirma hamleyi tamamen destekliyorsa, kimildatilmis birkac tas (oyuncu taslari
        # duzeltti) hamleyi engellemesin. Hamle zaten iki kez onaylanmadan yazilmaz.
        # (referans goruntu eskimisse - isik degisti - cok kare "degismis" gorunur; siniflandirma tam
        # uyuyorsa bunlar hamleyi engellemez)
        sinir = max_aciklanmayan + 6 if (uymayan == 0 and gevsek) else max_aciklanmayan
        return uymayan <= max_uymayan and aciklanmayan <= sinir, uymayan, aciklanmayan

    simdi = puan(board, lp)
    adaylar = []
    for m in board.legal_moves:
        if m.promotion and m.promotion != chess.QUEEN:
            continue  # terfide tas turu goruntuden ayirt edilemez, varsayilan vezir
        board.push(m)
        adaylar.append((puan(board, lp), [m]))
        board.pop()
    adaylar.sort(key=lambda x: -x[0])

    if adaylar and adaylar[0][0] > simdi + esik:
        ikinci = adaylar[1][0] if len(adaylar) > 1 else -1e9
        if adaylar[0][0] - ikinci < fark:
            return [], "iki hamle birbirine cok yakin, bekleniyor"
        temiz, u, ac = temiz_mi(adaylar[0][1])
        if temiz:
            return adaylar[0][1], f"puan {adaylar[0][0]:.1f} (onceki {simdi:.1f})"
        # tek hamle tahtayi aciklamiyor: iki hamle mi, yoksa el/golge mi? asagida bakilir

    if not supheli.any():
        return [], "degisiklik yok"

    # Iki hamle birden yapilmis olabilir (kamera bir hamleyi kacirdi).
    # Puani en yuksek birkac ciftten tahtayi TAM aciklayan ilki secilir.
    ciftler = []
    for m1 in list(board.legal_moves):
        if (m1.promotion and m1.promotion != chess.QUEEN) or not ilgili(m1):
            continue
        board.push(m1)
        for m2 in board.legal_moves:
            if (m2.promotion and m2.promotion != chess.QUEEN) or not ilgili(m2):
                continue
            board.push(m2)
            ciftler.append((puan(board, lp), [m1, m2]))
            board.pop()
        board.pop()
    ciftler.sort(key=lambda x: -x[0])
    yedek_cift = None
    for p, cift in ciftler[:8]:
        if p <= simdi + 2 * esik:
            break
        temiz, u, ac = temiz_mi(cift, gevsek=False)   # iki hamle: siki kontrol
        if temiz and u == 0:
            return cift, f"iki hamle birden bulundu, puan {p:.1f}"
        if temiz and yedek_cift is None:
            # bir kare uymuyor: once sira disi tek hamle aciklamasina bakilir, o yoksa bu kullanilir
            yedek_cift = (cift, f"iki hamle birden bulundu, puan {p:.1f}")

    # Sira disi hamle: ayni renk ust uste iki hamle yapti.
    #  (a) Ilk hamle zaten kayitliydi, sirasi olmayan taraf bir daha oynadi  -> hicbir sey yazma, uyar.
    #  (b) Iki hamle de kayittan once yapildi (m1 yasal, m2 sira disi)       -> m1'i yaz, m2 icin uyar.
    def sira_disi_uyar(oynayan_beyaz, san):
        oynayan = "Beyaz" if oynayan_beyaz else "Siyah"
        sirada = "siyahta" if oynayan_beyaz else "beyazda"
        return f"SIRA DISI HAMLE: {oynayan} {san} oynadi ama sira {sirada}. {san} hamlesini geri alin."

    def kural_disi_uyar(nereden, nereye):
        tas = board.piece_at(nereden)
        adi = {chess.PAWN: "piyon", chess.KNIGHT: "at", chess.BISHOP: "fil", chess.ROOK: "kale",
               chess.QUEEN: "vezir", chess.KING: "sah"}[tas.piece_type]
        renk = "Beyaz" if tas.color == chess.WHITE else "Siyah"
        return (f"KURAL DISI HAMLE: {renk} {adi} {chess.square_name(nereden)}-{chess.square_name(nereye)}"
                f" gecerli degil. Tasi geri koyun.")

    def uyuyor_mu(b):
        # Siki kontrol: kadraja giren bir kol iki hamle gibi gorunebilir; ancak tahtayi
        # TAM aciklayan (uyumsuz kare kalmayan) bir sira disi konum kabul edilir.
        uymayan, aciklanmayan = artik_hata(b, lp, degisim, onceki)
        return (uymayan == 0 and aciklanmayan <= max_aciklanmayan
                and konum_puani(b, lp, degisim, onceki) > simdi + esik)

    def gecerli(m):
        return not (m.promotion and m.promotion != chess.QUEEN) and ilgili(m)

    # Son kaydedilen hamle tahtada geri alinmis olabilir (oyuncu fikrini degistirdi)
    if board.move_stack:
        konum_puani_kayit = konum_puani(board, lp)
        son = board.pop()
        try:
            geri_uyuyor = uyuyor_mu(board)
            if not geri_uyuyor:
                # Referans goruntu kirlenmis olabilir (el/golge arasinda tazelendi): yalniz siniflandirmaya
                # bakilir. Eski konum TUM karelerde uyuyor ve kayittakinden belirgin iyiyse geri alinmistir.
                geri_uyuyor = (artik_hata(board, lp)[0] == 0
                               and konum_puani(board, lp) > konum_puani_kayit + esik)
            san = guvenli_san(board, son)
        finally:
            board.push(son)
        if geri_uyuyor:
            return [], f"GERI ALMA: son hamle {san} tahtada geri alindi"

    en_iyi_sira_disi = None
    if not board.is_check():
        deneme = board.copy()
        deneme.push(chess.Move.null())
        for m in [m for m in deneme.legal_moves if gecerli(m)]:
            deneme.push(m)
            if uyuyor_mu(deneme):
                p = konum_puani(deneme, lp, degisim, onceki)
                if en_iyi_sira_disi is None or p > en_iyi_sira_disi[0]:
                    deneme.pop()
                    _msj = sira_disi_uyar(deneme.turn == chess.WHITE, deneme.san(m))
                    ANOMALI[_msj] = [chess.Move.null(), m]
                    en_iyi_sira_disi = (p, [], _msj)
                    deneme.push(m)
            deneme.pop()
    deneme = board.copy()
    for m1 in [m for m in deneme.legal_moves if gecerli(m)]:
        deneme.push(m1)
        if not deneme.is_check():
            deneme.push(chess.Move.null())
            for m2 in [m for m in deneme.legal_moves if gecerli(m)]:
                deneme.push(m2)
                if uyuyor_mu(deneme):
                    p = konum_puani(deneme, lp, degisim, onceki)
                    if en_iyi_sira_disi is None or p > en_iyi_sira_disi[0]:
                        deneme.pop()
                        if m2.from_square == m1.to_square and m2.to_square == m1.from_square:
                            # tas kaldirilip geri konmus gibi: alinan tas elden cikarilirken ara gorunum
                            en_iyi_sira_disi = (p, [], "tahta karisik (tas elde?), bekleniyor")
                        elif m2.from_square == m1.to_square and \
                                board.is_castling(chess.Move(m1.from_square, m2.to_square)) and \
                                board.is_legal(chess.Move(m1.from_square, m2.to_square)):
                            # sah rok karesine gitti, kale henuz yerinde: rok yapiliyor
                            en_iyi_sira_disi = (p, [], "tahta karisik (rok yapiliyor), bekleniyor")
                        elif m2.from_square == m1.to_square:
                            # Ayni tas "iki kez" oynamis gorunuyor: aslinda tek bir KURAL DISI hamle
                            # (or. vezir f6-h5) ya da tas elde tasinirken ara gorunum. Hicbir sey yazma.
                            _msj = kural_disi_uyar(m1.from_square, m2.to_square)
                            piyon = board.piece_type_at(m1.from_square) == chess.PAWN
                            ANOMALI[_msj] = [chess.Move(
                                m1.from_square, m2.to_square, promotion=chess.QUEEN if piyon
                                and chess.square_rank(m2.to_square) in (0, 7) else None)]
                            en_iyi_sira_disi = (p, [], _msj)
                        else:
                            en_iyi_sira_disi = (p, [m1], sira_disi_uyar(deneme.turn == chess.WHITE, deneme.san(m2)))
                        deneme.push(m2)
                deneme.pop()
            deneme.pop()
        deneme.pop()
    if en_iyi_sira_disi is not None:
        return en_iyi_sira_disi[1], en_iyi_sira_disi[2]
    if yedek_cift is not None:
        return yedek_cift

    # Genel kural disi hamle: siradaki tarafin TEK tasi bir kareden kaybolup baska bir kareye gecmis,
    # tahtanin geri kalani kayitla ayni, ama bu hamle yasal degil (or. acmaz, sah tehdit altina, yol kapali).
    gorulen = np.argmax(lpa, axis=1)
    emin = lpa[_KARELER, gorulen] > np.log(0.8)
    benim = BEYAZ if board.turn == chess.WHITE else SIYAH
    fark = np.nonzero(gorulen != onceki)[0]
    giden = [sq for sq in fark if onceki[sq] == benim and gorulen[sq] == BOS and emin[sq]]
    gelen = [sq for sq in fark if gorulen[sq] == benim and onceki[sq] != benim and emin[sq]]
    # Uzun bir tas (vezir, sah) yandaki kareye tasmis gorunebilir: komsu kareler ve fazladan cisimler sayilmaz
    diger = [sq for sq in fark if sq not in giden and sq not in gelen and sq not in YOK_SAYILAN
             and not (gelen and chess.square_distance(int(sq), int(gelen[0])) == 1)
             and not (giden and chess.square_distance(int(sq), int(giden[0])) == 1)]
    if len(giden) == 1 and len(gelen) == 1 and not diger and len(fark) <= 4:
        m = chess.Move(int(giden[0]), int(gelen[0]))
        tas = board.piece_at(m.from_square)
        terfi = tas.piece_type == chess.PAWN and chess.square_rank(m.to_square) in (0, 7)
        if not board.is_legal(chess.Move(m.from_square, m.to_square, promotion=chess.QUEEN if terfi else None)):
            _msj = kural_disi_uyar(m.from_square, m.to_square)
            # son siraya giden piyon piyon olarak kalamaz (Lichess konumu gecersiz sayar): vezir yazilir
            ANOMALI[_msj] = [chess.Move(m.from_square, m.to_square, promotion=chess.QUEEN if terfi else None)]
            return [], _msj

    uymayan, aciklanmayan = artik_hata(board, lp, degisim, onceki)
    if uymayan == 0 and aciklanmayan > max_aciklanmayan:
        # Tahta kayitla birebir ayni, yalniz referans goruntuden farkli (isik, kimildatilmis taslar)
        return [], f"degisiklik yok (isik/kimildatma: {aciklanmayan} kare)"
    if uymayan > max_uymayan or aciklanmayan > max_aciklanmayan:
        return [], f"tahta karisik (el/golge?): {uymayan} uyumsuz, {aciklanmayan} aciklanmayan kare"
    if aciklanmayan > 0:
        return [], f"degisiklik yok (kimildatilmis {aciklanmayan} kare)"
    return [], "degisiklik yok"


TERFI_ADI = {chess.QUEEN: "vezir", chess.ROOK: "kale", chess.BISHOP: "fil", chess.KNIGHT: "at"}


def son_terfi(board):
    """Son terfinin yarim hamle sirasi (0'dan) ya da None."""
    return next((i for i in range(len(board.move_stack) - 1, -1, -1) if board.move_stack[i].promotion), None)


def terfi_degistir(board, tur):
    """Son terfinin tas turunu degistirir (kamera yalniz rengi gordugu icin terfi hep vezir yazilir).
    Kayitta yasal olan hamleler yeni tasla da yasal kalmali; zaten kural/sira disi isaretli hamleler
    (once ya da sonra) degisikligi engellemez. Doner: yeni tahta ya da None."""
    yigin = board.move_stack
    i = son_terfi(board)
    if i is None or yigin[i].promotion == tur:
        return None
    eski, yeni = board.root(), board.root()
    for k, m in enumerate(yigin):
        yasal = eski.is_legal(m)
        eski.push(m)
        if k == i:
            m = chess.Move(m.from_square, m.to_square, promotion=tur)
        if yasal and not yeni.is_legal(m):
            return None
        yeni.push(m)
    return yeni


def terfi_bilgisi(board):
    """Ekranlardaki "hangi tas?" sorusu icin son terfi: {"no", "kare", "beyaz", "tas"} ya da None."""
    i = son_terfi(board)
    if i is None:
        return None
    m = board.move_stack[i]
    return {"no": sum(len(b["uci"]) + 1 for b in BOLUMLER) + i, "kare": chess.square_name(m.to_square),
            "beyaz": chess.square_rank(m.to_square) == 7, "tas": chess.piece_symbol(m.promotion),
            "sonra": len(board.move_stack) - 1 - i}


def isaretleri_yenile(board):
    """Kayit degisince (terfi tasi, rok) artik yasal olan hamlelerin kural disi isareti silinir."""
    b = board.root()
    for k, m in enumerate(board.move_stack, start=1):
        if k in YORUMLAR and (YORUMLAR[k][0] != m.uci() or
                              (b.is_legal(m) and (k < 2 or board.move_stack[k - 2] != chess.Move.null()))):
            YORUMLAR.pop(k)
        b.push(m)
    for k in [k for k in YORUMLAR if k > len(board.move_stack)]:
        YORUMLAR.pop(k)


def terfi_ara(board, lp, degisim):
    """Tahtadaki son degisiklik hicbir yasal hamleyle aciklanamiyorsa, belki terfi edilen tas vezir
    degildi (or. at). Diger tas turleriyle dener; tahtayi TAM aciklayan hamle varsa doner (tur, hamle).
    Birden cok tas turu aciklarsa siradaki ilki (at, kale, fil) gecici yazilir: vezir olmadigi kesindir,
    kayit boylece surer; sonraki hamleler ya da kullanicinin secimi duzeltir."""
    for tur in (chess.KNIGHT, chess.ROOK, chess.BISHOP, chess.QUEEN):
        yeni = terfi_degistir(board, tur)
        if yeni is None:
            continue
        onceki, bulunan = siniflar(yeni), []
        for m in yeni.legal_moves:
            if board.is_legal(m) or (m.promotion and m.promotion != chess.QUEEN):
                continue  # eski tahtada da yasal olan hamleyi normal arama zaten denedi
            yeni.push(m)
            uymayan, aciklanmayan = artik_hata(yeni, lp, degisim, onceki)
            yeni.pop()
            if uymayan == 0 and aciklanmayan <= 2:
                bulunan.append((tur, m))
        if len(bulunan) == 1:
            return bulunan[0]
    return None


def rok_ara(board, lp, max_geri=12):
    """Rok iki parca halinde goruldu mu? Oyuncu once kaleyi (ya da sahi bir kare) oynatip durunca kayda
    "Rf1" / "Kf1" yazilir; renkler ayni oldugundan sonra sah ile kalenin yerleri kayitta karisir.
    Son hamlelerde sah ya da kalenin ilk yerinden ciktigi hamle rok sayilinca (ve en cok bir yeni hamle
    eklenince) tahta TAM aciklaniyorsa doner: (hamle sirasi, yeni tahta). Yoksa None."""
    lpa = _dizi(lp)
    yigin = board.move_stack
    b = board.copy()
    for i in range(len(yigin) - 1, max(-1, len(yigin) - 1 - max_geri), -1):
        o = b.pop()
        sah = chess.E1 if b.turn == chess.WHITE else chess.E8
        if b.king(b.turn) != sah or o.from_square not in (sah, sah - 4, sah + 3):
            continue
        for rok in list(b.generate_castling_moves()):
            kisa = rok.to_square > sah
            if o == rok or o.from_square == (sah - 4 if kisa else sah + 3):
                continue
            yeni = b.copy()
            yeni.push(rok)
            for m in yigin[i + 1:]:
                if not yeni.is_legal(m):
                    break
                yeni.push(m)
            else:
                kareler = {sah, rok.to_square, sah + 3 if kisa else sah - 4, sah + 1 if kisa else sah - 1}
                bakilan = np.array([q in kareler or q not in YOK_SAYILAN for q in range(64)])

                def uyuyor(t):
                    return bool((lpa[_KARELER, siniflar(t)] >= UYUMSUZ_ESIK)[bakilan].all())
                if uyuyor(yeni):
                    return i, yeni
                for m in list(yeni.legal_moves):
                    if m.promotion and m.promotion != chess.QUEEN:
                        continue
                    yeni.push(m)
                    if uyuyor(yeni):
                        return i, yeni
                    yeni.pop()
    return None


_BASLANGIC_SINIF = None


def baslangic_dizilisi_mi(lp):
    """Goruntu (fazladan cisimler dahil) tam olarak baslangic dizilisine mi uyuyor?"""
    global _BASLANGIC_SINIF
    if _BASLANGIC_SINIF is None:
        _BASLANGIC_SINIF = siniflar(chess.Board())
    return bool((_dizi(lp)[_KARELER, _BASLANGIC_SINIF] >= UYUMSUZ_ESIK).all())


def senkron_ara(board, lp, max_geri=10):
    """Kayit bozulduysa (hayalet hamle) gercek konumu bulmaya calisir:
    son 0..max_geri hamleyi geri alip, ardindan 0 ya da 1 yasal hamle ekleyerek
    goruntuyle TAM uyusan konumu arar. Doner: (geri_sayisi, eklenecek_hamleler) ya da None."""
    deneme = board.copy()
    simdiki_uymayan, _ = artik_hata(board, lp)
    en_iyi = None
    for geri in range(0, min(max_geri, len(deneme.move_stack)) + 1):
        if geri > 0:
            deneme.pop()
        uymayan, _ = artik_hata(deneme, lp)
        if uymayan == 0 and geri > 0:
            aday = (konum_puani(deneme, lp), geri, [])
            if en_iyi is None or aday[0] > en_iyi[0]:
                en_iyi = aday
        for m in list(deneme.legal_moves):
            if m.promotion and m.promotion != chess.QUEEN:
                continue
            deneme.push(m)
            if artik_hata(deneme, lp)[0] == 0:
                aday = (konum_puani(deneme, lp), geri, [m])
                if en_iyi is None or aday[0] > en_iyi[0]:
                    en_iyi = aday
            deneme.pop()
        if en_iyi is not None:
            break  # en az geri almayi tercih et
    if en_iyi is None or simdiki_uymayan < 2:
        return None
    return en_iyi[1], en_iyi[2]


def uyumsuz_kareler(board, lp, esik=np.log(0.1), hepsi=False):
    return [chess.square_name(sq) for sq in chess.SQUARES
            if (hepsi or sq not in YOK_SAYILAN)
            and lp[sq][KareSiniflandirici.beklenen(board, sq)] < esik]


class SonKareOkuyucu:
    """Canli kamerada kareleri ayri bir is parcaciginda okur ve yalniz EN SON kareyi verir.
    Program bir kareyi islerken kamera (ozellikle IP Webcam) yeni kare gondermeye devam eder;
    bunlar tamponda birikirse goruntu saniyelerce geriden gelir. Boylece gecikme olmaz."""

    def __init__(self, cap):
        self.cap = cap
        self.kare = None
        self.yeni = False
        self.calisiyor = True
        self.kosul = threading.Condition()
        self.is_parcacigi = threading.Thread(target=self._dongu, daemon=True)
        self.is_parcacigi.start()

    def _dongu(self):
        while self.calisiyor:
            ok, kare = self.cap.read()
            if not ok:
                time.sleep(0.05)
                continue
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
        return self.cap.isOpened()

    def release(self):
        self.calisiyor = False
        self.is_parcacigi.join(timeout=1.0)
        self.cap.release()


# ---------------------------------------------------------------- baslangic konumu

def fen_duzelt(fen, sira=None):
    """Lichess tahta duzenleyicisinden kopyalanan FEN'i kabul eder. Yalniz tas dizilisi verilmisse
    (or. 'r1bqk2r/pppp1ppp/...') sira 'sira' parametresinden alinir, rok/gecerken alma bos birakilir.
    Gecersizse ValueError verir."""
    parcalar = fen.strip().split()
    if not parcalar:
        raise ValueError("bos FEN")
    yalniz_dizilis = len(parcalar) == 1
    if yalniz_dizilis:
        renk = "b" if (sira or "beyaz").lower().startswith("s") else "w"
        parcalar = [parcalar[0], renk, "-", "-", "0", "1"]
    board = chess.Board(" ".join(parcalar))
    if yalniz_dizilis:
        # rok hakki verilmedi: sah ve kale yerindeyse hak var say
        haklar = 0
        for renk, sah, kaleler in ((chess.WHITE, chess.E1, (chess.H1, chess.A1)),
                                   (chess.BLACK, chess.E8, (chess.H8, chess.A8))):
            if board.piece_at(sah) == chess.Piece(chess.KING, renk):
                for k in kaleler:
                    if board.piece_at(k) == chess.Piece(chess.ROOK, renk):
                        haklar |= chess.BB_SQUARES[k]
        board.castling_rights = haklar
    durum = board.status()
    if durum != chess.STATUS_VALID:
        raise ValueError(f"konum gecersiz ({durum!r})")
    return board


def pgn_sureleri(dosya):
    """PGN'deki son [%clk] sureleri: {chess.WHITE: sn ya da None, chess.BLACK: ...}"""
    kalan = {chess.WHITE: None, chess.BLACK: None}
    with open(dosya, encoding="utf-8") as f:
        oyun = chess.pgn.read_game(f)
    for dugum in (oyun.mainline() if oyun is not None else ()):
        if dugum.clock() is not None:
            kalan[not dugum.turn()] = dugum.clock()
    return kalan


def pgn_oku(dosya):
    """Onceki oyunun PGN'inden devam: baslangic konumu + tum hamleler (FEN etiketi de desteklenir)."""
    with open(dosya, encoding="utf-8") as f:
        oyun = chess.pgn.read_game(f)
    if oyun is None:
        raise ValueError(f"{dosya} icinde oyun yok")
    board = oyun.board()
    for m in oyun.mainline_moves():
        board.push(m)
    return board, oyun.headers


# ---------------------------------------------------------------- PGN

# Saatten okunan sureler: yarim hamle no -> (hamle uci, saniye). PGN'e [%clk] olarak yazilir.
SAATLER = {}
# Her oyun ayri dosyaya: oyunlar/YYYY-AA-GG_SS-DD-ss_oyun.pgn (+ _tahta.mp4, _ham.mp4)
OYUNLAR_KLASORU = "oyunlar"
OYUN_KOPYASI = None    # bu oyunun kendi PGN dosyasi
# Turnuva bilgileri (bir kez girilir, PGN'e ve Lichess yayinina yazilir; coklu masa da ayni alanlari okur)
TURNUVA = {"etkinlik": "", "tur": "", "masa": "", "yer": ""}
SONUC_ELLE = None      # elle girilen sonuc ("1-0", "0-1", "1/2-1/2"); yeni oyunda sifirlanir


def sonuc_metni(board):
    """Kayda yazilacak sonuc: elle girilen ya da kendiliginden biten oyunun sonucu, yoksa '*'."""
    if SONUC_ELLE in ("1-0", "0-1", "1/2-1/2"):
        return SONUC_ELLE
    sonuc = oyun_sonucu(board)
    return sonuc.result() if sonuc else "*"


def basliklari_yaz(oyun, board, beyaz_adi, siyah_adi):
    oyun.headers["Event"] = TURNUVA.get("etkinlik") or "Kamerayla canli satranc"
    oyun.headers["Site"] = TURNUVA.get("yer") or (f"Masa {TURNUVA['masa']}" if TURNUVA.get("masa") else "Masa 1")
    oyun.headers["Date"] = time.strftime("%Y.%m.%d")
    oyun.headers["Round"] = TURNUVA.get("tur") or "?"
    if TURNUVA.get("masa"):
        oyun.headers["Board"] = str(TURNUVA["masa"])
    oyun.headers["White"] = beyaz_adi
    oyun.headers["Black"] = siyah_adi
    oyun.headers["Result"] = sonuc_metni(board)
ANA_PGN = None         # canli yayin icin hep guncel tutulan dosya (--pgn, varsayilan oyun.pgn)
# Elle konum duzeltmesinden (kare bos / tas koy) onceki bolumler. Her biri: fen, uci, san, isaretli,
# metin, pgn, duzeltme (etiket), duzeltme_fen. Canli PGN yalniz son bolumu (FEN etiketiyle) icerir,
# oyunun kendi dosyasi hepsini sirayla icerir.
BOLUMLER = []
TAS_ADLARI = {"K": "sah", "Q": "vezir", "R": "kale", "B": "fil", "N": "at", "P": "piyon"}


def oyun_sonucu(board):
    """Oyun kendiliginden bitti mi? Mat, pat, yetersiz tas, 5 kez ayni konum, 75 hamle.
    3 kez ayni konum ve 50 hamle kurali oyunu bitirmez: beraberlik ancak oyuncu isterse olur
    (FIDE 9.2, 9.3). Program bunlari uyarir ve oyun surerse izlemeye devam eder."""
    return board.outcome()


def beraberlik_hakki(board):
    """3 kez ayni konum / 50 hamle: beraberlik istenebilir mi? Doner: (baslik, aciklama) ya da None."""
    if board.is_repetition(3):
        return ("3 KEZ AYNI KONUM", "Bu konum 3. kez olustu: oyuncu isterse BERABERE (hakeme bildirin). "
                "Oyun devam ederse izleme surer.")
    if board.halfmove_clock >= 100:
        return ("50 HAMLE KURALI", "50 hamledir tas alinmadi, piyon surulmedi: oyuncu isterse BERABERE "
                "(hakeme bildirin). Oyun devam ederse izleme surer.")
    return None


def kural_bilgisi(board):
    """Oyun bitmeden once uyari: konum 2. kez olustu / 50 hamle kuralina az kaldi. Yoksa None."""
    if oyun_bitti(board) or not board.move_stack:
        return None
    hak = beraberlik_hakki(board)
    if hak is not None:
        return f"{hak[0]}: {hak[1]}"
    if board.is_repetition(2):
        return "TEKRAR: Bu konum 2. kez olustu. Bir kez daha olursa BERABERE (3 kez ayni konum)."
    if board.halfmove_clock >= 80:
        kalan = (100 - board.halfmove_clock + 1) // 2
        return (f"50 HAMLE: {kalan} hamle icinde tas alinmaz ya da piyon surulmezse BERABERE "
                f"(50 hamle kurali).")
    return None


def oyun_bitti(board):
    return oyun_sonucu(board) is not None


def lichess_yolu(dosya):
    """oyun.pgn -> oyun_lichess.pgn (canli yayina giden, Lichess'in kabul edecegi kayit)."""
    return os.path.splitext(dosya)[0] + "_lichess.pgn"


def pgn_yaz(board, dosya, beyaz_adi, siyah_adi):
    metin = pgn_metni(board, beyaz_adi, siyah_adi)
    with open(dosya, "w", encoding="utf-8") as f:
        print(metin, file=f)
    try:
        with open(lichess_yolu(dosya), "w", encoding="utf-8") as f:
            print(lichess_pgn_metni(board, beyaz_adi, siyah_adi), file=f)
    except Exception as e:   # yayin dosyasi asla kaydi durdurmasin
        print(f"Lichess PGN yazilamadi: {e}")
    if OYUN_KOPYASI and dosya == ANA_PGN and (board.move_stack or BOLUMLER):
        os.makedirs(os.path.dirname(OYUN_KOPYASI) or ".", exist_ok=True)
        with open(OYUN_KOPYASI, "w", encoding="utf-8") as f:
            for b in BOLUMLER:
                print(b["pgn"] + "\n", file=f)
            print(metin, file=f)


def oyun_kimligi(kok):
    """Lichess GameId: oyun + baslangic konumu. HER gonderimde bulunmali: Lichess, bolumde ya da gelen
    oyunda GameId yoksa oyunlari adlara gore eslestirir ve FEN'den baslayan hamleleri normal dizilisten
    baslayan eski bolume ekler (sah yerinde kale, "Illegal move: e1e7")."""
    import zlib
    return f"k{zlib.crc32(f'{OYUN_KOPYASI} {kok.fen()}'.encode()):08x}"


def lichess_pgn_metni(board, beyaz_adi, siyah_adi):
    """Canli yayin icin PGN. Lichess kural disi ve bos ("--", sira disi) hamleleri kabul etmez.
    Kayitta boyle bir hamle varsa yayin, ondan sonraki ilk gecerli konumdan (FEN) baslatilir ve
    onceki hamleler yorum olarak yazilir: izleyici tahtadaki gercek konumu gorur, oyun surer."""
    st = board.move_stack
    kok = board.root()
    b = kok.copy()
    son_kotu, ilk_kotu = -1, -1
    for i, m in enumerate(st):
        if m == chess.Move.null() or not b.is_legal(m):
            son_kotu = i
            if ilk_kotu < 0:
                ilk_kotu = i
        b.push(m)
    if son_kotu < 0:
        # Konum elle duzeltilince kok degisir: kimlik de degisir, Lichess'te yeni bolum acilir
        metin = f'[GameId "{oyun_kimligi(kok)}"]\n' + pgn_metni(board, beyaz_adi, siyah_adi)
        return metin
    # ilk kotu hamleden sonraki ilk gecerli konum (sah cekili birakilmis konum Lichess'te gecersiz)
    p = kok.copy()
    for m in st[:son_kotu + 1]:
        p.push(m)
    k = son_kotu + 1
    while not p.is_valid() and k < len(st):
        p.push(st[k])
        k += 1
    bitis = len(st)
    if not p.is_valid():   # tahta su an gecersiz konumda: duzelene kadar ilk kotu hamleye kadarki kisim gider
        p, k, bitis = kok.copy(), 0, ilk_kotu
    baslangic = chess.Board(p.fen())
    oyun = chess.pgn.Game()
    if k > 0 or baslangic.fen() != chess.STARTING_FEN:
        oyun.setup(baslangic)
    # Lichess, hamle iceren bolumde baslangic FEN'i degisince kok konumu yenilemez: farkli
    # GameId ile yeni bolum acilir (oyun her FEN'den devamda ayri bolum olarak gorunur)
    oyun.headers["GameId"] = oyun_kimligi(baslangic)
    dugum = oyun
    for j in range(k, bitis):
        dugum = dugum.add_variation(st[j])
        kayit = SAATLER.get(j + 1)
        if kayit is not None and kayit[0] == st[j].uci():
            dugum.set_clock(kayit[1])
    # onceki hamleler yorum olarak
    b2, parcalar = kok.copy(), []
    for i, m in enumerate(st[:k]):
        no = b2.fullmove_number
        san = guvenli_san(b2, m)
        if i in (ilk_kotu, son_kotu) or m == chess.Move.null() or not b2.is_legal(m):
            san += " (kural/sira disi)"
        parcalar.append(f"{no}. {san}" if b2.turn == chess.WHITE else (f"{no}... {san}" if i == 0 else san))
        b2.push(m)
    aciklama = ("Onceki hamleler: " + " ".join(parcalar)) if parcalar else \
        "Tahtada kural disi durum var; duzelince yayin devam edecek"
    if hasattr(oyun, "comments"):
        oyun.comments = [aciklama]
    else:
        oyun.comment = aciklama
    basliklari_yaz(oyun, board, beyaz_adi, siyah_adi)
    return str(oyun)


def pgn_metni(board, beyaz_adi, siyah_adi):
    oyun = chess.pgn.Game.from_board(board)
    if True:
        ilk = len(board.move_stack) - sum(1 for _ in oyun.mainline())
        for i, dugum in enumerate(oyun.mainline(), start=ilk + 1):
            yorum = YORUMLAR.get(i)
            notlar = []
            if yorum is not None and yorum[0] == dugum.move.uci():
                notlar.append(yorum[1])
            b = dugum.board()
            if b.is_repetition(3):
                notlar.append("3 kez ayni konum: beraberlik istenebilir")
            elif b.halfmove_clock == 100:
                notlar.append("50 hamle kurali: beraberlik istenebilir")
            if notlar:
                if hasattr(dugum, "comments"):     # python-chess 2.x
                    dugum.comments = ["; ".join(notlar)]
                else:                              # python-chess 1.x
                    dugum.comment = "; ".join(notlar)
            kayit = SAATLER.get(i)
            if kayit is not None and kayit[0] == dugum.move.uci():
                dugum.set_clock(kayit[1])
    basliklari_yaz(oyun, board, beyaz_adi, siyah_adi)
    if BOLUMLER:
        oyun.headers["Annotator"] = f"Konum {len(BOLUMLER)} kez elle duzeltildi: " + \
            ", ".join(b["duzeltme"] for b in BOLUMLER)
    return str(oyun)


# ---------------------------------------------------------------- ekran

def oyun_sonu_metni(board):
    """Oyun bittiyse ekranda gosterilecek iki satir, bitmediyse None."""
    sonuc = oyun_sonucu(board)
    if sonuc is None:
        return None
    kazanan = {chess.WHITE: "Beyaz kazandi", chess.BLACK: "Siyah kazandi", None: "Berabere"}[sonuc.winner]
    sebep = {chess.Termination.CHECKMATE: "MAT!", chess.Termination.STALEMATE: "PAT!",
             chess.Termination.INSUFFICIENT_MATERIAL: "Yetersiz tas",
             chess.Termination.FIVEFOLD_REPETITION: "5 kez ayni konum",
             chess.Termination.THREEFOLD_REPETITION: "3 KEZ AYNI KONUM",
             chess.Termination.FIFTY_MOVES: "50 hamle kurali",
             chess.Termination.SEVENTYFIVE_MOVES: "75 hamle kurali"}.get(sonuc.termination, "Oyun bitti")
    return sebep, f"OYUN BITTI  {sonuc.result()}  {kazanan}"


def _sar(metin, genislik, olcek, kalin):
    """Metni pano genisligine sigacak satirlara boler."""
    satirlar, satir = [], ""
    for kelime in metin.split():
        aday = (satir + " " + kelime).strip()
        if cv2.getTextSize(aday, cv2.FONT_HERSHEY_DUPLEX, olcek, kalin)[0][0] > genislik and satir:
            satirlar.append(satir)
            satir = kelime
        else:
            satir = aday
    if satir:
        satirlar.append(satir)
    return satirlar


def pano(g, baslik, aciklamalar, renk):
    """Tahtanin ortasinda buyuk, yari saydam uyari panosu."""
    satirlar = []
    for a in aciklamalar:
        satirlar += _sar(a, TAHTA - 80, 0.8, 2)
    satirlar = satirlar[:4]
    yukseklik = 110 + 36 * len(satirlar)
    y0 = TAHTA // 2 - yukseklik // 2
    ust = g.copy()
    cv2.rectangle(ust, (20, y0), (TAHTA - 20, y0 + yukseklik), renk, -1)
    g = cv2.addWeighted(ust, 0.85, g, 0.15, 0)
    cv2.rectangle(g, (20, y0), (TAHTA - 20, y0 + yukseklik), (255, 255, 255), 3)
    olcek = 2.6
    while cv2.getTextSize(baslik, cv2.FONT_HERSHEY_DUPLEX, olcek, 5)[0][0] > TAHTA - 70 and olcek > 1.0:
        olcek -= 0.1
    w = cv2.getTextSize(baslik, cv2.FONT_HERSHEY_DUPLEX, olcek, 5)[0][0]
    cv2.putText(g, baslik, ((TAHTA - w) // 2, y0 + 80), cv2.FONT_HERSHEY_DUPLEX, olcek, (255, 255, 255), 5)
    for i, satir in enumerate(satirlar):
        w = cv2.getTextSize(satir, cv2.FONT_HERSHEY_DUPLEX, 0.8, 2)[0][0]
        cv2.putText(g, satir, ((TAHTA - w) // 2, y0 + 125 + 36 * i), cv2.FONT_HERSHEY_DUPLEX, 0.8,
                    (255, 255, 255), 2)
    return g


def buyuk_uyari(mesaj):
    """Oyuncunun hemen gormesi gereken durumlar icin (baslik, aciklama satirlari, renk) ya da None."""
    mesaj = mesaj.split("  | Fazladan cisim")[0]
    for anahtar, baslik, renk in (("KURAL DISI HAMLE:", "KURAL DISI!", (0, 0, 200)),
                                  ("SIRA DISI HAMLE:", "SIRA DISI!", (0, 90, 220)),
                                  ("DIKKAT:", "DIKKAT!", (0, 140, 200))):
        if anahtar in mesaj:
            return baslik, [mesaj.split(anahtar, 1)[1].strip()], renk
    if "TERFI:" in mesaj:
        hamle = mesaj.split("Kaydedildi:", 1)[1].split("TERFI:")[0].strip() if "Kaydedildi:" in mesaj else ""
        return "TERFI", [f"{hamle} vezir yazildi.", "Baska tas ise: K = kale   F = fil   A = at"], (150, 60, 0)
    return None


def beyaz_tarafi(koseler, harita):
    """Ham goruntude beyazin 1. sirasinin ortasi (saat gostergelerini eslestirmek icin)."""
    if koseler is None:
        return None
    noktalar = [(c * KARE + KARE / 2, r * KARE + KARE / 2) for (r, c), sq in harita.items()
                if chess.square_rank(sq) == 0]
    hedef = np.array([[0, 0], [TAHTA, 0], [TAHTA, TAHTA], [0, TAHTA]], dtype=np.float32)
    ters = cv2.getPerspectiveTransform(hedef, np.array(koseler, dtype=np.float32))
    p = cv2.perspectiveTransform(np.array([noktalar], np.float32), ters)[0].mean(0)
    return float(p[0]), float(p[1])


_yon_onbellek = {}


def dijital_yonu(harita, cevrik=False):
    """Kamera goruntusunu dijital tahtayla ayni dizilise getiren donus: (aynala, 90 derece donus sayisi).
    Dijital tahtada beyaz altta, a1 sol alttadir; cevrik=True ise siyah altta."""
    anahtar = (harita[(0, 0)], harita[(0, 7)], cevrik)
    if anahtar not in _yon_onbellek:
        kamera = np.array([[harita[(r, c)] for c in range(8)] for r in range(8)])
        hedef = np.array([[chess.square(c, 7 - r) for c in range(8)] for r in range(8)])
        if cevrik:
            hedef = hedef[::-1, ::-1]
        _yon_onbellek[anahtar] = next((ay, k) for ay in (False, True) for k in range(4)
                                      if (np.rot90(kamera[:, ::-1] if ay else kamera, k) == hedef).all())
    return _yon_onbellek[anahtar]


def ciz(tahta, lp_ekran, harita, board, mesaj, son_hamleler, saat_metni=None, panel_mesaj=None, cevrik=False):
    if lp_ekran is None:      # tahta daha ogrenilmedi: beyazin yeri bilinmiyor, kameranin gordugu gibi
        g = tahta.copy()
    else:
        aynala, donus = dijital_yonu(harita, cevrik)
        g = np.rot90(tahta[:, ::-1] if aynala else tahta, donus).copy()
        harita = {(r, c): chess.square(7 - c, r) if cevrik else chess.square(c, 7 - r)
                  for r in range(8) for c in range(8)}
    for (r, c), sq in harita.items():
        cx, cy = c * KARE + KARE // 2, r * KARE + KARE // 2
        if lp_ekran is not None:
            sinif = int(np.argmax(lp_ekran[sq]))
            beklenen = KareSiniflandirici.beklenen(board, sq)
            renk = (0, 200, 0) if sinif == beklenen else (0, 0, 255)
            if sinif == BEYAZ:
                cv2.circle(g, (cx, cy), 9, (255, 255, 255), -1)
                cv2.circle(g, (cx, cy), 9, renk, 2)
            elif sinif == SIYAH:
                cv2.circle(g, (cx, cy), 9, (0, 0, 0), -1)
                cv2.circle(g, (cx, cy), 9, renk, 2)
            elif beklenen != BOS:
                cv2.circle(g, (cx, cy), 9, renk, 2)
        cv2.putText(g, chess.square_name(sq), (c * KARE + 3, r * KARE + 14),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 160, 255), 1)
    bitti = oyun_sonu_metni(board)
    if bitti is not None:
        g = pano(g, bitti[0], [bitti[1]], (0, 0, 170))
    else:
        uyari = buyuk_uyari(panel_mesaj if panel_mesaj is not None else mesaj)
        if uyari is not None:
            g = pano(g, *uyari)
        else:
            bilgi = kural_bilgisi(board)
            if bilgi is not None:   # ust kenarda sari serit
                cv2.rectangle(g, (0, 0), (TAHTA, 34), (0, 190, 255), -1)
                cv2.putText(g, bilgi[:78], (8, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    alt = np.full((90 if saat_metni is None else 125, TAHTA, 3), 30, np.uint8)
    cv2.putText(alt, mesaj[:80], (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)
    cv2.putText(alt, son_hamleler[-80:], (10, 65), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 255), 1)
    if saat_metni is not None:
        saat_metni = saat_metni.translate(str.maketrans("ıİşŞğĞüÜöÖçÇ", "iIsSgGuUoOcC"))
        cv2.putText(alt, saat_metni, (10, 108), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (120, 255, 120), 2)
    return np.vstack([g, alt])


# ---------------------------------------------------------------- ana dongu

class _Tahta:
    """Bir kamera karesinin duzlestirilmis tahtasi; ilk istendiginde hesaplanir, sonra saklanir."""

    def __init__(self, kare, koseler=None, hazir=None):
        self.kare, self.koseler, self.hazir = kare, koseler, hazir

    def al(self):
        if self.hazir is None:
            self.hazir = duzlestir(self.kare, self.koseler)
        return self.hazir

    def kucuk(self):
        return kucuk_gri(self.kare, self.koseler) if self.hazir is None else kucuk_gri(self.hazir)


# Durgunluk (sn) ve hamleyi yazmadan once ikinci bakisa kadar gecen sure (sn). Kare hizi artinca kisalmaz:
# cok erken bakilirsa elde duran tas hamle sanilir. Yavas telefonda alt sinir 2 ve 1 karedir.
BEKLE_DURGUN, BEKLE_ONAY = 0.3, 0.2
BOLGE_FARKI = 9.0    # kucuk goruntude bir karenin ortalama farki bundan buyukse o karede bir sey oldu


def main(argv=None, arayuz=None):
    """argv: komut satiri secenekleri (None = sys.argv).
    arayuz: program ekrani (arayuz.py) - verilirse pencere ve klavye yerine onunla konusulur:
      arayuz.komut_al() -> None ya da (tur, veri); tur: "tus" (b,u,v,k,f,a,q), "hamle" (SAN metni),
                           "fen" ((fen, sira)) ; arayuz.goster(goruntu, durum) her karede cagrilir;
      arayuz.calisiyor False olunca dongu biter."""
    p = argparse.ArgumentParser(description="Kamerayla hamle kaydi")
    p.add_argument("--kamera", default="oto",
                   help="oto (kendisi bulur), USB kamera numarasi, telefon kamerasi adresi ya da IP")
    p.add_argument("--video", help="kamera yerine video dosyasi")
    p.add_argument("--kalibrasyon", default="kalibrasyon.json")
    p.add_argument("--beyaz", default="oto", choices=["oto", "sol", "sag", "alt", "ust"],
                   help="beyaz taslar ekranda hangi tarafta (varsayilan: oto = 'b' tusunda kendisi bulur)")
    p.add_argument("--ayna", action="store_true", help="goruntu aynalanmissa")
    p.add_argument("--fen", default=chess.STARTING_FEN,
                   help="baslangic konumu (varsayilan: normal dizilis). Lichess tahta duzenleyicisinden "
                        "kopyalanan FEN ya da yalniz tas dizilisi olabilir")
    p.add_argument("--sira", choices=["beyaz", "siyah"], help="--fen yalniz tas dizilisiyse sira kimde")
    p.add_argument("--devam", metavar="PGN", help="onceki oyunun PGN dosyasindan kaldigi yerden devam et")
    p.add_argument("--pgn", default="oyun.pgn")
    p.add_argument("--beyaz-adi", default="Beyaz")
    p.add_argument("--etkinlik", default="", help="turnuva/etkinlik adi (PGN Event)")
    p.add_argument("--tur", default="", help="tur no (PGN Round)")
    p.add_argument("--masa", default="", help="masa no (PGN Board)")
    p.add_argument("--yer", default="", help="yer (PGN Site)")
    p.add_argument("--siyah-adi", default="Siyah")
    p.add_argument("--hemen", action="store_true", help="'b' tusunu beklemeden ilk durgun goruntuden ogren")
    p.add_argument("--ekransiz", action="store_true", help="pencere acmadan calis (test icin)")
    p.add_argument("--kaydet", action="store_true",
                   help="duzlestirilmis tahta goruntusunu tahta_kaydi.mp4 dosyasina kaydet (hata ayiklama icin)")
    p.add_argument("--duz", action="store_true", help="video zaten duzlestirilmis (tahta_kaydi.mp4 tekrar oynatma)")
    p.add_argument("--durgun", type=int, default=6, help="hamle aramadan once kac kare durgun beklensin")
    p.add_argument("--tekrar", type=int, default=20, help="tahta durgunken kac karede bir yeniden bakilsin")
    p.add_argument("--onay", type=int, default=3, help="ayni hamlenin tekrar gorulmesi icin beklenecek ek kare")
    p.add_argument("--tasma", default="temizle", choices=["temizle", "kapali"],
                   help="kamera acisiyla yan kareye tasan tas kisimlarini yok say (varsayilan: temizle)")
    p.add_argument("--saat", default="oto", choices=["oto", "sanal", "yok"],
                   help="oto: satranc saatini goruntuden oku; sanal: saati okumadan, hamlelerle isleyen saat")
    p.add_argument("--sure", default="10", help="sanal saat: oyuncu basina sure (10 = dakika, 4:30, 1:30:00)")
    p.add_argument("--ekleme", type=int, default=0, help="sanal saat: hamle basina eklenen saniye")
    a = p.parse_args(argv)

    kal = {}
    tahta_bulundu = True    # kalibrasyon varsa ya da goruntu zaten duz ise
    arama = {"is": None, "sonuc": None, "kare": -100, "kontrol": 0}   # arka planda tahta arama

    def arka_planda_ara(goruntu):
        bulunan, _ = tahtayi_bul(goruntu)
        if bulunan is not None:
            arama["sonuc"] = bulunan
    if a.duz:
        koseler = None
    elif os.path.exists(a.kalibrasyon):
        with open(a.kalibrasyon, encoding="utf-8") as f:
            kal = json.load(f)
        koseler = kal["tahta"]
    else:
        koseler = "goruntu"   # kalibrasyon yok: tahtanin kadraji doldurdugu varsayilir, 'b' tusunda duzeltilir
        print("kalibrasyon.json yok: tahta otomatik bulunacak ('b' tusu).")

    # Kamera katmani (kamera.py): Windows'ta telefon / USB kamera, Android'de telefonun kendi kamerasi.
    cap, kamera_adi = kamera_modulu.ac(a.video if a.video else a.kamera)
    if cap is None:
        print(f"Kamera acilamadi: {kamera_adi}")
        return
    if not a.video:
        print(f"Kamera: {kamera_adi}")

    harita = kare_haritasi("sol" if a.beyaz == "oto" else a.beyaz, a.ayna)
    try:
        if a.devam:
            board, basliklar = pgn_oku(a.devam)
            if a.beyaz_adi == "Beyaz":
                a.beyaz_adi = basliklar.get("White", "Beyaz")
            if a.siyah_adi == "Siyah":
                a.siyah_adi = basliklar.get("Black", "Siyah")
            print(f"{a.devam} yuklendi: {len(board.move_stack)} yarim hamle, sira "
                  f"{'beyazda' if board.turn else 'siyahta'}. Taslari bu konuma dizip 'b' tusuna basin.")
        else:
            board = fen_duzelt(a.fen, a.sira)
    except (ValueError, OSError) as hata:
        print(f"Baslangic konumu okunamadi: {hata}")
        return
    baslangic = board.root()    # hamle listesini yazmak icin ilk konum
    SAATLER.clear()
    BOLUMLER.clear()
    YORUMLAR.clear()
    saatci = None
    try:
        sanal = saat_modulu.SanalSaat(saat_modulu.sure_coz(a.sure), max(0, a.ekleme))
    except ValueError as hata:
        print(f"Sanal saat suresi okunamadi ({hata}), 10 dakika kullaniliyor.")
        sanal = saat_modulu.SanalSaat(600, max(0, a.ekleme))
    son_hareket = None      # tahtada son hareketin gorundugu an: hamle kaydi biraz sonra gelir, saat bu ana gore gecer

    def saat_okuyucu_kur():
        """Kameradan saat okuma (--saat oto)."""
        alan = None
        if kal.get("saat"):      # kamera_test.py 'k' ile isaretlenen saat ekrani
            (x1, y1), (x2, y2) = kal["saat"]
            alan = (int(min(x1, x2)), int(min(y1, y2)), int(max(x1, x2)), int(max(y1, y2)))
        bolge = tuple(kal["saat_ekrani"]) if kal.get("saat_ekrani") else None
        okuyucu = saat_modulu.SaatOkuyucu(bolge=bolge, alan=alan)
        okuyucu.arka_plan = not a.video     # canli kamerada ekran aramasi hamle takibini bekletmesin
        return okuyucu

    if not a.duz and a.saat == "oto":
        saatci = saat_okuyucu_kur()
    saat_bolge_kayitli = saatci.bolge if saatci else None
    sinif = KareSiniflandirici()
    bos_tahta = BosTahta()
    basladi = False
    onceki_kucuk, durgun_sayac, kontrol_edildi = None, 0, False
    son_kontrol_kucuk, tahta_ayni = None, False   # son bakistaki goruntu; o bakista her sey uyuyor muydu
    mesaj = ("Tahta bilinen konumdayken 'b' tusuna basin." if board.board_fen() == chess.STARTING_BOARD_FEN
             and not board.move_stack else
             "Taslari bu konuma dizin, 'b' ile baslayin ('p': baska konum gir).")
    lp_son = None
    son_kareler = []        # durgun goruntunun ortalamasi icin son 3 kare
    ref_tahta = None        # son kaydedilen konumdaki tahta goruntusu
    ref_yigini = []         # geri alma icin onceki referanslar
    uyumsuz_sayac = 0
    bekleyen = None         # onay bekleyen hamle
    yenile_sayac = 0        # referans yenileme sayaci
    son_kontrol_kare = 0
    sira_disi_bekleniyor = False
    anomali_sayac = {}      # kare -> ust uste kac kontrolde uyumsuz kaldi
    geri_alma_sayac = 0     # son hamlenin tahtada geri alindigi kac kontrolde goruldu
    yeni_oyun_sayac = 0     # tahta kac kontroldur baslangic dizilisinde
    terfi_bekleyen = None   # onay bekleyen terfi duzeltmesi
    rok_bekleyen = None     # onay bekleyen rok duzeltmesi (rok iki parca halinde goruldu)
    taze_ref = False        # yeni oyundan sonra referans goruntu ilk firsatta yenilenecek
    dolu_sayac = {}         # tasi olan ama uzun suredir baska turlu gorunen kareler
    senkron_bekleyen = None # onay bekleyen otomatik duzeltme
    kayitci = None
    ham_kayitci, ham_boyut = None, None
    global OYUN_KOPYASI, ANA_PGN, SONUC_ELLE
    ANA_PGN = a.pgn
    TURNUVA.update({"etkinlik": a.etkinlik, "tur": a.tur, "masa": a.masa, "yer": a.yer})
    kayit_adi = None
    mac_videosu = None      # kayit.VideoKayit: program ekranindan elle acilip kapatilan mac videosu

    def yeni_kayit():
        """Yeni oyun: video ve PGN yeni, tarih-saat adli dosyalara yazilir (oncekinin uzerine yazilmaz)."""
        nonlocal kayitci, ham_kayitci, kayit_adi
        global OYUN_KOPYASI
        for yazici in (kayitci, ham_kayitci):
            if yazici is not None:
                yazici.release()
        if kayitci is not None:
            print(f"Video kaydedildi: {kayit_adi}_tahta.mp4 / _ham.mp4")
        kayitci = ham_kayitci = None
        kayit_adi = os.path.join(OYUNLAR_KLASORU, time.strftime("%Y-%m-%d_%H-%M-%S"))
        OYUN_KOPYASI = kayit_adi + "_oyun.pgn"
        global SONUC_ELLE
        SONUC_ELLE = None
        sanal.sifirla()

    yeni_kayit()
    if a.devam:      # onceki oyundan devam: sureler son hamlelerdeki [%clk] degerlerinden
        kalan = pgn_sureleri(a.devam)
        sanal.sifirla(kalan[chess.WHITE], kalan[chess.BLACK])
    gunluk = open("gunluk.txt", "a", encoding="utf-8")
    gunluk.write(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} basladi, FEN {board.fen()}"
                 + (f" ({a.devam} devami, {len(board.move_stack)} yarim hamle)" if a.devam else "") + "\n")

    def ref_ayarla(goruntu):
        nonlocal ref_tahta
        ref_tahta = goruntu.copy()
        bos_tahta.guncelle(goruntu, board, harita)

    if not a.video and not isinstance(cap, kamera_modulu.AndroidKamera):
        cap = SonKareOkuyucu(cap)   # canli kamera: hep en yeni kare, gecikme birikmez

    kare_no = -1
    hamle_metni, metin_uzunluk = "", 0
    san_listesi = []
    kalici_uyari = None     # (mesaj, bitis zamani): buyuk uyari en az UYARI_SURESI sn gorunur
    duraklat = False        # arayuzden: hamle takibi duraklatildi (kamera/saat calismaya devam eder)
    anomali_aday = None     # ilk kez gorulen kural/sira disi uyari (ikinci kontrolde ayniysa kayda islenir)
    # Hiz: canli kamerada (ozellikle yavas telefonda) kare sayisina bagli esikler saniyeye gore kisalir,
    # cizim ve saat okuma her karede degil belli araliklarla yapilir. Video tekrarinda her sey eskisi gibi.
    canli = not a.video
    hiz = {"fps": 30.0, "son": None, "olcum_bas": time.time(), "olcum_kare": 0,
           "sure": {}, "cizim_son": 0.0, "cizim_anahtar": None, "saat_son": 0.0, "resim_son": 0.0}
    # arayuz istege bagli: goruntu_araligi (kamera resmi en sik kac sn'de bir cizilsin),
    # durum_araligi (durum bilgisi, degisiklik yokken kac sn'de bir). Windows ekraninda ikisi de 0.
    goruntu_araligi = getattr(arayuz, "goruntu_araligi", 0.0) if arayuz is not None else 0.0
    durum_araligi = getattr(arayuz, "durum_araligi", 0.0) if arayuz is not None else 0.0

    denetim = uyari_modulu.TahtaDenetimi()   # oyun sirasinda telefon kaydi mi, tahta kayboldu mu

    def terfi_uygula(tr, goruntu):
        """terfi_ara sonucu iki kontrolde ayni: terfi tasini duzelt, hamleyi kaydet. Doner: mesaj."""
        nonlocal board
        tur, m = tr
        board = terfi_degistir(board, tur)
        isaretleri_yenile(board)
        ref_yigini.append(ref_tahta)
        yazi = board.san(m)
        board.push(m)
        ref_ayarla(goruntu)
        pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
        ozet = f"Terfi {TERFI_ADI[tur]} olarak duzeltildi, kaydedildi: {yazi}"
        print(ozet)
        gunluk.write(f"  {ozet}\n")
        return ozet

    def olc(ad, bas):
        hiz["sure"][ad] = hiz["sure"].get(ad, 0.0) + time.time() - bas

    while True:
        _t = time.time()
        ok, kare = cap.read()
        olc("oku", _t)
        kare_no += 1
        if canli and ok:
            simdi_t = time.time()
            if hiz["son"] is not None:
                ara = max(simdi_t - hiz["son"], 1e-3)
                hiz["fps"] = 0.8 * hiz["fps"] + 0.2 * min(60.0, 1.0 / ara)
            hiz["son"] = simdi_t
            hiz["olcum_kare"] += 1
            if simdi_t - hiz["olcum_bas"] >= 30:
                gecen = simdi_t - hiz["olcum_bas"]
                ayrinti = " ".join(f"{k} {1000 * v / hiz['olcum_kare']:.0f}ms" for k, v in sorted(hiz["sure"].items()))
                gunluk.write(f"  HIZ: {hiz['olcum_kare'] / gecen:.1f} kare/sn ({ayrinti}) [kare {kare_no}]\n")
                hiz["olcum_bas"], hiz["olcum_kare"], hiz["sure"] = simdi_t, 0, {}
        if canli:
            fps = hiz["fps"]
            # 30 kare/sn'de varsayilanlar (6, 3, 20 kare) ayni kalir; 5 kare/sn'de 2, 1, 4 kare olur
            DURGUN = max(2, min(a.durgun, round(fps * BEKLE_DURGUN)))
            ONAY = max(1, min(a.onay, round(fps * BEKLE_ONAY)))
            TEKRAR = max(4, min(a.tekrar, round(fps * 0.67)))
        else:
            DURGUN, ONAY, TEKRAR = a.durgun, a.onay, a.tekrar
        if not ok:
            if a.video or (arayuz is not None and not arayuz.calisiyor):
                break   # video bitti ya da ekran durdurdu (kamera kare vermiyorken de)
            time.sleep(0.2)
            continue
        if isinstance(koseler, str):
            # Kalibrasyon yok: tahta arka planda goruntunun her yerinde aranir (tak-calistir).
            # Bulunana kadar ortadaki kare yer tutucudur; ekranda ham goruntu gosterilir.
            koseler = merkez_kare(*kare.shape[:2])
            tahta_bulundu = False
            mesaj = "Tahta araniyor: telefonu tahtanin ustune tutun, tahtanin tamami gorunsun."
        if tahta_bulundu and not basladi and not a.duz and koseler is not None and kare_no - arama["kontrol"] >= 15:
            # Oyun baslamadan once telefon oynatildiysa (ya da eski kalibrasyon artik tutmuyorsa) tahta yeniden aranir
            arama["kontrol"] = kare_no
            if dama_puani(cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY), koseler) < 20:
                tahta_bulundu, arama["kare"] = False, -100
                mesaj = "Tahta kaydi: yeniden araniyor. Telefonu sabit tutun, tahtanin tamami gorunsun."
                gunluk.write(f"  tahta yerinde degil, yeniden araniyor [kare {kare_no}]\n")
        if not tahta_bulundu and not basladi:
            if arama["sonuc"] is not None:
                koseler, tahta_bulundu = arama["sonuc"], True
                arama["sonuc"] = None
                mesaj = "Tahta bulundu. Taslar dizili ve el kadrajda degilken 'b' tusuna basin."
                gunluk.write(f"  tahta arka planda bulundu [kare {kare_no}]\n")
            elif (arama["is"] is None or not arama["is"].is_alive()) and kare_no - arama["kare"] >= 10:
                arama["kare"] = kare_no
                arama["is"] = threading.Thread(target=arka_planda_ara, args=(kare.copy(),), daemon=True)
                arama["is"].start()
        ham_kare = kare
        # Buyuk tahta goruntusu yalniz gerektiginde (tahtaya bakilirken, resim cizilirken) duzlestirilir
        if koseler is None:
            tahta, kaynak = kare, _Tahta(kare, hazir=kare)
        elif tahta_bulundu:
            tahta, kaynak = None, _Tahta(kare, koseler)
        else:
            tahta = sigdir(kare)   # tahta bulunana kadar: goruntu bozulmadan, kare icine sigdirilmis
            kaynak = _Tahta(kare, hazir=tahta)

        def tahta_al():
            _t0 = time.time()
            sonuc_ = kaynak.al()
            olc("duzlestir", _t0)
            return sonuc_
        if a.kaydet:
            tahta = tahta_al()
            if kayitci is None:
                os.makedirs(OYUNLAR_KLASORU, exist_ok=True)
                kayitci = cv2.VideoWriter(kayit_adi + "_tahta.mp4", cv2.VideoWriter_fourcc(*"mp4v"), 15, (TAHTA, TAHTA))
            kayitci.write(tahta)
            # Ham kamera goruntusu de (saat dahil): genislik en fazla 1280
            if ham_kayitci is None:
                h0, w0 = kare.shape[:2]
                olc = min(1.0, 1280 / w0)
                ham_boyut = (int(w0 * olc) // 2 * 2, int(h0 * olc) // 2 * 2)
                ham_kayitci = cv2.VideoWriter(kayit_adi + "_ham.mp4", cv2.VideoWriter_fourcc(*"mp4v"), 15, ham_boyut)
            ham_kayitci.write(cv2.resize(kare, ham_boyut) if kare.shape[1] != ham_boyut[0] else kare)
        if mac_videosu is not None:
            mac_videosu.ekle(kare)
        son_kareler = (son_kareler + [kaynak])[-3:]
        if canli and basladi and tahta_bulundu and koseler is not None and not a.duz and denetim.zamani():
            _onceki = denetim.uyari
            denetim.denetle(dama_puani(cv2.cvtColor(kare, cv2.COLOR_BGR2GRAY), koseler),
                            0 if lp_son is None else len(uyumsuz_kareler(board, lp_son, hepsi=True)))
            if denetim.uyari != _onceki:
                gunluk.write(f"  {time.strftime('%H:%M:%S')} tahta denetimi: {denetim.uyari or 'yeniden normal'}\n")

        # Satranc saati: her birkac karede gostergeleri oku; hamleyi yapanin saati rakip
        # dusunurken durur, o deger o hamlenin [%clk] suresi olarak yazilir.
        # Canli kamerada saat zamana gore okunur (saniyede en fazla ~4 okuma; saat bilgi amacli, hiz oncelikli):
        # yanip sonen iki noktanin takibi kare hizina bagli kalmaz. Video tekrarinda her 3 karede bir.
        if canli and saatci is not None:
            saatci.adim = 1
        saat_zamani = not canli or time.time() - hiz["saat_son"] >= 0.25
        if saatci is not None and koseler is not None and tahta_bulundu and saat_zamani:
            hiz["saat_son"] = _t = time.time()
            saatci.guncelle(ham_kare, koseler,
                            beyaz_tarafi(koseler, harita) if saatci.beyaz_ekran is None else None,
                            (board.turn == chess.WHITE) if basladi else None)
            olc("saat", _t)
            if saatci.bolge is not None and saatci.bolge != saat_bolge_kayitli:
                saat_bolge_kayitli = saatci.bolge
                gunluk.write(f"  saat ekrani: {saatci.bolge}\n")
                if os.path.exists(a.kalibrasyon) or kal:
                    kal["saat_ekrani"] = list(saatci.bolge)
                    with open(a.kalibrasyon, "w", encoding="utf-8") as f:
                        json.dump(kal, f, indent=2)
            if basladi and board.move_stack:
                oynayan_beyaz = board.turn == chess.BLACK
                deger = saatci.renk_degeri(oynayan_beyaz)
                akan = saatci.akan_renk()
                yarim = len(board.move_stack)
                kayit = (board.move_stack[-1].uci(), deger)
                if deger is not None and akan != ("beyaz" if oynayan_beyaz else "siyah") \
                        and SAATLER.get(yarim) != kayit:
                    SAATLER[yarim] = kayit
                    gunluk.write(f"  saat: {yarim}. yarim hamle ({kayit[0]}) "
                                 f"{saatci.renk_metni(oynayan_beyaz)} [kare {kare_no}]\n")
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                # Iki hamle birden kaydedildiyse (or. 6.O-O O-O) ilk hamlenin suresi okunamamistir:
                # o oyuncunun saati simdi yeni calismaya basladi, gosterdigi deger o hamlenin suresidir.
                if yarim >= 2 and SAATLER.get(yarim - 1, (None,))[0] != board.move_stack[-2].uci():
                    d2 = saatci.renk_degeri(not oynayan_beyaz)
                    if d2 is not None:
                        SAATLER[yarim - 1] = (board.move_stack[-2].uci(), d2)

        # durgunluk: kucultulmus gri goruntu bir onceki kareden ne kadar farkli?
        kucuk = kaynak.kucuk()
        if onceki_kucuk is not None and cv2.absdiff(kucuk, onceki_kucuk).mean() < 2.5:
            durgun_sayac += 1
        else:
            durgun_sayac, kontrol_edildi, bekleyen, rok_bekleyen = 0, False, None, None
            son_hareket = time.time() if canli else kare_no / 30
        onceki_kucuk = kucuk

        otomatik_ogren = a.hemen and not basladi and durgun_sayac >= DURGUN and not duraklat

        # Tahta durgun kaldikca belli araliklarla yeniden bak: ilk bakista el/golge yuzunden
        # karar verilemediyse, el cekildikten sonra tahta hareketsiz kalsa bile hamle yakalanir.
        if kontrol_edildi and durgun_sayac >= DURGUN:
            if kare_no - son_kontrol_kare >= TEKRAR * (3 if canli and tahta_ayni else 1):
                kontrol_edildi = False
            elif canli and tahta_ayni and \
                    cv2.resize(cv2.absdiff(kucuk, son_kontrol_kucuk).astype(np.float32), (8, 8),
                               interpolation=cv2.INTER_AREA).max() > BOLGE_FARKI:
                kontrol_edildi = False   # iki kare arasinda bitmis cok hizli hamle: beklemeden bak

        # Oyun bittiyse (mat, pat...) tahta artik izlenmez: taslar toplanirken yanlis hamle yazilmasin.
        # Kayit yanlissa 'u' ile geri alinir ve izleme kaldigi yerden surer.
        if basladi and durgun_sayac >= DURGUN and not kontrol_edildi and not duraklat:
            _tk = time.time()
            son_kontrol_kucuk, tahta_ayni = kucuk, False
            ortalama = kareler_ortalamasi([k.al() for k in son_kareler])   # 3 karenin ortalamasi: gurultu azalir
            duz = golge_duzelt(ortalama, ref_tahta)
            if a.tasma == "temizle":
                duz, _ = bos_tahta.temizle(duz)
            ozl = ozellikler(duz)
            lp_son = sinif.log_olasiliklar(ozl, harita)
            if os.environ.get("TAS_VERI"):   # gelistirme: kararli anlarin kare no + konumu (tas tanima verisi)
                gunluk.write(f"  DURUM {kare_no} {board.board_fen()}\n")
            if os.environ.get("TASMA_OLC"):   # gelistirme olcumu: beklenenden farkli gorunen kareler
                _f = [chess.square_name(q) for q in chess.SQUARES
                      if int(np.argmax(lp_son[q])) != KareSiniflandirici.beklenen(board, q)]
                gunluk.write(f"  OLC {kare_no} {len(_f)} {' '.join(_f)}\n")
            # Taslar baslangic dizilisine geri dizildiyse: yeni oyun (eski oyun arsivlenir)
            if board.board_fen() != chess.STARTING_BOARD_FEN and baslangic_dizilisi_mi(lp_son):
                yeni_oyun_sayac += 1
            else:
                yeni_oyun_sayac = 0
            if yeni_oyun_sayac >= 3:
                arsiv = None
                if board.move_stack:
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)   # bu oyunun kendi dosyasi da yazilir
                    arsiv = OYUN_KOPYASI
                yeni_kayit()
                board = chess.Board()
                baslangic = board.root()
                SAATLER.clear()
                BOLUMLER.clear()
                YORUMLAR.clear()
                ref_yigini, bekleyen, sira_disi_bekleniyor, senkron_bekleyen = [], None, False, None
                uyumsuz_sayac = yenile_sayac = geri_alma_sayac = yeni_oyun_sayac = 0
                YOK_SAYILAN.clear()
                anomali_sayac.clear()
                ref_ayarla(ortalama)
                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                taze_ref = True   # referans el/golge icerebilir: tahta ilk temiz gorundugunde yenile
                mesaj = "YENI OYUN: taslar baslangic dizilisinde, kayit sifirlandi." + \
                        (f" Onceki oyun: {arsiv}" if arsiv else "")
                print("\n" + mesaj)
                gunluk.write(f"  {mesaj}\n")
                kontrol_edildi, son_kontrol_kare = True, kare_no
            elif oyun_bitti(board):
                # Oyun bitti (mat, pat): tahta izlenmez, yalniz yeni oyun dizilisi beklenir.
                kontrol_edildi, son_kontrol_kare = True, kare_no
                if board.move_stack and board.move_stack[-1].promotion:
                    # Oyunu bitiren terfi belki vezir degildi: oyun baska tasla suruyorsa kayit da surer
                    tr = terfi_ara(board, lp_son, kare_degisimleri(ref_tahta, duz, harita))
                    if tr is not None and tr == terfi_bekleyen:
                        mesaj, terfi_bekleyen = terfi_uygula(tr, ortalama), None
                    else:
                        terfi_bekleyen = tr
            else:
                degisim = kare_degisimleri(ref_tahta, duz, harita)
                hamleler, aciklama = en_iyi_hamle(board, lp_son, degisim)
                son_kontrol_kare = kare_no
                # Rok iki parca halinde gorulmus olabilir (or. once Rf1 yazildi). Tek yasal hamle tahtayi
                # aciklamiyorsa bakilir; "iki hamle birden" ya da kural disi aciklamasindan once gelir.
                rok = None
                if (len(hamleler) != 1 or aciklama.startswith(UYARILAR)) and \
                        (hamleler or uyumsuz_kareler(board, lp_son, hepsi=True)):
                    rok = rok_ara(board, lp_son)
                if rok is not None:
                    hamleler, aciklama = [], "tahta karisik (rok?), bekleniyor"
                # Kalici fazladan cisim takibi
                # Fazladan cisim = bos olmasi gereken karede gorulen cisim. Siradaki tarafin yasal bir hamlesinin
                # gidebilecegi kareler sayilmaz: orada gorulen sey yapilmakta olan gercek bir hamle olabilir.
                hedefler = {m.to_square for m in board.legal_moves}
                ham = {chess.parse_square(k) for k in uyumsuz_kareler(board, lp_son, hepsi=True)}
                ham = {sq for sq in ham if board.piece_at(sq) is None and sq not in hedefler
                       and int(np.argmax(lp_son[sq])) != BOS}
                for sq in list(anomali_sayac):
                    if sq not in ham:
                        anomali_sayac.pop(sq)
                        if sq in YOK_SAYILAN:
                            YOK_SAYILAN.discard(sq)
                            gunluk.write(f"  {chess.square_name(sq)} artik normal\n")
                yeni_cisim = False
                # Sira disi hamle ya da geri alma beklenirken o kareler fazladan cisim sayilmaz
                izle = not hamleler and not sira_disi_bekleniyor and not aciklama.startswith(UYARILAR + ("GERI ALMA",))
                if izle and len(ham) <= 4:
                    for sq in ham:
                        anomali_sayac[sq] = anomali_sayac.get(sq, 0) + 1
                        if anomali_sayac[sq] >= 4 and sq not in YOK_SAYILAN and len(YOK_SAYILAN) < 3:
                            YOK_SAYILAN.add(sq)
                            gunluk.write(f"  fazladan cisim yok sayiliyor: {chess.square_name(sq)}\n")
                            yeni_cisim = True
                # Kenarda kesik gorunen tas (or. ust kenardaki sah): tas yerinde ama siniflandirici baska
                # bir sey goruyor. Tahtanin geri kalani tam uyuyorsa ve bu durum uzun suruyorsa, o karenin
                # gorunusunu bu tas olarak yeniden ogren (yalniz o kare icin).
                tum = {chess.parse_square(k) for k in uyumsuz_kareler(board, lp_son, hepsi=True)}
                for sq in list(dolu_sayac):
                    if sq not in tum:
                        dolu_sayac.pop(sq)
                if izle and 0 < len(tum) <= 2:
                    for sq in tum:
                        if board.piece_at(sq) is None or degisim[sq][2] > 0.3:
                            continue   # kare kayittan beri degismis: gercek bir hamle olabilir
                        dolu_sayac[sq] = dolu_sayac.get(sq, 0) + 1
                        if dolu_sayac[sq] >= 6:
                            beklenen = KareSiniflandirici.beklenen(board, sq)
                            sinif.hafiza.setdefault(sq, {})[beklenen] = ozl[next(rc for rc, q in harita.items() if q == sq)].copy()
                            dolu_sayac.pop(sq)
                            gunluk.write(f"  {chess.square_name(sq)} karesi yeniden ogrenildi (kenarda kesik tas?)\n")
                            lp_son = sinif.log_olasiliklar(ozl, harita)
                            yeni_cisim = True
                if yeni_cisim:
                    hamleler, aciklama = en_iyi_hamle(board, lp_son, degisim)
                # Kayit, goruntu ve referans birebir uyusuyor: tahta kimildayana kadar daha seyrek bakilir
                tahta_ayni = aciklama == "degisiklik yok" and not ham and not tum and not taze_ref
                olc("kontrol", _tk)
                imza = tuple(m.uci() for m in hamleler)
                zaman = time.strftime('%H:%M:%S') + (f" [kare {kare_no}]" if a.video else "")

                rok_imza = rok and rok[1].fen()
                if rok is not None and rok_imza != rok_bekleyen:
                    rok_bekleyen, bekleyen = rok_imza, None
                    durgun_sayac = DURGUN - ONAY
                    gunluk.write(f"{zaman} aday: rok ({rok[1].move_stack[rok[0]].uci()})\n")
                elif rok is not None:
                    i_rok, yeni = rok
                    eski_san = hamle_listesi(baslangic, board.move_stack)[0][i_rok]
                    if len(yeni.move_stack) > len(board.move_stack):
                        ref_yigini.append(ref_tahta)
                    board = yeni
                    isaretleri_yenile(board)
                    yeni_san = hamle_listesi(baslangic, board.move_stack)[0]
                    kontrol_edildi, rok_bekleyen, bekleyen, senkron_bekleyen = True, None, None, None
                    anomali_aday, terfi_bekleyen, sira_disi_bekleniyor = None, None, False
                    uyumsuz_sayac = yenile_sayac = geri_alma_sayac = 0
                    YOK_SAYILAN.clear()
                    anomali_sayac.clear()
                    dolu_sayac.clear()
                    ref_ayarla(ortalama)
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                    mesaj = f"Rok duzeltildi: {eski_san} yerine {yeni_san[i_rok]} yazildi."
                    if len(yeni_san) > i_rok + 1:
                        mesaj += f" Son hamle: {yeni_san[-1]}"
                    print(mesaj)
                    gunluk.write(f"{zaman} {mesaj}\n")
                elif hamleler and imza != bekleyen:
                    # Ilk kez goruldu: hemen yazma. Goruntu durgun kalip ayni sonuc tekrar cikarsa yaz.
                    # Bir an hareketsiz kalan el ya da gecici golge boylece elenir.
                    bekleyen = imza
                    durgun_sayac = DURGUN - ONAY
                    gunluk.write(f"{zaman} aday: {' '.join(imza)} ({aciklama})\n")
                else:
                    kontrol_edildi = True
                    bekleyen = None
                    gunluk.write(f"{zaman} kontrol: {aciklama}\n")
                    if hamleler:
                        for m in hamleler:
                            for sq in (m.from_square, m.to_square):
                                YOK_SAYILAN.discard(sq)
                                anomali_sayac.pop(sq, None)
                            san = board.san(m)
                            no = board.fullmove_number
                            yazi = f"{no}. {san}" if board.turn == chess.WHITE else f"{no}... {san}"
                            ref_yigini.append(ref_tahta)
                            board.push(m)
                            print(yazi, f"({aciklama})")
                            gunluk.write(f"  kaydedildi {yazi} ({aciklama})\n")
                            sd = sira_duzelt(board)
                            if sd is not None:
                                for k in [k for k in YORUMLAR if k >= len(board.move_stack) - 1]:
                                    YORUMLAR.pop(k)
                                del ref_yigini[len(board.move_stack):]
                                gunluk.write(f"  sira duzeltildi: {sd[0].uci()} {sd[1].uci()} (hamle gec goruldu)\n")
                        pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                        sira_disi = aciklama.startswith(UYARILAR)
                        if not sira_disi:
                            ref_ayarla(ortalama)   # sira disi hamle tahtadayken referans alinmaz
                        if not sira_disi and not uyumsuz_kareler(board, lp_son):
                            sinif.ogren(ozl, harita, board, oran=0.2)  # isik degisimine uyum (yalniz emin olunca)
                        mesaj = f"Kaydedildi: {yazi}"
                        if any(m.promotion for m in hamleler):
                            mesaj += "  TERFI: vezir yazildi. Baska tassa tus: k=kale f=fil a=at (v=vezir)"
                        if sira_disi:
                            sira_disi_bekleniyor = True
                            mesaj += "   " + aciklama
                        if oyun_bitti(board):
                            bitti = oyun_sonu_metni(board)
                            mesaj = f"{yazi}  {bitti[0]} {bitti[1]}. Kayit durdu (yanlissa 'u')."
                            print("\n" + "=" * 50 + f"\n  {bitti[0]}  {bitti[1]}\n" + "=" * 50)
                            gunluk.write(f"  {bitti[0]} {bitti[1]}\n")
                        uyumsuz_sayac, senkron_bekleyen = 0, None
                        anomali_aday = None
                    else:
                        uyumsuz = uyumsuz_kareler(board, lp_son)
                        uyumsuz_sayac = uyumsuz_sayac + 1 if len(uyumsuz) >= 2 else 0
                        mesaj = aciklama
                        if aciklama.startswith("GERI ALMA"):
                            geri_alma_sayac += 1
                            if geri_alma_sayac >= 2:   # iki kontrolde ayni: kayittan da sil
                                silinen = board.pop()
                                if ref_yigini:
                                    ref_yigini.pop()
                                if board.move_stack and board.move_stack[-1] == chess.Move.null():
                                    board.pop()   # sira disi hamlenin "--" isareti de gider
                                    if ref_yigini:
                                        ref_yigini.pop()
                                for k in [k for k in YORUMLAR if k > len(board.move_stack)]:
                                    YORUMLAR.pop(k)
                                ref_ayarla(ortalama)
                                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                                sira_disi_bekleniyor = False
                                geri_alma_sayac = uyumsuz_sayac = yenile_sayac = 0
                                YOK_SAYILAN.clear()
                                anomali_sayac.clear()
                                mesaj = f"Son hamle geri alindi, kayittan silindi: {silinen.uci()}"
                                print(mesaj)
                                gunluk.write(f"  {mesaj}\n")
                        else:
                            geri_alma_sayac = 0
                        # Biz hakem degiliz: kural/sira disi hamle tahtada nasil gorunuyorsa iki kontrolde
                        # ayni goruldugunde oyle kayda (isaretli) islenir. Oyuncu duzeltirse GERI ALMA ile silinir.
                        # Terfi edilen tas vezir degil miydi? (hamle ancak baska tasla yasal). Kural disi
                        # diye isaretlemeden once bakilir.
                        tr = terfi_ara(board, lp_son, degisim) if uyumsuz and "karisik" not in aciklama else None
                        if aciklama.startswith("degisiklik yok"):
                            anomali_aday = None
                        if tr is not None:
                            anomali_aday = None
                            if not aciklama.startswith("GERI ALMA"):
                                mesaj = f"Terfi tasi {TERFI_ADI[tr[0]]} olabilir, bakiliyor."
                        elif aciklama.startswith(UYARILAR) and ANOMALI.get(aciklama) and not oyun_bitti(board):
                            if anomali_aday != aciklama:
                                anomali_aday = aciklama
                                sira_disi_bekleniyor = True
                            else:
                                tur = "KURAL DISI" if aciklama.startswith("KURAL DISI") else "SIRA DISI"
                                birlesik = ara_kare_birlestir(board, ANOMALI[aciklama])
                                if birlesik is not None:
                                    # tas ara karede durmus, sonra ilerlemis: tek hamle olarak duzeltilir
                                    tur = "DUZELTME"
                                    ozet = f"Hamle duzeltildi: {birlesik.uci()} (tas ara karede durmustu)"
                                else:
                                    for m in ANOMALI[aciklama]:
                                        ref_yigini.append(ref_tahta)
                                        board.push(m)
                                    ozet = aciklama.split(". ")[0]
                                    YORUMLAR[len(board.move_stack)] = (board.move_stack[-1].uci(), ozet)
                                yazi = hamle_listesi(baslangic, board.move_stack)[1].split(" ")[-1]
                                print(f"{yazi} ({tur})")
                                gunluk.write(f"  kaydedildi {yazi} ({tur}: {ozet})\n")
                                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                                ref_ayarla(ortalama)
                                anomali_aday, sira_disi_bekleniyor = None, False
                                uyumsuz_sayac = yenile_sayac = 0
                                YOK_SAYILAN.clear()
                                anomali_sayac.clear()
                                mesaj = (ozet if birlesik is not None else f"{ozet}. Tahtadaki gibi kaydedildi (isaretli); "
                                         f"oyuncu duzeltirse kayit da duzelir.")
                        elif aciklama.startswith("GERI ALMA"):
                            anomali_aday = None
                        elif aciklama.startswith(UYARILAR):
                            sira_disi_bekleniyor = True
                        elif sira_disi_bekleniyor and not uyumsuz:
                            # Sira disi hamle geri alindi, tahta kayitli konumla ayni: devam
                            sira_disi_bekleniyor = False
                            ref_ayarla(ortalama)
                            uyumsuz_sayac = yenile_sayac = 0
                            mesaj = "Sira disi hamle geri alindi, tahta dogru. Devam."
                            gunluk.write("  sira disi hamle geri alindi, devam\n")
                        # Konum siniflandirmaya tam uyuyor ama bazi kareler referanstan farkli:
                        # taslar kimildatilmis ya da isik degismis. Ust uste iki kez boyleyse referansi yenile,
                        # yoksa bu farklar sonraki tum hamleleri engeller.
                        _, aciklanmayan = artik_hata(board, lp_son, degisim,
                                                     {sq: KareSiniflandirici.beklenen(board, sq) for sq in chess.SQUARES})
                        # (cok sayida degisen kare varsa bu kimildatma degil, el/golge olabilir: yenileme)
                        if not uyumsuz and taze_ref and not aciklama.startswith(UYARILAR):
                            ref_ayarla(ortalama)
                            taze_ref, yenile_sayac = False, 0
                            gunluk.write("  referans yenilendi (yeni oyun)\n")
                        elif not uyumsuz and aciklanmayan > 0 and not aciklama.startswith(UYARILAR):
                            # Cok kare degistiyse (isik) daha uzun durgunluk beklenir: el/golge gecisinde yenilenmesin
                            yenile_sayac += 1
                            if yenile_sayac >= (2 if aciklanmayan <= 4 else 4):
                                ref_ayarla(ortalama)
                                yenile_sayac = 0
                                gunluk.write(f"  referans yenilendi ({aciklanmayan} kimildatilmis kare)\n")
                        else:
                            yenile_sayac = 0
                        if tr is not None and tr == terfi_bekleyen:
                            mesaj = terfi_uygula(tr, ortalama)
                            uyumsuz_sayac, terfi_bekleyen, sira_disi_bekleniyor = 0, None, False
                        else:
                            terfi_bekleyen = tr
                        if uyumsuz_sayac >= 2 and "karisik" not in aciklama:
                            # Kayit gercek konumdan kopmus olabilir: geri alip dogru konumu ara
                            sonuc = senkron_ara(board, lp_son)
                            anahtar = None if sonuc is None else (sonuc[0], tuple(m.uci() for m in sonuc[1]))
                            if anahtar is not None and anahtar == senkron_bekleyen:
                                geri, ekle = sonuc
                                silinen = [board.pop().uci() for _ in range(geri)]
                                for m in ekle:
                                    board.push(m)
                                ref_yigini = ref_yigini[:len(board.move_stack)]
                                ref_ayarla(ortalama)
                                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                                mesaj = f"Otomatik duzeltme: {geri} hamle silindi" + (f", {ekle[0].uci()} eklendi" if ekle else "")
                                gunluk.write(f"  otomatik duzeltme: silinen {silinen}, eklenen {[m.uci() for m in ekle]}\n")
                                print(mesaj)
                                uyumsuz_sayac, senkron_bekleyen = 0, None
                            else:
                                senkron_bekleyen = anahtar
                                mesaj = f"Uyumsuz: {' '.join(uyumsuz)}. Yanlis kayit varsa 'u', elle girmek icin 'm'"
                                gunluk.write(f"  uyumsuz kareler: {' '.join(uyumsuz)}\n")

        if not basladi:
            lp_goster = None
        else:
            lp_goster = lp_son
        if board.fen() != metin_uzunluk:   # hamle listesi yalniz degisince yeniden yazilir
            metin_uzunluk = board.fen()
            san_listesi, hamle_metni = hamle_listesi(baslangic, board.move_stack)
            if BOLUMLER:
                hamle_metni = " ".join(f"{b['metin']} {{{b['duzeltme']}}}" for b in BOLUMLER) + " " + hamle_metni
        girdi = None   # arayuzden gelen metin (elle hamle / FEN)
        if a.saat == "sanal" and basladi:
            hamleler_uci = [m.uci() for m in board.move_stack]
            yeni_hamle = sanal.guncelle(hamleler_uci, board.turn == chess.WHITE, time.time() if canli else kare_no / 30,
                hamle_ani=son_hareket, duraklat=duraklat or sonuc_metni(board) != "*",
                kok=(baslangic.fen(), len(BOLUMLER)))
            # kayit sonradan duzeltilince (terfi tasi, rok) hamlenin adi degisir: sure yeni ada yazilir
            if yeni_hamle or any(SAATLER.get(no, (u,))[0] != u for no, u in enumerate(hamleler_uci, start=1)):
                for no, sn in sanal.hamle_sureleri():
                    SAATLER[no] = (hamleler_uci[no - 1], sn)
                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
        elif basladi:
            for no, (u, sn) in list(SAATLER.items()):    # kameradan okunan surelerde de ayni (terfi, rok)
                m = board.move_stack[no - 1] if no <= len(board.move_stack) else None
                if m is not None and m.uci() != u and (m.uci()[:2] == u[:2] or abs(m.from_square - m.to_square) == 2
                                                       and m.from_square in (chess.E1, chess.E8)):
                    SAATLER[no] = (m.uci(), sn)
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
        # ekranda gosterilen saat: sanal ya da kameradan okunan
        gosterge = sanal if a.saat == "sanal" else saatci
        gosterge_var = gosterge is not None and (gosterge is sanal or gosterge.bolge is not None)
        saat_metni = gosterge.metin(a.beyaz_adi, a.siyah_adi) if gosterge is not None else None
        # KURAL DISI / SIRA DISI uyarisi mesaj degisse de en az UYARI_SURESI saniye ekranda kalir
        simdi = time.time()
        if any(k in mesaj for k in ("KURAL DISI HAMLE:", "SIRA DISI HAMLE:")):
            if kalici_uyari is None or kalici_uyari[0] != mesaj or simdi > kalici_uyari[1]:
                kalici_uyari = (mesaj, simdi + UYARI_SURESI)
            panel_mesaj = mesaj
        elif kalici_uyari is not None and simdi <= kalici_uyari[1] and buyuk_uyari(mesaj) is None \
                and not oyun_bitti(board):
            panel_mesaj = kalici_uyari[0]
        else:
            panel_mesaj = None
        # Ekran: yalniz bir sey degistiyse ya da goruntu_araligi gectiyse cizilir (yavas telefonda buyuk kazanc)
        cizim_anahtar = (mesaj, panel_mesaj, board.fen(), duraklat, basladi, len(YOK_SAYILAN),
                         lp_goster is None)
        cizim_zamani = (arayuz is None or cizim_anahtar != hiz["cizim_anahtar"]
                        or time.time() - hiz["cizim_son"] >= durum_araligi)
        if arayuz is not None and cizim_zamani:
            hiz["cizim_son"], hiz["cizim_anahtar"] = time.time(), cizim_anahtar
            _t = time.time()
            fazla = (f"  | Fazladan cisim: {' '.join(chess.square_name(q) for q in sorted(YOK_SAYILAN))}"
                     f" (alinan taslari tahta disina koyun)" if YOK_SAYILAN else "")
            uyari = buyuk_uyari(panel_mesaj or mesaj)
            _bitti = oyun_sonu_metni(board)
            if _bitti is not None:
                uyari = (_bitti[0], [_bitti[1]], None)
            elif uyari is None and kural_bilgisi(board):
                _b = kural_bilgisi(board)
                uyari = (_b.split(":")[0], [_b.split(":", 1)[1].strip()], None)
            if uyari is None and denetim.uyari:
                uyari = ("TAHTA YERINDE DEGIL", [denetim.uyari], None)
            # Kamera resmi (cizim + JPEG) telefonda pahali: yalniz isteniyorsa ve goruntu_araligi gectiyse
            resim_vakti = time.time() - hiz["resim_son"] >= goruntu_araligi
            goruntu_gerekli = getattr(arayuz, "goruntu_gerekli", True) and resim_vakti
            # Bilgisayardaki sayfada "Tahtayi cevir" acikken resmin siyah altta olani da istenir
            cevrik_gerekli = getattr(arayuz, "cevrik_gerekli", False) and resim_vakti
            if goruntu_gerekli or cevrik_gerekli:
                hiz["resim_son"] = time.time()
            _tr = time.time()
            resim = ciz(tahta_al(), lp_goster, harita, board, mesaj + fazla, hamle_metni, saat_metni,
                        panel_mesaj) if goruntu_gerekli else None
            if cevrik_gerekli:
                arayuz.goster_cevrik(ciz(tahta_al(), lp_goster, harita, board, mesaj + fazla, hamle_metni,
                                         saat_metni, panel_mesaj, cevrik=True))
            olc("resim", _tr)
            arayuz.goster(resim, {
                "saat": saat_metni,
                "beyaz_adi": a.beyaz_adi, "siyah_adi": a.siyah_adi,
                "baslangic_fen": BOLUMLER[0]["fen"] if BOLUMLER else baslangic.fen(),
                "san_listesi": sum((b["san"] + ["\u270e " + b["duzeltme"]] for b in BOLUMLER), []) + san_listesi,
                "uci_listesi": sum((b["uci"] + ["@" + b["duzeltme_fen"]] for b in BOLUMLER), [])
                               + [m.uci() for m in board.move_stack],
                "isaretli": isaretli_hepsi(board),
                # kameranin kayittan farkli gordugu kareler (ekranda kirmizi nokta)
                "uyumsuz": [] if lp_goster is None else
                           [sq for sq in harita.values()
                            if int(np.argmax(lp_goster[sq])) != KareSiniflandirici.beklenen(board, sq)],
                "terfi": terfi_bilgisi(board),
                "duraklat": duraklat,
                "kayit": mac_videosu.durum() if mac_videosu is not None else None,
                "tahta_uyari": denetim.uyari,
                "sonuc": (sonuc_metni(board) if sonuc_metni(board) != "*" else None),
                "turnuva": dict(TURNUVA),
                "saat_beyaz": gosterge.renk_metni(True) if gosterge_var else None,
                "saat_siyah": gosterge.renk_metni(False) if gosterge_var else None,
                "saat_akan": gosterge.akan_renk() if gosterge is not None else None,
                "saat_modu": a.saat, "saat_durdu": sanal.durdu,
                "uyari": (uyari[0], uyari[1]) if uyari is not None and uyari[0] != "TERFI" else None,
                "mesaj": mesaj + fazla, "hamleler": hamle_metni, "basladi": basladi,
                "sira": "Beyaz" if board.turn == chess.WHITE else "Siyah",
                "bitti": oyun_sonu_metni(board), "yarim_hamle": len(board.move_stack)})
            olc("ekran", _t)
        if arayuz is not None:
            tus = 255
            komut = arayuz.komut_al()
            if komut is not None:
                tur, veri = komut
                if tur == "tus":
                    tus = ord(veri)
                elif tur == "hamle":
                    tus, girdi = ord("m"), veri
                elif tur == "fen":
                    tus, girdi = ord("p"), veri
                elif tur == "kare":     # None = tum hatali kareler, sayi = tek kare
                    tus, girdi = ord("h"), veri
                elif tur == "duzenle":  # (kare, tas sembolu ya da None=bos): kayittaki konumu elle duzelt
                    tus, girdi = ord("e"), veri
                elif tur == "konum":    # FEN metni: tahtanin tamami elle duzeltildi (birden cok kare, sira)
                    if basladi:
                        tus, girdi = ord("e"), str(veri)
                    else:               # henuz ogrenilmedi: bu konumdan basla
                        tus, girdi = ord("p"), (str(veri), "siyah" if " b" in str(veri) else "beyaz")
                elif tur == "turnuva":  # {"etkinlik", "tur", "masa", "yer"}: oyun sirasinda da degisebilir
                    for k_ in TURNUVA:
                        if isinstance(veri, dict) and k_ in veri:
                            TURNUVA[k_] = str(veri[k_]).strip()[:80]
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                    gunluk.write(f"  turnuva bilgileri: {TURNUVA}\n")
                elif tur == "saat" and isinstance(veri, dict):
                    # {"mod", "sure", "ekleme"}: ayar; {"beyaz", "siyah"}: sureleri duzelt; {"durdu": bool}
                    try:
                        if veri.get("mod") in ("oto", "sanal", "yok") and veri["mod"] != a.saat:
                            a.saat = veri["mod"]
                            saatci = saat_okuyucu_kur() if a.saat == "oto" and not a.duz else None
                            saat_bolge_kayitli = saatci.bolge if saatci else None
                        if "ekleme" in veri:
                            sanal.ekleme = float(max(0, int(veri["ekleme"] or 0)))
                        if "sure" in veri and saat_modulu.sure_coz(veri["sure"]) != sanal.sure:
                            # oyun suruyorsa yeni sure sonraki oyunda gecerli olur, isleyen saat bozulmaz
                            sanal.sure = float(saat_modulu.sure_coz(veri["sure"]))
                            if not sanal.isliyor() and not board.move_stack:
                                sanal.sifirla()
                        if "beyaz" in veri or "siyah" in veri:
                            sureler = {r: saat_modulu.sure_coz(veri[r]) for r in ("beyaz", "siyah") if veri.get(r)}
                            sanal.sabitle(len(board.move_stack), board.turn == chess.WHITE, **sureler)
                        if "durdu" in veri:
                            sanal.durdu = bool(veri["durdu"])
                        gunluk.write(f"  saat komutu {veri}: {sanal.metin()}\n")
                    except ValueError as hata:
                        mesaj = f"Saat ayari okunamadi: {hata}"
                elif tur == "sonuc":    # "1-0" / "0-1" / "1/2-1/2" / "*" (hakem karari, terk, sure...)
                    SONUC_ELLE = veri if veri in ("1-0", "0-1", "1/2-1/2") else None
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                    mesaj = f"Sonuc kaydedildi: {sonuc_metni(board)}"
                    gunluk.write(f"  elle sonuc: {sonuc_metni(board)}\n")
                elif tur == "adlar":    # (beyaz, siyah): oyuncu adlari oyun sirasinda degisti
                    a.beyaz_adi = str(veri[0]).strip() or "Beyaz"
                    a.siyah_adi = str(veri[1]).strip() or "Siyah"
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                    gunluk.write(f"  oyuncu adlari: {a.beyaz_adi} - {a.siyah_adi}\n")
                elif tur == "video":    # cozunurluk ("480"/"720"/"1080") = kaydi baslat, None = durdur
                    if mac_videosu is not None:
                        print(f"Video kaydedildi: {mac_videosu.durdur() or mac_videosu.hata}")
                        mac_videosu = None
                    if veri:
                        import kayit as kayit_modulu    # yalniz Windows programi; telefonda kaydi uygulama yapar
                        mac_videosu = kayit_modulu.VideoKayit(cozunurluk=veri, masa=TURNUVA["masa"],
                                                              beyaz=a.beyaz_adi, siyah=a.siyah_adi)
                        print(f"Video kaydi basladi: {mac_videosu.ad}")
                elif tur == "duraklat":
                    duraklat = bool(veri)
                    kontrol_edildi, bekleyen, anomali_aday = False, None, None
                    mesaj = ("DURAKLATILDI: hamle takibi durdu. Devam edince kayitli konumdan surer."
                             if duraklat else "Devam: hamle takibi kayitli konumdan suruyor.")
                    print(mesaj)
                    gunluk.write(f"  {'duraklatildi' if duraklat else 'devam edildi'}\n")
            if not arayuz.calisiyor:
                tus = ord("q")
            if otomatik_ogren:
                tus = ord("b")
            if a.video:
                time.sleep(0.02)
        elif a.ekransiz:
            tus = ord("b") if otomatik_ogren else 255
        else:
            cv2.imshow("hamle kaydi", ciz(tahta_al(), lp_goster, harita, board,
                                           mesaj + (f"  | Fazladan cisim: {' '.join(chess.square_name(q) for q in sorted(YOK_SAYILAN))} (alinan taslari tahta disina koyun)" if YOK_SAYILAN else ""),
                                           hamle_metni, saat_metni, panel_mesaj))
            tus = cv2.waitKey(1 if not a.video else 30) & 0xFF
            if otomatik_ogren:
                tus = ord("b")
        if tus == ord("q"):
            break
        if tus in (ord("v"), ord("k"), ord("f"), ord("a")) and basladi:
            # Son terfiyi duzelt: v=vezir k=kale f=fil a=at
            tur = {ord("v"): chess.QUEEN, ord("k"): chess.ROOK, ord("f"): chess.BISHOP, ord("a"): chess.KNIGHT}[tus]
            yeni = terfi_degistir(board, tur)
            if yeni is not None:
                board = yeni
                isaretleri_yenile(board)
                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                kontrol_edildi = False
                mesaj = f"Terfi {TERFI_ADI[tur]} olarak duzeltildi."
                gunluk.write(f"  elle terfi duzeltme: {TERFI_ADI[tur]}\n")
            elif son_terfi(board) is None:
                mesaj = "Kayitta terfi yok."
            elif board.move_stack[son_terfi(board)].promotion == tur:
                mesaj = f"Terfi zaten {TERFI_ADI[tur]}."
            else:
                mesaj = f"Terfi {TERFI_ADI[tur]} yapilamadi: sonraki hamleler bu tasla uyusmuyor."
        if tus == ord("p"):
            # Herhangi bir ara konumdan basla: Lichess tahta duzenleyicisinden FEN yapistir
            if girdi is not None:
                metin, sira = girdi[0].strip(), girdi[1]
            else:
                metin = input("Tahtadaki konumun FEN'i (Lichess > Tahta duzenleyici > FEN; bos = vazgec): ").strip()
                sira = None
            if metin:
                if len(metin.split()) == 1 and sira is None:
                    sira = input("Sira kimde? (b = beyaz, s = siyah): ").strip() or "b"
                try:
                    yeni_board = fen_duzelt(metin, "siyah" if sira and sira.lower().startswith("s") else "beyaz")
                    if board.move_stack:   # onceki oyunu kaybetme
                        pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                        print(f"Onceki oyun kaydedildi: {OYUN_KOPYASI}")
                    yeni_kayit()
                    board = yeni_board
                    baslangic = board.root()
                    SAATLER.clear()
                    BOLUMLER.clear()
                    YORUMLAR.clear()
                    pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                    ref_yigini, bekleyen, sira_disi_bekleniyor = [], None, False
                    uyumsuz_sayac = yenile_sayac = geri_alma_sayac = 0
                    YOK_SAYILAN.clear()
                    anomali_sayac.clear()
                    gunluk.write(f"  yeni baslangic konumu: {board.fen()}\n")
                    tus = ord("b")   # bu konumdan hemen ogren
                except ValueError as hata:
                    mesaj = f"FEN gecersiz: {hata}"
                    print(mesaj)
        if tus == ord("b") and not tahta_bulundu and koseler is not None:
            # Tahta henuz bulunmadi: simdi bu goruntude ara; bulunamazsa ogrenme (yanlis yer ogrenilmesin)
            yeni, _ = tahtayi_bul(ham_kare)
            if yeni is None:
                mesaj = ("DIKKAT: Tahta bulunamadi. Telefonu tahtanin ustune tutun, tahtanin tamami gorunsun, "
                         "el kadrajda olmasin; sonra tekrar 'b'.")
                cv2.imwrite("son_kare.jpg", ham_kare)
                gunluk.write(f"  'b': tahta bulunamadi, son_kare.jpg kaydedildi [kare {kare_no}]\n")
                print(mesaj)
                tus = 255
            else:
                koseler, tahta_bulundu = yeni, True
        if tus == ord("b"):
            tahta = tahta_al()
            # 1) Tahtanin koselerini otomatik duzelt (kamera ya da tahta kaydiysa)
            if koseler is not None:
                yeni, sayi = koseleri_iyilestir(ham_kare, koseler) if tahta_bulundu else (None, 0)
                if yeni is None:   # onceki yerin yakininda yok: tum goruntude ara
                    yeni, sayi = tahtayi_bul(ham_kare)
                tahta_bulundu = tahta_bulundu or yeni is not None
                if yeni is not None:
                    koseler = yeni
                    kal["tahta"] = koseler
                    with open(a.kalibrasyon, "w", encoding="utf-8") as f:
                        json.dump(kal, f, indent=2)
                    print(f"Tahta otomatik bulundu ({sayi} ic kose), kalibrasyon kaydedildi.")
                    gunluk.write(f"  otomatik kalibrasyon: {sayi} ic kose\n")
                else:
                    print("Tahta otomatik bulunamadi, mevcut kalibrasyon kullaniliyor. "
                          "Gerekirse kamera_test.py ile 'k' tusuyla elle kalibre edin.")
                tahta = duzlestir(ham_kare, koseler)
                son_kareler = [_Tahta(ham_kare, hazir=tahta)] * 3
            # 2) Beyazin hangi tarafta oldugunu bul
            if a.beyaz == "oto":
                yon, puanlar = yon_bul(tahta, board, a.ayna)
                harita = kare_haritasi(yon, a.ayna)
                if saatci is not None:   # saat gostergeleri yeni yone gore yeniden eslesir
                    saatci.beyaz_ekran, saatci.oy, saatci.kilitli = None, 0, False
                print(f"Beyaz taslar ekranin {yon.upper()} tarafinda bulundu.")
                gunluk.write(f"  yon: beyaz {yon} {[(round(p, 1), y) for p, y in puanlar]}\n")
            bos_tahta.ogren(tahta, board, harita)
            ozl = ozellikler(bos_tahta.temizle(tahta)[0] if a.tasma == "temizle" else tahta)
            sinif.ogren(ozl, harita, board, oran=1.0)
            lp_son = sinif.log_olasiliklar(ozl, harita, kare_bazli=False)  # suphe listesi icin genel model
            hatali_kareler = [sq for sq in chess.SQUARES
                              if lp_son[sq][KareSiniflandirici.beklenen(board, sq)] < np.log(0.05)]
            hatali = [chess.square_name(sq) for sq in hatali_kareler]
            if hatali_kareler and len(hatali_kareler) <= 8:
                # Uymayan kareler ogrenilmez: gercek durumlari ekranda kirmizi gorunmeye devam eder
                bos_tahta.ogren(tahta, board, harita, haric=set(hatali_kareler))
                ozl = ozellikler(bos_tahta.temizle(tahta)[0] if a.tasma == "temizle" else tahta)
                sinif = KareSiniflandirici()
                sinif.ogren(ozl, harita, board, oran=1.0, haric=set(hatali_kareler))
                lp_son = sinif.log_olasiliklar(ozl, harita)
                gunluk.write(f"  ogrenmede uymayan kareler ogrenilmedi: {' '.join(hatali)}\n")
            basladi, kontrol_edildi = True, True
            denetim.sifirla()
            ref_ayarla(kareler_ortalamasi([k.al() for k in son_kareler]))
            sira_metni = "Sira beyazda." if board.turn == chess.WHITE else "Sira siyahta."
            if not hatali:
                mesaj = f"Ogrenildi. {sira_metni} Oynayabilirsiniz."
            else:
                # Ara konumdan baslarken: gorulen renk girilen konumla uyusmuyorsa uyar
                mesaj = (f"DIKKAT: {' '.join(hatali)} kayitli konuma uymuyor. Taslari kontrol edin; kayit "
                         f"yanlissa 'u' ile geri alin ya da 'p' ile dogru konumu girin.")
            print(mesaj)
        if tus == ord("e") and basladi and girdi:
            # Kayittaki konum tahtadakinden farkli (or. kacirilan alma): kareyi elle bos yap ya da tas koy.
            # Hamle gecmisi silinmez; buradan sonra yeni bir bolum baslar. Kare ayrica bu gorunusle ogrenilir.
            tum_konum = isinstance(girdi, str)      # "konum" komutu: FEN (dizilis + sira)
            sq, sembol = (None, None) if tum_konum else girdi
            yeni = chess.Board(board.fen())
            if tum_konum:
                yeni.set_board_fen(girdi.split()[0])
                yeni.turn = chess.BLACK if " b" in girdi else chess.WHITE
                # Sah ve kale yerindeyse rok hakki var sayilir: yanlis okuma hakki silmis olabilir
                yeni.castling_rights = chess.BB_CORNERS
            elif sembol:
                yeni.set_piece_at(sq, chess.Piece.from_symbol(sembol))
            else:
                yeni.remove_piece_at(sq)
            yeni.castling_rights = yeni.clean_castling_rights()
            yeni.ep_square = None
            if tum_konum:
                degisen = [q for q in chess.SQUARES if yeni.piece_at(q) != board.piece_at(q)]
                etiket = "tahta elle duzeltildi" + (f" ({' '.join(chess.square_name(q) for q in degisen)})"
                                               if 0 < len(degisen) <= 8 else "")
            elif sembol:
                renk = "beyaz" if sembol.isupper() else "siyah"
                etiket = f"{chess.square_name(sq)}: {renk} {TAS_ADLARI[sembol.upper()]}"
            else:
                etiket = f"{chess.square_name(sq)}: bos"
            sanlar, metin = hamle_listesi(baslangic, board.move_stack)
            BOLUMLER.append({"fen": baslangic.fen(), "uci": [m.uci() for m in board.move_stack], "san": sanlar,
                             "isaretli": isaretli_bu_bolum(board), "metin": metin,
                             "pgn": pgn_metni(board, a.beyaz_adi, a.siyah_adi),
                             "duzeltme": etiket, "duzeltme_fen": yeni.fen()})
            board = yeni
            baslangic = board.root()
            SAATLER.clear()
            YORUMLAR.clear()
            ref_yigini, bekleyen, sira_disi_bekleniyor, senkron_bekleyen, anomali_aday = [], None, False, None, None
            uyumsuz_sayac = yenile_sayac = geri_alma_sayac = 0
            if tum_konum:
                YOK_SAYILAN.clear()
                anomali_sayac.clear()
            else:
                YOK_SAYILAN.discard(sq)
            ref_ayarla(kareler_ortalamasi([k.al() for k in son_kareler]))
            pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
            durum_notu = "" if board.is_valid() else " (UYARI: konum kurallara uymuyor; sahlari ve siranin kimde oldugunu kontrol edin)"
            gunluk.write(f"  elle konum duzeltme: {etiket} -> {board.fen()}\n")
            tus, girdi = ord("h"), sq     # karenin su anki gorunusunu bu yeni duruma gore ogren
            duzeltme_mesaji = ("T" + etiket[1:] if tum_konum else f"Konum duzeltildi: {etiket}") + f". Hamle gecmisi korundu.{durum_notu}"
        else:
            duzeltme_mesaji = None
        if tus == ord("h") and basladi:
            # Kamera bir kareyi yanlis goruyor (bos kareyi dolu ya da dolu kareyi bos): oyunu durdurmadan
            # o karenin su anki gorunusunu, kayittaki durumu olarak yeniden ogren.
            ortalama = kareler_ortalamasi([k.al() for k in son_kareler])
            duz = golge_duzelt(ortalama, ref_tahta)
            if a.tasma == "temizle":
                duz, _ = bos_tahta.temizle(duz)
            ozl = ozellikler(duz)
            lp_simdi = sinif.log_olasiliklar(ozl, harita)
            if isinstance(girdi, int):
                kareler = [girdi]
            else:
                kareler = [sq for sq in chess.SQUARES
                           if int(np.argmax(lp_simdi[sq])) != KareSiniflandirici.beklenen(board, sq)]
            ters = {sq: rc for rc, sq in harita.items()}
            lab_simdi = cv2.cvtColor(ortalama, cv2.COLOR_BGR2LAB).astype(np.float32)
            for sq in kareler:
                rc = ters[sq]
                beklenen = KareSiniflandirici.beklenen(board, sq)
                sinif.hafiza.setdefault(sq, {})[beklenen] = ozl[rc].copy()
                if beklenen == BOS and bos_tahta.lab is not None:
                    r, c = rc
                    s = np.s_[r * KARE:(r + 1) * KARE, c * KARE:(c + 1) * KARE]
                    bos_tahta.lab[s] = lab_simdi[s]
                    bos_tahta.bgr[s] = ortalama[s]
                YOK_SAYILAN.discard(sq)
                anomali_sayac.pop(sq, None)
                dolu_sayac.pop(sq, None)
            if kareler:
                lp_son = sinif.log_olasiliklar(ozl, harita)
                adlar = " ".join(chess.square_name(sq) for sq in kareler)
                mesaj = f"Kare duzeltildi: {adlar} kayittaki konuma gore yeniden ogrenildi."
                gunluk.write(f"  elle kare duzeltme: {adlar}\n")
                uyumsuz_sayac, senkron_bekleyen = 0, None
            else:
                mesaj = "Duzeltilecek hatali kare yok."
            if duzeltme_mesaji:
                mesaj = duzeltme_mesaji
            print(mesaj)
            kontrol_edildi = False
        if tus == ord("u") and not board.move_stack and BOLUMLER:
            # Son elle konum duzeltmesini geri al: onceki bolum geri gelir
            b = BOLUMLER.pop()
            board = chess.Board(b["fen"])
            for u in b["uci"]:
                board.push(chess.Move.from_uci(u))
            baslangic = board.root()
            SAATLER.clear()
            YORUMLAR.clear()
            ref_yigini = []
            pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
            mesaj = f"Konum duzeltmesi geri alindi ({b['duzeltme']})."
            gunluk.write(f"  {mesaj}\n")
            print(mesaj)
            kontrol_edildi = False
        elif tus == ord("u") and board.move_stack:
            geri = board.pop()
            if ref_yigini:
                ref_tahta = ref_yigini.pop()
            pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
            mesaj = f"Geri alindi: {geri.uci()}. Taslari tahtada da geri alin."
            gunluk.write(f"  geri alindi {geri.uci()}\n")
            kontrol_edildi = False
        if tus == ord("m") and basladi:
            # Elle hamle: tahtadaki konum dogru ama program bir hamleyi kacirdiysa / yanlis yazdiysa
            metin = (girdi if girdi is not None else
                     input("Hamleyi yazin (or. Nf3, e4, O-O, exd5; birden fazlaysa bosluklu): ")).strip()
            try:
                for parca in metin.split():
                    m = board.parse_san(parca)
                    ref_yigini.append(ref_tahta)
                    board.push(m)
                ref_ayarla(kareler_ortalamasi([k.al() for k in son_kareler]))
                pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
                mesaj = f"Elle eklendi: {metin}"
                gunluk.write(f"  elle eklendi {metin}\n")
            except ValueError:
                mesaj = f"Gecersiz hamle: {metin}"
            kontrol_edildi = True

    cap.release()
    gunluk.close()
    if mac_videosu is not None:
        print(f"Video kaydedildi: {mac_videosu.durdur() or mac_videosu.hata}")
    if ham_kayitci is not None:
        ham_kayitci.release()
    if kayitci is not None:
        kayitci.release()
        print(f"Video kaydedildi: {kayit_adi}_tahta.mp4 ve {kayit_adi}_ham.mp4")
    if not a.ekransiz and arayuz is None:
        cv2.destroyAllWindows()
    if board.move_stack:
        pgn_yaz(board, a.pgn, a.beyaz_adi, a.siyah_adi)
        print(f"PGN kaydedildi: {a.pgn}")


if __name__ == "__main__":
    main()
