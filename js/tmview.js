/* Takım turnuvası ekranları: liste, Excel'den oluşturma, kayıt kontrolü, başlangıç sırası, esame listesi güncelleme, maça çıkış listesi. */
(function () {
  'use strict';
  const A = window.App, { esc, ACT } = A, Tm = window.Team, I = window.Importer;
  const fmt1 = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const files = { teams: null, players: null };
  const teamsDB = () => { const d = A.db(); if (!d.teams) d.teams = {}; return d.teams; };
  const cur = () => teamsDB()[A.route().team] || null;
  const $id = (id) => document.getElementById(id);

  async function rowsOf(f) {
    const wb = I.readWorkbook(window.XLSX, await f.arrayBuffer(), f.size);
    return I.sheetRows(window.XLSX, wb.Sheets[wb.SheetNames[0]]);
  }
  A.views.takim = () => {
    const t = cur(), tab = A.route().tab;
    if (!t) return list();
    return tab === 'esame' ? esame(t) : tab === 'cikis' ? cikis(t) : tab === 'cikti' ? cikti(t) : tab === 'tur' ? turlar(t) : detail(t);
  };
  const tabs = (t, on) => `<p class="noprint"><a href="#/takim">← Takım turnuvaları</a></p><h2>${esc(t.info.name)}</h2>
    <div class="row noprint" style="gap:6px;margin-bottom:8px">${[['', 'Takımlar'], ['esame', 'Esame listesi'], ['tur', 'Turlar'], ['cikis', 'Maça çıkış listesi'], ['cikti', 'Çıktılar']].map(([k, l]) => `<a class="b ${on === k ? '' : 'sec'} sm" href="#/takim/${t.id}${k ? '/' + k : ''}">${l}</a>`).join('')}</div>`;

  function list() {
    const all = Object.values(teamsDB()).sort((a, b) => (b.created || 0) - (a.created || 0));
    const sez = new Date().getMonth() >= 8 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    return `<h2>Takım turnuvaları</h2>
    <div class="card"><h3>Yeni takım turnuvası</h3>
      <div class="row"><div style="flex:2 1 260px"><label>Turnuva adı</label><input id="tm_name" placeholder="Örn. Küçükler Genel – Okullar Arası"></div>
        <div><label>Tarih</label><input id="tm_date" type="date"></div></div>
      <div class="row"><div><label>Kategori (doğum aralığı)</label><select id="tm_kat"><option value="kucukler">Küçükler</option><option value="yildizlar">Yıldızlar</option><option value="ozel">Özel / sınırsız</option></select></div>
        <div><label>Sezon başlangıç yılı</label><input id="tm_sez" type="number" value="${sez}" style="width:90px"></div>
        <div><label>Doğum en erken</label><input id="tm_dmin" type="date"></div><div><label>Doğum en geç</label><input id="tm_dmax" type="date"></div>
        <div><label><input type="checkbox" id="tm_fem"> Yalnız kız takımları</label></div></div>
      <p class="muted">Yönerge 2.2: Küçükler = sezon yılı −11 ile −10 doğumlular (2024-25 için 2013–2014); Yıldızlar = 01.09.(sezon−14) ile (sezon−12) sonu. Tarihler boş bırakılırsa bu kurala göre hesaplanır; "Özel" seçilirse sınır uygulanmaz.</p>
      <div class="row"><div style="flex:1 1 240px"><label>Takım listesi (Excel)</label><input type="file" accept=".xlsx,.xls,.csv" data-act="tmFileTeams"></div>
        <div style="flex:1 1 240px"><label>Sporcu listesi (Excel)</label><input type="file" accept=".xlsx,.xls,.csv" data-act="tmFilePlayers"></div></div>
      <p class="muted">Takımlar sporcu listesiyle <b>Mno</b> sütunundan eşleşir. Onaysız ("Onay Takım" ≠ EVET) ve iptal takımlar ile sporcuları alınmaz.</p>
      <button class="b" data-act="tmCreate">Oluştur</button></div>
    ${all.length ? `<div class="card"><div class="tblw"><table><tr><th>Turnuva</th><th>Takım</th><th>Sporcu</th><th></th></tr>${all.map(t => `<tr><td><a href="#/takim/${t.id}">${esc(t.info.name)}</a></td><td>${t.teams.length}</td><td>${t.teams.reduce((n, m) => n + m.players.length, 0)}</td><td><button class="b sm sec" data-act="tmDel" data-a="${t.id}">Sil</button></td></tr>`).join('')}</table></div></div>` : '<div class="note">Henüz takım turnuvası yok.</div>'}`;
  }

  const ageBox = (t) => {
    const iss = Tm.ageIssues(t).filter(x => x.ok == null); if (!iss.length) return '';
    return `<div class="note err"><b>Yaş aralığı dışında sporcu (${iss.length})</b> – kategori doğum aralığı: ${esc(Tm.trDate(t.info.birthMin) || '…')} – ${esc(Tm.trDate(t.info.birthMax) || '…')}
      <div class="muted">Küçük sporcu ancak <b>terfi lisansı</b> varsa oynayabilir: hakem lisansı kontrol edip onaylar. Büyük sporcu oynayamaz.</div>
      <div class="tblw"><table>${iss.map(x => `<tr><td>${esc(x.team.name)}</td><td>${esc(x.player.name)}</td><td>${esc(Tm.trDate(x.player.birth || x.player.birthYear))}</td>
      <td>${x.kind === 'young' ? `<b>Küçük (terfi)</b></td><td><button class="b sm" data-act="tmAge" data-a="${x.team.id}|${x.player.id}|1">Terfi lisansı kontrol edildi – onayla</button> ` : `<b>Büyük – oynayamaz</b></td><td>`}<button class="b sm sec" data-act="tmAge" data-a="${x.team.id}|${x.player.id}|0">Listeden çıkar</button></td></tr>`).join('')}</table></div></div>`;
  };

  function detail(t) {
    const warn = Tm.validate(t), n = t.teams.length;
    const rows = t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)).map(m => `<tr>
      <td><input type="number" min="1" max="${n}" value="${m.tpn}" style="width:64px" data-act="tmTpn" data-a="${m.id}" aria-label="Başlangıç sırası">${m.tpnManual ? ' <span class="muted" title="Elle verildi">✎</span>' : ''}</td>
      <td><b>${esc(m.name)}</b><div class="muted">${esc(m.coach || '')}${m.district ? ' · ' + esc(m.district) : ''}</div></td>
      <td>${fmt1(Tm.strength(m))}</td><td>${m.players.length}</td>
      <td><details><summary>Sporcular</summary><ol style="margin:4px 0;padding-left:20px">${m.players.map(p => `<li>${esc(p.name)} <span class="muted">${Tm.rating(p) || 'Reytingsiz'}</span></li>`).join('')}</ol></details></td></tr>`).join('');
    return `${tabs(t, '')}
    <div class="card"><b>${n}</b> takım · <b>${t.teams.reduce((a, m) => a + m.players.length, 0)}</b> sporcu
      <span class="muted"> · Takım gücü = en yüksek 4 sporcunun (UKD/ELO'dan büyüğü) ortalaması; eşitlikte alfabetik.</span>
      <div style="margin-top:8px"><button class="b sec sm" data-act="tmReseed">Başlangıç sırasını hesapla (elle verilenleri sıfırla)</button> <span class="muted">Esame/yaş işlemleri bittikten sonra, ilk turdan önce bir kez yapın; esame değişiklikleri sırayı kendiliğinden değiştirmez.</span></div></div>
    ${ageBox(t)}
    ${warn.length ? `<div class="note err"><b>Kayıt uyarıları (${warn.length})</b><ul>${warn.slice(0, 40).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '<div class="note ok">Kayıt kontrolünde sorun bulunmadı.</div>'}
    <div class="card"><div class="tblw"><table><tr><th>Sıra (TPN)</th><th>Takım</th><th>Güç</th><th>Sporcu</th><th></th></tr>${rows}</table></div></div>`;
  }

  /* ---------------- Esame listesi güncelleme ---------------- */
  function esame(t) {
    const inp = (m, p, f, w, type) => `<input ${type ? 'type="' + type + '"' : ''} value="${esc(f === 'birth' ? Tm.trDate(p.birth || '') : (p[f] || ''))}" ${f === 'birth' ? 'placeholder="gg.aa.yyyy"' : ''} style="width:${w}px" data-act="tmEdit" data-a="${m.id}|${p.id}|${f}" aria-label="${f}">`;
    const teams = t.teams.slice().sort((a, b) => a.tpn - b.tpn).map(m => `<div class="card"><h3>${esc(m.name)} <span class="muted">(${m.players.length}/${t.settings.maxPlayers})</span></h3>
      <div class="tblw"><table><tr><th>Sıra</th><th>Ad Soyad</th><th>T.C. No</th><th>Doğum</th><th>UKD</th><th>ELO</th><th></th></tr>
      ${m.players.map((p, i) => `<tr><td>${i + 1}${i >= 4 ? ' <span class="muted">(yedek)</span>' : ''}</td><td>${inp(m, p, 'name', 220)}</td><td>${inp(m, p, 'tc', 120)}</td><td>${inp(m, p, 'birth', 100)}${Tm.ageIssue(t.info, p) ? (p.ageOk ? ' <span title="Terfi onaylı – lisans kontrol edildi">✔ terfi</span>' : ' <b title="Yaş aralığı dışında">⚠</b>') : ''}</td>
        <td>${inp(m, p, 'ukd', 64, 'number')}</td><td>${inp(m, p, 'elo', 64, 'number')}</td>
        <td><button class="b sm sec" data-act="tmMove" data-a="${m.id}|${p.id}|-1" aria-label="Yukarı">↑</button> <button class="b sm sec" data-act="tmMove" data-a="${m.id}|${p.id}|1" aria-label="Aşağı">↓</button> <button class="b sm sec" data-act="tmRem" data-a="${m.id}|${p.id}">Çıkar</button></td></tr>`).join('')}</table></div>
      ${m.players.length < t.settings.maxPlayers ? `<div class="row" style="margin-top:6px"><input id="na_${m.id}" placeholder="Ad Soyad" style="width:200px"><input id="nt_${m.id}" placeholder="T.C. No" style="width:120px"><input id="nb_${m.id}" placeholder="Doğum gg.aa.yyyy" style="width:130px"><input id="nu_${m.id}" type="number" placeholder="UKD" style="width:80px"><button class="b sm" data-act="tmAdd" data-a="${m.id}">Sporcu ekle</button></div>` : ''}</div>`).join('');
    const lg = t.esame.slice().reverse().slice(0, 100);
    return `${tabs(t, 'esame')}
    <div class="note info">Ana liste değişiklikleri "esame listesi güncelleme" olarak kayıt altına alınır. Yönerge 8.1.1/8.1.4: ana liste sırası belirlendikten sonra değiştirilemez; bu ekranı turnuva başlamadan önce kullanın${t.started ? ' <b>(turnuva başladı: değişiklik kapalı)</b>' : ''}. Her takımda ilk 4 sporcu varsayılan maça çıkış listesidir.</div>
    ${ageBox(t)}${teams}
    <div class="card"><h3>Değişiklik kaydı (${t.esame.length})</h3>${lg.length ? `<div class="tblw"><table>${lg.map(e => `<tr><td>${new Date(e.at).toLocaleString('tr')}</td><td>${esc(e.team)}</td><td>${esc(e.text)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Henüz değişiklik yok.</p>'}</div>`;
  }

  /* ---------------- Maça çıkış listesi (boş form ile aynı düzen) ---------------- */
  function formHTML(t, m, round) {
    const R = round && t.rounds[+round - 1], slots = R && R.lineups && R.lineups[m.id];
    const L = slots ? { boards: slots.map(id => m.players.find(x => x.id === id) || null), reserves: m.players.filter(x => !slots.includes(x.id)) } : Tm.lineup(m), bd = L.boards.map((p, i) => ({ r: String(i + 1) + '.MASA*', p })), rs = L.reserves.map((p, i) => ({ r: (i + 1) + '.YEDEK', p }));
    while (bd.length < 4) bd.push({ r: (bd.length + 1) + '.MASA*', p: null });
    while (rs.length < 2) rs.push({ r: (rs.length + 1) + '.YEDEK', p: null });
    const row = ({ r, p }) => `<tr style="height:15mm"><td style="width:26mm"><b>${r}</b></td><td>${p ? esc(p.name) + (p.ageOk ? ' <b>(TERFİ*)</b>' : '') : ''}</td><td style="width:38mm">${p ? esc(p.tc) : ''}</td><td style="width:20mm"></td></tr>`;
    return `<div class="tmform" style="page-break-after:always;break-after:page;padding:14mm 12mm;font:13px/1.4 Arial,sans-serif;color:#000;background:#fff">
      <div style="text-align:center;font-weight:bold;font-size:15px;margin-bottom:10mm">${esc(t.info.name).toLocaleUpperCase('tr')}<br>${round ? esc(round) + '. ' : '.... '}TUR MAÇA ÇIKIŞ LİSTESİ</div>
      <p><b>Takım Kategorisi:</b> ${esc(t.info.kategori || t.info.name)}</p><p><b>Okul Adı:</b> ${esc(m.name)}</p><p><b>Sorumlu Öğretmen:</b> ${esc(m.coach || '')}</p><p><b>Cep Tel:</b> ${esc(m.tel || '')}</p>
      <table style="width:100%;border-collapse:collapse;margin-top:6mm" border="1" cellpadding="6"><tr><th>Sıra</th><th>Ad-Soyad</th><th>TC No</th><th>Kaptan</th></tr>${bd.map(row).join('')}${rs.map(row).join('')}</table>
      <p class="muted" style="font-size:11px">* Ana liste sırası bozulmadan herhangi dört sporcu işaretlenir; eksik işaretlenemez (yönerge 8.4, 8.5.3). Liste, tur başlangıcından 30 dk önce verilir.</p>${[...m.players].some(p => p.ageOk) ? '<p style="font-size:11px"><b>*TERFİ:</b> hakem, bu sporcunun terfi lisansını kontrol etmelidir.</p>' : ''}
      <div style="display:flex;justify-content:space-between;margin-top:14mm"><div>İmza:<br><br>Adı Soyadı:</div><div>.... / .... / ${new Date().getFullYear()}</div></div></div>`;
  }
  const TO = () => window.TeamOut;
  function cikti(t) {
    const opts = t.rounds.map((_, i) => `<option value="${i + 1}">${i + 1}. tur</option>`).join('');
    return `${tabs(t, 'cikti')}<div class="card noprint"><h3>Çıktılar</h3>${t.rounds.length ? `<div class="row"><div><label>Tur</label><select id="tm_ct">${opts}</select></div>
      <div style="flex:2 1 280px"><label>Çıktı</label><select id="tm_cc"><option value="pairs">Takım eşleşme listesi</option><option value="boards">Masa eşleşmeleri</option><option value="cards">Maç kartları</option><option value="cross">Çapraz tablo (turdan bağımsız)</option><option value="stand">Sıralama / eşitlik bozma tablosu (turdan bağımsız)</option></select></div>
      <div><button class="b" data-act="tmOut">Yazdır</button></div></div>` : '<p class="muted">Önce en az bir tur eşleyin.</p>'}</div>
      ${t.rounds.length ? `<div class="card"><h3>Ödül durumu (yönerge 5.2)</h3><p class="muted">Çıkarılan veya son turda hükmen kaybeden takım ödül iddia edemez; başhakem aksi karar verirse işaretleyin.</p>${(() => { const ai = Tm.awardInfo(t); return t.teams.filter(m => ai[m.id] || m.awardOk).map(m => `<label style="display:block"><input type="checkbox" data-act="tmAward" data-a="${m.id}" ${m.awardOk ? 'checked' : ''}> ${esc(m.name)} ${ai[m.id] ? '— ' + esc(ai[m.id]) : '— ödül hakkı başhakem kararıyla verildi'}</label>`).join('') || '<p class="muted">Ödül dışı takım yok.</p>'; })()}</div>` : ''}`;
  }
  function cikis(t) {
    const opts = t.teams.slice().sort((a, b) => a.tpn - b.tpn).map(m => `<option value="${m.id}">${m.tpn}. ${esc(m.name)}</option>`).join('');
    return `${tabs(t, 'cikis')}<div class="card noprint"><div class="row"><div><label>Tur no</label><input id="tm_tur" type="number" min="1" value="1" style="width:70px"></div>
      <div style="flex:2 1 260px"><label>Takım</label><select id="tm_cs"><option value="">Tüm takımlar (her takım ayrı sayfa)</option>${opts}</select></div>
      <div><button class="b" data-act="tmPrint">Yazdır</button></div></div>
      <p class="muted">Form, esame listesindeki ana listeden otomatik doldurulur: 1-4. masa = listedeki ilk dört sporcu, kalanlar yedek. Elle yazılacak boş form için tur numarasını boş bırakın.</p></div>
      <div class="card noprint" style="overflow:auto;max-height:70vh">${t.teams.slice().sort((a, b) => a.tpn - b.tpn).slice(0, 1).map(m => formHTML(t, m, '')).join('')}<p class="muted">Önizleme: ilk takım</p></div>`;
  }

  /* ---------------- Turlar (Faz 2): başlatma, eşleme, sonuç, sıralama ---------------- */
  const SYS = { isvicre: 'İsviçre sistemi', berger: 'Berger', 'cift-berger': 'Çift tur Berger' };
  function turlar(t) {
    const E = window.TeamEngine, n = Tm.activeTeams(t).length, name = (id) => { const m = t.teams.find(x => x.id === id); return m ? m.name : '?'; }, tp = (id) => { const m = t.teams.find(x => x.id === id); return m ? m.tpn : '?'; };
    let h = tabs(t, 'tur');
    if (!t.started) {
      const pl = E.plan(n);
      return h + `<div class="card"><h3>Turnuvayı başlat</h3><p>${n} takım → yönerge 8.2: <b>${SYS[pl.type] || '-'}</b>, <b>${pl.rounds}</b> tur.</p>
        <div class="row"><div><label>Tur sayısı</label><input id="tm_tsay" type="number" min="1" max="12" value="${pl.rounds}" style="width:80px"></div>
        <div style="flex:1 1 260px"><label>Eşleme motoru (İsviçre)</label><select id="tm_eng" data-act="tmEngine"><option value="sm" ${t.settings.engine !== 'fide' ? 'selected' : ''}>SM benzeri (varsayılan)</option><option value="fide" ${t.settings.engine === 'fide' ? 'selected' : ''}>FIDE C.04.6 saf</option></select></div>
        <div><label>Bye (maç puanı / oyun puanı)</label><input id="tm_bmp" type="number" step="0.5" value="${t.settings.bye.mp}" style="width:70px"> / <input id="tm_bgp" type="number" step="0.5" value="${t.settings.bye.gp}" style="width:70px"></div></div>
        <p class="muted">Başlatınca ana liste ve başlangıç sırası kilitlenir (yönerge 8.1.4). Önce esame ve terfi işlemlerini bitirin, başlangıç sırasını hesaplayın.</p>
        <button class="b" data-act="tmStart">Turnuvayı başlat</button></div>`;
    }
    const done = t.rounds.length, total = t.settings.rounds, lastDone = !done || Tm.resultsComplete(t.rounds[done - 1]);
    const fi = Tm.forfeitInfo(t), red = t.teams.filter(m => fi[m.id] >= 2 && !m.withdrawn);
    h += `<div class="card"><b>${SYS[t.settings.system] || ''}</b> · ${done}/${total} tur eşlendi · motor: ${t.settings.engine === 'fide' ? 'FIDE C.04.6 saf' : 'SM benzeri'}
      <div style="margin-top:8px">${done < total ? `<button class="b" data-act="tmPair" ${lastDone ? '' : 'disabled'}>${done + 1}. turu eşle</button>` : ''} ${done ? '<button class="b sec sm" data-act="tmUnpair">Son turu sil</button>' : ''}
      ${!lastDone ? '<span class="muted"> Önce son turun tüm sonuçlarını girin.</span>' : ''}</div>
      ${done < total ? `<details style="margin-top:8px"><summary>Bu turda oynamayacak (geç gelen/gelmeyen) takımlar${(t.nextAbsent || []).length ? ' (' + t.nextAbsent.length + ')' : ''}</summary><div class="row" style="gap:10px">${Tm.activeTeams(t).slice().sort((a, b) => a.tpn - b.tpn).map(m => `<label style="white-space:nowrap"><input type="checkbox" data-act="tmAbsent" data-a="${m.id}" ${(t.nextAbsent || []).includes(m.id) ? 'checked' : ''}> ${m.tpn}. ${esc(m.name)}</label>`).join('')}</div></details>` : ''}</div>
    ${red.length ? `<div class="note err"><b>İki hükmenle sonuçlanan takım var (yönerge 8.5):</b> ${red.map(m => esc(m.name) + ` <button class="b sm sec" data-act="tmWithdraw" data-a="${m.id}">Turnuvadan çıkar</button>`).join(' ')}</div>` : ''}`;
    const pn = (p) => (p ? esc(p.name) : '<b style="color:#b00020">— eksik</b>');
    for (let r = t.rounds.length; r >= 1; r--) {
      const R = t.rounds[r - 1];
      h += `<div class="card"><h3>${r}. tur</h3>${R.pairings.map((p, i) => {
        const plan = Tm.boardPlan(t, r, i), tw = t.teams.find(x => x.id === p.w), tb = t.teams.find(x => x.id === p.b), done = p.gw != null;
        const lineup = (team) => `<div style="margin:4px 0"><b>${esc(team.name)}</b> kadro: ${[0, 1, 2, 3].map(k => `<select data-act="tmLineup" data-a="${r}|${team.id}|${k}" aria-label="${k + 1}. masa"><option value="">— (eksik)</option>${team.players.map((x, j) => `<option value="${x.id}" ${(R.lineups[team.id] || [])[k] === x.id ? 'selected' : ''} ${Tm.eligible(t, team.id, r).some(e => e.id === x.id) ? '' : 'disabled'}>${j + 1}. ${esc(x.name)}${Tm.eligible(t, team.id, r).some(e => e.id === x.id) ? '' : ' (çıkamaz)'}</option>`).join('')}</select>`).join(' ')} <select data-act="tmNoShow" data-a="${r}|${team.id}" aria-label="Masaya çıkmayan sporcu"><option value="">Masaya çıkmayan…</option>${(R.lineups[team.id] || []).filter(Boolean).map(id => { const x = team.players.find(q => q.id === id); return x ? `<option value="${x.id}">${esc(x.name)}</option>` : ''; }).join('')}</select>${((R.noshow || {})[team.id] || []).length ? ` <small class="mut">Çıkmayan: ${((R.noshow || {})[team.id] || []).map(id => esc((team.players.find(q => q.id === id) || {}).name || '')).join(', ')}</small>` : ''}</div>`;
        return `<div style="border-top:1px solid #ccc;padding:8px 0"><b>Masa ${i + 1}:</b> ${tw.tpn}. ${esc(tw.name)} (beyaz) – ${tb.tpn}. ${esc(tb.name)} (siyah)
          ${done ? `<b style="margin-left:8px">${p.gw} – ${p.gb}${p.ff ? ' (hükmen)' : ''}</b>` : ''}
          <details><summary>Kadro bildirimi</summary>${lineup(tw)}${lineup(tb)}</details>
          <div class="tblw"><table><tr><th>M</th><th>Beyaz</th><th>Sonuç</th><th>Siyah</th></tr>${plan.map(bd => {
            const both = bd.white && bd.black, fixed = !both ? (!bd.white && !bd.black ? '0-0 (iki eksik)' : (!bd.white ? '- / + (siyah hükmen)' : '+ / - (beyaz hükmen)')) : '';
            return `<tr><td>${bd.k + 1}</td><td>${pn(bd.white)}</td><td>${p.ff ? '<span class="muted">hükmen</span>' : both ? `<select data-act="tmBoard" data-a="${r}|${i}|${bd.k}" aria-label="Masa sonucu"><option value="">–</option><option value="1" ${p.bres[bd.k] === '1' ? 'selected' : ''}>1 – 0</option><option value="0.5" ${p.bres[bd.k] === '0.5' ? 'selected' : ''}>½ – ½</option><option value="0" ${p.bres[bd.k] === '0' ? 'selected' : ''}>0 – 1</option></select>` : fixed}</td><td>${pn(bd.black)}</td></tr>`; }).join('')}</table></div></div>`; }).join('')}
        ${R.byes.length ? `<p class="muted">Bye: ${R.byes.map(id => tp(id) + '. ' + esc(name(id))).join(', ')}</p>` : ''}${(R.absent || []).length ? `<p class="muted">Oynamayan: ${R.absent.map(id => tp(id) + '. ' + esc(name(id))).join(', ')}</p>` : ''}</div>`;
    }
    if (done) h += `<div class="card"><h3>Sıralama</h3><p class="muted">MP → Res. → MPSum → BT. </p><div class="tblw"><table><tr><th>#</th><th>Takım</th><th>MP</th><th>Res.</th><th>MPSum</th><th>BT</th><th>OP</th></tr>${Tm.standings(t).map(x => `<tr><td>${x.rank}</td><td>${esc(x.team.name)}${x.team.withdrawn ? ' <span class="muted">(çıktı)</span>' : ''}${Tm.awardInfo(t)[x.id] ? ' <span class="muted">(ödül dışı)</span>' : ''}</td><td>${x.mp}</td><td>${x.res}</td><td>${x.mpsum}</td><td>${Math.round(x.bt)}</td><td>${fmt1(x.gp)}</td></tr>`).join('')}</table></div></div>`;
    return h;
  }

  /* ---------------- eylemler ---------------- */
  const tn_ = () => { const t = cur(); if (!t) throw new Error('Turnuva açık değil.'); return t; };
  const act = (fn) => (el) => { const t = tn_(); try { fn(t, el); } catch (e) { A.toast(e.message, 5000); A.render(); return; } A.save(); A.render(); };

  ACT.tmFileTeams = (el) => { files.teams = el.files && el.files[0] || null; };
  ACT.tmFilePlayers = (el) => { files.players = el.files && el.files[0] || null; };
  ACT.tmCreate = async () => {
    if (!files.teams || !files.players) return A.toast('Takım ve sporcu listesi dosyalarını seçin.');
    const kat = $id('tm_kat').value, sez = +$id('tm_sez').value || new Date().getFullYear(), pr = Tm.preset(kat, sez);
    const info = { name: $id('tm_name').value.trim() || 'Takım turnuvası', date: $id('tm_date').value, refYear: sez + 1, femaleOnly: $id('tm_fem').checked,
      kategori: $id('tm_kat').selectedOptions[0].textContent, birthMin: $id('tm_dmin').value || pr.birthMin, birthMax: $id('tm_dmax').value || pr.birthMax };
    const r = Tm.build(await rowsOf(files.teams), await rowsOf(files.players), info);
    teamsDB()[r.tn.id] = r.tn; files.teams = files.players = null; A.save();
    const n = Tm.ageIssues(r.tn).length; if (n) A.toast(n + ' sporcu yaş aralığı dışında – onayınız bekleniyor.', 6000);
    A.go('takim/' + r.tn.id);
  };
  ACT.tmTpn = act((t, el) => { Tm.moveTpn(t, el.dataset.a, Math.round(+el.value) || 1); });
  ACT.tmReseed = act((t) => { Tm.resetTpn(t); });
  ACT.tmDel = (el) => { const d = teamsDB(), t = d[el.dataset.a]; if (!t || !confirm('"' + t.info.name + '" silinsin mi?')) return; delete d[t.id]; A.save(); A.render(); };
  ACT.tmAge = act((t, el) => { const [a, b, ok] = el.dataset.a.split('|'); Tm.ageDecision(t, a, b, ok === '1'); });
  ACT.tmEdit = act((t, el) => { const [a, b, f] = el.dataset.a.split('|'); Tm.editPlayer(t, a, b, f, el.value); });
  ACT.tmMove = act((t, el) => { const [a, b, d] = el.dataset.a.split('|'); Tm.movePlayer(t, a, b, +d); });
  ACT.tmRem = act((t, el) => { const [a, b] = el.dataset.a.split('|'); const p = t.teams.find(x => x.id === a).players.find(x => x.id === b); if (!confirm(p.name + ' ana listeden çıkarılsın mı?')) return; Tm.removePlayer(t, a, b); });
  ACT.tmAdd = act((t, el) => { const id = el.dataset.a, g = (k) => $id(k + '_' + id).value;
    Tm.addPlayer(t, id, { name: g('na'), tc: g('nt'), birth: g('nb'), ukd: g('nu') }); });
  ACT.tmEngine = act((t, el) => { if (t.started) throw new Error('Turnuva başladı.'); t.settings.engine = el.value === 'fide' ? 'fide' : 'sm'; });
  ACT.tmStart = act((t) => { t.settings.bye = { mp: +$id('tm_bmp').value, gp: +$id('tm_bgp').value }; if (!isFinite(t.settings.bye.mp) || !isFinite(t.settings.bye.gp)) throw new Error('Bye puanı geçersiz.'); Tm.start(t, { rounds: +$id('tm_tsay').value }); });
  ACT.tmPair = act((t) => { Tm.pairNext(t); });
  ACT.tmUnpair = act((t) => { if (!confirm('Son tur ve girilmiş sonuçları silinsin mi?')) return; Tm.removeLastRound(t); });
  ACT.tmBoard = act((t, el) => { const [r, i, k] = el.dataset.a.split('|'); Tm.setBoard(t, +r, +i, +k, el.value); });
  ACT.tmLineup = act((t, el) => { const [r, id, k] = el.dataset.a.split('|'); const R = t.rounds[+r - 1], cur = (R.lineups[id] || Tm.defaultSlots(t, +r, id)).slice(); cur[+k] = el.value || null; Tm.setLineup(t, +r, id, cur); });
  ACT.tmAbsent = act((t, el) => { const cur = new Set(t.nextAbsent || []); if (el.checked) cur.add(el.dataset.a); else cur.delete(el.dataset.a); Tm.setAbsentNext(t, Array.from(cur)); });
  ACT.tmNoShow = act((t, el) => { if (!el.value) return; const [r, id] = el.dataset.a.split('|'); if (!confirm('Bu sporcu masaya çıkmadı olarak işaretlensin mi? Sonraki turlarda kadroya alınmaz; yedek yoksa takım eşlemeden çıkar.')) return; Tm.setNoShow(t, +r, id, el.value, true); });
  ACT.tmWithdraw = act((t, el) => { const m = t.teams.find(x => x.id === el.dataset.a); if (!m || !confirm(m.name + ' turnuvadan çıkarılsın mı? (sonraki turlarda eşlenmez, sıralamada kalır)')) return; Tm.setWithdrawn(t, m.id, true); });
  ACT.tmAward = act((t, el) => { Tm.setAwardOk(t, el.dataset.a, el.checked); });
  ACT.tmOut = () => {
    const t = tn_(), r = +$id('tm_ct').value, k = $id('tm_cc').value, O = TO(), E = window.TeamEngine;
    const html = k === 'pairs' ? O.pairingList(t, r) : k === 'boards' ? O.boardPairings(t, r, Tm) : k === 'cards' ? O.matchCards(t, r, Tm) : k === 'cross' ? O.crossTable(t, E) : O.standingsTable(t, Tm);
    const root = document.createElement('div'); root.innerHTML = html; A.setPrint(root); A.doPrint();
  };
  ACT.tmPrint = () => {
    const t = tn_(), round = $id('tm_tur').value.trim(), only = $id('tm_cs').value;
    const list = t.teams.slice().sort((a, b) => a.tpn - b.tpn).filter(m => !only || m.id === only);
    const root = document.createElement('div'); root.innerHTML = list.map(m => formHTML(t, m, round)).join('');
    A.setPrint(root); A.doPrint();
  };
})();
