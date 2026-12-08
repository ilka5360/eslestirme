/* Takım turnuvası ekranları: liste, Excel'den oluşturma, kayıt kontrolü, başlangıç sırası, esame listesi güncelleme, maça çıkış listesi. */
(function () {
  'use strict';
  const A = window.App, { esc, ACT } = A, Tm = window.Team, I = window.Importer;
  const fmt1 = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const teamsDB = () => { const d = A.db(); if (!d.teams) d.teams = {}; return d.teams; };
  const cur = () => teamsDB()[A.route().team] || null;
  const $id = (id) => document.getElementById(id);

  A.views.takim = () => {
    if (A.route().team === 'yeni') return A.tmWizard();
    if (A.route().team === 'grup') return mainPage(A.route().tab);
    const t = cur(), tab = A.route().tab;
    if (!t) return list();
    return tab === 'esame' || tab === 'cikis' ? esame(t) : tab === 'cikti' ? cikti(t) : tab === 'takimlar' ? detail(t) : tab === 'tur' ? turlar(t) : bilgi(t);
  };
  const members = (gid) => Object.values(teamsDB()).filter(x => gid && x.groupId === gid).sort((a, b) => (a.created || 0) - (b.created || 0) || a.info.kategori.localeCompare(b.info.kategori, 'tr'));
  const mainName = (t) => t.info.mainName || t.info.name;
  const crumb = (t, on) => { const ms = members(t.groupId); if (!t.groupId || !ms.length) return `<p class="noprint"><a href="#/takim">← Takım turnuvaları</a></p><h2>${esc(t.info.name)}</h2>`;
    return `<p class="noprint"><a href="#/takim">Takım turnuvaları</a> › <a href="#/takim/grup/${t.groupId}"><b>${esc(mainName(t))}</b></a> › ${esc(t.info.kategori)}</p>
      <div class="row noprint" style="gap:6px;margin-bottom:6px"><a class="b sm sec" href="#/takim/grup/${t.groupId}">◂ Ana turnuva (genel bilgiler)</a>${ms.map(m => `<a class="b sm ${m.id === t.id ? '' : 'sec'}" href="#/takim/${m.id}${on ? '/' + on : ''}">${esc(m.info.kategori || m.info.name)}</a>`).join('')}</div>
      <h2>${esc(mainName(t))} – ${esc(t.info.kategori)}</h2>`; };
  const tabs = (t, on) => `${crumb(t, on === '' ? '' : on === 'takimlar' ? 'takimlar' : on)}
    <div class="row noprint" style="gap:6px;margin-bottom:8px">${[['', t.groupId ? 'Kategori bilgileri' : 'Turnuva bilgileri'], ['takimlar', 'Takımlar'], ['esame', 'Maça çıkış listesi'], ['tur', 'Turlar'], ['cikti', 'Çıktılar']].map(([k, l]) => `<a class="b ${on === k ? '' : 'sec'} sm" href="#/takim/${t.id}${k ? '/' + k : ''}">${l}</a>`).join('')}<a class="b sec sm" href="#/kart/${t.id}">Kartlar</a><a class="b sec sm" href="#/sorgu/${t.id}">UKD/ELO</a></div>${A.tmArchBanner(t)}`;

  function list() {
    const STF = A.stState.tm, gs = A.tmGroups(), cnt = { aktif: 0, tamamlandi: 0, arsiv: 0 }; gs.forEach(g => { cnt[g.st]++; });
    const F = STF.f, stamp = (g) => Math.max.apply(null, g.ms.map(m => (g.st === 'arsiv' ? m.archivedAt : g.st === 'tamamlandi' ? m.completedAt : m.created) || m.updated || m.created || 0));
    const lst = gs.filter(g => g.st === F).sort((a, b) => stamp(b) - stamp(a));
    const cntT = (t) => `${t.teams.length} takım · ${t.teams.reduce((n, m) => n + m.players.length, 0)} sporcu`;
    const card = (g) => { const ms = g.ms, f = ms[0], grp = !!(f.groupId && members(f.groupId).length), key = g.key;
      return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><h3 style="margin:0"><a href="#/takim/${grp ? 'grup/' + key : f.id + '/bilgi'}">${esc(grp ? mainName(f) : f.info.name)}</a></h3><span class="row tight">${A.tmStatusPill(g.st)}<button class="b sm sec" data-act="tmBackup" data-a="${key}">Yedek</button>${g.st === 'arsiv' ? `<button class="b sm sec" data-act="tmSetSt" data-a="${key}|aktif">Arşivden çıkar</button>` : `<button class="b sm sec" data-act="tmSetSt" data-a="${key}|arsiv">Arşive taşı</button>`}${grp ? `<button class="b sm sec" data-act="tmDelGroup" data-a="${key}">Tümünü sil</button>` : `<button class="b sm sec" data-act="tmDel" data-a="${f.id}">Sil</button>`}</span></div>
        <div class="muted">${esc(Tm.trDate(f.info.date))}${f.info.place ? ' · ' + esc(f.info.place) : ''}</div>
        <div class="tblw"><table><tr><th>Kategori</th><th>Takım / sporcu</th><th>Durum</th><th></th></tr>${ms.map(m => `<tr><td><a href="#/takim/${m.id}">${esc(grp ? (m.info.kategori || m.info.name) : m.info.name)}</a></td><td>${cntT(m)}</td><td>${m.started ? m.rounds.length + '/' + m.settings.rounds + ' tur' : 'başlamadı'}</td><td>${grp ? `<button class="b sm sec" data-act="tmDel" data-a="${m.id}">Sil</button>` : ''}</td></tr>`).join('')}</table></div></div>`; };
    return `<h2>Takım turnuvaları</h2>
    ${A.statCards('tm', cnt)}
    <div class="card"><h3>Yeni takım turnuvası</h3><p class="muted" style="margin-top:0">Yönerge PDF’sinden turnuva bilgilerini, kategorileri ve zaman çizelgesini alın; takımları ve sporcuları Excel’den ya da elle ekleyin. Her kategori ana turnuvanın altında ayrı yönetilir.</p>
      <a class="b" href="#/takim/yeni">+ Yeni takım turnuvası</a></div>
    <h3>${A.stTitle('tm')} <small class="muted">${lst.length}</small></h3>
    ${window.Model.pickRecent(lst, STF.all, 10).map(card).join('')}${lst.length ? '' : `<div class="note">${gs.length ? 'Bu durumda takım turnuvası yok. Yukarıdaki kartlardan başka bir durumu seçebilirsiniz.' : 'Henüz takım turnuvası yok.'}</div>`}
    ${A.moreBtn('tm', lst.length)}`;
  }
  /** Ana turnuva sayfası: genel bilgiler (tüm kategoriler için ortak) + kategori listesi. */
  function mainPage(gid) {
    const ms = members(gid); if (!ms.length) return '<div class="note err">Ana turnuva bulunamadı.</div><a class="b" href="#/takim">← Takım turnuvaları</a>';
    const f = ms[0], pend = (t) => Tm.ageIssues(t).filter(x => x.ok == null).length;
    return `<p class="noprint"><a href="#/takim">← Takım turnuvaları</a></p>${A.tmArchBanner(f)}<h2>${esc(mainName(f))}</h2>
    <div class="card"><h3>Kategoriler</h3><div class="tblw"><table><tr><th>Kategori</th><th>Doğum aralığı</th><th>Takım</th><th>Sporcu</th><th>Durum</th><th></th></tr>${ms.map(m => `<tr><td><b>${esc(m.info.kategori)}</b></td><td>${esc(Tm.trDate(m.info.birthMin) || '…')} – ${esc(Tm.trDate(m.info.birthMax) || '…')}</td><td>${m.teams.length}</td><td>${m.teams.reduce((n, x) => n + x.players.length, 0)}</td>
      <td>${m.started ? m.rounds.length + '/' + m.settings.rounds + ' tur' : 'başlamadı'}${pend(m) ? ` <b style="color:#b00020">· ${pend(m)} yaş kararı</b>` : ''}</td><td><a class="b sm" href="#/takim/${m.id}">Aç →</a></td></tr>`).join('')}</table></div>
      <p class="muted">Genel bilgilerde yapılan değişiklikler (ad, tarih, yer, program, tur tablosu) tüm kategorilere uygulanır.</p></div>
    ${A.tmStatusBox(f, gid)}${A.tmAddCatCard(ms)}${A.tmMainInfo(ms)}`;
  }

  const ageBox = (t, actName) => { actName = actName || 'tmAge';
    const iss = Tm.ageIssues(t).filter(x => x.ok == null); if (!iss.length) return '';
    return `<div class="note err"><b>Yaş aralığı dışında sporcu (${iss.length})</b> – kategori doğum aralığı: ${esc(Tm.trDate(t.info.birthMin) || '…')} – ${esc(Tm.trDate(t.info.birthMax) || '…')}
      <div class="muted">Karşılaştırma yönergedeki doğum aralığıyla yapılır. Kategoriden <b>1 yaş küçük</b> sporcu ancak velinin izni ve <b>terfi lisansı</b> ile oynayabilir (Esaslar md.2: Küçükler/Yıldızlar için ortaokul, Gençler için lise öğrencisi olması şart); hakem lisansı kontrol edip onaylar. Terfi eden sporcu o yıl alt kategoride yarışamaz. Daha küçük veya büyük sporcu oynayamaz.</div>
      <div class="tblw"><table>${iss.map(x => `<tr><td>${esc(x.team.name)}</td><td>${esc(x.player.name)}</td><td>${esc(Tm.trDate(x.player.birth || x.player.birthYear))}</td>
      <td>${x.kind === 'young' ? `<b>Küçük (terfi)</b></td><td><button class="b sm" data-act="${actName}" data-a="${x.team.id}|${x.player.id}|1">Terfi onayla (kontrol et)</button> ` : `<b>${x.kind === 'toofar' ? 'Kategoriden 1 yaştan fazla küçük – oynayamaz' : 'Büyük – oynayamaz'}</b></td><td>`}<button class="b sm sec" data-act="${actName}" data-a="${x.team.id}|${x.player.id}|0">Listeden çıkar</button></td></tr>`).join('')}</table></div></div>`;
  };

  /** Kategori bilgi sayfasının üstü: eşleme tipi, tur sayısı ve tur tarihleri (turnuva başladıysa eşleme/sonuç durumu). */
  function infoTop(t) {
    const E = window.TeamEngine, act = Tm.activeTeams(t).length, pl = act >= 2 ? E.plan(act) : null, type = t.started ? t.settings.system : (pl && pl.type), rounds = t.started ? t.settings.rounds : (pl && pl.rounds),
      sch = (t.info.schedule || []).filter(e => e.round > 0).slice().sort((a, b) => a.round - b.round || (a.d || '').localeCompare(b.d || '')),
      st = (r) => { const R = t.rounds[r - 1]; return !R ? '<span class="muted">eşlenmedi</span>' : Tm.resultsComplete(R) ? '✔ sonuçlar girildi' : 'eşlendi, sonuç bekleniyor'; },
      row = (r, e) => `<tr><td><b>${r}. tur</b></td><td>${e ? esc(Tm.trDate(e.d)) : '<span class="muted">—</span>'}</td><td>${e ? esc([e.t, e.t2].filter(Boolean).join(' – ')) : ''}</td><td>${t.started ? st(r) : ''}</td></tr>`;
    const byRound = new Map(sch.map(e => [e.round, e])), nr = rounds || 0, list = [];
    for (let r = 1; r <= Math.max(nr, ...sch.map(e => e.round), 0); r++) list.push(row(r, byRound.get(r)));
    return `<div class="card"><h3 style="margin-top:0">Kategori bilgileri</h3>
      <table style="width:auto"><tr><td class="muted" style="padding-right:14px">Eşleme tipi</td><td><b>${type ? esc(SYS[type] || type) : '—'}</b>${t.started ? '' : ' <span class="muted">(takım sayısına göre, yönerge 8.2)</span>'}</td></tr>
      <tr><td class="muted">Tur sayısı</td><td><b>${rounds || '—'}</b>${t.started ? ` <span class="muted">· ${t.rounds.length} tur eşlendi</span>` : ''}</td></tr>
      <tr><td class="muted">Takım</td><td><b>${act}</b> aktif${t.teams.length !== act ? ` <span class="muted">(${t.teams.length - act} takım turnuvada değil)</span>` : ''}</td></tr></table>
      ${list.length ? `<div class="tblw" style="margin-top:8px"><table><tr><th>Tur</th><th>Tarih</th><th>Saat</th><th>Durum</th></tr>${list.join('')}</table></div>` : '<p class="muted" style="margin:8px 0 0">Tur tarihleri girilmemiş (ana turnuva sayfasındaki program bölümünden girilir).</p>'}</div>`;
  }
  function bilgi(t) {
    const n = t.teams.length, pc = t.teams.reduce((a, m) => a + m.players.length, 0), iss = Tm.ageIssues(t), pend = iss.filter(x => x.ok == null).length, ok = iss.filter(x => x.ok).length;
    return `${tabs(t, '')}${infoTop(t)}${A.tmStatusBox(t)}<div class="card"><b>${n}</b> takım · <b>${pc}</b> sporcu · ${t.started ? '<b>' + t.rounds.length + '/' + t.settings.rounds + '</b> tur eşlendi' : 'turnuva henüz başlamadı'}${ok ? ` · <b>${ok}</b> terfi onaylı` : ''}${pend ? ` · <b style="color:#b00020">${pend} yaş kararı bekliyor</b>` : ''}</div>
    ${ageBox(t)}${t.groupId && members(t.groupId).length ? `<div class="card"><h3>${esc(t.info.kategori)}</h3><p class="muted" style="margin:0">Doğum aralığı: <b>${esc(Tm.trDate(t.info.birthMin) || '…')} – ${esc(Tm.trDate(t.info.birthMax) || '…')}</b>${t.info.femaleOnly ? ' · yalnız kız sporcular' : ' · kız ve erkek sporcular'}. Turnuvanın genel bilgileri (tarih, yer, program, tur tablosu) <a href="#/takim/grup/${t.groupId}">ana turnuva sayfasındadır</a>.</p></div>` : A.tmInfoTab(t)}${tbCard(t)}${rulesCard(t)}`;
  }
  function tbCard(t) {
    const on = Tm.tbOrder(t), eng = window.TeamEngine, off = eng.TB_KEYS.filter(k => !on.includes(k)), warn = [], ui = uiOf(t);
    if (on.includes('bh1') && !on.includes('bh')) warn.push('Buchholz -1 kullanılıyorsa önce Buchholz da seçilmeli (alt bileşenler sırasıyla uygulanır).');
    if (on.includes('bh1') && on.includes('bh') && on.indexOf('bh1') < on.indexOf('bh')) warn.push('Buchholz -1, Buchholz’dan önce uygulanmamalı.');
    if (on.includes('bc') && !on.includes('gp')) warn.push('Masa sayısı (BC), yalnız oyun puanları (OP) eşit olan takımlar arasında anlamlıdır; BC’den önce Masa puanı (OP) kullanmanız önerilir.');
    const opt = (k, sel) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(Tm.TB_LABEL[k])}</option>`;
    const btn = (op, lab, extra) => `<button class="b sm sec" style="display:block;width:100%;margin:0 0 6px" data-act="tmTb" data-a="|${op}" ${extra || ''}>${lab}</button>`;
    return `<div class="card"><h3>Eşitlik bozma (Swiss-Manager’daki gibi)</h3><div class="note info">Takımlar önce <b>maç puanına [13]</b> (2-1-0) göre sıralanır. Eşitlikte sağdaki <b>Kullanılan</b> listesi yukarıdan aşağıya uygulanır; hepsi eşitse kura (başlangıç sırası) geçerlidir. Soldan bir ölçüt seçip <b>Ekle</b>’ye basın; sağdan seçip geri alın ya da sırasını değiştirin.</div>
      ${warn.length ? `<div class="note warn">${warn.map(esc).join('<br>')}</div>` : ''}
      <div class="row" style="align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div style="flex:1 1 300px"><label><b>Kullanılabilir eşitlik bozmalar</b></label><select id="tb_av" size="12" style="width:100%">${off.map(k => opt(k, ui.tbAv)).join('')}</select></div>
        <div style="flex:0 0 190px;padding-top:22px">${btn('add', 'Ekle →', off.length ? '' : 'disabled')}${btn('del', '← Eşitlik bozmayı geri al', on.length ? '' : 'disabled')}${btn('up', 'Satır −1 (yukarı)', on.length ? '' : 'disabled')}${btn('down', 'Satır +1 (aşağı)', on.length ? '' : 'disabled')}${btn('clear', 'Tüm eşitlik bozmaları sil', on.length ? '' : 'disabled')}</div>
        <div style="flex:1 1 300px"><label><b>Kullanılan (sıralama buna göre alınır)</b></label><select id="tb_us" size="12" style="width:100%"><option disabled>Maç puanı (2 galibiyet, 1 beraberlik, 0 yenilgi) [13]</option>${on.map((k, i) => `<option value="${k}" ${ui.tbUs === k ? 'selected' : ''}>${i + 1}. ${esc(Tm.TB_LABEL[k])}</option>`).join('')}</select></div>
      </div>
      <div class="row tight" style="margin-top:8px"><button class="b sm sec" data-act="tmTb" data-a="|isvicre">Yönerge sırası (İsviçre)</button><button class="b sm sec" data-act="tmTb" data-a="|berger">Yönerge sırası (Berger)</button><span class="muted">Berger’de yönerge 3.2: Aralarındaki maç → Masa eşitlik bozma. Değişiklik yalnız sıralamayı etkiler.</span></div></div>
    <div class="card"><h3>Takım gücü (Rtg-Ø)</h3><label>Rtg-Ø için en düşük ELO/UKD <input id="tm_minr" type="number" min="0" step="50" value="${t.settings.minRating}" style="width:90px" data-act="tmMinR" ${t.started ? 'disabled' : ''}></label> <span class="muted">Ratingi olmayan (veya bundan düşük) sporcu, takım gücü ve başlangıç sırası hesabında bu değerle sayılır (SM varsayılanı 1000). Değişince başlangıç sırası yeniden hesaplanır (elle verilenler korunur).</span></div>`;
  }
  const trio = (t) => (t.info.sysTable && t.info.sysTable.length ? t.info.sysTable : [{ min: 2, max: 4, type: 'cift-berger', rMin: 2, rMax: 6 }, { min: 5, max: 8, type: 'berger', rMin: 5, rMax: 7 }, { min: 9, max: 16, type: 'isvicre', rMin: 5, rMax: 5 }, { min: 17, max: null, type: 'isvicre', rMin: 6, rMax: 6 }]);
  /** Yönerge + Satranç Spor Dalı Uygulama Esasları özeti (salt okunur). */
  function rulesCard(t) {
    const s = t.settings, i = t.info, one = t.teams.length === 1;
    return `<div class="card"><h3>Uygulanan kurallar <small class="muted">(yönerge + Okul Sporları Satranç Uygulama Esasları)</small></h3>
    ${one ? '<div class="note info">Kategoride yalnız <b>bir takım</b> var: Esaslar 4.2.3 gereği takım bir üst yarışmaya yükselme hakkı kazanır; eşleme yapılmaz.</div>' : ''}
    <ul style="margin:6px 0;padding-left:20px;line-height:1.55">
      <li><b>Kadro:</b> ana listede ${s.minPlayers}–${s.maxPlayers} sporcu (4 asil + en çok 2 yedek); ana liste sırası turnuva sonuna kadar değişmez; ratingi olmayanlar katılım formundaki sırayla geçerlidir (Esaslar 4.1.4, md.9).</li>
      <li><b>Takım gücü:</b> en yüksek 4 sporcunun (UKD/ELO'dan büyüğü) ortalaması; liste, teknik toplantı günündeki güncel UKD/ELO ile değerlendirilir (4.1.2–4.1.3).</li>
      <li><b>Kategori:</b> <i>Genel</i> kategori yalnız kız, yalnız erkek veya karma olabilir; <i>Kız</i> kategorisi yalnız kızlardan oluşur. Sporcu hangi kategoride (genel/kız) başladıysa üst aşamalarda da orada yarışır.</li>
      <li><b>Sistem (4.2.1–4.2.2):</b> ${trio(t).map(x => `${x.min}${x.max ? '–' + x.max : '+'} takım: ${({ 'cift-berger': 'çift tur Berger', berger: 'Berger', isvicre: 'İsviçre' })[x.type]} ${x.rMin}${x.rMax !== x.rMin ? '–' + x.rMax : ''} tur`).join('; ')} (rakamlar asgari tur sayısıdır).</li>
      <li><b>Maça çıkış listesi:</b> turdan ${i.lineupMin || 30} dk önce verilir; ana liste sırası bozulmadan 4 sporcu işaretlenir. Süresinde verilmezse 1. turda ilk dört, sonraki turlarda önceki turun dördü oynar (4.3).</li>
      <li><b>Eksik sporcu:</b> en çok 1 eksikle maça başlanır; 2+ eksikte ${i.forfeitMin || 15} dk sonra takım hükmen yenik. İki tur gelmeyen sporcu listeden düşer; iki turda hükmen yenilen takım turnuvadan çıkar (4.4).</li>
      <li><b>Eşitlik bozma:</b> Maç puanı (2-1-0) → ${Tm.tbOrder(t).map(k => Tm.TB_LABEL[k]).join(' → ') || '—'} → kura (başlangıç sırası). Ölçütleri yukarıdaki "Eşitlik bozma ölçütleri" kartından seçip sıralayabilirsiniz.</li>
      <li><b>İtiraz:</b> itiraz kurulu yoktur; başhakemin kararı kesindir. İtiraz, ilgili turun bitiminden ${i.appealMin || 15} dk içinde yazılı olarak başhakeme yapılır.</li>
      <li><b>Yanda bulundurulacak evrak:</b> T.C. kimlik kartı/nüfus cüzdanı, öğrenci sporcu lisansı, esame listesi (il dışı için Mülki Amir Onayı ve Kafile Listesi).</li>
    </ul></div>`;
  }

  A.tmAgeBox = ageBox;
  /** Terfi onayı: sporcunun bilgileri gösterilir, hakem belgeleri kontrol edip işaretler; hepsi işaretlenince onaylanır ve kayıt uyarısı kapanır. */
  A.tmAgeDialog = (t, tid, pid, done) => {
    const m = t.teams.find(x => x.id === tid), p = m && m.players.find(x => x.id === pid); if (!p) return;
    const lvl = /gen[cç]/i.test(t.info.kategori) ? 'lise' : /minik/i.test(t.info.kategori) ? 'ilkokul' : 'ortaokul', yr = (p.birth || '').slice(0, 4) || p.birthYear;
    A.dialog(`<h3>Terfi onayı – ${esc(p.name)}</h3>
      <table style="width:100%"><tr><td class="muted">Takım</td><td><b>${esc(m.name)}</b></td></tr><tr><td class="muted">Doğum tarihi</td><td><b>${esc(Tm.trDate(p.birth || p.birthYear))}</b></td></tr><tr><td class="muted">T.C. No</td><td>${esc(p.tc || '—')}</td></tr>
      <tr><td class="muted">Kategori</td><td>${esc(t.info.kategori)}: ${esc(Tm.trDate(t.info.birthMin) || '…')} – ${esc(Tm.trDate(t.info.birthMax) || '…')}</td></tr><tr><td class="muted">Fark</td><td>Kategorinin son doğum yılından <b>${yr && t.info.birthMax ? (+yr - +t.info.birthMax.slice(0, 4)) + ' yıl' : '?'} küçük</b> (terfi en çok 1 yaş)</td></tr></table>
      <p class="muted">Kontrol edip işaretleyin; hepsi işaretlenince onaylayabilirsiniz.</p>
      <label class="chk"><input type="checkbox" class="agc"> Velinin yazılı izni var</label>
      <label class="chk"><input type="checkbox" class="agc"> Terfi lisansı (Spor Bilgi Sistemi) kontrol edildi, doğum tarihi kimlikle uyuşuyor</label>
      <label class="chk"><input type="checkbox" class="agc"> Öğrenci ${lvl} kademesinde öğrenim görüyor</label>
      <label class="chk"><input type="checkbox" class="agc"> Bu eğitim yılında alt kategoride yarışmıyor</label>
      <div class="row tight" style="margin-top:12px"><button class="b" id="ag_ok" disabled>Terfiyi onayla</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      const boxes = Array.from(d.querySelectorAll('.agc')), ok = d.querySelector('#ag_ok');
      boxes.forEach(b => { b.onchange = () => { ok.disabled = !boxes.every(x => x.checked); }; });
      ok.onclick = () => { try { Tm.ageDecision(t, tid, pid, true); d.close(); done(); } catch (e) { A.toast(e.message, 5000); } };
    });
  };

  /** Takımlar sayfası işlem hücresi: eşleme öncesi sil; sonrası (İsviçre) turnuvadan çek / geri al. */
  function teamAction(t, m) {
    if (!t.started) return `<button class="b sm sec" data-act="tmTeamDel" data-a="${m.id}">Takımı sil</button>`;
    if (m.withdrawn) return `<b>${m.wdWhy === 'cekildi' ? 'Çekildi' : 'Çıkarıldı'}</b> <span class="muted">(${m.wdRound || 0}. turdan sonra)</span>${Tm.canReinstate(t, m) ? ` <button class="b sm sec" data-act="tmTeamUnWd" data-a="${m.id}">Geri al</button>` : ''}`;
    return t.settings.system === 'isvicre' ? `<button class="b sm sec" data-act="tmTeamWd" data-a="${m.id}">Turnuvadan çek</button>` : '<span class="muted">Berger’de çekilme yok</span>';
  }
  function detail(t) {
    const warn = Tm.validate(t).filter(w => !/kategori(den| aralığından)/.test(w)), n = t.teams.length;
    const rows = t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)).map(m => `<tr>
      <td><input type="number" min="1" max="${n}" value="${m.tpn}" style="width:64px" data-act="tmTpn" data-a="${m.id}" aria-label="Başlangıç sırası">${m.tpnManual ? ' <span class="muted" title="Elle verildi">✎</span>' : ''}</td>
      <td><b>${esc(m.name)}</b><div class="muted">${esc(m.coach || '')}${Tm.captainNameFor(t, curRound(t), m) ? ' · Kaptan: ' + esc(Tm.fullName(Tm.captainNameFor(t, curRound(t), m))) : ''}${m.district ? ' · ' + esc(m.district) : ''}</div></td>
      <td>${fmt1(Tm.strength(m, t.settings.minRating))}</td><td>${m.players.length}</td>
      <td><details class="tmpl"><summary>Sporcular</summary><ol style="margin:4px 0;padding-left:20px">${m.players.map(p => `<li>${esc(p.name)}${m.captainId === p.id ? ' <b title="Kaptan">(K)</b>' : ''} <span class="muted">${Tm.rating(p) || 'Reytingsiz'}</span>${t.started ? '' : ` <button class="b sm sec" data-act="tmRem" data-a="${m.id}|${p.id}" title="Ana listeden sil; altındaki sporcular bir yukarı kayar">Sil</button>`}</li>`).join('')}</ol></details></td>
      <td style="white-space:nowrap">${teamAction(t, m)}</td></tr>`).join('');
    return `${tabs(t, 'takimlar')}
    ${A.tmImportCard(t)}${t.teams.length ? `<div class="card noprint"><h3>Sporcu ekle</h3><div class="row tight"><select id="na_team" style="min-width:200px">${t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)).map(m => `<option value="${m.id}">${esc(m.name)} (${m.players.length}/${t.settings.maxPlayers})</option>`).join('')}</select><input id="na_n" placeholder="Ad Soyad" style="width:200px"><input id="na_t" placeholder="T.C. No" style="width:120px"><input id="na_b" placeholder="Doğum gg.aa.yyyy" style="width:130px"><input id="na_u" type="number" placeholder="UKD" style="width:80px"><input id="na_e" type="number" placeholder="ELO" style="width:80px"><button class="b" data-act="tmAddSel">Sporcu ekle</button></div></div>` : ''}${`<div class="card"><h3>Takım ekle</h3><div class="row frm"><div style="flex:2 1 220px"><label>Okul / takım adı *</label><input id="te_name"></div><div><label>Antrenör</label><input id="te_coach"></div><div><label>Kaptan</label><input id="te_cap"></div><div><label>İlçe</label><input id="te_dist"></div><div><label>Telefon</label><input id="te_tel"></div></div>
      <button class="b" data-act="tmTeamAdd" style="margin-top:8px">Takımı ekle</button> <span class="muted">${t.started ? 'Turnuva başladıktan sonra eklenen takım başlangıç sırasının sonuna yazılır ve sonraki turdan itibaren eşlenir.' : 'Takım silinirse bağlı sporcuları da turnuvadan çıkar.'}</span></div>`}
    <div class="card"><b>${n}</b> takım · <b>${t.teams.reduce((a, m) => a + m.players.length, 0)}</b> sporcu
      <span class="muted"> · Takım gücü = ratingli en yüksek en çok 4 sporcunun (UKD/ELO'dan büyüğü) ortalaması (ratingli sayısına bölünür, yuvarlanır); eşitlikte alfabetik.</span>
      <div style="margin-top:8px"><button class="b sec sm" data-act="tmReseed">Başlangıç sırasını hesapla (elle verilenleri sıfırla)</button> <span class="muted">Esame/yaş işlemleri bittikten sonra, ilk turdan önce bir kez yapın; esame değişiklikleri sırayı kendiliğinden değiştirmez.</span></div></div>
    ${ageBox(t)}
    ${warn.length ? `<div class="note err"><b>Kayıt uyarıları (${warn.length})</b><ul>${warn.slice(0, 40).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '<div class="note ok">Kayıt kontrolünde sorun bulunmadı.</div>'}
    <div class="card noprint"><button class="b sm sec" data-act="tmToggleAll" data-a="1">Tüm sporcuları aç</button> <button class="b sm sec" data-act="tmToggleAll" data-a="0">Tümünü kapat</button></div>
    <div class="card"><div class="tblw"><table><tr><th>Sıra (TPN)</th><th>Takım</th><th>Güç</th><th>Sporcu</th><th>İşlem</th></tr>${rows}</table></div>
      <p class="muted" style="margin:8px 0 0">${t.started ? 'Eşleme yapıldığı için takım ve sporcu silinemez. <b>İsviçre</b> sisteminde takım <b>Turnuvadan çek</b> ile sonraki turlardan çıkarılır; oynanmış ve eşlenmiş maçlarına dokunulmaz, sıralamada kalır. Çekilmeyi, sonraki tur eşlenmediyse geri alabilirsiniz.' : 'Eşleme yapılana kadar takım silinebilir (sporcuları da silinir); sporcu silinirse altındaki sporcular bir yukarı kayar. İlk eşlemeden sonra silme kapanır, İsviçre sisteminde takım turnuvadan çekilebilir.'}</p></div>`;
  }

  /* ---------------- Esame listesi güncelleme ---------------- */
  const UI = {};   // turnuva başına: seçili takım, seçili tur (yalnız ekran durumu)
  const uiOf = (t) => (UI[t.id] = UI[t.id] || { team: '', round: 0 });
  const curRound = (t) => { const n = t.rounds.length; return !t.started ? 1 : n && !Tm.resultsComplete(t.rounds[n - 1]) ? n : Math.min(n + 1, t.settings.rounds || n + 1); };
  const tfield = (m, f, lab, w) => `<div style="flex:1 1 ${w}px;min-width:${Math.min(w, 160)}px"><label>${lab}</label><input value="${esc(m[f] || '')}" style="width:100%;box-sizing:border-box" data-act="tmTeamEdit" data-a="${m.id}|${f}"></div>`;
  function teamPicker(t, ui) {
    const ms = t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999));
    return `<div class="card noprint"><b>Takım seç:</b> <button class="b sm ${ui.team ? 'sec' : ''}" data-act="tmEsTeam" data-a="">Tümü</button> ${ms.map(m => `<button class="b sm ${ui.team === m.id ? '' : 'sec'}" data-act="tmEsTeam" data-a="${m.id}" style="margin:2px">${m.tpn ? m.tpn + '. ' : ''}${esc(m.name)}</button>`).join('')}</div>`;
  }
  function teamDetail(t, m) {
    return `<div class="card"><h3 style="margin-top:0">${esc(m.name)} <span class="muted">${m.tpn ? m.tpn + '. sıra' : ''} · güç ${fmt1(Tm.strength(m, t.settings.minRating))} · ${m.players.length} sporcu</span></h3>
      <div class="row frm">${tfield(m, 'name', 'Okul / takım adı', 300)}${tfield(m, 'coach', 'Sorumlu öğretmen', 180)}<div style="flex:1 1 180px;min-width:160px"><label>Kaptan (varsayılan)</label><select data-act="tmCapSel" data-a="${m.id}" style="width:100%;box-sizing:border-box"><option value="">— seçin —</option>${m.players.map(p => `<option value="${p.id}" ${m.captainId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>${tfield(m, 'district', 'İlçe', 120)}${tfield(m, 'tel', 'Cep telefonu', 130)}</div>
      <div class="row tight noprint" style="margin:6px 0"><button class="b sm" data-act="tmPrintR" data-a="${curRound(t)}|${m.id}">${curRound(t)}. tur maça çıkış (esame) listesini yazdır</button> <button class="b sm sec" data-act="tmCapCard" data-a="${m.id}">${curRound(t)}. tur kaptan kartını yazdır</button></div>
      <p class="muted">Kategori: ${esc(t.info.kategori || '-')} · doğum aralığı ${esc(Tm.trDate(t.info.birthMin) || '…')} – ${esc(Tm.trDate(t.info.birthMax) || '…')}</p></div>`;
  }
  /** Seçili turun kadro (maça çıkış) listesi: eşlenmiş turda düzenlenebilir, eşlenmemişte varsayılan önizleme. */
  function roundLineups(t, ui, teams) {
    const rc = curRound(t), r = ui.round || rc, maxR = Math.max(t.rounds.length + 1, 1), opts = Array.from({ length: Math.min(maxR, t.settings.rounds || maxR) }, (_, i) => i + 1).map(i => `<option value="${i}" ${i === r ? 'selected' : ''}>${i}. tur${i === rc ? ' (şimdiki)' : ''}</option>`).join('');
    const R = t.rounds[r - 1], ev = (t.info.schedule || []).find(e => e.round === r);
    const body = teams.map(m => {
      const slots = R ? (R.lineups && R.lineups[m.id]) : null, plays = R ? [].concat(...R.pairings.map(p => [p.w, p.b]), R.byes || []).includes(m.id) : true;
      if (R && !plays) return `<div style="padding:6px 0;border-top:1px solid #ddd"><b>${esc(m.name)}</b> <span class="muted">bu turda oynamıyor</span></div>`;
      const cur = slots || Tm.defaultSlots(t, r, m.id), el = R ? Tm.eligible(t, m.id, r) : m.players;
      const sel = [0, 1, 2, 3].map(k => `<div><label>${k + 1}. masa</label><select ${R && !Tm.roundLocked(t, r, m.id) ? `data-act="tmLineup" data-a="${r}|${m.id}|${k}"` : 'disabled'}><option value="">— (eksik)</option>${m.players.map((x, j) => `<option value="${x.id}" ${cur[k] === x.id ? 'selected' : ''} ${el.some(e => e.id === x.id) ? '' : 'disabled'}>${j + 1}. ${esc(x.name)}${Tm.captainIdFor(t, r, m) === x.id ? ' (K)' : ''}${el.some(e => e.id === x.id) ? '' : ' (çıkamaz)'}</option>`).join('')}</select></div>`).join('');
      const res = m.players.filter(x => !cur.includes(x.id)).map(x => esc(x.name)).join(', '), ck = Tm.checkLineup(t, r, m.id);
      const badge = ck.errors.length ? `<span class="note warn" style="padding:2px 8px">✖ Uygun değil</span>` : `<span style="color:#1b7a3a;font-weight:bold">✔ Uygun</span>`;
      return `<div style="padding:8px 0;border-top:1px solid #ddd"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><b>${esc(m.name)}</b> ${badge}<button class="b sm sec" data-act="tmPrintR" data-a="${r}|${m.id}" ${ck.errors.length ? 'title="Liste uygun olmadığı için yazdırılamaz"' : ''}>Bu takımı yazdır</button></div>${ck.errors.map(x => `<div style="color:#b00020">✖ ${esc(x)}</div>`).join('')}${ck.warnings.map(x => `<div class="muted">⚠ ${esc(x)}</div>`).join('')}
        <div class="row">${sel}</div><div class="muted">Yedek: ${res || '-'}</div></div>`;
    }).join('');
    return `<div class="card"><h3>Maça çıkış listesi (tur bazında)</h3><div class="row noprint"><div><label>Tur</label><select data-act="tmEsRound">${opts}</select></div>${ev ? `<div class="muted">${Tm.trDate(ev.d)} ${esc(ev.t)} · liste turdan ${t.info.lineupMin || 30} dk önce verilir</div>` : ''}<div><button class="b" data-act="tmPrintR" data-a="${r}|">${teams.length === 1 ? 'Yazdır' : 'Tüm takımları yazdır'}</button> <button class="b sec" data-act="tmPrintBlank">Boş form yazdır</button></div></div>
      ${(() => { const bad = teams.filter(m => !R || [].concat(...R.pairings.map(p => [p.w, p.b]), R.byes || []).includes(m.id)).filter(m => Tm.checkLineup(t, r, m.id).errors.length); return bad.length ? `<div class="note warn">✖ ${bad.length} takımın maça çıkış listesi kurallara uygun değil; düzelene kadar yazdırılamaz: ${esc(bad.map(m => m.name).join(', '))}</div>` : '<div class="note info">✔ Tüm maça çıkış listeleri kurallara uygun (kadro ana liste sırasında, masaya çıkmayan sporcu yok).</div>'; })()}
      ${R ? '' : '<p class="muted">Bu tur henüz eşlenmedi: varsayılan kadro gösteriliyor (değişiklik tur eşlendikten sonra yapılır).</p>'}${body}</div>`;
  }

  function esame(t) {
    const ui = uiOf(t), sel = ui.team && t.teams.find(x => x.id === ui.team), shown = sel ? [sel] : t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999));
    const inp = (m, p, f, w, type) => `<input ${type ? 'type="' + type + '"' : ''} value="${esc(f === 'birth' ? Tm.trDate(p.birth || '') : (p[f] || ''))}" ${f === 'birth' ? 'placeholder="gg.aa.yyyy"' : ''} style="width:${w}px" data-act="tmEdit" data-a="${m.id}|${p.id}|${f}" aria-label="${f}">`;
    const rr = ui.round || curRound(t);
    const teams = shown.map(m => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">${esc(m.name)} <span class="muted">(${m.players.length}/${t.settings.maxPlayers})</span></h3><span><button class="b sm sec" ${Tm.roundLocked(t, rr, m.id) ? 'disabled' : ''} data-act="tmReset" data-a="${rr}|${m.id}" title="${rr}. tur listesini ana listedeki ilk dörde döndürür">Başlangıca dön</button> <button class="b sm sec" data-act="tmCapCard" data-a="${m.id}">${rr}. tur kaptan kartı</button>${t.started ? '' : ` <button class="b sm sec" data-act="tmTeamDel" data-a="${m.id}">Takımı sil</button>`}</span></div>
      ${Tm.roundLocked(t, rr, m.id) ? `<div class="note warn">${rr}. turun sonuçları girildiği için bu takımın ${rr}. tur maça çıkış listesi değiştirilemez (yazdırılabilir).</div>` : ''}<div class="tblw"><table><tr><th>Sıra (bu tur)</th><th title="Ana listedeki sıra (Excel Masa sırası)">B.No</th><th>${rr}. tur</th><th>Ad Soyad</th><th title="Bu turun kaptanı">K</th><th>T.C. No</th><th>Doğum</th><th>UKD</th><th>ELO</th><th></th></tr>
      ${Tm.roundOrder(t, rr, m.id).map((p, i) => { const R = t.rounds[rr - 1], sl = (R && R.lineups && R.lineups[m.id]) || Tm.defaultSlots(t, rr, m.id), pos = sl.indexOf(p.id), sr = Tm.startRank(m, p);
        return `<tr><td>${i + 1}${i >= 4 ? ' <span class="muted">(yedek)</span>' : ''}</td><td>${sr}${sr !== i + 1 ? ' <b title="Ana liste rating sırasına uymuyor">⚠</b>' : ''}</td><td>${pos >= 0 ? `<b>${pos + 1}. masa</b>` : '<span class="muted">yedek</span>'}</td><td>${inp(m, p, 'name', 220)}</td>
        <td><input type="radio" name="cap_${m.id}" style="width:auto" data-act="tmCap" data-a="${m.id}|${p.id}|${rr}" ${Tm.roundLocked(t, rr, m.id) ? 'disabled ' : ''}${Tm.captainIdFor(t, rr, m) === p.id ? 'checked' : ''} aria-label="${rr}. tur kaptanı"></td><td>${inp(m, p, 'tc', 120)}</td><td>${inp(m, p, 'birth', 100)}${Tm.ageIssue(t.info, p) ? (p.ageOk ? ' <span title="Terfi onaylı">✔ terfi</span>' : ' <b title="Yaş aralığı dışında">⚠</b>') : ''}</td>
        <td>${inp(m, p, 'ukd', 90, 'number')}</td><td>${inp(m, p, 'elo', 90, 'number')}</td>
        <td style="white-space:nowrap">${pos >= 0 ? `<button class="b sm sec" ${Tm.roundLocked(t, rr, m.id) ? 'disabled' : ''} data-act="tmBench" data-a="${rr}|${m.id}|${p.id}" title="${rr}. tur listesinde yedeğe al; ana listeden silinmez">Çıkar</button>` : '<span class="muted">yedek</span>'}${t.started ? '' : ` <button class="b sm sec" data-act="tmRem" data-a="${m.id}|${p.id}" title="Ana listeden tamamen sil">Sil</button>`}</td></tr>`; }).join('')}</table></div>
</div>`).join('');
    const lg = t.esame.slice().reverse().slice(0, 100);
    return `${tabs(t, 'esame')}
    <div class="note info">Ana liste değişiklikleri "esame listesi güncelleme" olarak kayıt altına alınır. Yönerge 8.1.1/8.1.4: ana liste sırası belirlendikten sonra değiştirilemez; bu ekranı turnuva başlamadan önce kullanın${t.started ? ' <b>(turnuva başladı: değişiklik kapalı)</b>' : ''}. Ana liste, kayıt (Excel Masa) sırasındadır; ratinge göre sıralanmaz. <b>Çıkar</b>, sporcuyu seçili turun maça çıkış listesinde yedeğe alır (ana listeden silmez; altındakiler bir yukarı kayar). Kaptanı <b>K</b> sütunundan işaretleyin.</div>
    ${ageBox(t)}${teamPicker(t, ui)}${sel ? teamDetail(t, sel) : ''}${roundLineups(t, ui, shown)}${teams}
    <div class="card"><h3>Değişiklik kaydı (${t.esame.length})</h3>${lg.length ? `<div class="tblw"><table>${lg.map(e => `<tr><td>${new Date(e.at).toLocaleString('tr')}</td><td>${esc(e.team)}</td><td>${esc(e.text)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Henüz değişiklik yok.</p>'}</div>`;
  }

  /* ---------------- Maça çıkış listesi (boş form ile aynı düzen) ---------------- */
  /** Maça çıkış listesi: A5 yatay (210x148 mm); A4 dikey sayfaya 2 adet üst üste. */
  function formHTML(t, m, round) {
    const blank = !m, rn = +round, R = !blank && rn && t.rounds[rn - 1], slots = !blank && rn ? ((R && R.lineups && R.lineups[m.id]) || Tm.defaultSlots(t, rn, m.id)) : null, capId = blank ? '' : Tm.captainIdFor(t, rn, m);
    const L = blank ? { boards: [], reserves: [] } : slots ? { boards: slots.map(id => m.players.find(x => x.id === id) || null), reserves: Tm.roundOrder(t, rn, m.id).filter(x => !slots.includes(x.id)) } : Tm.lineup(m), bd = L.boards.map((p, i) => ({ r: String(i + 1) + '.MASA*', p })), rs = L.reserves.slice(0, 2).map((p, i) => ({ r: (i + 1) + '.YEDEK', p }));
    while (bd.length < 4) bd.push({ r: (bd.length + 1) + '.MASA*', p: null });
    while (rs.length < 2) rs.push({ r: (rs.length + 1) + '.YEDEK', p: null });
    const row = ({ r, p }) => `<tr style="height:7.5mm"><td><b>${r}</b></td><td>${p ? esc(p.name) + (p.ageOk ? ' <b>(TERFİ*)</b>' : '') : ''}</td><td>${p ? esc(p.tc) : ''}</td><td style="text-align:center;font-size:15px"><b>${p && capId === p.id ? 'K' : ''}</b></td></tr>`;
    const dots = (x) => x ? esc(x) : '<span style="display:inline-block;min-width:60mm;border-bottom:1px dotted #000">&nbsp;</span>';
    return `<div class="tmform" style="box-sizing:border-box;width:190mm;height:134mm;overflow:hidden;border-bottom:1px dashed #888;padding:4mm 6mm 2mm;font:11px/1.3 Arial,sans-serif;color:#000;background:#fff">
      <div style="text-align:center;font-weight:bold;font-size:13px;margin-bottom:3mm">${esc(t.info.name).toLocaleUpperCase('tr')} — ${blank || !rn ? '.... ' : rn + '. '}TUR MAÇA ÇIKIŞ LİSTESİ</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1mm 8mm"><div><b>Takım Kategorisi:</b> ${esc(t.info.kategori || t.info.name)}</div><div><b>Sorumlu Öğretmen:</b> ${dots(blank ? '' : m.coach)}</div><div><b>Okul Adı:</b> ${dots(blank ? '' : m.name)}</div><div><b>Cep Tel:</b> ${dots(blank ? '' : m.tel)}</div></div>
      <table><colgroup><col style="width:24mm"><col><col style="width:38mm"><col style="width:16mm"></colgroup><tr><th>Sıra</th><th>Ad-Soyad</th><th>TC No</th><th>Kaptan</th></tr>${bd.map(row).join('')}${rs.map(row).join('')}</table>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:2mm;gap:8mm"><div style="font-size:9px;flex:1">* Ana liste sırası bozulmadan herhangi dört sporcu işaretlenir; eksik işaretlenemez. Liste, tur başlangıcından ${t.info.lineupMin || 30} dk önce verilir.${!blank && m.players.some(p => p.ageOk) ? ' <b>*TERFİ:</b> terfi lisansı hakem tarafından kontrol edilmiştir.' : ''}</div><div style="white-space:nowrap">İmza / Adı Soyadı: .......................... &nbsp; .... / .... / ${new Date().getFullYear()}</div></div></div>`;
  }
  /** A4 dikey sayfaya 2 maça çıkış listesi (üst üste). */
  function formSheets(cards) {
    const pages = []; for (let i = 0; i < cards.length; i += 2) pages.push(cards.slice(i, i + 2));
    return '<style>@page{size:A4 portrait;margin:0}.tmform table{width:100%;table-layout:fixed;border-collapse:collapse;margin:3mm 0 0}.tmform th,.tmform td{font:11px/1.2 Arial,sans-serif !important;padding:2px 4px !important;text-transform:none !important;letter-spacing:0 !important;background:#fff !important;color:#000 !important;border:1px solid #000 !important;overflow-wrap:anywhere;overflow:hidden}.tmform th{font-weight:bold !important}</style>' + pages.map(pg => `<div style="box-sizing:border-box;width:190mm;height:270mm;margin:0 auto;padding:0;page-break-after:always;break-after:page;overflow:hidden">${pg.join('')}</div>`).join('');
  }
  const TO = () => window.TeamOut;
  function cikti(t) {
    const opts = t.rounds.map((_, i) => `<option value="${i + 1}">${i + 1}. tur</option>`).join('');
    return `${tabs(t, 'cikti')}<div class="card noprint"><h3>Çıktılar</h3>${t.rounds.length ? `<div class="row"><div><label>Tur</label><select id="tm_ct">${opts}</select></div>
      <div style="flex:2 1 280px"><label>Çıktı</label><select id="tm_cc"><option value="pairs">Takım eşleşme listesi</option><option value="boards">Masa eşleşmeleri</option><option value="cards">Maç kartları</option><option value="cross">Çapraz tablo (turdan bağımsız)</option><option value="stand">Sıralama / eşitlik bozma tablosu (turdan bağımsız)</option></select></div>
      <div><button class="b" data-act="tmOut">Yazdır</button></div></div><p class="muted">Sıra: tur eşlenince önce <b>Takım eşleşme listesi</b> basılır; takımlar maça çıkış listelerini güncelledikten sonra <b>Masa eşleşmeleri</b> (sporculu liste) o günkü son kadrolarla oluşur.</p>` : '<p class="muted">Önce en az bir tur eşleyin.</p>'}</div>
      <div class="card noprint"><h3>Kaptan yaka kartları</h3><p class="muted" style="margin-top:0">A4 sayfaya 10 kart (2×5): okul adı, kaptanın adı soyadı ve kategori; kesim çizgili, askı deliği işaretli. Kartlar, <b>Maça çıkış listesi</b> sekmesinde seçili turun kaptanıyla basılır (kaptan her tur değişebilir; K sütunundan işaretlenir). ${t.teams.filter(m => !Tm.captainNameFor(t, uiOf(t).round || curRound(t), m)).length ? '<b>Kaptanı işaretlenmemiş:</b> ' + esc(t.teams.filter(m => !Tm.captainNameFor(t, uiOf(t).round || curRound(t), m)).map(m => m.name).join(', ')) + '.' : ''}</p><button class="b" data-act="tmCapCards">Tüm kaptan kartlarını yazdır</button></div>
      ${t.rounds.length ? `<div class="card"><h3>Ödül durumu (yönerge 5.2)</h3><p class="muted">Çıkarılan veya son turda hükmen kaybeden takım ödül iddia edemez; başhakem aksi karar verirse işaretleyin.</p>${(() => { const ai = Tm.awardInfo(t); return t.teams.filter(m => ai[m.id] || m.awardOk).map(m => `<label style="display:block"><input type="checkbox" data-act="tmAward" data-a="${m.id}" ${m.awardOk ? 'checked' : ''}> ${esc(m.name)} ${ai[m.id] ? '— ' + esc(ai[m.id]) : '— ödül hakkı başhakem kararıyla verildi'}</label>`).join('') || '<p class="muted">Ödül dışı takım yok.</p>'; })()}</div>` : ''}`;
  }

  /* ---------------- Turlar (Faz 2): başlatma, eşleme, sonuç, sıralama ---------------- */
  const SYS = { isvicre: 'İsviçre sistemi', berger: 'Berger', 'cift-berger': 'Çift tur Berger' };
  /** Başlatma öncesi ekran (bireysel "kategori ve tur başlat" ile aynı düzen): özet kutuları, sistem / tur sayısı / renk / bye ayarları, tur programı. */
  function startScreen(t, tabsHtml) {
    const E = window.TeamEngine, sp = Tm.startPlan(t), n = sp.n, s = t.settings, sch = (t.info.schedule || []).filter(e => e.round > 0).slice().sort((a, b) => a.round - b.round);
    const sysName = (x) => ({ isvicre: 'İsviçre Sistemi', berger: 'Berger', 'cift-berger': 'Çift tur Berger' })[x] || '—', bergerMax = 12;
    const pill = n < 2 ? '' : sp.manualRounds ? '<span class="pill warn" title="Elle değiştirildi">Elle</span>' : `<span class="pill" title="Yönerge 8.2">Öneri (${n} takım)</span>`;
    const canStart = n >= 2 && sp.rounds >= 1 && !(sp.sys !== 'isvicre' && sp.rounds > bergerMax);
    const startRow = `<div class="card startcard"><div class="note info">Aşağıdaki sistem, tur sayısı ve tur programı tamamsa kategoriyi başlatın; ardından eşlendirme yapılır. Başlatınca ana liste, başlangıç sırası, sistem ve bye puanı kilitlenir (yönerge 8.1.4).</div><div class="row tight" style="margin-top:12px"><button class="b big" data-act="tmStart" ${canStart ? '' : 'disabled title="Önce en az 2 takım ve geçerli bir tur sayısı gerekir"'}>▶ Kategoriyi / turları başlat</button></div></div>`;
    let h = `<h2>${esc(t.info.kategori || t.info.name)} – kategori ve tur başlat</h2><div class="card">
      <div class="kv"><div><small>Takım sayısı</small><b>${n}</b></div><div><small>Sistem</small><b style="font-size:16px">${sp.sys ? sysName(sp.sys) : '—'}</b></div>
      <div><small>Tur sayısı</small><b>${sp.rounds || '—'}</b></div><div><small>Durum</small><b style="font-size:16px">Kayıt / hazırlık</b></div></div>
      <div class="note info">Yönerge 8.2: ${trio(t).map(x => `${x.min}${x.max ? '–' + x.max : '+'} takım: ${({ 'cift-berger': 'çift tur Berger', berger: 'Berger', isvicre: 'İsviçre' })[x.type]} ${x.rMin}${x.rMax !== x.rMin ? '–' + x.rMax : ''} tur`).join('; ')}. Sistem ve tur sayısı teknik toplantıda duyurulur, “Kategoriyi başlat” ile kilitlenir.</div>
      <div class="row frm">
        <div><label>Eşlendirme sistemi</label><select data-act="tmSysPref" ${n < 2 ? 'disabled' : ''}><option value="isvicre" ${sp.sys === 'isvicre' ? 'selected' : ''}>İsviçre</option><option value="berger" ${sp.sys === 'berger' ? 'selected' : ''}>Berger</option><option value="cift-berger" ${sp.sys === 'cift-berger' ? 'selected' : ''}>Çift tur Berger</option></select>
          <small class="muted">${sp.manualSys ? 'Elle seçildi (öneri: ' + sysName(sp.sugSys) + ')' : n >= 2 ? 'Öneri: ' + sysName(sp.sugSys) + ' (yönerge 8.2)' : ''}</small></div>
        ${sp.sys === 'isvicre' ? `<div><label>İsviçre tur sayısı ${pill}</label><input type="number" min="1" max="${Math.max(1, Math.min(12, n - 1))}" data-act="tmRoundsPref" value="${sp.rounds}">${sp.manualRounds ? '<button class="b sm sec" data-act="tmRoundsReset" style="margin-top:4px">Öneriye dön</button>' : ''}</div>`
          : `<div><label>${sp.sys === 'cift-berger' ? 'Çift tur Berger' : 'Berger'} tur sayısı ${pill}</label><input type="number" value="${sp.rounds}" disabled><small class="muted">Berger’de tur sayısı takım sayısından gelir.</small></div>`}
        ${sp.sys === 'isvicre' ? `<div><label>Eşleme motoru (İsviçre)</label><select id="tm_eng" data-act="tmEngine"><option value="sm" ${s.engine !== 'fide' ? 'selected' : ''}>SM benzeri (varsayılan)</option><option value="fide" ${s.engine === 'fide' ? 'selected' : ''}>FIDE C.04.6 saf</option></select></div>
        <div><label>1. tur renk kurası (1 nolu takım)</label><select data-act="tmInitW"><option value="1" ${s.initialWhite !== false ? 'selected' : ''}>Beyaz ile başlar</option><option value="0" ${s.initialWhite === false ? 'selected' : ''}>Siyah ile başlar</option></select></div>` : ''}
        <div><label>Bye (tur atlama) puanı</label><select data-act="tmBye" aria-label="Bye maç puanı"><option value="2" ${s.bye.mp === 2 ? 'selected' : ''}>2 MP (galibiyet)</option><option value="1" ${s.bye.mp === 1 ? 'selected' : ''}>1 MP (beraberlik)</option><option value="0" ${s.bye.mp === 0 ? 'selected' : ''}>0 MP</option></select>
          <small class="muted">Oyun puanı <input id="tm_bgp" type="number" step="0.5" min="0" max="4" value="${s.bye.gp}" style="width:64px" data-act="tmBye"> (FIDE C.04.6 varsayılanı: 1 MP + 2 oyun puanı)</small></div></div>
      ${sp.sys === 'isvicre' && n >= 2 && sp.rounds > n - 1 ? `<div class="note err">Tur sayısı (${sp.rounds}) takım sayısından (${n}) fazla: İsviçre'de en çok ${n - 1} tur eşlenebilir.</div>` : ''}
      ${sp.sys && sp.sys !== 'isvicre' && sp.rounds > bergerMax ? `<div class="note err">Berger ${n} takım için ${sp.rounds} tur gerektirir (en çok ${bergerMax}); İsviçre seçin.</div>` : ''}
      ${sp.sys && sp.sys === 'isvicre' && sp.sugSys !== 'isvicre' ? `<div class="note">${n} takım için yönergede ${sysName(sp.sugSys)} öngörülür; İsviçre seçtiniz.</div>` : ''}
      ${sp.sys && sp.sys !== 'isvicre' && sp.sugSys === 'isvicre' ? `<div class="note">${n} takım için yönergede İsviçre öngörülür; Berger seçtiniz.</div>` : ''}</div>`;
    const prog = `<h2>Tur programı</h2><div class="card">${sch.length ? `<div class="tblw"><table><tr><th>Tur</th><th>Tarih</th><th>Saat</th><th>Açıklama</th></tr>${sch.map(e => `<tr><td><b>${e.round}. tur</b></td><td>${esc(Tm.trDate(e.d))}</td><td>${esc([e.t, e.t2].filter(Boolean).join(' – '))}</td><td>${esc(e.label || '')}</td></tr>`).join('')}</table></div>` : '<p class="muted" style="margin:0">Tur programı girilmemiş.</p>'}
      <p class="muted" style="margin:8px 0 0">Programı ${t.groupId ? `<a href="#/takim/grup/${t.groupId}">ana turnuva sayfasından</a>` : '<a href="#/takim/' + t.id + '/bilgi">Bilgi sekmesindeki zaman çizelgesinden</a>'} düzenleyebilirsiniz (tur numarası verilen satırlar tur saati olarak görünür).</p></div>`;
    return tabsHtml + startRow + h + prog;
  }
  function turlar(t) {
    const E = window.TeamEngine, n = Tm.activeTeams(t).length, name = (id) => { const m = t.teams.find(x => x.id === id); return m ? m.name : '?'; }, tp = (id) => { const m = t.teams.find(x => x.id === id); return m ? m.tpn : '?'; };
    let h = tabs(t, 'tur');
    if (!t.started) return startScreen(t, h);
    const done = t.rounds.length, total = t.settings.rounds, lastDone = !done || Tm.resultsComplete(t.rounds[done - 1]);
    const fi = Tm.forfeitInfo(t), red = t.teams.filter(m => fi[m.id] >= 2 && !m.withdrawn);
    h += `<div class="card"><b>${SYS[t.settings.system] || ''}</b> · ${done}/${total} tur eşlendi · motor: ${t.settings.engine === 'fide' ? 'FIDE C.04.6 saf' : 'SM benzeri'}
      <div style="margin-top:8px">${done < total ? `<button class="b" data-act="tmPair" ${lastDone ? '' : 'disabled'}>${done + 1}. turu eşle</button>` : ''} ${done ? '<button class="b sec sm" data-act="tmUnpair">Son turu sil</button>' : ''}
      ${!lastDone ? '<span class="muted"> Önce son turun tüm sonuçlarını girin.</span>' : ''}</div>
      ${done < total ? `<details style="margin-top:8px"><summary>Bu turda oynamayacak (geç gelen/gelmeyen) takımlar${(t.nextAbsent || []).length ? ' (' + t.nextAbsent.length + ')' : ''}</summary><div class="row" style="gap:10px">${Tm.activeTeams(t).slice().sort((a, b) => a.tpn - b.tpn).map(m => `<label style="white-space:nowrap"><input type="checkbox" data-act="tmAbsent" data-a="${m.id}" ${(t.nextAbsent || []).includes(m.id) ? 'checked' : ''}> ${m.tpn}. ${esc(m.name)}</label>`).join('')}</div></details>` : ''}</div>
    ${red.length ? `<div class="note err"><b>İki hükmenle sonuçlanan takım var (yönerge 8.5):</b> ${red.map(m => esc(m.name) + ` <button class="b sm sec" data-act="tmWithdraw" data-a="${m.id}">Turnuvadan çıkar</button>`).join(' ')}</div>` : ''}`;
    if (t.rounds.length) h += `<div class="card noprint"><button class="b sm sec" data-act="tmMatchAll" data-a="1">Tümünü aç (sporcular)</button> <button class="b sm sec" data-act="tmMatchAll" data-a="0">Tümünü kapat</button> <span class="muted">Karşılaşmanın başındaki [+] işaretine tıklayınca sporcular ve masa sonuçları açılır.</span></div>`;
    const pn = (p) => (p ? esc(p.name) : '<b style="color:#b00020">— eksik</b>');
    for (let r = t.rounds.length; r >= 1; r--) {
      const R = t.rounds[r - 1];
      const ev = (t.info.schedule || []).find(e => e.round === r); h += `<div class="card"><h3>${r}. tur${ev ? ` <small class="muted">${Tm.trDate(ev.d)} ${esc(ev.t)}</small>` : ''}${Tm.roundDone(t, r) ? ' <span style="color:#1b7a3a;font-weight:bold;font-size:13px">✔ ' + r + '. tur sona erdi</span>' : ''}</h3>${R.pairings.map((p, i) => {
        const plan = Tm.boardPlan(t, r, i), tw = t.teams.find(x => x.id === p.w), tb = t.teams.find(x => x.id === p.b), done = p.gw != null;
        const lineup = (team) => `<div style="margin:4px 0"><b>${esc(team.name)}</b> kadro: ${[0, 1, 2, 3].map(k => `<select ${Tm.roundLocked(t, r, team.id) ? 'disabled title="Sonuç girildi; liste değiştirilemez" ' : ''}data-act="tmLineup" data-a="${r}|${team.id}|${k}" aria-label="${k + 1}. masa"><option value="">— (eksik)</option>${team.players.map((x, j) => `<option value="${x.id}" ${(R.lineups[team.id] || [])[k] === x.id ? 'selected' : ''} ${Tm.eligible(t, team.id, r).some(e => e.id === x.id) ? '' : 'disabled'}>${j + 1}. ${esc(x.name)}${Tm.eligible(t, team.id, r).some(e => e.id === x.id) ? '' : ' (çıkamaz)'}</option>`).join('')}</select>`).join(' ')} <select data-act="tmNoShow" data-a="${r}|${team.id}" aria-label="Masaya çıkmayan sporcu"><option value="">Masaya çıkmayan…</option>${(R.lineups[team.id] || []).filter(Boolean).map(id => { const x = team.players.find(q => q.id === id); return x ? `<option value="${x.id}">${esc(x.name)}</option>` : ''; }).join('')}</select>${((R.noshow || {})[team.id] || []).length ? ` <small class="mut">Çıkmayan: ${((R.noshow || {})[team.id] || []).map(id => esc((team.players.find(q => q.id === id) || {}).name || '')).join(', ')}</small>` : ''}</div>`;
        const key = r + '|' + i, isOpen = !!(uiOf(t).open || {})[key], pnk = (bd, team) => (bd ? esc(bd.name) + (Tm.captainIdFor(t, r, team) === bd.id ? ' <b title="Kaptan">(K)</b>' : '') : '<b style="color:#b00020">— eksik</b>');
        const sc = done ? `${p.gw} – ${p.gb}${p.ff ? ' (hükmen)' : ''}` : '–';
        return `<details class="tmpl tmm" ${isOpen ? 'open' : ''} style="border-top:1px solid #ccc;padding:8px 0"><summary data-act="tmMatchTog" data-a="${key}" style="cursor:pointer;list-style:none">
            <div class="muted" style="text-align:center;font-size:12px">${isOpen ? '[−] sporcuları gizle' : '[+] sporcuları göster'}</div>
            <div style="display:grid;grid-template-columns:auto 1fr auto 1fr;align-items:center;gap:8px;font-size:clamp(13px,3.8vw,19px);font-weight:bold"><span title="Masa numarası" style="min-width:34px;text-align:center;padding:2px 8px;border-radius:6px;background:#eef1f5;color:#233">${i + 1}</span><span style="text-align:right;min-width:0;word-break:break-word">${tw.tpn}. ${esc(tw.name)} <small class="muted" style="font-weight:normal">(beyaz)</small></span><span style="padding:2px 8px;border:1px solid #999;border-radius:6px;min-width:56px;text-align:center">${sc}</span><span style="text-align:left;min-width:0;word-break:break-word">${tb.tpn}. ${esc(tb.name)} <small class="muted" style="font-weight:normal">(siyah)</small></span></div></summary>
          <div style="text-align:center"><div class="tblw" style="display:block;max-width:100%;text-align:left"><table style="width:100%;table-layout:auto"><tr><th>M</th><th style="text-align:right">Beyaz</th><th style="text-align:center">Sonuç</th><th>Siyah</th></tr>${plan.map(bd => {
            const both = bd.white && bd.black, fixed = !both ? (!bd.white && !bd.black ? '-/-' : (!bd.white ? '-/+' : '+/-')) : '';
            const o = (val, lab) => `<option value="${val}" ${p.bres[bd.k] === val ? 'selected' : ''}>${lab}</option>`;
            return `<tr><td>${bd.k + 1}</td><td style="text-align:right;word-break:break-word;min-width:90px">${pnk(bd.white, tw)}</td><td style="text-align:center;white-space:nowrap">${p.ff ? '<span class="muted">hükmen</span>' : both ? `<select data-act="tmBoard" data-a="${r}|${i}|${bd.k}" aria-label="Masa sonucu (beyaz açısından)" style="min-width:104px;width:auto;font-size:16px;padding:6px 8px;appearance:menulist"><option value="">–</option>${o('1', '1-0')}${o('0.5', '1/2-1/2')}${o('0', '0-1')}${o('F+', '+/-')}${o('F-', '-/+')}${o('FF', '-/-')}</select>` : `<b>${fixed}</b>`}</td><td style="word-break:break-word;min-width:90px">${pnk(bd.black, tb)}</td></tr>`; }).join('')}</table></div></div>
          <div style="margin-top:6px"><div class="muted" style="font-size:12px">Sonuç masa sonucu olarak seçilir: 1-0 = beyaz kazandı, 1/2-1/2 = berabere, 0-1 = siyah kazandı; +/- beyaz hükmen kazandı, -/+ siyah hükmen kazandı, -/- ikisi de yok sayıldı (0-0).</div>
          <details style="margin-top:4px"><summary>Kadro bildirimi</summary>${lineup(tw)}${lineup(tb)}</details></div></details>`; }).join('')}
        ${R.byes.length ? `<p class="muted">Bye: ${R.byes.map(id => tp(id) + '. ' + esc(name(id))).join(', ')}</p>` : ''}${(R.absent || []).length ? `<p class="muted">Oynamayan: ${R.absent.map(id => tp(id) + '. ' + esc(name(id))).join(', ')}</p>` : ''}</div>`;
    }
    if (done) h += `<div class="card"><h3>Sıralama</h3><p class="muted">MP [13] → ${Tm.tbOrder(t).map(k => Tm.TB_SHORT[k] + (Tm.TB_NO[k] ? ' [' + Tm.TB_NO[k] + ']' : '')).join(' → ') || 'kura'}.</p><div class="tblw"><table><tr><th>#</th><th>Takım</th><th>MP</th>${tbCols(t).map(k => `<th>${Tm.TB_SHORT[k]}</th>`).join('')}</tr>${Tm.standings(t).map(x => `<tr><td>${x.rank}</td><td>${esc(x.team.name)}${x.team.withdrawn ? ' <span class="muted">(çıktı)</span>' : ''}${Tm.awardInfo(t)[x.id] ? ' <span class="muted">(ödül dışı)</span>' : ''}</td><td>${x.mp}</td>${tbCols(t).map(k => `<td>${tbVal(k, x)}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
    return h;
  }

  const tbCols = (t) => Tm.tbOrder(t).concat(Tm.tbOrder(t).includes('gp') ? [] : ['gp']);   // OP her zaman görünür
  const tbVal = (k, x) => Tm.tbFmt(k, x);
  /* ---------------- eylemler ---------------- */
  const tn_ = () => { const t = cur(); if (!t) throw new Error('Turnuva açık değil.'); return t; };
  const act = (fn) => (el) => { const t = tn_(); try { fn(t, el); } catch (e) { A.toast(e.message, 5000); A.render(); return; } A.save(); A.render(); };

  ACT.tmTpn = act((t, el) => { Tm.moveTpn(t, el.dataset.a, Math.round(+el.value) || 1); });
  ACT.tmReseed = act((t) => { Tm.resetTpn(t); });
  ACT.tmDel = (el) => { const d = teamsDB(), t = d[el.dataset.a]; if (!t || !confirm('"' + t.info.name + '" silinsin mi?')) return; delete d[t.id]; A.save(); A.render(); };
  ACT.tmTb = act((t, el) => { const op = el.dataset.a.split('|')[1], ui = uiOf(t), av = $id('tb_av'), us = $id('tb_us'); let o = Tm.tbOrder(t).slice();
    const ka = (av && av.value) || '', ku = (us && us.value) || '';
    if (op === 'isvicre') o = window.TeamEngine.TB_DEFAULT.slice(); else if (op === 'berger') o = window.TeamEngine.TB_BERGER.slice(); else if (op === 'clear') { o = []; ui.tbUs = ''; }
    else if (op === 'add') { if (!ka) throw new Error('Soldaki listeden bir eşitlik bozma seçin.'); if (!o.includes(ka)) o.push(ka); ui.tbUs = ka; ui.tbAv = ''; }
    else { if (!ku) throw new Error('Sağdaki listeden bir eşitlik bozma seçin.'); const i = o.indexOf(ku);
      if (op === 'del' && i >= 0) { o.splice(i, 1); ui.tbUs = ''; ui.tbAv = ku; } else if (op === 'up' && i > 0) { [o[i - 1], o[i]] = [o[i], o[i - 1]]; ui.tbUs = ku; } else if (op === 'down' && i >= 0 && i < o.length - 1) { [o[i + 1], o[i]] = [o[i], o[i + 1]]; ui.tbUs = ku; } else ui.tbUs = ku; }
    Tm.setTieOrder(t, o); });
  ACT.tmMinR = act((t, el) => { Tm.setMinRating(t, el.value); });
  ACT.tmToggleAll = (el) => { document.querySelectorAll('details.tmpl').forEach(d => { d.open = el.dataset.a === '1'; }); };
  ACT.tmEsTeam = (el) => { uiOf(tn_()).team = el.dataset.a || ''; A.render(); };
  ACT.tmEsRound = (el) => { uiOf(tn_()).round = +el.value || 0; A.render(); };
  ACT.tmTeamEdit = act((t, el) => { const [a, f] = el.dataset.a.split('|'); Tm.editTeam(t, a, f, el.value); });
  ACT.tmPrintR = (el) => { const t = tn_(), [r, id] = el.dataset.a.split('|'), ui = uiOf(t);
    const R = t.rounds[+r - 1]; if (R) Tm.ensureLineups(t, +r);
    const list = (id ? t.teams.filter(m => m.id === id) : (ui.team ? t.teams.filter(m => m.id === ui.team) : t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)))).filter(m => !R || [].concat(...R.pairings.map(p => [p.w, p.b]), R.byes || []).includes(m.id));
    const bad = list.map(m => ({ m, ck: Tm.checkLineup(t, +r, m.id) })).filter(x => x.ck.errors.length);
    if (bad.length) return A.toast(`Yazdırılamaz – maça çıkış listesi uygun değil: ${bad.slice(0, 3).map(x => x.m.name + ' (' + x.ck.errors[0] + ')').join('; ')}${bad.length > 3 ? ' … +' + (bad.length - 3) + ' takım' : ''}`, 9000);
    const root = document.createElement('div'); root.innerHTML = formSheets(list.map(m => formHTML(t, m, r))); A.setPrint(root); A.doPrint(); };
  ACT.tmAge = (el) => { const t = tn_(), [a, b, ok] = el.dataset.a.split('|');
    if (ok === '1') return A.tmAgeDialog(t, a, b, () => { A.save(); A.render(); });
    try { Tm.ageDecision(t, a, b, false); } catch (e) { A.toast(e.message, 5000); } A.save(); A.render(); };
  ACT.tmDelGroup = (el) => { const d = teamsDB(), ms = members(el.dataset.a); if (!ms.length) return; A.ask(`"${mainName(ms[0])}" ve ${ms.length} kategorisi (tüm takım ve sporcular) silinsin mi?`, { ok: 'Tümünü sil', danger: true }).then(ok => { if (!ok) return; ms.forEach(m => { delete d[m.id]; }); A.save(); A.render(); }); };
  ACT.tmEdit = act((t, el) => { const [a, b, f] = el.dataset.a.split('|'); Tm.editPlayer(t, a, b, f, el.value); });
  ACT.tmTeamAdd = act((t) => { const g = (k) => $id('te_' + k).value; Tm.addTeam(t, { name: g('name'), coach: g('coach'), captain: g('cap'), district: g('dist'), tel: g('tel') }); });
  ACT.tmTeamDel = (el) => { const t = tn_(), m = t.teams.find(x => x.id === el.dataset.a); if (!m) return; A.ask(`"${m.name}" ve ${m.players.length} sporcusu turnuvadan çıkarılsın mı?`, { ok: 'Sil', danger: true }).then(ok => { if (!ok) return; try { Tm.removeTeam(t, m.id); } catch (e) { A.toast(e.message, 5000); } A.save(); A.render(); }); };
  ACT.tmTeamWd = (el) => { const t = tn_(), m = t.teams.find(x => x.id === el.dataset.a); if (!m) return; A.ask(`"${m.name}" turnuvadan çekilsin mi? Oynanmış ve eşlenmiş maçlarına dokunulmaz; sonraki turlarda eşlenmez, sıralamada kalır. Bu turda eşleşmişse maç sonucunu hükmen olarak girin.`, { ok: 'Turnuvadan çek', danger: true }).then(ok => { if (!ok) return; try { Tm.withdrawTeam(t, m.id); } catch (e) { A.toast(e.message, 5000); } A.save(); A.render(); }); };
  ACT.tmTeamUnWd = act((t, el) => { Tm.reinstateTeam(t, el.dataset.a); });
  ACT.tmMove = act((t, el) => { const [a, b, d] = el.dataset.a.split('|'); Tm.movePlayer(t, a, b, +d); });
  ACT.tmRem = act((t, el) => { const [a, b] = el.dataset.a.split('|'); const p = t.teams.find(x => x.id === a).players.find(x => x.id === b); if (!confirm(p.name + ' ana listeden çıkarılsın mı?')) return; Tm.removePlayer(t, a, b); });
  ACT.tmAddSel = act((t) => { const g = (k) => $id('na_' + k).value; if (!g('team')) throw new Error('Önce takım seçin.'); Tm.addPlayer(t, g('team'), { name: g('n'), tc: g('t'), birth: g('b'), ukd: g('u'), elo: g('e') }); });
  ACT.tmAdd = act((t, el) => { const id = el.dataset.a, g = (k) => $id(k + '_' + id).value;
    Tm.addPlayer(t, id, { name: g('na'), tc: g('nt'), birth: g('nb'), ukd: g('nu') }); });
  ACT.tmEngine = act((t, el) => { if (t.started) throw new Error('Turnuva başladı.'); t.settings.engine = el.value === 'fide' ? 'fide' : 'sm'; });
  ACT.tmStart = act((t) => { Tm.start(t, {}); });
  ACT.tmSysPref = act((t, el) => { Tm.setSysPref(t, el.value); });
  ACT.tmRoundsPref = act((t, el) => { Tm.setRoundsPref(t, el.value); });
  ACT.tmRoundsReset = act((t) => { Tm.setRoundsPref(t, 0); });
  ACT.tmInitW = act((t, el) => { Tm.setInitialWhite(t, el.value === '1'); });
  ACT.tmBye = act((t) => { const sel = document.querySelector('select[data-act="tmBye"]'); Tm.setBye(t, sel.value, $id('tm_bgp').value); });
  ACT.tmPair = act((t) => { Tm.pairNext(t); });
  ACT.tmUnpair = act((t) => { if (!confirm('Son tur ve girilmiş sonuçları silinsin mi?')) return; Tm.removeLastRound(t); });
  ACT.tmMatchTog = (el) => { const u = uiOf(tn_()); u.open = u.open || {}; const k = el.dataset.a; if (u.open[k]) delete u.open[k]; else u.open[k] = 1; A.render(); };
  ACT.tmMatchAll = (el) => { const t = tn_(), u = uiOf(t); u.open = {}; if (el.dataset.a === '1') t.rounds.forEach((R, ri) => R.pairings.forEach((_, i) => { u.open[(ri + 1) + '|' + i] = 1; })); A.render(); };
  ACT.tmBoard = act((t, el) => { const [r, i, k] = el.dataset.a.split('|'), was = Tm.roundDone(t, +r); Tm.setBoard(t, +r, +i, +k, el.value);
    const key = t.groupId && members(t.groupId).length ? t.groupId : t.id, ms = grpMembers(key), st = A.tmStatusOf(ms);
    if (st === 'tamamlandi' && !ms.every(tmFin)) { setStatus(ms, 'aktif'); A.toast('Sonuç değişti: turnuva yeniden “Devam eden” listesinde', 5000); }
    else if (st === 'aktif' && !was && Tm.roundDone(t, +r) && ms.every(tmFin)) {
      setStatus(ms, 'tamamlandi'); const nm0 = mainName(ms[0]);
      setTimeout(async () => { A.save(); A.render(); if (await A.ask(`“${nm0}” turnuvasının tüm kategorileri tamamlandı.\n\nTurnuva “Tamamlanan turnuvalar” listesine taşındı. İsterseniz şimdi arşive de taşıyabilirsiniz (salt okunur olur, istediğiniz zaman geri çıkarabilirsiniz).`, { title: '🏁 Turnuva tamamlandı', ok: 'Arşive taşı', no: 'Tamamlananlarda kalsın' })) { setStatus(ms, 'arsiv'); A.save(); A.toast('Turnuva arşive taşındı'); A.render(); } }, 0);
    } else if (!was && Tm.roundDone(t, +r)) A.toast(`${r}. tur sona erdi — tüm maç sonuçları girildi.`, 6000); });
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
  ACT.tmPrintBlank = () => { const t = tn_(), ui = uiOf(t), list = (ui.team ? t.teams.filter(m => m.id === ui.team) : t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)));
    const root = document.createElement('div'); root.innerHTML = formSheets([0, 1].map(() => formHTML(t, null, ''))); A.setPrint(root); A.doPrint(); };
  ACT.tmCapCards = () => { const t = tn_(), rd = uiOf(t).round || curRound(t), list = t.teams.slice().sort((a, b) => (a.tpn || 999) - (b.tpn || 999)).filter(m => Tm.captainNameFor(t, rd, m)); if (!list.length) return A.toast('Önce kaptanları işaretleyin.', 4000);
    const root = document.createElement('div'); root.innerHTML = TO().captainCards(t, list, Tm, rd); A.setPrint(root); A.doPrint(); };
  ACT.tmReset = act((t, el) => { const [r, a] = el.dataset.a.split('|'); Tm.resetLineup(t, +r, a); });
  ACT.tmCapSel = act((t, el) => { if (el.value) Tm.setCaptain(t, el.dataset.a, el.value); });
  ACT.tmCap = act((t, el) => { const [a, b, r] = el.dataset.a.split('|'); Tm.setCaptain(t, a, b, +r || 0); });
  ACT.tmBench = act((t, el) => { const [r, a, b] = el.dataset.a.split('|'); Tm.benchPlayer(t, +r, a, b); });
  ACT.tmPromote = act((t, el) => { const [r, a, b] = el.dataset.a.split('|'); Tm.promotePlayer(t, +r, a, b); });
  ACT.tmCapCard = (el) => { const t = tn_(), rd = uiOf(t).round || curRound(t), m = t.teams.find(x => x.id === el.dataset.a); if (!m) return; if (!Tm.captainNameFor(t, rd, m)) return A.toast('Önce kaptanı işaretleyin (K sütunu).', 4000);
    const root = document.createElement('div'); root.innerHTML = TO().captainCards(t, [m], Tm, rd); A.setPrint(root); A.doPrint(); };

  /* ---------------- durum (aktif / tamamlandı / arşiv), yedek, UKD-ELO ---------------- */
  const ST_LBL = { aktif: 'Devam eden', tamamlandi: 'Tamamlandı', arsiv: 'Arşiv' };
  const tmFin = (m) => !!(m.started && m.rounds.length && m.rounds.length >= (+m.settings.rounds || 1) && Tm.roundDone(m, m.rounds.length));
  const grpMembers = (key) => { const d = teamsDB(); if (d[key]) { const t = d[key]; return t.groupId ? members(t.groupId) : [t]; } return members(key); };
  A.tmStatusOf = (ms) => (ms.every(m => m.status === 'arsiv') ? 'arsiv' : ms.every(m => m.status !== 'aktif') ? 'tamamlandi' : 'aktif');
  A.tmGroups = (pred) => { const all = Object.values(teamsDB()), seen = new Set(), out = [];
    all.slice().sort((a, b) => (b.created || 0) - (a.created || 0)).forEach(t => { const k = t.groupId && members(t.groupId).length ? t.groupId : t.id; if (seen.has(k)) return; seen.add(k); const ms = grpMembers(k); if (!pred || pred(A.tmStatusOf(ms), ms)) out.push({ key: k, ms, st: A.tmStatusOf(ms) }); });
    return out; };
  const setStatus = (ms, st) => ms.forEach(t => { t.status = st; t.updated = Date.now(); if (st === 'tamamlandi') t.completedAt = Date.now(); if (st === 'arsiv') t.archivedAt = Date.now(); if (st === 'aktif') { delete t.archivedAt; delete t.completedAt; } });
  /** data-a = "<turnuva|ana-turnuva kimliği>|<durum>" */
  ACT.tmSetSt = async (el) => {
    let [key, st] = el.dataset.a.split('|'); const ms = grpMembers(key); if (!ms.length || !ST_LBL[st]) return;
    const fromArch = A.tmStatusOf(ms) === 'arsiv'; if (st === 'aktif' && fromArch && ms.every(tmFin)) st = 'tamamlandi';   // bitmiş turnuva arşivden Tamamlanan'a döner
    if (st === 'arsiv' && !(await A.ask(`“${mainName(ms[0])}” arşive taşınsın mı? Arşivdeki turnuva salt okunur olur; istediğiniz zaman geri çıkarabilirsiniz.`, { ok: 'Arşive taşı' }))) return;
    setStatus(ms, st); A.save(); A.toast(st === 'arsiv' ? 'Arşive taşındı' : fromArch ? 'Arşivden çıkarıldı' : st === 'aktif' ? 'Devam eden turnuvalara alındı' : 'Tamamlanan turnuvalara taşındı'); A.render();
  };
  A.tmStatusPill = (st) => ({ aktif: A.stIco('ok', 'Aktif'), tamamlandi: A.stIco('ok', 'Tamamlandı', 'warn'), arsiv: A.stIco('arch', 'Arşiv', 'gray') }[st] || '');
  A.tmStatusBox = (t, key) => { const ms = grpMembers(key || t.groupId || t.id), st = A.tmStatusOf(ms), k = key || (t.groupId && ms.length ? t.groupId : t.id);
    return `<div class="card noprint"><h3 style="margin-top:0">Durum ${A.tmStatusPill(st)}</h3><div class="row tight">
      <button class="b sec" data-act="tmSetSt" data-a="${k}|tamamlandi" ${st === 'tamamlandi' ? 'disabled' : ''}>Tamamlandı olarak işaretle</button>
      ${st === 'arsiv' ? `<button class="b" data-act="tmSetSt" data-a="${k}|aktif">Arşivden çıkar</button>` : `<button class="b sec" data-act="tmSetSt" data-a="${k}|arsiv">Arşive taşı</button>`}
      <button class="b sec" data-act="tmBackup" data-a="${k}">Yedek indir (JSON)</button><a class="b sec" href="#/sorgu/${t.id}">UKD / ELO sorgula</a><a class="b sec" href="#/kart/${t.id}">Kartlar</a></div>
      <p class="muted" style="margin:8px 0 0">Arşive taşınan takım turnuvası salt okunur olur; <b>Tüm turnuvalar</b> sayfasında (Takım sekmesi) ve bu sayfadaki Arşiv kartında listelenir.${ms.length > 1 ? ' Durum, ana turnuvanın tüm kategorilerine birlikte uygulanır.' : ''}</p></div>`; };
  A.tmArchBanner = (t) => t.status === 'arsiv' ? `<div class="note bn noprint"><span><b>Arşivdeki turnuva:</b> salt okunur görünüm.</span><button class="b sm" data-act="tmSetSt" data-a="${t.groupId && members(t.groupId).length ? t.groupId : t.id}|aktif">Arşivden çıkar</button></div>` : '';
  /** Takım turnuvası yedeği (ana turnuva = tüm kategoriler). data-a = ana turnuva/turnuva kimliği, boşsa tüm aktif takım turnuvaları. */
  ACT.tmBackup = (el) => {
    const key = el && el.dataset && el.dataset.a || '', ms = key ? grpMembers(key) : A.tmGroups(st => st === 'aktif').flatMap(g => g.ms);
    if (!ms.length) return A.toast('Yedeklenecek takım turnuvası yok.');
    A.dialog(`<h3>Takım turnuvası yedeği (JSON)</h3><p style="margin-top:0"><b>${esc(mainName(ms[0]))}</b>${ms.length > 1 ? ` <span class="muted">· ${ms.length} kategori</span>` : ''}</p>
      <label class="chk"><input type="checkbox" id="tb_pii" checked> T.C. kimlik ve telefon bilgilerini de ekle <span class="muted">(yedekten dönünce bu bilgiler gerekir)</span></label>
      <div class="note"><b>Kişisel veri uyarısı (KVKK):</b> T.C. kimlik no ve telefon kişisel veridir; yedek dosyasını güvenli saklayın, paylaşmayın.</div>
      <div class="row tight" style="margin-top:12px"><button class="b" id="tb_ok">İndir</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $id('tb_ok').onclick = () => {
        try {
          const b = window.Model.exportBundle(A.db(), { includePII: $id('tb_pii').checked, tids: ms.map(m => m.id) });
          const nm = A.safeName(mainName(ms[0])) || 'takim-turnuvasi', d0 = new Date(), z = (n) => String(n).padStart(2, '0');
          const fname = `${nm}_takim_yedek_${d0.getFullYear()}-${z(d0.getMonth() + 1)}-${z(d0.getDate())}.json`;
          A.download(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }), fname);
          d.close(); A.toast('Yedek indirildi: ' + fname, 5000);
        } catch (e) { A.fail(e); }
      };
    });
  };

  /** UKD/ELO sayfası için takım turnuvasını (tek kategori) bireysel turnuva gibi gösteren sanal kayıt. Sporcu alanları canlı olarak takım sporcusuna yazılır. */
  A.teamAsTn = (t) => {
    const sp = (nm) => I.splitName(nm || '');
    const px = (p) => { if (p.__px) return p.__px; const o = { no: 0, status: 'a' };
      const def = (k, get, set) => Object.defineProperty(o, k, { enumerable: true, get, set });
      def('kisiId', () => p.id); def('id', () => p.id); def('firstname', () => sp(p.name).firstname); def('surname', () => sp(p.name).surname);
      def('birthDate', () => p.birth || ''); def('birthYear', () => p.birthYear || 0);
      def('rating', () => p.ukd || 0, (v) => { p.ukd = Math.max(0, Math.round(+v) || 0); }); def('elo', () => p.elo || 0, (v) => { p.elo = Math.max(0, Math.round(+v) || 0); });
      def('tc', () => p.tc || '', (v) => { p.tc = v; }); def('fideNo', () => p.fideno || '', (v) => { p.fideno = v; });
      def('club', () => p.club || ''); def('ratingLog', () => (p.ratingLog = p.ratingLog || []));
      Object.defineProperty(p, '__px', { value: o, enumerable: false }); return o; };
    const ord = t.teams.slice().sort((a, b) => (a.tpn || 9999) - (b.tpn || 9999)), pls = [].concat(...ord.map(m => m.players.slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map(px)));
    pls.forEach((o, i) => { o.no = i + 1; });
    const cat = { id: 'c' + t.id, name: t.info.kategori || t.info.name, rounds: t.started ? [1] : [], players: pls };
    t.assets = t.assets || {}; t.card = t.card || {};
    const tn = { id: t.id, isTeam: true, info: t.info, cats: [cat], assets: t.assets, card: t.card };
    Object.defineProperty(tn, 'status', { get: () => t.status });
    Object.defineProperty(tn, 'lastRatingBatch', { get: () => t.lastRatingBatch, set: (v) => { t.lastRatingBatch = v; } });
    Object.defineProperty(tn, 'lastRatingAt', { get: () => t.lastRatingAt, set: (v) => { t.lastRatingAt = v; } });
    return tn; };
  A.tmAfterRating = (id) => { const t = teamsDB()[id]; if (t && !t.started) { t.teams.forEach(m => { delete m.__px; }); Tm.seed(t); } };
})();
