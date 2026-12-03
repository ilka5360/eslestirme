/* Takım turnuvası kurulum sihirbazı: 1) Bilgi (yönergeden), 2) Takım ve sporcular (Excel + elle), 3) Özet.
 * Ayrıca kayıtlı turnuvanın "Bilgi" sekmesi için ortak form/program düzenleyici. */
(function () {
  'use strict';
  const A = window.App, { esc, ACT } = A, Tm = window.Team, I = window.Importer;
  const $id = (id) => document.getElementById(id);
  const trd = (iso) => Tm.trDate(iso) || '';
    const KN = { minikb: 'Minikler (B)', minika: 'Minikler (A)', kucukler: 'Küçükler', yildizlar: 'Yıldızlar', gencler: 'Gençler' };
  const kindOf = (key) => key.replace(/-(kiz|genel)$/, '');
  /** Kategori adı / Excel "Gr/Kategori" / TUMX grubu -> imza (tür + kız/genel). Örn. "KÜÇÜKLER KIZLAR" ve "Küçükler Kız" aynı imzayı verir; "AÇIK", "GENEL", "ERKEK" = genel. */
  const catSig = (txt) => { const t = String(txt || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o');
    const kind = /minik/.test(t) ? (/\(?\s*b\s*\)?/.test(t.replace(/minikler|minik/, '')) ? 'minikb' : 'minika') : /kucuk/.test(t) ? 'kucukler' : /yildiz/.test(t) ? 'yildizlar' : /genc/.test(t) ? 'gencler' : '';
    return kind ? kind + '|' + (/kiz/.test(t) ? 'k' : 'g') : ''; };
  /** Takımları grup/kategori bilgisine göre ilgili kategori taslağına dağıtır; bulunamayan grup seçili kategoriye (ya da W.cur) gider. */
  function distribute(teams) {
    const res = {}, warn = []; let skipped = 0; const skippedCats = {};
    teams.forEach(t => {
      const sig = catSig(t.group), c = sig && W.cats.find(x => catSig(x.name) === sig || (x.baseName && catSig(x.baseName + (x.female ? ' Kız' : ' Genel')) === sig));
      let key;
      if (!t.group) key = W.cur;                                   // kategori bilgisi yoksa açık kategoriye
      else if (c && W.sel.includes(c.key)) key = c.key;            // yalnız başlangıçta seçilen kategoriler alınır
      else { skipped++; skippedCats[t.group] = (skippedCats[t.group] || 0) + 1; return; }
      const d = draft(key); try { const m = Tm.mergeTeams(d, { teams: [t] }); warn.push(...m.warn); if (m.n) { const r = (res[key] = res[key] || { teams: 0, players: 0 }); r.teams++; r.players += t.players.length; } } catch (e) { warn.push(e.message); }
    });
    if (skipped) warn.unshift(`Seçili olmayan kategorilerdeki ${skipped} takım alınmadı (${Object.keys(skippedCats).map(k => k + ': ' + skippedCats[k]).join(', ')}).`);
    return { res, warn, skipped };
  }
  const distMsg = (d) => { const parts = Object.keys(d.res).map(k => `${(W.cats.find(x => x.key === k) || {}).name}: ${d.res[k].teams} takım, ${d.res[k].players} sporcu`); return parts.length ? parts.join(' · ') + ' eklendi.' : 'Eklenecek yeni takım yok.'; };
  const isGirl = (name) => /k[ıiİI]z/i.test(String(name));   // 'Kız' kategorisi = yalnız kız sporcular; ad değişince otomatik izlenir
  const defCats = (S) => ['kucukler', 'yildizlar', 'gencler', 'minika', 'minikb'].flatMap(k => [false, true].map(f => { const p = Tm.preset(k, S), n = KN[k]; return { key: k + (f ? '-kiz' : '-genel'), name: n + (f ? ' Kız' : ' Genel'), female: f, birthMin: p.birthMin, birthMax: p.birthMax }; }));
  let W = null;
  const reset = () => { W = { step: 1, info: Tm.fixInfo({ season: 0 }), cats: defCats(0), sel: [], drafts: {}, cur: '', files: { teams: null, players: null }, yon: null, yonFile: '', sysTable: [] }; };
  const isWiz = () => A.route().team === 'yeni';
  const isGrp = () => A.route().team === 'grup';
  const grpMembers = () => Object.values(A.db().teams || {}).filter(x => x.groupId === A.route().tab).sort((a, b) => (a.created || 0) - (b.created || 0));
  const target = () => (isWiz() ? W.info : isGrp() ? grpMembers()[0].info : (A.db().teams || {})[A.route().team].info);
  const SHARED = ['date', 'dateEnd', 'place', 'city', 'district', 'organizer', 'director', 'directorTel', 'arbiter', 'deadline', 'tempo', 'season', 'refYear', 'forfeitMin', 'lineupMin', 'appealMin'];
  /** Ana turnuva sayfasındaki genel bilgiler tüm kategorilere yansıtılır (kategoriye özgü alanlar hariç). */
  function propagate() { if (!isGrp()) return; const ms = grpMembers(), f = ms[0].info;
    ms.slice(1).forEach(m => { SHARED.forEach(k => { m.info[k] = f[k]; }); m.info.schedule = JSON.parse(JSON.stringify(f.schedule || [])); m.info.sysTable = JSON.parse(JSON.stringify(f.sysTable || [])); });
    ms.forEach(m => { m.info.mainName = f.mainName; m.info.name = (f.mainName + ' – ' + m.info.kategori).slice(0, 120); }); }
  const touch = () => { if (!isWiz()) { propagate(); A.save(); } };

  /* ---------- ortak: bilgi alanları ve program ---------- */
  const fld = (k, l, ph, type, w) => `<div style="${w ? 'flex:' + w : ''}"><label>${l}</label><input data-act="tmwInfo" data-a="${k}" type="${type || 'text'}" value="${esc((k === 'name' && isGrp() ? target().mainName : (target() || {})[k]) == null ? '' : (k === 'name' && isGrp() ? target().mainName : target()[k]))}" ${ph ? `placeholder="${esc(ph)}"` : ''} maxlength="120"></div>`;
  function infoForm() {
    return `<div class="row frm">${fld('name', 'Turnuva adı *', 'Örn. 2024 – 2025 Okullar Arası Mahalli Küçükler-Yıldızlar Satranç Yarışması', '', '3 1 320px')}${fld('date', 'Başlama tarihi', '', 'date')}${fld('dateEnd', 'Bitiş tarihi', '', 'date')}</div>
      <div class="row frm" style="margin-top:10px">${fld('place', 'Yer', 'Yenişehir Spor Salonu')}${fld('city', 'İl', 'Rize')}${fld('district', 'İlçe', 'Merkez')}${fld('tempo', 'Zaman kontrolü', '45+30')}</div>
      <div class="row frm" style="margin-top:10px">${fld('organizer', 'Organizasyon')}${fld('director', 'Yarışma direktörü')}${fld('directorTel', 'Direktör telefonu')}${fld('arbiter', 'Başhakem')}</div>
      <div class="row frm" style="margin-top:10px">${fld('deadline', 'Son başvuru', 'gg.aa.yyyy ss:dd')}${fld('season', 'Sezon başlangıç yılı', '2024', 'number')}${fld('forfeitMin', 'Hükmen süresi (dk)', '15', 'number')}${fld('lineupMin', 'Maça çıkış listesi (dk önce)', '30', 'number')}${fld('appealMin', 'İtiraz süresi (dk)', '15', 'number')}</div>`;
  }
  function schedForm() {
    const S = target().schedule || [];
    return `<div class="tblw"><table><tr><th>Tarih</th><th>Saat</th><th>Bitiş</th><th>Açıklama</th><th>Tur</th><th></th></tr>${S.map((e, i) => `<tr>
      <td><input type="date" value="${esc(e.d)}" data-act="tmwSch" data-a="${i}|d" aria-label="Tarih"></td><td><input type="time" value="${esc(e.t)}" data-act="tmwSch" data-a="${i}|t" aria-label="Saat"></td>
      <td><input type="time" value="${esc(e.t2)}" data-act="tmwSch" data-a="${i}|t2" aria-label="Bitiş saati"></td><td><input value="${esc(e.label)}" data-act="tmwSch" data-a="${i}|label" style="min-width:220px" aria-label="Açıklama">${e.note ? ` <small class="muted">${esc(e.note)}</small>` : ''}</td>
      <td><input type="number" min="0" max="20" value="${e.round || ''}" data-act="tmwSch" data-a="${i}|round" style="width:56px" aria-label="Tur no"></td><td><button class="b sm sec" data-act="tmwSchDel" data-a="${i}">Sil</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Program boş.</td></tr>'}</table></div>
      <button class="b sm sec" data-act="tmwSchAdd" style="margin-top:6px">+ Satır ekle</button> <span class="muted">Tur numarası verilen satırlar, tur ekranında tur saati olarak görünür.</span>`;
  }
  ACT.tmwInfo = (el) => { const k = el.dataset.a, I0 = target(), v = el.value.trim();
    if (k === 'name' && isGrp()) I0.mainName = v || I0.mainName; else if (['season', 'forfeitMin', 'lineupMin', 'appealMin'].includes(k)) I0[k] = Math.max(0, Math.round(+v) || 0); else I0[k] = v;
    if (k === 'season' && isWiz()) { I0.refYear = I0.season + 1; if (I0.season > 1990) W.cats.forEach(c => { const p = Tm.preset(kindOf(c.key), I0.season); if (!c.custom && !W.yon) { c.birthMin = p.birthMin; c.birthMax = p.birthMax; } }); A.render(); }
    touch(); };
  ACT.tmwSch = (el) => { const [i, f] = el.dataset.a.split('|'), e = target().schedule[+i]; if (!e) return; e[f] = f === 'round' ? Math.max(0, Math.min(20, +el.value || 0)) : el.value.trim(); touch(); };
  ACT.tmwSchAdd = () => { const I0 = target(); I0.schedule = I0.schedule || []; I0.schedule.push({ d: I0.date || '', t: '', t2: '', label: '', note: '', round: 0 }); touch(); A.render(); };
  ACT.tmwSchDel = (el) => { target().schedule.splice(+el.dataset.a, 1); touch(); A.render(); };

  /* ---------- yönergeden doldur ---------- */
  ACT.tmwYon = () => A.pickFile('.pdf,application/pdf', async (f) => {
    try {
      if (f.size > 10 * 1024 * 1024) throw new Error('PDF en çok 10 MB olabilir.');
      A.toast('Yönerge okunuyor…', 8000);
      const r = window.TeamYon.parse(await window.Yonerge.readFile(f));
      if (!r.ok) { A.toast(r.warnings.join(' ') || 'Yönerge okunamadı.', 6000); return; }
      Object.assign(W.info, Tm.fixInfo(Object.assign({}, W.info, r.info, { schedule: r.schedule, refYear: (r.info.season || W.info.season) + 1 })));
      if (r.cats.length) { W.cats = r.cats.map(c => ({ key: c.key, name: c.name, female: c.female, birthMin: c.birthMin, birthMax: c.birthMax, custom: true })); W.sel = []; W.drafts = {}; }
      W.sysTable = r.sysTable; W.yon = r; W.yonFile = f.name; A.toast('Yönerge okundu – bilgileri kontrol edin.'); A.render();
    } catch (e) { A.toast(e.message || 'PDF okunamadı', 6000); }
  });

  /* ---------- kategori seçimi ---------- */
  ACT.tmwCat = (el) => { const [k, f] = el.dataset.a.split('|'), c = W.cats.find(x => x.key === k); if (!c) return;
    if (f === 'sel') { W.sel = el.checked ? W.cats.map(x => x.key).filter(x => x === k || W.sel.includes(x)) : W.sel.filter(x => x !== k); if (!el.checked) delete W.drafts[k]; A.render(); return; }
    c[f] = f === 'name' ? el.value.trim() : el.value; if (f === 'name') c.female = isGirl(c.name); c.custom = true; if (W.drafts[k]) { W.drafts[k].info.birthMin = c.birthMin; W.drafts[k].info.birthMax = c.birthMax; W.drafts[k].info.femaleOnly = c.female; } };
  ACT.tmwCatAdd = () => { const k = 'ozel-' + Date.now().toString(36); W.cats.push({ key: k, name: 'Yeni kategori', female: false, birthMin: '', birthMax: '', custom: true }); W.sel.push(k); A.render(); };

  function step1() {
    const yr = W.yon;
    const yon = `<div class="card"><h3>Yönergeden doldur <small class="muted">(isteğe bağlı)</small></h3>
      <p class="muted" style="margin-top:0">Okullar arası takım yarışması yönergesi PDF’sini seçin: turnuva adı, tarih, yer, kategoriler (doğum aralıkları), tur sayısı tablosu, zaman kontrolü ve zaman çizelgesi otomatik doldurulur. Sonra istediğiniz alanı değiştirebilirsiniz.</p>
      <button class="b sec" data-act="tmwYon">📄 Yönerge PDF’si seç</button>
      ${yr ? `<div class="note ${yr.warnings.length ? '' : 'info'}" style="margin-top:10px"><b style="word-break:break-all">${esc(W.yonFile)}</b> okundu: ${esc(yr.found.join(', '))}.${yr.warnings.length ? '<br>' + yr.warnings.map(esc).join('<br>') : ''}</div>` : ''}</div>`;
    const cats = `<div class="card"><h3>Kategoriler</h3><p class="muted" style="margin-top:0">Yarışacak kategorileri işaretleyin; her kategori ayrı turnuva olarak oluşturulur (kendi takım listesi, sistemi ve tur sayısıyla). Sporcuların yaşı <b>yönergedeki doğum aralığı</b> ile doğum tarihleri karşılaştırılarak değerlendirilir (bugünün tarihi kullanılmaz); aralık dışındakiler için kayıt kontrolünde uyarı verilir (kategoriden 1 yaş küçükler terfi onayıyla oynayabilir). Adında "Kız" geçen kategori yalnız kız sporcu kabul eder; "Genel" kategoride kız ve erkek birlikte olabilir.</p>${W.cats.some(c => W.sel.includes(c.key) && !c.birthMin && !c.birthMax) ? '<div class="note err">Seçili kategorilerde doğum aralığı boş: yönerge PDF’sini yükleyin ya da aşağıdaki "Sezon başlangıç yılı" alanını doldurun; aksi halde yaş denetimi yapılmaz.</div>' : ''}
      <div class="tblw"><table><tr><th></th><th>Kategori</th><th>Doğum en erken</th><th>Doğum en geç</th></tr>${W.cats.map(c => `<tr><td><input type="checkbox" data-act="tmwCat" data-a="${c.key}|sel" ${W.sel.includes(c.key) ? 'checked' : ''} aria-label="Seç"></td>
        <td><input value="${esc(c.name)}" data-act="tmwCat" data-a="${c.key}|name" style="min-width:150px"></td><td><input type="date" value="${esc(c.birthMin)}" data-act="tmwCat" data-a="${c.key}|birthMin"></td><td><input type="date" value="${esc(c.birthMax)}" data-act="tmwCat" data-a="${c.key}|birthMax"></td>
        </tr>`).join('')}</table></div>
      <button class="b sm sec" data-act="tmwCatAdd" style="margin-top:6px">+ Kategori ekle</button></div>`;
    const sys = W.sysTable.length ? `<div class="card"><h3>Turnuva tipi ve tur sayısı <small class="muted">(yönerge 8.2)</small></h3><div class="tblw"><table><tr><th>Takım sayısı</th><th>Turnuva tipi</th><th>Tur sayısı</th></tr>${W.sysTable.map(x => `<tr><td>${x.min}${x.max ? ' – ' + x.max : ' ve üzeri'}</td><td>${({ 'cift-berger': 'Çift tur Berger', berger: 'Berger', isvicre: 'İsviçre sistemi' })[x.type]}</td><td>${x.rMin}${x.rMax !== x.rMin ? ' – ' + x.rMax : ''}</td></tr>`).join('')}</table></div><p class="muted">Takım sayısı belli olunca tip ve tur sayısı bu tabloya göre otomatik seçilir (turnuva başlarken değiştirilebilir).</p></div>` : '';
    return yon + `<div class="card">${infoForm()}</div>` + cats + sys + `<div class="card"><h3>Zaman çizelgesi</h3>${schedForm()}</div>`;
  }

  /* ---------- 2. adım: takımlar ve sporcular ---------- */
  const rowsOf = async (f) => { const wb = I.readWorkbook(window.XLSX, await f.arrayBuffer(), f.size); return I.sheetRows(window.XLSX, wb.Sheets[wb.SheetNames[0]]); };
  const draft = (k) => { if (!W.drafts[k]) { const c = W.cats.find(x => x.key === k); W.drafts[k] = Tm.newTournament(Object.assign({}, W.info, { kategori: c.name, birthMin: c.birthMin, birthMax: c.birthMax, femaleOnly: c.female })); } return W.drafts[k]; };
  const curDraft = () => draft(W.cur);
  function step2() {
    if (!W.sel.length) return `<div class="note err">Önce 1. adımda en az bir kategori işaretleyin.</div>`;
    if (!W.sel.includes(W.cur)) W.cur = W.sel[0];
    const chips = `<div class="row noprint" style="gap:6px;margin-bottom:8px">${W.sel.map(k => { const c = W.cats.find(x => x.key === k), n = (W.drafts[k] || { teams: [] }).teams.length; return `<button class="b ${k === W.cur ? '' : 'sec'} sm" data-act="tmwCur" data-a="${k}">${esc(c.name)} (${n})</button>`; }).join('')}</div>`;
    const tn = curDraft(), pl = tn.teams.reduce((a, m) => a + m.players.length, 0), warn = Tm.validate(tn).filter(w => !/kategori(den| aralığından)/.test(w));
    const exc = `<div class="card"><h3>Excel’den ekle <small class="muted">(${esc(W.cats.find(x => x.key === W.cur).name)})</small></h3>
      <div class="row tight"><button class="b sec" data-act="tmwFile" data-a="teams">${W.files.teams ? '✓ ' + esc(W.files.teams.name) : 'Takım listesi (Excel) seç'}</button><button class="b sec" data-act="tmwFile" data-a="players">${W.files.players ? '✓ ' + esc(W.files.players.name) : 'Sporcu listesi (Excel) seç'}</button><button class="b" data-act="tmwLoad" ${W.files.teams && W.files.players ? '' : 'disabled'}>Listeye ekle</button></div>
      <div class="row tight"><button class="b sec" data-act="tmwTumx">Swiss-Manager paketi (.TUMX) yükle</button></div>
      <p class="muted">Takımlar sporcu listesiyle <b>Mno</b> sütunundan eşleşir. Onaysız ("Onay Takım" ≠ EVET) ve iptal takımlar ile sporcuları alınmaz. Aynı adlı takım zaten listedeyse atlanır; birden çok kez Excel eklenebilir.</p></div>`;
    const man = `<div class="card"><h3>Elle takım ekle</h3><div class="row frm"><div style="flex:2 1 220px"><label>Okul / takım adı *</label><input id="tw_name"></div><div><label>Antrenör</label><input id="tw_coach"></div><div><label>Kaptan</label><input id="tw_cap"></div><div><label>İlçe</label><input id="tw_dist"></div><div><label>Telefon</label><input id="tw_tel"></div></div>
      <button class="b" data-act="tmwTeamAdd" style="margin-top:8px">Takımı ekle</button></div>`;
    const open = (W.open = W.open || {}), isOpen = (m) => !!open[m.id];
    const rows = tn.teams.map((m, ti) => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><button class="b sm sec" data-act="tmwTog" data-a="${m.id}" aria-expanded="${isOpen(m)}" aria-label="Sporcuları ${isOpen(m) ? 'gizle' : 'göster'}" style="min-width:34px">${isOpen(m) ? '−' : '+'}</button><h3 style="margin:0;flex:1;cursor:pointer" data-act="tmwTog" data-a="${m.id}">${ti + 1}. ${esc(m.name)} <span class="muted">(${m.players.length}/${tn.settings.maxPlayers})</span></h3><button class="b sm sec" data-act="tmwTeamDel" data-a="${m.id}">Takımı sil</button></div>
      ${isOpen(m) ? `<div class="muted">${esc(m.coach || '')}${m.district ? ' · ' + esc(m.district) : ''}</div>
      ${m.players.length ? `<div class="tblw"><table><tr><th>#</th><th>Ad Soyad</th><th>T.C. No</th><th>Doğum</th><th>UKD</th><th>ELO</th><th></th></tr>${m.players.map((p, i) => `<tr><td>${i + 1}${i >= 4 ? ' <span class="muted">(yedek)</span>' : ''}</td><td>${esc(p.name)}${Tm.ageIssue(tn.info, p) ? ' <span title="Yaş aralığı dışında">⚠</span>' : ''}</td><td>${esc(p.tc)}</td><td>${esc(trd(p.birth) || p.birthYear || '')}</td><td>${p.ukd || ''}</td><td>${p.elo || ''}</td><td><button class="b sm sec" data-act="tmwPlDel" data-a="${m.id}|${p.id}">Sil</button></td></tr>`).join('')}</table></div>` : '<p class="muted">Sporcu yok.</p>'}
      ${m.players.length < tn.settings.maxPlayers ? `<div class="row frm" style="margin-top:6px"><input id="tp_n_${m.id}" placeholder="Ad Soyad" style="width:190px"><input id="tp_t_${m.id}" placeholder="T.C. No" style="width:120px"><input id="tp_b_${m.id}" placeholder="Doğum gg.aa.yyyy" style="width:140px"><input id="tp_u_${m.id}" placeholder="UKD" type="number" style="width:80px"><input id="tp_e_${m.id}" placeholder="ELO" type="number" style="width:80px"><button class="b sm" data-act="tmwPlAdd" data-a="${m.id}">Sporcu ekle</button></div>` : ''}` : ''}</div>`).join('');
    const tog = tn.teams.length ? `<div class="card noprint"><button class="b sm sec" data-act="tmwTogAll" data-a="1">Tüm sporcuları aç</button> <button class="b sm sec" data-act="tmwTogAll" data-a="0">Tümünü kapat</button> <span class="muted">Takım adına veya + işaretine tıklayınca sporcular açılır.</span></div>` : '';
    return chips + exc + man + `<div class="card">${tn.teams.length} takım · ${pl} sporcu</div>${A.tmAgeBox(tn, 'tmwAge')}${warn.length ? `<div class="note err"><b>Kayıt uyarıları (${warn.length})</b><ul>${warn.slice(0, 30).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}${tog}${rows}`;
  }
  ACT.tmwTog = (el) => { const o = (W.open = W.open || {}); o[el.dataset.a] = !o[el.dataset.a]; A.render(); };
  ACT.tmwTogAll = (el) => { const o = (W.open = W.open || {}); curDraft().teams.forEach(m => { o[m.id] = el.dataset.a === '1'; }); A.render(); };
  ACT.tmwAge = (el) => { const tn = curDraft(), [a, b, ok] = el.dataset.a.split('|');
    if (ok === '1') return A.tmAgeDialog(tn, a, b, () => A.render());
    try { Tm.ageDecision(tn, a, b, false); } catch (e) { A.toast(e.message, 5000); } A.render(); };
  ACT.tmwCur = (el) => { W.cur = el.dataset.a; A.render(); };
  ACT.tmwFile = (el) => A.pickFile('.xlsx,.xls,.csv', (f) => { W.files[el.dataset.a] = f; A.render(); });
  ACT.tmwLoad = async () => {
    try { const r = Tm.build(await rowsOf(W.files.teams), await rowsOf(W.files.players), curDraft().info), d = distribute(r.tn.teams), w = d.warn.concat(r.warn.filter(x => !/en az|en çok|kız takımı/.test(x)));
      W.files = { teams: null, players: null }; A.toast(distMsg(d) + (w.length ? ' ' + w.length + ' uyarı.' : ''), 7000); A.render(); if (w.length) A.toast(w[0], 6000);
    } catch (e) { A.toast(e.message || 'Excel okunamadı', 6000); } };
  ACT.tmwTumx = () => A.pickFile('.tumx,.TUMX,.tunx', async (f) => {
    try { const r = window.TeamTumx.parse(new Uint8Array(await f.arrayBuffer())), warn = [];
      const teams = r.teams.map(t => ({ id: Tm.uid(), mno: 0, name: t.name, captain: '', coach: '', district: '', tel: '', group: t.group, tpn: 0, tpnManual: false, withdrawn: false, awardOk: false,
        players: t.players.map((p, i) => ({ id: Tm.uid(), name: p.name, tc: p.tc, ukd: p.ukd, elo: p.elo, birth: p.birth, birthYear: p.birth ? +p.birth.slice(0, 4) : 0, female: !!p.female, club: t.name, fideno: '', license: null, order: i + 1, ageOk: null })) }));
      teams.forEach((t, i) => { t.mno = 9000 + i; });
      const d = distribute(teams); A.toast(distMsg(d) + (d.warn.length ? ' ' + d.warn.length + ' uyarı: ' + d.warn[0] : ''), 8000); A.render();
    } catch (e) { A.toast(e.message || 'Dosya okunamadı', 6000); } });
  const wact = (fn) => (el) => { try { fn(el); } catch (e) { A.toast(e.message, 5000); } A.render(); };
  ACT.tmwTeamAdd = wact(() => { const v = (k) => $id('tw_' + k).value; Tm.addTeam(curDraft(), { name: v('name'), coach: v('coach'), captain: v('cap'), district: v('dist'), tel: v('tel') }); });
  ACT.tmwTeamDel = async (el) => { const tn = curDraft(), t = tn.teams.find(x => x.id === el.dataset.a); if (!t || !(await A.ask(`"${t.name}" ve ${t.players.length} sporcusu turnuvadan çıkarılsın mı?`, { ok: 'Sil', danger: true }))) return; Tm.removeTeam(tn, t.id); A.render(); };
  ACT.tmwPlAdd = wact((el) => { const id = el.dataset.a, g = (k) => $id('tp_' + k + '_' + id).value; Tm.addPlayer(curDraft(), id, { name: g('n'), tc: g('t'), birth: g('b'), ukd: g('u'), elo: g('e') }); });
  ACT.tmwPlDel = wact((el) => { const [t, p] = el.dataset.a.split('|'); Tm.removePlayer(curDraft(), t, p); });

  /* ---------- 3. adım: özet ve oluşturma ---------- */
  function step3() {
    const E = window.TeamEngine;
    const rows = W.sel.map(k => { const c = W.cats.find(x => x.key === k), tn = draft(k), n = tn.teams.length, pl = E.plan(Math.max(n, 2)), age = Tm.ageIssues(tn).length, w = Tm.validate(tn).filter(x => /en az|en çok/.test(x)).length;
      return `<tr><td><b>${esc(c.name)}</b></td><td>${n}</td><td>${tn.teams.reduce((a, m) => a + m.players.length, 0)}</td><td>${n >= 2 ? ({ isvicre: 'İsviçre', berger: 'Berger', 'cift-berger': 'Çift tur Berger' })[pl.type] + ' · ' + pl.rounds + ' tur' : '<span class="muted">en az 2 takım</span>'}</td><td>${age ? age + ' yaş uyarısı' : ''}${w ? ' ' + w + ' kadro hatası' : ''}</td></tr>`; }).join('');
    return `<div class="card"><h3>${esc(W.info.name)}</h3><p class="muted">${trd(W.info.date)}${W.info.dateEnd && W.info.dateEnd !== W.info.date ? ' – ' + trd(W.info.dateEnd) : ''} · ${esc(W.info.place)} · ${esc(W.info.tempo)}</p>
      <div class="tblw"><table><tr><th>Kategori</th><th>Takım</th><th>Sporcu</th><th>Sistem (yönerge 8.2)</th><th>Uyarı</th></tr>${rows}</table></div>
      <p class="muted">Oluşturunca her kategori ayrı bir takım turnuvası olur. Yaş aralığı dışı sporcular ve kadro uyarıları turnuva sayfasındaki kayıt kontrolünde onayınızı bekler; başlangıç sırası ve turnuva başlatma orada yapılır.</p></div>`;
  }
  ACT.tmwCreate = () => {
    const made = [], gid = Tm.uid();
    W.sel.forEach(k => { const tn = draft(k); tn.esame = []; tn.info = Tm.fixInfo(Object.assign({}, tn.info, W.info, { kategori: W.cats.find(x => x.key === k).name, birthMin: W.cats.find(x => x.key === k).birthMin, birthMax: W.cats.find(x => x.key === k).birthMax, femaleOnly: W.cats.find(x => x.key === k).female, sysTable: W.sysTable }));
      tn.info.mainName = W.info.name; tn.groupId = gid; tn.info.name = (W.info.name + ' – ' + W.cats.find(x => x.key === k).name).slice(0, 120); if (tn.teams.length) Tm.seed(tn); (A.db().teams = A.db().teams || {})[tn.id] = tn; made.push(tn); });
    A.save(); const first = made[0]; W = null; A.toast(made.length + ' takım turnuvası oluşturuldu.', 4000); A.go('takim/grup/' + gid);
  };

  /* ---------- sihirbaz iskeleti ---------- */
  A.tmWizard = () => {
    if (!W) reset();
    const steps = ['Bilgi', 'Takımlar ve sporcular', 'Özet'];
    const nav = (back, next, label, dis) => `<div class="row tight wnav"><button class="b sec" data-act="tmwGo" data-a="${back}">${back ? '← Geri' : 'Vazgeç'}</button>${next ? `<button class="b" data-act="tmwGo" data-a="${next}" ${dis ? 'disabled' : ''}>${label || 'İleri →'}</button>` : ''}</div>`;
    const bar = `<div class="row" style="gap:6px;margin:8px 0">${steps.map((s, i) => `<span class="pill ${W.step === i + 1 ? '' : 'sec'}">${i + 1}. ${s}</span>`).join('')}</div>`;
    const body = W.step === 1 ? step1() : W.step === 2 ? step2() : step3();
    const n3 = W.step === 3 ? `<div class="row tight wnav"><button class="b sec" data-act="tmwGo" data-a="2">← Geri</button><button class="b" data-act="tmwCreate">Turnuvaları oluştur</button></div>` : nav(W.step - 1, W.step + 1, 'İleri →', W.step === 2 && !W.sel.some(k => (W.drafts[k] || { teams: [] }).teams.length));
    return `<p class="noprint"><a href="#/takim">← Takım turnuvaları</a></p><h2>Yeni takım turnuvası</h2>${bar}${body}${n3}`;
  };
  ACT.tmwGo = (el) => { const to = +el.dataset.a; if (!to) { W = null; return A.go('takim'); }
    if (W.step === 1 && to > 1) { if (!W.info.name.trim()) return A.toast('Turnuva adı girin.'); if (!W.sel.length) return A.toast('En az bir kategori işaretleyin.'); }
    W.step = to; A.render(); window.scrollTo(0, 0); };

  /** Ana turnuva sayfası: genel bilgi formu, kategori özeti, 8.2 tablosu ve zaman çizelgesi (tüm kategoriler için ortak). */
  /** Ana turnuva sayfası: turnuva başladıktan sonra bile yeni kategori eklenebilir (yönerge doğum aralığıyla). */
  const addCatOpts = (ms) => { const have = new Set(ms.map(m => catSig(m.info.kategori))), S = ms[0].info.season || 0;
    return defCats(S).filter(c => !have.has(catSig(c.name))); };
  A.tmAddCatCard = (ms) => { const opts = addCatOpts(ms);
    return `<div class="card noprint"><h3>Kategori ekle</h3><p class="muted" style="margin-top:0">Turnuva başlamış olsa bile yeni kategori eklenebilir; genel bilgiler, program ve eşitlik bozma ayarı bu turnuvadan kopyalanır. Takım ve sporcuları kategoriyi açınca ekleyebilirsiniz.</p>
      ${opts.length ? `<div class="row tight"><select id="ac_key">${opts.map(c => `<option value="${c.key}">${esc(c.name)} (${esc(trd(c.birthMin))} – ${esc(trd(c.birthMax))})</option>`).join('')}</select><button class="b" data-act="tmAddCat" data-a="${ms[0].groupId}">Kategoriyi ekle</button></div>` : '<p class="muted">Tüm standart kategoriler zaten ekli.</p>'}</div>`; };
  ACT.tmAddCat = (el) => { const gid = el.dataset.a, ms = Object.values((A.db().teams) || {}).filter(x => x.groupId === gid); if (!ms.length) return; const f = ms[0],
      c = addCatOpts(ms).find(x => x.key === (A.$('#ac_key') || {}).value); if (!c) return A.toast('Kategori seçin.');
    const info = Tm.fixInfo(Object.assign({}, JSON.parse(JSON.stringify(f.info)), { kategori: c.name, birthMin: c.birthMin, birthMax: c.birthMax, femaleOnly: c.female, mainName: f.info.mainName || f.info.name, name: ((f.info.mainName || f.info.name) + ' – ' + c.name).slice(0, 120) }));
    const tn = Tm.newTournament(info); tn.groupId = gid; tn.info.mainName = f.info.mainName || f.info.name; tn.settings = Object.assign(tn.settings, JSON.parse(JSON.stringify({ tieOrder: f.settings.tieOrder })));
    tn.created = Date.now(); A.db().teams[tn.id] = tn; A.save(); A.toast(c.name + ' kategorisi eklendi.', 4000); A.go('takim/' + tn.id); };
  /* ---- Mevcut kategoriye (turnuva başlamış olsa bile) Excel / TUMX ile takım ve sporcu yükleme ---- */
  A.tmCatSig = catSig;
  const IMP = { teams: null, players: null };
  const impAdd = (t, teams) => {
    const sig = catSig(t.info.kategori), mine = [], other = {}; let n0 = 0;
    teams.forEach(x => { const s = x.group ? catSig(x.group) : sig; if (s === sig) mine.push(x); else { n0++; other[x.group] = (other[x.group] || 0) + 1; } });
    const m = Tm.mergeTeams(t, { teams: mine }), pl = mine.reduce((a, x) => a + x.players.length, 0);
    const msg = `${t.info.kategori}: ${m.n} takım eklendi${m.n ? ', ' + pl + ' sporcu' : ''}.` + (n0 ? ` Bu kategoriye ait olmayan ${n0} takım alınmadı (${Object.keys(other).map(k => k + ': ' + other[k]).join(', ')}).` : '');
    return { m, msg, warn: m.warn };
  };
  A.tmImportCard = (t) => `<div class="card noprint"><h3>Excel / TUMX'ten takım ve sporcu yükle</h3>
    <p class="muted" style="margin-top:0">Yalnızca <b>${esc(t.info.kategori)}</b> kategorisine ait takımlar alınır (Excel'deki Gr/Kategori sütununa göre; sütun boşsa hepsi bu kategoriye girer). Aynı takım tekrar yüklenirse atlanır; turnuva başlamışsa yeni takımlar başlangıç sırasının sonuna eklenir.</p>
    <div class="row tight"><button class="b sec" data-act="tmImpFile" data-a="teams">${IMP.teams ? '✔ ' + esc(IMP.teams.name) : 'Takımlar Excel dosyası'}</button><button class="b sec" data-act="tmImpFile" data-a="players">${IMP.players ? '✔ ' + esc(IMP.players.name) : 'Sporcular Excel dosyası'}</button>
    <button class="b" data-act="tmImpLoad" ${IMP.teams && IMP.players ? '' : 'disabled'}>Excel'den yükle</button><button class="b sec" data-act="tmImpTumx">TUMX dosyasından yükle</button></div></div>`;
  const impDone = (r) => { A.save(); IMP.teams = IMP.players = null; A.toast(r.msg + (r.warn.length ? ' ' + r.warn.length + ' uyarı.' : ''), 8000); A.render(); if (r.warn.length) A.toast(r.warn[0], 7000); };
  const curTn = () => A.db().teams[A.route().team];
  ACT.tmImpFile = (el) => A.pickFile('.xlsx,.xls,.csv', (f) => { IMP[el.dataset.a] = f; A.render(); });
  ACT.tmImpLoad = async () => { const t = curTn(); if (!t) return;
    try { const r = Tm.build(await rowsOf(IMP.teams), await rowsOf(IMP.players), t.info); impDone(impAdd(t, r.tn.teams)); } catch (e) { A.toast(e.message || 'Excel okunamadı', 6000); } };
  ACT.tmImpTumx = () => A.pickFile('.tumx,.TUMX,.tunx', async (f) => { const t = curTn(); if (!t) return;
    try { const r = window.TeamTumx.parse(new Uint8Array(await f.arrayBuffer()));
      const teams = r.teams.map((x, i) => ({ id: Tm.uid(), mno: 9000 + i, name: x.name, captain: '', coach: '', district: '', tel: '', group: x.group, tpn: 0, tpnManual: false, withdrawn: false, awardOk: false,
        players: x.players.map((p, k) => ({ id: Tm.uid(), name: p.name, tc: p.tc, ukd: p.ukd, elo: p.elo, birth: p.birth, birthYear: p.birth ? +p.birth.slice(0, 4) : 0, female: !!p.female, club: x.name, fideno: '', license: null, order: k + 1, ageOk: null })) }));
      impDone(impAdd(t, teams)); } catch (e) { A.toast(e.message || 'Dosya okunamadı', 6000); } });
  A.tmMainInfo = (ms) => { const f = ms[0];
    return `<div class="card"><h3>Turnuva bilgileri</h3>${infoForm()}</div>
    ${(f.info.sysTable || []).length ? `<div class="card"><h3>Turnuva tipi ve tur sayısı <small class="muted">(yönerge 8.2)</small></h3><div class="tblw"><table><tr><th>Takım sayısı</th><th>Turnuva tipi</th><th>Tur sayısı</th></tr>${f.info.sysTable.map(x => `<tr><td>${x.min}${x.max ? ' – ' + x.max : ' ve üzeri'}</td><td>${({ 'cift-berger': 'Çift tur Berger', berger: 'Berger', isvicre: 'İsviçre sistemi' })[x.type]}</td><td>${x.rMin}${x.rMax !== x.rMin ? ' – ' + x.rMax : ''}</td></tr>`).join('')}</table></div></div>` : ''}
    <div class="card"><h3>Zaman çizelgesi</h3>${schedForm()}</div>`; };

  /* ---------- kayıtlı turnuvanın Bilgi sekmesi ---------- */
  A.tmInfoTab = (t) => `<div class="card"><h3>Turnuva bilgileri</h3>${infoForm()}<p class="muted">Kategori: <b>${esc(t.info.kategori || '-')}</b> · doğum aralığı ${esc(trd(t.info.birthMin) || '…')} – ${esc(trd(t.info.birthMax) || '…')}${t.info.femaleOnly ? ' · yalnız kız' : ''}</p></div>
    ${(t.info.sysTable || []).length ? `<div class="card"><h3>Turnuva tipi ve tur sayısı <small class="muted">(yönerge 8.2)</small></h3><div class="tblw"><table><tr><th>Takım sayısı</th><th>Turnuva tipi</th><th>Tur sayısı</th></tr>${t.info.sysTable.map(x => `<tr><td>${x.min}${x.max ? ' – ' + x.max : ' ve üzeri'}</td><td>${({ 'cift-berger': 'Çift tur Berger', berger: 'Berger', isvicre: 'İsviçre sistemi' })[x.type]}</td><td>${x.rMin}${x.rMax !== x.rMin ? ' – ' + x.rMax : ''}</td></tr>`).join('')}</table></div></div>` : ''}
    <div class="card"><h3>Zaman çizelgesi</h3>${schedForm()}</div>`;
})();
