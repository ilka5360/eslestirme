/* Kurallar: tur sayısı önerisi, sistem önerisi, yaş kategorisi eşiği. Saf fonksiyonlar (UMD). */
(function (root) {
  'use strict';
  /** Berger tur sayısı: n çift ise n-1, tek ise n; çift devrede x2. */
  function bergerRounds(n, dbl) { const b = n % 2 === 0 ? n - 1 : n; return dbl ? b * 2 : b; }

  /** Kural tablosu (ekranda da gösterilir). Berger en çok 8 sporcu. */
  const RULE_TABLE = [
    { from: 3, to: 4, system: 'berger', rounds: 6, label: 'Berger – çift devre (çift tur)' },
    { from: 5, to: 6, system: 'berger', rounds: 5, label: 'Berger – tek devre' },
    { from: 7, to: 8, system: 'berger', rounds: 7, label: 'Berger – tek devre' },
    { from: 9, to: 32, system: 'swiss', rounds: 5, label: 'İsviçre' },
    { from: 33, to: 64, system: 'swiss', rounds: 6, label: 'İsviçre' },
    { from: 65, to: 128, system: 'swiss', rounds: 7, label: 'İsviçre' },
    { from: 129, to: 256, system: 'swiss', rounds: 9, label: 'İsviçre' },
    { from: 257, to: null, system: 'swiss', rounds: 11, label: 'İsviçre' },
  ];
  /** Yönerge eki: tempoya göre iki tur başlangıcı arası en az süre (dk). */
  const TEMPO_GAP = [
    { tempo: '3+2', min: 30 }, { tempo: '5+3', min: 45 }, { tempo: '10+5', min: 60 }, { tempo: '15+10', min: 75 },
    { tempo: '20+10', min: 90 }, { tempo: '25+10', min: 90 }, { tempo: '35+30', min: 150 }, { tempo: '45+30', min: 180 },
    { tempo: '60+30', min: 210 }, { tempo: '90+30', min: 300 },
  ];
  const tempoGap = (t) => { const m = String(t || '').replace(/\s/g, '').match(/^(\d+)\+(\d+)$/); const x = m && TEMPO_GAP.find(g => g.tempo === m[1] + '+' + m[2]); return x ? x.min : null; };
  const BERGER_MAX = 8;
  /** 3-4 sporcuda çift devre otomatik (dbl: null/undefined = otomatik; true/false = hakem seçimi). */
  const autoDouble = (n) => n >= 3 && n <= 4;
  /** Sporcu sayısına göre sistem ve tur önerisi.
   *  3-4: Berger çift devre 6 tur | 5-6: Berger 5 | 7-8: Berger 7 | 9-32: İsviçre 5 | 33-64: 6 | 65-128: 7 | 129-256: 9 | 257+: 11 */
  function suggestRounds(n, dbl) {
    n = n | 0;
    if (n < 3) return { system: null, rounds: null, note: 'En az 3 sporcu gerekir.' };
    if (n <= BERGER_MAX) { const d = dbl == null ? autoDouble(n) : !!dbl; return { system: 'berger', rounds: bergerRounds(n, d), note: n <= 4 ? '3-4 sporcu: çift devre Berger (6 tur).' : n <= 6 ? '5-6 sporcu: tek devre Berger (5 tur).' : '7-8 sporcu: tek devre Berger (7 tur).' }; }
    if (n <= 32) return { system: 'swiss', rounds: 5, note: '9-32 sporcu: 5 tur önerilir.' };
    if (n <= 64) return { system: 'swiss', rounds: 6, note: '33-64 sporcu: 6 tur önerilir.' };
    if (n <= 128) return { system: 'swiss', rounds: 7, note: '65-128 sporcu: 7 tur önerilir.' };
    if (n <= 256) return { system: 'swiss', rounds: 9, note: '129-256 sporcu: 9 tur önerilir.' };
    return { system: 'swiss', rounds: 11, note: '257 ve üzeri sporcu: 11 tur önerilir.' };
  }
  /** "N yaş ve altı": yaş = refYear - doğumYılı <= N  <=>  doğumYılı >= refYear - N */
  const ageMinBirthYear = (refYear, max) => refYear - max;
  /** Yaş hesabı yılı = sezonun bitiş yılı (TSF yönerge eki: 2026-2027 sezonu için 2027). Sezon 1 Eylül'de başlar:
   *  Eylül-Aralık tarihleri ertesi yıla, Ocak-Ağustos aynı yıla sayılır. Tarih yoksa bugüne göre. */
  function seasonYear(d) {
    const m = /^(\d{4})-(\d{2})/.exec(String(d || '')); let y, mo;
    if (m) { y = +m[1]; mo = +m[2]; } else { const t = new Date(); y = t.getFullYear(); mo = t.getMonth() + 1; }
    return mo >= 9 ? y + 1 : y;
  }
  const inAgeGroup = (birthYear, refYear, max) => !!birthYear && birthYear >= refYear - max;

  const API = { suggestRounds, bergerRounds, RULE_TABLE, seasonYear, TEMPO_GAP, tempoGap, BERGER_MAX, autoDouble, ageMinBirthYear, inAgeGroup };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Rules = API;
})(typeof window !== 'undefined' ? window : globalThis);
