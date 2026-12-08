# Eşle ↔ bbpPairings (FIDE onaylı Dutch) çapraz test raporu — 30.11.2026, v94

Yöntem: bbpPairings (GitHub, 2025 Dutch kuralları) derlendi. Rastgele turnuvaların (6–70 oyuncu, 3–9 tur; puanlı/puansız, eşit rating, bye/çekilme/hükmen olayları) her turu aynı geçmişle hem Eşle (FIDE 2026 modu) hem bbpPairings ile eşleştirildi; sonraki tura bbpPairings'in eşleştirmesiyle geçildi (iki motor hep aynı geçmişten başlar).

## Bulunan ve düzeltilen sapmalar
1. [C5] PAB puanı en düşük, C6/C7'den önce (alt bracket'ta PAB en düşük puanlıya gidecek biçimde baştan belirlenir).
2. [C8] aşağı kayanlar, sonraki bracket'ların C6/C7'sini en iyi yapacak biçimde seçilir.
3. C.04.3 4.3.2 (3)-(4): değişim sırası (S1'den en büyük, S2'den en küçük BSN).
4. [C15],[C17],[C18]–[C21]: MDP eşleşmelerinde float geçmişi (arama derinliği).
5. Büyük bracket (>20): renk maliyetinin gerçek en iyisi (C10–C13) için ağırlıklı Edmonds blossom (js/matching.js, kendi gerçeklememiz; 1500 rastgele çizgede kaba kuvvetle aynı).

## Sonuç
| Aşama | Fark |
|---|---|
| Başlangıç (v92) | turların %4–6'sı |
| v93 | n ≤ 40: 0/292; n 41–64: %5,4 |
| v94 | 766 tur (4 farklı senaryo, 8–70 oyuncu): 2 tur fark (%0,26); renk farkı 0 |

Kalan 2 fark: (a) 16 oyuncu / 9 tur, son tur (neredeyse round-robin Swiss, çok kısıtlı); (b) 65 oyuncu, hükmen + sıfır bye geçmişli bir PAB seçimi ([C9] oynanmamış oyun sayımı: Eşle 5 oyun oynamış oyuncuya, bbpPairings 4 oyunluya verdi; bbpPairings'in oynanmış oyun tanımı incelenmeli).

Gerçek SM dosyaları (61 dosya, 337 tur): 'sm' modu 315/337, 'fide2026' modu 320/337 SM ile birebir.
Not: "Eşlendirme bulunamadı" durumlarının tamamında bbpPairings de geçerli eşleştirme bulamadı (uyumlu).
