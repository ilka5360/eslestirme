# Test raporu (AJAN 3 - TESTCI) - v90

Kaynak dosyalara dokunulmadi, git'e dokunulmadi. Betikler /tmp/t3 altinda (sim.js, tur4.js, de.js, ui.js, trf.js, cls*.js, abl.js). Ek cikti: _plan/test3_kotu_vakalar.json (Bulgu 2'nin 5 yeniden uretilebilir girdisi: state+opts+yeni/eski eslesme).

## TUR 1 - GECTI
- `bash testler/run_all.sh`: 19 dosya GECTI, "TUM TESTLER GECTI" (16 SM dosyasi dahil; engine.sha256 dosyasi yok, kontrol atlandi).
- `node --check`: 41 .js dosyasi (vendor haric), sozdizimi hatasi 0.

## TUR 2 - GECTI
- run_all.sh ikinci ve ucuncu kez: ayni sonuc (19/19), flaky yok.
- test_fide2026.js tek basina: 17 gecti, 0 hata. Cikti dogrulandi: Laxman BH 55 / BH-C1 50 / SB 37.25; Ornek 01 BH 49.5; 02 = 4.0; 03 = 63 / 58; 04 = 69; 06 = 14.0 / 11.5; 'sm' zero-bye BH=3 sabit.

## TUR 3 - GECTI (1 uyari bulgusu, Bulgu 2)
Rastgele simulasyon: 320 tohum x iki mod (sm, fide2026) = 640 turnuva (8-60 oyuncu, 5-9 tur, %35 cekilme, %25 yarim/0 bye, %4 hukmen), ~4440 tur eslemesi.
- Tek oyuncu iki kayitta / eksik kapsam: 0. Tek bye + cift sayida bye yok: 0. Ikinci PAB: 0.
- Rakiple tekrar eslesme: sm'de 0; fide2026'da (hukmen disinda) 0.
- Mutlak renk ihlali: 2 kayit (sm+fide2026 ayni vaka, t214 n8 7 tur, r6) ve ikisinde de motor `relaxedLevel=-1` ve "DIKKAT: Mutlak renk kurali ihlal edilmeden eslendirme bulunamadi" notunu uretiyor; eski motor ayni cikti -> beklenen davranis. Son tur topscorer istisnasi 22 kez (serbest).
- Hata firlatma: 14 "Eslendirme bulunamadi" (7 turnuva x 2 mod); hepsi kucuk alan (n 8-11, 6-8 aktif oyuncu, r6-r8) ve ESKI MOTOR DA AYNI DURUMDA FIRLATIYOR (pre-existing, mantikli: bos eslendirme yok). Baska hata 0.
- Belirlilik: her turda iki cagri ayni cikti (nondet = 0).
- 'sm' modunda eski motorla (/tmp/yedek_1795977523) tur-tur karsilastirma (ayni durum, yeni motorun hamleleriyle ilerletilerek): 190 / ~2220 turda fark (%8,6):
  - yalniz masa sirasi: 42 (M4, beklenen)
  - yalniz renk (ayni rakipler): 2 (M3 5.2.2 / beklenen)
  - ayni puanli farkli bye adayi: 76 (bye-differs; puan ayni, oyun sayisi C9/M8 etkisi; beklenen)
  - bye farkli ve puan metrigi farkli: 3 (2 daha iyi, 1 daha kotu)
  - farkli rakipler (opponents-differ): 67 (63 ayni puan-farki metrigi, 4 daha KOTU, 0 daha iyi)
  - eski motorun hata verdigi durum: 0
  Beklenen tur disi (renk/masa/bye-adayi) fark yok; fakat metrik olarak daha kotu 5 vaka var (Bulgu 2).

## TUR 4 - GECTI (1 dusuk onem pre-existing bulgu, Bulgu 3)
- bergerTable: /tmp/bv.js ile manual Ek-1 (4,6,8,10,12,14,16 oyuncu): "bad 0", yon (renk) "orientation bad 0", tek sayili n icin yonsuz "odd undirected bad 0". (bv.js'deki "odd bad 28" betigin bye cifti yonunu karsilastirmasindan; gercek hata degil.) Ek: n=3..40, tek/cift devre: her tur kimse iki kez yok, her cift tam bir kez (tek devre), tur sayisi dogru -> hata 0.
- computeStandings: 146 turnuva (Swiss+Berger, puansiz/ratingli, cekilme, hukmen, bye, ara tur) x 3 unplayed modu (sm/fide/fide2026) x Koya limiti {0,50} x TUM 38 TB anahtari (sbc1,bpg,std,fb,fbc1,tpn,tpnr,rtng,rtngr dahil) x {tam, yari tur} = 78.840 cagri: NaN/undefined/sonsuz 0, satir sayisi hep dogru, yinelenen satir 0, ayni girdi ayni siralama.
- DE 6.2/6.3: 4'lu Berger dairesel (1>2>3>1) -> hata yok, 1,2,3,4; rastgele Berger n=4-8 x 3 TB sirasi x 2 mod = 2400 siralama: bozuk sira/hata 0 (puan azalmayan). Swiss kucuk senaryo [81] ve [11] ayni. (Ayrintili 6.2/6.3 vektorleri test_fide2026'da gecti.)
- TUNx gidis-donus (tunxout.build -> tunx.parse -> toCategory), rastgele 98 Swiss turnuva: eslesmeler+sonuclar (hukmen dahil), bye, 0-puan kayitlari, ad/rating/elo ayni; yarim bye yoksa siralama (puan, sira) ayni. Fark 0. (Yarim bye 0 olarak yazilir - bilinen, warnings() uyariyor.) Tek sorun: Bulgu 3.

## TUR 5 - GECTI (1 orta onem bulgu, Bulgu 1)
jsdom (/tmp/jd) vardi; index.html betikleri satir ici gomulerek yuklendi (jsdom 31'de ResourceLoader yok; sunucu baslatma izni reddedildi), localStorage'a 3 kategorili DB (Swiss 13 oyuncu, Berger 6, Swiss 9) konuldu.
- Tum sekmeler (ayar, spor, rounds, stand, cross) x Swiss/Berger + #/kurallar + ana sayfa + arsiv: hata, window.onerror, unhandledrejection, 'undefined'/'NaN' metni 0.
- Ayar: pairMode, halfMax, tbUnp (3 secenek: sm/fide/fide2026), koyaLim, schDef kontrolleri var; degistirince ayar kaydediliyor (pairMode=fide2026, halfByeMax=2, tbKoyaLimit=3, defaultTime=15).
- 6.7(3) karti gorunur (3 oyunsuz); onay kutusuz tiklama uyari verir; onayli eslestirme calisir (4 -> 5 eslesme).
- Cekilme diyalogu aciliyor, 0/1/2 secenekli `wd_skip` (zero/half) var, half secilince "5. turda eslesmeyecek"; Berger'de Sporcular'da cekilme dugmesi (6 adet) ve diyalog var, islem hatasiz.
- 'Neden bu eslesme': rd.explain ile 5 adet <details class="why"> render edildi (metin dogru). AMA bkz. Bulgu 1 (kalicilik).
- TRF indir: dugme var, dosya adi dogru, ciktida basliklar 012,022,032,042,052,062,072,082,092,102,112,122,132,XXR,XXC,BBW; 001 satirlari (131 sutun, hepsi ayni uzunluk): sira 5-8, cinsiyet 10, unvan 11-13, ad 15-47, rating 49-52, fed 54-56, FIDE no 58-68, dogum 70-79, puan 81-84, sira 86-89, tur bloklari 92'den 10'ar sutun (rakip 4, renk 97, sonuc 99); PAB "0000 - U"; CRLF. Gercek kategori 3'u icin 001 sayisi = oyuncu sayisi.
- Kurallar sayfasi: 2 tablo / 54 satir, SB-1, BPG, FB, TPN, RTNG, Koya, FIDE 2026, 6.7 metinleri var, undefined yok.
- Surum tutarliligi: version.json 90 = app.js VERSION.no 90 = sw.js eslestirme-v90. sw.js FILES (32 girdi): hepsi diskte var, index.html'deki tum <script>/href ve js/ altindaki 19 dosya (js/trfout.js dahil) listede.
- YAPILAMAYAN: gercek tarayici/Service Worker/yazdirma, dosya indirme (Blob stub'landi), CSS gorunumu; jsdom'da 'sonuc dosyasi acma' yok.

## BULGULAR (onem sirasi)

1. [ORTA] 'Neden bu eslesme' aciklamasi sayfa yenilenince / yedekten yuklenince kayboluyor. js/model.js `fixCat`, satir ~506-509: `o.rounds = c.rounds.map(r => ({ pairings, byes, skip, notes }))` yalnizca bu 4 alani tasiyor; `rd.explain` (model.js:259'da pairRound ekliyor) ve `rd.autoWd` dusuyor (autoWd eski surumde de dusuyordu). Yeniden uretim: pairRound ile bir tur esle -> rd.explain dolu (5 kayit) -> JSON'a yaz -> M.migrate/uygulama yuklemesi -> `rounds[i].explain` bos (jsdom: explainInApp [0,0,0,0]); Turlar'da "Neden bu eslesme?" gorunmez. Beklenen: saklanan aciklama korunur. Onerilen: fixCat'te `explain: Array.isArray(r.explain) ? r.explain : undefined` (ve istenirse autoWd) ekle. (test_fide_dutch yalniz motor ciktisini sinar, kalicilik testi yok.)

2. [ORTA, PLAUSIBLE - 'sm' modunda eski motora gore kalite gerilemesi] 2220 rastgele turdan 5'inde yeni motor eskisine gore daha cok esit-olmayan-puanli cift / daha buyuk puan farki uretiyor (0 vakada daha iyi). Ornek (test3_kotu_vakalar.json[0], n30, 9 tur, r4): yeni 4 esitsiz cift (toplam fark 2.5) + bye p16; eski 3 esitsiz cift (1.5) + bye p23. Yeni motor 1 puanli gruptan p29'u (onceki turda zaten 'D' float) asagi kaydiriyor, boylece 0.5'lik grupta p2 de asagi kayiyor; eski p30'u kaydirip p2-p30 esliyordu. Manual C.04.3'te [C6]/[C7]/[C8] (kayan sayisi/puani, sonraki bracket uyumu) [C9]'dan (bye adayinin oynanmamis oyun sayisi) ONCE gelir; yeni siralamada engine.js satir ~604 `psdK || byeG || cost || d1...` ve psdKey'e bye `score:gp` eklenmesi (satir ~515-516) alt bracket'in kayan sayisini hesaba katmadan C9'u one aliyor olabilir. NEDEN TAM IZOLE EDILMEDI: byeG'yi kaldiran kopya (/tmp/t3/eng_noByeG.js) 5 vakadan yalniz 1'ini duzeltiyor; diger vakalar M9/M10 siralamasindan (d1/u1/d2/u2/v18-v21) olabilir. Ikinci ornek (r5/7, n19, bye yok): yeni 3 esitsiz cift, eski 1. Beklenen: 'sm' modunda eski motorla ayni ya da en az o kadar iyi puan farki. Yeniden uretim: testler/ disinda `node /tmp/t3/sim.js 1 320` + `node /tmp/t3/cls.js && node /tmp/t3/cls3.js`, ya da test3_kotu_vakalar.json'daki state/opts ile E.pairSwiss (yeni) ve /tmp/yedek_1795977523/engine.js (eski) karsilastirmasi. Karar ajan 2/ana oturumda (M10 zaten "riskli" etiketli; bagimsiz denetleyici olmadan dogrulanamaz).

3. [DUSUK, pre-existing, v90 ile ilgisiz] Kulup VE federasyon alani ikisi de bos olan sporcularla `TunXOut.build` -> `TunX.parse` gidis-donusu "Dosyada sporcu bulunamadi." hatasi veriyor (js/tunx.js ~satir 47-49: bos kulup dizisi (00 00) dolgu sayilip atlaniyor). Yeniden uretim: M.addPlayers ile club/fed olmadan 10 sporcu, 3 tur, TO.build, TX.parse. Eski surumde (yedek) ayni. Kulup ya da fed'den biri doluysa sorun yok. Yalnizca Esle'nin kendi okuyucusunu etkiler (Swiss-Manager'in okumasi test edilemedi).

## Notlar
- Hatasiz alanlar: pairMode degisimi, tbUnp/halfMax/koya/defaultTime kaydi, 6.7(3) kart, cekilme diyalogu, TRF, Kurallar, surum/sw tutarliligi.
- Eklenen dosya: yalniz _plan/test_raporu.md ve _plan/test3_kotu_vakalar.json.
