"""Bilgisayardan (ya da baska bir telefondan) maci izleme ve yonetme: kucuk web sunucusu.

Telefon uygulamasi calisirken ayni Wi-Fi'daki bilgisayarin tarayicisina telefonun adresi yazilir
(or. http://192.168.1.50:8080). Sayfada dijital tahta, saatler, hamleler, uyarilar, istenirse kamera
goruntusu ve dugmeler (Tahtayi bul, Geri al, Duraklat, Elle hamle, Terfi, Yeni oyun, Konum gir,
PGN indir) vardir. Yonetmek icin telefonda gorunen 4 haneli PIN istenir.

Ortak modul: yalniz Python standart kutuphanesi. Kaynak nesnesi su yontemleri saglar:
    durum_json() -> str          goruntu_jpeg(cevrik) -> bytes|None     goruntu_iste_uzak(cevrik)
    degisim_bekle(son, sure)     (GET /durum?bekle=<son "degisim">: degisiklik olunca hemen yanitlar)
    komut(tur, veri)             pgn_metni() -> str
    ayarlar_json() -> str        ayarlar_koy(dict)   (Lichess jetonu sayfaya hic gonderilmez)
    oyunlar_json() -> str        (kayitli oyunlar; komut lichess_gonder/lichess_dosya/lichess_durdur)
    lichess_pgn_metni() -> str   (GET /lichess.pgn: coklu masa yayini icin)
    video_klasoru() -> str|None  (GET /videolar, /video/<ad>; kayit komutlari: video, video_sil)
"""

import json
import os
import random
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import video


def yerel_ip():
    """Bu cihazin yerel agdaki adresi (Wi-Fi). Internete paket gondermez."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def konum_denetle(metin):
    """Elle duzeltilen konum: 'dizilis w' ya da 'dizilis b'. Uygun degilse ValueError."""
    dizilis, sira = str(metin).split()[:2]
    siralar = dizilis.split("/")
    genis = ["".join("." * int(c) if c.isdigit() else c for c in s) for s in siralar]
    if (len(genis) != 8 or any(len(s) != 8 or set(s) - set(".KQRBNPkqrbnp") for s in genis) or sira not in ("w", "b")
            or dizilis.count("K") != 1 or dizilis.count("k") != 1 or set("Pp") & set(genis[0] + genis[7])):
        raise ValueError("Konum uygun degil.")
    return f"{dizilis} {sira}"


def pin_al(klasor):
    """Ilk calistirmada rastgele 4 haneli PIN olusturur ve saklar."""
    yol = os.path.join(klasor, "uzak_pin.txt")
    try:
        with open(yol, encoding="utf-8") as f:
            pin = f.read().strip()
            if len(pin) == 4 and pin.isdigit():
                return pin
    except OSError:
        pass
    pin = f"{random.SystemRandom().randint(0, 9999):04d}"
    with open(yol, "w", encoding="utf-8") as f:
        f.write(pin)
    return pin


class UzakSunucu:
    def __init__(self, kaynak, klasor=".", port=8080):
        self.kaynak = kaynak
        self.pin = pin_al(klasor)
        self.port = port
        self.sunucu = None
        self.hata = None

    def adres(self):
        return f"http://{yerel_ip()}:{self.port}"

    def pinli_adres(self):
        """PIN'i icinde tasiyan adres: bir kez acilinca tarayici PIN'i hatirlar."""
        return f"{self.adres()}/?pin={self.pin}"

    def baslat(self):
        kaynak, pin = self.kaynak, self.pin

        class Isleyici(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _gonder(self, kod, icerik, tur="application/json; charset=utf-8", ek=None):
                if isinstance(icerik, str):
                    icerik = icerik.encode("utf-8")
                self.send_response(kod)
                self.send_header("Content-Type", tur)
                self.send_header("Content-Length", str(len(icerik)))
                self.send_header("Cache-Control", "no-store")
                for k, v in (ek or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(icerik)

            def _pin_dogru(self):
                gelen = self.headers.get("X-Pin", "")
                if not gelen and "?" in self.path:
                    from urllib.parse import parse_qs, urlparse
                    gelen = (parse_qs(urlparse(self.path).query).get("pin") or [""])[0]
                return gelen == pin

            def do_GET(self):
                yol = self.path.split("?")[0]
                if yol in ("/", "/index.html"):
                    return self._gonder(200, SAYFA, "text/html; charset=utf-8")
                if not self._pin_dogru():
                    return self._gonder(403, '{"hata": "PIN yanlis"}')
                if yol == "/durum":
                    from urllib.parse import parse_qs, urlparse
                    son = (parse_qs(urlparse(self.path).query).get("bekle") or [""])[0]
                    if son.isdigit():
                        kaynak.degisim_bekle(int(son), 0.8)
                    return self._gonder(200, kaynak.durum_json())
                if yol == "/goruntu.jpg":
                    cevrik = "cevrik=1" in self.path
                    kaynak.goruntu_iste_uzak(cevrik)
                    jpeg = kaynak.goruntu_jpeg(cevrik)
                    if jpeg is None:
                        return self._gonder(204, b"", "text/plain")
                    return self._gonder(200, bytes(jpeg), "image/jpeg")
                if yol == "/lichess.pgn":   # yayina giden (Lichess uyumlu) PGN, gecikmesiz
                    return self._gonder(200, kaynak.lichess_pgn_metni(), "application/x-chess-pgn; charset=utf-8")
                if yol == "/arsiv.pgn":   # kayitli bir oyun (yalniz listedeki dosyalar)
                    from urllib.parse import parse_qs, urlparse
                    istenen = (parse_qs(urlparse(self.path).query).get("yol") or [""])[0]
                    izinli = {o["yol"]: o["ad"] for o in json.loads(kaynak.oyunlar_json())}
                    if istenen not in izinli:
                        return self._gonder(404, '{"hata": "yok"}')
                    with open(istenen, encoding="utf-8") as f:
                        icerik = f.read()
                    dosya_adi = os.path.basename(istenen)
                    return self._gonder(200, icerik, "application/x-chess-pgn; charset=utf-8",
                                        {"Content-Disposition": f'attachment; filename="{dosya_adi}"'})
                if yol == "/videolar":
                    return self._gonder(200, json.dumps(video.listele(kaynak.video_klasoru() or ""), ensure_ascii=False))
                if yol.startswith("/video/"):
                    dosya = video.yol(kaynak.video_klasoru() or "", yol[len("/video/"):])
                    if dosya is None:
                        return self._gonder(404, '{"hata": "yok"}')
                    return video.http_gonder(self, dosya, indir="indir=1" in self.path)
                if yol == "/oyunlar":
                    return self._gonder(200, kaynak.oyunlar_json())
                if yol == "/ayarlar":
                    return self._gonder(200, kaynak.ayarlar_json())
                if yol == "/oyun.pgn":
                    return self._gonder(200, kaynak.pgn_metni(), "application/x-chess-pgn; charset=utf-8",
                                        {"Content-Disposition": 'attachment; filename="oyun.pgn"'})
                return self._gonder(404, '{"hata": "yok"}')

            def do_POST(self):
                if self.path.split("?")[0] == "/ayarlar":
                    if not self._pin_dogru():
                        return self._gonder(403, '{"hata": "PIN yanlis"}')
                    try:
                        uzunluk = min(int(self.headers.get("Content-Length", "0")), 20000)
                        kaynak.ayarlar_koy(json.loads(self.rfile.read(uzunluk).decode("utf-8") or "{}"))
                        return self._gonder(200, '{"tamam": true}')
                    except Exception as e:
                        return self._gonder(400, json.dumps({"hata": str(e)}))
                if self.path.split("?")[0] != "/komut":
                    return self._gonder(404, '{"hata": "yok"}')
                if not self._pin_dogru():
                    return self._gonder(403, '{"hata": "PIN yanlis"}')
                try:
                    uzunluk = min(int(self.headers.get("Content-Length", "0")), 20000)
                    veri = json.loads(self.rfile.read(uzunluk).decode("utf-8") or "{}")
                    tur = str(veri.get("tur", ""))
                    if tur not in ("tus", "hamle", "fen", "kare", "duraklat", "yeni_oyun", "duzenle", "konum",
                                   "lichess_gonder", "lichess_dosya", "lichess_durdur", "sonuc", "saat",
                                   "video", "video_sil"):
                        return self._gonder(400, '{"hata": "bilinmeyen komut"}')
                    deger = veri.get("veri")
                    if tur == "tus" and deger not in ("b", "u", "v", "k", "f", "a"):
                        return self._gonder(400, '{"hata": "bilinmeyen tus"}')
                    if tur == "fen":
                        deger = (str(deger[0]), str(deger[1]))
                    if tur == "sonuc" and deger not in ("1-0", "0-1", "1/2-1/2", "*"):
                        raise ValueError("sonuc")
                    if tur == "saat":      # sanal saat: {"beyaz", "siyah"} sureleri ya da {"durdu": bool}
                        import saat
                        if not isinstance(deger, dict) or set(deger) - {"beyaz", "siyah", "durdu"}:
                            raise ValueError("saat")
                        for renk in ("beyaz", "siyah"):
                            if renk in deger:
                                saat.sure_coz(deger[renk])
                    if tur == "video":     # true = kaydi baslat, false = durdur
                        deger = bool(deger)
                    if tur == "lichess_gonder":
                        deger = max(0, min(3600, int(deger or 0)))
                    if tur == "kare" and deger is not None:
                        deger = int(deger)
                        if not 0 <= deger < 64:
                            raise ValueError("kare")
                    if tur == "konum":     # "dizilis w|b": tahtanin tamami
                        deger = konum_denetle(deger)
                    if tur == "duzenle":   # [kare 0-63, tas harfi ya da null = bos]
                        kare, tas = int(deger[0]), deger[1]
                        if not 0 <= kare < 64 or (tas is not None and tas not in list("KQRBNPkqrbnp")):
                            raise ValueError("duzenle")
                        deger = (kare, tas)
                    kaynak.komut(tur, deger)
                    return self._gonder(200, '{"tamam": true}')
                except Exception as e:
                    return self._gonder(400, json.dumps({"hata": str(e)}))

        try:
            self.sunucu = ThreadingHTTPServer(("0.0.0.0", self.port), Isleyici)
        except OSError as e:
            self.hata = f"Sunucu acilamadi ({self.port}): {e}"
            return False
        self.sunucu.daemon_threads = True
        threading.Thread(target=self.sunucu.serve_forever, daemon=True).start()
        return True

    def durdur(self):
        if self.sunucu is not None:
            self.sunucu.shutdown()
            self.sunucu = None


SAYFA = r"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Satranç Kamera</title>
<style>
 body{margin:0;background:#161512;color:#e0e0e0;font-family:system-ui,Segoe UI,Arial,sans-serif}
 .kap{display:flex;flex-wrap:wrap;gap:16px;padding:12px;justify-content:center}
 .sol{width:min(92vw,560px)} .sag{width:min(92vw,420px)}
 .oyuncu{display:flex;justify-content:space-between;align-items:center;background:#262421;padding:6px 10px;font-size:18px}
 .saat{font-family:monospace;font-size:24px;padding:2px 10px;border-radius:4px;background:#3a3835}
 .saat.akan{background:#2e7d32;color:#fff}
 .tahta{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;width:100%;user-select:none}
 .k{display:flex;align-items:center;justify-content:center;font-size:min(9vw,52px);line-height:1;position:relative}
 .k.a{background:#f0d9b5;color:#000}.k.k2{background:#b58863;color:#000}
 .k.son{box-shadow:inset 0 0 0 100px rgba(155,199,0,.41)}.k.sah{box-shadow:inset 0 0 18px 6px #e00}
 .k .ko{position:absolute;left:2px;bottom:1px;font-size:10px;opacity:.6}
 .k .kirmizi{position:absolute;right:4px;top:4px;width:12px;height:12px;border-radius:50%;background:#e00;border:2px solid #fff}
 .menu{position:fixed;background:#262421;border:1px solid #666;border-radius:6px;padding:4px;z-index:9;display:none;min-width:240px;box-shadow:0 4px 16px #000a}
 .menu div{padding:6px 10px;cursor:pointer} .menu div:hover{background:#3a3835} .menu .bas{color:#aaa;cursor:default;font-size:13px}
 .menu .bas:hover{background:none} .menu .taslar{display:flex;gap:3px;padding:3px 10px;align-items:center;cursor:default} .menu .taslar:hover{background:none}
 .menu .taslar b{width:44px;font-weight:normal;font-size:13px;color:#aaa}
 .menu .taslar span{font-size:30px;cursor:pointer;padding:0 3px;border-radius:4px;background:#f0d9b5;color:#000}
 .menu .taslar span:hover{background:#9bc700}
 .uyari{background:#b71c1c;color:#fff;font-weight:bold;padding:8px;margin:6px 0;display:none}
 .mesaj{padding:6px 2px;min-height:2.4em}
 .hamleler{background:#262421;font-family:monospace;color:#ffe066;padding:8px;height:220px;overflow:auto;font-size:16px}
 button{background:#3a3835;color:#fff;border:1px solid #555;border-radius:4px;padding:9px 10px;margin:3px;font-size:15px;cursor:pointer}
 button:hover{background:#4a4845} .dugmeler{display:flex;flex-wrap:wrap}
 img{width:100%;display:none;margin-top:8px} a{color:#7fb3ff}
 .pin{position:fixed;inset:0;background:#000c;display:none;align-items:center;justify-content:center}
 .pin div{background:#262421;padding:24px;border-radius:8px;text-align:center}
 input{font-size:18px;padding:6px;width:9em}
 .kucuk{font-size:13px;opacity:.75} #viddug.kayitta{background:#a02c22} select{font-size:15px;padding:7px;background:#3a3835;color:#fff;border:1px solid #555;border-radius:4px}
</style></head><body>
<div class="kap">
 <div class="sol">
  <div class="oyuncu"><span id="ust_ad">Siyah</span><span class="saat" id="ust_saat">--:--</span></div>
  <div class="tahta" id="tahta"></div>
  <div class="oyuncu"><span id="alt_ad">Beyaz</span><span class="saat" id="alt_saat">--:--</span></div>
  <img id="kamera" alt="kamera">
 </div>
 <div class="sag">
  <div class="uyari" id="uyari"></div>
  <div id="terfisor" role="group" style="display:none;position:fixed;top:0;left:0;right:0;z-index:5;background:#1d4e89;padding:8px"></div>
  <div class="mesaj" id="mesaj">Bağlanıyor...</div>
  <div class="kucuk" id="saatdurum"></div>
  <div class="dugmeler" id="saatsatir" style="display:none"><button id="saatdurdur">Saati durdur</button><button id="saatduzelt">Saati düzelt</button></div>
  <div class="hamleler" id="hamleler"></div>
  <div class="dugmeler">
   <button data-tus="b">Tahtayı bul</button>
   <button id="geri">Geri al</button>
   <button id="duraklat">Duraklat</button>
   <button id="elle">Elle hamle</button>
   <button id="kirmizi">Kırmızıları öğren</button>
   <button data-tus="v">Terfi: Vezir</button><button data-tus="k">Kale</button>
   <button data-tus="f">Fil</button><button data-tus="a">At</button>
   <button id="yeni">Yeni oyun</button>
   <button id="duzelt">Tahtayı düzelt</button>
   <button id="fen">Konum gir (FEN)</button>
   <button id="pgn">PGN indir</button>
   <button id="kamdug">Kamerayı göster</button>
   <button id="cevir">Tahtayı çevir</button>
   <button id="ayardug">Ayarlar</button>
   <button id="lichessdug">Lichess'e gönder</button>
   <button id="sonucdug">Sonuç gir</button>
  </div>
  <div id="videosatir" class="dugmeler" style="display:none;align-items:center;margin-top:4px">
   <button id="viddug">● Video kaydını başlat</button>
   <label>Çözünürlük <select id="vidcoz"><option value="480">480p (küçük dosya)</option><option value="720">720p</option><option value="1080">1080p (en net)</option></select></label>
   <button id="vidlisdug">Videolar</button>
  </div>
  <div id="vidhata" role="status" style="color:#ff9d8f"></div>
  <div id="vidkutu" style="display:none;background:#262421;padding:10px;margin-top:8px"><h3 style="margin:4px 0">Videolar</h3><div id="vidlis"></div></div>
  <div id="lichesskutu" style="display:none;background:#262421;padding:10px;margin-top:8px">
   <h3 style="margin:4px 0">Lichess'e gönder</h3>
   <label>Gecikme <select id="l_gecikme"><option value="0">Gecikmesiz</option><option value="60">1 dakika</option>
    <option value="300">5 dakika</option><option value="600">10 dakika</option><option value="900">15 dakika</option>
    <option value="1800">30 dakika</option></select></label>
   <button id="l_gonder">Bu oyunu canlı gönder</button> <button id="l_durdur">Gönderimi durdur</button>
   <h4 style="margin:10px 0 4px">Kayıtlı oyunlar (arşiv)</h4>
   <div id="l_oyunlar" class="kucuk">Yükleniyor...</div>
   <p class="kucuk">Her gönderim Lichess yayınınızda yeni bir tur ("Oyun N") açar. Jeton ve görünürlük Ayarlar'dan.</p>
  </div>
  <div id="ayarkutu" style="display:none;background:#262421;padding:10px;margin-top:8px">
   <h3 style="margin:4px 0">Ayarlar</h3>
   <label>Etkinlik<br><input id="a_etkinlik" placeholder="ör. Okul Turnuvası 2026"></label><br>
   <label>Tur <input id="a_tur" style="width:4em"></label> <label>Masa no <input id="a_masa" style="width:4em"></label><br>
   <label>Yer<br><input id="a_yer"></label><br>
   <label>Beyaz oyuncu<br><input id="a_beyaz_adi"></label><br>
   <label>Siyah oyuncu<br><input id="a_siyah_adi"></label><br>
   <label>Beyaz taşlar ekranda<br><select id="a_beyaz"><option value="oto">Otomatik bul</option><option value="alt">Altta</option><option value="ust">Üstte</option><option value="sol">Solda</option><option value="sag">Sağda</option></select></label><br>
   <label>Başlangıç konumu<br><select id="a_baslangic"><option value="yeni">Yeni oyun</option><option value="devam">Önceki oyuna devam</option><option value="fen">Bu konumdan (FEN)</option></select></label><br>
   <label>FEN<br><input id="a_fen" style="width:95%"></label><br>
   <label><input type="checkbox" id="a_hemen"> Tahta durunca kendisi öğrensin</label><br>
   <label><input type="checkbox" id="a_yuksek"> Yüksek kamera çözünürlüğü (1280x720, yavaş)</label><br>
   <h3 style="margin:10px 0 4px">Saat</h3>
   <select id="a_saat_modu" aria-label="Saat"><option value="oto">Satranç saatini kameradan oku</option><option value="sanal">Sanal saat (hamle yapıldıkça işler)</option><option value="yok">Saat yok</option></select><br>
   <label>Süre (10 = dakika, ya da 1:30:00) <input id="a_saat_sure" style="width:5em"></label><br>
   <label>Hamle başına ekleme (sn) <input id="a_saat_ekleme" type="number" min="0" max="600" style="width:4em"></label><br>
   <h3 style="margin:10px 0 4px">Lichess</h3>
   <label>Jeton (study:write) <span id="a_jeton_durum" class="kucuk"></span><br><input id="a_jeton" type="password" placeholder="değiştirmek için yeni jeton yapıştırın" style="width:95%"></label><br>
   <a href="https://lichess.org/account/oauth/token/create?scopes[]=study:write&description=Satranc+Kamera" target="_blank">Lichess'ten jeton al</a><br>
   <label>Yayını kimler görsün<br><select id="a_gorunurluk"><option value="public">Herkese açık</option><option value="unlisted">Yalnız bağlantıyı bilenler</option><option value="private">Yalnız ben</option></select></label><br>
   <button id="ayarkaydet">Kaydet</button> <span id="ayarsonuc" class="kucuk"></span>
   <p class="kucuk">Oyuncu adları ve turnuva bilgileri hemen geçerli olur; Lichess'e gönderim "Lichess'e gönder" düğmesiyle, elle; yön, başlangıç ve çözünürlük bir sonraki Başlat'ta.</p>
  </div>
  <p id="yayin" class="kucuk"></p>
  <p class="kucuk">Telefondaki maç. Bu sayfa telefondaki uygulamaya bağlıdır; telefon ve bilgisayar aynı Wi-Fi'da olmalı.</p>
 </div>
</div>
<div class="menu" id="karemenu"></div>
<div class="pin" id="pinkutu"><div>
 <p>Telefonda Diğer &gt; Bilgisayardan yönet'te görünen PIN:</p>
 <input id="pingir" inputmode="numeric" maxlength="4"> <button id="pintamam">Tamam</button>
 <p class="kucuk" id="pinhata"></p></div></div>
<script>
const TAS={K:'\u2654',Q:'\u2655',R:'\u2656',B:'\u2657',N:'\u2658',P:'\u2659',k:'\u265A',q:'\u265B',r:'\u265C',b:'\u265D',n:'\u265E',p:'\u265F'};
const adresPin=new URLSearchParams(location.search).get('pin'); if(adresPin){localStorage.setItem('pin',adresPin);history.replaceState(null,'','/');}
let pin=localStorage.getItem('pin')||'', cevrik=false, kameraAcik=false, son=null, duraklatildi=false;
const $=id=>document.getElementById(id);
function pinSor(h){$('pinkutu').style.display='flex';$('pinhata').textContent=h||'';$('pingir').focus();}
$('pintamam').onclick=()=>{pin=$('pingir').value.trim();localStorage.setItem('pin',pin);$('pinkutu').style.display='none';yenile();};
async function iste(yol,secenek){secenek=secenek||{};secenek.headers=Object.assign({'X-Pin':pin},secenek.headers||{});
 const r=await fetch(yol,secenek); if(r.status==403){pinSor('PIN yanlış.');throw 'pin';} return r;}
async function komut(tur,veri){try{await iste('/komut',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tur:tur,veri:veri})});setTimeout(yenile,300);}catch(e){}}
function kareAdi(f,r){return 'abcdefgh'[f]+(r+1);}
function ciz(d){
 const t=$('tahta'); t.innerHTML='';
 const fen=(d.fen_simdi||'8/8/8/8/8/8/8/8 w - - 0 1').split(' ')[0].split('/');
 const izgara=[]; for(const s of fen){const sat=[];for(const c of s){if(/\d/.test(c))for(let i=0;i<+c;i++)sat.push('');else sat.push(c);}izgara.push(sat);}
 const sonH=d.son_hamle||[], sah=d.sah_kare;
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){
  const r=cevrik?i:7-i, f=cevrik?7-j:j, kno=r*8+f;
  const e=document.createElement('div'); e.className='k '+(((r+f)%2)?'a':'k2');
  if(sonH.includes(kno))e.classList.add('son'); if(sah===kno)e.classList.add('sah');
  const tas=izgara[7-r][f]; e.textContent=tas?TAS[tas]+'\uFE0E':'';
  if((d.uyumsuz||[]).includes(kno)){const n=document.createElement('span');n.className='kirmizi';n.title='Kamera burada kayittan farkli bir sey goruyor';e.appendChild(n);}
  e.addEventListener('contextmenu',ev=>{ev.preventDefault();kareMenusu(kno,ev.clientX,ev.clientY);});
  let bas=null; e.addEventListener('touchstart',ev=>{const t=ev.touches[0];bas=setTimeout(()=>kareMenusu(kno,t.clientX,t.clientY),600);},{passive:true});
  e.addEventListener('touchend',()=>clearTimeout(bas)); e.addEventListener('touchmove',()=>clearTimeout(bas));
  if(j==0||i==7){const k=document.createElement('span');k.className='ko';k.textContent=(i==7?'abcdefgh'[f]:'')+(j==0?(r+1):'');e.appendChild(k);}
  t.appendChild(e);}
 const ust=cevrik?'beyaz':'siyah', alt=cevrik?'siyah':'beyaz';
 $('ust_ad').textContent=d[ust+'_adi']||ust; $('alt_ad').textContent=d[alt+'_adi']||alt;
 $('ust_saat').textContent=d['saat_'+ust]||'--:--'; $('alt_saat').textContent=d['saat_'+alt]||'--:--';
 $('ust_saat').className='saat'+(d.saat_akan==ust?' akan':''); $('alt_saat').className='saat'+(d.saat_akan==alt?' akan':'');
}
// Terfi: kamera tasin turunu goremez, vezir yazilir; hemen sorulur. Cevaplaninca ya da oyun ilerleyince kapanir.
let terfiBitti='', terfiAcik='';
function terfiSor(t){const k=$('terfisor'), iz=t?t.no+t.kare:'';
 if(!t||t.sonra>=4||t.tas!=='q'||iz===terfiBitti){k.style.display='none';terfiAcik='';return;}
 if(iz===terfiAcik)return; terfiAcik=iz; k.innerHTML='';
 const b=document.createElement('div');b.textContent=t.kare+' terfisi: tahtadaki taş hangisi?';b.style.fontWeight='bold';k.appendChild(b);
 for(const [tus,h,ad] of [['v','Q','Vezir'],['k','R','Kale'],['f','B','Fil'],['a','N','At']]){const d=document.createElement('button');
  d.textContent=TAS[t.beyaz?h:h.toLowerCase()]+'\uFE0E '+ad;d.style.cssText='font-size:18px;padding:8px 12px;margin:6px 6px 0 0';
  d.onclick=()=>{terfiBitti=iz;k.style.display='none';if(tus!=='v')komut('tus',tus);};k.appendChild(d);}
 k.style.display='block';}
async function yenile(bekle){
 if(!pin){pinSor();return;}
 try{const r=await iste('/durum'+(bekle===true&&son&&son.degisim!==undefined?'?bekle='+son.degisim:'')); const d=await r.json(); son=d;
  ciz(d);
  const u=d.uyari; if(u&&u.length>=2){$('uyari').style.display='block';$('uyari').textContent=u[0]+': '+(u[1]||[]).join(' ');}else $('uyari').style.display='none';
  terfiSor(d.terfi);
  $('mesaj').textContent=d.mesaj||'';
  $('saatdurum').textContent=(d.saat||'').startsWith('Saat:')?d.saat:'';
  $('saatsatir').style.display=d.saat_modu==='sanal'?'flex':'none'; $('saatdurdur').textContent=d.saat_durdu?'Saati başlat':'Saati durdur';
  const h=$('hamleler'), alt=h.scrollTop+h.clientHeight>=h.scrollHeight-5;
  h.textContent=(d.hamle_satirlari||[]).join('\n')+(d.sonuc?'\n'+d.sonuc:''); h.style.whiteSpace='pre'; if(alt)h.scrollTop=h.scrollHeight;
  duraklatildi=!!d.duraklat; $('duraklat').textContent=duraklatildi?'Devam':'Duraklat';
  videoYaz(d.kayit);
  const y=d.yayin; $('yayin').innerHTML='';
  if(y&&(y.url||y.mesaj)){ if(y.url){const a=document.createElement('a');a.href=y.url;a.target='_blank';a.textContent='Lichess canlı yayın';$('yayin').appendChild(a);$('yayin').appendChild(document.createTextNode(' · '));}
   $('yayin').appendChild(document.createTextNode(y.mesaj||''));}
 }catch(e){ if(e!=='pin')$('mesaj').textContent='Telefona ulaşılamıyor. Uygulama açık ve aynı Wi-Fi\'da mı?'; }
}
async function kamera(){ if(!kameraAcik)return;
 try{const r=await iste('/goruntu.jpg'+(cevrik?'?cevrik=1':'')); if(r.status==200){const b=await r.blob(); const eski=$('kamera').src; $('kamera').src=URL.createObjectURL(b); if(eski)URL.revokeObjectURL(eski);}}catch(e){}
 setTimeout(kamera,700);}
document.querySelectorAll('[data-tus]').forEach(b=>b.onclick=()=>komut('tus',b.dataset.tus));
$('geri').onclick=()=>{if(confirm('Son kaydedilen hamle silinsin mi?'))komut('tus','u');};
$('duraklat').onclick=()=>komut('duraklat',!duraklatildi);
$('elle').onclick=()=>{const s=prompt('Hamle (örn. Nf3, e4, O-O):');if(s)komut('hamle',s.trim());};
$('kirmizi').onclick=()=>komut('kare',null);
$('yeni').onclick=()=>{if(confirm('Yeni oyun başlasın mı? Önceki oyun arşive kaydedilir.'))komut('yeni_oyun',null);};
$('fen').onclick=()=>{const f=prompt('FEN:');if(!f)return;const p=f.trim().split(' ');komut('fen',[f.trim(),p[1]==='b'?'siyah':'beyaz']);};
$('pgn').onclick=()=>{location.href='/oyun.pgn?pin='+encodeURIComponent(pin);};
$('kamdug').onclick=()=>{kameraAcik=!kameraAcik;$('kamera').style.display=kameraAcik?'block':'none';$('kamdug').textContent=kameraAcik?'Kamerayı gizle':'Kamerayı göster';kamera();};
$('duzelt').onclick=()=>{if(!son||!son.fen_simdi)return;
 tahtaDuzelt({baslik:'Tahtayı düzelt',fen:son.fen_simdi,cevrik:cevrik,resim:'/goruntu.jpg?pin='+encodeURIComponent(pin)+(cevrik?'&cevrik=1':''),canli:()=>son.fen_simdi,
  uygula:async f=>{try{const r=await iste('/komut',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tur:'konum',veri:f})});
   if(!r.ok)return (await r.json()).hata;setTimeout(yenile,400);return '';}catch(e){return 'Telefona ulaşılamadı.';}}});};
$('cevir').onclick=()=>{cevrik=!cevrik;if(son)ciz(son);};
function kareMenusu(kno,x,y){
 const m=$('karemenu'), ad='abcdefgh'[kno%8]+(Math.floor(kno/8)+1); m.innerHTML='';
 const satir=(metin,fn,sinif)=>{const e=document.createElement('div');e.textContent=metin;if(sinif)e.className=sinif;if(fn)e.onclick=()=>{m.style.display='none';fn();};m.appendChild(e);};
 satir(ad+' karesi: kayıt yanlış, gerçekte ne var?',null,'bas');
 satir('Boş',()=>komut('duzenle',[kno,null]));
 for(const harfler of ['KQRBNP','kqrbnp']){const t=document.createElement('div');t.className='taslar';
  const et=document.createElement('b');et.textContent=harfler==='KQRBNP'?'Beyaz':'Siyah';t.appendChild(et);
  for(const h of harfler){const s=document.createElement('span');s.textContent=TAS[h]+'\uFE0E';s.title=(h===h.toUpperCase()?'Beyaz ':'Siyah ')+({K:'şah',Q:'vezir',R:'kale',B:'fil',N:'at',P:'piyon'})[h.toUpperCase()];
   s.onclick=()=>{m.style.display='none';komut('duzenle',[kno,h]);};t.appendChild(s);} m.appendChild(t);}
 satir('Kayıt doğru, kamera '+ad+' karesini yanlış görüyor: yeniden öğren',()=>komut('kare',kno));
 satir('Tüm kırmızı kareleri yeniden öğren',()=>komut('kare',null));
 satir('Kapat',()=>{});
 m.style.display='block'; m.style.left=Math.min(x,innerWidth-m.offsetWidth-8)+'px'; m.style.top=Math.min(y,innerHeight-m.offsetHeight-8)+'px';}
document.addEventListener('click',ev=>{if(!$('karemenu').contains(ev.target))$('karemenu').style.display='none';});
async function ayarlariGetir(){try{const r=await iste('/ayarlar');const a=await r.json();
 for(const k of ['beyaz_adi','siyah_adi','beyaz','baslangic','fen','lichess_gorunurluk','etkinlik','tur','masa','yer','saat_modu','saat_sure','saat_ekleme'])
  {const e=$(k==='lichess_gorunurluk'?'a_gorunurluk':'a_'+k); if(e&&a[k]!==undefined)e.value=a[k];}
 $('a_hemen').checked=!!a.hemen; $('a_yuksek').checked=a.cozunurluk==='yuksek';
 $('a_jeton_durum').textContent=a.jeton_var?('(kayıtlı: …'+a.jeton_sonu+')'):'(girilmemiş)'; $('a_jeton').value='';
}catch(e){}}
async function saatKomut(v){try{const r=await iste('/komut',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tur:'saat',veri:v})});
 if(!r.ok)alert((await r.json()).hata);setTimeout(yenile,300);}catch(e){}}
$('saatdurdur').onclick=()=>saatKomut({durdu:!(son&&son.saat_durdu)});
$('saatduzelt').onclick=()=>{if(!son)return;const b=prompt('Beyazın süresi (dk:sn ya da sa:dk:sn):',son.saat_beyaz||'');if(!b)return;
 const s=prompt('Siyahın süresi (dk:sn ya da sa:dk:sn):',son.saat_siyah||'');if(!s)return;saatKomut({beyaz:b.trim(),siyah:s.trim()});};
$('sonucdug').onclick=()=>{const s=prompt('Sonuç: 1-0, 0-1, 1/2-1/2 (silmek için *)', son&&son.sonuc||'');
 if(s===null)return; const t=s.trim().replace('½-½','1/2-1/2'); if(['1-0','0-1','1/2-1/2','*'].includes(t))komut('sonuc',t); else alert('Geçersiz sonuç');};
$('lichessdug').onclick=()=>{const k=$('lichesskutu');k.style.display=k.style.display==='none'?'block':'none';if(k.style.display==='block')oyunlariGetir();};
$('l_gonder').onclick=()=>komut('lichess_gonder',+$('l_gecikme').value);
$('l_durdur').onclick=()=>komut('lichess_durdur',null);
async function oyunlariGetir(){try{const r=await iste('/oyunlar');const l=await r.json();const k=$('l_oyunlar');k.innerHTML='';
 if(!l.length){k.textContent='Kayıtlı oyun yok.';return;}
 for(const o of l){const s=document.createElement('div');s.style.margin='3px 0';const b=document.createElement('button');b.textContent='Gönder';
  b.onclick=()=>{if(confirm(o.ad+' ('+o.ozet+') Lichess\'e gönderilsin mi?'))komut('lichess_dosya',o.yol);};
  const ind=document.createElement('button');ind.textContent='PGN indir';
  ind.onclick=()=>{location.href='/arsiv.pgn?pin='+encodeURIComponent(pin)+'&yol='+encodeURIComponent(o.yol);};
  s.appendChild(b);s.appendChild(ind);s.appendChild(document.createTextNode(' '+o.ad+' · '+o.ozet));k.appendChild(s);}}catch(e){}}
$('ayardug').onclick=()=>{const k=$('ayarkutu');k.style.display=k.style.display==='none'?'block':'none';if(k.style.display==='block')ayarlariGetir();};
$('ayarkaydet').onclick=async()=>{const v={etkinlik:$('a_etkinlik').value,tur:$('a_tur').value,masa:$('a_masa').value,yer:$('a_yer').value,beyaz_adi:$('a_beyaz_adi').value,siyah_adi:$('a_siyah_adi').value,beyaz:$('a_beyaz').value,
 baslangic:$('a_baslangic').value,fen:$('a_fen').value,hemen:$('a_hemen').checked,cozunurluk:$('a_yuksek').checked?'yuksek':'dusuk',
 lichess_gorunurluk:$('a_gorunurluk').value,saat_modu:$('a_saat_modu').value,saat_sure:$('a_saat_sure').value.trim(),saat_ekleme:$('a_saat_ekleme').value};
 if($('a_jeton').value.trim())v.lichess_jeton=$('a_jeton').value.trim();
 try{await iste('/ayarlar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
  $('ayarsonuc').textContent='Kaydedildi, telefona gönderildi.';setTimeout(ayarlariGetir,1500);}catch(e){$('ayarsonuc').textContent='Gönderilemedi.';}};
let kayitta=false;
function videoYaz(k){$('videosatir').style.display=k?'flex':'none';if(!k)return;
 if(kayitta&&!k.acik&&$('vidkutu').style.display!=='none')setTimeout(videolariGetir,1500);
 kayitta=!!k.acik;$('viddug').className=kayitta?'kayitta':'';$('viddug').textContent=kayitta?'■ Kaydı durdur '+videoSure(k.sure):'● Video kaydını başlat';
 $('vidcoz').disabled=kayitta;if(document.activeElement!==$('vidcoz'))$('vidcoz').value=k.cozunurluk;
 $('vidhata').textContent=vidHata||k.hata||'';}
let vidHata='';
async function videoKomut(tur,veri){vidHata='';try{const r=await iste('/komut',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tur:tur,veri:veri})});
 if(!r.ok)vidHata=(await r.json()).hata;}catch(e){vidHata='Telefona ulaşılamadı.';}$('vidhata').textContent=vidHata;setTimeout(yenile,400);return !vidHata;}
$('viddug').onclick=()=>videoKomut('video',!kayitta);
$('vidcoz').onchange=async()=>{const v=$('vidcoz').value;$('vidcoz').blur();try{await iste('/ayarlar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({video_cozunurluk:v})});}catch(e){}};
$('vidlisdug').onclick=()=>{const k=$('vidkutu');k.style.display=k.style.display==='none'?'block':'none';if(k.style.display==='block')videolariGetir();};
async function videolariGetir(){try{const l=await(await iste('/videolar')).json(),k=$('vidlis');k.textContent=l.length?'':'Henüz video yok.';
 for(const v of l){const s=document.createElement('div');s.style.margin='6px 0';const dug=(m,f)=>{const b=document.createElement('button');b.textContent=m;b.onclick=f;s.appendChild(b);};
  const a='/video/'+encodeURIComponent(v.ad)+'?pin='+encodeURIComponent(pin);
  s.appendChild(document.createTextNode(v.gorunen+' ('+videoBoyut(v.boyut)+')'));s.appendChild(document.createElement('br'));
  dug('▶ İzle',()=>videoIzle(v.gorunen,a));dug('Bilgisayara indir',()=>{location.href=a+'&indir=1';});
  dug('Sil',async()=>{if(confirm(v.gorunen+' telefondan silinsin mi? Geri alınamaz.')&&await videoKomut('video_sil',v.ad))videolariGetir();});
  k.appendChild(s);}}catch(e){}}
// Telefon yeni hamlede hemen yanitlar; degisiklik yoksa 0,8 sn'de bir (saatler icin) yanit gelir
(async function dongu(){const t=Date.now();if(pin)await yenile(true);else if($('pinkutu').style.display!=='flex')pinSor();
 setTimeout(dongu,son&&son.degisim!==undefined&&$('pinkutu').style.display!=='flex'?Math.max(50,150-(Date.now()-t)):800);})();
</script></body></html>
"""

# Tahtayi serbestce duzeltme penceresi: bu sayfada ve coklu_masa.py'de ortak kullanilir.
# tahtaDuzelt({baslik, fen, cevrik, resim: adres ya da null, canli: ()=>fen, uygula: async fen=>hata metni ya da ''})
DUZENLEYICI = r"""
<style>
 #duzpen{background:#262421;color:#e0e0e0;border:1px solid #666;border-radius:8px;width:min(880px,96vw);padding:16px;box-sizing:border-box} #duzpen::backdrop{background:#000b}
 #duzpen h2{font-size:18px;margin:0 0 4px} #duzpen p{margin:4px 0 10px} #duzpen .duzic{display:flex;flex-wrap:wrap;gap:16px} #duzpen .duzsol{flex:1 1 300px;max-width:480px;min-width:0} #duzpen .duzsag{flex:1 1 240px;min-width:0}
 #duztahta{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;container-type:inline-size;user-select:none;touch-action:none}
 #duztahta div{display:flex;align-items:center;justify-content:center;aspect-ratio:1;font-size:10.5cqw;line-height:1;color:#000;background:#b58863;cursor:pointer;overflow:hidden;position:relative}
 #duztahta div.a{background:#f0d9b5} #duztahta div.degisti{box-shadow:inset 0 0 0 3px #1565c0}
 #duztahta small{position:absolute;left:2px;bottom:1px;font-size:10px;opacity:.65}
 .duztas{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin:4px 0} #duzpen .duztas button{font-size:28px;line-height:1.1;padding:3px 0;margin:0;background:#f0d9b5;color:#000;border:2px solid transparent}
 #duzpen button.secili{outline:3px solid #7fb3ff;outline-offset:1px} #duzresim{width:100%;margin-top:10px;display:none} #duzhata{color:#ff9d8f;min-height:1.3em}
 #duzpen .duzalt{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px} #duzuygula{background:#2e7d32}
</style>
<dialog id="duzpen"><h2 id="duzbaslik"></h2><p>Taşı seçip kareye tıklayın ya da tahtadaki taşı sürükleyin. Değiştirdiğiniz kareler mavi çerçeveli görünür.</p>
 <div class="duzic"><div class="duzsol"><div id="duztahta"></div></div>
 <div class="duzsag"><div class="duztas" id="duzbeyaz"></div><div class="duztas" id="duzsiyah"></div>
  <button id="duzbos">Kareyi boşalt</button>
  <p>Sıra: <label><input type="radio" name="duzsira" value="w" style="width:auto"> Beyazda</label> <label><input type="radio" name="duzsira" value="b" style="width:auto"> Siyahta</label></p>
  <div class="duzalt"><button id="duzgeri">Değişiklikleri sil</button><button id="duzbas">Başlangıç dizilişi</button><button id="duztemiz">Tahtayı boşalt</button></div>
  <p id="duzhata" role="alert"></p><div class="duzalt"><button id="duzuygula">Uygula</button><button id="duzvaz">Vazgeç</button></div>
  <img id="duzresim" alt="Telefonun gördüğü tahta"></div></div></dialog>
<script>
(()=>{
 const T={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'},AD={k:'şah',q:'vezir',r:'kale',b:'fil',n:'at',p:'piyon'};
 const g=i=>document.getElementById(i),pen=g('duzpen'); let o=null,ilk=[],k=[],alet='',bas=null,zaman=null;
 const oku=f=>{const d=Array(64).fill('');f.split(' ')[0].split('/').forEach((s,i)=>{let x=0;for(const c of s){if(/\d/.test(c))x+=+c;else d[(7-i)*8+x++]=c;}});return d;};
 const yaz=d=>{const s=[];for(let r=7;r>=0;r--){let t='',b=0;for(let f=0;f<8;f++){const c=d[r*8+f];if(c){if(b)t+=b;b=0;t+=c;}else b++;}s.push(t+(b||''));}return s.join('/');};
 const kareler=[];
 for(let i=0;i<64;i++){const e=document.createElement('div');g('duztahta').append(e);kareler.push(e);}
 const no=i=>{const r=i>>3,f=i%8;return o.cevrik?r*8+7-f:(7-r)*8+f;};
 function ciz(){kareler.forEach((e,i)=>{const n=no(i),r=n>>3,f=n%8;e.className=((r+f)%2?'a':'')+(k[n]!==ilk[n]?' degisti':'');e.textContent=k[n]?T[k[n]]+'\uFE0E':'';e.dataset.no=n;
   if(i%8==0||i>=56){const s=document.createElement('small');s.textContent=(i>=56?'abcdefgh'[f]:'')+(i%8==0?r+1:'');e.append(s);}});
  pen.querySelectorAll('[data-alet]').forEach(b=>{b.classList.toggle('secili',b.dataset.alet===alet);b.setAttribute('aria-pressed',b.dataset.alet===alet);});}
 const sec=a=>{alet=alet===a?null:a;ciz();};
 for(const [y,h] of [['duzbeyaz','KQRBNP'],['duzsiyah','kqrbnp']])for(const c of h){const b=document.createElement('button');b.textContent=T[c]+'\uFE0E';b.dataset.alet=c;b.title=b.ariaLabel=(c<'a'?'Beyaz ':'Siyah ')+AD[c.toLowerCase()];b.onclick=()=>sec(c);g(y).append(b);}
 g('duzbos').dataset.alet='';g('duzbos').onclick=()=>sec('');
 const kareNo=ev=>{const e=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('#duztahta>div');return e?+e.dataset.no:null;};
 g('duztahta').onpointerdown=ev=>{bas=kareNo(ev);ev.preventDefault();};
 g('duztahta').oncontextmenu=ev=>{ev.preventDefault();const n=kareNo(ev);if(n!=null){k[n]='';ciz();}};
 pen.addEventListener('pointerup',ev=>{if(bas==null||ev.button)return;const son=kareNo(ev),b=bas;bas=null;
  if(son!=null&&son!==b){if(k[b]){k[son]=k[b];k[b]='';}}      // surukleme
  else if(son===b&&alet!=null)k[b]=k[b]===alet?'':alet;
  else if(son==null)k[b]='';                                   // tahtanin disina birakilan tas kalkar
  g('duzhata').textContent='';ciz();});
 g('duzgeri').onclick=()=>{k=[...ilk];ciz();};g('duztemiz').onclick=()=>{k=Array(64).fill('');ciz();};
 g('duzbas').onclick=()=>{k=oku('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');pen.querySelector('[value=w]').checked=true;ciz();};
 g('duzvaz').onclick=()=>pen.close();pen.onclose=()=>{clearInterval(zaman);g('duzresim').removeAttribute('src');};
 g('duzuygula').onclick=async()=>{const say=c=>k.filter(x=>x===c).length,h=g('duzhata');
  if(say('K')!==1||say('k')!==1){h.textContent='Tahtada bir beyaz, bir siyah şah olmalı.';return;}
  if(k.some((c,i)=>c.toLowerCase()==='p'&&(i<8||i>55))){h.textContent='1. ve 8. sırada piyon olamaz.';return;}
  const simdi=o.canli();if(simdi&&simdi!==o.fen&&!confirm('Siz düzeltirken kayda yeni hamle yazıldı. Yine de bu konum uygulansın mı?'))return;
  g('duzuygula').disabled=true;h.textContent='Uygulanıyor...';
  const hata=await o.uygula(yaz(k)+' '+pen.querySelector('[name=duzsira]:checked').value);
  g('duzuygula').disabled=false;h.textContent=hata||'';if(!hata)pen.close();};
 window.tahtaDuzelt=s=>{o=s;ilk=oku(s.fen);k=[...ilk];alet=null;g('duzbaslik').textContent=s.baslik;g('duzhata').textContent='';
  pen.querySelector(`[name=duzsira][value=${s.fen.split(' ')[1]==='b'?'b':'w'}]`).checked=true;
  const im=g('duzresim');im.style.display='none';im.onload=()=>{im.style.display='block';};im.onerror=()=>{im.style.display='none';};
  const tazele=()=>{if(s.resim)im.src=s.resim+(s.resim.includes('?')?'&':'?')+'t='+Date.now();};tazele();zaman=setInterval(tazele,1500);ciz();pen.showModal();};
})();
</script>
"""
SAYFA = SAYFA.replace("</body>", DUZENLEYICI + video.OYNATICI + "</body>")
