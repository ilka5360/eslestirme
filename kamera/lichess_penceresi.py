"""Windows programindan Lichess canli yayini (telefondaki gibi).

Gonderim elle baslar: "Bu oyunu gonder" su anki oyunu (oyun_lichess.pgn) secilen gecikmeyle
Lichess'e iter, "Kayitli oyunu gonder" oyunlar/ klasorundeki bitmis bir oyunu bir kez gonderir.
Jeton, gorunurluk ve gecikme ayarlar.json'a kaydedilir. Yayin kodu yayin.py'dedir (telefonla ortak).
"""
import glob
import os
import tkinter as tk
import webbrowser
from tkinter import messagebox, ttk

import chess.pgn

import hamle_kayit
import yayin

GORUNURLUK = [("Herkese acik", "public"), ("Liste disi (yalniz linki olan)", "unlisted"),
              ("Ozel (yalniz ben)", "private")]
GECIKME = [("Gecikmesiz", 0), ("1 dakika", 60), ("2 dakika", 120), ("5 dakika", 300),
           ("10 dakika", 600), ("15 dakika", 900), ("30 dakika", 1800)]


def _gecikme_adi(sn):
    for ad, d in GECIKME:
        if d == int(sn or 0):
            return ad
    return f"{int(float(sn)) // 60} dakika"


def _gecikme_sn(ad):
    for a, d in GECIKME:
        if a == ad:
            return d
    try:
        return int(ad.split()[0]) * 60
    except (ValueError, IndexError):
        return 0


def lichess_kopyasi(klasor, yol):
    """Kayitli PGN'in son oyunu, Lichess'in kabul edecegi bicimde (kural/sira disi hamle varsa
    gecerli ilk konumdan). Gecici dosyanin yolunu doner."""
    with open(yol, encoding="utf-8") as f:
        son = None
        while True:
            o = chess.pgn.read_game(f)
            if o is None:
                break
            son = o
    hedef = os.path.join(klasor, "gonderilecek_lichess.pgn")
    metin = ""
    if son is not None:
        metin = hamle_kayit.lichess_pgn_metni(son.end().board(), son.headers.get("White", "Beyaz"),
                                               son.headers.get("Black", "Siyah"))
        if not son.errors:   # hata yoksa saatleriyle birlikte asli gider
            metin = str(son)
    with open(hedef, "w", encoding="utf-8") as f:
        f.write(metin)
    return hedef


class LichessPenceresi(tk.Toplevel):
    """Ekran (arayuz.Ekran) uzerinden ayarlari okur/yazar; yayin nesnesi ekran.lichess_yayin'da durur."""

    def __init__(self, ekran):
        super().__init__(ekran)
        self.ekran = ekran
        self.title("Lichess canli yayini")
        self.resizable(False, False)
        a = ekran.ayar
        self.jeton = tk.StringVar(value=a.get("lichess_jeton", ""))
        self.gorunurluk = tk.StringVar(value=next((ad for ad, k in GORUNURLUK
                                                   if k == a.get("lichess_gorunurluk", "public")), GORUNURLUK[0][0]))
        self.gecikme = tk.StringVar(value=_gecikme_adi(a.get("lichess_gecikme", 0)))

        c = ttk.Frame(self, padding=10)
        c.pack(fill="both", expand=True)
        ttk.Label(c, text="Lichess jetonu:").grid(row=0, column=0, sticky="w")
        ttk.Entry(c, textvariable=self.jeton, show="*", width=34).grid(row=0, column=1, sticky="we")
        ttk.Button(c, text="Jeton al", command=lambda: webbrowser.open(yayin.JETON_ADRESI)).grid(row=0, column=2, padx=(4, 0))
        ttk.Label(c, text="(Lichess'te oturum acikken 'Jeton al' > olustur > kopyala > buraya yapistir)",
                  foreground="#666").grid(row=1, column=0, columnspan=3, sticky="w")
        ttk.Label(c, text="Gorunurluk:").grid(row=2, column=0, sticky="w", pady=(6, 0))
        ttk.Combobox(c, textvariable=self.gorunurluk, values=[ad for ad, _ in GORUNURLUK], state="readonly",
                     width=32).grid(row=2, column=1, columnspan=2, sticky="w", pady=(6, 0))
        ttk.Label(c, text="Gecikme:").grid(row=3, column=0, sticky="w", pady=(4, 0))
        ttk.Combobox(c, textvariable=self.gecikme, values=[ad for ad, _ in GECIKME], width=32
                     ).grid(row=3, column=1, columnspan=2, sticky="w", pady=(4, 0))
        ttk.Label(c, text="Hamleler Lichess'e bu kadar gec gider (oyun kaydi gecikmez).",
                  foreground="#666").grid(row=4, column=0, columnspan=3, sticky="w")

        d = ttk.Frame(c)
        d.grid(row=5, column=0, columnspan=3, sticky="we", pady=(10, 0))
        ttk.Button(d, text="Bu oyunu gonder", command=self._bu_oyun).pack(side="left", expand=True, fill="x")
        ttk.Button(d, text="Kayitli oyunu gonder...", command=self._kayitli).pack(side="left", expand=True,
                                                                                 fill="x", padx=4)
        ttk.Button(d, text="Yeni oyun (yeni tur)", command=self._yeni_tur).pack(side="left", expand=True, fill="x")
        ttk.Button(d, text="Gonderimi durdur", command=self._durdur).pack(side="left", expand=True,
                                                                         fill="x", padx=(4, 0))
        self.durum = ttk.Label(c, text="", wraplength=520, justify="left")
        self.durum.grid(row=6, column=0, columnspan=3, sticky="w", pady=(10, 0))
        self.link = tk.Label(c, text="", fg="#1a5fb4", cursor="hand2", font=("Segoe UI", 9, "underline"))
        self.link.grid(row=7, column=0, columnspan=3, sticky="w")
        self.link.bind("<Button-1>", lambda e: self.link.cget("text") and webbrowser.open(self.link.cget("text")))
        c.columnconfigure(1, weight=1)
        self._yenile()

    # ------------------------------------------------------------ ayarlar
    def _ayarlari_al(self):
        jeton = self.jeton.get().strip()
        gor = next((k for ad, k in GORUNURLUK if ad == self.gorunurluk.get()), "public")
        gec = max(0, min(3600, _gecikme_sn(self.gecikme.get())))
        yeni = {"lichess_jeton": jeton, "lichess_gorunurluk": gor, "lichess_gecikme": gec}
        self.ekran.ayar.update(yeni)
        for k, v in yeni.items():   # ana ekranin ayar degiskenleri de (kaydederken onlar okunur)
            if k in getattr(self.ekran, "d", {}):
                self.ekran.d[k].set(str(v))
        self.ekran._ayarlari_kaydet()
        if not jeton:
            messagebox.showwarning("Jeton yok", "Once Lichess jetonunu girin ('Jeton al').", parent=self)
            return None
        return jeton, gor, gec

    def _baslik(self):
        a = self.ekran.ayar
        tur = hamle_kayit.TURNUVA.get("etkinlik") if hasattr(hamle_kayit, "TURNUVA") else ""
        return tur or f"{a.get('beyaz_adi') or 'Beyaz'} - {a.get('siyah_adi') or 'Siyah'}"

    def _yeni_yayin(self, jeton, gor):
        eski = getattr(self.ekran, "lichess_yayin", None)
        if eski is not None:
            eski.durdur()
        self.ekran.lichess_yayin = yayin.LichessYayin(jeton, hamle_kayit.os.getcwd(), gor)
        return self.ekran.lichess_yayin

    # ------------------------------------------------------------ islemler
    def _bu_oyun(self):
        ayar = self._ayarlari_al()
        if ayar is None:
            return
        jeton, gor, gec = ayar
        pgn = hamle_kayit.lichess_yolu(self.ekran.ayar.get("pgn") or "oyun.pgn")
        if not os.path.exists(pgn) and not self.ekran.kayitci.calisiyor:
            messagebox.showinfo("Oyun yok", "Su an kaydedilen bir oyun yok. Once BASLAT'a basin.", parent=self)
            return
        self._yeni_yayin(jeton, gor).baslat(pgn, self._baslik(), gecikme=gec)
        self._yenile()

    def _kayitli(self):
        ayar = self._ayarlari_al()
        if ayar is None:
            return
        jeton, gor, _ = ayar
        oyunlar = sorted(glob.glob(os.path.join(hamle_kayit.OYUNLAR_KLASORU, "*_oyun.pgn")), reverse=True)
        if not oyunlar:
            messagebox.showinfo("Kayitli oyun yok", f"{hamle_kayit.OYUNLAR_KLASORU} klasorunde oyun yok.", parent=self)
            return
        sec = tk.Toplevel(self)
        sec.title("Gonderilecek oyunu secin")
        liste = tk.Listbox(sec, width=70, height=14)
        liste.pack(fill="both", expand=True, padx=8, pady=8)
        for yol in oyunlar[:100]:
            liste.insert("end", self._ozet(yol))
        liste.selection_set(0)

        def gonder():
            i = liste.curselection()
            if not i:
                return
            yol = oyunlar[i[0]]
            sec.destroy()
            try:
                kopya = lichess_kopyasi(os.getcwd(), yol)
            except (OSError, ValueError) as e:
                messagebox.showerror("Okunamadi", str(e), parent=self)
                return
            self._yeni_yayin(jeton, gor).baslat(kopya, self._baslik(), tek_sefer=True)
            self._yenile()
        ttk.Button(sec, text="Lichess'e gonder", command=gonder).pack(pady=(0, 8))
        liste.bind("<Double-Button-1>", lambda e: gonder())

    @staticmethod
    def _ozet(yol):
        try:
            with open(yol, encoding="utf-8") as f:
                o = chess.pgn.read_game(f)
            hamle = (o.end().ply() + 1) // 2 if o is not None else 0
            adlar = f"{o.headers.get('White', '?')} - {o.headers.get('Black', '?')}" if o is not None else "?"
            sonuc = o.headers.get("Result", "*") if o is not None else ""
        except (OSError, ValueError):
            hamle, adlar, sonuc = 0, "?", ""
        tarih = os.path.basename(yol)[:16].replace("_", " ")
        return f"{tarih}   {adlar}   {hamle} hamle   {sonuc}"

    def _yeni_tur(self):
        y = getattr(self.ekran, "lichess_yayin", None)
        if y is None or not y.durum().get("calisiyor"):
            messagebox.showinfo("Yayin yok", "Once 'Bu oyunu gonder' ile yayini baslatin.", parent=self)
            return
        y.yeni_tur()

    def _durdur(self):
        y = getattr(self.ekran, "lichess_yayin", None)
        if y is not None:
            y.durdur()
        self._yenile()

    def _yenile(self):
        if not self.winfo_exists():
            return
        y = getattr(self.ekran, "lichess_yayin", None)
        d = y.durum() if y is not None else {}
        self.durum.config(text=d.get("mesaj") or "Yayin kapali. Gonderim yalniz siz baslatinca olur.")
        self.link.config(text=d.get("url") or "")
        self.after(1000, self._yenile)


def durum_metni(ekran):
    """Ana ekrandaki kisa yayin satiri."""
    y = getattr(ekran, "lichess_yayin", None)
    if y is None:
        return "Lichess: kapali"
    d = y.durum()
    on = "Lichess: " + ("YAYINDA" if d.get("calisiyor") else "kapali")
    if d.get("calisiyor") and d.get("gecikme"):
        on += f" ({_gecikme_adi(d['gecikme'])} gecikmeli)"
    return f"{on} - {d.get('mesaj') or ''}"
