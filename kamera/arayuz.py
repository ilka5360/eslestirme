"""Kamerayla canli satranc - program ekrani.

Calistirma:  python arayuz.py   (Windows'ta baslat.bat'a cift tiklamak yeterli)

Ayarlar ayarlar.json dosyasinda saklanir. Hamle kaydi hamle_kayit.py ile ayni sekilde calisir;
bu ekran yalnizca onu baslatir, goruntuyu gosterir ve dugmelerle mudahale etmeyi saglar.
"""
import base64
import io
import json
import os
import queue
import subprocess
import sys
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, simpledialog, ttk

import cv2

KLASOR = os.path.dirname(os.path.abspath(__file__))
os.chdir(KLASOR)   # kalibrasyon.json, oyun.pgn, gunluk.txt program klasorunde
sys.path.insert(0, KLASOR)
import guncelleme  # noqa: E402
import hamle_kayit  # noqa: E402
import kamera as kamera_modulu  # noqa: E402
import saat  # noqa: E402
import video  # noqa: E402
from dijital_tahta import DijitalTahta  # noqa: E402

AYAR_DOSYASI = os.path.join(KLASOR, "ayarlar.json")
VARSAYILAN = {
    "kamera": "oto",   # oto: telefon kamerasi / USB kamera kendisi bulunur (kamera.py)
    "beyaz": "oto",
    "beyaz_adi": "Beyaz",
    "siyah_adi": "Siyah",
    "pgn": "oyun.pgn",
    "baslangic": "yeni",        # yeni / devam / fen
    "devam_pgn": "oyun.pgn",
    "fen": "",
    "sira": "beyaz",
    "kaydet": False,
    "video_cozunurluk": video.VARSAYILAN_COZUNURLUK,   # mac videosu (kayit.py): 480 / 720 / 1080
    "hemen": False,
    "saat_modu": "oto",           # oto: kameradan oku / sanal: hamlelerle isleyen saat / yok
    "saat_sure": "10",            # sanal saat: dakika ya da 1:30:00
    "saat_ekleme": "0",           # sanal saat: hamle basina saniye
    "video": "",
    "lichess_jeton": "",          # Lichess canli yayin (lichess_penceresi.py); paylasmayin
    "lichess_gorunurluk": "public",
    "lichess_gecikme": 0,         # sn
}
GORUNTU_BOYU = 560
SAAT_MODLARI = {"oto": "Kameradan oku", "sanal": "Sanal saat", "yok": "Saat yok"}


class YaziYonlendir(io.TextIOBase):
    """print() ciktilarini ekrandaki gunluk kutusuna da aktarir."""

    def __init__(self, kuyruk, eski):
        self.kuyruk, self.eski = kuyruk, eski

    def write(self, s):
        if s:
            self.kuyruk.put(s)
            if self.eski is not None:
                try:
                    self.eski.write(s)
                except Exception:
                    pass
        return len(s)

    def flush(self):
        pass


class Kayitci:
    """hamle_kayit.main'i ayri is parcaciginda calistirir; ekranla kuyruklarla konusur."""

    def __init__(self):
        self.komutlar = queue.Queue()
        self.calisiyor = False
        self.son_goruntu = None   # (png base64, durum)
        self.kilit = threading.Lock()
        self.is_parcacigi = None

    # hamle_kayit.main bunlari cagirir
    def komut_al(self):
        try:
            return self.komutlar.get_nowait()
        except queue.Empty:
            return None

    def goster(self, goruntu, durum):
        h, w = goruntu.shape[:2]
        olcek = GORUNTU_BOYU / max(h, w)
        kucuk = cv2.resize(goruntu, (int(w * olcek), int(h * olcek)), interpolation=cv2.INTER_AREA)
        ok, png = cv2.imencode(".png", kucuk)
        if ok:
            with self.kilit:
                self.son_goruntu = (base64.b64encode(png.tobytes()).decode("ascii"), durum)

    # ekran bunlari cagirir
    def baslat(self, argv, bitince):
        self.calisiyor = True
        while not self.komutlar.empty():
            self.komutlar.get_nowait()

        def calistir():
            try:
                hamle_kayit.main(argv, arayuz=self)
            except SystemExit:
                print("Ayarlarda hata var (yukaridaki mesaja bakin).")
            except Exception as hata:  # ekranda gorunsun
                print(f"HATA: {hata!r}")
            finally:
                self.calisiyor = False
                bitince()

        self.is_parcacigi = threading.Thread(target=calistir, daemon=True)
        self.is_parcacigi.start()

    def gonder(self, tur, veri):
        if self.calisiyor:
            self.komutlar.put((tur, veri))

    def durdur(self):
        self.calisiyor = False

    def al(self):
        with self.kilit:
            g, self.son_goruntu = self.son_goruntu, None
        return g


class Ekran(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Kamerayla Canli Satranc")
        self.minsize(1100, 700)
        self.kayitci = Kayitci()
        self.yazi_kuyrugu = queue.Queue()
        sys.stdout = YaziYonlendir(self.yazi_kuyrugu, sys.__stdout__)
        self.ayar = dict(VARSAYILAN)
        if os.path.exists(AYAR_DOSYASI):
            try:
                with open(AYAR_DOSYASI, encoding="utf-8") as f:
                    self.ayar.update(json.load(f))
            except (OSError, ValueError):
                pass
        self.foto = None
        self._arayuz_kur()
        self._tuslari_bagla()
        self.after(40, self._guncelle)
        self.after(1500, self._guncelleme_denetle)
        self.protocol("WM_DELETE_WINDOW", self._kapat)

    # ------------------------------------------------------------ yerlesim
    def _arayuz_kur(self):
        stil = ttk.Style(self)
        stil.configure("Buyuk.TButton", font=("Segoe UI", 11, "bold"), padding=6)
        stil.configure("Durum.TLabel", font=("Segoe UI", 12, "bold"))

        # Sag panel (ayarlar) once yerlestirilir: genis gunluk sol tarafi buyutse de ayarlar daralmaz
        sag = ttk.Frame(self, padding=8)
        sag.pack(side="right", fill="y")
        sol = ttk.Frame(self, padding=8)
        sol.pack(side="left", fill="both", expand=True)

        # Iki sekme: dijital tahta (oyuncular, saatler, hamle listesi) ve kamera goruntusu
        self.sekmeler = ttk.Notebook(sol)
        self.sekmeler.pack(fill="both", expand=True)
        self.dijital = DijitalTahta(self.sekmeler, kare=62)
        self.sekmeler.add(self.dijital, text="  Tahta  ")
        self.dijital.kare_tiklandi = self._kare_menusu
        kamera_sekme = ttk.Frame(self.sekmeler)
        self.sekmeler.add(kamera_sekme, text="  Kamera  ")
        self.after(0, lambda: self._oyunculari_yaz({}))

        # Goruntu
        self.resim = ttk.Label(kamera_sekme, text="Kamera goruntusu burada gorunecek.\n\nAyarlari yapip BASLAT'a basin.",
                               anchor="center", justify="center", background="#202020", foreground="#dddddd")
        self.resim.pack(fill="both", expand=True)
        self.uyari = tk.Label(sol, text="", font=("Segoe UI", 18, "bold"), fg="white", bg="#c00000",
                              wraplength=640, padx=10, pady=6)
        # Terfi sorusu: kamera tasin turunu goremez, vezir yazilir ve hemen sorulur
        self.terfi_kutu = tk.Frame(sol, bg="#1d4e89", padx=8, pady=6)
        self.terfi_yazi = tk.Label(self.terfi_kutu, font=("Segoe UI", 13, "bold"), fg="white", bg="#1d4e89")
        self.terfi_yazi.pack(side="left", padx=(0, 8))
        for yazi, tus in (("Vezir", "v"), ("Kale", "k"), ("Fil", "f"), ("At", "a")):
            ttk.Button(self.terfi_kutu, text=yazi, command=lambda t=tus: self._terfi_sec(t)).pack(side="left", padx=2)
        self.terfi_acik = self.terfi_bitti = None
        self.durum = ttk.Label(sol, text="Hazir.", style="Durum.TLabel", wraplength=640)
        self.durum.pack(fill="x", pady=(6, 2))
        self.hamleler = tk.Text(sol, height=2, wrap="word", font=("Consolas", 11))
        self.hamleler.pack(fill="x")

        # Ayarlar
        ayar = ttk.LabelFrame(sag, text="Ayarlar", padding=6)
        ayar.pack(fill="x")
        self.d = {k: tk.StringVar(value=str(v)) for k, v in self.ayar.items() if not isinstance(v, bool)}
        for k in ("beyaz_adi", "siyah_adi"):   # isim degisince ustteki kutular da degissin
            self.d[k].trace_add("write", lambda *_: None if self.kayitci.calisiyor else self._oyunculari_yaz({}))
        self.b = {k: tk.BooleanVar(value=v) for k, v in self.ayar.items() if isinstance(v, bool)}
        satir = 0

        def alan(etiket, anahtar, genislik=34, gozat=None):
            nonlocal satir
            ttk.Label(ayar, text=etiket).grid(row=satir, column=0, sticky="w")
            ttk.Entry(ayar, textvariable=self.d[anahtar], width=genislik).grid(row=satir, column=1, sticky="we")
            if gozat:
                ttk.Button(ayar, text="...", width=3, command=gozat).grid(row=satir, column=2)
            satir += 1

        # Kamera: "oto" (tak-calistir) ya da Bul ile bulunanlardan biri; elle adres de yazilabilir
        ttk.Label(ayar, text="Kamera").grid(row=satir, column=0, sticky="w")
        self.kamera_kutu = ttk.Combobox(ayar, textvariable=self.d["kamera"], values=["oto"], width=32)
        self.kamera_kutu.grid(row=satir, column=1, sticky="we")
        ttk.Button(ayar, text="Bul", width=4, command=self._kamera_bul).grid(row=satir, column=2)
        satir += 1
        ttk.Label(ayar, text="Beyaz taraf").grid(row=satir, column=0, sticky="w")
        ttk.Combobox(ayar, textvariable=self.d["beyaz"], values=["oto", "alt", "ust", "sol", "sag"],
                     width=8, state="readonly").grid(row=satir, column=1, sticky="w")
        satir += 1
        alan("Beyaz oyuncu", "beyaz_adi")
        alan("Siyah oyuncu", "siyah_adi")
        ttk.Label(ayar, text="Saat").grid(row=satir, column=0, sticky="w")
        st = ttk.Frame(ayar)
        st.grid(row=satir, column=1, columnspan=2, sticky="w")
        self.saat_kutu = ttk.Combobox(st, values=list(SAAT_MODLARI.values()), width=14, state="readonly")
        self.saat_kutu.set(SAAT_MODLARI.get(self.ayar["saat_modu"], SAAT_MODLARI["oto"]))
        self.saat_kutu.pack(side="left")
        ttk.Label(st, text=" Sure").pack(side="left")
        sure = ttk.Entry(st, textvariable=self.d["saat_sure"], width=7)
        sure.pack(side="left")
        ttk.Label(st, text=" + sn").pack(side="left")
        ekleme = ttk.Entry(st, textvariable=self.d["saat_ekleme"], width=4)
        ekleme.pack(side="left")
        self.saat_kutu.bind("<<ComboboxSelected>>", lambda e: self._saat_ayari())
        for g in (sure, ekleme):
            g.bind("<Return>", lambda e: self._saat_ayari())
            g.bind("<FocusOut>", lambda e: self._saat_ayari())
        satir += 1
        alan("PGN dosyasi", "pgn", gozat=lambda: self._dosya_sec("pgn", kaydet=True))

        bas = ttk.LabelFrame(ayar, text="Baslangic konumu", padding=4)
        bas.grid(row=satir, column=0, columnspan=3, sticky="we", pady=4)
        satir += 1
        ttk.Radiobutton(bas, text="Yeni oyun (baslangic dizilisi)", value="yeni",
                        variable=self.d["baslangic"]).grid(row=0, column=0, columnspan=3, sticky="w")
        ttk.Radiobutton(bas, text="Onceki oyuna devam:", value="devam",
                        variable=self.d["baslangic"]).grid(row=1, column=0, sticky="w")
        ttk.Entry(bas, textvariable=self.d["devam_pgn"], width=20).grid(row=1, column=1, sticky="we")
        ttk.Button(bas, text="...", width=3, command=lambda: self._dosya_sec("devam_pgn")).grid(row=1, column=2)
        ttk.Radiobutton(bas, text="Konum (FEN):", value="fen",
                        variable=self.d["baslangic"]).grid(row=2, column=0, sticky="w")
        ttk.Entry(bas, textvariable=self.d["fen"], width=20).grid(row=2, column=1, columnspan=2, sticky="we")
        ttk.Label(bas, text="Sira:").grid(row=3, column=0, sticky="e")
        ttk.Combobox(bas, textvariable=self.d["sira"], values=["beyaz", "siyah"], width=8,
                     state="readonly").grid(row=3, column=1, sticky="w")

        ttk.Checkbutton(ayar, text="Sorun bildirme kaydi (tahta + ham video, hata ayiklama icin)",
                        variable=self.b["kaydet"]).grid(row=satir, column=0, columnspan=3, sticky="w")
        satir += 1
        ttk.Checkbutton(ayar, text="Tahta durunca kendisi ogrensin (B'ye basmadan)",
                        variable=self.b["hemen"]).grid(row=satir, column=0, columnspan=3, sticky="w")
        satir += 1
        alan("Test videosu (bos=kamera)", "video", gozat=lambda: self._dosya_sec("video", video=True))
        ayar.columnconfigure(1, weight=1)

        dugmeler = ttk.Frame(sag)
        dugmeler.pack(fill="x", pady=6)
        self.basla_dugme = ttk.Button(dugmeler, text="BASLAT", style="Buyuk.TButton", command=self._baslat)
        self.basla_dugme.pack(side="left", expand=True, fill="x")
        self.dur_dugme = ttk.Button(dugmeler, text="DURDUR", style="Buyuk.TButton", command=self._durdur,
                                    state="disabled")
        self.dur_dugme.pack(side="left", expand=True, fill="x", padx=(4, 0))
        self.duraklat_dugme = ttk.Button(dugmeler, text="DURAKLAT", style="Buyuk.TButton",
                                         command=self._duraklat, state="disabled")
        self.duraklat_dugme.pack(side="left", expand=True, fill="x", padx=(4, 0))
        self.duraklatildi = False
        ttk.Button(sag, text="Kamera testi / elle kalibrasyon", command=self._kamera_testi).pack(fill="x")
        ttk.Button(sag, text=f"Guncelleme denetle (surum {guncelleme.SURUM})",
                   command=lambda: self._guncelleme_denetle(elle=True)).pack(fill="x", pady=(4, 0))

        # Mac videosu: elle baslat / durdur, sonra Videolar'dan izle
        vid = ttk.Frame(sag)
        vid.pack(fill="x", pady=(4, 0))
        self.kayitta = False
        self.video_dugme = tk.Button(vid, text="● Video kaydini baslat", font=("Segoe UI", 10, "bold"),
                                     command=self._video_kaydi, state="disabled")
        self.video_dugme.pack(side="left", expand=True, fill="x")
        ttk.Combobox(vid, textvariable=self.d["video_cozunurluk"], values=video.COZUNURLUKLER, width=5,
                     state="readonly").pack(side="left", padx=4)
        ttk.Button(vid, text="Videolar", command=self._videolar).pack(side="left")

        # Mudahale
        mud = ttk.LabelFrame(sag, text="Oyun sirasinda", padding=6)
        mud.pack(fill="x", pady=6)
        self.kontrol = []

        def dugme(ust, yazi, komut, **kw):
            d = ttk.Button(ust, text=yazi, command=komut)
            d.pack(**kw)
            self.kontrol.append(d)
            return d

        dugme(mud, "Ogren / tahtayi bul  (B)", lambda: self.kayitci.gonder("tus", "b"), fill="x")
        dugme(mud, "Son hamleyi geri al  (U)", self._geri_al, fill="x", pady=2)
        dugme(mud, "Kamera yanlis goruyor: kirmizilari ogren (H)",
              lambda: self.kayitci.gonder("kare", None), fill="x", pady=2)
        ttk.Label(mud, text="Kayit yanlissa: Tahta sekmesinde kareye tiklayin",
                  foreground="#666").pack(anchor="w")
        el = ttk.Frame(mud)
        el.pack(fill="x", pady=2)
        ttk.Label(el, text="Elle hamle:").pack(side="left")
        self.el_hamle = tk.StringVar()
        giris = ttk.Entry(el, textvariable=self.el_hamle, width=12)
        giris.pack(side="left", padx=4)
        giris.bind("<Return>", lambda e: self._elle_hamle())
        dugme(el, "Ekle", self._elle_hamle, side="left")
        ttk.Label(mud, text="(Ingilizce harfler: N at, B fil, R kale, Q vezir, K sah; or. Nf3, exd5, O-O)",
                  foreground="#666").pack(anchor="w")
        tr = ttk.Frame(mud)
        tr.pack(fill="x", pady=4)
        ttk.Label(tr, text="Son terfi:").pack(side="left")
        for yazi, tus in (("Vezir", "v"), ("Kale", "k"), ("Fil", "f"), ("At", "a")):
            dugme(tr, yazi, lambda t=tus: self.kayitci.gonder("tus", t), side="left", padx=1)
        konum = ttk.Frame(mud)
        konum.pack(fill="x", pady=2)
        dugme(konum, "Yeni oyun", self._yeni_oyun, side="left", expand=True, fill="x")
        dugme(konum, "Bu konumdan basla (FEN)", self._fen_gir, side="left", expand=True, fill="x", padx=(4, 0))
        ss = ttk.Frame(mud)
        ss.pack(fill="x", pady=2)
        self.sanal_dugme = dugme(ss, "Sanal saati durdur / baslat", self._sanal_durdur, side="left", expand=True, fill="x")
        dugme(ss, "Sanal saati duzelt", self._sanal_duzelt, side="left", expand=True, fill="x", padx=(4, 0))
        self.son_durum = {}
        dugme(mud, "PGN'i Lichess analizde ac", self._lichess, fill="x", pady=(4, 0))
        # Lichess canli yayini: program calismiyorken de acilir (kayitli oyun gonderilebilir)
        ttk.Button(mud, text="Lichess canli yayini...", command=self._lichess_yayini).pack(fill="x", pady=(4, 0))
        self.lichess_durum = ttk.Label(mud, text="Lichess: kapali", foreground="#666", wraplength=420)
        self.lichess_durum.pack(anchor="w")
        self.lichess_yayin = None
        for d in self.kontrol:
            d.state(["disabled"])

        # Gunluk: Tahta sekmesinde hamle listesinin sagindaki genis alanda (daha gorunur)
        tk.Label(self.dijital.ek_alan, text="Gunluk", bg="#161512", fg="#bababa",
                 font=("Segoe UI", 11, "bold"), anchor="w").pack(fill="x")
        cerceve = tk.Frame(self.dijital.ek_alan, bg="#161512")
        cerceve.pack(fill="both", expand=True)
        kaydirma = ttk.Scrollbar(cerceve, orient="vertical")
        self.gunluk = tk.Text(cerceve, wrap="word", font=("Consolas", 10), width=30, height=10, bg="#262421", fg="#d0d0d0",
                              insertbackground="#d0d0d0", relief="flat", padx=6, pady=4,
                              yscrollcommand=kaydirma.set)
        kaydirma.config(command=self.gunluk.yview)
        kaydirma.pack(side="right", fill="y")
        self.gunluk.pack(side="left", fill="both", expand=True)

    def _tuslari_bagla(self):
        for tus in ("b", "u", "v", "k", "f", "a", "h"):
            self.bind(f"<KeyPress-{tus}>", lambda e, t=tus: self._kisayol(e, t))

    def _kisayol(self, olay, tus):
        if isinstance(olay.widget, (tk.Entry, ttk.Entry, tk.Text, ttk.Combobox)):
            return  # yazi kutusuna yazarken kisayol calismasin
        if tus == "u":
            self._geri_al()
        elif tus == "h":
            self.kayitci.gonder("kare", None)
        else:
            self.kayitci.gonder("tus", tus)

    # ------------------------------------------------------------ islemler
    def _kamera_bul(self):
        """Ayni Wi-Fi'daki telefon kameralarini ve USB kameralari arar, listeye koyar."""
        if self.kayitci.calisiyor:
            messagebox.showinfo("Kamera kullanimda", "Once kaydi DURDURun.")
            return
        self.kamera_kutu.configure(values=["oto", "(araniyor...)"])

        def ara():
            try:
                bulunan = kamera_modulu.bul()
            except Exception as hata:   # ag yoksa vb.
                bulunan = []
                print(f"Kamera aramasi: {hata}")
            self.after(0, lambda: self._kamera_listesi(bulunan))

        threading.Thread(target=ara, daemon=True).start()

    def _kamera_listesi(self, bulunan):
        self.kamera_adlari = {k["ad"]: str(k["kaynak"]) for k in bulunan}
        self.kamera_kutu.configure(values=["oto"] + [str(k["kaynak"]) for k in bulunan])
        if bulunan:
            metin = "\n".join(f"{k['ad']}:  {k['kaynak']}" for k in bulunan)
            messagebox.showinfo("Bulunan kameralar", metin + "\n\nListeden secin ya da 'oto' birakin "
                                "(ilk siradaki kullanilir).")
        else:
            messagebox.showinfo("Kamera bulunamadi", "Telefon kamerasi icin telefonda IP Webcam'i acip "
                                "'Start server' deyin (bilgisayarla ayni Wi-Fi). USB kamerayi takip tekrar Bul'a basin.")

    def _dosya_sec(self, anahtar, kaydet=False, video=False):
        turler = [("Video", "*.mp4 *.avi"), ("Hepsi", "*.*")] if video else [("PGN", "*.pgn"), ("Hepsi", "*.*")]
        if kaydet:
            yol = filedialog.asksaveasfilename(defaultextension=".pgn", filetypes=turler, initialdir=KLASOR)
        else:
            yol = filedialog.askopenfilename(filetypes=turler, initialdir=KLASOR)
        if yol:
            self.d[anahtar].set(yol)

    def _ayarlari_kaydet(self):
        self._saat_ayarini_al()
        for k, v in self.d.items():
            self.ayar[k] = v.get()
        for k, v in self.b.items():
            self.ayar[k] = v.get()
        with open(AYAR_DOSYASI, "w", encoding="utf-8") as f:
            json.dump(self.ayar, f, indent=2, ensure_ascii=False)

    def _argv(self):
        a = self.ayar
        argv = ["--beyaz", a["beyaz"], "--pgn", a["pgn"] or "oyun.pgn",
                "--beyaz-adi", a["beyaz_adi"] or "Beyaz", "--siyah-adi", a["siyah_adi"] or "Siyah"]
        if a["video"].strip():
            argv += ["--video", a["video"].strip()]
            if os.path.basename(a["video"]).startswith("tahta_kaydi"):
                argv.append("--duz")   # programin kendi kaydi zaten duzlestirilmis
        else:
            argv += ["--kamera", a["kamera"].strip() or "oto"]
        if a["baslangic"] == "devam":
            argv += ["--devam", a["devam_pgn"]]
        elif a["baslangic"] == "fen" and a["fen"].strip():
            argv += ["--fen", a["fen"].strip(), "--sira", a["sira"]]
        argv += ["--saat", a["saat_modu"], "--sure", a["saat_sure"], "--ekleme", a["saat_ekleme"]]
        if a["kaydet"]:
            argv.append("--kaydet")
        if a["hemen"]:
            argv.append("--hemen")
        return argv

    def _baslat(self):
        if self.kayitci.calisiyor:
            return
        self._ayarlari_kaydet()
        if self.ayar["baslangic"] == "devam" and not os.path.exists(self.ayar["devam_pgn"]):
            messagebox.showerror("Dosya yok", f"{self.ayar['devam_pgn']} bulunamadi.")
            return
        argv = self._argv()
        self._yaz(f"\n--- Baslatildi: {time.strftime('%H:%M:%S')} ---\n")
        self.kayitci.baslat(argv, bitince=lambda: self.after(0, self._bitti))
        self.basla_dugme.state(["disabled"])
        self.dur_dugme.state(["!disabled"])
        self.duraklat_dugme.state(["!disabled"])
        self.duraklatildi = False
        self.duraklat_dugme.config(text="DURAKLAT")
        for d in self.kontrol:
            d.state(["!disabled"])
        self.durum.config(text="Baslatiliyor... Taslar dizili ve el kadrajda degilken 'Ogren' (B) dugmesine basin.")

    def _durdur(self):
        self.kayitci.durdur()

    # ------------------------------------------------------------ saat
    def _saat_ayarini_al(self):
        """Ekrandaki saat secimi; yanlis yazilmis sure / ekleme varsayilana doner."""
        ters = {ad: mod for mod, ad in SAAT_MODLARI.items()}
        self.d["saat_modu"].set(ters.get(self.saat_kutu.get(), "oto"))
        try:
            saat.sure_coz(self.d["saat_sure"].get())
        except ValueError:
            self.d["saat_sure"].set("10")
        if not self.d["saat_ekleme"].get().strip().isdigit():
            self.d["saat_ekleme"].set("0")

    def _saat_ayari(self):
        self._saat_ayarini_al()
        self.kayitci.gonder("saat", {"mod": self.d["saat_modu"].get(), "sure": self.d["saat_sure"].get(),
                                     "ekleme": int(self.d["saat_ekleme"].get())})

    def _sanal_mi(self):
        if self.son_durum.get("saat_modu") == "sanal":
            return True
        messagebox.showinfo("Sanal saat", "Once Ayarlar'da Saat: 'Sanal saat' secin.")
        return False

    def _sanal_durdur(self):
        if self._sanal_mi():
            self.kayitci.gonder("saat", {"durdu": not self.son_durum.get("saat_durdu")})

    def _sanal_duzelt(self):
        if not self._sanal_mi():
            return
        sureler = {}
        for renk, ad in (("beyaz", "Beyazin"), ("siyah", "Siyahin")):
            metin = simpledialog.askstring("Sanal saat", f"{ad} suresi (dk:sn ya da sa:dk:sn):", parent=self,
                                           initialvalue=self.son_durum.get(f"saat_{renk}") or "")
            if not metin:
                return
            try:
                saat.sure_coz(metin)
            except ValueError as hata:
                messagebox.showerror("Sanal saat", str(hata))
                return
            sureler[renk] = metin.strip()
        self.kayitci.gonder("saat", sureler)

    # ------------------------------------------------------------ mac videosu
    def _video_kaydi(self):
        if not self.kayitci.calisiyor:
            return
        self._ayarlari_kaydet()
        self.kayitci.gonder("video", None if self.kayitta else self.ayar["video_cozunurluk"])

    def _video_durumu(self, kayit):
        """kayit: hamle_kayit'in bildirdigi {"acik", "sure", "hata"} ya da None (kayit yok)."""
        self.kayitta = bool(kayit and kayit["acik"])
        if self.kayitta:
            sn = kayit["sure"]
            yazi = f"■ Kaydi durdur  {sn // 60:02d}:{sn % 60:02d}"
        else:
            yazi = "● Video kaydini baslat"
        self.video_dugme.config(text=yazi, fg="#c00000" if self.kayitta else "black",
                                state="normal" if self.kayitci.calisiyor else "disabled")
        hata = kayit.get("hata") if kayit else None
        if hata and hata != getattr(self, "_video_hatasi", None):
            print(f"Video kaydi: {hata}")
        self._video_hatasi = hata

    def _videolar(self):
        """Kayitli videolar: cift tiklayinca bilgisayarin video oynaticisinda acilir."""
        klasor = os.path.join(KLASOR, video.KLASOR)
        os.makedirs(klasor, exist_ok=True)
        pencere = tk.Toplevel(self)
        pencere.title("Videolar")
        pencere.minsize(520, 320)
        ttk.Label(pencere, text="Izlemek icin cift tiklayin.").pack(anchor="w", padx=8, pady=(8, 2))
        alt = ttk.Frame(pencere)
        alt.pack(side="bottom", fill="x", padx=8, pady=8)
        liste = ttk.Treeview(pencere, columns=("boyut",), selectmode="browse")
        liste.heading("#0", text="Video")
        liste.heading("boyut", text="Boyut")
        liste.column("#0", width=400)
        liste.column("boyut", width=90, anchor="e", stretch=False)
        liste.pack(fill="both", expand=True, padx=8)

        def doldur():
            liste.delete(*liste.get_children())
            for v in video.listele(klasor):
                liste.insert("", "end", iid=v["ad"], text=v["gorunen"],
                             values=(f"{max(1, v['boyut'] // 1_000_000)} MB",))
            if liste.get_children():
                liste.selection_set(liste.get_children()[0])

        def izle(_=None):
            if liste.selection():
                self._dosya_ac(os.path.join(klasor, liste.selection()[0]))

        def sil():
            if not liste.selection():
                return
            ad = liste.selection()[0]
            if messagebox.askyesno("Sil", f"{video.gorunen_ad(ad)} silinsin mi? Geri alinamaz.", parent=pencere):
                try:
                    video.sil(klasor, ad)
                except (OSError, ValueError) as hata:
                    messagebox.showerror("Silinemedi", str(hata), parent=pencere)
                doldur()

        liste.bind("<Double-1>", izle)
        liste.bind("<Return>", izle)
        ttk.Button(alt, text="▶ Izle", command=izle).pack(side="left")
        ttk.Button(alt, text="Klasoru ac", command=lambda: self._dosya_ac(klasor)).pack(side="left", padx=4)
        ttk.Button(alt, text="Yenile", command=doldur).pack(side="left")
        ttk.Button(alt, text="Sil", command=sil).pack(side="right")
        doldur()

    @staticmethod
    def _dosya_ac(yol):
        if hasattr(os, "startfile"):
            os.startfile(yol)
        else:
            subprocess.Popen(["xdg-open", yol])

    def _duraklat(self):
        """Hamle takibini duraklat / devam ettir. Program kapanmaz, kayitli konum korunur."""
        if not self.kayitci.calisiyor:
            return
        self.duraklatildi = not self.duraklatildi
        self.kayitci.gonder("duraklat", self.duraklatildi)
        self.duraklat_dugme.config(text="DEVAM" if self.duraklatildi else "DURAKLAT")

    def _bitti(self):
        self.basla_dugme.state(["!disabled"])
        self.dur_dugme.state(["disabled"])
        self.duraklat_dugme.state(["disabled"])
        self.duraklat_dugme.config(text="DURAKLAT")
        self._video_durumu(None)
        # Tekrar BASLAT'a basilinca oyun bastan degil, kaydedilen konumdan devam etsin
        pgn = self.ayar.get("pgn") or "oyun.pgn"
        if os.path.exists(pgn) and "baslangic" in self.d:
            self.d["baslangic"].set("devam")
            if "devam_pgn" in self.d:
                self.d["devam_pgn"].set(pgn)
        for d in self.kontrol:
            d.state(["disabled"])
        self.durum.config(text="Durduruldu. Oyun PGN dosyasina kaydedildi.")

    def _geri_al(self):
        if self.kayitci.calisiyor and messagebox.askyesno("Geri al", "Son kaydedilen hamle silinsin mi?"):
            self.kayitci.gonder("tus", "u")

    def _elle_hamle(self):
        metin = self.el_hamle.get().strip()
        if metin:
            self.kayitci.gonder("hamle", metin)
            self.el_hamle.set("")

    def _yeni_oyun(self):
        if messagebox.askyesno("Yeni oyun", "Kayit sifirlansin mi? (Onceki oyun ayri bir PGN dosyasina kaydedilir.)\n"
                                            "Taslari baslangic dizilisine dizdikten sonra Evet'e basin."):
            self.kayitci.gonder("fen", (hamle_kayit.chess.STARTING_FEN, "beyaz"))

    def _fen_gir(self):
        pencere = tk.Toplevel(self)
        pencere.title("Konum gir")
        ttk.Label(pencere, text="Lichess > Tahta duzenleyici > FEN satirini yapistirin:").pack(padx=8, pady=(8, 2))
        fen = tk.StringVar(value=self.d["fen"].get())
        ttk.Entry(pencere, textvariable=fen, width=70).pack(padx=8)
        sira = tk.StringVar(value="beyaz")
        sf = ttk.Frame(pencere)
        sf.pack(pady=4)
        ttk.Label(sf, text="Sira (FEN'de yazmiyorsa):").pack(side="left")
        ttk.Radiobutton(sf, text="Beyaz", value="beyaz", variable=sira).pack(side="left")
        ttk.Radiobutton(sf, text="Siyah", value="siyah", variable=sira).pack(side="left")

        def tamam():
            metin = fen.get().strip()
            try:
                hamle_kayit.fen_duzelt(metin, sira.get())
            except ValueError as hata:
                messagebox.showerror("FEN gecersiz", str(hata), parent=pencere)
                return
            self.d["fen"].set(metin)
            self.kayitci.gonder("fen", (metin, sira.get()))
            pencere.destroy()

        ttk.Button(pencere, text="Taslar bu konumda, basla", command=tamam).pack(pady=(0, 8))

    def _lichess_yayini(self):
        import lichess_penceresi
        p = getattr(self, "_lichess_pencere", None)
        if p is not None and p.winfo_exists():
            p.lift()
            return
        self._lichess_pencere = lichess_penceresi.LichessPenceresi(self)

    def _lichess(self):
        import webbrowser
        yol = self.d["pgn"].get() or "oyun.pgn"
        if not os.path.exists(yol):
            messagebox.showinfo("PGN yok", "Henuz kaydedilmis hamle yok.")
            return
        with open(yol, encoding="utf-8") as f:
            pgn = f.read()
        self.clipboard_clear()
        self.clipboard_append(pgn)
        webbrowser.open("https://lichess.org/paste")
        messagebox.showinfo("Lichess", "PGN panoya kopyalandi. Acilan sayfaya yapistirin (Ctrl+V).")

    def _kamera_testi(self):
        if self.kayitci.calisiyor:
            messagebox.showinfo("Kamera kullanimda", "Once kaydi DURDURun; kamera ayni anda iki programa acilamaz.")
            return
        self._ayarlari_kaydet()
        subprocess.Popen([sys.executable, os.path.join(KLASOR, "kamera_test.py"),
                          "--kamera", self.ayar["kamera"].strip() or "oto"], cwd=KLASOR)

    # ------------------------------------------------------------ ekran yenileme
    def _yaz(self, metin):
        self.gunluk.insert("end", metin)
        self.gunluk.see("end")

    def _guncelle(self):
        if self.lichess_yayin is not None:
            import lichess_penceresi
            self.lichess_durum.config(text=lichess_penceresi.durum_metni(self)[:160])
        parca = []
        while not self.yazi_kuyrugu.empty():
            parca.append(self.yazi_kuyrugu.get_nowait())
        if parca:
            self._yaz("".join(parca))
        g = self.kayitci.al()
        if g is not None:
            veri, durum = g
            self.foto = tk.PhotoImage(data=veri)
            self.resim.config(image=self.foto, text="")
            yazi = durum["mesaj"]
            if durum.get("bitti"):
                yazi = f"{durum['bitti'][0]}  {durum['bitti'][1]}"
            elif durum["basladi"]:
                yazi = f"Sira: {durum['sira']}   |   {yazi}"
            self.durum.config(text=yazi)
            self._oyunculari_yaz(durum)
            self._terfi_sor(durum.get("terfi"))
            self._video_durumu(durum.get("kayit"))
            uy = durum.get("uyari")
            if uy:
                if uy[0].startswith("KURAL"):
                    renk = "#c00000"
                elif uy[0].startswith("SIRA"):
                    renk = "#d86000"
                elif uy[0].startswith(("TEKRAR", "50 HAMLE", "3 KEZ")):
                    renk = "#a07800"
                elif durum.get("bitti"):
                    renk = "#6a1b9a"
                else:
                    renk = "#0060a0"
                self.uyari.config(text=f"{uy[0]}  {' '.join(uy[1])}", bg=renk)
                if not self.uyari.winfo_ismapped():
                    self.uyari.pack(fill="x", pady=(6, 0), before=self.durum)
            elif self.uyari.winfo_ismapped():
                self.uyari.pack_forget()
            if self.hamleler.get("1.0", "end").strip() != durum["hamleler"]:
                self.hamleler.delete("1.0", "end")
                self.hamleler.insert("1.0", durum["hamleler"])
        self.after(40, self._guncelle)

    def _terfi_sor(self, t):
        """Vezir yazilan yeni terfide tas sorulur; cevaplaninca ya da oyun ilerleyince soru kapanir."""
        iz = (t["no"], t["kare"]) if t and t["tas"] == "q" and t["sonra"] < 4 else None
        if iz == self.terfi_bitti:
            iz = None
        if iz == self.terfi_acik:
            return
        self.terfi_acik = iz
        if iz is None:
            self.terfi_kutu.pack_forget()
        else:
            self.terfi_yazi.config(text=f"{t['kare']} terfisi: tahtadaki tas hangisi?")
            self.terfi_kutu.pack(fill="x", pady=(6, 0), before=self.durum)

    def _terfi_sec(self, tus):
        self.terfi_bitti, self.terfi_acik = self.terfi_acik, None
        self.terfi_kutu.pack_forget()
        if tus != "v":
            self.kayitci.gonder("tus", tus)

    def _kare_menusu(self, kare, olay):
        """Dijital tahtada kareye tiklaninca: kaydi duzelt (bos yap / tas koy) ya da kamerayi yeniden ogret."""
        if not self.kayitci.calisiyor:
            return
        ad = hamle_kayit.chess.square_name(kare)
        menu = tk.Menu(self, tearoff=0)
        menu.add_command(label=f"{ad} karesi: kayit yanlis, gercekte ne var?", state="disabled")
        menu.add_command(label="   Bos", command=lambda: self._kare_duzenle(kare, None))
        for renk, harfler in (("Beyaz", "KQRBNP"), ("Siyah", "kqrbnp")):
            alt = tk.Menu(menu, tearoff=0)
            for h in harfler:
                alt.add_command(label=hamle_kayit.TAS_ADLARI[h.upper()].capitalize(),
                                command=lambda s=h: self._kare_duzenle(kare, s))
            menu.add_cascade(label=f"   {renk} tas", menu=alt)
        menu.add_separator()
        menu.add_command(label=f"Kayit dogru, kamera {ad} karesini yanlis goruyor: yeniden ogren",
                         command=lambda: self.kayitci.gonder("kare", kare))
        menu.add_command(label="Tum kirmizi kareleri yeniden ogren  (H)",
                         command=lambda: self.kayitci.gonder("kare", None))
        menu.tk_popup(olay.x_root, olay.y_root)

    def _kare_duzenle(self, kare, sembol):
        self.kayitci.gonder("duzenle", (kare, sembol))

    def _oyunculari_yaz(self, durum):
        """Dijital tahta panelini (isimler, saatler, hamleler) gunceller."""
        self.son_durum = durum
        adlar = {r: durum.get(f"{r}_adi") or self.d[f"{r}_adi"].get() or r.capitalize() for r in ("beyaz", "siyah")}
        self.dijital.guncelle(baslangic_fen=durum.get("baslangic_fen"), sanlar=durum.get("san_listesi"),
                              adlar=adlar,
                              saatler={r: durum.get(f"saat_{r}") for r in ("beyaz", "siyah")},
                              akan=durum.get("saat_akan"), sonuc=durum.get("sonuc"),
                              ucilar=durum.get("uci_listesi"), isaretli=durum.get("isaretli"))

    # ------------------------------------------------------------ surum kontrolu
    def _arka_planda(self, is_, bitince):
        """is_() ayri is parcaciginda calisir; bitince(sonuc, hata) ekranin is parcaciginda cagrilir."""
        sonuc = queue.Queue()

        def calis():
            try:
                sonuc.put((is_(), None))
            except guncelleme.GuncellemeHatasi as hata:
                sonuc.put((None, str(hata)))
            except Exception as hata:
                sonuc.put((None, repr(hata)))

        def bak():
            try:
                s = sonuc.get_nowait()
            except queue.Empty:
                self.after(200, bak)
                return
            bitince(*s)

        threading.Thread(target=calis, daemon=True).start()
        self.after(200, bak)

    def _guncelleme_denetle(self, elle=False):
        def bitti(yeni, hata):
            if yeni:
                self._guncelleme_sor(yeni)
            elif elle and hata:
                messagebox.showwarning("Guncelleme", hata)
            elif elle:
                messagebox.showinfo("Guncelleme", f"Program guncel (surum {guncelleme.SURUM}).")

        self._arka_planda(lambda: guncelleme.denetle("windows"), bitti)

    def _yayinda(self):
        return self.lichess_yayin is not None and self.lichess_yayin.durum().get("calisiyor")

    def _guncelleme_sor(self, yeni):
        if self.kayitci.calisiyor or self._yayinda():
            self._yaz(f"\nYeni surum {yeni['surum']} var. Oyun bitince 'Guncelleme denetle' dugmesine basin.\n")
            return
        if not messagebox.askyesno("Yeni surum", f"Yeni surum {yeni['surum']} hazir (sizdeki {guncelleme.SURUM}).\n\n"
                                   f"{yeni['notlar']}\n\nSimdi indirilip kurulsun mu? Program yeniden acilir, "
                                   "ayarlar ve oyunlar korunur."):
            return
        self.durum.config(text="Yeni surum indiriliyor...")

        def bitti(yedek, hata):
            if hata:
                self.durum.config(text="Guncelleme yapilamadi.")
                messagebox.showerror("Guncelleme", hata)
            elif self.kayitci.calisiyor or self._yayinda():     # indirirken oyun baslatildi
                messagebox.showinfo("Guncelleme", "Yeni surum kuruldu. Programi kapatip actiginizda gecerli olur.")
            else:
                self._ayarlari_kaydet()
                guncelleme.yeniden_baslat(KLASOR, "import arayuz; arayuz.Ekran().mainloop()")
                self._kapat()

        self._arka_planda(lambda: guncelleme.kur(yeni, KLASOR), bitti)

    def _kapat(self):
        if self.kayitci.calisiyor:
            if not messagebox.askyesno("Cikis", "Kayit devam ediyor. Durdurup cikilsin mi?"):
                return
            self.kayitci.durdur()
            if self.kayitci.is_parcacigi is not None:
                self.kayitci.is_parcacigi.join(timeout=25)   # suren video dosyasi kapansin
        sys.stdout = sys.__stdout__
        self.destroy()


if __name__ == "__main__":
    Ekran().mainloop()
