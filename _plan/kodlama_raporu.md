# Kodlama raporu (AJAN 2) – v90

Yedek: `/tmp/yedek_1795977523` (başlangıç). Git commit/push YAPILMADI. Son sonuç: `bash testler/run_all.sh` → **TÜM TESTLER GEÇTİ** (19 dosya: 16 SM dosyası/mevcut + yeni test_fide2026, test_fide_dutch, test_model_features, test_trf).
Sürüm: app.js `VERSION.no=90`, sw.js `eslestirme-v90`, version.json 90 + notes (test_version geçti); `js/trfout.js` index.html ve sw.js dosya listesine eklendi.

## Yapılan maddeler (dosya/fonksiyon → test)
- **M2 [C3] `||`**: engine.js `compat` → test_fide_dutch ("[C3] muafiyet"). Evrensel (SM testleri geçti).
- **M3 5.2.2 geniş renk farkı**: `assignColors` (artık {w,b,rule,why}) → test_fide_dutch (5.2.2). Evrensel.
- **M4 masa sırası 3. ölçüt `_hi.no`**: yeni `tableCmp` (`E._t`) → test_fide_dutch.
- **M5 yarım bye 'D' float, hükmen yenilgi float değil**: `floatMark/floatMarks` (`E._t`) → test_fide_dutch. Evrensel.
- **M14 PAB**: `M.setByePoints` (eşlendirme sonrası hata), pairRound bye kaydı `pts` taşır, `buildHistory` `by.pts` önceliği (eski kayıtlarda ayara düşer), tview select kilidi; `gotUnplayedPoint` artık `pts>0` istemiyor ([C2], PAB=0) → test_model_features, test_fide_dutch.
- **M15 TPN düzeltmesi 4. tura kadar**: `canReorder = rounds<=3 && !berger`, `resortStart` değişen numaraları döndürür (UI toast listeler) → test_rules (güncellendi: eski test "eşlendirmeden sonra reddedilir" diyordu) + test_model_features.
- **M8 [C9]** (patch_t8), **M9 [C14]-[C17] sözlüksel**, **M10 [C18]-[C21] vektörler** (patch_t11): engine.js `ranked.sort`. Evrensel; 16 SM dosyası geçti; rastgele turnuva sağlamlık testi (iki modda) eklendi. M10 "riskli" etiketli: SM verisi ayırt etmediği için doğruluğu bağımsız denetleyici (M20) olmadan kanıtsız; kodda duruyor.
- **M17 DE 6.2/6.3**: yalnız `directfide` [81] (6.2 yeniden uygula, 6.3 `leaderByDE`, ≤10 oynanmamış çiftte kapsamlı deneme, aksi halde muhafazakâr sınır). `direct` [11] SM davranışı aynen → test_fide2026 (plan madde 17'deki 8'li Berger vektörü: p4 p1'in önüne geçer; [11] eski sıra; 6.3 Swiss).
- **M19 APRO/APPO yer değişimi, PTP sıfır puan** (TB_DEFS açıklamaları dahil) → test_fide2026. Evrensel (düzeltme).
- **M18 yeni anahtarlar** (TB_DEFS + Kurallar tablosu otomatik): `sbc1, bpg, std, fb, fbc1, tpn, tpnr, rtng, rtngr`; Koya limiti (`settings.tbKoyaLimit`, `opts.koyaLimit`); ARO yuvarlama, APRO/APPO yuvarlama, WON ve REP düzeltmesi yalnız 'fide2026' (SM aynı). Puansız sporcu uyarısı `tbSettings`. → test_fide2026.
- **M16 'fide2026' oynanmamış tur modu**: `f26Records/f26Contribs/cutLeast/dropMax/sbCut26` (`E._t`), `computeStandings` içinde `f26` bayrağı; 'sm' ve 'fide' kodu aynen. Manual örnekleri test_fide2026'da: Laxman BH 55 / BH-C1 50 / SB 37.25, Örnek 01 49.5, 02 (4.0), 03 (63/58), 04 (69), 06 (14.0/11.5); 'sm' zero bye BH=3 sabitlendi. Manual başlığı "Until 28 Feb 2026" notu kod yorumu + Kurallar sayfası + Ayar açıklamasında.
- **pairMode ('sm' varsayılan | 'fide2026')**: M1 topscorer `>`, M6 hükmenli çift tekrar eşlenir, M7 yarım bye PAB'ı engellemez, M12 1. tur rengi TPN paritesi; `newSettings.pairMode`, Ayar'da "Eşlendirme kuralları" kartı, `tbUnp` 3 seçenek (Berger'de sm/fide2026) → test_fide_dutch.
- **M21 'Neden bu eşleşme'**: `pairSwiss` çıktısına `explain` (eşleşmeyi değiştirmez), `E.explainNot`, `E.colorFor`; `rd.explain` saklanır; Turlar'da `ⓘ Neden bu eşleşme?` (yazdırmada gizli) → test_fide_dutch.
- **M22 TRF**: yeni `js/trfout.js` (`build`), Sıralama'da "TRF indir" → test_trf (sütun konumları, gidiş-dönüş okuyucu, PAB U/H/Z, Berger, fix_gen16). Format manual'de yok; dosya başlığında ve UI'da "hakem doğrulamalı" uyarısı. Önkoşul: `tunxout.warnings()` (yarım bye SM'ye 0 puan yazılır) + expSM toast uyarısı → test_tunx.
- **M23 6.7(3)**: `M.addExtraPairing`, `M.freeAfterStart`, tur panelinde "Oyunsuz kalan sporcuları eşleştir" kartı → test_model_features.
- **M24 6.7(4)**: `M.markSkip`, `M.halfByeCount`, `settings.halfByeMax` (varsayılan 1), `withdrawPlayer(skipType)`; çekilme diyaloğunda 0/½ seçimi; artık byePoints=0.5 otomatik half üretmiyor → test_model_features.
- **M25 default time**: `schedule.defaultTime`, schedCard alanı, tur panelinde ve yazdırma başlığında satır → test_model_features (gidiş-dönüş).
- **M26 Berger çekilme**: (i) `withdrawPlayer` Berger ön-engeli kaldırıldı, Sporcular'da düğme Berger'de de görünür; (iii) 'fide2026'da Berger hükmenli oyun normal sayılır (SB/Koya/DE). → test_model_features. **(ii) %50 hariç tutma yapılmadı** (plan: bilinçli sapma, şimdilik).
- **M27 belgelendirme**: Kurallar sayfasına "Swiss-Manager uyumu için bilinçli sapmalar" listesi, M21/23/24/25 açıklaması; çekilme/Berger metni güncellendi; engine.js'de "SM UYUMU İÇİN BİLİNÇLİ SAPMA" yorumları.

## Yapılmayanlar
- **M11 [C10]/[C11] ayrımı**: talimat gereği dokunulmadı (plan: ertele).
- **M13/M20 bağımsız denetleyici çapraz testi**: JaVaFo/bbpPairings yok; kapsam dışı (TRF çıktısı hazır, çapraz test için ana oturum bbpPairings eklemeli).
- **M26(ii) Berger %50 hariç tutma**, **M28** (hızlandırma, Dubov vb.): plan "uygulama".
- STD ölçütü ayırt edici değil (puanlama sabit 1-½-0); plan gereği yalnız liste tamlığı için.
- Tarayıcıda gerçek UI denemesi yapılamadı (tarayıcı başlatma izni reddedildi); tview.js `node --check` + DOM'suz stub ile ayar/turlar/kurallar görünümleri üretildi, hata yok. Gerçek tarayıcıda elle bakılmalı (özellikle çekilme diyaloğu, 6.7(3) kartı).

## Dikkat
- `fixNames` artık ≤3 tur eşlenmişken de numaraları yeniden verebilir (canReorder genişledi); yalnız kullanıcı eylemiyle.
- `E.assignColors` dönüşü genişledi ({w,b,rule,why}); w/b kullanımı aynı.
- `floatPenalty` (engine.js) artık kullanılmıyor (bırakıldı).
