"""Erken uyari: telefon kaydi mi, tahta kayboldu mu, pil azaldi mi? (hamle_kayit.py ve android_kopru.py kullanir)

Tahta denetimi: kayitli koselerle duzlestirilen goruntunun dama puani (hamle_kayit.dama_puani) oyun
basindaki degeriyle karsilastirilir. Telefon ceyrek kare kayinca puan yaklasik yariya iner. Uzanan el de
puani kisa sure dusurur, bu yuzden dusukluk SURE saniye kesintisiz surmelidir.
Tam bir kare kaymada dama deseni yine uyar; o durumu cok sayida uyumsuz kare gosterir.
"""

import time

ARALIK = 2.0            # saniye: iki denetim arasi
ORAN = 0.65             # puan oyun basindaki degerin bu oraninin altina inerse supheli
SURE = 10.0             # supheli durum en az bu kadar surerse uyari
UYUMSUZ_SINIR = 10      # kayittan farkli gorunen kare sayisi
UYUMSUZ_SURE = 20.0
METIN = "Tahta yerinde görünmüyor: telefon kaymış ya da önü kapanmış olabilir. Düzeltip Tahtayı bul'a basın."


class TahtaDenetimi:
    def __init__(self):
        self.sifirla()
        self.son = 0.0

    def sifirla(self):
        """Tahta yeniden bulununca ya da oyun baslayinca: yeni taban puan ogrenilir."""
        self.ilk, self.taban = [], None
        self.dusuk_bas = self.uyumsuz_bas = None
        self.uyari = None

    def zamani(self, simdi=None):
        return (time.time() if simdi is None else simdi) - self.son >= ARALIK

    def denetle(self, puan, uyumsuz=0, simdi=None):
        """Doner: uyari metni ya da None."""
        simdi = time.time() if simdi is None else simdi
        self.son = simdi
        if self.taban is None:
            self.ilk.append(puan)
            if len(self.ilk) >= 5:
                self.taban = sorted(self.ilk)[len(self.ilk) // 2]
            return None
        if puan < self.taban * ORAN:
            self.dusuk_bas = simdi if self.dusuk_bas is None else self.dusuk_bas
        else:
            self.dusuk_bas = None
        if uyumsuz >= UYUMSUZ_SINIR:
            self.uyumsuz_bas = simdi if self.uyumsuz_bas is None else self.uyumsuz_bas
        else:
            self.uyumsuz_bas = None
        kaydi = self.dusuk_bas is not None and simdi - self.dusuk_bas >= SURE
        karisik = self.uyumsuz_bas is not None and simdi - self.uyumsuz_bas >= UYUMSUZ_SURE
        self.uyari = METIN if kaydi or karisik else None
        return self.uyari


_pil = [0.0, None]


def pil():
    """Android'de {"yuzde": 0-100, "sarjda": bool}; baska yerde ya da okunamazsa None. 30 sn'de bir okunur."""
    if time.time() - _pil[0] < 30:
        return _pil[1]
    _pil[0], _pil[1] = time.time(), None
    try:
        from com.chaquo.python import Python
        from android.content import Context
        yonetici = Python.getPlatform().getApplication().getSystemService(Context.BATTERY_SERVICE)
        yuzde = int(yonetici.getIntProperty(4))      # BatteryManager.BATTERY_PROPERTY_CAPACITY
        if 0 <= yuzde <= 100:
            _pil[1] = {"yuzde": yuzde, "sarjda": bool(yonetici.isCharging())}
    except Exception:
        pass
    return _pil[1]
