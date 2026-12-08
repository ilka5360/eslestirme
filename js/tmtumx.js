/* Swiss-Manager takım turnuvası paketi (.TUMX/.TUMx) okuyucu — saf mantık (UMD). Çıktı: {teams:[{name,group,players:[...]}], rounds:[...], groups:[...]}.
 * Biçim: bölüm etiketi `xx FF 89 44`; metin = u16 uzunluk + UTF-16LE. 0xa5 sporcular, 0xb5 takımlar, 0xc3 takım eşleşmeleri, 0xb3 masa sonuçları.
 * Çözülen alanlar: ad, soyad, TC, kulüp, grup, UKD (+44 u16), doğum tarihi (+48 int32 YYYYMMDD). Bilinmeyen alanlar okunmaz. */
(function (root) {
  'use strict';
  const u16 = (d, p) => d[p] | (d[p + 1] << 8), i32 = (d, p) => (d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24)) | 0;
  const dec = new TextDecoder('utf-16le');
  function rs(d, p) { if (p + 2 > d.length) throw new Error('bitti'); const n = u16(d, p), e = p + 2 + 2 * n; if (e > d.length) throw new Error('bitti'); return [dec.decode(d.subarray(p + 2, e)), e]; }
  function sections(d) {
    const ms = []; for (let i = 0; i + 3 < d.length; i++) if (d[i + 1] === 0xff && d[i + 2] === 0x89 && d[i + 3] === 0x44) ms.push(i);
    const S = {}; ms.forEach((i, j) => { S[d[i]] = [i + 4, j + 1 < ms.length ? ms[j + 1] : d.length]; }); return S;
  }
  const iso = (n) => { const y = Math.floor(n / 10000), m = Math.floor(n / 100) % 100, g = n % 100; return y > 1900 && m >= 1 && m <= 12 && g >= 1 && g <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}` : ''; };

  function parse(buf) {
    const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf), S = sections(d);
    if (!S[0xa5]) throw new Error('Bu dosya bir Swiss-Manager takım turnuvası paketi (.TUMX) gibi görünmüyor.');
    // sporcular
    const players = [], groups = new Set(); let p = S[0xa5][0];
    while (p < S[0xa5][1] - 20) {
      let sur, fn, q, tc, club, grp;
      try { [sur, q] = rs(d, p); [fn, q] = rs(d, q); for (let i = 0; i < 3; i++) q = rs(d, q)[1]; [tc, q] = rs(d, q); q += 6; [club, q] = rs(d, q); q = rs(d, q)[1]; q = rs(d, q)[1]; [grp, q] = rs(d, q); } catch (e) { break; }
      if (q + 144 > d.length) break;
      players.push({ name: (sur.replace(/ /g, ' ').trim() + ' ' + fn.trim()).trim(), tc: tc.trim(), club: club.trim(), group: grp.trim(), ukd: u16(d, q + 44), elo: 0, birth: iso(i32(d, q + 48)), female: /KIZ/i.test(grp) });
      groups.add(grp.trim()); p = q + 144;
    }
    // takımlar: ad, ad (tekrar), ... grup metni; ardından sabit blok
    const teams = []; p = S[0xb5] ? S[0xb5][0] : 0;
    while (S[0xb5] && p < S[0xb5][1] - 4) {
      let name, q; try { [name, q] = rs(d, p); } catch (e) { break; }
      let o = q, g = null, q2 = q;
      for (; o < S[0xb5][1] - 2 && o < q + 400; o += 2) { try { const [s, e] = rs(d, o); if (groups.has(s.trim()) && s.trim()) { g = s.trim(); q2 = e; break; } } catch (e) { /* devam */ } }
      if (!g) break;
      teams.push({ name: name.trim(), group: g, players: [] }); p = q2 + 96;
    }
    // b5'te okunamayan takımlar (uzun ad / farklı yerleşim): oyuncuların kulüp adından tamamla
    const lc = (x) => x.toLocaleLowerCase('tr');
    players.forEach(pl => { if (pl.club && !teams.some(t => lc(t.name) === lc(pl.club) || lc(t.name).startsWith(lc(pl.club)))) teams.push({ name: pl.club, group: pl.group, players: [] }); });
    if (!teams.length) throw new Error('Takım listesi okunamadı.');
    // sporcu → takım
    const byClub = new Map(); teams.forEach((t, i) => { const k = t.name.toLocaleLowerCase('tr'); if (!byClub.has(k)) byClub.set(k, []); byClub.get(k).push(i); });
    const teamOf = new Array(players.length).fill(-1), amb = [];
    players.forEach((pl, i) => { const c = byClub.get(pl.club.toLocaleLowerCase('tr')); if (c && c.length === 1) teamOf[i] = c[0]; else if (c) amb.push(i); else { const c2 = teams.map((t, j) => [t, j]).filter(([t]) => t.name.toLocaleLowerCase('tr').startsWith(pl.club.toLocaleLowerCase('tr'))); if (c2.length === 1) teamOf[i] = c2[0][1]; else amb.push(i); } });
    // çözülemeyenler: masa sonuçlarındaki konumdan (1. ve 3. masada beyaz = c3'teki beyaz takım)
    const rounds = [];
    if (S[0xc3] && S[0xb3]) {
      const a = S[0xc3][0], nm = Math.floor((S[0xc3][1] - a) / 15), b = S[0xb3][0]; let bi = 0, rd = [], seen = new Set();
      for (let m = 0; m < nm; m++) {
        const w = u16(d, a + m * 15), k = u16(d, a + m * 15 + 2); if (k >= 60000) { rd.push({ w, b: 0, bye: k === 65535 }); continue; }
        for (let j = 0; j < 4; j++) { const o = b + (bi + j) * 21; if (o + 6 > S[0xb3][1]) break; const wp = u16(d, o) - 1, bp = u16(d, o + 2) - 1, tw = j % 2 ? k : w, tb = j % 2 ? w : k;
          if (teamOf[wp] === -1 && wp >= 0 && wp < players.length) teamOf[wp] = tw - 1; if (teamOf[bp] === -1 && bp >= 0 && bp < players.length) teamOf[bp] = tb - 1; }
        bi += 4; rd.push({ w, b: k });
      }
      rounds.push(rd);
    }
    // hâlâ çözülemeyen: kulüp aynı olan takımlar arasında sıraya göre dağıt
    let left = amb.filter(i => teamOf[i] === -1);
    if (left.length) { const cl = {}; left.forEach(i => { (cl[players[i].club] = cl[players[i].club] || []).push(i); });
      Object.values(cl).forEach(arr => { const k0 = players[arr[0]].club.toLocaleLowerCase('tr'), c = teams.map((t, j) => j).filter(j => teams[j].name.toLocaleLowerCase('tr').startsWith(k0)); if (!c.length) return; const sz = Math.ceil(arr.length / c.length); arr.forEach((i, n) => { teamOf[i] = c[Math.min(c.length - 1, Math.floor(n / sz))]; }); }); }
    players.forEach((pl, i) => { if (teamOf[i] >= 0 && teams[teamOf[i]]) teams[teamOf[i]].players.push(pl); });
    return { teams, groups: Array.from(groups), players: players.length, unassigned: teamOf.filter(x => x < 0).length };
  }
  const api = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TeamTumx = api;
})(typeof self !== 'undefined' ? self : this);
