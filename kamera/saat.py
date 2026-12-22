"""Satranc saati (DGT 2010 vb. 7 segment LCD) okuma - Faz 2.

Kamera tahtayla birlikte saati de goruyorsa:
  * saat_bul(): tahtanin disinda kalan, koyu cerceveli acik gri LCD ekrani bulur
  * lcd_oku(): ekrani dondurur, iki gostergenin rakamlarini 7 segment olarak cozer
  * SaatOkuyucu: her birkac karede okur, titresimi eler (ayni okuma 3 kez), hangi gostergenin
    beyaza ait oldugunu tahtanin konumundan bulur, yanip sonen iki noktadan hangi saatin aktigini
    anlar ve H:MM / M:SS bicimini sureklilikten cozer.
Saniye: DGT 2010 20 dakikanin ustunde H:MM gosterir (saniye yok), altinda M:SS.
"""
import cv2
import numpy as np

DESEN = {  # a b c d e f g
 0:(1,1,1,1,1,1,0),1:(0,1,1,0,0,0,0),2:(1,1,0,1,1,0,1),3:(1,1,1,1,0,0,1),4:(0,1,1,0,0,1,1),
 5:(1,0,1,1,0,1,1),6:(1,0,1,1,1,1,1),7:(1,1,1,0,0,0,0),8:(1,1,1,1,1,1,1),9:(1,1,1,1,0,1,1)}
# 6/7/9 farkli cizimler
EK = {6:[(0,0,1,1,1,1,1)],7:[(1,1,1,0,0,1,0)],9:[(1,1,1,0,0,1,1)]}
BOLGE = {'a':(.25,.75,0,.18),'b':(.68,1,.1,.45),'c':(.68,1,.55,.9),'d':(.25,.75,.82,1),
         'e':(0,.32,.55,.9),'f':(0,.32,.1,.45),'g':(.25,.75,.41,.59)}
# Cok kucuk ekranda (dusuk cozunurluk, uzak kamera) kalin gorunen cizgiler komsu bolgeye tasar:
# segmentlerin yalniz cekirdegine bakilir.
BOLGE_DAR = {'a':(.3,.7,0,.15),'b':(.72,1,.15,.4),'c':(.72,1,.6,.85),'d':(.3,.7,.85,1),
             'e':(0,.28,.6,.85),'f':(0,.28,.15,.4),'g':(.3,.7,.43,.57)}
KUCUK_EKRAN = 15   # px: LCD'nin kisa kenari bundan kucukse dar bolgeler kullanilir

def rakam_coz(b, bolge=None):
    bolge = bolge or BOLGE
    h,w=b.shape
    v=[]
    for k in 'abcdefg':
        x0,x1,y0,y1=bolge[k]
        r=b[int(y0*h):max(int(y1*h),int(y0*h)+1), int(x0*w):max(int(x1*w),int(x0*w)+1)]
        v.append(r.mean()/255.0)
    v=np.array(v); acik=(v>0.22).astype(int)
    en,ed=None,99
    for d,p in DESEN.items():
        for q in [p]+EK.get(d,[]):
            dd=int(np.sum(np.abs(acik-np.array(q))))
            if dd<ed: en,ed=d,dd
    return (en if ed <= 2 else None), ed

def yarim_oku(b, bant, bolge=None):
    """b: bir ekranin ikili goruntusu. donus: (rakamlar, iki_nokta_var, toplam_hata)"""
    y0,y1=bant; H=y1-y0
    pay=int(H*0.1)
    ic=b[max(0,y0-pay):y1+pay]
    n,lab,st,_=cv2.connectedComponentsWithStats(ic,connectivity=8)
    parca=[];kucuk=[]
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if a<=4: continue
        if (y<=1 or y+h>=ic.shape[0]-1) and w>2*h: continue  # ekran kenar cizgisi
        if h<0.3*H and w<0.3*H: kucuk.append((x,y,w,h))
        parca.append([x,x+w,[i],y,y+h])
    parca.sort()
    grup=[]
    for t in parca:
        if grup:
            g=grup[-1]; ort=min(g[1],t[1])-max(g[0],t[0])
            if ort>=-1:
                g[0]=min(g[0],t[0]); g[1]=max(g[1],t[1]); g[2]+=t[2]
                g[3]=min(g[3],t[3]); g[4]=max(g[4],t[4]); continue
        grup.append(t)
    grup=[g for g in grup if g[4]-g[3]>=0.6*H]
    secilen=[]
    for g in grup:
        x0,x1,ids=g[0],g[1],g[2]
        m=np.isin(lab[:,x0:x1],ids)
        kaps=m.any(1).sum()/(g[4]-g[3])
        if x1-x0<0.3*H and kaps<0.75: continue  # nokta + simge, rakam degil
        if x1-x0<0.06*H: continue  # ince cizgi (ekran kenari / ayirici), "1" rakami daha kalindir
        secilen.append(g)
    grup=secilen
    # Dar ("1" gibi) grup: genis rakamlarla ayni hizada (ust/alt) ve onlarin cizgisi kadar kalin olmali.
    # Ekranin kenar/ayirici cizgisi ince ve rakamlarla hizasiz durur; "1" sanilirsa 0:50 -> 10:50 olur.
    genis=[g for g in grup if g[1]-g[0]>=0.3*H]
    if genis:
        ust=np.median([g[3] for g in genis]); alt=np.median([g[4] for g in genis])
        kalinlik=[]
        for g in genis:
            m=np.isin(lab[:,g[0]:g[1]],g[2])
            satir=m[int(g[3]+0.3*(g[4]-g[3])):int(g[3]+0.7*(g[4]-g[3]))]
            for r in satir[::3]:
                d=np.diff(np.concatenate(([0],r.astype(np.int8),[0])))
                kalinlik+=list(np.nonzero(d==-1)[0]-np.nonzero(d==1)[0])
        cizgi=float(np.median(kalinlik)) if kalinlik else 0.1*H
        ilk_genis=genis[0][0]
        # yalniz ilk genis rakamdan ONCE duran dar grup suphelidir (oncu "1" ya da kenar cizgisi)
        grup=[g for g in grup if g[1]-g[0]>=0.3*H or g[0]>ilk_genis or
              (g[1]-g[0]>=0.5*cizgi and abs(g[3]-ust)<=0.15*H and abs(g[4]-alt)<=0.15*H)]
    rak=[];hata=0
    for x0,x1,ids,_a,_b in grup:
        m=np.isin(lab[:,x0:x1],ids).astype(np.uint8)*255
        sat=np.nonzero(m.sum(1))[0]
        gen=x1-x0
        if gen<0.3*H:
            rak.append(1); continue
        d,e=rakam_coz(cv2.resize(m[sat[0]:sat[-1]+1],(40,70),interpolation=cv2.INTER_AREA),bolge)
        rak.append(d); hata+=e
    # iki nokta: ilk iki rakam arasinda ust uste iki kucuk leke
    iki=False
    if len(grup)>=2:
        ara=[k for k in kucuk if grup[0][1]-2<=k[0] and k[0]+k[2]<=grup[1][0]+2]
        iki=len(ara)>=2
    return rak,iki,hata

def bant_bul(b):
    sat=(b>0).sum(1).astype(float)
    W=b.shape[1]
    # rakam satirlari: genislik boyunca belirli oranda murekkep
    iy=np.nonzero(sat>0.06*W)[0]
    if len(iy)==0: return None
    # en uzun kesintisiz blok
    bl=[];s=iy[0];p=iy[0]
    for k in iy[1:]:
        if k-p>3: bl.append((s,p)); s=k
        p=k
    bl.append((s,p))
    s,p=max(bl,key=lambda t:t[1]-t[0])
    return s,p+1

def lcd_oku(gri, dondur):
    """gri: ham goruntuden kesilmis LCD (gri). dondur: cv2.ROTATE_* ya da None.
    donus: dict(sol=(rakamlar,iki), sag=(...), hata) ya da None"""
    c=cv2.rotate(gri,dondur) if dondur is not None else gri
    bolge=BOLGE_DAR if min(c.shape[:2]) < KUCUK_EKRAN else BOLGE
    olc=188.0/c.shape[0]
    c=cv2.resize(c,None,fx=olc,fy=olc,interpolation=cv2.INTER_CUBIC)
    b=cv2.adaptiveThreshold(c,255,cv2.ADAPTIVE_THRESH_MEAN_C,cv2.THRESH_BINARY_INV,41,12)
    W=b.shape[1]
    b[:, int(W*0.44):int(W*0.56)]=0
    b[:, :int(W*0.03)]=0; b[:, int(W*0.97):]=0
    sonuc={}
    toplam=0
    for ad,(x0,x1) in (('sol',(0,int(W*0.5))),('sag',(int(W*0.5),W))):
        bb=b[:,x0:x1].copy()
        bant=bant_bul(bb)
        if bant is None or bant[1]-bant[0] < 0.3*b.shape[0]: return None
        r,iki,h=yarim_oku(bb,bant,bolge)
        sonuc[ad]=(r,iki); toplam+=h
    sonuc['hata']=toplam
    return sonuc


def _bitisik_bolgeler(kare, tahta_koseler=None, alan=None):
    """LCD adaylari: dusuk doygunluklu, orta parlaklikta, cevresi koyu, uzun dikdortgen lekeler."""
    H0, W0 = kare.shape[:2]
    ox = oy = 0
    if alan is not None:
        x0, y0, x1, y1 = alan
        kare = kare[y0:y1, x0:x1]; ox, oy = x0, y0
    hsv = cv2.cvtColor(kare, cv2.COLOR_BGR2HSV)
    S, V = hsv[:, :, 1].astype(np.int16), hsv[:, :, 2].astype(np.int16)
    # Cekirdek boyutu goruntu boyuna gore (720p'de 3 ve 7 piksel): dusuk cozunurlukte LCD komsu
    # lekelerle birlesmesin. Doygunluk siniri kameraya/isiga gore degisir: birkac sinir denenir.
    k_olcek = max(3, int(round(min(H0, W0) / 100.0)) | 1)
    cekirdekler = {(3, 7), (2, k_olcek), (2, 3)}
    aday = []
    for s_sinir, (k_ac, k_kapa) in [(s_, k_) for s_ in (45, 70, 100) for k_ in sorted(cekirdekler)]:
        m = ((S < s_sinir) & (V > 70) & (V < 230)).astype(np.uint8) * 255
        if tahta_koseler is not None:
            poly = (np.array(tahta_koseler, np.float32) - [ox, oy]).astype(np.int32)
            orta = poly.mean(0)
            poly = (orta + (poly - orta) * 1.03).astype(np.int32)
            cv2.fillPoly(m, [poly], 0)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((k_ac, k_ac), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((k_kapa, k_kapa), np.uint8))
        for a in _lcd_lekeleri(m, V, kare, H0, W0, alan, ox, oy):
            if all(abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]) + abs(a[3] - b[3]) > 6 for b in aday):
                aday.append(a)
    return aday


def _lcd_lekeleri(m, V, kare, H0, W0, alan, ox, oy):
    n, _, st, _ = cv2.connectedComponentsWithStats(m)
    aday = []
    en_az = 0.0015 * H0 * W0 if alan is None else 0.05 * kare.shape[0] * kare.shape[1]
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < en_az:
            continue
        oran = max(w, h) / max(1, min(w, h))
        if not (2.3 < oran < 7) or a / (w * h) < 0.55:
            continue
        pad = max(4, min(w, h) // 8)
        xa, ya = max(0, x - pad), max(0, y - pad)
        xb, yb = min(kare.shape[1], x + w + pad), min(kare.shape[0], y + h + pad)
        halka = V[ya:yb, xa:xb].astype(np.float32)
        ic = halka[y - ya:y - ya + h, x - xa:x - xa + w].mean()
        halka[y - ya:y - ya + h, x - xa:x - xa + w] = np.nan
        if np.nanmean(halka) > 0.65 * ic:   # LCD koyu govde icinde durur
            continue
        aday.append((int(x + ox), int(y + oy), int(w), int(h)))
    return aday


DONUSLER = {"sag90": cv2.ROTATE_90_CLOCKWISE, "sol90": cv2.ROTATE_90_COUNTERCLOCKWISE,
            "duz": None, "ters": cv2.ROTATE_180}


def _gecerli(r):
    """okunan rakam dizisi bir saat degeri olabilir mi"""
    return 3 <= len(r) <= 4 and None not in r and r[-2] <= 5


def saat_bul(kare, tahta_koseler=None, alan=None):
    """Saat ekranini bul. Donus: (x, y, w, h, donus_adi) ya da None."""
    en_iyi = None
    adaylar = _bitisik_bolgeler(kare, tahta_koseler, alan)
    if alan is not None:   # elle isaretlenen dikdortgenin kendisi de denenir
        x0, y0, x1, y1 = alan
        adaylar.append((x0, y0, x1 - x0, y1 - y0))
    for (x, y, w, h) in adaylar:
        if w < 8 or h < 8:
            continue
        gri = cv2.cvtColor(kare[y:y + h, x:x + w], cv2.COLOR_BGR2GRAY)
        adlar = ["sag90", "sol90"] if h > w else ["duz", "ters"]
        for ad in adlar:
            s = lcd_oku(gri, DONUSLER[ad])
            if s is None or not (_gecerli(s["sol"][0]) and _gecerli(s["sag"][0])):
                continue
            puan = s["hata"]
            if en_iyi is None or puan < en_iyi[0]:
                en_iyi = (puan, (x, y, w, h, ad))
    return None if en_iyi is None else en_iyi[1]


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
    YENIDEN_ARA = 24     # bu kadar okuma ust uste basarisizsa ekran yeniden aranir (~6 sn)
    EN_KUCUK = 16        # px: LCD'nin kisa kenari bundan kucukse rakamlar guvenilir okunamaz (yanlis deger
                         # gostermektense okunmaz; kamerayi yaklastirin ya da yuksek cozunurluk secin)

    def __init__(self, bolge=None, alan=None, adim=3):
        self.bolge = bolge          # (x, y, w, h, donus_adi)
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
        self.__init__(None, self.alan, self.adim)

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
        if self.bolge is None:
            if self.sayac - self.son_arama < 30:
                return False
            self.son_arama = self.sayac
            self.bolge = saat_bul(kare, tahta_koseler, self.alan)
            if self.bolge is None:
                return False
            print(f"Saat ekrani bulundu: {self.bolge}")
        x, y, w, h, ad = self.bolge
        self.kucuk = min(w, h) < self.EN_KUCUK
        if self.kucuk:
            return False
        gri = cv2.cvtColor(kare[y:y + h, x:x + w], cv2.COLOR_BGR2GRAY)
        s = lcd_oku(gri, DONUSLER[ad])
        if s is None:
            self.okunamayan += 1
            if self.okunamayan > self.YENIDEN_ARA:   # el ustunde ya da saat/kamera kaydi: yeniden ara
                yeni = saat_bul(kare, tahta_koseler, self.alan)
                if yeni is not None and yeni != self.bolge:
                    print(f"Saat ekrani yeniden bulundu: {yeni}")
                    self.bolge = yeni
                self.okunamayan = 0
            return False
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
        x, y, w, h, ad = self.bolge
        # dondurulmus ekrandaki sol/sag yarinin ham goruntudeki merkezleri
        xs, ys = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        don = DONUSLER[ad]
        if don is not None:
            xs, ys = cv2.rotate(xs, don), cv2.rotate(ys, don)
        W = xs.shape[1]
        merk = {"sol": (xs[:, :W // 2].mean() + x, ys[:, :W // 2].mean() + y),
                "sag": (xs[:, W // 2:].mean() + x, ys[:, W // 2:].mean() + y)}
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
        if self.bolge is None:
            return "Saat: bulunamadi"
        if self.kucuk:
            return "Saat: ekran goruntude cok kucuk, okunamiyor (yuksek cozunurluk secin / kamerayi yaklastirin)"
        akan = self.akan_renk()
        b = self.renk_metni(True) + (" *" if akan == "beyaz" else "")
        s = self.renk_metni(False) + (" *" if akan == "siyah" else "")
        return f"{beyaz_adi} {b}    {siyah_adi} {s}"
