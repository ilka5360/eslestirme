# Eşle – FIDE Arbiter Manual 2026 uyum: UYGULAMA PLANI (AJAN 1 / Analist)

Hazırlayan: analist ajan. Kod DEĞİŞTİRİLMEDİ. Deneyler `/tmp/exp_base` kopyası üzerinde yapıldı (proje dosyalarına dokunulmadı).
Kaynaklar: `FIDE_Arbiter_Manual_2026_Uyum_Raporu.md`, `/tmp/am.txt` (C.04.1/2 satır 5276-5630, C.04.3 5705-7190, C.05 10782-10830, C.07 11269-11830), `engine.js`, `js/model.js`, `js/tview.js`, `js/tunxout.js`.
Etiketler: **KARAR: uygula** · **KARAR: uygula, riskli** · **KARAR: uygulama** · **KARAR: bilinçli sapma**.

---------------------------------------------------------------------
## 0. Başlangıç ölçümü ve deney sonuçları

`bash testler/run_all.sh` (bu oturumda): **15/15 test dosyası GEÇTİ, "TÜM TESTLER GEÇTİ"**
(test_csv, fide_elo, rules, swissmanager_10yas/acik/coklu/gen/onkayit/yeni4, tb_tsf, tbdefs, tunx, version, yonerge, yonerge_mart).
Not: `run_all.sh` içindeki `../engine.sha256` denetimi dosya olmadığı için ATLANIYOR (engine.js değişimi engellenmiyor). `js/model.js` başlığı "engine.js'e DOKUNMAZ" diyor; bu plan bilerek engine.js'i değiştirir, ilk adımdan önce `cp -r` ile yedek alınmalı (proje git deposu değil).

Deney yöntemi: her düzeltme `/tmp/exp_base` kopyasına tek başına yamalandı, 15 testin tamamı koşuldu; ayrıca rastgele turnuva simülasyonu (9-30 sporcu, 5-7 tur, rastgele sonuç, %2 hükmen) ile eski/yeni motor aynı geçmişte karşılaştırıldı (240 simülasyon, ~1450 tur eşlendirmesi).

| Deney (yama) | 15 test | Rastgele simülasyonda değişen tur (≈1440 turda) | Yorum |
|---|---|---|---|
| T1 topscorer `>=` → `>` | **KALDI**: `test_swissmanager_coklu` 10 yaş (40) 6. tur | – | SM gerçek verisi `>=` kullanıyor |
| T12 1. tur rengi TPN paritesi | **KALDI**: `test_swissmanager_yeni4` 14 yaş (24) 1. tur | – | SM, renkleri listedeki sıraya göre veriyor |
| T2 C3 muafiyeti `a\|\|b` | geçti | 0 | SM verisi ayırt etmiyor |
| T3 5.2.2 geniş renk farkı | geçti | 4 / 1440 (hepsi son tur) | |
| T4 masa sırası 3. ölçüt `_hi.no` | geçti | 0 (yalnız masa sırası) | |
| T5 yarım bye → 'D' float; T5b hükmen yenilgi float değil | geçti | 8 / 1440 | SM verisi yarım bye içermiyor |
| T6 hükmen sonrası tekrar eşleşme serbest | geçti | **31 / 1440** | en etkili sapma (kullanıcı kararı: korunur) |
| T7 yarım bye PAB'ı engellemesin | geçti | 0 (sim. yarım bye üretmiyor) | |
| T8 [C9] PAB'da oynanmış oyun | geçti | 19 / 1440 | sentetik vektörle doğrulandı (bkz. madde 8) |
| T9 [C14]-[C17] ayrı sayaçlar, sırası D1,U1,D2,U2 | geçti | 11 / 1440 | |
| T11 T9 + [C18]-[C21] fark vektörleri | geçti | 6 / 1440 | |
| T10 DE 6.2 "yeniden uygula" | geçti | – | rastgele Berger'de farkı gösterdi (madde 17) |
| T2+T3+T4+T5+T5b+T8+T11+T6 birlikte | geçti | 8 / 236 (yeni set) | birbirini bozmuyor |

Genel sonuç: 16 SM dosyası **çoğu manual düzeltmesini ayırt edemiyor**; yalnız iki sapma (topscorer `>=`, 1. tur renk sırası) SM verisiyle kanıtlanmış. Diğer her değişiklik SM'yi bozmuyor ama "SM ile aynı" kanıtı da vermiyor. Bu yüzden madde 20'deki bağımsız denetleyici (bbpPairings/JaVaFo) çapraz testi, kalite ölçütü değişikliklerinin (madde 8-10) doğruluğunu ancak onunla kanıtlanabilir; yine de metne birebir uydukları için önerilir.

### 0.1 Raporda YANLIŞ veya EKSİK bulunanlar (yeniden doğrulama)
1. 3.2/1 (topscorer `>`) ve 3.2/12 (1. tur renk TPN paritesi): manual haklı ama **Swiss-Manager gerçek verisi tersini yapıyor** → hata değil, bilinçli sapma (madde 1, 12).
2. 3.2/15 (TPN düzeltmesi) kısmen YANLIŞ: `js/tview.js:258 refreshNumbers` zaten `c.rounds.length <= 3` iken yeniden numaralıyor (yani 4. tur eşlenene kadar). Eksik olan yalnız `M.canReorder/resortStart/fixNames` (`model.js:161`) – onlar ilk eşleştirmeden sonra kapalı.
3. §4 "6.2 hepsi oynamışsa ... tekrar uygula ✅" YANLIŞ: `rankGroup` bölmeden sonra `ci + 1`'e geçiyor, DE'yi alt gruba yeniden uygulamıyor (rastgele Berger'de farkı gösterdim, madde 17).
4. §4 "7.2 WON ✅" Swiss için YANLIŞ: `t.won` hükmen galibiyeti de sayıyor (`engine.js:801`); manual 7.2 "over the board".
5. §4 "7.6 REP ✅" YANLIŞ: `t.rep` (`engine.js:829`) yarım bye ('half') ve hükmen yenilgiyi ('floss') de sayıyor; manual 7.6: tur sayısı − (yarım bye + sıfır bye + hükmen yenilgi).
6. RAPORDA YOK: **APRO ile APPO yer değiştirmiş** (`engine.js:852-853`): manual 10.4 APRO = rakiplerin **TPR** ortalaması, 10.5 APPO = rakiplerin **PTP** ortalaması; kod tersini hesaplıyor (TB_DEFS açıklamaları da ters).
7. RAPORDA YOK: **PTP, sıfır puanda** manual 10.3'e göre "en düşük rakip ratingi − 800"; kod 0 veriyor (`engine.js:847`, ikili arama 0'dan başlıyor).
8. RAPORDA YOK: `gotUnplayedPoint` (`engine.js:133`) `x.pts > 0` şartı yüzünden **PAB değeri 0 seçilirse** daha önce PAB alan oyuncu tekrar PAB alabilir ([C2] ihlali). Kod okumasıyla; sentetik tekrar üretemedim.
9. RAPORDA YOK: PAB puanı ayarı (`ACT.setBye`, `tview.js:68`) tur başladıktan sonra da değişiyor ve `buildHistory` her okumada `settings.byePoints` kullandığı için **geçmiş turların bye puanları geriye dönük değişir** (madde 14).
10. RAPORDA YOK: `tunxout.js` `half` bye'ı `65534/0` (0 puanlı) yazıyor → SM'ye ½ puan aktarılmıyor.
11. RAPORDA YOK: yarım bye yalnız `byePoints == 0.5` iken `skipNext='half'` oluyor (`model.js:273`), yani "istek bye'ı" ile "PAB değeri" bağlı; 6.7(4) "bir kez" sınırı yok.
12. §2 "Berger C.05 6.6 ⚠️ uygulama çekilmeyi hükmenle işliyor" YANLIŞ: `withdrawPlayer` Berger'de baştan hata fırlatıyor (`model.js:265`), Berger dalı ölü kod; %50 kuralı yok.
13. Manual iç tutarsızlığı: C.07 Madde 16 başlığı "**(Until 28th February 2026)**" (am.txt:11643) ama aynı sayfadaki örnekler "NEW (Mar-26)" ve 16.4'ün tavan (cap) cümleleri yeni davranışı anlatıyor. Başka bir Madde 16 sürümü am.txt'de yok. 'fide2026' modunu **örnek sayılarıyla uyumlu gövde metnine** göre yazın, başlık notunu kod yorumuna ve Kurallar sayfasına ekleyin; resmî FIDE Handbook C.07 ile hakem teyit etmeli.
14. Berger'de hükmen (C.07 15.2 "önceden belirlenmiş eşleşmeli turnuvada hükmen, normal oyun sayılır"): kod Berger SB'de hükmenli oyuna rakip puanı yerine oyuncunun kendi puanını koyuyor (`engine.js:765`), Koya `played` filtreli (madde 18).
15. `model.js:443` yüklemede `tbSwiss/tbBerger` içinden `E.TB_DEFS`'te olmayan anahtarları SİLER; yeni ölçütler `TB_DEFS`'e eklenmeden kaydedilirse kaybolur. `ACT.tbUnp` (`tview.js:142`) yalnız `'fide'|'sm'` kabul ediyor, `'fide2026'` eklenmeli.

---------------------------------------------------------------------
## 1. Önerilen sıra (öncelikli) ve sürüm adımları
Her adımdan sonra `bash testler/run_all.sh`; adım sonunda `version.json` no/tarih/notes güncelle (`test_version.js`), `sw.js` önbellek sürümü varsa artır.

| Adım | Maddeler |
|---|---|
| A. Hata düzeltmeleri (SM-nötr, küçük) | 6 (APRO/APPO, PTP), 7 (DE 6.2 yeniden uygula), 2, 3, 4, 5, 15 (TPN ≤4. tur), 14 (PAB kilidi + `gotUnplayedPoint`), TUNx half bye |
| B. `pairMode` ayarı ('sm' varsayılan) | 1, 6-bayrak, 7-bayrak, 12 |
| C. Kalite ölçütleri | 8 ([C9]), 9-10 ([C14]-[C21]); 11 ertelenir |
| D. Eşitlik bozma tamamlama + 'fide2026' | 16 (Madde 16), 17-19 (BPG, STD, FB, TPN, RTNG, Koya limiti, DE 6.3, yuvarlama) |
| E. Özellikler | 21 (neden-bu-eşleşme), 22 (TRF), 23 (6.7(3)), 24 (6.7(4)), 25 (default time), 26 (Berger çekilme 6.6) |
| F. Doğrulama | 20 (bağımsız denetleyici çapraz testi; TRF'ye bağlı, E'den sonra) |

---------------------------------------------------------------------
## 2. RAPOR 3.2 TABLOSU (15 madde)

### Madde 1 – Topscorer `>=` / `>`  — KARAR: bilinçli sapma (SM uyumu), `pairMode:'fide2026'` altında `>`
- (a) `engine.js:156`: `x.score * 2 >= (totalRounds - 1)`. Manual 1.8 (am.txt:5877-5891): "over 50 %", 9 turda 4,5+ → `>` doğru. **Ama** deney T1: `>` yapılınca `test_swissmanager_coklu` 10 yaş (40 sporcu, 6 tur) 6. tur SM'den farklı çıkıyor (SM 2,5 puanı = %50'yi topscorer sayıyor). Rapor "hata" dedi; gerçekte SM'nin bilinen farkı.
- (c) Varsayılanı ELLEME. `pairSwiss` başına: `const fideP = (state.settings && state.settings.pairMode) === 'fide2026';` ve satır 156: `const topscorer = (x) => fideP ? x.score*2 > (totalRounds-1) : x.score*2 >= (totalRounds-1);` Kod yorumu: `// SM UYUMU İÇİN BİLİNÇLİ SAPMA: SM %50'yi de topscorer sayar (coklu 10 yaş-40 6. tur ile doğrulandı); manual 1.8 'over 50%'`. Satır 155'teki "puanı > %50" yorumunu düzelt.
- (d) Risk: yok (varsayılan davranış değişmez).
- (e) Test (`test_fide_dutch.js`): totalRounds=9: skor 4,0 → fide2026'da topscorer değil, 4,5 → evet; 'sm'te 4,0 evet. Mevcut coklu testi 'sm' ile geçmeye devam eder.

### Madde 2 – [C3] muafiyet `topscorer(a) && topscorer(b)` → `||`  — KARAR: uygula
- (a) `engine.js:218`. Manual 2.1.3 [C3] ve 2.4.6 notu (am.txt:6007, 6283): "Non-topscorers ... shall not meet"; topscorer ile mutlak tercihli (topscorer olmayan) çift serbest. Rapor doğru.
- (c) `compat()` içinde `if (lastRound && (topscorer(a) || topscorer(b))) return true;`
- (d) Risk düşük: 15 test + 1440 tur simülasyonda fark yok. SM'nin tam davranışı kanıtlı değil.
- (e) Test: son tur, A (topscorer, mutlak W) ve B (topscorer değil, mutlak W) → eşlenebilir; iki non-topscorer eşlenemez.

### Madde 3 – 5.2.2 iki mutlak tercih → geniş renk farkı  — KARAR: uygula
- (a) `assignColors` (`engine.js:616-640`): `pa.strength === pb.strength` iken E.3'e düşüyor. Manual 5.2.2 (am.txt:7122-7138): "grant the wider colour difference". Doğru.
- (c) "aynı rengi istiyorlar" bloğundan önce ekle: `if (pa.strength===2 && pb.strength===2 && Math.abs(pa.cd)!==Math.abs(pb.cd)) return give(Math.abs(pa.cd)>Math.abs(pb.cd) ? pa.pref==='W' : pb.pref!=='W');` (`ci.cd` zaten `colorInfo` dönüşünde var).
- (d) Risk düşük: testler geçti; simülasyonda yalnız son turlarda 4 tur değişti.
- (e) Test: manual örneği: #1 `BBWBWB` (cd −2), #2 `WWBWBB` (cd 0), ikisi de W ister → #1 beyaz. `E.assignColors` doğrudan çağrılır (history'den `colorInfo`). Karşı örnek: `WBBWBWB` (güçlü) vs `uWWBWBB` (mutlak) → mutlak alan alır.

### Madde 4 – Masa sırası 3. ölçüt: üstteki sporcunun TPN'i  — KARAR: uygula
- (a) `engine.js:609`: `Math.min(x._hi.no, x._lo.no)`. Manual C.04.2 3.6.3 (am.txt:5530): "smallest TPN of the higher ranked participant". `_hi` zaten (puan, sonra küçük no) üstteki. Rapor doğru; fark yalnız yüksek puanlı oyuncunun TPN'i düşük puanlının TPN'inden büyükse çıkar.
- (c) `x._hi.no - y._hi.no`.
- (d) Risk çok düşük (yalnız masa numarası, eşleşme değişmez).
- (e) Test: aynı üst puan ve aynı toplamlı iki çift; biri (hi#5, lo#2), diğeri (hi#3, lo#4) → manual sıra hi#3 çifti önce.

### Madde 5 – Yarım bye aşağı float  — KARAR: uygula (+ hükmen yenilgi float olmasın)
- (a) `engine.js:141`: yalnız `bye|fwin` 'D'. Manual 1.4.3 (am.txt:5794-5796): PAB'ı **veya oynamadan kayıptan fazla puan alan** herkes downfloat alır → `half` (½) 'D' olmalı. Ek bulgu (rapor dışı): `floss` (hükmen yenilgi) için aynı satırın altında `e.opp != null` olduğundan skor farkına göre 'D'/'U' atanıyor; manual 1.4.2/1.4.4 "oynayan" iki oyuncu için float verir, hükmen yenilgi float değildir.
- (c) Satır 141: `if (e.kind==='bye'||e.kind==='fwin'||e.kind==='half') return 'D';` ve satır 142 ilk koşulu `if (e.kind==='floss' || e.opp == null || !hist.has(e.opp)) return '-';`. Koşullar `floatSeq` map'inde tek yerde; ayrıca bunu saf fonksiyona çek (`floatMarks(hist,id)`) ve `API._t`'ye aç ki birim testlenebilsin.
- (d) Risk: SM verisi yarım bye içermiyor (kanıt yok); hükmen yenilgi için 3-4 tur/1440 fark. SM'nin `floss` davranışı doğrulanmadı. `test_swissmanager_yeni4` başlığı "hükmen galibiyet ... aşağı float gibi" (fwin) – korunuyor.
- (e) Test: `floatMarks`: R1 'half' → ['D']; R1 'floss' → ['-']; R1 'bye' → ['D'].

### Madde 6 – Hükmen sonrası tekrar eşleşme  — KARAR: bilinçli sapma (SM korunur); `pairMode:'fide2026'` altında serbest
- (a) `engine.js:132` `opps` tüm `opp != null` (fwin/floss dahil). Manual C.04.3 2.1.1 notu (am.txt:5992-5994) + C.04.2 3.5 (5509): hükmenle biten çift "hiç karşılaşmamış", tekrar eşleşebilir. Rapor doğru. Testler her iki yönde geçiyor, yani **SM'nin bu davranışı repoda kanıtlı değil**; kullanıcı varsayılanı gereği korunur. Etki büyük: 31/1440 tur.
- (c) Satır 132: `const opps = new Set(h.filter(x => x.opp != null && (!fideP || x.kind === 'game')).map(x => x.opp));` (bekleyen sonuçlu oyun `kind==='game'` olduğundan korunur). Yorum: `// SM UYUMU İÇİN BİLİNÇLİ SAPMA (C.04.3 [C1] notu: hükmenli çift tekrar eşlenebilir)`. Kurallar sayfasına (`tview.js vHelp`) "Bilinçli sapmalar" başlığı altında madde olarak ekle (madde 27).
- (d) Risk: yalnız ayar açılınca etkili. 
- (e) Test: 4 sporcu, R1'de A-B `+-`, R2'de A-B tekrar: 'sm'de eşleşmez, 'fide2026'da eşleşebilir (diğer seçenek yoksa).

### Madde 7 – Yarım puanlık bye PAB'ı engelliyor  — KARAR: bilinçli sapma (SM korunur); `fide2026` altında engellemez
- (a) `engine.js:133`: `x.kind === 'bye'||'fwin'||'half'`. Manual C.04.1:4 (am.txt:5310-5319) ve 2.1.2 [C2]: yalnız PAB, hükmen galibiyet, tam puanlı bye engeller; istek (yarım) bye engellemez. Rapor doğru. Kurallar sayfası bu davranışı SM gibi **belgeliyor** (`tview.js vHelp`: "Oynamadan puan alan (bye, hükmen kazanç, yarım bye) tur atlayamaz"). Test verisi yarım bye içermiyor (SM kanıtı yok).
- (c) `gotUnplayedPoint`: `h.some(x => !x.played && (x.kind==='bye' || x.kind==='fwin' || (!fideP && x.kind==='half')))`. **Ayrıca `x.pts > 0` şartını kaldır** (PAB değeri 0 iken [C2] ihlalini önler; bkz. 0.1/8). SM modunda eski koşulu aynen korumak için: `(x.pts>0 && ...)` yalnız `!fideP && x.kind==='fwin'` için gerekmez; yani `bye` ve `fwin` için pts şartı yok. `half` zaten `pts=0.5`.
- (d) Risk: `x.pts>0` kaldırımı yalnız byePoints=0 ve 'zero' bye'lı turnuvalarda davranışı değiştirir ('zero' kind='none', etkilenmez).
- (e) Test: byePoints=0 ile R1 PAB alan oyuncu, 3 kişilik alt grupta tek aday olduğu bir senaryoda tekrar PAB almamalı (5 oyunculu sentetik: R1 p5 PAB, R2'de p2 ve p4'ü hükmenle kısıtla); 'sm'de yarım bye'lı oyuncu PAB almaz, 'fide2026'da alabilir.

### Madde 8 – [C9] PAB alanın oynadığı oyun sayısı  — KARAR: uygula
- (a) Hiçbir yerde yok (`ranked.sort`, `engine.js:569`). Manual 2.4.4 [C9] (am.txt:6231): PAB alanın oynanmamış oyunu en az olsun; sıralama C5 → C6/C7 → C8 → **C9** → C10... Rapor doğru.
- (c) (i) `info.set(...)` (`engine.js:136`) içine `gp: h.filter(x => x.played).length` ekle. (ii) `psdKey` (satır 496) içine bye alan oyuncunun `skor:gp` bilgisini kat: `const byeOf=(c)=>(isLast&&k===1)?c.F[0]:((c.sub&&c.sub.bye)||null); const psdKey=(c)=>c.F.map(z=>z.score).sort((a,b)=>b-a).join(',')+'|'+(byeOf(c)?byeOf(c).score+':'+byeOf(c).gp:'');` (renk elemesi yalnız aynı PAB adayları arasında olsun). (iii) `ranked.sort` içine `byeG(x,y)` ekle: `psdK(x,y) || byeG(x,y) || x.cost - y.cost || ...` ile `byeG=(x,y)=>{const a=byeOf(x.c),b=byeOf(y.c);return (a&&b)?b.gp-a.gp:0;}` (çok oynayan önce). Ön-çalışma: bu yama `/tmp/patch_t8.py`.
- (d) Risk: 15 test geçti; 19/1440 simülasyon turu değişti (çoğunlukla hükmenli/atlayan oyunculu). Bracket içi tek downfloater şartı (manual notu) korunur; MDP zinciri `sub.bye` ile kapsanır.
- (e) Test (sentetik, doğrulandı): 7 oyuncu, R1: p1>p2, p3>p4, p5=p6, bye p7(`bye`); R2: p1>p3, p2=p5, p7=p4, p6 `zero` atlar. R3 (toplam 5 tur) → eski motor bye **p6** (R2'de oynamayan), düzeltilmiş motor bye **p4**. (`/tmp/c9test.js` ikinci senaryo.)

### Madde 9 – [C14]-[C17] sözlüksel karşılaştırma  — KARAR: uygula
- (a) `engine.js:148-152 floatPenalty` (D1×10 + D2 tek sayı) ve `upen` (satır 553, U1×10+U2) ayrı ayrı; `ranked.sort`: `cost, pen, upen`. Manual 2.4.9-2.4.12 (am.txt:6369-6378) sırası **C14, C15, C16, C17**; kod sırası (C14+C16), (C15+C17). Rapor "10'dan fazla float" diye yazdı; asıl sorun daha basit: ağırlıklı toplama yüzünden küçük turnuvada bile sıra bozulabilir (D1=0,U1=1,D2=0 aday ile D1=0,U1=0,D2=1 aday: kod ilkini seçer, manual ikincisi). Ek sapma: [C14]/[C16] yalnız **yerleşik (resident)** downfloater'ı korur (am.txt:6395), kodda MDP'ler de `c.F` içinde sayılıyor.
- (c) `ranked.push` yerine `pen: floatPenalty(c.F)` kaldırılır; sayaçlar: `d1/d2` = `c.F` içinde `!mdpSet.has(f)` olup `floatSeq[n-1]==='D'` / `[n-2]==='D'` sayısı; `u1/u2` = MDP ile eşleşen yerleşik rakiplerde 'U' (`upen` hesabının olduğu yerde, ağırlıksız sayaç). Sıralama: `x.cost - y.cost || x.d1-y.d1 || x.u1-y.u1 || x.d2-y.d2 || x.u2-y.u2 || ...`. `upOf`/`forbidP` arama döngüsü (satır ~528-548) aday üretiminde kalabilir (ağırlıklı heuristik), yalnız son karşılaştırma değişir. Yama: `/tmp/patch_t9.py`.
- (d) Risk orta: 15 test geçti, 11/1440 simülasyon turu değişti; hangisinin doğru olduğunu yalnız bağımsız denetleyici gösterir (madde 20).
- (e) Test: sentetik 3 tur turnuvası, iki aday D1/U1 çelişkisi; manual metni birebir örnek yok; `test_fide_dutch.js` içinde sayaçları döndüren iç fonksiyonu (`API._t.floatCounts`) birim test et. Ayrıca madde 20 farklılık raporu.

### Madde 10 – [C18]-[C21] MDP skor farkı vektörleri  — KARAR: uygula, riskli
- (a) Kodda hiç yok (rapor doğru). Manual 2.4.13-2.4.16 (am.txt:6403-6414): önceki tur/iki tur önce downfloat almış MDP'lerin (C18/C20) ve MDP rakibi olup upfloat almış yerleşiklerin (C19/C21) skor farkları (azalan sırada) en küçük olsun; tekrar kayan MDP'nin farkı her yerleşik farkından büyük sayılır (am.txt:6430).
- (c) Madde 9 sonrasında `ranked.push`'a `v18..v21` vektörleri ekle (yardımcı `sdv(best,c,kind,flag)`: MDP için `mdp.score − yerleşik.score`, tekrar kayanlar için `1e6`, azalan sıralı dizi); `ranked.sort` sonuna `cmpV(x.v18,y.v18) || cmpV(x.v19,y.v19) || cmpV(x.v20,y.v20) || cmpV(x.v21,y.v21)` (leksikografik, kısa dizi önde). Yama: `/tmp/patch_t11.py` (T9'u içerir).
- (d) Risk: 15 test geçti, 6/1440 tur değişti; ama motor kodu bu noktada karmaşık (renk maliyeti `cost` ile iç içe) ve vektörler yalnız seçilen `best` eşlendirmesi üzerinden hesaplanıyor (aday içi optimizasyon yok). "Riskli" çünkü SM verisi ayırt etmiyor.
- (e) Test: iki MDP (biri önceki turda downfloat almış) tek rakip bulabildiği senaryo; korunmamış MDP kaymalı. Madde 20 çapraz testi şart.

### Madde 11 – [C10]/[C11] ayrımı  — KARAR: uygula, riskli → ERTELENİR (denetleyici sonrası)
- (a) `conflictCost` (`engine.js:168-174`): mutlak çatışma tek değer 10101; manual [C10] (renk farkı > ±2) ve [C11] (3 ardışık aynı renk) ayrı, C10 > C11 > C12 > C13. Rapor doğru. Kod yorumları ("C10", "C11") aslında C12/C13'ü kastediyor, yorumları düzelt.
- (c) Taslak: iki oyuncu aynı mutlak tercihte → hangisinin renk alamayacağını `assignColors`'a bakarak belirle (madde 3 sonrası), reddedilen oyuncu için `v10 = |cd±1|>2`, `v11 = son iki oyun aynı renk`; maliyet `10101 + v10*3000 + v11*1500`. Ayrıca maliyet kademeleri `COST_STEPS`, `maxCost < 100000` korumaları, `BIG = 1e7` ve Macar `assignMat` ile iç içe → ölçek değişimi bunları bozabilir.
- (d) Risk YÜKSEK: yalnız son tur + topscorer çakışmasında etkili; 16 SM dosyasında yalnız 2 mutlak çakışma var (27-35, 15-14; ikisi de BB/BB benzeri simetrik, ayrım yapmaz) → test bu değişikliği doğrulayamaz.
- (e) Test (yazılırsa): C10 ihlali yapan aday ile C11 ihlali yapan aday arasında C10'u seçmeli; ancak denetleyiciyle çapraz test sonrası açın.

### Madde 12 – 1. tur rengi TPN paritesi  — KARAR: bilinçli sapma (SM); `fide2026` altında TPN paritesi
- (a) `engine.js:597-598` liste sırasına göre. Manual 5.2.5 (am.txt:7162-7180): TPN paritesi (#12 yoksa #13,#15 ters renk). Deney T12: `test_swissmanager_yeni4` 14 yaş (24) 1. tur **SM'den farklı çıkıyor** (SM yok-sayılan sporcuyu listeden çıkarıp sıra veriyor).
- (c) `const hiWhite = fideP ? (hi.no % 2 === 1 ? initW : !initW) : ((list.indexOf(hi) % 2 === 0) ? initW : !initW);`; yorum "SM UYUMU İÇİN BİLİNÇLİ SAPMA". Sonraki turlardaki `assignColors` zaten TPN paritesi kullanıyor (`a.no % 2`).
- (d) Risk: yok (varsayılan sabit).
- (e) Test: 24 sporcu, #12 R1'de `skipNext` → 'sm'te SM dosyası geçer (yeni4), 'fide2026'da #13 çifti ters renk.

### Madde 13 – Aday sırası (S1/S2, transpozisyon, değişim) bağımsız kontrol  — KARAR: uygula (doğrulama işi, madde 20)
- (a) Doğrulanamadı: motor kendi sıralayıcısını kullanıyor (`ex/exK/exD/seq`, `engine.js:569`). `test_swissmanager_yeni4` yorumuna göre 14 yaş 6. tur için JaVaFo/Gacrux çıktısı zaten karşılaştırılmış; 16 SM dosyası sıralayıcıyı kısmen kanıtlıyor. Manual C.04.2:1.4 (am.txt:5399) "farklı onaylı programlar aynı eşleşmeyi üretmeli".
- (c) Madde 20'ye bakın. Ortamda `java`, `g++`, `make` var; JaVaFo.jar ve bbpPairings kaynağı yok. bbpPairings (C++) için `cyanfish/bbpPairings` deposu `add_repo` ile ana oturumda eklenmeli (bu ajanda GitHub erişimi kapalıydı).

### Madde 14 – PAB puanı turnuva boyunca sabit (C.04.1:3)  — KARAR: uygula
- (a) `tview.js:68 ACT.setBye` her an değişiyor; `setInitW` ise tur varken disabled (`tview.js:56` benzeri). `buildHistory` (`engine.js:77-80`) bye puanını her okumada `state.settings.byePoints`'ten alıyor → ayar değişince **tüm geçmiş turlar yeniden hesaplanır**. Rapor doğru, risk raporun söylediğinden büyük.
- (c) (i) `model.js`: `M.setByePoints(c,v)`: `if (c.rounds.length) throw new Error('Bye puanı eşlendirme başladıktan sonra değiştirilemez (C.04.1:3).')`; `v ∈ {0,0.5,1}`. (ii) `tview.js:56` select'e `${c.rounds.length ? 'disabled' : ''}` + `ACT.setBye` → `M.setByePoints`. (iii) İsteğe bağlı kemer: `pairRound` bye eklerken `{p, type:'bye', pts: c.settings.byePoints}`; `buildHistory` `by.pts != null ? by.pts : settings.byePoints` (içe aktarılan TUNx için fallback korunur). (iv) `unstartCategory` ile kilit açılır (sonuç yoksa).
- (d) Risk düşük (UI+model).
- (e) Test (`test_model_features.js`): R1 eşlendikten sonra `M.setByePoints` hata; önce serbest; PAB kaydı `pts` taşır.

### Madde 15 – TPN düzeltmesi 4. tur eşlenene kadar  — KARAR: uygula (küçük) — rapor kısmen yanlış
- (a) Düzeltme: oyuncu düzenleme penceresi (`tview.js:258`) zaten `rounds.length <= 3`'te `M.renumber` çağırıyor. Eksik: `model.js:161 canReorder = rounds.length === 0` → "Başlangıç sıralamasını yenile" düğmesi (`ACT.spResort`) ve `fixNames` (`model.js:177`) ilk eşleştirmeden sonra kapalı. Manual C.04.2:2.3 (am.txt:5444-5450): 4. tur eşlendikten sonra yasak.
- (c) `const canReorder = (c) => c.system !== 'berger' && c.rounds.length <= 3` (başlamamışsa `sysOf(c)` Berger değil). `resortStart` mesajını güncelle; `renumber` sonrası değişen numaraları (`eskiNo→yeniNo`) toast'ta listele (C.04.2:1.2 notu: oyuncuları bilgilendir). Geç gelenler için `canAddPlayer` (`rounds.length <= 1`) aynen kalır. Dikkat: `renumber` sıralayıcıyı yeniden çalıştırır, SM dosyasından gelen kayıt sırası numaralarını (yeni4 testi) bozar; sadece kullanıcı eylemiyle tetiklenir.
- (d) Risk düşük; Berger'de kapalı kalır.
- (e) Test: 6 sporcu swiss, 2 tur eşlenmiş, bir oyuncunun ratingi artırılır → `M.resortStart` başarılı ve `no` değişir; 4. tur eşlendikten sonra `resortStart` hata verir; eşlenmiş turlar `id` ile tutulduğundan geçmiş bozulmaz.

---------------------------------------------------------------------
## 3. Ek hata/sapma maddeleri (rapor dışı bulgular)

### Madde 16 – Madde 16 oynanmamış tur kuralı: yeni 'fide2026' modu  — KARAR: uygula (en büyük iş)
Varsayılan 'sm' ve mevcut 'fide' dokunulmaz. `settings.tbUnplayed ∈ {'sm','fide','fide2026'}` (UI `tbSettings`/`ACT.tbUnp` üç seçenek; Berger için de göster, madde 18).

**Tasarım (engine.js, saf yardımcılar, `API._t` altında dışa açılır):**
1. `classify(h, N, jr)`: `h` = `buildHistory` listesi. Her kayıt için: `'game'` → oynanmış; `r < jr` olan `'none'` → YOK SAY (katılımdan önce, tur sayılmaz); `'bye'` → kategori **16.2.1** (PAB/tam bye); `'fwin'` → **16.2.2**; `'floss'` → **16.2.4**, VUR; `'half'` ve diğer `'none'` (zero bye, çekilme sonrası, eşlenmeme) → **istek bye'ı, VUR**. İstek bye'ı: kendinden sonra VUR olmayan (oynanmış oyun, PAB, hükmen galibiyet) bir tur varsa **16.2.3**, yoksa veya son tur ise **16.2.5**.
2. `adj(id)` = `pts(id) + Σ(16.2.5 turları için (0.5 − verilen puan))` (16.3: yalnız rakibin tie-break'i için ayarlı puan; 16.2.1-4 olduğu gibi). Not: `pts` gerçek puan.
3. `contribs(p)`: her kayıt için `{v, res, vur}`: oynanan oyun → `v = adj(rakip)`; oynanmamış → `v = min(own, cap)`; `own` = oyuncunun **gerçek** puanı (örnek 03 ile doğrulandı), `cap` = hükmen (16.2.2/16.2.4) için `adj(planlanan rakip)`, diğerleri için `0.5 × N` (N = `upto`, ara sıralamada oynanan tur sayısı; `engine.js:~735` zaten `N = upto`).
4. `BH = Σv`; `SB = Σ res·v`; **Cut (16.5)**: `cutLeast(list, vurRule)`: listede VUR varsa en küçük **VUR** katkısını at, yoksa en küçüğü at (BH). SB için: `L` = en düşük skorlu rakibin çarpımı (eşitlikte en küçük çarpım), `U` = en küçük VUR çarpımı, VUR varsa `max(L,U)` at. Cut-2, Medyan-1/2: aynı kural kalan öğelere tekrar (16.5.2); medyanda en büyük(ler) sade `max` ile atılır.
5. `f26` iken `buch, buchc1, buchc2, buchmed, buchmed2, sb, fide86, aob, bb` bu üretimden gelir (`engine.js:771-792` ve `862-871` bloklarını `if (f26) {...} else {mevcut}` ile ayır); `sm` ve `fide` kodu AYNEN kalır. `AOB` = oynanan oyunlardaki rakip BH ortalaması (rakibin kendi f26 BH'si).
6. Manual iç çelişkisi (0.1/13) kod yorumuna ve Kurallar sayfasına yazılır.

**Test verisi (manual örnekleri; `test_tb_fide2026.js`, saf `API._t.contribs` + `computeStandings` ile sentetik turnuva):**
| Örnek (am.txt) | Girdi | Beklenen |
|---|---|---|
| Laxman (11706-11730) N=10, own=7 | rakip adj'ları 5, 5, 6.5, [R4 zero bye, cat 16.2.3, VUR], 4.5, 6, 5, 6.5, 5.5, 6; sonuçlar 1,1,0,–,1,½,1,½,1,1 | BH **55** (eski/sm 57), BH-C1 **50** (VUR=5 atılır, 4.5 değil), SB **37.25** |
| Örnek 01 (am.txt:11754) N=9, own=7 | R7 hükmen galibiyet, planlanan rakip 4.5 + son 2 turu çekilmiş (cat 16.2.5, ½+½) → adj 5.5; diğerleri 5, 5.5, 5, 4.5, 6, 5.5, 6.5, 6 | BH **49.5** (eski 51); R7 dummy = min(7, 5.5) = 5.5 |
| Örnek 02 N=9, own=4 | R1 PAB (cat 16.2.1) | R1 dummy = min(4, 0.5·9) = **4.0** (metindeki "maximum" sözcüğü hatalı, cap anlamı doğru) |
| Örnek 03 N=10, own=6.5 | R9 hükmen yenilgi, planlanan rakip 7.5 → min(6.5, 7.5)=6.5; R10 çekilme (cat 16.2.5) → min(6.5, 5)=5; diğerleri 3.5, 6, 6.5, 7.5, 6.5, 8, 6.5, 7 | BH **63** (eski 64.5); BH-C1 **58** (R10 VUR'u atılır) |
| Örnek 04 N=10, own=9.5 | R1 hükmen galibiyet, planlanan rakip 0 puan + 9 çekilme turu → adj 4.5; diğerleri 5, 6, 7, 8, 7, 7, 8.5, 8, 8 | BH **69** (eski 74) |
| Örnek 05 | yalnız R5: min(8, 7.5) = **7.5**; R6 örnek metni yarım kalmış (ZPB/HPB/FPB ayrımı) → test dışı bırak |
| Örnek 06 (#4, N=5, own=3.5) | R1 oyun vs #12 (adj = 2.0 + ½ + ½ = **3.0**: PAB 1, hükmen gal. 1, iki çekilme turu), R2 yarım bye (cat 16.2.3, dummy min(3.5, 2.5)=2.5, VUR), R3 vs #13 (1.5), R4 vs #3 (3.5), R5 vs #1 (3.5) | BH **14.0**, BH-C1 **11.5** (VUR 2.5 atılır; kuralsız olsaydı 12.5) |

Test üretimi için yardımcı: `test_tb_fide2026.js` içinde elle geçmiş kuran bir `mkHist([...])` ve rakip puanı için `adj` haritası; opsiyonel olarak gerçek `computeStandings` testi için her hedef oyuncuya sahte rakipler (`X1..Xn`) eklenir (rakiplerin kendi sonuçları BH'ye girmediği için serbest). 'sm' ve 'fide' kodunun ESKİ değerleri (57, 51...) aynı testte "eski mod değişmedi" olarak sabitlenir.
- (d) Risk: 'sm' modunda etki yok. 'fide2026' yeni; resmî teyit gerekli (başlık "Until 28 Feb 2026").
- (e) Yukarıdaki tablo + 15 mevcut test (özellikle `test_tbdefs.js` "tüm ölçütler sayı üretir").

### Madde 17 – DE (Doğrudan karşılaşma): 6.2 yeniden uygula ve 6.3  — KARAR: uygula
- (a) `rankGroup` (`engine.js:892-917`): `directEncounter(group,true)` yalnız hepsi hepsiyle oynamışsa sonuç; bölmeden sonra `rankGroup(sub, ci+1)`. Manual 6.2 (am.txt:11384): ayrı sıralamada kalan beraberliklere "Article 6 shall be reapplied". **Rapor "✅" dedi, yanlış.** 6.3 (11387-11392, Swiss): hepsi oynamamışsa ama biri ayrı sıralamada "kalan oyunların sonucu ne olursa olsun" tek başa lider ise birinci sayılır; sonra kalanlara Madde 6 tekrar.
- (c) Yalnız `'directfide'` ([81]) için (`'direct'` [11] SM davranışı aynen): (i) bölmeden sonra `sub.length < group.length` ise `rankGroup(sub, ci)` (aynı ölçüt yeniden), değilse `ci+1`. Yama T10: `out.push(...rankGroup(sub, (key==='directfide' && sub.length<group.length) ? ci : ci+1))`. (ii) 6.3 için `d===null` dalı (satır 899): `leaderByDE(group)`: grupta oynanmış (hükmensiz) karşılaşma toplamları `s[i]`, oynanmamış rakip sayısı `m[i]`; küçük grupta (oynanmamış çift sayısı ≤ 10) tüm sonuçları (1/½/0) kapsamlı dene: her kombinasyonda tek başa lider i ise ve her kombinasyonda aynı i lider ise → lider; büyük grupta muhafazakâr sınır `s[i] > s[j] + m[j]` (tüm j). Lider(ler) öne alınır, kalanlar `rankGroup(rest, ci)`; lider yoksa `rankGroup(group, ci+1)`.
- (d) Risk düşük: 15 test geçti (T10); yalnız `directfide` kullanan listeleri (Berger varsayılanı, `test_swissmanager_acik`) etkiler.
- (e) Test (rastgele aramayla bulunan gerçek vektör): 8 oyunculu tek devreli Berger (`bergerTable(8,false)` turlarıyla), sonuçlar tur sırasıyla `[p1<p8 p2<p7 p3<p6 p4<p5][p8<p5 p6=p4 p7<p3 p1=p2][p2=p8 p3<p1 p4=p7 p5<p6][p8=p6 p7<p5 p1<p4 p2=p3][p3>p8 p4=p2 p5=p1 p6<p7][p8=p7 p1>p6 p2=p5 p3=p4][p4<p8 p5>p3 p6<p2 p7>p1]` (`a<b` = siyah kazandı, `a>b` = beyaz). `order:['directfide']`: eski sıra `p5,p7,p2,p8,p1,p4,p6,p3`, olması gereken `p5,p7,p2,p8,p4,p1,p6,p3` (p4, R4'te p1'i yendi → DE'yi alt grupta yeniden uygulayınca p4 önde). 6.3 için ayrı sentetik: A 2 puan, B 1, C 0 ... (iki çift oynamamış) ve tek lider açıkça belli.

### Madde 18 – Eksik eşitlik bozmalar: BPG, STD, FB, TPN, RTNG, Koya limiti, ARO/TPR yuvarlama, SB-C1, WON/REP  — KARAR: uygula (anahtar bazında)
Her yeni anahtar `TB_DEFS`'e (ad, short, desc; SM numarası yok → manual maddesi) EKLENİR, yoksa `model.js:443` siler. `test_tbdefs` "tüm ölçütler sayı üretir" listesine girer.
1. **BPG** (7.3, `bpg`): `h.filter(x => x.played && x.color === 'B').length`. Not: kodda `mpbw` (siyahla alınan puan, [76]) ve `blackwin` (BWG) var, BPG yok. Risk sıfır (yeni).
2. **STD** (7.7, `std`): `Σ` sonuç 1 / ½ / 0 eşlemesi (oynamadan kayıptan fazla puan → 1, beraberlik kadar → ½). Bu uygulamada puanlama sabit 1/½/0 olduğundan **STD her oyuncuda toplam puana eşit** (PAB 0,5 ise ½, 0 ise 0) → eşitlik bozmada ayırt edici değil; yalnız liste tamlığı için ekle, açıklamasında belirt. Gelecekte 3-1-0 puanlama eklenirse anlam kazanır.
3. **FB** (8.3, `fb`, `fbc1` isteğe bağlı): Buchholz, son turdaki **tüm eşlenmiş oyunlar ½-½ sayılarak** (`projPts(id) = puan(son tur öncesi) + (son turda oyunu varsa 0.5, yoksa verilen puan)`). Son tur = `N` (oynanmış turların sonu). Aynı `contribs` hattı (madde 16) `ptsMap = projPts` ile çalıştırılır. Yeni anahtar → SM nötr. Test: son tur sonuçları rastgele değiştirildiğinde FB değişmemeli.
4. **TPN** (7.8, `tpn`, `tpnr` ters): `vals = -p.no` (küçük no önde) / `+p.no`. `rankGroup` zaten son çare olarak no artan; açıkça listede kullanılabilsin.
5. **RTNG** (10.6, `rtng`, `rtngr`): `startRating(p)` büyük önde / ters. UI uyarısı: puansız (rating 0) oyuncu varsa rating-tabanlı ölçütler için "10. bölüm: puansız sporcuda bırakılmalı" notu (`tbSettings`).
6. **Koya limiti** (14.5): `settings.tbKoyaLimit` (yarım puanlık adım, varsayılan 0): `engine.js:803-808`'de `half` → `half + 0.5*(+settings.tbKoyaLimit||0)`. `opts.koyaLimit` ile de geçilebilsin. Varsayılan 0 → davranış aynı.
7. **ARO/TPR/APRO/APPO yuvarlama** (10.1-10.5, "0,5 yukarı"): yalnız `fide2026` modunda: `avgr = Math.round(avg)`; `tpr = round(ARO_yuvarlak) + dp(...)` (manual "adding to ARO"); APRO/APPO ortalamaları `Math.round`. 'sm' modunda eski davranış (SM'de yuvarlamanın nasıl yapıldığı bu depoda kanıtlı değil). Ayrıca ARO'da rating 0 rakipler ortalamaya giriyor (`engine.js:809-811`), TPR'da dışlanıyor (`rated`): tutarsızlığı `fide2026`'da "puansız rakip varsa ARO/TPR/PTP dışı" uyarısı ile gider.
8. **WON** (7.2): `fide2026`'da yalnız oynanan oyunlar (Swiss); Berger'de hükmen galibiyet dahil (15.2). 'sm' aynı.
9. **REP** (7.6): `fide2026`: `N − (half + zero bye + floss)`, yani `h.filter(x => x.kind==='game'||x.kind==='fwin'||x.kind==='bye').length` (katılım öncesi 'none' hariç). 'sm' aynı.
10. **SB-C1** (14.1.1.d, `sbc1`): madde 16 kuralı ile; 'sm'de VUR kuralı olmadan en küçük çarpım atılır.
- (d) Risk: yeni anahtarlar sıfır risk; mevcut anahtarlarda değişiklikler yalnız `fide2026`.
- (e) Test: 3 kişilik sentetik: BPG sayımı; `tbKoyaLimit:+1` ile Koya değişir; rating 1500.5 örnek karışımında ARO yuvarlama (2,5→3); TPN/RTNG sıralama.

### Madde 19 – APRO/APPO ters + PTP sıfır puan  — KARAR: uygula (hata düzeltme)
- (a) `engine.js:852-853`: `appo = avg(tp.perf)` (TPR), `apro = avg(ptp)`. Manual 10.4/10.5 (am.txt:11480-11485): APRO = TPR ortalaması, APPO = PTP ortalaması. SM'nin [88] isimlendirmesi de aynı. PTP: manual 10.3 sıfır puanda "en düşük rakip rating − 800"; `engine.js:847` ikili arama sıfır puanda 0 veriyor.
- (c) Satırları takas et (`t.apro = avg(tp.perf)`, `t.appo = avg(ptp)`), `TB_DEFS.apro/appo` `desc` metinlerini düzelt; PTP: `if (tp.sc === 0) ptp = Math.min(...rakip ratingleri) - 800` (sıfır oyun varsa 0). Gösterimde (`tview.js:557`) 1 ondalık yerine tam sayı (madde 18/7 `fide2026`'da).
- (d) Risk: `test_tbdefs` yalnız sayı sonlu mu bakıyor (geçer). Kullanıcı sıralamayı APRO/APPO'ya göre kaydettiyse sıra değişir (düzeltme).
- (e) Test: 3 oyunculu 2 tur sentetik (ratingler 2000/1800/1600) → elle hesaplı TPR/PTP/APRO/APPO; sıfır puan: PTP = en düşük rakip − 800.

### Madde 20 – Bağımsız denetleyici ile çapraz test (3.2/13)  — KARAR: uygula (doğrulama altyapısı, kod yolu dışı)
- (c) `tools/` altında (uygulama dışı): rastgele turnuva üretici (tohumlu), motoru tur tur çalıştırıp her turda TRF(x) üretir (madde 22), `java -jar javafo.jar` / `bbpPairings.exe --dutch` ile aynı turu eşler, farkları sınıflandırır (beklenen SM sapmaları: topscorer `>=`, 1. tur renk sırası, hükmen sonrası tekrar eşleşme, yarım bye-PAB → `pairMode:'fide2026'` ile koşturulursa bu 4 fark kapanmalı). Ortamda java/g++/make mevcut; JaVaFo.jar ve bbpPairings kaynağı yok.
- (d) Risk: yok (uygulamaya dokunmaz). (e) Çıktı: fark oranı; hedef `pairMode:'fide2026'` ile ≥%99 tur aynı; geri kalan farklar madde 9-11 için hakem kararı.
- Not: rastgele simülasyonum (240 turnuva) yeni kalite ölçütlerinin (8-10) ~%1,3 turda sonucu değiştirdiğini gösterdi; hangisinin doğru olduğunu denetleyici söyleyecek.

---------------------------------------------------------------------
## 4. ÖZELLİKLER

### Madde 21 – "Neden bu eşleşme" açıklaması (C.04.1:9)  — KARAR: uygula (küçük)
Eşlendirme sonucunu DEĞİŞTİRMEYEN, sonradan üretilen metin.
- `engine.js`: `assignColors` içindeki `give(wa)` çağrılarına kural etiketi ekle (`'5.2.1'…'5.2.5'`, ilk tur `'S1/S2'`) ve `{w,b,rule}` döndür; `pairSwiss` çıktısına `explain: [{board, w, b, lines:[...]}]` ekle: (1) 'Aynı puan grubu (X puan)' veya 'Y puanlı havuzdan aşağı kayan (float) – grup tek sayıda / uygun rakip yok'; (2) 1. turda 'S1 (#a) – S2 (#b), ortadan bölme'; (3) renk gerekçesi (kural + "iki oyuncunun tercihi uyuşuyor", "mutlak tercih", "alternatif son tur" vb. `ci.pref/strength`); (4) bye: 'En düşük puanlı (X) ve daha önce bye/hükmen galibiyeti olmayan' (+ [C9]: oynadığı oyun sayısı); (5) mutlak tercih istisnası: son tur topscorer notu; `usedLevel<0` uyarısı; (6) "geçmiş": önceki turda float D/U işaretleri. İsteğe bağlı `E.explainNot(state, opts, idA, idB)`: A–B neden eşleşmedi → 'daha önce oynadılar', 'aynı mutlak renk', 'farklı puan grubu (A: X, B: Y)', 'PAB engelli'.
- `model.js pairRound` (`model.js:241-243`): `rd.explain = res.explain` (turla birlikte saklanır; tur sayısı değişse de açıklama kalsın). Şema: ek alan, geriye uyumlu.
- `tview.js` tur listesi (satır ~503 civarı masa kartları): her masaya "ⓘ Neden?" düğmesi, tıklayınca `rd.explain[board]` satırlarını `<details>` içinde göster; yazdırmada gizli (`noprint`). Kurallar sayfasına "Her eşleşmenin gerekçesi gösterilir (C.04.1:9)" ekle.
- (d) Risk: eşleşme kodu yolunu değiştirmez (yalnız `give` etiketi); `res.pairs` aynı kalmalı → tüm 15 test kontrol eder.
- (e) Test `test_explain.js`: 1. tur 8 oyuncu → 4 masada "S1 #i – S2 #j" ve renk '5.2.5'; son tur topscorer istisnası; bye gerekçesi; `explain.length === pairs.length`; açıklama açıkken ve kapalıyken `pairs` JSON'ı aynı.

### Madde 22 – TRF dışa aktarma (B02 8.1)  — KARAR: uygula (orta)
**Not:** Manual TRF alan düzenini TANIMLAMIYOR (am.txt'de TRF yalnız B02 anılıyor). Aşağıdaki biçim **kendi bilgimle** yazılmıştır (FIDE TRF-2006/TRF-16 + JaVaFo uzantıları); hakem, resmî "FIDE TRF" belgesiyle (ve JaVaFo `-c` / bbpPairings okuyucusuyla) doğrulamalı.
- Yeni `js/trfout.js` (UMD, `tunxout.js` gibi; `build(cat, info) → string`, CRLF).
- Başlık satırları: `012 <turnuva adı>`, `022 <şehir>`, `032 <federasyon, TUR>`, `042 <başlangıç yyyy/mm/dd>`, `052 <bitiş>`, `062 <sporcu sayısı>`, `072 <FIDE puanlı sayısı>`, `082 0`, `092 Individual: Swiss-System` (Berger: `Individual: Round-Robin`), `102 <Başhakem>`, `112 <yardımcı>`, `122 <tempo>`, `132 <tur tarihleri, 92. sütundan 10'ar sütun>`. JaVaFo/bbp için: `XXR <tur sayısı>`, `XXC white1` (başlangıç rengi: `settings.initialWhite` → `white1`/`black1`), `BBW <PAB puanı>` (+ gerekirse `BBD`, `BBL`).
- Oyuncu satırı `001` (1-tabanlı sütun): 1-3 `001`; 5-8 başlangıç no (sağa); 10 cinsiyet (`m`/`w`: `p.female`); 11-13 unvan; 15-47 `Soyad, Ad` (33); 49-52 FIDE rating (`p.elo`; 0 ise boş); 54-56 federasyon; 58-68 FIDE no; 70-79 doğum `yyyy/mm/dd`; 81-84 puan (`%4.1f`); 86-89 sıra; sonra her tur 10 sütun: rakip no (4, sağa; bye için `0000`), boşluk, renk (`w`/`b`/`-`), boşluk, sonuç kodu, 2 boşluk; ilk tur 92. sütunda.
- Sonuç kodları: `1`, `0`, `=`; hükmen `+` / `-`; PAB `U` (rakip `0000`, renk `-`; `BBW` ile puan); yarım bye `H`; tam puanlı bye `F`; sıfır puanlı bye/çekilme `Z`; çift hükmen `--` karşılığı iki oyuncuya `-`. Eşleme: `kind 'game'` → renk+1/0/=; `fwin` → `+`; `floss` → `-`; `bye` → `U` (byePoints=1 ise; PAB puanı `BBW`'da); `half` → `H`; `none` + skip/çekilme → `Z`.
- Sıra için `E.computeStandings` kullan (kategorinin eşitlik bozma listesiyle). Çıktı UI: "Sıralama" sekmesine "TRF indir" (`tview.js`, `xlsxout.js` indirme kalıbı).
- **Önkoşul düzeltme:** `tunxout.js` `half` bye'ı `65534/0` yazıyor (0 puan); SM'nin yarım bye kodu bu repoda bilinmiyor → TUNx'te yarım bye'ı ayrı bir uyarıyla ("SM'ye 0 puan olarak aktarıldı") bildir veya SM kodu bulunana kadar `half`'ı dışa aktarmadan önce kullanıcıya uyar.
- (d) Risk: yeni dosya, mevcut kod yolu etkilenmez. Yanlış sütun = denetleyici okuyamaz.
- (e) `test_trf.js`: sabit genişlik (her `001` satırı ≥ 91+10·tur karakter, sütun 10/49/54 konumları), kendi küçük okuyucusuyla gidiş-dönüş (okunan eşleşmeler `cat.rounds` ile aynı), PAB/hükmen/half/zero örnekleri, `XXR/XXC` satırları; gerçek 16 SM fixture'ından (`fix_gen16.json`) üretilen TRF'nin satır sayısı = sporcu sayısı.

### Madde 23 – 6.7(3): oyunsuz kalan iki oyuncuyu eşleştir  — KARAR: uygula
- Manual C.05 6.7(3) (am.txt:10827-10829) ve C.04.2:4.4.3 (5602): L2/L3'te tur başladıktan sonra oyunu olmayan iki oyuncu, hakem ve iki oyuncu uyumuyla, daha önce oynamadılarsa eşleşebilir.
- `model.js`: `addExtraPairing(c, round, idA, idB)`: ön koşul `round === c.rounds.length`, turda en az bir sonuçsuz oyun var; `idA/idB` o turun `byes` listesinde (`bye/zero/half`) veya hiç kaydı yok (ve çekilmemiş); aralarında **oynanmış oyun** yok (`kind==='game'`); aksi hâlde hata. Eşleşmeyi `rd.pairings` sonuna ekle (`pr.auto = 'extra'`), iki oyuncuyu `byes`'tan çıkar (PAB alan çıkarsa PAB puanı kalkar), renkleri `assignColors` ile ver (motorda `E.colorFor(state, a, b, initW)` yardımcısı: `colorInfo(history)` üret), `rd.notes` satırı: "6.7(3): hakem ve oyuncu onayıyla eşleştirildi".
- `tview.js` tur paneline "Oyunsuz kalanları eşleştir" kartı (yalnız aday ≥2 ise): iki seçim kutusu + onay kutusu ("Hakem ve iki oyuncu onayladı"). TUNx/TRF çıktısı değişmeden çalışır (normal eşleşme).
- (d) Risk düşük: `noShows`/`withdraw` mantığından bağımsız; PAB değişirse sonraki turların float/PAB kısıtları buna göre yeniden hesaplanır (geçmiş okunur).
- (e) `test_model_features.js`: 7 sporcu R1'de 3 oyun + PAB(p7) + p6 'zero'; `addExtraPairing(p6,p7)` başarılı, `byes` boşalır, `buildHistory` p7'de PAB puanı yok; tekrar eşleşme/oynayan oyuncu reddedilir; round≠son tur reddedilir.

### Madde 24 – 6.7(4): yarım bye en çok bir kez  — KARAR: uygula
- (a) Yarım bye yalnız `byePoints===0.5` iken `skipNext='half'` olarak üretiliyor (`model.js:273`, `pairRound` 243) ve sınırı yok; manual C.05 6.7(4): "only once during the tournament" (L2/L3, tüzük izin verirse).
- (c) `settings.halfByeMax` (varsayılan 1; 0 = yarım bye kapalı); kullanıcı arayüzünde (`tview.js` çekilme/"sadece bu tur" iletişimi) açık seçim: "Bu tur oynamayacak: 0 puan / ½ puan". `skipNext[id] ∈ {'zero','half'}` doğrudan seçilir, `byePoints`'ten türetilmez. `M.markSkip(c, id, type)`: `type==='half'` ise `buildHistory` ile oyuncunun geçmiş `half` sayısı ≥ `halfByeMax` → hata. (PAB değeri ile ilgisi kalmaz.)
- (d) Risk: `model.js:273` davranışı değişir (artık byePoints=0.5 olunca otomatik half değil); mevcut turnuvalarda kayıtlı turlar etkilenmez.
- (e) Test: aynı oyuncuya ikinci `half` reddedilir; `halfByeMax=2` serbest; PAB değeri 1 iken de `half` seçilebilir.

### Madde 25 – Default time (Art. 6.7) alanı  — KARAR: uygula (çok küçük)
- `model.js newCategory`: `schedule.defaultTime = null`; `tview.js schedCard` (`tview.js:98`) içine "Default time (dk) — boşsa/0: oyuncu saatinde masada olmalı" alanı; `A.save`. Tur eşleşme çıktılarında/yazdırmada (eşleşme listesi başlığı) "Default time: X dk" satırı (X yoksa "0 – belirtilmedi (Art. 6.7.1)"). Kurallar sayfasında Art. 6.7.1-6.7.2 özeti. Yeni şema alanı geriye uyumlu (`newSettings`/`Object.assign` ile `model.js:439`).
- (d) Risk yok. (e) Test: kayıt-geri yükleme gidiş-dönüşü; yazdırma HTML'inde metin.

### Madde 26 – Berger'de çekilme (C.05 6.6) ve 15.2 hükmen  — KARAR: uygula (düşük öncelik) / Berger %50 kuralı: bilinçli sapma (şimdilik)
- (a) `withdrawPlayer` Berger'de hata; manual 6.6: <%50 oyun tamamlayan sporcunun sonuçları sıralamaya girmez, ≥%50 ise girer. Uygulamada Berger çekilmesi yok → rapor "hükmenle işliyor" demişti, yanlış.
- (c) (i) `withdrawPlayer`'daki Berger ön-engelini kaldır (aşağıdaki ölü dal hazır: kalan oyunları `-/+`/`+/-` yazar). (ii) `computeStandings`'a `p.status==='withdrawn'` ve oynanan < %50 ise satırı `excluded` işaretle (sıralamada görünür, `rank=null`, çapraz tabloda kalır); rapor/çıktıda "(-)" / "(+)" göstergeleri (am.txt:10810-10813). (iii) `fide2026`'da Berger SB/Koya/DE hükmenleri normal oyun sayılır (15.2): `engine.js:765` Berger dalı `own` yerine rakibin gerçek puanı, `t.koya`'da `x.played` filtresi `isBerg` iken kaldırılır, `directEncounter` Berger'de hükmeni dahil eder. SM-Berger doğrulama verisi yok → yalnız `fide2026`.
- (d) Risk: Berger testi yok (`test_rules` yalnız tur sayısı). (e) Test: 6 sporculu Berger, bir oyuncu 2. turda çekilir (<%50): sıralamada "hariç" ve çapraz tablo korunur; ≥%50 ise sıralamada.

### Madde 27 – Belgelendirme (bilinçli sapma listesi)  — KARAR: uygula
`js/tview.js vHelp` içine "Swiss-Manager uyumu için bilinçli sapmalar" başlığı (madde bazlı): (1) topscorer ≥ %50 (SM), (2) 1. tur renkleri listedeki sıraya göre, (3) hükmenli çift tekrar eşleşemez, (4) yarım bye PAB'ı engeller, (5) oynanmamış oyunların Buchholz/SB hesabı 'sm', (6) bütün ölçütler eşitse kura yerine başlangıç no, (7) Berger'de hükmenin tie-break'i (15.2 'fide2026'da). `engine.js` ilgili satırlara aynı etiketle yorum: `// SM UYUMU İÇİN BİLİNÇLİ SAPMA`. 'pairMode' ve 'tbUnplayed' seçimleri Ayar sekmesinde, "FIDE 2026 (manual)" ve "Swiss-Manager (varsayılan)" adlarıyla yan yana; `fide2026` Madde 16 başlık notu eklenir.

### Madde 28 – Hızlandırma (C.04.7), Dubov/Burstein/Lim, Varma tabloları  — KARAR: uygulama (kapsam dışı)
Raporun 3.3 ve §7/10: ihtiyaç doğarsa ayrı iş; bu plana dahil değil. 4. madde (kura): tüm ölçütler biterse TPN'e düşme `bilinçli sapma`; `manual` [5] elle giriş anahtarı hakemin kurası için yeterli (kodda zaten var).

---------------------------------------------------------------------
## 5. `pairMode` ayarı (teknik özet; madde 1, 6, 7, 12)
`settings.pairMode`: `'sm'` (varsayılan, tanımsız = 'sm') | `'fide2026'`. `pairSwiss` başında `const fideP = (state.settings && state.settings.pairMode) === 'fide2026';`. Bayraklar: topscorer `>` (m.1), hükmenli çift tekrar eşlenebilir (m.6), yarım bye PAB'ı engellemez (m.7), 1. tur rengi TPN paritesi (m.12). UI: `tbSettings`/Ayar'da bir `<select data-act="pairMode">`, `model.js newSettings` varsayılan `pairMode:'sm'`. `ACT.tbUnp` `'fide2026'` kabul etsin. Başladıktan sonra `pairMode` değişimi yalnız sonraki turları etkiler (geçmiş eşleşmeler sabit; bye puanı gibi geriye dönük değişmez).
- (d) Risk: varsayılanda sıfır. (e) Aynı senaryolar iki modda; 15 test 'sm' ile.

---------------------------------------------------------------------
## 6. Rapor 5-6 bölümü maddelerinin özeti
| Madde | Karar |
|---|---|
| 1 (Art. 10.1 puanlama 3-1-0) | uygulama (kapsam dışı; yalnız MP [44]) |
| 6.7 default time | uygula (25) |
| C.04.1:9 şeffaflık | uygula (21) |
| C05 6.4 (çekilme/kura öncesi ilan edilmiş eşleşme) | uygulama (1. tur eşleşmesi tek tıkla üretiliyor; `addToRound1` kısmen karşılıyor) |
| C05 6.6 Berger çekilme | uygula, düşük öncelik (26) |
| C05 6.7(3), 6.7(4) | uygula (23, 24) |
| B02 8.1 TRF | uygula (22); format manual'de YOK, kendi bilgimle |
| B02 3.1 günlük tur sınırı (TSF md.15/6 4 tur) | uygulama (TSF prosedürü esas) |
| Rapor §3.3 hızlandırma | uygulama (28) |

---------------------------------------------------------------------
## 7. Yeni/düzenlenecek dosyalar (özet)
- `engine.js`: `pairSwiss` (m.1,2,5,6,7,8,9,10,12,21), `assignColors` (3, 21), `buildHistory` (14 bye `pts`), `computeStandings` (16-19), `rankGroup` (17), `TB_DEFS` (18-19), `API._t`.
- `js/model.js`: `setByePoints`, `canReorder`, `addExtraPairing`, `markSkip`, `withdrawPlayer` (Berger), `newSettings` (`pairMode`, `halfByeMax`, `tbKoyaLimit`), `pairRound` (explain, bye pts).
- `js/tview.js`: `setBye` kilidi, `tbSettings` (`pairMode`, `tbUnplayed` 3 seçenek, Koya limiti, puansız uyarısı), tur paneli (Neden?, oyunsuz eşleştir), `schedCard` (default time), `vHelp` (bilinçli sapmalar, Madde 16 notu), Sıralama sekmesi "TRF indir".
- `js/tunxout.js`: `half` bye uyarısı. Yeni: `js/trfout.js`.
- Yeni testler: `testler/test_fide_dutch.js`, `test_tb_fide2026.js`, `test_explain.js`, `test_trf.js`, `test_model_features.js` (`run_all.sh` `test_*.js` ile otomatik alır).
- `version.json` + `sw.js` sürüm artışı.
