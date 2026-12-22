"""Mac videolari: ad verme, listeleme, silme ve web sunucusundan izletme (ortak modul).

Telefon uygulamasi (android_kopru.py), telefonun web sayfasi (uzak.py), cok masa (coklu_masa.py) ve Windows
programi (arayuz.py, kayit.py) ayni klasor duzenini kullanir: videolar/2026-12-22_20-15-03_Masa1_Ali-Veli.mp4
Kaydi ya da kopyalamasi suren dosyanin adi ".yarim.mp4" ile biter; bitince asil adini alir, boylece
listede yalniz izlenebilir videolar gorunur.

Yalniz Python standart kutuphanesi (Python 3.10 uyumlu).
"""

import os
import re
import shutil
import time

KLASOR = "videolar"
YARIM = ".yarim.mp4"
COZUNURLUKLER = ("480", "720", "1080")     # goruntunun yuksekligi (piksel)
VARSAYILAN_COZUNURLUK = "720"
AZ_YER = 1_000_000_000                     # bayt; kayit surerken bunun altinda uyari

_HARFLER = str.maketrans("çğıöşüÇĞİÖŞÜâîû", "cgiosuCGIOSUaiu")


def _sade(metin):
    """Dosya adinda ve web adresinde sorun cikarmayan yazi: 'Işıl Öz' -> 'Isil_Oz'."""
    return re.sub(r"[^A-Za-z0-9]+", "_", str(metin or "").translate(_HARFLER)).strip("_")[:30]


def dosya_adi(masa="", beyaz="", siyah="", zaman=None):
    """Yeni videonun adi: tarih-saat, (varsa) masa ve oyuncular."""
    parcalar = [time.strftime("%Y-%m-%d_%H-%M-%S", time.localtime(zaman))]
    if _sade(masa):
        parcalar.append("Masa" + _sade(masa))
    b, s = _sade(beyaz), _sade(siyah)
    if (b, s) not in (("", ""), ("Beyaz", "Siyah")):
        parcalar.append(f"{b or 'Beyaz'}-{s or 'Siyah'}")
    return "_".join(parcalar) + ".mp4"


def gorunen_ad(ad):
    """'2026-12-22_20-15-03_Masa1_Ali-Veli.mp4' -> '22.12.2026 20:15 · Masa1 Ali-Veli'"""
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-\d\d(?:_(.*))?\.mp4$", ad)
    if not m:
        return ad
    y, a, g, s, d, kalan = m.groups()
    return f"{g}.{a}.{y} {s}:{d}" + (f" · {kalan.replace('_', ' ')}" if kalan else "")


def listele(klasor):
    """Izlenebilir videolar, en yenisi once: [{ad, gorunen, boyut}]."""
    sonuc = []
    try:
        adlar = os.listdir(klasor)
    except OSError:
        return []
    for ad in sorted(adlar, reverse=True):
        if ad.endswith(".mp4") and not ad.endswith(YARIM):
            try:
                sonuc.append({"ad": ad, "gorunen": gorunen_ad(ad), "boyut": os.path.getsize(os.path.join(klasor, ad))})
            except OSError:
                pass
    return sonuc


def yol(klasor, ad):
    """Listedeki bir videonun dosya yolu. Listede yoksa (or. '../x') None."""
    return os.path.join(klasor, ad) if any(v["ad"] == ad for v in listele(klasor)) else None


def sil(klasor, ad):
    y = yol(klasor, ad)
    if y is None:
        raise ValueError("Video bulunamadı.")
    os.remove(y)


def bos_yer(klasor):
    """Diskte kalan yer (bayt); ogrenilemezse None."""
    try:
        return shutil.disk_usage(klasor).free
    except OSError:
        return None


def aralik_coz(baslik, boyut):
    """HTTP Range basligi -> (bas, son) ya da None (tum dosya). Karsilanamiyorsa ValueError."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", (baslik or "").strip())
    if not m or m.groups() == ("", ""):
        return None
    if m.group(1):
        bas = int(m.group(1))
        son = min(int(m.group(2)), boyut - 1) if m.group(2) else boyut - 1
    else:
        bas, son = max(0, boyut - int(m.group(2))), boyut - 1
    if bas > son:
        raise ValueError("aralik")
    return bas, son


def http_gonder(isleyici, dosya, indir=False):
    """Videoyu tarayiciya verir. Range destegi sayesinde videoda ileri geri sarilabilir ve yarim kalan
    kopyalama kaldigi yerden surer. isleyici: BaseHTTPRequestHandler."""
    with open(dosya, "rb") as f:
        boyut = os.fstat(f.fileno()).st_size
        try:
            aralik = aralik_coz(isleyici.headers.get("Range"), boyut)
        except ValueError:
            isleyici.send_response(416)
            isleyici.send_header("Content-Range", f"bytes */{boyut}")
            isleyici.send_header("Content-Length", "0")
            isleyici.end_headers()
            return
        bas, son = aralik or (0, boyut - 1)
        isleyici.send_response(206 if aralik else 200)
        isleyici.send_header("Content-Type", "video/mp4")
        isleyici.send_header("Accept-Ranges", "bytes")
        isleyici.send_header("Content-Length", str(son - bas + 1))
        if aralik:
            isleyici.send_header("Content-Range", f"bytes {bas}-{son}/{boyut}")
        if indir:
            isleyici.send_header("Content-Disposition", f'attachment; filename="{os.path.basename(dosya)}"')
        isleyici.end_headers()
        f.seek(bas)
        kalan = son - bas + 1
        try:
            while kalan > 0:
                parca = f.read(min(262144, kalan))
                if not parca:
                    break
                isleyici.wfile.write(parca)
                kalan -= len(parca)
        except OSError:
            pass          # izleyen sayfayi kapatti ya da videoda baska yere atladi


# Video izleme penceresi: telefonun sayfasinda (uzak.py) ve cok masada (coklu_masa.py) ortak.
# videoIzle(baslik, adres)
OYNATICI = r"""
<style>
 #vidpen{background:#161512;color:#e0e0e0;border:1px solid #666;border-radius:8px;width:min(1000px,96vw);padding:12px;box-sizing:border-box} #vidpen::backdrop{background:#000c}
 #vidpen video{width:100%;max-height:76vh;background:#000;display:block} #vidpen .vidust{display:flex;align-items:center;gap:10px;margin-bottom:8px} #vidpen .vidust b{flex:1;overflow-wrap:anywhere}
 #vidpen .vidalt{margin:8px 0 0;min-height:1.3em}
</style>
<dialog id="vidpen"><div class="vidust"><b id="vidbas"></b><label>Hız <select id="vidhiz"><option value="1">1x</option><option value="2">2x</option><option value="4">4x</option><option value="8">8x</option></select></label><button id="vidkapat">Kapat</button></div>
 <video id="vidoyna" controls playsinline></video><p class="vidalt" id="vidnot" role="status"></p></dialog>
<script>
(()=>{const g=i=>document.getElementById(i),v=g('vidoyna');
 const hiz=()=>{v.playbackRate=+g('vidhiz').value;};
 window.videoIzle=(baslik,adres)=>{g('vidbas').textContent=baslik;g('vidnot').textContent='';v.src=adres;hiz();if(!g('vidpen').open)g('vidpen').showModal();v.play().catch(()=>{});};
 g('vidhiz').onchange=hiz;v.onloadedmetadata=hiz;v.onerror=()=>{if(v.getAttribute('src'))g('vidnot').textContent='Video açılamadı. Telefona ulaşılamıyor olabilir.';};
 g('vidkapat').onclick=()=>g('vidpen').close();g('vidpen').addEventListener('close',()=>{v.pause();v.removeAttribute('src');v.load();});
})();
function videoBoyut(b){return b>=1e9?(b/1e9).toFixed(1).replace('.',',')+' GB':Math.max(1,Math.round(b/1e6))+' MB';}
function videoSure(s){s=Math.floor(s||0);const i=n=>String(n).padStart(2,'0');return (s>=3600?Math.floor(s/3600)+':':'')+i(Math.floor(s%3600/60))+':'+i(s%60);}
</script>
"""
