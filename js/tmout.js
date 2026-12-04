/* Takım turnuvası yazdırılabilir çıktıları (saf mantık, UMD): eşleşme listesi, masa eşleşmeleri, maç kartları, çapraz tablo, sıralama/eşitlik bozma. HTML dizgesi döner. */
(function (root) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const tm = (t, id) => t.teams.find(x => x.id === id);
  const head = (t, title) => `<div style="text-align:center;font:bold 15px Arial,sans-serif;margin:0 0 8px">${esc(t.info.name)}<br>${esc(title)}</div>`;
  const PAGE = (inner) => `<div class="tmout" style="page-break-after:always;break-after:page;padding:10mm;font:12px/1.35 Arial,sans-serif;color:#000;background:#fff">${inner}</div>`;
  const TBL = 'width:100%;border-collapse:collapse" border="1" cellpadding="4';
  const gp = (v) => (v == null ? '' : f1(v));

  /** Takım eşleşme listesi (bir tur). */
  function pairingList(t, round) {
    const R = t.rounds[round - 1]; if (!R) return '';
    const rows = R.pairings.map((p, i) => { const a = tm(t, p.w), b = tm(t, p.b);
      return `<tr><td>${i + 1}</td><td>${a.tpn}</td><td>${esc(a.name)}</td><td style="text-align:center">${p.gw != null ? gp(p.gw) + ' - ' + gp(p.gb) : '-'}</td><td>${esc(b.name)}</td><td>${b.tpn}</td></tr>`; }).join('');
    const extra = (R.byes || []).map(id => `<tr><td colspan="6">${tm(t, id).tpn}. ${esc(tm(t, id).name)} — BYE</td></tr>`).join('') + (R.absent || []).map(id => `<tr><td colspan="6">${tm(t, id).tpn}. ${esc(tm(t, id).name)} — oynamıyor (gelmedi)</td></tr>`).join('');
    return PAGE(head(t, round + '. Tur Takım Eşleşmeleri') + `<table style="${TBL}"><tr><th>Masa</th><th>No</th><th>Beyaz Takım</th><th>Sonuç</th><th>Siyah Takım</th><th>No</th></tr>${rows}${extra}</table>`);
  }
  /** Masa eşleşmeleri: her takım karşılaşması için 4 masa, oyuncular kadrodan. */
  function boardPairings(t, round, Tm) {
    const R = t.rounds[round - 1]; if (!R) return '';
    const body = R.pairings.map((p, i) => { const a = tm(t, p.w), b = tm(t, p.b), plan = Tm.boardPlan(t, round, i);
      return `<tr style="background:#eee"><td colspan="5"><b>Masa ${i + 1}: ${esc(a.name)} – ${esc(b.name)}</b></td></tr>` + plan.map(x => `<tr><td>${x.k + 1}</td><td>${x.white ? esc(x.white.name) : '<i>eksik</i>'}</td><td style="text-align:center">${p.bd && p.bd[x.k] ? (p.bd[x.k][0] === 1 ? '1' : p.bd[x.k][1] === 1 ? '0' : '1/2') : ''}</td><td>${x.black ? esc(x.black.name) : '<i>eksik</i>'}</td><td></td></tr>`).join(''); }).join('');
    return PAGE(head(t, round + '. Tur Masa Eşleşmeleri') + `<table style="${TBL}"><tr><th>M</th><th>Beyaz</th><th>Sonuç</th><th>Siyah</th><th></th></tr>${body}</table>`);
  }
  /** Maç kartı: A4'e 4 kart (her biri 210x74 mm); sonuçlar elle yazılır. */
  function matchCards(t, round, Tm) {
    const R = t.rounds[round - 1]; if (!R) return '';
    const cn = (m) => (Tm.fullName ? Tm.fullName(Tm.captainNameFor(t, round, m)) : Tm.captainNameFor(t, round, m)) || '';
    const cards = R.pairings.map((p, i) => { const a = tm(t, p.w), b = tm(t, p.b), plan = Tm.boardPlan(t, round, i);
      return `<div class="mkart" style="box-sizing:border-box;width:190mm;height:66mm;overflow:hidden;border-bottom:1px dashed #999;padding:2mm 0;font:10px/1.2 Arial,sans-serif;color:#000;background:#fff">
        <div style="text-align:center;font-weight:bold;font-size:11px">${esc(t.info.name)} – ${esc(t.info.kategori || '')}<br>${round}. Tur Maç Kartı · Masa ${i + 1}</div>
        <table style="width:100%;border-collapse:collapse;margin-top:1.5mm;table-layout:fixed"><colgroup><col style="width:7mm"><col><col style="width:26mm"><col></colgroup><tr><th></th><th>${esc(a.name)} (BEYAZ)</th><th>Sonuç</th><th>${esc(b.name)} (SİYAH)</th></tr>` +
        plan.map(x => `<tr style="height:5.8mm"><td>${x.k + 1}</td><td>${x.white ? esc(x.white.name) : '<i>eksik</i>'}</td><td></td><td>${x.black ? esc(x.black.name) : '<i>eksik</i>'}</td></tr>`).join('') +
        `<tr style="height:5.8mm"><td></td><td><b>Toplam</b></td><td></td><td></td></tr></table><div style="display:flex;justify-content:space-between;margin-top:2mm"><div>Beyaz takım kaptanı imza:<br><b>${esc(cn(a))}</b></div><div>Hakem imza:</div><div style="text-align:right">Siyah takım kaptanı imza:<br><b>${esc(cn(b))}</b></div></div></div>`; });
    const pages = []; for (let i = 0; i < cards.length; i += 4) pages.push(cards.slice(i, i + 4));
    return '<style>@page{size:A4 portrait;margin:0}.mkart th,.mkart td{border:1px solid #000;padding:1.5px 4px;font:10px/1.2 Arial,sans-serif;overflow:hidden}.mkart th{font-weight:bold;text-align:left;background:#fff}</style>' +
      pages.map(pg => `<div class="tmout" style="box-sizing:border-box;width:190mm;height:268mm;margin:0 auto;padding:2mm 0 0;page-break-after:always;break-after:page;background:#fff;overflow:hidden">${pg.join('')}</div>`).join('');
  }
  /** Çapraz tablo: satır takımın sütun takıma karşı maç puanı/oyun puanı (oynanmadıysa boş). */
  function crossTable(t, E) {
    const teams = t.teams.slice().sort((a, b) => a.tpn - b.tpn), n = teams.length, cell = {};
    t.rounds.forEach((R) => R.pairings.forEach(p => { if (p.gw == null) return; const mw = p.gw > p.gb ? 2 : p.gw === p.gb ? 1 : 0;
      (cell[p.w + '|' + p.b] = cell[p.w + '|' + p.b] || []).push(mw + ' (' + gp(p.gw) + ')'); (cell[p.b + '|' + p.w] = cell[p.b + '|' + p.w] || []).push((2 - mw) + ' (' + gp(p.gb) + ')'); }));
    const st = E.rank(teams.map(x => x.id), t.rounds.filter(r => r.pairings.every(p => p.gw != null)), Object.fromEntries(teams.map(x => [x.id, x.tpn])), { byeMP: t.settings.bye.mp, byeGP: t.settings.bye.gp });
    const by = new Map(st.map(x => [x.id, x]));
    return PAGE(head(t, 'Çapraz Tablo') + `<table style="${TBL};font-size:10px"><tr><th>No</th><th>Takım</th>${teams.map(x => `<th>${x.tpn}</th>`).join('')}<th>MP</th><th>Sıra</th></tr>` +
      teams.map(a => `<tr><td>${a.tpn}</td><td style="white-space:nowrap">${esc(a.name)}</td>${teams.map(b => a === b ? '<td style="background:#ccc"></td>' : `<td style="text-align:center">${(cell[a.id + '|' + b.id] || []).join('<br>')}</td>`).join('')}<td><b>${by.get(a.id).mp}</b></td><td>${by.get(a.id).rank}</td></tr>`).join('') + `</table>`);
  }
  /** Sıralama / Final sıralaması (SM görünümü): Sıra, Takımlar, maçlar, +, =, -, MP ve kullanılan eşitlik bozma sütunları. Ödül dışı takımlar için Not sütunu yalnız gerekirse eklenir. */
  function standingsTable(t, Tm, upto) {
    const st = Tm.standings(t), ai = Tm.awardInfo(t), ord = Tm.tbOrder(t), fin = t.started && t.rounds.length >= t.settings.rounds && Tm.roundDone(t, t.rounds.length), no = (k) => (Tm.TB_NO[k] ? ` [${Tm.TB_NO[k]}]` : ''),
      th = 'background:#e8e8e8', hasNote = st.some(x => ai[x.id]), n = upto || t.rounds.length,
      title = upto ? upto + '. tur sonu sıralaması' : fin ? 'Final sıralaması' : (n ? n + '. tur sonu sıralaması' : 'Sıralama');
    const H = (x, al) => `<th style="${th};text-align:${al || 'right'}">${x}</th>`, C = (x, b) => `<td style="text-align:right${b ? ';font-weight:bold' : ''}">${x}</td>`;
    return PAGE(`<div style="font:bold 15px Arial,sans-serif;margin:0 0 2px">${esc(t.info.mainName || t.info.name)}</div><div style="font:bold 14px Arial,sans-serif;margin:0 0 14px">${esc(t.info.kategori || '')}</div><div style="font:bold 13px Arial,sans-serif;margin:0 0 6px">${title}</div>` +
      `<table style="${TBL};border-color:#bbb"><tr>${H('sıra')}${H('Takımlar', 'left')}${H('maçlar')}${H('+')}${H('=')}${H('-')}${H('MP')}${ord.map(k => H(Tm.TB_SHORT[k])).join('')}${hasNote ? H('Not', 'left') : ''}</tr>` +
      st.map(x => `<tr>${C(x.rank, 1)}<td style="font-weight:bold">${esc(x.team.name.toLocaleUpperCase('tr'))}</td>${C(x.n, 1)}${C(x.wins, 1)}${C(x.draws, 1)}${C(x.losses, 1)}${C(x.mp, 1)}${ord.map(k => C(Tm.tbFmt(k, x), 1)).join('')}${hasNote ? `<td>${ai[x.id] ? 'ödül dışı: ' + esc(ai[x.id]) : ''}</td>` : ''}</tr>`).join('') +
      `</table><p style="font-size:10px">Eşitlik bozma sırası: Maç Puanı [13] → ${ord.map(k => Tm.TB_SHORT[k] + no(k)).join(' → ') || 'kura'}${ord.length ? ' → kura' : ''}. Res.: kendi aralarındaki maç; MPSum: Olympiad maç puanları; BT: masa ağırlıklı 100/94/90/88; OP: masa puanı; SB: Sonneborn-Berger; BC: masa sayısı (düşük iyi); TBR: üst masa sonuçları; BBE: alt masa eleme. Yönerge 5.2: çıkarılan veya son turda hükmen yenik takım ödül iddia edemez (başhakem aksi karar vermedikçe).</p>`);
  }
  /** Kaptan yaka kartları: A4'te 2x5 = 10 kart (95x55 mm), kesim çizgili, askı deliği işaretli. teams: takım listesi. */
  function captainCards(t, teams, Tm, round) {
    const fn = (n) => (Tm && Tm.fullName ? Tm.fullName(n) : n), cap = (m) => fn((Tm && Tm.captainNameFor ? Tm.captainNameFor(t, round || 0, m) : m.captain) || ''),
      card = (m) => { const nm = String(m.name || ''), cn = cap(m), fs = nm.length > 38 ? 13 : nm.length > 28 ? 15 : nm.length > 20 ? 17 : 19, cf = cn.length > 28 ? 24 : cn.length > 20 ? 28 : 34;
        return `<div style="box-sizing:border-box;width:95mm;height:55mm;border:1px dashed #666;position:relative;text-align:center;overflow:hidden;padding:8mm 4mm 3mm;background:#fff">
          <div style="position:absolute;top:2.5mm;left:50%;margin-left:-3mm;width:6mm;height:6mm;border:1px solid #888;border-radius:50%"></div>
          <div style="font:bold 11px Arial,sans-serif;letter-spacing:1px;color:#333">${esc(String(t.info.kategori || t.info.name).toLocaleUpperCase('tr'))}</div>
          <div style="font:bold ${fs}px/1.15 Arial,sans-serif;margin:3mm 0 2mm;max-height:17mm;overflow:hidden">${esc(nm.toLocaleUpperCase('tr'))}</div>
          <div style="font:bold 11px Arial,sans-serif;letter-spacing:2px;color:#444;border-top:1px solid #999;padding-top:2mm">TAKIM KAPTANI</div>
          <div style="font:bold ${cf}px/1.1 Arial,sans-serif;margin-top:2mm">${esc(cn.toLocaleUpperCase('tr'))}</div>
          <div style="position:absolute;bottom:1.5mm;left:0;right:0;font:9px Arial,sans-serif;color:#666">${esc(t.info.mainName || t.info.name)}</div></div>`; };
    const list = teams.filter(Boolean), pages = [];
    for (let i = 0; i < list.length; i += 10) pages.push(list.slice(i, i + 10));
    return pages.map(pg => `<div class="tmout" style="page-break-after:always;break-after:page;box-sizing:border-box;width:210mm;padding:8mm 5mm;background:#fff"><div style="display:grid;grid-template-columns:95mm 95mm;gap:0;justify-content:center">${pg.map(card).join('')}</div></div>`).join('');
  }
  const API = { captainCards, pairingList, boardPairings, matchCards, crossTable, standingsTable };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TeamOut = API;
})(typeof window !== 'undefined' ? window : globalThis);
