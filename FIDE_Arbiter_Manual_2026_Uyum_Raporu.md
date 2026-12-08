# Eşle — FIDE Arbiter Manual 2026 Tam Uyum Raporu

Kaynak: Arbiter-Manual-2026.pdf (374 sayfa, 12 bölüm). Karşılaştırılan kod: `engine.js`, `js/model.js`, `js/tview.js`, `js/rules.js`, `js/tunxout.js`.
Not: Uyumu **doküman maddesi ↔ uygulama** olarak ölçtüm. Bazı noktalarda uygulama bilerek Swiss-Manager (SM) ve TSF prosedürüne uyuyor; bunları "bilinçli sapma" diye işaretledim.

Simgeler: ✅ uyumlu · ⚠️ kısmi / sapma · ❌ eksik veya hatalı · ➖ uygulamayı ilgilendirmiyor

---

## 0. Bölüm bazında kapsam haritası

| Bölüm | Konu | Uygulamayla ilgisi | Durum |
|---|---|---|---|
| 1 | Hakemin görevleri | Eşleştirme açıklanabilirliği (C.04.1:9) | ⚠️ |
| 2 | Satranç Kuralları (E01) | Sonuç gösterimi, puanlama, hükmen, default time | ✅ / ⚠️ |
| 3 | Hile karşıtı (A09) | Kişisel veri (TC, telefon) saklama | ➖ (KVKK uyarıları var) |
| 4 | Turnuva türleri | Berger, Swiss, Scheveningen, Schiller, Skalitzka | ⚠️ |
| 5 | C.04.1–C.04.7 Swiss kuralları | Çekirdek eşleştirme | ⚠️ (ayrıntı Bölüm 3) |
| 5 | Ek 1–2 Berger / Varma | Berger tabloları, kısıtlı kura | ✅ / ❌ |
| 6 | Rating (B02) | Rapor, oyun sayısı, tempo | ⚠️ |
| 7 | Unvan (B01) | Norm raporları | ➖ |
| 8 | C01/C02 salon, ekipman | — | ➖ |
| 9 | C05 Genel Yarışma Kuralları, C06 Kısıtlı kura, C07 Tie-break | Çekilme, bye, tie-break | ⚠️ |
| 10–12 | Hakem unvanları, çevrimiçi, sınav soruları | — | ➖ |

---

## 1. Hakem görevleri ve Satranç Kuralları (Bölüm 1–2)

| Madde | Doküman | Uygulama | Durum |
|---|---|---|---|
| Art. 10.1 | Galibiyet 1, beraberlik ½, kayıp 0; hükmen galibiyet 1 puan | Aynı. Puan sistemi sabit 1/½/0 | ✅ |
| Art. 10.1 notu | Etkinlik başka puanlama (3-1-0, 2-1-0) belirleyebilir | Yalnızca MP [44] eşitlik bozma 2/1/0. Ana puan değiştirilemiyor | ⚠️ |
| Sonuç gösterimi | +/−, −/+, −/− (iki oyuncu da hükmen kaybeder) | `+-`, `-+`, `--`. TUNx'e kod 6 olarak yazılıyor | ✅ |
| Art. 6.7 Default time | Etkinlik tüzüğünde belirtilmeli, belirtilmezse sıfır | Tur programı var; default time alanı yok | ⚠️ |
| C.04.1:9 Şeffaflık | Hakem her eşleşmeyi açıklayabilmeli | "Neden bu eşleşme" açıklama raporu yok | ❌ |

---

## 2. Turnuva türleri (Bölüm 4) ve Berger

| Sistem | Durum |
|---|---|
| Berger / çift devre | ✅ Tablolar doğrulandı: manual'deki 4, 6, 8, 10, 12, 14, 16 oyunculu tabloların **tamamı** (tek sayıda oyuncu için "en büyük sayı bye" kuralıyla birlikte) motorun ürettiğiyle birebir aynı; renk yönü dahil 0 fark |
| Swiss (Dutch) | ⚠️ Bölüm 3 |
| Dubov, Burstein, Lim, Double-Swiss, Takım Swiss, Olimpiyat sistemi | ❌ Yok |
| Scheveningen, Schiller, Skalitzka | ❌ Yok (manual'e göre Schiller ve Scheveningen norm turnuvalarında QC izni gerektiriyor; takım yarışması türleri) |
| Varma tabloları (Ek 2, 9–24 oyuncu, aynı federasyondakiler için kısıtlı kura) | ❌ Yok. Berger kurası düz rastgele |
| C.05 5.2 Kısıtlı eşleşme duyurusu | ➖ Yok olduğu için de uygulanmıyor |
| Berger çekilme kuralı C.05 6.6: oyunların %50'sinden azını tamamlayan sporcunun sonuçları sıralamaya girmez | ⚠️ Doğrulanmadı. Uygulama çekilmeyi tur bazlı hükmenle işliyor; %50 kuralının uygulanıp uygulanmadığını ayrıca kontrol etmek gerekiyor |

---

## 3. C.04.1 – C.04.3: Swiss ve Dutch eşleştirme

### 3.1 Uyumlu olanlar
- Tekrar eşleşme yasağı [C1], mutlak renk tercihi tanımı (1.7.1), oynanmayan turların renk dizisinden atlanması (C.04.2:3.4), güçlü/hafif tercih (1.7.2–1.7.3), renk dağıtımı 5.2.1/5.2.3/5.2.5, PAB'ın en düşük puanlıya gitmesi [C5], masa sırasının ilk iki ölçütü (3.6.1–3.6.2), float'ın "son iki tur" ile sınırlanması, geç katılımcı ve çekilen oyuncunun eşleşmemesi (C.04.2:3.2–3.3), başlangıç sırası rating → unvan → alfabe (C.04.2:2.2).

### 3.2 Sapmalar

| # | Madde | Sapma | Etki | Düzeltme |
|---|---|---|---|---|
| 1 | 1.8 Topscorer | Kodda `score*2 >= R-1`. Manual "yarıdan **fazla**": `score*2 > R-1` | 9 turda 4,0 puanlı oyuncu yanlışlıkla topscorer sayılıyor, son turda mutlak renkten muaf oluyor | `>=` → `>` |
| 2 | 2.1.3 [C3] | Muafiyet için **ikisinin** de topscorer olması isteniyor. Manual: çiftte en az biri topscorer ise | Son turda gereksiz float veya daha kötü eşleşme | `a \|\| b` |
| 3 | 5.2.2 | İki mutlak tercih çakışınca "renk farkı daha geniş olana ver" kuralı yok | Son turda topscorer çiftlerinde yanlış renk | `\|cd\|` karşılaştırması |
| 4 | C.04.2:3.6.3 | Masa sırasında üçüncü ölçüt yüksek sıralı oyuncunun TPN'i. Kod iki oyuncudan küçük olanı alıyor | Aynı puan/toplamdaki masalarda sıra farkı | `_hi.no` |
| 5 | 1.4.3 | Yarım puanlık bye aşağı float sayılmıyor | Sonraki iki turun float cezası | `half` → 'D' |
| 6 | C.04.2:3.5, [C1] notu | Hükmenle biten oyun "hiç oynanmamış" sayılır, aynı çift sonra tekrar eşleşebilir. Kodda `opps` kümesi hükmen rakiplerini de içeriyor, yani tekrar eşleşme yasak | Hükmen sonrası gerçek eşleşme imkânı kaybolur, nadir de olsa mutlak kriterde fazla katılık | `opps`'tan `fwin`/`floss`/çift hükmen rakiplerini çıkar. SM'nin davranışı farklıysa bilinçli sapma olarak bırakılabilir |
| 7 | [C2] / C.04.1:4 | Yarım puanlık bye PAB'ı engelliyor. Manual engellemiyor (yalnızca [C9] olasılığı azaltır) | Küçük gruplarda PAB seçiminde fazla kısıt | SM'ye göre karar |
| 8 | [C9] 2.4.4 | PAB alanın oynadığı oyun sayısı karşılaştırılmıyor | Yarım/sıfır bye'li oyuncuya tekrar PAB | `byeK`'ya oynanmış oyun sayısı ekle |
| 9 | [C14]–[C17] | Kriterler tek ağırlıklı sayıda toplanmış (D1×10 + D2) ve `upen` ayrı. Sıra D1, D2, U1, U2. Manual: D1, U1, D2, U2. Büyük bracket'ta 10'dan fazla float olunca sözlüksel sıra bozulur | Çok büyük turnuvalarda manual'den farklı eşleşme | Sözlüksel karşılaştırma vektörü |
| 10 | [C18]–[C21] | MDP'lerin skor farkı karşılaştırması yok | Aynı | Vektör ekle |
| 11 | [C10]/[C11] | Mutlak ihlal tek ağırlıkla (10101) ceza alıyor. Renk farkı >2 ile üç ardışık aynı renk ayrı ayrı sayılmıyor | Son turda topscorer eşleşmelerinde ince farklar | Ayır |
| 12 | 5.2.5 | Birinci turda renk, TPN yerine liste sırasına göre | Tüm oyuncular katılıyorsa aynı sonuç; geç giren varsa farklı | TPN paritesi |
| 13 | 3–4. maddeler (aday üretimi) | Manual S1/S2, transpozisyon ve değişim sırasını belirtiyor. Motor aynı kalite düzeyindeki adaylar arasında kendi sıralayıcısıyla seçim yapıyor | C.04.2:1.4: FIDE onaylı farklı programlar **aynı** eşleşmeyi üretmeli. Eşit kaliteli adaylarda uygulama farklı seçebilir | JaVaFo/bbpPairings gibi onaylı bir kontrolcüyle çapraz test |
| 14 | C.04.1:3 | PAB puanı turnuva boyunca sabit olmalı | `byePoints` ayar olarak duruyor; başladıktan sonra kilitli mi, doğrulamadım | Başlamış turnuvada kilitle |
| 15 | C.04.2:2.3 | TPN düzeltmesi 4. tur eşleşmesinden sonra yasak. Uygulama daha katı: ilk eşleşmeden sonra hiç yok | Düzeltme ihtiyacı (rating hatası) 2.–4. turda mümkün değil | İsteğe bağlı: 4. tura kadar izin ver |

### 3.3 Hızlandırma (C.04.7)
Baku yöntemi (GA/GB bölme, sanal puan, "hızlandırılmış turlar") yok. Norm turnuvaları dışında nadiren kullanılır; öncelik düşük.

---

## 4. Eşitlik bozma (C.07, 1 Mart 2026)

| Madde | Durum | Not |
|---|---|---|
| 4.2 Sıralı liste, her alt grup için sonraki ölçüt | ✅ `rankGroup` özyinelemeli | |
| 4.2 Liste bitince kura | ⚠️ Kodda başlangıç numarasına göre | Manual: kura (veya turnuva kuralı) |
| 6 Doğrudan karşılaşma, hükmen hariç | ✅ | |
| 6.2 Hepsi oynamışsa ayrı sıralama, tekrar uygula | ✅ | |
| 6.3 Swiss'te hepsi oynamamış ama biri kesin lider | ❌ | |
| 6.1.2 Aynı çift iki kez oynadıysa ortalama | ➖ Swiss'te olmaz | |
| 7.1 WIN | ✅ | |
| 7.2 WON | ✅ | |
| 7.3 BPG (siyahla oynanan oyun sayısı) | ❌ | Kodda yalnızca siyahla kazanılan |
| 7.4 BWG | ✅ `blackwin` | |
| 7.5 PS (kademeli) ve Cut-1 | ✅ | |
| 7.6 REP | ✅ | |
| 7.7 STD (Standard Points) | ❌ | |
| 7.8 TPN / 10.6 RTNG | ❌ | |
| 8.1 BH, 8.2 AOB | ⚠️ | Oynanmamış tur kuralına bağlı (aşağıda) |
| 8.3 FB (Fore Buchholz) | ❌ | |
| 9.1 SB | ⚠️ | Aynı |
| 9.2 Koya | ✅ | |
| 10.1–10.5 ARO, TPR, PTP, APRO, APPO | ⚠️ | Manual: 0,5 yukarı olmak üzere tam sayıya yuvarla. Kodda yuvarlama davranışı doğrulanmadı |
| 14.1–14.4 Cut-1/2, Median-1/2 | ✅ | |
| 14.5 Limit (Koya limiti) | ❌ | |
| **Madde 16 Oynanmamış turlar** | ❌ | Aşağıda |

### Madde 16 (oynanmamış turların yönetimi)
Manual'in güncel metni:
- **Rakibin tie-break'i için**, oynamayan oyuncunun puanı: oynanmamış turlar aldığı puanla değerlendirilir. Çekilme sonrası turlar ve son turdaki istek bye'leri beraberlik (½) sayılır (16.3).
- **Oyuncunun kendi tie-break'i için**: oynanmamış tur, kendi puanına eşit puanlı bir kukla rakiple oynanmış gibi hesaplanır. Üst sınırlar: hükmen turlarda planlanan rakibin ayarlanmış puanı; diğerlerinde ½ × tur sayısı (16.4).
- **Cut-1 istisnası**: gönüllü oynanmamış turdan (istek bye, hükmen kaybı) gelen en düşük katkı kesilir (16.5).

Uygulamada iki mod var: `'sm'` (SM ile ayarlı) ve `'fide'` (eski sanal rakip formülü). **2026 kuralı hiçbirinde yok.** Manual'deki örnekler (Laxman: BH 57→55, BH-C1 50, SB 37,25; Örnek 01: 51→49,5) regresyon testi olarak kullanılabilir. SM'deki PİRPİR Buchholz farkı (SM 15, Eşle 12,5) büyük ihtimalle SM'nin kendi sürüm kuralından geliyor. SM'nin tam Buchholz sütunu olmadan bunu kesinleştiremem.

---

## 5. Genel yarışma kuralları (C05)

| Madde | Doküman | Durum |
|---|---|---|
| 5.1 | Berger tablosu kullanılır | ✅ |
| 6.4 | Kura sonrası ve 1. tur öncesi çekilme: ilan edilen eşleşmeler değişmez | ⚠️ Doğrulanmadı |
| 6.5 | Habersiz gelmeyen çekilmiş sayılır, tüzük başka türlü belirleyebilir | ✅ (TSF prosedür md.17/5 ile) |
| 6.7(1) | Çekilen oyuncunun sonuçları çapraz tabloda kalır, yalnızca oynanan oyunlar rating'e girer | ✅ |
| 6.7(3) | Turdan sonra iki oyuncunun oyunu yoksa birbirleriyle eşleştirilebilir (arbiter ve oyuncu onayıyla, daha önce oynamadılarsa) | ❌ Özellik yok |
| 6.7(4) | Yarım puanlık bye turnuvada **bir kez**, önceden bildirimle | ⚠️ Kullanım sayısı sınırı kodda doğrulanmadı |
| 6.3 | Kura en az 12 saat önce (L1/L2) | ➖ |
| 7 | Takım turnuvası kuralları | ➖ Takım sistemi yok |

---

## 6. FIDE rating raporu (B02)

| Madde | Doküman | Durum |
|---|---|---|
| 0.3 / 8.1 | Hakem TRF (Tournament Report File) gönderir | ❌ TRF üretimi yok. Uygulama SM `.TUNx` ve TSF Excel çıktısı veriyor |
| 4.1 | Oynanmamış oyunlar rating'e girmez; her iki oyuncu da en az bir hamle yapmışsa oyun sayılır | ✅ Sonuç türleri ayrı (hükmen/oynanmış) |
| 1.1 Tempo koşulları, 3.1 Günlük tur sınırı | Rapid 15, blitz 30 tur/gün. Standart için ayrı sınırlar | ⚠️ Uygulama TSF'ye göre "günde en fazla 4 tur" uyarısı veriyor (prosedür md.15/6). FIDE sınırı farklı |
| 8.2.x Yeni oyuncu ilk rating | ≥5 oyun, ≥1400 | ➖ Uygulama hesaplamıyor |

---

## 7. Öncelik sırasına göre öneri

| Sıra | İş | Tür |
|---|---|---|
| 1 | Topscorer `>` (3.2/1), C3 muafiyeti `a\|\|b` (3.2/2), renk farkı (3.2/3), masa TPN (3.2/4), half-bye float (3.2/5) | Hata düzeltme, küçük |
| 2 | Hükmen sonrası tekrar eşleşme (3.2/6) | Kural kararı (FIDE'ye uyum ↔ SM) |
| 3 | Madde 16 (2026 oynanmamış tur kuralı) yeni mod + manual örnekleriyle test | Orta |
| 4 | [C9], [C14]–[C21] sözlüksel karşılaştırma, [C10]/[C11] ayrımı | Orta, SM regresyonu şart |
| 5 | Onaylı eşleştirme kontrolcüsüyle (JaVaFo/bbpPairings) çapraz test (3.2/13) | Doğrulama |
| 6 | "Neden bu eşleşme" açıklaması (C.04.1:9) | Özellik |
| 7 | TRF dışa aktarma (B02 8.1) | Özellik |
| 8 | DE 6.3, BPG, STD, FB, TPN, RTNG, Koya limiti | Eşitlik bozma tamamlama |
| 9 | 6.7(3) ve (4): oyunsuz kalan çiftin sonradan eşleşmesi, yarım bye'yi bir kerelik sınırla | Özellik |
| 10 | Varma tabloları, Baku hızlandırma, diğer Swiss sistemleri | İhtiyaca göre |

## 8. Doğrulama durumu
- Berger tabloları: otomatik karşılaştırma yapıldı (manual'den ayrıştırıldı), 0 fark.
- Dutch kriterleri ve tie-break maddeleri: metin ve kod okuması ile karşılaştırıldı, sapmaları **çalıştırarak** doğrulamadım.
- 3.2/13 (eşit kaliteli adaylarda seçim sırası): bunu yalnızca bağımsız bir FIDE kontrolcüsü kesinleştirir.
