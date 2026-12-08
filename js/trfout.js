/* Eşlendir kategorisini TRF (FIDE Tournament Report File) metnine yazar — saf mantık (UMD). FIDE Arbiter Manual B02 8.1: hakem raporu için TRF.
 * UYARI: Manual TRF alan düzenini TANIMLAMAZ; burada FIDE TRF-2006/TRF-16 ve JaVaFo/bbpPairings uzantılarına ilişkin bilgiyle yazılmıştır
 * (alan konumları 1-tabanlı sütun). Resmî "FIDE TRF" belgesi ve JaVaFo/bbpPairings okuyucusuyla hakem tarafından doğrulanmalıdır.
 * Oyuncu satırı (001): 1-3 '001' · 5-8 başlangıç no · 10 cinsiyet · 11-13 unvan · 15-47 'Soyad, Ad' · 49-52 FIDE rating · 54-56 fed · 58-68 FIDE no ·
 *   70-79 doğum yyyy/mm/dd · 81-84 puan · 86-89 sıra · 92'den itibaren her tur 10 sütun: rakip(4) boşluk renk(w|b|-) boşluk sonuç(1|0|=|+|-|U|H|F|Z). */
(function (root) {
  'use strict';
  const E = root.Engine || (typeof require !== 'undefined' ? require('../engine.js') : null);
  const CRLF = '\r\n';
  const padL = (v, n) => String(v == null ? '' : v).slice(0, n).padStart(n, ' ');
  const padR = (v, n) => String(v == null ? '' : v).slice(0, n).padEnd(n, ' ');
  const slash = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[1] + '/' + m[2] + '/' + m[3] : ''; };
  const sysOf = (c) => c.system || c.sysPref || 'swiss';

  /** Bir sporcunun tur tur TRF kodu: [{opp:no|0, color:'w'|'b'|'-', res:'1'|...}] */
  function roundCodes(cat, p, noOf) {
    const out = [];
    cat.rounds.forEach((rd, ri) => {
      const pr = rd.pairings.find(x => x.w === p.id || x.b === p.id);
      if (pr) {
        const white = pr.w === p.id, opp = noOf.get(white ? pr.b : pr.w), color = white ? 'w' : 'b';
        const R = pr.result;
        let res = ' ';
        if (R === '1/2') res = '=';
        else if (R === '1-0' || R === '0-1') res = (R === '1-0') === white ? '1' : '0';
        else if (R === '+-' || R === '-+') res = (R === '+-') === white ? '+' : '-';
        else if (R === '--') res = '-';
        out.push({ opp, color, res });
        return;
      }
      const by = (rd.byes || []).find(x => x.p === p.id);
      if (by) {
        if (by.type === 'bye') out.push({ opp: 0, color: '-', res: 'U' });
        else if (by.type === 'half') out.push({ opp: 0, color: '-', res: 'H' });
        else out.push({ opp: 0, color: '-', res: 'Z' });
        return;
      }
      out.push({ opp: 0, color: '-', res: 'Z' });   // kaydı olmayan tur (geç katılan / çekilen)
    });
    return out;
  }

  /** cat: başlatılmış kategori; info: turnuva bilgileri (name, place, date, dateEnd, arbiter, deputy, tempo, federation); o.rows: hazır sıralama (yoksa hesaplanır) */
  function build(cat, info, o) {
    o = o || {}; info = info || {};
    if (!cat.started || !cat.players.length) throw new Error('Önce kategoriyi başlatın (sporcular ve eşleşmeler olmalı).');
    const players = cat.players.slice().sort((a, b) => a.no - b.no);
    const noOf = new Map(players.map(p => [p.id, p.no]));
    const sys = sysOf(cat), R = cat.rounds.length;
    const order = (cat.settings && (sys === 'berger' ? cat.settings.tbBerger : cat.settings.tbSwiss)) || E.DEFAULT_TB[sys === 'berger' ? 'berger' : 'swiss'];
    const rows = o.rows || E.computeStandings({ players: cat.players, rounds: cat.rounds, settings: cat.settings, system: cat.system }, { order, isBerger: sys === 'berger' });
    const byId = new Map(rows.map(r => [r.p.id, r]));
    const L = [];
    const rated = players.filter(p => (+p.elo || 0) > 0).length;
    L.push('012 ' + String((info.name || '') + (cat.name ? ' - ' + cat.name : '')).trim());
    L.push('022 ' + (info.place || ''));
    L.push('032 ' + (info.federation || 'TUR'));
    L.push('042 ' + slash(info.date));
    L.push('052 ' + slash(info.dateEnd || info.date));
    L.push('062 ' + players.length);
    L.push('072 ' + rated);
    L.push('082 0');
    L.push('092 Individual: ' + (sys === 'berger' ? 'Round-Robin' : 'Swiss-System'));
    L.push('102 ' + (info.arbiter || ''));
    L.push('112 ' + (info.deputy || ''));
    L.push('122 ' + (info.tempo || ''));
    const sch = (cat.schedule && cat.schedule.rounds) || [];
    L.push('132' + padR('', 88) + Array.from({ length: R }, (_, i) => padR(slash(sch[i] && sch[i].d).slice(2), 10)).join('').replace(/\s+$/, ''));
    L.push('XXR ' + (sys === 'berger' ? R : (+cat.settings.rounds || R)));
    L.push('XXC ' + (cat.settings && cat.settings.initialWhite === false ? 'black1' : 'white1'));
    L.push('BBW ' + ((cat.settings && cat.settings.byePoints != null ? +cat.settings.byePoints : 1).toFixed(1)));
    players.forEach(p => {
      const row = byId.get(p.id), codes = roundCodes(cat, p, noOf);
      const nm = ((p.surname || '') + (p.firstname ? ', ' + p.firstname : '')).trim();
      const fid = String(p.fideNo || '').replace(/\D/g, '');
      let s;
      s = '001 ' + padL(p.no, 4) + ' ' + (p.female ? 'w' : 'm') + padR(p.title, 3) + ' ' + padR(nm, 33) + ' ' + padL((+p.elo || ''), 4) + ' ' + padR(p.fed || '', 3) + ' ' + padL(fid, 11) + ' ' + padR(slash(p.birthDate), 10) + ' ' +
        padL((row ? row.pts : 0).toFixed(1), 4) + ' ' + padL(row ? row.rank : '', 4) + '  ';
      codes.forEach(c => { s += (c.opp ? padL(c.opp, 4) : '0000') + ' ' + c.color + ' ' + c.res + '  '; });
      L.push(s);   // sabit genişlik: 91 + 10·tur karakter
    });
    return L.join(CRLF) + CRLF;
  }
  const api = { build, roundCodes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TrfOut = api;
})(typeof window !== 'undefined' ? window : this);
