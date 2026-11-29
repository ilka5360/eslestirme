/* UKD/ELO: TSF ulusal liste Excel'i ile toplu eşleştirme (ağ çağrısı YOK). Saf mantık (UMD). */
(function (root) {
  'use strict';
  const I = root.Importer || require('./importer.js');
  const M = root.Model || require('./model.js');
  const { fold } = I;

  const tokens = (ad, soyad) => (String(ad || '') + ' ' + String(soyad || '')).split(/\s+/).map(fold).filter(Boolean).sort().join('|');

  /** Liste Excel'i (nat ornek.xlsx: ID_No, FirstName, Name, Birthday, Rtg_Nat, ClubName, Federation; opsiyonel FIDE-No/ELO). */
  function readNatList(X, wb, o) {
    o = o || {};
    const maxYear = new Date().getFullYear();
    for (const sn of wb.SheetNames) {
      const rows = I.sheetRows(X, wb.Sheets[sn]);
      const h = I.detectHeader(rows, I.NAT_ALIAS, 3);
      if (!h) continue;
      const m = h.map;
      if (!(m.isim != null || (m.firstname != null && m.surname != null))) continue;
      if (m.ukd == null && m.elo == null) continue;
      const list = []; const warns = [];
      for (let i = h.row + 1; i < rows.length; i++) {
        const r = rows[i]; const g = (k) => (m[k] != null ? r[m[k]] : '');
        if (!r.some(c => String(c == null ? '' : c).trim() !== '')) continue;
        let ad = I.up(g('firstname')), soyad = I.up(g('surname'));
        if (m.isim != null && !(ad && soyad)) { const s = I.splitName(I.txt(g('isim'))); ad = I.up(s.firstname); soyad = I.up(s.surname); }
        if (!ad && !soyad) continue;
        const dt = I.parseDate(g('dogum'), maxYear);
        const w = [];
        const ukd = I.parseRating(g('ukd'), 'UKD', i + 1, w), elo = I.parseRating(g('elo'), 'ELO', i + 1, w);
        let fideNo = I.digits(g('fideno')); if (/^0+$/.test(fideNo)) fideNo = '';
        list.push({ firstname: ad, surname: soyad, tc: I.digits(g('id')), birthDate: dt.birthDate, birthYear: dt.birthYear, ukd, elo, fideNo, il: I.up(g('kulup')), fed: I.up(g('fed')), row: i + 1 });
      }
      if (!list.length) continue;
      return { sheet: sn, list, hasUkd: m.ukd != null, hasElo: m.elo != null, hasFide: m.fideno != null, hasTC: m.id != null, errors: [] };
    }
    return { list: [], errors: ['Listede tanınan sütunlar bulunamadı. Gerekli: ad+soyad (FirstName, Name) ve Rtg_Nat (UKD) veya ELO sütunu.'] };
  }

  function buildIndex(list) {
    const ix = { tc: new Map(), fide: new Map(), full: new Map(), tokYear: new Map(), tok: new Map() };
    const put = (map, k, e) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(e); };
    for (const e of list) {
      if (e.tc.length === 11) put(ix.tc, e.tc, e);
      put(ix.fide, e.fideNo, e);
      if (e.birthDate) put(ix.full, fold(e.firstname) + '|' + fold(e.surname) + '|' + e.birthDate, e);
      const t = tokens(e.firstname, e.surname);
      if (e.birthYear) put(ix.tokYear, t + '#' + e.birthYear, e);
      put(ix.tok, t, e);
    }
    return ix;
  }

  /** Turnuvadaki kategorilerden (benzersiz kişi: kisiId) liste ile eşleştirir. */
  function matchPlayers(cats, nat) {
    const ix = buildIndex(nat.list);
    const people = new Map();
    for (const c of cats) for (const p of c.players) {
      if (!people.has(p.kisiId)) people.set(p.kisiId, { p, cats: [] });
      people.get(p.kisiId).cats.push(c.name);
    }
    const rows = [];
    for (const [kisiId, { p, cats: cn }] of people) {
      let type = 'yok', cand = [];
      const one = (arr, t) => { if (arr && arr.length === 1) { cand = arr; type = t; return true; } if (arr && arr.length > 1) { cand = arr; type = 'belirsiz'; return true; } return false; };
      (p.tc.length === 11 && one(ix.tc.get(p.tc), 'kesin-tc')) ||
        (p.fideNo && nat.hasFide && one(ix.fide.get(p.fideNo), 'kesin-fide')) ||
        (p.birthDate && one(ix.full.get(fold(p.firstname) + '|' + fold(p.surname) + '|' + p.birthDate), 'kesin-ad')) ||
        (p.birthYear && one(ix.tokYear.get(tokens(p.firstname, p.surname) + '#' + p.birthYear), 'olasi')) ||
        one(ix.tok.get(tokens(p.firstname, p.surname)), 'zayif');
      const row = { kisiId, p, cats: cn, type, cand, match: type !== 'belirsiz' && cand.length === 1 ? cand[0] : null, oldUkd: p.rating, oldElo: p.elo, newUkd: null, newElo: null, note: '', apply: false };
      if (row.match) proposals(row, nat);
      rows.push(row);
    }
    return rows;
  }
  function proposals(row, nat) {
    const e = row.match;
    if (nat.hasUkd) {
      if (e.ukd > 0 && e.ukd !== row.oldUkd) row.newUkd = e.ukd;
      else if (e.ukd === 0 && row.oldUkd > 0) row.note = 'listede 0, mevcut korunur';
    }
    if (nat.hasElo && e.elo > 0 && e.elo !== row.oldElo) row.newElo = e.elo;
    row.apply = row.type.startsWith('kesin') && (row.newUkd != null || row.newElo != null);
  }
  const level = (t) => (t.startsWith('kesin') ? 'kesin' : t);
  function chooseCandidate(row, idx, nat) { row.match = row.cand[idx]; row.type = 'olasi'; row.newUkd = row.newElo = null; proposals(row, nat); row.apply = false; }

  /** Uygula: yalnız eşleştirmesi başlamamış kategorilerde. */
  function applyMatches(cats, rows, o) {
    o = o || {};
    const sel = new Map(rows.filter(r => r.apply && r.match).map(r => [r.kisiId, r]));
    const batch = o.batch || M.uid(), at = o.now || Date.now();
    let updated = 0; const blocked = new Set();
    for (const c of cats) {
      if (c.rounds.length) { if (c.players.some(p => sel.has(p.kisiId))) blocked.add(c.name); continue; }
      let ch = false;
      for (const p of c.players) {
        const r = sel.get(p.kisiId); if (!r) continue;
        const oU = p.rating, oE = p.elo;
        if (r.newUkd != null) p.rating = r.newUkd;
        if (r.newElo != null) p.elo = r.newElo;
        if (o.saveTC && !p.tc && r.match.tc.length === 11) p.tc = r.match.tc;
        if (o.saveFide && !p.fideNo && r.match.fideNo) p.fideNo = r.match.fideNo;
        p.ratingLog.push({ at, ukd: [oU, p.rating], elo: [oE, p.elo], src: o.src || 'liste', batch });
        if (p.ratingLog.length > 50) p.ratingLog.shift();
        updated++; ch = true;
      }
      if (ch) M.renumber(c);
    }
    return { updated, blocked: [...blocked], batch };
  }
  function undoBatch(cats, batch) {
    let n = 0;
    for (const c of cats) {
      if (c.rounds.length) continue;
      let ch = false;
      for (const p of c.players) {
        const l = p.ratingLog[p.ratingLog.length - 1];
        if (l && l.batch === batch) { p.rating = l.ukd[0]; p.elo = l.elo[0]; p.ratingLog.pop(); n++; ch = true; }
      }
      if (ch) M.renumber(c);
    }
    return n;
  }
  /** Bağlantı şablonu: yalnız https; {firstname} {surname} {fideNo} {tc}(izinli ise); eski {ad} {soyad} da çalışır. */
  function linkFrom(tpl, p, allowTC) {
    if (!tpl || !/^https:\/\//i.test(tpl)) return '';
    if (/\{fideNo\}/.test(tpl) && !p.fideNo) return '';
    if (/\{tc\}/.test(tpl) && (!allowTC || !p.tc)) return '';
    const u = tpl.replace(/\{(firstname|surname|ad|soyad|fideNo|tc)\}/g, (_, k) => encodeURIComponent(p[k === 'ad' ? 'firstname' : k === 'soyad' ? 'surname' : k] || ''));
    return /^https:\/\//i.test(u) ? u : '';
  }


  /* ---------------- FIDE aylık Elo listesi (standard_rating_list.zip / .txt) ----------------
   * Ağ çağrısı yok: kullanıcı FIDE'den indirdiği zip'i (veya içindeki .txt'yi) seçer; dosya akış (stream) olarak
   * satır satır okunur, yalnız TUR federasyonlu sporcular ve istenen FIDE No'lar bellekte tutulur. */
  function fideCols(h) {
    const at = (k, from) => h.indexOf(k, from || 0);
    const foa = at('FOA'); const m = /FOA\s+(\S+)/.exec(h);
    if (!/^ID/.test(h) || at('Fed') < 0 || foa < 0 || !m) return null;
    const rating = at(m[1], foa + 3), gms = at('Gms', rating);
    return { month: m[1], name: at('Name'), fed: at('Fed'), tit: at('Tit'), rating, gms: gms > rating ? gms : rating + 5, born: at('B-day') };
  }
  function parseFideLine(line, c) {
    const id = line.slice(0, c.name).trim(); if (!/^\d+$/.test(id)) return null;
    const r = parseInt(line.slice(c.rating, c.gms).trim(), 10);
    return { id, name: line.slice(c.name, c.fed).trim(), fed: line.slice(c.fed, c.fed + 3).trim(), title: line.slice(c.tit, c.tit + 4).trim(), rating: r > 0 ? r : 0, born: parseInt(line.slice(c.born, c.born + 4), 10) || 0 };
  }
  /** textStream: ReadableStream<string>. opts: {fed:'TUR', wanted:Set<string>}. */
  async function readFideText(textStream, opts) {
    opts = opts || {}; const fed = opts.fed || 'TUR', wanted = opts.wanted || new Set();
    const list = new Map(); let cols = null, rest = '', total = 0, month = '';
    const take = (line) => {
      if (!cols) { cols = fideCols(line); if (!cols) throw new Error('Bu dosya FIDE standart Elo listesi (TXT) gibi görünmüyor.'); month = cols.month; return; }
      if (!line) return; total++;
      const fd = line.slice(cols.fed, cols.fed + 3);
      const id = line.slice(0, cols.name).trim();
      if (fd !== fed && !wanted.has(id)) return;
      const e = parseFideLine(line, cols); if (e) list.set(e.id, e);
    };
    const rd = textStream.getReader();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      rest += value; let i;
      let from = 0;
      while ((i = rest.indexOf('\n', from)) >= 0) { take(rest.slice(from, i).replace(/\r$/, '')); from = i + 1; }
      rest = rest.slice(from);
    }
    if (rest) take(rest.replace(/\r$/, ''));
    if (!cols) throw new Error('Dosya boş.');
    return { month, list, total };
  }
  /** Zip içindeki ilk .txt dosyanın açılmış baytlarını ReadableStream olarak döner (deflate/stored). */
  async function zipTextStream(blob) {
    const tail = new DataView(await blob.slice(Math.max(0, blob.size - 70000)).arrayBuffer());
    let e = -1; for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Geçerli bir zip dosyası değil.');
    const n = tail.getUint16(e + 10, true), cdOff = tail.getUint32(e + 16, true), cdLen = tail.getUint32(e + 12, true);
    const cd = new DataView(await blob.slice(cdOff, cdOff + cdLen).arrayBuffer()); let p = 0, pick = null;
    for (let k = 0; k < n && p + 46 <= cd.byteLength; k++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
      const name = new TextDecoder().decode(new Uint8Array(cd.buffer, p + 46, nl));
      const ent = { name, method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), off: cd.getUint32(p + 42, true) };
      if (/\.txt$/i.test(name)) { pick = ent; break; } p += 46 + nl + xl + cl;
    }
    if (!pick) throw new Error('Zip içinde .txt dosyası bulunamadı (XML değil, TXT listesini indirin).');
    const lh = new DataView(await blob.slice(pick.off, pick.off + 30).arrayBuffer());
    const st = pick.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const raw = blob.slice(st, st + pick.csize).stream();
    if (pick.method === 0) return raw;
    if (pick.method !== 8) throw new Error('Desteklenmeyen zip sıkıştırması.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Tarayıcınız zip açmayı desteklemiyor; zip’i açıp içindeki .txt dosyasını seçin.');
    return raw.pipeThrough(new DecompressionStream('deflate-raw'));
  }
  async function readFideFile(file, opts) {
    const isZip = /\.zip$/i.test(file.name || '');
    const bytes = isZip ? await zipTextStream(file) : file.stream();
    return readFideText(bytes.pipeThrough(new TextDecoderStream('utf-8')), opts);
  }
  /** Turnuvadaki benzersiz sporcular için FIDE No ile güncel Elo önerisi. */
  function fideRows(cats, fide) {
    const people = new Map();
    for (const c of cats) for (const p of c.players) { if (!people.has(p.kisiId)) people.set(p.kisiId, { p, cats: [] }); people.get(p.kisiId).cats.push(c.name); }
    const rows = [];
    for (const [kisiId, { p, cats: cn }] of people) {
      const row = { kisiId, p, cats: cn, type: 'kesin-fide', cand: [], match: null, oldUkd: p.rating, oldElo: p.elo, newUkd: null, newElo: null, note: '', warn: '', status: '', apply: false };
      const id = String(p.fideNo || '').replace(/\D/g, '').replace(/^0+/, '');
      if (!id) row.status = 'fideno-yok';
      else { const e = fide.list.get(id);
        if (!e) row.status = 'listede-yok';
        else {
          row.fide = e; row.match = { tc: '', fideNo: id };
          const sur = fold(p.surname || '').split(/\s+/)[0], fn = fold(e.name);
          if (sur && fn.indexOf(sur) < 0) row.warn = 'ad uyuşmuyor: ' + e.name;
          if (e.rating > 0 && e.rating !== (p.elo || 0)) { row.newElo = e.rating; row.status = 'degisecek'; row.apply = !row.warn; }
          else if (e.rating === 0) row.status = (p.elo || 0) > 0 ? 'puansiz' : 'ayni';
          else row.status = 'ayni';
        } }
      rows.push(row);
    }
    return rows;
  }


  /* FIDE listesi güncellik: liste adı ayı (NOV26) takvim ayıyla aynıysa güncel; FIDE listeyi ayda bir yayınlar. */
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  function fideMonthOf(label) { const m = /^([A-Za-z]{3})(\d{2})$/.exec(label || ''); if (!m) return null; const i = MON.indexOf(m[1].toUpperCase()); return i < 0 ? null : { y: 2000 + (+m[2]), m: i }; }
  function fideStatus(f, now) { if (!f) return 'yok'; const x = fideMonthOf(f.month); const d = now || new Date(); return x && x.y === d.getFullYear() && x.m === d.getMonth() ? 'guncel' : 'eski'; }
  const FIDE_LS = 'eslestirme-fide-v1';
  function loadFide(ls) { try { const x = JSON.parse((ls || root.localStorage).getItem(FIDE_LS) || 'null'); if (!x || !Array.isArray(x.list)) return null; return { month: x.month, at: x.at, total: x.total, list: new Map(x.list.map(a => [a[0], { id: a[0], rating: a[1], name: a[2], fed: a[3], title: a[4], born: a[5] }])) }; } catch (e) { return null; } }
  function saveFide(f, ls) { try { (ls || root.localStorage).setItem(FIDE_LS, JSON.stringify({ month: f.month, at: f.at, total: f.total, list: [...f.list.values()].map(e => [e.id, e.rating, e.name, e.fed, e.title, e.born]) })); return true; } catch (e) { return false; } }

  const API = { fideMonthOf, fideStatus, loadFide, saveFide, fideCols, parseFideLine, readFideText, readFideFile, zipTextStream, fideRows, readNatList, matchPlayers, chooseCandidate, applyMatches, undoBatch, linkFrom, level, tokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RatingMatch = API;
})(typeof window !== 'undefined' ? window : globalThis);
