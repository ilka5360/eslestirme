/* Takım turnuvası yönergesi (okullar arası Küçükler-Yıldızlar biçimi) ayrıştırıcı — saf mantık (UMD).
 * Girdi: Yonerge.readFile çıktısı [{w,h,items:[{s,x,y,w}]}]. Çıktı: turnuva bilgileri, kategoriler (doğum aralığı), tur tablosu (8.2), liste kuralları, program. */
(function (root) {
  'use strict';
  const Y = (typeof module !== 'undefined' && module.exports) ? require('./yonerge.js') : root.Yonerge;
  const MONTHS = { ocak: 1, şubat: 2, mart: 3, nisan: 4, mayıs: 5, haziran: 6, temmuz: 7, ağustos: 8, eylül: 9, ekim: 10, kasım: 11, aralık: 12 };
  const tl = (s) => String(s).toLocaleLowerCase('tr'), tu = (s) => String(s).toLocaleUpperCase('tr');
  const p2 = (n) => String(n).padStart(2, '0'), iso = (d, m, y) => `${y}-${p2(m)}-${p2(d)}`;
  const cap = (w) => w.charAt(0).toLocaleUpperCase('tr') + w.slice(1).toLocaleLowerCase('tr');
  const title = (s) => String(s).trim().split(/\s+/).map(w => (/\d/.test(w) ? w : w.split('-').map(cap).join('-'))).join(' ');
  const dmy = (s) => { const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s || ''); return m ? iso(m[1], m[2], m[3]) : ''; };
  const hm = (h, m) => `${p2(+h)}:${p2(+m)}`;
  const TYPES = [[/ÇİFT\s+TUR\s+BERGER/i, 'cift-berger'], [/BERGER/i, 'berger'], [/İSVİÇRE|ISVICRE|SWISS/i, 'isvicre']];

  function parse(pages) {
    const res = { ok: false, info: {}, cats: [], sysTable: [], schedule: [], warnings: [], found: [] };
    if (!pages || !pages.length || !pages[0].items.length) { res.warnings.push('PDF’den metin okunamadı (taranmış/görüntü PDF olabilir).'); return res; }
    const lines = []; pages.forEach((pg, pi) => { const H = pg.h || 842; Y.rowsOf(pg.items).forEach(r => { if (r.y > H - 85 && pi > 0) return; lines.push({ t: r.text, y: r.y, p: pi, items: r.items }); }); });
    const txt = lines.map(l => l.t), flat = txt.join('\n'), flat1 = flat.replace(/\s+/g, ' ');

    /* ---- Üst tablo ---- */
    const g1 = txt.findIndex(l => /^1\.\s+GENEL/i.test(l)), top = txt.slice(0, g1 > 0 ? g1 : 14).filter((l, i) => !(lines[i].y > 775 && lines[i].p === 0));
    const topT = top.join('\n');
    const il = /İLİ\s+(\S+)\s+İLÇESİ\s+(\S+)/.exec(topT); if (il) { res.info.city = title(il[1]); res.info.district = title(il[2]); }
    const nameLines = []; for (const l of top) { if (/^İLİ\s/.test(l)) continue; if (/^YARIŞMA ADI$/.test(l)) continue; if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(l) || /BAŞLAMA/.test(l)) break; nameLines.push(l); }
    let nm = nameLines.join(' ').replace(/\s+/g, ' ').trim().replace(/\s*YÖNERGES[İI]\s*$/i, '');
    if (nm) { nm = title(nm).replace(/Yarışma$/, 'Yarışması'); res.info.name = nm; res.found.push('Turnuva adı'); const sm = /(\d{4})\s*[–-]\s*(\d{4})/.exec(nm); if (sm) res.info.season = +sm[1]; }
    const ds = top.filter(l => /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(l.trim())).map(dmy);
    if (ds.length) { res.info.date = ds[0]; res.info.dateEnd = ds[ds.length - 1]; res.found.push('Tarih'); }
    const yer = /YERİ\s+(.+)$/m.exec(topT); if (yer) { res.info.place = title(yer[1]); res.found.push('Yer'); }
    const sb = /SON\s+BAŞVURU\s+TARİHİ\s+(\d{1,2}\.\d{1,2}\.\d{4})\s*(\d{1,2}[.:]\d{2})?/.exec(topT); if (sb) { res.info.deadline = dmy(sb[1]) + (sb[2] ? ' ' + sb[2].replace('.', ':') : ''); res.found.push('Son başvuru'); }
    const dn = /DÜŞÜNME\s+SÜRESİ\s+(\d+)\s*Dakika\s*\+\s*Hamle\s+Başına\s*(\d+)\s*Saniye/i.exec(topT); if (dn) { res.info.tempo = `${dn[1]}+${dn[2]}`; res.found.push('Zaman kontrolü'); }
    const org = /ORGANİZASYON\s+(.+)$/m.exec(topT); if (org) { res.info.organizer = title(org[1]).replace(/\bGsim\b/g, 'GSİM').replace(/\bİl\b/g, 'İl'); res.found.push('Organizasyon'); }

    /* ---- Genel hükümler ---- */
    const dir = /Yarışma\s+Direktörü\s*:\s*(.+?)\s+İletişim\s+Numarası\s*:\s*(\d{4}\s*\d{7}|\d{4}\s*\d{3}\s*\d{2}\s*\d{2}|\d{10,11})/i.exec(flat1); if (dir) { res.info.director = dir[1].trim(); res.info.directorTel = dir[2].trim(); res.found.push('Yarışma direktörü'); }
    const fm = /hükmen\s+yenik\s+sayılma\s+süresi\s*(\d+)/i.exec(flat1); if (fm) { res.info.forfeitMin = +fm[1]; res.found.push('Hükmen süresi'); }
    const lm = /çıkış\s+listeleri[^.]{0,80}?(\d+)\s*\(/i.exec(flat1); if (lm) { res.info.lineupMin = +lm[1]; res.found.push('Maça çıkış listesi süresi'); }
    const mp = /en\s+az\s+(dört|üç|beş|altı|\d+),?\s+en\s+fazla\s+(dört|beş|altı|yedi|sekiz|\d+)\s+sporcu/i.exec(flat1), NUM = { üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8 };
    if (mp) { res.info.minPlayers = NUM[tl(mp[1])] || +mp[1]; res.info.maxPlayers = NUM[tl(mp[2])] || +mp[2]; res.found.push('Kadro sayısı'); }
    const el = /(\d{4})\s*[–-]\s*(\d{1,2}\.\d{1,2}\.\d{4})\s+yılları/i.exec(flat1); if (el) { res.info.eligibleMax = el[1] + '-12-31'; res.info.eligibleMin = dmy(el[2]); }

    /* ---- Kategoriler (madde 2.2) ---- */
    const i22 = txt.findIndex(l => /^2\.2\b/.test(l)), i22e = txt.findIndex((l, i) => i > i22 && /^olmak\s+üzere/i.test(l));
    if (i22 >= 0 && i22e > i22) {
      const blk = txt.slice(i22, i22e + 1).join(' ').replace(/\s+/g, ' ');
      const names = (blk.match(/(?:^|\s)(Küçükler|Yıldızlar|Minikler|Gençler|Midiler)(?=\s|$)/g) || []).map(s => s.trim());
      const births = (blk.match(/((?:19|20)\d{2})\s*-\s*((?:\d{1,2}\.\d{1,2}\.)?(?:19|20)\d{2})/g) || []);
      const ages = (blk.match(/(\d+)\s*-\s*(\d+)\s*yaş/gi) || []);
      const girls = /kız\s+okul\s+takımları/i.test(blk + ' ' + txt[i22e]);
      names.forEach((n, i) => {
        const b = births[i] ? /((?:19|20)\d{2})\s*-\s*((?:\d{1,2}\.\d{1,2}\.)?(?:19|20)\d{2})/.exec(births[i]) : null; if (!b) return;
        const second = b[2].includes('.') ? dmy(b[2]) : b[2] + '-01-01', secondEnd = b[2].includes('.') ? dmy(b[2]) : b[2] + '-12-31';
        const x1 = b[1] + '-01-01', x1e = b[1] + '-12-31'; // iki uçtan küçük olan alt, büyük olan üst sınır
        const min = (x1 < second ? x1 : second), max = (x1e > secondEnd ? x1e : secondEnd);
        const age = ages[i] ? ages[i].replace(/\s+/g, ' ') : '';
        res.cats.push({ key: tl(n) + '-genel', name: n + ' Genel', baseName: n, female: false, birthMin: min, birthMax: max, ageText: age });
        if (girls) res.cats.push({ key: tl(n) + '-kiz', name: n + ' Kız', baseName: n, female: true, birthMin: min, birthMax: max, ageText: age });
      });
      if (res.cats.length) res.found.push(res.cats.length + ' kategori');
    }
    if (!res.cats.length) res.warnings.push('Kategori tablosu (madde 2.2) okunamadı; kategoriyi elle seçin.');

    /* ---- Tur tablosu (madde 8.2) ---- */
    txt.forEach(l => {
      const m = /^(\d+)(?:\s*-\s*(\d+)|\s+ve\s+üzeri\w*)\s+(ÇİFT\s+TUR\s+BERGER|BERGER|İSVİÇRE\s+SİSTEMİ)\s+(\d+)(?:\s*-\s*(\d+))?\s*$/i.exec(l.trim().replace(/\s+/g, ' ')); if (!m) return;
      const type = (TYPES.find(x => x[0].test(m[3])) || [])[1];
      res.sysTable.push({ min: +m[1], max: m[2] ? +m[2] : null, type, rMin: +m[4], rMax: m[5] ? +m[5] : +m[4] });
    });
    if (res.sysTable.length) res.found.push('Tur tablosu (' + res.sysTable.length + ' satır)'); else res.warnings.push('Tur sayısı tablosu (madde 8.2) okunamadı; yazılımın varsayılan tablosu kullanılır.');

    /* ---- Program (madde 10): tarih · saat · açıklama sütunları boşluk kümeleriyle ayrılır ---- */
    const ip = lines.findIndex(l => /^10\.\s+PROGRAM/i.test(l.t));
    if (ip >= 0) {
      const cell = (l) => { const its = l.items.slice().sort((a, b) => a.x - b.x), runs = []; its.forEach(it => { const r = runs[runs.length - 1]; if (r && it.x - r.end < 18) { r.t += ' ' + it.s; r.end = it.x + (it.w || 0); } else runs.push({ x: it.x, end: it.x + (it.w || 0), t: it.s }); }); return runs; };
      const rows = [], dateLines = [];
      lines.slice(ip + 1).forEach(l => {
        if (/^YARIŞMA\s+PROGRAMI$/i.test(l.t) || /^Tarih\s+Saat/i.test(l.t)) return;
        cell(l).forEach(r => {
          const t = r.t.trim();
          if (r.x < 165 && (/\d{4}$/.test(t) && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(t.replace(/\d/g, '')) || /^(Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi|Pazar)$/i.test(t))) dateLines.push({ y: l.y + 0 * l.p, p: l.p, t });
          else if (r.x >= 300) rows.push({ y: l.y, p: l.p, kind: 'd', t });
          else rows.push({ y: l.y, p: l.p, kind: 't', t });
        });
      });
      const times = rows.filter(r => r.kind === 't'), descs = rows.filter(r => r.kind === 'd');
      times.forEach(t => { t.desc = ''; });
      descs.slice().sort((a, b) => b.y - a.y).forEach(d => { let best = null, bd = 1e9; times.forEach(t => { const dd = Math.abs(t.y - d.y); if (dd < bd) { bd = dd; best = t; } }); if (best) best.desc += (best.desc ? ' ' : '') + d.t; });
      const dg = []; dateLines.sort((a, b) => b.y - a.y).forEach(d => { const g = dg[dg.length - 1]; if (g && g.y - d.y < 24) { g.t += ' ' + d.t; g.ys.push(d.y); g.y = g.ys.reduce((a, b) => a + b, 0) / g.ys.length; } else dg.push({ y: d.y, ys: [d.y], t: d.t }); });
      const dates = dg.map(g => { const m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(\d{4})/.exec(g.t); return m && MONTHS[tl(m[2])] ? { y: g.y, d: iso(m[1], MONTHS[tl(m[2])], m[3]) } : null; }).filter(Boolean);
      const map = dates.length && times.length ? Y.splitRows(times.sort((a, b) => b.y - a.y), dates) : null;
      if (map) {
        times.forEach((r, i) => {
          const d = dates[map[i]].d, tm = /(\d{1,2})[.:](\d{2})(?:\s*[–-]\s*(\d{1,2})[.:](\d{2}))?/.exec(r.t), rm = /^(\d+)\.\s*Tur$/i.exec(r.desc.trim());
          const ev = { d, t: tm ? hm(tm[1], tm[2]) : '', t2: tm && tm[3] != null ? hm(tm[3], tm[4]) : '', note: tm ? '' : r.t, label: r.desc.trim().replace(/(Verilmesi)\s+Başlaması\s*-\s*Bitişi$/i, '$1').replace(/^(\d+)\.Tur\s/, '$1. Tur ') };
          if (rm) { ev.round = +rm[1]; ev.label = rm[1] + '. Tur'; }
          res.schedule.push(ev);
        });
        res.found.push('Program (' + res.schedule.length + ' satır)');
      } else res.warnings.push('Program tablosu (madde 10) okunamadı; elle girebilirsiniz.');
    } else res.warnings.push('Program tablosu bulunamadı; elle girebilirsiniz.');

    res.ok = res.found.filter(f => f !== 'Turnuva adı').length >= 3;
    if (!res.ok) res.warnings.push('Bu dosya bir takım yarışması yönergesine benzemiyor.');
    return res;
  }
  const API = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TeamYon = API;
})(typeof window !== 'undefined' ? window : globalThis);
