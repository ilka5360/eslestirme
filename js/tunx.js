/* Swiss-Manager (.TUNx) dosya okuyucu + Eşlendir kategorisine dönüştürücü. Saf mantık (UMD, tarayıcı/node).
 * Biçim (tersine mühendislik): 4 baytlık bölüm etiketleri (xx FF 89 44). Sporcular a5, eşleşmeler b3 (21 bayt/kayıt: beyaz, siyah, sonuç),
 * başlık dizgeleri 93, tur saatleri a3. Metinler: uzunluk (u16) + UTF-16LE. */
(function (root) {
  'use strict';
  const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+', 6: '--' };
  const NAME_RE = /^[A-ZÇĞİÖŞÜ .'\-a-zçğıöşü]+( \(\d{1,4}\))?$/;   // SM ayırt etmek için soyadına “ (2019)” gibi ek yazabilir
  const TC_RE_LEN = 11;

  function parse(buf) {
    const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    const u16 = (p) => { if (p + 2 > d.length) throw new RangeError('eof'); return dv.getUint16(p, true); };
    const rs = (p) => {
      const n = u16(p); if (p + 2 + 2 * n > d.length) throw new RangeError('eof');
      let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(p + 2 + 2 * i, true));
      return [s, p + 2 + 2 * n];
    };
    const markers = [];
    for (let i = 0; i + 4 <= d.length; i++) if (d[i + 1] === 0xff && d[i + 2] === 0x89 && d[i + 3] === 0x44) markers.push({ at: i, tag: d[i] });
    const sec = (tag) => { const i = markers.findIndex(m => m.tag === tag); return i < 0 ? null : { a: markers[i].at + 4, b: i + 1 < markers.length ? markers[i + 1].at : d.length }; };
    const s93 = sec(0x93), sA5 = sec(0xa5), sB3 = sec(0xb3), sA3 = sec(0xa3);
    if (!s93 || !sA5 || !sB3) throw new Error('Bu dosya Swiss-Manager (.TUNx) turnuva dosyası gibi görünmüyor.');

    /* TC: (00 00)* 0B 00 + 11 UTF-16 rakam */
    function tcAt(q) {
      let k = q; while (k + 1 < d.length && d[k] === 0 && d[k + 1] === 0 && k - q < 38) k += 2;
      if (d[k] !== 0x0b || d[k + 1] !== 0) return null;
      let s = ''; for (let i = 0; i < TC_RE_LEN; i++) { const c = u16(k + 2 + 2 * i); if (c < 48 || c > 57) return null; s += String.fromCharCode(c); }
      return { tc: s, end: k + 2 + 2 * TC_RE_LEN };
    }
    function rec(p) {
      try {
        let [sur, q] = rs(p); let fn; [fn, q] = rs(q);
        const ex = []; let t;
        for (let i = 0; i < 3; i++) { [t, q] = rs(q); ex.push(t); }
        [t, q] = rs(q);   /* TC: boş ya da 11 rakam */
        if (t !== '' && !/^\d{11}$/.test(t)) return null;
        return { sur, fn, ex, tc: t, q };
      } catch (e) { /* geçersiz */ }
      return null;
    }
    const players = []; let p = sA5.a;
    for (;;) {
      const r = rec(p); if (!r) break;
      /* TC'den sonra 3 sıfır sözcük, sonra kulüp dizgesi (boş olabilir: tek 0 sözcük). Tüm sıfırları atlamak boş kulüpte kaydı kaydırır. */
      let q2 = r.q + 6;
      let club, q3, fed = ''; try { [club, q3] = rs(q2); [fed, q3] = rs(q3); } catch (e) { break; }
      if (q3 + 70 > d.length) break;
      const bd = dv.getUint32(q3 + 52, true), by = Math.floor(bd / 10000), bm = Math.floor(bd / 100) % 100, bdd = bd % 100;
      players.push({ surname: r.sur, firstname: r.fn, tc: r.tc, club, fed, elo: dv.getUint16(q3 + 46, true), rating: dv.getUint16(q3 + 48, true),
        female: d[q3 + 44] === 1, fideNo: dv.getUint32(q3 + 62, true) || '',
        birthDate: by > 1900 && by < 2100 && bm >= 1 && bm <= 12 && bdd >= 1 && bdd <= 31 ? by + '-' + String(bm).padStart(2, '0') + '-' + String(bdd).padStart(2, '0') : '' });
      let nxt = null;
      for (let k = q3 + 60; k < q3 + 500 && k + 4 < sA5.b; k += 2) {
        const c = rec(k);
        if (c) { const s1 = c.sur; if (s1.length >= 1 && s1.length <= 30 && NAME_RE.test(s1)) { nxt = k; break; } }
      }
      if (nxt == null) break;
      p = nxt;
    }
    if (!players.length) throw new Error('Dosyada sporcu bulunamadı.');

    /* eşleşmeler */
    const recs = []; for (let o = sB3.a; o + 21 <= sB3.b; o += 21) recs.push([dv.getUint16(o, true), dv.getUint16(o + 2, true), dv.getUint16(o + 4, true)]);
    const rounds = []; let cur = [], seen = new Set();
    recs.forEach(([w, b, x]) => {
      const ids = [w]; if (b < 1000) ids.push(b);
      if (ids.some(i => seen.has(i))) { rounds.push(cur); cur = []; seen = new Set(); }
      cur.push([w, b, x]); ids.forEach(i => seen.add(i));
    });
    if (cur.length) rounds.push(cur);

    /* başlık dizgeleri (sıra: ad, [kategori], hakem…, dosya adı, yaş grubu, tempo, …) */
    function strs(a, b) {
      const out = []; let q = a;
      while (q + 2 < b) {
        const n = u16(q);
        if (n >= 1 && n <= 120 && q + 2 + 2 * n <= b) {
          let s = '', ok = true, alnum = false;
          for (let i = 0; i < n; i++) { const c = dv.getUint16(q + 2 + 2 * i, true); if (c < 32 || (c > 0x17f && c !== 0x20ac) || (c >= 0x7f && c < 0xa0)) { ok = false; break; } s += String.fromCharCode(c); if (/[0-9A-Za-zÀ-ž]/.test(String.fromCharCode(c))) alnum = true; }
          if (ok && alnum) { out.push(s); q += 2 + 2 * n; continue; }
        }
        q++;
      }
      return out;
    }
    const hs = strs(s93.a + 100, s93.b);
    const fi = hs.findIndex(s => /\.tunx$/i.test(s));
    const meta = { name: hs[0] || '', strings: hs, file: fi >= 0 ? hs[fi] : '', ageGroup: fi >= 0 ? hs[fi + 1] || '' : '', tempo: fi >= 0 ? hs[fi + 2] || '' : '' };
    /* Başlık alanları (dışa aktarmadaki sıra): ad, kategori, başhakem, düzenleyen, yer, hakemler, … dosya adı, yaş, tempo, …, federasyon, yardımcı, e-posta, web */
    const pre = hs.slice(2, fi >= 0 ? fi : 2), post = fi >= 0 ? hs.slice(fi + 3) : [];
    const dstr = (v) => { const y = Math.floor(v / 10000), m = Math.floor(v / 100) % 100, dd = v % 100; return y > 2000 && y < 2100 && m >= 1 && m <= 12 && dd >= 1 && dd <= 31 ? y + '-' + String(m).padStart(2, '0') + '-' + String(dd).padStart(2, '0') : ''; };
    const s95 = sec(0x95), u32 = (o) => (o >= 0 && o + 4 <= d.length ? dv.getUint32(o, true) : 0);
    meta.date = dstr(s95 ? u32(s95.a + 71) : 0) || dstr(u32(s93.a + 24)); meta.dateEnd = dstr(s95 ? u32(s95.a + 75) : 0) || meta.date;   // oynanan tur günleri; yoksa başlık tarihi
    if (pre.length >= 4) { meta.arbiter = pre[0]; meta.organizer = pre[1]; meta.place = pre[2]; meta.referees = pre[3]; }
    meta.federation = post.find(x => /^[A-Z]{3}$/.test(x)) || '';
    meta.email = post.find(x => /@/.test(x)) || '';
    meta.web = post.find(x => !/@/.test(x) && /^[\w.\-\/:]+\.[a-z]{2,}/i.test(x)) || '';
    meta.deputy = post.find(x => x !== meta.federation && x !== meta.email && x !== meta.web) || '';
    /* 95[27..]: Swiss-Manager eşitlik bozma listesi (u16 adet + u16 SM numaraları, örn. 81,84,85,77,68) */
    meta.tb = [];
    if (s95 && s95.a + 29 <= s95.b) { const n = dv.getUint16(s95.a + 27, true); if (n <= 12) for (let k = 0; k < n; k++) meta.tb.push(dv.getUint16(s95.a + 29 + 2 * k, true)); }
    const times = sA3 ? strs(sA3.a, sA3.b).filter(s => /^\d{1,2}:\d{2}$/.test(s)) : [];
    return { meta, players, rounds, times };
  }

  /** Okunan dosyayı bir kategoriye çevirir (eşleşmeler ve sonuçlar dahil). M: model.js.
   *  Dönüş: { cat, info } — cat başlatılmış, turlar SM'deki gibi yerleştirilmiş kategori. */
  function toCategory(M, px, o) {
    o = o || {};
    const name = o.catName || px.meta.ageGroup || 'SM Kategorisi';
    const c = M.newCategory(name);
    M.addPlayers(c, px.players.map(x => ({ surname: x.surname, firstname: x.firstname, elo: x.elo, rating: x.rating, club: x.club, tc: x.tc, fed: x.fed, fideNo: x.fideNo ? String(x.fideNo) : '', birthDate: x.birthDate, birthYear: x.birthDate ? +x.birthDate.slice(0, 4) : '', female: x.female ? true : null })));
    const n = px.players.length;
    const idx = new Map(px.players.map((x, i) => [x.surname + ' ' + x.firstname, i + 1]));
    const r1 = (px.rounds[0] || []).find(g => g[0] === 1 || g[1] === 1);
    if (r1) c.settings.initialWhite = r1[0] === 1;
    const total = px.rounds.length || 1;
    const berger = !!o.berger || (n <= 8 && px.rounds.length >= n - 1);
    if (berger) {
      M.setSystem(c, 'berger');
    } else { M.setSystem(c, 'swiss'); M.setRounds(c, total); }
    M.startCategory(c);
    /* SM'deki başlangıç sıra numaraları kesin: kişiyi (soyad+ad) numarasına yerleştir */
    const seenNo = new Set();
    c.players.forEach(p => { const k = idx.get(p.surname + ' ' + p.firstname); if (k && !seenNo.has(k)) { p.no = k; seenNo.add(k); } });
    const byNo = new Map(c.players.map(p => [p.no, p.id]));
    if (berger) c.bergerDrawn = true;
    const warnings = [];
    /* Dosyadaki eşitlik bozma sırası (SM numaraları → Eşlendir anahtarları); tanınmayan numara atlanır, liste boşsa varsayılan kalır */
    if (M.tbKeysFromSm && px.meta.tb && px.meta.tb.length) { const ks = M.tbKeysFromSm(px.meta.tb); if (ks.length) c.settings[berger ? 'tbBerger' : 'tbSwiss'] = ks; }
    c.rounds = px.rounds.map((r, ri) => {
      const pairings = [], byes = [];
      r.forEach(([w, b, x]) => {
        /* SM dosyasında silinmiş/olmayan sporcu numarasına referans olabilir: o kayıt atlanır, eşi sıfır puanlı bye'a döner */
        if (!byNo.get(w)) { warnings.push('Tur ' + (ri + 1) + ': dosyada olmayan sporcu no ' + w + ' atlandı'); if (b < 65534 && byNo.get(b)) byes.push({ p: byNo.get(b), type: 'zero' }); return; }
        if (b === 65535) byes.push({ p: byNo.get(w), type: 'bye' });
        else if (b === 65534) byes.push({ p: byNo.get(w), type: 'zero' });
        else if (!byNo.get(b)) { warnings.push('Tur ' + (ri + 1) + ': dosyada olmayan sporcu no ' + b + ' atlandı'); byes.push({ p: byNo.get(w), type: 'zero' }); }
        else pairings.push({ board: pairings.length + 1, w: byNo.get(w), b: byNo.get(b), result: RES[x] || null });
      });
      return { pairings, byes, notes: [] };
    });
    const mt = px.meta, info = { name: mt.name, tempo: mt.tempo };
    ['date', 'dateEnd', 'place', 'organizer', 'arbiter', 'deputy', 'referees', 'email', 'web', 'federation'].forEach(k => { if (mt[k]) info[k] = mt[k]; });
    return { cat: c, info, warnings };
  }

  const api = { parse, toCategory, RES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TunX = api;
})(typeof window !== 'undefined' ? window : this);
