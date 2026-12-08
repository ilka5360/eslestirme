# TSF Yeni Eşitlik Bozma (26/11/2026): Eşle denetimi, düzeltmeler ve Swiss-Manager testi (08.12.2026, v148)

Kaynak belgeler: "Yeni Eşitlik Bozma ve Sıralama Yöntemleri – SM ayarları" ve "İl Temsilcileri Bilgilendirmesi" (MHK; SM kontrol listesi g maddesi: eşitlik bozma maddeleri Teknik Kurul’un yayımladığı gibi seçilmiş olmalı).

## 1. Belgedeki yöntemler ↔ Eşle varsayılanları

| Turnuva tipi | Belge (SM no.) | Eşle v147 | Eşle v148 |
|---|---|---|---|
| Bireysel İsviçre | [81] → [84] → [85] → [77] → [68] → kura | aynı | aynı |
| Bireysel Berger | [81] → [85] → [68] → kura | aynı (eski [11]’li kayıtlar taşınmıyordu) | aynı; eski [11]’li Berger sırası yeni varsayılana taşınır |
| Takım İsviçre | MP[13] → [14] → [56] → [15] → [1] → kura | aynı | aynı |
| Takım Berger | MP[13] → [14] → [1] → [15] → kura | **İsviçre sırası kalıyordu** | Turnuva Berger/çift Berger başlarken (veya sistem Berger seçilince) belge sırasını alır; hakemin elle değiştirdiği sıra korunur |

Parametreler (belge bölüm 2 ve Şekil 2–7) Eşle’de zaten belgeyle aynıydı: [81] hükmen /P işaretli; [84] en iyi 0, en kötü 1, /P yok, "Valid from 1 March 2026" işaretli; [85] 0/0, 2026; [77] /F işaretsiz; [68] WIN + "hükmenleri say". Yeni turnuvalarda bunlar varsayılan gelir.

## 2. Bulunan ve düzeltilen hatalar

1. **SM’ye verilen .TUNx eşitlik bozma ayarı yanlıştı.** Dışa aktarma sabit şablondan eski sırayı ([11] → [84] → [85] → [77] → [68]) ve eski parametreleri yazıyordu. Artık kategorinin sırası (SM numaralarıyla) ve her ölçütün parametresi yazılıyor. Ayar bloğu SM’de kaydedilmiş dosyalardan çözüldü (95. bölüm, 31–46: adet + numaralar; 651 + 19·sıra: parametre kaydı; +4 en kötü, +5 bayrak (/P, WIN), +18 "2026"). **SM’de açıp doğrulandı:** İsviçre dosyası "DE (P) [81] / Buchholz (2026) (0,0,1,-,-,0,1) [84] / SB (2026) (0,0,0,-,1) [85] / AOB (-) [77] / WIN (GP,0,P) [68]", Berger dosyası "DE (P) [81] / SB (2026) (0,0,0,-,1) [85] / WIN (GP,0,P) [68]" olarak açılıyor (belgedeki Şekil 1 ve 7 ile aynı).
2. **.TUNx’te bye/gelmedi kayıt sırası.** Aynı turda hem PAB hem "gelmedi/0 puan" olunca gelmedi kaydı PAB’dan önce yazılıyordu; SM o turu "sonuçlar eksik" sayıp turnuvayı 2. turda gösteriyordu (T02’de görüldü). SM’nin kendi dosyalarındaki gibi önce PAB, sonra 65534 kayıtları yazılıyor; SM artık tüm turları okuyor.
3. **TUNx içe aktarma** dosyadaki eşitlik bozma sırasını okumuyordu (Rize raporu açık madde B). Artık okunuyor ve kategoriye uygulanıyor.
4. **AOB [77].** SM’nin [77] ölçütünde "1 Mart 2026" seçeneği yok; rakiplerin Buchholz’unu kendi (eski) yöntemiyle alıyor. Eşle fide2026 modunda rakip Buchholz’unu Madde 16 ile hesaplıyordu, bu yüzden oynanmamış tur olan turnuvalarda AOB 0,1–0,5 farklı çıkıyordu (Rize raporu açık madde D). Belge [77]’yi varsayılan SM ayarıyla istediği için AOB artık SM gibi hesaplanıyor; Bh-1 ve SB’de 2026 kuralı aynen sürüyor. Sonuç: 26 İsviçre turnuvasında tüm değerler SM ile birebir. (İstenirse geri alınabilir; tek satırlık değişiklik.)
5. **Takım MPSum, çift Berger.** Aynı rakiple iki kez oynandığında rakip bir kez sayılıyordu. Her maç ayrı girdi oldu. (Takım Berger varsayılan sırasında [56] yok; hakem seçerse doğru sonuç verir.)

## 3. Önceki SM dosyalarıyla testler
- `testler/` altındaki tüm testler geçti (34 test dosyası), gerçek SM dosyaları dahil: Rize 14 yaş (SM final PDF’iyle 22/22 aynı sıra; AOB dahil tüm sütunlar artık SM ile aynı), 14 yaş 3 tur (fide2026 modunda da tüm sütunlar SM ile aynı), açık/8 yaş/kız/10 yaş SM karşılaştırmaları, takım 18 takımlı SM final testi.
- Yeni test dosyaları: `test_tsf_esitlik_2026.js` (varsayılanlar, parametreler, TUNx bayt düzeni, takım Berger, MPSum), `test_sm_sentetik_2026.js` (aşağıdaki 34 SM turnuvası kalıcı test).

## 4. 54 sentetik turnuva
Üretici: `testler/sm_sentetik/gen.js` (sabit tohum; Eşle motoruyla eşleme, rating ağırlıklı rastgele sonuç, %1–5 hükmen, bazı turnuvalarda tur atlayan sporcu, tek sayıda PAB). 34 bireysel (26 İsviçre: 9–64 sporcu, 8 Berger: 3–8 sporcu) + 20 takım (14 İsviçre: 9–24 takım, 6 Berger/çift Berger: 3–8 takım).

**Bireyseller Swiss-Manager’da oynatıldı:** Eşle’nin ürettiği .TUNx dosyaları bilgisayardaki Swiss-Manager 15.0.0.16’da (D:\Satranc\esle_test) tek tek açıldı, final sıralaması TXT olarak alındı ve Eşle ile karşılaştırıldı (703 sporcu).
- **Sıra: 34/34 turnuvada birebir aynı** (703/703 sporcu).
- İsviçre (26): puan, Bh-1, SB, AOB, WIN **26/26 turnuvada tüm sporcularda aynı**.
- Berger (8): sıra, puan ve WIN aynı. *SB 6 turnuvada birkaç sporcuda farklı: Eşle Berger kategorisini SM’ye İsviçre tipi dosya olarak veriyor (SM’nin Berger dosya tipi henüz çözülmedi); SM bu dosyada dinlenme turunu "gelmedi" ve hükmenleri İsviçre/2026 kuralıyla sayıyor, Eşle Berger kuralıyla (C.07 15.2). Hükmen ve dinlenme olmayan T30 ve T34’te SB de aynı. Gerçek bir SM Berger dosyası gelirse bu da kapatılabilir.
- DE sütunu: SM grup içi sırayı (1, 2, …; ayıramıyorsa 0), Eşle aralarındaki puanı gösteriyor. Sıralamaya etkisi yok, yalnız görünüm farkı.

**Takımlar:** Eşle’de takım .TUMx dışa aktarma henüz yok, bu yüzden 20 takım turnuvası SM’de oynatılamadı. Bunun yerine Eşle’nin JS kodunu kullanmayan bağımsız bir Python hesabıyla (belgedeki sırayla MP, kademeli [14], [56], [15], [1]) karşılaştırıldı: **20/20 aynı sıra, tüm değerler aynı** (MPSum hatası bu karşılaştırmada bulundu ve düzeltildi). Takım ölçütleri daha önce 6 gerçek SM finaliyle (128 takım) ve 18 takımlı SM turnuvasıyla doğrulanmıştı.

| # | Tür | Sporcu | Tur | Hükmen | Bye/gelmedi | SM sıra | SM değerler |
|---|---|---|---|---|---|---|---|
| T01 | İsviçre | 9 | 5 | 0 | 5 | 9/9 | aynı |
| T02 | İsviçre | 10 | 5 | 0 | 6 | 10/10 | aynı |
| T03 | İsviçre | 11 | 5 | 0 | 5 | 11/11 | aynı |
| T04 | İsviçre | 12 | 5 | 3 | 2 | 12/12 | aynı |
| T05 | İsviçre | 13 | 5 | 0 | 5 | 13/13 | aynı |
| T06 | İsviçre | 14 | 5 | 0 | 4 | 14/14 | aynı |
| T07 | İsviçre | 15 | 5 | 0 | 5 | 15/15 | aynı |
| T08 | İsviçre | 16 | 5 | 1 | 0 | 16/16 | aynı |
| T09 | İsviçre | 17 | 5 | 0 | 5 | 17/17 | aynı |
| T10 | İsviçre | 18 | 5 | 1 | 4 | 18/18 | aynı |
| T11 | İsviçre | 19 | 5 | 2 | 5 | 19/19 | aynı |
| T12 | İsviçre | 20 | 5 | 0 | 0 | 20/20 | aynı |
| T13 | İsviçre | 21 | 5 | 2 | 5 | 21/21 | aynı |
| T14 | İsviçre | 22 | 5 | 0 | 4 | 22/22 | aynı |
| T15 | İsviçre | 24 | 5 | 0 | 0 | 24/24 | aynı |
| T16 | İsviçre | 25 | 5 | 2 | 5 | 25/25 | aynı |
| T17 | İsviçre | 27 | 5 | 0 | 5 | 27/27 | aynı |
| T18 | İsviçre | 29 | 5 | 0 | 5 | 29/29 | aynı |
| T19 | İsviçre | 31 | 5 | 5 | 2 | 31/31 | aynı |
| T20 | İsviçre | 32 | 5 | 0 | 0 | 32/32 | aynı |
| T21 | İsviçre | 33 | 6 | 0 | 6 | 33/33 | aynı |
| T22 | İsviçre | 36 | 6 | 8 | 2 | 36/36 | aynı |
| T23 | İsviçre | 40 | 6 | 1 | 5 | 40/40 | aynı |
| T24 | İsviçre | 45 | 6 | 0 | 6 | 45/45 | aynı |
| T25 | İsviçre | 52 | 6 | 7 | 1 | 52/52 | aynı |
| T26 | İsviçre | 64 | 6 | 0 | 6 | 64/64 | aynı |
| T27 | Berger | 3 | 6 | 0 | 6 | 3/3 | SB farkı (1 sporcu)* |
| T28 | Berger | 4 | 6 | 2 | 0 | 4/4 | SB farkı (1 sporcu)* |
| T29 | Berger | 5 | 5 | 0 | 5 | 5/5 | SB farkı (2 sporcu)* |
| T30 | Berger | 6 | 5 | 0 | 0 | 6/6 | aynı |
| T31 | Berger | 7 | 7 | 0 | 7 | 7/7 | SB farkı (1 sporcu)* |
| T32 | Berger | 8 | 7 | 3 | 0 | 8/8 | SB farkı (1 sporcu)* |
| T33 | Berger | 7 | 7 | 0 | 7 | 7/7 | SB farkı (6 sporcu)* |
| T34 | Berger | 8 | 7 | 1 | 0 | 8/8 | aynı |

| # | Tür | Takım | Tur | Bağımsız hesap: sıra | MP, MPSum, BT, OP |
|---|---|---|---|---|---|
| T35 | İsviçre | 9 | 5 | aynı (9/9) | aynı |
| T36 | İsviçre | 10 | 5 | aynı (10/10) | aynı |
| T37 | İsviçre | 11 | 5 | aynı (11/11) | aynı |
| T38 | İsviçre | 12 | 5 | aynı (12/12) | aynı |
| T39 | İsviçre | 13 | 5 | aynı (13/13) | aynı |
| T40 | İsviçre | 14 | 5 | aynı (14/14) | aynı |
| T41 | İsviçre | 15 | 5 | aynı (15/15) | aynı |
| T42 | İsviçre | 16 | 5 | aynı (16/16) | aynı |
| T43 | İsviçre | 18 | 6 | aynı (18/18) | aynı |
| T44 | İsviçre | 20 | 6 | aynı (20/20) | aynı |
| T45 | İsviçre | 22 | 6 | aynı (22/22) | aynı |
| T46 | İsviçre | 24 | 6 | aynı (24/24) | aynı |
| T47 | İsviçre | 9 | 5 | aynı (9/9) | aynı |
| T48 | İsviçre | 12 | 5 | aynı (12/12) | aynı |
| T49 | Çift Berger | 3 | 4 | aynı (3/3) | aynı |
| T50 | Çift Berger | 4 | 6 | aynı (4/4) | aynı |
| T51 | Berger | 5 | 5 | aynı (5/5) | aynı |
| T52 | Berger | 6 | 5 | aynı (6/6) | aynı |
| T53 | Berger | 7 | 7 | aynı (7/7) | aynı |
| T54 | Berger | 8 | 7 | aynı (8/8) | aynı |

\* Berger SB farkı: bkz. bölüm 4.

## 5. Açık konular
- Takım .TUMx dışa aktarma (takımları SM’de doğrulamak için gerekli).
- Bireysel Berger’in SM’ye Berger tipi dosya olarak verilmesi (SM Berger dosyası örneği gerekli).
- DE sütununun SM gibi "grup içi sıra" olarak gösterilmesi (istenirse).
- Takım: 3 takımlı çift Berger 4 tur öneriyor (tablo 2·(n−1)); her takımın iki kez karşılaşması için 6 tur gerekir. Eşitlik bozmayla ilgili değil, yönerge tablosuyla teyit edilmeli.
