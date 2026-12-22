"""Program ekranindaki dijital tahta paneli (canli yayin sitelerindeki oyun sayfasina benzer duzen).

Solda tahta (son hamle vurgulu, sah cekilince kirmizi), sagda koyu panelde:
  ustte siyahin saati ve adi, ortada iki sutunlu hamle listesi ve gezinme dugmeleri,
  altta beyazin adi ve saati. Saati isleyen tarafin saati parlak gorunur.
Hamle listesinde bir hamleye tiklayinca o konum gosterilir; >| ile canliya donulur.
"""
import tkinter as tk
from tkinter import font as tkfont

import chess

ACIK, KOYU = "#f0d9b5", "#b58863"
ACIK_SON, KOYU_SON = "#cdd26a", "#aaa23a"       # son hamle vurgusu
SAH_RENGI = "#e8503a"
ARKA = "#161512"
PANEL = "#262421"
PANEL2 = "#302e2c"
YAZI = "#bababa"
PARLAK = "#ffffff"

DOLU = {chess.KING: "\u265a", chess.QUEEN: "\u265b", chess.ROOK: "\u265c",
        chess.BISHOP: "\u265d", chess.KNIGHT: "\u265e", chess.PAWN: "\u265f"}
BOS_CIZGI = {chess.KING: "\u2654", chess.QUEEN: "\u2655", chess.ROOK: "\u2656",
             chess.BISHOP: "\u2657", chess.KNIGHT: "\u2658", chess.PAWN: "\u2659"}


def _yazi_tipi(kok):
    aileler = set(tkfont.families(kok))
    for ad in ("Segoe UI Symbol", "DejaVu Sans", "Arial Unicode MS", "FreeSerif"):
        if ad in aileler:
            return ad
    return "TkDefaultFont"


class DijitalTahta(tk.Frame):
    def __init__(self, ust, kare=60):
        super().__init__(ust, bg=ARKA)
        self.kare = kare
        self.simge_tipi = _yazi_tipi(self)
        self.baslangic_fen = chess.STARTING_FEN
        self.sanlar = []          # hamle listesi (SAN)
        self.ucilar = []          # ayni hamleler UCI olarak (kural disi / sira disi hamleler icin de konum kurulur)
        self.isaretli = set()     # kural/sira disi olarak isaretlenen hamlelerin sirasi (0'dan)
        self.gosterilen = None    # None = canli (son konum); sayi = o kadar yarim hamleden sonraki konum
        self.adlar = {"beyaz": "Beyaz", "siyah": "Siyah"}
        self.saatler = {"beyaz": None, "siyah": None}
        self.akan = None
        self.sonuc = None
        self._son_cizim = None
        self.kare_tiklandi = None   # fonksiyon(kare_no, olay): tahtada bir kareye tiklaninca

        self.tuval = tk.Canvas(self, width=8 * kare, height=8 * kare, bg=ARKA, highlightthickness=0)
        self.tuval.pack(side="left", anchor="n", padx=(0, 10), pady=4)
        self.tuval.bind("<Button-1>", self._tikla)
        self.tuval.bind("<Button-3>", self._tikla)

        sag = tk.Frame(self, bg=ARKA, width=270)
        sag.pack(side="left", fill="y", pady=4)
        sag.pack_propagate(False)
        self.saat_et = {}
        self.ad_et = {}
        for renk in ("siyah", "beyaz"):
            saat = tk.Label(sag, text="--:--", font=("Segoe UI", 30, "bold"), bg=PANEL, fg=YAZI,
                            anchor="w", padx=12)
            ad = tk.Label(sag, text="", font=("Segoe UI", 13), bg=PANEL2, fg=YAZI, anchor="w", padx=12, pady=4)
            self.saat_et[renk], self.ad_et[renk] = saat, ad
        self.saat_et["siyah"].pack(fill="x")
        self.ad_et["siyah"].pack(fill="x")

        gez = tk.Frame(sag, bg=PANEL2)
        gez.pack(fill="x")
        for metin, is_ in (("\u23ee", self.basa), ("\u25c0", self.geri), ("\u25b6", self.ileri), ("\u23ed", self.sona)):
            tk.Button(gez, text=metin, command=is_, bg=PANEL2, fg=YAZI, activebackground=PANEL,
                      activeforeground=PARLAK, relief="flat", font=("Segoe UI Symbol", 12), bd=0,
                      width=4).pack(side="left", expand=True, fill="x")
        self.liste = tk.Text(sag, bg=PANEL, fg=YAZI, font=("Consolas", 12), relief="flat", bd=0,
                             cursor="hand2", wrap="none", padx=6, pady=4, height=10)
        self.liste.pack(fill="both", expand=True)
        self.liste.tag_configure("no", foreground="#777777", background=PANEL2)
        self.liste.tag_configure("secili", background="#2e4a6b", foreground=PARLAK)
        self.liste.tag_configure("sonuc", foreground=PARLAK, justify="center")
        self.liste.tag_configure("kuraldisi", foreground="#ff5c5c", underline=True)
        self.liste.tag_configure("duzeltme", foreground="#e0b040")
        self.liste.config(state="disabled")

        self.ad_et["beyaz"].pack(fill="x")
        self.saat_et["beyaz"].pack(fill="x")
        # Sagdaki bos alan: program ekrani buraya gunlugu yerlestirir
        self.ek_alan = tk.Frame(self, bg=ARKA)
        self.ek_alan.pack(side="left", fill="both", expand=True, padx=(10, 0), pady=4)
        self.ciz()

    # ------------------------------------------------------------ veri
    def guncelle(self, baslangic_fen=None, sanlar=None, adlar=None, saatler=None, akan=None, sonuc=None,
                 ucilar=None, isaretli=None):
        degisti = False
        if ucilar is not None and list(ucilar) != self.ucilar:
            self.ucilar, degisti = list(ucilar), True
        if isaretli is not None and set(isaretli) != self.isaretli:
            self.isaretli, degisti = set(isaretli), True
        if baslangic_fen is not None and baslangic_fen != self.baslangic_fen:
            self.baslangic_fen, degisti = baslangic_fen, True
            self.gosterilen = None
        if sanlar is not None and list(sanlar) != self.sanlar:
            yeni = list(sanlar)
            if self.gosterilen is not None and self.gosterilen > len(yeni):
                self.gosterilen = None
            self.sanlar, degisti = yeni, True
        if adlar:
            self.adlar.update({k: v for k, v in adlar.items() if v})
        if saatler is not None:
            self.saatler = saatler
        self.akan = akan
        if sonuc != self.sonuc:
            self.sonuc, degisti = sonuc, True
        self._paneli_yaz()
        if degisti:
            self._listeyi_yaz()
            self.ciz()

    def _konum(self, n=None):
        b = chess.Board(self.baslangic_fen)
        hamleler = []
        uci_var = len(self.ucilar) == len(self.sanlar)
        for i, san in enumerate(self.sanlar[: len(self.sanlar) if n is None else n]):
            if uci_var and self.ucilar[i].startswith("@"):
                b = chess.Board(self.ucilar[i][1:])   # elle konum duzeltmesi: yeni konumdan devam
                hamleler.append(None)
                continue
            try:
                # UCI varsa ondan kur: kural disi hamle / bos hamle ("--") de tahtaya islenir
                m = chess.Move.from_uci(self.ucilar[i]) if uci_var else b.parse_san(san)
            except ValueError:
                break
            hamleler.append(m)
            b.push(m)
        return b, (hamleler[-1] if hamleler else None)

    # ------------------------------------------------------------ cizim
    def ciz(self):
        b, son = self._konum(self.gosterilen)
        anahtar = (b.fen(), son)
        if anahtar == self._son_cizim:
            return
        self._son_cizim = anahtar
        t, k = self.tuval, self.kare
        t.delete("all")
        sah = b.king(b.turn) if b.is_check() else None
        boy = int(k * 0.78)
        for sq in chess.SQUARES:
            dosya, sira = chess.square_file(sq), chess.square_rank(sq)
            x, y = dosya * k, (7 - sira) * k
            acik = (dosya + sira) % 2 == 1
            renk = ACIK if acik else KOYU
            if son is not None and sq in (son.from_square, son.to_square):
                renk = ACIK_SON if acik else KOYU_SON
            t.create_rectangle(x, y, x + k, y + k, fill=renk, outline="")
            if sq == sah:
                t.create_oval(x + 4, y + 4, x + k - 4, y + k - 4, fill=SAH_RENGI, outline="")
            yazi_renk = KOYU if acik else ACIK
            if dosya == 0:
                t.create_text(x + 3, y + 2, text=str(sira + 1), anchor="nw", fill=yazi_renk,
                              font=("Segoe UI", 8, "bold"))
            if sira == 0:
                t.create_text(x + k - 3, y + k - 2, text="abcdefgh"[dosya], anchor="se", fill=yazi_renk,
                              font=("Segoe UI", 8, "bold"))
            tas = b.piece_at(sq)
            if tas is not None:
                cx, cy = x + k / 2, y + k / 2 + 2
                if tas.color == chess.WHITE:
                    t.create_text(cx, cy, text=DOLU[tas.piece_type], fill="#ffffff", font=(self.simge_tipi, boy))
                    t.create_text(cx, cy, text=BOS_CIZGI[tas.piece_type], fill="#202020", font=(self.simge_tipi, boy))
                else:
                    t.create_text(cx, cy, text=DOLU[tas.piece_type], fill="#1a1a1a", font=(self.simge_tipi, boy))
        if self.gosterilen is not None:
            t.create_rectangle(0, 0, 8 * k, 26, fill="#2e4a6b", outline="")
            t.create_text(4 * k, 13, text="Gecmis konum gosteriliyor - canliya donmek icin \u23ed",
                          fill="#ffffff", font=("Segoe UI", 10, "bold"))

    def _paneli_yaz(self):
        for renk in ("beyaz", "siyah"):
            sure = self.saatler.get(renk)
            akan = self.akan == renk
            self.saat_et[renk].config(text=sure or "--:--",
                                      bg="#3d6e2a" if akan else PANEL, fg=PARLAK if akan else YAZI)
            nokta = "\u25cf " if akan else "   "
            self.ad_et[renk].config(text=f"{nokta}{self.adlar[renk]}")

    def _listeyi_yaz(self):
        L = self.liste
        L.config(state="normal")
        L.delete("1.0", "end")
        b = chess.Board(self.baslangic_fen)
        uci_var = len(self.ucilar) == len(self.sanlar)
        satir_acik = False   # beyazin hamlesi yazildi, siyahinki bekleniyor
        for i, san in enumerate(self.sanlar):
            u = self.ucilar[i] if uci_var else None
            if u is not None and u.startswith("@"):
                if satir_acik:
                    L.insert("end", "\n")
                    satir_acik = False
                self._hamle_yaz(i, satir=True)
                b = chess.Board(u[1:])
                continue
            if b.turn == chess.WHITE:
                L.insert("end", f"{b.fullmove_number:>3} ", "no")
                self._hamle_yaz(i)
                satir_acik = True
            else:
                if not satir_acik:
                    L.insert("end", f"{b.fullmove_number:>3} ", "no")
                    L.insert("end", f" {'...':<7}")
                self._hamle_yaz(i)
                L.insert("end", "\n")
                satir_acik = False
            try:
                b.push(chess.Move.from_uci(u) if u else b.parse_san(san))
            except ValueError:
                break
        if satir_acik:
            L.insert("end", "\n")
        if self.sonuc:
            L.insert("end", f"\n{self.sonuc}\n", "sonuc")
        L.config(state="disabled")
        self._secimi_isaretle()

    def _hamle_yaz(self, i, satir=False):
        etiket = f"h{i}"
        if satir:   # elle konum duzeltmesi: ayri satir
            self.liste.insert("end", f"    {self.sanlar[i]}\n", (etiket, "duzeltme"))
            self.liste.tag_bind(etiket, "<Button-1>", lambda e, n=i + 1: self.git(n))
            return
        etiketler = (etiket, "kuraldisi") if i in self.isaretli else (etiket,)
        self.liste.insert("end", f" {self.sanlar[i]:<7}", etiketler)
        self.liste.tag_bind(etiket, "<Button-1>", lambda e, n=i + 1: self.git(n))

    def _secimi_isaretle(self):
        self.liste.tag_remove("secili", "1.0", "end")
        n = len(self.sanlar) if self.gosterilen is None else self.gosterilen
        if n > 0:
            araliklar = self.liste.tag_ranges(f"h{n - 1}")
            if araliklar:
                self.liste.tag_add("secili", araliklar[0], araliklar[1])
                if self.gosterilen is None:
                    self.liste.see("end")
                else:
                    self.liste.see(araliklar[0])

    def _tikla(self, olay):
        if self.kare_tiklandi is None:
            return
        dosya, sira = int(olay.x // self.kare), 7 - int(olay.y // self.kare)
        if 0 <= dosya < 8 and 0 <= sira < 8:
            self.kare_tiklandi(chess.square(dosya, sira), olay)

    # ------------------------------------------------------------ gezinme
    def git(self, n):
        self.gosterilen = None if n >= len(self.sanlar) else max(0, n)
        self._secimi_isaretle()
        self.ciz()

    def basa(self):
        self.git(0)

    def geri(self):
        n = len(self.sanlar) if self.gosterilen is None else self.gosterilen
        self.git(n - 1)

    def ileri(self):
        n = len(self.sanlar) if self.gosterilen is None else self.gosterilen
        self.git(n + 1)

    def sona(self):
        self.git(len(self.sanlar))
