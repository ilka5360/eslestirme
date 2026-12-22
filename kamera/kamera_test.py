"""
Kamerayla canli satranc tahtasi - Adim 1: kamera testi ve kalibrasyon

Ne yapar:
  - Telefon kamerasini (Iriun ya da IP Webcam) acar ve canli gosterir.
  - Tahtanin 4 kosesini ve saatin ekranini fareyle isaretlemeni saglar.
  - Tahtayi duz, kare bir goruntuye cevirir (64 kare izgarali) ve saat ekranini buyutup gosterir.
  - Veri seti icin goruntu kaydeder (tam kare + duz tahta + 64 kare + saat).

Kullanim:
  python kamera_test.py --liste                  # hangi kamera numaralari calisiyor
  python kamera_test.py --kamera 1               # Iriun genelde 0 ya da 1 olur
  python kamera_test.py --kamera http://192.168.1.35:8080/video   # IP Webcam

Tuslar (canli pencere secili iken):
  a : otomatik kalibrasyon (tahtayi kendisi bulur; tahta kadraji doldurmali ya da once 'k' yapilmis olmali)
  k : elle kalibrasyon (once tahtanin 4 kosesi, sonra saat ekraninin 2 kosesi)
  s : goruntu kaydet (veri/ klasorune)
  q : cikis
"""

import argparse
import json
import os
import time

import cv2
import numpy as np

import kamera as kamera_modulu
from hamle_kayit import koseleri_iyilestir

KALIBRASYON_DOSYASI = "kalibrasyon.json"
VERI_KLASORU = "veri"
TAHTA_BOYUT = 640  # duz tahta goruntusu 640x640 piksel, her kare 80x80
KOSE_ADLARI = ["sol ust", "sag ust", "sag alt", "sol alt"]
SAAT_ADLARI = ["saat ekrani sol ust", "saat ekrani sag alt"]


def kamera_ac(kaynak):
    """Kamera katmani (kamera.py) ile acar: oto, USB numarasi ya da telefon adresi."""
    cap, ad = kamera_modulu.ac(kaynak)
    print(f"Kamera: {ad}")
    return cap


def kameralari_listele():
    print("Kameralar araniyor (ayni Wi-Fi'daki telefon kameralari ve USB kameralar)...")
    for k in kamera_modulu.bul():
        print(f"  {k['ad']:40s}  ->  --kamera {k['kaynak']}")


def tahtayi_duzlestir(kare, koseler):
    kaynak = np.array(koseler, dtype=np.float32)
    hedef = np.array(
        [[0, 0], [TAHTA_BOYUT, 0], [TAHTA_BOYUT, TAHTA_BOYUT], [0, TAHTA_BOYUT]],
        dtype=np.float32,
    )
    m = cv2.getPerspectiveTransform(kaynak, hedef)
    return cv2.warpPerspective(kare, m, (TAHTA_BOYUT, TAHTA_BOYUT))


def izgara_ciz(tahta):
    goster = tahta.copy()
    adim = TAHTA_BOYUT // 8
    for i in range(9):
        cv2.line(goster, (i * adim, 0), (i * adim, TAHTA_BOYUT), (0, 255, 0), 1)
        cv2.line(goster, (0, i * adim), (TAHTA_BOYUT, i * adim), (0, 255, 0), 1)
    return goster


def kareleri_kes(tahta):
    """64 kareyi (satir, sutun) sirasiyla dondurur. Satir 0 = goruntunun ustu."""
    adim = TAHTA_BOYUT // 8
    return [
        (s, c, tahta[s * adim:(s + 1) * adim, c * adim:(c + 1) * adim])
        for s in range(8)
        for c in range(8)
    ]


def saati_kes(kare, saat):
    (x1, y1), (x2, y2) = saat
    x1, x2 = sorted((int(x1), int(x2)))
    y1, y2 = sorted((int(y1), int(y2)))
    parca = kare[y1:y2, x1:x2]
    if parca.size == 0:
        return None
    olcek = max(1, 400 // max(1, parca.shape[1]))
    return cv2.resize(parca, None, fx=olcek, fy=olcek, interpolation=cv2.INTER_NEAREST)


def kalibrasyon_yukle():
    if os.path.exists(KALIBRASYON_DOSYASI):
        with open(KALIBRASYON_DOSYASI, encoding="utf-8") as f:
            return json.load(f)
    return None


def kalibrasyon_kaydet(kal):
    with open(KALIBRASYON_DOSYASI, "w", encoding="utf-8") as f:
        json.dump(kal, f, indent=2)
    print(f"Kalibrasyon kaydedildi: {KALIBRASYON_DOSYASI}")


def veri_kaydet(kare, kal):
    zaman = time.strftime("%Y%m%d_%H%M%S")
    klasor = os.path.join(VERI_KLASORU, zaman)
    os.makedirs(os.path.join(klasor, "kareler"), exist_ok=True)
    cv2.imwrite(os.path.join(klasor, "tam.jpg"), kare)
    if kal:
        tahta = tahtayi_duzlestir(kare, kal["tahta"])
        cv2.imwrite(os.path.join(klasor, "tahta.jpg"), tahta)
        for s, c, parca in kareleri_kes(tahta):
            cv2.imwrite(os.path.join(klasor, "kareler", f"s{s}_c{c}.jpg"), parca)
        if kal.get("saat"):
            saat = saati_kes(kare, kal["saat"])
            if saat is not None:
                cv2.imwrite(os.path.join(klasor, "saat.jpg"), saat)
    print(f"Kaydedildi: {klasor}")


def main():
    p = argparse.ArgumentParser(description="Kamera testi ve kalibrasyon")
    p.add_argument("--kamera", default="oto", help="oto, USB kamera numarasi ya da telefon kamerasi adresi")
    p.add_argument("--liste", action="store_true", help="calisan kameralari listele")
    a = p.parse_args()

    if a.liste:
        kameralari_listele()
        return

    cap = kamera_ac(a.kamera)
    if cap is None or not cap.isOpened():
        print("Kamera acilamadi. --liste ile numarayi kontrol et.")
        return

    kal = kalibrasyon_yukle()
    tiklamalar = []
    kalibrasyon_modu = False

    def fare(olay, x, y, flags, param):
        nonlocal kalibrasyon_modu, kal
        if olay != cv2.EVENT_LBUTTONDOWN or not kalibrasyon_modu:
            return
        tiklamalar.append([x / param["olcek"], y / param["olcek"]])
        if len(tiklamalar) == 6:
            kal = {"tahta": tiklamalar[:4], "saat": tiklamalar[4:6]}
            kalibrasyon_kaydet(kal)
            kalibrasyon_modu = False

    param = {"olcek": 1.0}
    cv2.namedWindow("kamera")
    cv2.setMouseCallback("kamera", fare, param)

    son_zaman, fps = time.time(), 0.0
    while True:
        ok, kare = cap.read()
        if not ok:
            print("Goruntu alinamadi, tekrar deneniyor...")
            time.sleep(0.5)
            continue

        simdi = time.time()
        fps = 0.9 * fps + 0.1 * (1.0 / max(1e-6, simdi - son_zaman))
        son_zaman = simdi

        h, w = kare.shape[:2]
        param["olcek"] = min(1.0, 1280 / w)
        goster = cv2.resize(kare, None, fx=param["olcek"], fy=param["olcek"])
        o = param["olcek"]

        if kalibrasyon_modu:
            adlar = KOSE_ADLARI + SAAT_ADLARI
            yazi = f"Tikla: {adlar[len(tiklamalar)]}  ({len(tiklamalar) + 1}/6)"
            cv2.putText(goster, yazi, (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
            for x, y in tiklamalar:
                cv2.circle(goster, (int(x * o), int(y * o)), 6, (0, 0, 255), -1)
        else:
            cv2.putText(goster, f"{w}x{h}  {fps:.0f} fps   a: oto  k: elle  s: kaydet  q: cikis",
                        (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 0), 2)
            if kal:
                pts = np.array([[x * o, y * o] for x, y in kal["tahta"]], dtype=np.int32)
                cv2.polylines(goster, [pts], True, (0, 255, 0), 2)
                if kal.get("saat"):
                    (x1, y1), (x2, y2) = kal["saat"]
                    cv2.rectangle(goster, (int(x1 * o), int(y1 * o)), (int(x2 * o), int(y2 * o)), (255, 0, 0), 2)
                cv2.imshow("tahta", izgara_ciz(tahtayi_duzlestir(kare, kal["tahta"])))
                if kal.get("saat"):
                    saat = saati_kes(kare, kal["saat"])
                    if saat is not None:
                        cv2.imshow("saat", saat)

        cv2.imshow("kamera", goster)
        tus = cv2.waitKey(1) & 0xFF
        if tus == ord("q"):
            break
        if tus == ord("k"):
            tiklamalar.clear()
            kalibrasyon_modu = True
            print("Kalibrasyon: tahtanin 4 kosesine (sol ust, sag ust, sag alt, sol alt), "
                  "sonra saat ekraninin sol ust ve sag alt kosesine tikla.")
        if tus == ord("a"):
            baslangic = kal["tahta"] if kal else [[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]]
            yeni, sayi = koseleri_iyilestir(kare, baslangic)
            if yeni is None:
                print("Tahta otomatik bulunamadi. 'k' ile koseleri elle tiklayin, sonra 'a' ile iyilestirin.")
            else:
                kal = dict(kal or {})
                kal["tahta"] = yeni
                kalibrasyon_kaydet(kal)
                print(f"Tahta otomatik bulundu ({sayi} ic kose).")
        if tus == ord("s"):
            veri_kaydet(kare, kal)

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
