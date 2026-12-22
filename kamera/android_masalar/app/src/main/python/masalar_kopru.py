"""Tablet uygulamasi (Kotlin) ile ortak coklu masa programi (coklu_masa.py) arasindaki kopru."""

import os
import threading

import coklu_masa

_sunucu = None
_salon = None


class _Salon(coklu_masa.Salon):
    def komut(self, v):
        if v.get("tur") == "kapat":      # bilgisayardaki gibi os._exit degil: Android servisi durdurulur
            self.kaydet()
            from tr.satranc.masalar import YayinServisi
            YayinServisi.kapat()
            return
        super().komut(v)


# Eski WebView: replaceChildren (Chrome 86) burada tamamlanir. Chrome 80 oncesi sayfanin kodunu hic
# okuyamaz: dugmeler sessizce olu kalmasin, ne yapilacagi yazilsin.
_ESKI_WEBVIEW = r"""<script>
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(){while(this.firstChild)this.removeChild(this.firstChild);this.append.apply(this,arguments);};
try{new Function('a','return a?.b??1');}catch(e){document.write('<p style="margin:0;padding:12px 16px;background:#8a1f1f;color:#fff;font-size:18px">Bu tabletin sayfa bileşeni eski, düğmeler çalışmaz. Play Store\'dan <b>Android System WebView</b> uygulamasını güncelleyip uygulamayı yeniden açın.</p>');}
</script>"""


def _tablet_sayfasi():
    s = coklu_masa.SAYFA
    s = s.replace("coklu_masa_ac.pyw dosyasını yeniden açın.", "Uygulamayı yeniden açın.")
    s = s.replace("Bilgisayardan yönet", "@MENU@")       # telefondaki menunun adi degismez
    for eski, yeni in (("ilgisayara", "ablete"), ("ilgisayardaki", "abletteki"), ("ilgisayarda", "ablette"),
                       ("ilgisayar", "ablet")):
        s = s.replace("B" + eski, "T" + yeni).replace("b" + eski, "t" + yeni)
    s = s.replace("@MENU@", "Bilgisayardan yönet")
    # Eski WebView (Chrome 105 oncesi) cqw bilmez: once sabit boy
    s = s.replace("font-size:10.5cqw", "font-size:30px;font-size:10.5cqw")
    # Dugmeye biraz uzun basinca yazisi secilip kopyalama menusu acilmasin
    s = s.replace("</head>", "<style>body{-webkit-user-select:none;user-select:none}"
                  "input{-webkit-user-select:text;user-select:text}</style></head>", 1)
    return s.replace("<body>", "<body>" + _ESKI_WEBVIEW, 1)


def baslat(klasor, kod, surum):
    """Izleme, yayin ve yerel sayfayi baslatir (bir kez). Doner: sayfanin adresi."""
    global _sunucu, _salon
    if _sunucu is None:
        os.chdir(klasor)
        coklu_masa.GUNCELLEME_URUN = "tablet"
        coklu_masa.GUNCELLEME_KOD, coklu_masa.GUNCELLEME_SURUM = int(kod), str(surum)
        coklu_masa.SAYFA = _tablet_sayfasi()
        ilk = not os.path.exists(coklu_masa.KAYIT)
        salon = _Salon(klasor)
        if ilk:      # tabletin yeri az: videolar telefonda kalir, istenirse sayfadan acilir
            salon.ayar["video_kopyala"] = False
        for port in range(coklu_masa.PORT, coklu_masa.PORT + 10):
            try:
                _sunucu = coklu_masa.sunucu_ac(salon, port)
                break
            except OSError:
                continue
        if _sunucu is None:
            raise RuntimeError("Yerel sayfa icin bos port bulunamadi.")
        _salon = salon
        salon.baslat()
        threading.Thread(target=_sunucu.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{_sunucu.server_address[1]}/"


def bildirim_metni():
    """Bildirimde gosterilen kisa durum."""
    o = _salon.ozet()
    yayinda = sum(m["yayinda"] for m in o["masalar"] + o.get("kapali", []))
    uyarili = [str(m["no"]) for m in o["masalar"] if m["uyarilar"]]
    metin = f"{len(o['masalar'])} masa izleniyor, {yayinda} masa yayında"
    return "Müdahale gerekiyor: Masa " + ", ".join(uyarili) if uyarili else metin


def uyarili():
    """Bir uyari varken ekran kapaliysa ses vermek icin: uyarilarin imzasi, yoksa bos."""
    return "|".join(f"{m['kimlik']}:{len(m['uyarilar'])}" for m in _salon.ozet()["masalar"] if m["uyarilar"])
