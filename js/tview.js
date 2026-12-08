/* Kategori bağlamında çalışan ekranlar: Ayar, Sporcular, Turlar, Sıralama, Çapraz Tablo, Kurallar. */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc, ACT, fmt } = A;
  const M = window.Model, E = window.Engine, R = window.Rules, I = window.Importer;
  const CT = () => A.ctx();
  const CAT = () => A.ctx().cat;
  const TN = () => A.ctx().tn;
  const nm = (p) => (p ? `${p.surname || ''} ${p.firstname || ''}`.trim() : '—');   // listelerde SOYAD Ad
  const clubS = (c) => { c = String(c || ''); return c.length > 25 ? c.slice(0, 25).trim() + '…' : c; };   // tablolarda kulüp adı en çok 25 karakter
  const nmt = (p) => (p && p.title ? p.title + ' ' : '') + nm(p);   // sıralamalarda unvan isimden önce
  const nmw = (p) => nmt(p) + (p.status === 'withdrawn' ? ' (çekildi' + (p.wdFrom ? ', ' + p.wdFrom + '. turdan' : '') + ')' : '');
  const pById = (c, id) => c.players.find(p => p.id === id);
  const sysName = (s) => (s === 'swiss' ? 'İsviçre Sistemi' : 'Berger (Döner) Sistem');
  const tbOrder = (c) => (M.sysOf(c) === 'swiss' ? c.settings.tbSwiss : c.settings.tbBerger);
  const rtg = (p) => E.startRating(p) || '';
  const rv = {}, sr = {};           // kategori başına: görüntülenen tur, sıralama turu
  const guard = A.mut;

  A.views.kurallar = () => vHelp();
  A.views.cat = (tab, tn, c) => ({ ayar: vAyar, spor: vSpor, rounds: vRounds, sonuc: vSonuc, stand: vStand, cross: vCross, help: vHelp, kayit: (t, k) => A.views.kayit({ tn: t, cat: k, tid: t.id, embed: true }) }[tab] || vSpor)(tn, c);
  const onlyDone = () => { const { tn } = CT(); return tn; };
  ACT.goR = (el) => { rv[CAT().id] = +el.dataset.a; if (+el.dataset.a >= 1) sr[CAT().id] = +el.dataset.a; A.render(); };
  ACT.goAyar = () => { const { tn, cat } = CT(); A.go(A.tnPath(tn, cat.id, 'ayar')); };
  ACT.goStand = () => { const { tn, cat } = CT(); A.go(A.tnPath(tn, cat.id, 'stand')); };
  ACT.print = () => A.doPrint();

  /* ============================================================= AYAR */
  function sched(c) { if (!c.schedule) c.schedule = { rounds: [], kayit: { d: '', t: '', t2: '' }, teknik: { d: '', t: '' }, odul: { d: '', t: '' } }; return c.schedule; }
  function fmtDT(d, tm) {
    if (!d && !tm) return '';
    let s = '';
    if (d) { const dt = new Date(d + 'T12:00:00'); s = isNaN(dt) ? d : dt.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + dt.toLocaleDateString('tr-TR', { weekday: 'long' }); }
    return (s + (tm ? ' ' + tm : '')).trim();
  }
  const defTimeTxt = (c) => { const d = c.schedule && +c.schedule.defaultTime; return d > 0 ? 'Default time: ' + d + ' dk (Art. 6.7.2)' : 'Default time: 0 – belirtilmedi (Art. 6.7.1: oyuncu, saati başlarken masada olmalı)'; };
  const roundWhen = (c, r) => { const x = (c.schedule && c.schedule.rounds[r - 1]) || {}; return fmtDT(x.d, x.t); };

  function vAyar(tn, c) {
    const s = c.settings, n = c.players.length, sug = M.suggest(c), sys = M.sysOf(c), started = c.started;
    const tr = M.totalRounds(c);
    const label = s.roundsManual ? '<span class="pill warn" title="Hakem tarafından elle değiştirildi">Elle</span>' : (sug.rounds != null ? `<span class="pill" title="${esc(sug.note)}">Öneri (${n} sporcu)</span>` : '<span class="pill err">Öneri yok</span>');
    autoSched(tn, c);
    let h = `<h2>${esc(c.name)} – kategori ve tur başlat</h2><div class="card">
      <div class="kv"><div><small>Sporcu sayısı</small><b>${n}</b></div><div><small>Sistem</small><b style="font-size:16px">${n >= 3 ? sysName(sys) : '—'}</b></div>
      <div><small>Tur sayısı</small><b>${tr || '—'}</b></div><div><small>Durum</small><b style="font-size:16px">${started ? 'Başladı' : 'Kayıt / hazırlık'}</b></div></div>`;
    h += '<div class="row frm">';
    h += `<div><label>Eşlendirme sistemi</label><select data-act="setSys" ${started || n < 3 ? 'disabled' : ''}><option value="swiss" ${sys === 'swiss' ? 'selected' : ''}>İsviçre</option><option value="berger" ${sys === 'berger' ? 'selected' : ''}>Berger (döner)</option></select></div>`;
    if (sys === 'swiss') h += `<div><label>İsviçre tur sayısı ${label}</label><input type="number" max="30" data-act="setRounds" value="${s.rounds == null ? '' : s.rounds}" placeholder="girin" min="${Math.max(1, c.rounds.length)}" title="${c.rounds.length ? 'Oynanırken de değiştirilebilir; eşlendirilmiş ' + c.rounds.length + ' turdan az olamaz' : ''}">${s.roundsManual ? '<button class="b sm sec" data-act="resetRounds" style="margin-top:4px">Öneriye dön</button>' : ''}</div>`;
    else h += `<div><label>Berger devre sayısı</label><select data-act="setDouble" ${started ? 'disabled' : ''}><option value="0" ${!M.effDouble(c) ? 'selected' : ''}>Tek devre (${R.bergerRounds(n, false)} tur)</option><option value="1" ${M.effDouble(c) ? 'selected' : ''}>Çift devre (${R.bergerRounds(n, true)} tur)</option></select></div>`;
    h += `<div><label>1. tur renk kurası (1 nolu sporcu)</label><select data-act="setInitW" ${c.rounds.length && sys === 'swiss' ? 'disabled' : ''}><option value="1" ${s.initialWhite ? 'selected' : ''}>Beyaz ile başlar</option><option value="0" ${!s.initialWhite ? 'selected' : ''}>Siyah ile başlar</option></select></div>
      <div><label>Bye (tur atlama) puanı</label>${sys === 'berger' ? '<select disabled><option>0 puan</option></select><small class="muted">Berger’de dinlenen tur puan almaz.</small>' : `<select data-act="setBye" ${c.rounds.length ? 'disabled title="PAB puanı eşlendirme başladıktan sonra değiştirilemez (C.04.1:3)"' : ''}><option value="1" ${s.byePoints == 1 ? 'selected' : ''}>1 puan (galibiyet)</option><option value="0.5" ${s.byePoints == 0.5 ? 'selected' : ''}>½ puan</option><option value="0" ${s.byePoints == 0 ? 'selected' : ''}>0 puan</option></select>`}</div></div>`;
    if (sys === 'swiss' && s.rounds > n - 1 && n > 1) h += `<div class="note">Tur sayısı (${s.rounds}) sporcu sayısından (${n}) fazla görünüyor; eşlendirme yapılamayabilir.</div>`;
    if (sys === 'swiss' && n >= 3 && n <= R.BERGER_MAX && !started) h += `<div class="note">${n} sporcu için Berger önerilir (Berger en çok ${R.BERGER_MAX} sporcu); İsviçre seçtiniz.</div>`;
    if (sys === 'berger' && n > R.BERGER_MAX && !started) h += `<div class="note err">Berger sistemi en çok ${R.BERGER_MAX} sporcu için kullanılır; ${n} sporcu için İsviçre seçin.</div>`;
    h += '</div>';
    const startRow = `<div class="card startcard"><div class="note info">Aşağıdaki sistem, tur sayısı ve tur programı tamamsa kategoriyi başlatın; ardından eşlendirme yapılır.</div><div class="row tight" style="margin-top:12px">${!started ? `<button class="b big" data-act="start" ${n < 3 || (sys === 'swiss' && !(tr >= 1)) ? 'disabled title="Önce tur sayısını girin"' : ''}>▶ Kategoriyi / turları başlat</button>` : `<button class="b sec" data-act="unstart" ${c.rounds.some(r => r.pairings.some(p => p.result)) ? 'disabled' : ''}>Başlatmayı geri al</button> <a class="b" href="#/t/${tn.id}/${c.id}/rounds">Eşlendirmeye git →</a>`}</div></div>`;
        const delRow = `<div class="card"><div class="row tight" style="align-items:center"><button class="b red" data-act="delCat" data-a="${c.id}" ${M.canDelete(c) ? '' : 'disabled title="Eşleştirmesi yapılmış kategori silinemez"'}>🗑 Bu kategoriyi sil</button>${M.canDelete(c) ? '' : '<small class="muted">Eşleştirmesi yapılmış kategori silinemez.</small>'}</div></div>`;
    return startRow + h + schedCard(tn, c) + pairCard(c) + tbSettings(c) + delRow;
  }
  ACT.setSys = guard((el) => { try { M.setSystem(CAT(), el.value); A.save(); } catch (e) { A.toast(e.message); } A.render(); });
  ACT.setRounds = guard((el) => { try { const c = CAT(), old = c.settings.rounds; M.setRounds(c, el.value); A.save(); if (c.rounds.length && c.settings.rounds !== old) A.toast('Tur sayısı ' + old + ' → ' + c.settings.rounds + ' olarak değiştirildi', 4000); } catch (e) { A.toast(e.message); } A.render(); });
  ACT.resetRounds = guard(() => { M.resetRounds(CAT()); A.save(); A.render(); });
  ACT.setDouble = guard((el) => { const c = CAT(); c.settings.double = el.value === '1'; M.recalcRounds(c); A.save(); A.render(); });
  ACT.setInitW = guard((el) => { CAT().settings.initialWhite = el.value === '1'; A.save(); A.render(); });
  ACT.setBye = guard((el) => { try { M.setByePoints(CAT(), el.value); A.save(); } catch (e) { A.toast(e.message, 5000); } A.render(); });
  ACT.pairMode = guard((el) => { const c = CAT(); c.settings.pairMode = el.value === 'fide2026' ? 'fide2026' : 'sm'; A.save(); A.render(); });
  ACT.halfMax = guard((el) => { const c = CAT(); c.settings.halfByeMax = Math.max(0, Math.min(5, Math.floor(+el.value) || 0)); A.save(); A.render(); });
  ACT.start = guard(async () => {
    const c = CAT(), { tn } = CT();
    // Başlangıç sırası Elo'ya göre kurulur: FIDE listesi bu aya ait değilse (ve FIDE No'lu sporcu varsa) uyar
    if (c.players.some(p => p.fideNo) && window.RatingMatch && RatingMatch.fideStatus(RatingMatch.loadFide()) !== 'guncel') {
      if (!(await A.ask('FIDE Elo listesi bu aya ait değil (ya da hiç yüklenmemiş). Başlangıç sıralaması Elo’ya göre yapıldığından önce UKD/ELO sayfasında güncel listeyle Elo’ları güncellemeniz önerilir.\n\nYine de başlatılsın mı?', { ok: 'Yine de başlat', title: 'Elo güncel olmayabilir' }))) return A.go('sorgu/' + tn.id);
    }
    try { M.startCategory(c); } catch (e) { return A.toast(e.message, 5000); }
    A.save(); A.snap('baslat'); A.toast(c.system === 'swiss' ? 'Kategori başladı – 1. turu eşleştirebilirsiniz' : 'Berger tablosu oluşturuldu'); rv[c.id] = 1; A.go(A.tnPath(tn, c.id, 'rounds'));
  });
  ACT.unstart = guard(async () => { const c = CAT(); if (!(await A.ask('Başlatma geri alınsın mı? (Berger tablosu / eşlendirmeler silinir)', { ok: 'Geri al', danger: true }))) return; try { M.unstartCategory(c); } catch (e) { return A.toast(e.message); } A.save(); A.render(); });

  /* Tur programı: turnuva başlama/bitiş tarihinden otomatik (1. tur 10:00, turlar arası 150 dk; kayıt kontrol 1 saat, teknik toplantı yarım saat önce) */
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const hmStr = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const addDay = (d, k) => { const dt = new Date(d + 'T12:00:00'); dt.setDate(dt.getDate() + k); return dt.toISOString().slice(0, 10); };
  function autoSched(tn, c, force) {
    const S = sched(c); if (force) S.manual = false;
    const d0 = tn.info && tn.info.date; if (S.manual || !d0 || isNaN(new Date(d0 + 'T12:00:00'))) return;
    const Rn = M.totalRounds(c) || 6, iv = S.iv || 150, t1 = toMin(S.t1 || '10:00') != null ? toMin(S.t1 || '10:00') : 600;
    const dE = tn.info.dateEnd && tn.info.dateEnd >= d0 ? tn.info.dateEnd : d0;
    const days = Math.max(1, Math.round((new Date(dE + 'T12:00:00') - new Date(d0 + 'T12:00:00')) / 864e5) + 1);
    const per = Math.min(4, Math.max(1, Math.ceil(Rn / days)));
    const rounds = []; let last = null;
    for (let i = 0; i < Rn; i++) { const day = Math.floor(i / per), k = i % per; last = { d: addDay(d0, day), t: hmStr(t1 + k * iv) }; rounds.push(last); }
    const next = { rounds, kayit: { d: d0, t: hmStr(Math.max(0, t1 - 60)), t2: hmStr(Math.max(0, t1 - 30)) }, teknik: { d: d0, t: hmStr(Math.max(0, t1 - 30)) }, odul: { d: last.d, t: hmStr(toMin(last.t) + iv) } };
    const cur = JSON.stringify([S.rounds, S.kayit, S.teknik, S.odul]);
    if (cur !== JSON.stringify([next.rounds, next.kayit, next.teknik, next.odul])) { Object.assign(S, next); A.save(); }
  }
  A.autoSched = autoSched;
  function schedCard(tn, c) {
    const Rn = M.totalRounds(c) || 6, S = sched(c);
    const perDay = {}; for (let i = 0; i < Rn; i++) { const d = (S.rounds[i] || {}).d; if (d) perDay[d] = (perDay[d] || 0) + 1; }
    const over = Object.entries(perDay).filter(([d, k]) => k > 4);
    const tempoWarn = [], tmin = R.tempoGap(tn.info.tempo), tmax = { '90+30': 2, '60+30': 3 }[String(tn.info.tempo || '').replace(/\s/g, '')];
    if (tmin) {
      const hm2 = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
      for (let i = 1; i < Rn; i++) { const a = S.rounds[i - 1] || {}, b = S.rounds[i] || {}, ta = hm2(a.t), tb = hm2(b.t); if (a.d && a.d === b.d && ta != null && tb != null && tb - ta < tmin) tempoWarn.push(`${i}. ve ${i + 1}. tur başlangıcı arası ${tb - ta} dk; ${tn.info.tempo} tempoda en az ${tmin} dk olmalı (TSF yönerge eki).`); }
    }
    if (tmax) Object.entries(perDay).filter(([d, k]) => k > tmax).forEach(([d, k]) => tempoWarn.push(`${fmtDT(d)}: ${k} tur; ${tn.info.tempo} tempoda günde en çok ${tmax} tur oynanır (TSF yönerge eki).`));
    const inp = (k, type, v) => `<input type="${type}" data-act="sch" data-a="${k}" value="${esc(v || '')}" style="padding:6px">`;
    return `<h2>Tur programı</h2><div class="card"><div class="row frm noprint"><div><label>1. tur saati</label><input type="time" data-act="schT1" value="${esc(S.t1 || '10:00')}"></div>
      <div><label>Turlar arası (dk)</label><input type="number" min="30" max="300" data-act="schIv" value="${S.iv || 150}"></div>
      <div><label title="Art. 6.7: tur başlangıcından sonra oyuncunun masaya gelebileceği süre (dk). 0 / boş = oyuncunun saati başlarken masada olmalı">Default time (dk)</label><input type="number" min="0" max="180" data-act="schDef" value="${S.defaultTime == null ? '' : S.defaultTime}" placeholder="0"></div>
      <div><label>&nbsp;</label><button class="b sec" data-act="autoSch" style="height:40px">${S.manual ? 'Otomatiğe dön' : 'Yeniden hesapla'}</button></div></div>
      <p class="muted" style="margin:6px 0 0">${tn.info.date ? (S.manual ? 'Program elle değiştirildi.' : `Program turnuva tarihlerinden (${esc(fmtDT(tn.info.date))}${tn.info.dateEnd ? ' – ' + esc(fmtDT(tn.info.dateEnd)) : ''}) otomatik hesaplanır; bir hücreyi değiştirirseniz elle moda geçer.`) : 'Turnuva ayarlarında başlama tarihi girilirse program otomatik dolar.'}</p>
      <div class="tblw" style="margin-top:8px"><table><tr><th>Etkinlik</th><th>Gün</th><th>Saat</th><th>Bitiş saati</th></tr>
      <tr><td>Kayıt kontrol</td><td>${inp('kayit|d', 'date', S.kayit.d)}</td><td>${inp('kayit|t', 'time', S.kayit.t)}</td><td>${inp('kayit|t2', 'time', S.kayit.t2)}</td></tr>
      <tr><td>Teknik toplantı</td><td>${inp('teknik|d', 'date', S.teknik.d)}</td><td>${inp('teknik|t', 'time', S.teknik.t)}</td><td></td></tr>
      ${Array.from({ length: Rn }, (_, i) => { const x = S.rounds[i] || {}; return `<tr><td><b>${i + 1}. Tur</b></td><td>${inp('r|' + i + '|d', 'date', x.d)}</td><td>${inp('r|' + i + '|t', 'time', x.t)}</td><td></td></tr>`; }).join('')}
      <tr><td>Ödül töreni</td><td>${inp('odul|d', 'date', S.odul.d)}</td><td>${inp('odul|t', 'time', S.odul.t)}</td><td class="muted">son turdan sonra</td></tr></table></div>
      ${tempoWarn.map(w => `<div class="note warn">${esc(w)}</div>`).join('')}
      ${over.length ? `<div class="note">Prosedür md.15/6: UKD hesaplamalarına dâhil etkinliklerde bir günde dörtten fazla tur oynatılamaz (${over.map(([d, k]) => fmtDT(d) + ': ' + k + ' tur').join('; ')}).</div>` : ''}
      </div>`;
  }
  ACT.sch = guard((el) => {
    const S = sched(CAT()), p = el.dataset.a.split('|'); S.manual = true;
    if (p[0] === 'r') { const i = +p[1]; S.rounds[i] = S.rounds[i] || {}; S.rounds[i][p[2]] = el.value; } else S[p[0]][p[1]] = el.value;
    A.save(); A.render();
  });
  ACT.schDef = guard((el) => { const S = sched(CAT()); S.defaultTime = el.value === '' ? null : Math.max(0, Math.min(180, Math.floor(+el.value) || 0)); A.save(); A.render(); });
  ACT.schT1 = guard((el) => { const c = CAT(), { tn } = CT(); sched(c).t1 = el.value || '10:00'; autoSched(tn, c, true); A.save(); A.render(); });
  ACT.schIv = guard((el) => { const c = CAT(), { tn } = CT(); sched(c).iv = Math.max(30, Math.min(300, +el.value || 150)); autoSched(tn, c, true); A.save(); A.render(); });
  ACT.autoSch = guard(() => { const c = CAT(), { tn } = CT(); autoSched(tn, c, true); A.save(); A.render(); });
  /* Eşlendirme kuralları: Swiss-Manager uyumu (varsayılan) / FIDE 2026 manual metni; yarım bye sınırı */
  function pairCard(c) {
    if (M.sysOf(c) !== 'swiss') return '';
    const s = c.settings, f = s.pairMode === 'fide2026';
    return `<h2>Eşlendirme kuralları</h2><div class="card"><div class="row frm"><div><label>Eşlendirme modu</label><select data-act="pairMode"><option value="fide2026" ${f ? 'selected' : ''}>FIDE 2026 (manual, varsayılan)</option><option value="sm" ${f ? '' : 'selected'}>Swiss-Manager uyumlu</option></select></div>
      <div><label>Yarım puanlık bye: sporcu başına en çok (C.05 6.7(4))</label><input type="number" min="0" max="5" data-act="halfMax" value="${s.halfByeMax == null ? 1 : s.halfByeMax}"></div></div>
      <small class="muted">Swiss-Manager modu: topscorer puanı ≥ %50; 1. tur renkleri listedeki sıraya göre; hükmenle biten çift tekrar eşlenmez; yarım bye PAB’ı engeller. FIDE 2026 modu manual metnine uyar: topscorer > %50 (C.04.3 1.8), hükmenli çift tekrar eşlenebilir ([C1] notu), yarım bye PAB’ı engellemez (C.04.1:4), 1. tur rengi başlangıç sıra numarası paritesine göre (5.2.5). Mod, yalnız sonraki turların eşlendirmesini etkiler.</small></div>`;
  }
  function tbSettings(c) {
    const sys = M.sysOf(c), key = sys === 'swiss' ? 'tbSwiss' : 'tbBerger', order = c.settings[key];
    const rest = E.TB_LIST.slice();   // Swiss-Manager gibi: kullanılanlar da listede kalır
    const opt = (k, sel) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(E.TB_DEFS[k].name)}</option>`;
    const btn = (op, lab, dis) => `<button class="b sm sec" style="display:block;width:100%;margin:0 0 6px" data-act="tbOp" data-a="${op}" ${dis ? 'disabled' : ''}>${lab}</button>`;
    const warn = [];
    const pos = (k) => order.indexOf(k);
    if (pos('buchc2') >= 0 && (pos('buchc1') < 0 || pos('buchc1') > pos('buchc2'))) warn.push('Buchholz Alttan -2, Alttan -1’den önce uygulanmamalı (TSF: alt bileşenler sırasıyla kullanılır).');
    if (pos('buchmed2') >= 0 && (pos('buchmed') < 0 || pos('buchmed') > pos('buchmed2'))) warn.push('Medyan -2, Medyan -1’den önce uygulanmamalı.');
    if (pos('progc2') >= 0 && (pos('progc1') < 0 || pos('progc1') > pos('progc2'))) warn.push('Eksiltilmiş Kademeli -2, -1’den önce uygulanmamalı.');
    if (pos('progc3') >= 0 && (pos('progc2') < 0 || pos('progc2') > pos('progc3'))) warn.push('Eksiltilmiş Kademeli -3, -2’den önce uygulanmamalı.');
    if (pos('buchmed') >= 0 && (M.totalRounds ? M.totalRounds(c) : 0) > 0 && M.totalRounds(c) <= 6) warn.push('5–6 turluk turnuvalarda Medyan -1 doğru sonuç vermez (TSF eğitim notu); Alttan -1 tercih edin.');
    const RATE = ['avgr', 'avgrc1', 'tpr', 'ptp', 'apro', 'appo', 'perf', 'rrp', 'sumopp1', 'rtng', 'rtngr'];
    if (order.some(k => RATE.includes(k)) && c.players.some(p => E.startRating(p) <= 0)) warn.push('Puansız (rating 0) sporcu var: rating tabanlı ölçütler (ARO, TPR, PTP, APRO, APPO, RTNG…) puansız sporcularda güvenilir değildir; manual Madde 10 puansız sporcuda bu ölçütlerin bırakılmasını ister.');
    const warnHtml = warn.length ? `<div class="note warn">${warn.map(esc).join('<br>')}</div>` : '';
    return `<h2>Eşitlik bozma sırası <small class="muted">(${sys === 'swiss' ? 'İsviçre' : 'Berger'})</small></h2><div class="card">
      ${warnHtml}
      <div class="row" style="align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div style="flex:1 1 300px"><label><b>Kullanılabilir eşitlik bozmalar</b></label><select id="tb_av" size="19" style="width:100%">${rest.map(k => opt(k, tbUI.av)).join('')}</select></div>
        <div style="flex:0 0 190px;padding-top:22px">${btn('add', 'Ekle →', false)}${btn('del', '← Eşitlik bozmayı geri al', !order.length)}${btn('up', 'Satır −1 (yukarı)', !order.length)}${btn('down', 'Satır +1 (aşağı)', !order.length)}${btn('clear', 'Tüm eşitlik bozmaları sil', !order.length)}<button class="b sm" style="display:block;width:100%;margin:6px 0 0" data-act="tbParam" ${order.some(k => E.TB_PARAM_DEFS[k]) ? '' : 'disabled'} title="Soldaki listeden seçili ölçütün parametreleri (Swiss-Manager’daki “Parametre değiştir” gibi)">Parametre değiştir</button></div>
        <div style="flex:1 1 300px"><label><b>Kullanılan (sıralama buna göre alınır)</b></label><select id="tb_us" size="12" style="width:100%"><option disabled>Puanlar (masa puanı) [1]</option>${order.map((k, i) => `<option value="${k}" ${tbUI.us === k ? 'selected' : ''}>${i + 1}. ${esc(tbName(k, c))}${tbLab(k, c)}</option>`).join('')}</select></div>
      </div>
      <div class="row tight" style="margin-top:8px"><button class="b sm sec" data-act="tbReset">Yönerge sırası (${sys === 'swiss' ? 'İsviçre' : 'Berger'})</button><span class="muted">Yönerge: ${E.DEFAULT_TB[sys].map(k => (/\[(\d+)\]/.exec(E.TB_DEFS[k].name) || [0, k])[1]).map(n => '[' + n + ']').join(' → ')} → kura. Değişiklik yalnız sıralamayı etkiler.</span></div>
      <div style="margin-top:12px"><label>Oynanmamış oyunlar (hükmen, bye, gelmeyen) Buchholz/SB hesabında</label><select data-act="tbUnp"><option value="sm" ${c.settings.tbUnplayed === 'sm' ? 'selected' : ''}>Swiss-Manager gibi</option><option value="fide2026" ${c.settings.tbUnplayed === 'fide2026' ? 'selected' : ''}>FIDE 2026 (manual Madde 16, varsayılan)</option></select><small class="muted">Swiss-Manager: rakibin gerçek puanı (eşlenmediği tur ½); hükmen galibiyet/bye oyuncunun kendi puanı, puansız oynanmamış oyun 0. FIDE 2026: oynanmamış tur için min(kendi puanı, tavan) ve VUR kuralı (Madde 16; manual başlığı “Until 28th February 2026” der, örnekleri yeni davranışı gösterir — resmî Handbook ile hakem teyit etmelidir)${sys === 'berger' ? '; Berger’de hükmenli oyun normal oyun sayılır (C.07 15.2)' : ''}.</small></div>`;
  }
  const tbKey = (c) => (M.sysOf(c) === 'swiss' ? 'tbSwiss' : 'tbBerger');
  /** Ölçüt adının yanında parametre özeti: kayıtlı parametre yoksa (eski kayıt) boş. */
  /** Kullanılan listede Buchholz/SB adındaki yıl, “1 Mart 2026” kutusuna göre (2026 / 2023) gösterilir. */
  const tbName = (k, c) => ((k === 'buchc1' || k === 'sb') && E.tbParamsOf(c.settings, k) && c.settings.tbUnplayed === 'fide2026') ? E.TB_DEFS[k].name.replace('(2023)', '(2026)') : E.TB_DEFS[k].name;
  const tbLab = (k, c) => { const pr = E.tbParamsOf(c.settings, k); return pr ? ' ' + E.tbParamLabel(k, pr) : ''; };
  ACT.tbUnp = guard((el) => { const c = CAT(); c.settings.tbUnplayed = el.value === 'fide2026' ? 'fide2026' : 'sm'; A.save(); A.render(); });
  const tbUI = { av: '', us: '' };
  ACT.tbOp = guard((el) => {
    const c = CAT(), a = c.settings[tbKey(c)], op = el.dataset.a, ka = ($('#tb_av') || {}).value || '', ku = ($('#tb_us') || {}).value || '';
    if (op === 'add') { if (!ka) throw new Error('Soldaki listeden bir eşitlik bozma seçin.'); if (a.includes(ka)) throw new Error('Bu eşitlik bozma zaten kullanılıyor.'); a.push(ka); tbUI.us = ka; tbUI.av = ''; if (E.TB_PARAM_DEFS[ka]) { const tp = c.settings.tbParams = c.settings.tbParams || {}; if (!tp[ka]) tp[ka] = Object.assign({}, E.TB_PARAM_DEFS[ka].def); } }
    else if (op === 'clear') { a.length = 0; tbUI.us = ''; }
    else { if (!ku) throw new Error('Sağdaki listeden bir eşitlik bozma seçin.'); const i = a.indexOf(ku);
      if (op === 'del' && i >= 0) { a.splice(i, 1); tbUI.us = ''; tbUI.av = ku; } else if (op === 'up' && i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; tbUI.us = ku; } else if (op === 'down' && i >= 0 && i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; tbUI.us = ku; } else tbUI.us = ku; }
    A.save(); A.render(); });

  /* Eşitlik bozma parametre ekranı (Swiss-Manager “Parametre değiştir”): seçili ölçütün parametrelerini düzenler; varsayılan değerler Swiss-Manager’daki seçili olanlardır. */
  ACT.tbParam = guard(() => {
    const c = CAT(), ku = ($('#tb_us') || {}).value || '';
    if (!ku) throw new Error('Sağdaki “Kullanılan” listeden parametresi değişecek eşitlik bozmayı seçin.');
    if (!E.TB_PARAM_DEFS[ku]) throw new Error('Bu eşitlik bozmanın ayarlanabilir parametresi yok.');
    const pr = E.tbParamsOf(c.settings, ku) || Object.assign({}, E.TB_PARAM_DEFS[ku].def);
    const rad = (nm, v, cur, lab, dis) => `<label class="chk"><input type="radio" name="${nm}" value="${v}" ${String(cur) === String(v) ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${lab}</label>`;
    const chk = (id, on, lab, dis) => `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${lab}</label>`;
    const box = (t, inner) => `<fieldset style="border:1px solid var(--line,#ccc);border-radius:6px;margin:8px 0;padding:6px 10px"><legend class="muted" style="padding:0 4px">${t}</legend>${inner}</fieldset>`;
    const num = (id, v) => `<input id="${id}" type="number" step="any" value="${esc(v)}" style="width:90px">`;
    const inp = (id, lab, v) => `<div class="row tight" style="align-items:center;justify-content:space-between;margin:6px 0"><label style="margin:0">${lab}</label>${num(id, v)}</div>`;
    const nm = esc(tbName(ku, c));
    let body = '';
    if (ku === 'directfide') {
      body = chk('tp_forfP', pr.forfP, 'Seçenek /P: hükmenle sonuçlanan oyunlar, eşlenen rakibe karşı oynanmış oyun sayılır');
    } else if (ku === 'buchc1' || ku === 'sb') {
      const cut = (id, cur) => [0, 1, 2].map(v => rad(id, v, cur, v)).join('');
      body = box('… ile ağırlık', rad('tp_w', 'masa', 'masa', 'Masa puanları') + rad('tp_w', 'mac', 'masa', 'Maç puanları', true))
        + box('Hesaplamaya alınmayan maç sayısı', `<div class="row tight" style="align-items:flex-start"><div style="flex:1"><b>En iyi sonuç</b>${cut('tp_best', pr.best)}</div><div style="flex:1"><b>En kötü sonuç</b>${cut('tp_worst', pr.worst)}</div></div>`)
        + chk('tp_forfP', pr.forfP, 'Seçenek /P: hükmenle sonuçlanan oyunlar, eşlenen rakibe karşı oynanmış oyun sayılır')
        + chk('tp_v26', c.settings.tbUnplayed === 'fide2026', 'Valid from 1 March 2026 (FIDE 2026, Madde 16: oynanmamış oyunlar)')
        + chk('tp_p31', false, 'Maç puanlarını 2,1,0 yerine 3,1,0 ile hesapla', true)
        + (ku === 'buchc1' ? chk('tp_fore', pr.fore, 'Seçenek /F: Buchholz yerine Fore Buchholz kullan (son tur ½-½ sayılır)') : '')
        + `<small class="muted">${ku === 'sb' ? 'En iyi/en kötü: en büyük/en küçük çarpım (rakip puanı × sonuç) toplamdan çıkarılır.' : 'En kötü 1: en düşük rakip puanı çıkarılır; en iyi: en yüksek rakip puanı çıkarılır.'} “1 Mart 2026” kutusu, bu kategorinin “Oynanmamış oyunlar” ayarıyla aynıdır.</small>`;
    } else if (ku === 'mp') {
      body = box('Puanlar için', inp('tp_win', 'Kazanç', pr.win) + inp('tp_draw', 'Berabere', pr.draw) + inp('tp_loss', 'Kayıp', pr.loss) + inp('tp_floss', 'Kayıp (Hükmen)', pr.forfLoss))
        + chk('tp_unp', pr.unplayed, '+ oynanmamış turlar için verilen maç puanları (bye)');
    } else if (ku === 'mpbw') {
      body = box('Puan sayısı', `<table style="width:auto"><tr><td>Galibiyet beyaz / siyah</td><td>${num('tp_ww', pr.winW)}</td><td>${num('tp_wb', pr.winB)}</td></tr><tr><td>Beraberlik beyaz / siyah</td><td>${num('tp_dw', pr.drawW)}</td><td>${num('tp_db', pr.drawB)}</td></tr><tr><td>Mağlubiyet</td><td>${num('tp_l', pr.loss)}</td><td></td></tr></table>`);
    } else if (ku === 'rrp') {
      body = box('Hesaplanmayan oyun sayısı', `<div class="row tight"><div style="flex:1"><b>En iyi rating</b>${rad('tp_rb', 0, 0, 0, true)}${rad('tp_rb', 1, 0, 1, true)}${rad('tp_rb', 2, 0, 2, true)}</div><div style="flex:1"><b>En düşük rating</b>${rad('tp_rw', 0, 0, 0, true)}${rad('tp_rw', 1, 0, 1, true)}${rad('tp_rw', 2, 0, 2, true)}</div></div>`)
        + box('Kullanılan rating', inp('tp_min', 'En düşük rating (kuvvet derecesi olmayan sporcular için)', pr.minRating))
        + box('Kendi puanlarını ekle', rad('tp_own', 'h', 'e', 'Hayır', true) + rad('tp_own', 'e', 'e', 'Evet', true));
    } else if (ku === 'perf') {
      body = box('Rating-performans (rp)', rad('tp_mode', 1, pr.mode, 'Fide rating, ulusal rating, sonra varsayılan değer') + rad('tp_mode', 2, pr.mode, 'Fide rating, sonra varsayılan değer') + rad('tp_mode', 3, pr.mode, 'Sadece Fide rating, diğer maçlar sayılmayacak'))
        + inp('tp_def', 'Varsayılan değer', pr.def) + chk('tp_lim', pr.limit400, 'Rating farkı limiti 400')
        + chk('tp_spc', pr.special, 'FIDE ratingi olmayan sporcular için özel kullanım (Ra + 15, %50’nin üzerinde puan alan her yarım puan için Ra + 15)', true)
        + '<small class="muted">Özel kullanım kutusu bu sürümde hesaba katılmaz.</small>';
    } else if (ku === 'avgr') {
      const cut = (id, cur) => [0, 1, 2].map(v => rad(id, v, cur, v)).join('');
      body = box('Hesaplamaya alınmayan maç sayısı', `<div class="row tight" style="align-items:flex-start"><div style="flex:1"><b>En iyi sonuç</b>${cut('tp_best', pr.best)}</div><div style="flex:1"><b>En kötü sonuç</b>${cut('tp_worst', pr.worst)}</div></div>`)
        + inp('tp_min', 'En düşük rating (kuvvet derecesi olmayan sporcular için)', pr.minRating);
    } else if (ku === 'prog') {
      body = box('… ile ağırlık', rad('tp_w', 'masa', 'masa', 'Masa puanları') + rad('tp_w', 'mac', 'masa', 'Maç puanları', true))
        + box('Hesaplamaya alınmayan maç sayısı', `<b>En kötü sonuç</b>${[0, 1, 2].map(v => rad('tp_worst', v, pr.worst, v)).join('')}`);
    } else if (ku === 'koya') {
      body = box('… ile ağırlık', rad('tp_w', 'masa', 'masa', 'Masa puanları') + rad('tp_w', 'mac', 'masa', 'Maç puanları', true)) + inp('tp_pct', 'Yüzdelik sınır', pr.pct);
    } else if (ku === 'tpr') {
      body = box('Eşitlik bozma türü', rad('tp_type', 'TPR', pr.type, 'Turnuva performans ratingi (TPR)') + rad('tp_type', 'APRO', pr.type, 'Turnuvadaki rakiplerin performans ratingleri ortalaması (APRO)') + rad('tp_type', 'MTP', pr.type, 'Mükemmel Turnuva Performansı (MTP)') + rad('tp_type', 'APPO', pr.type, 'Turnuvadaki rakiplerin performans ortalaması (APPO)'))
        + inp('tp_min', 'En düşük rating (kuvvet derecesi olmayan sporcular için)', pr.minRating);
    } else if (ku === 'aob') {
      body = chk('tp_fore', pr.fore, 'Seçenek /F: Buchholz yerine Fore Buchholz kullan (son tur ½-½ sayılır)');
    } else if (ku === 'wins') {
      body = box('Birincil puan', rad('tp_p', 'mac', 'masa', 'Maç puanları', true) + rad('tp_p', 'masa', 'masa', 'Masa puanları', true))
        + box('Galibiyet sayısı', rad('tp_var', 'WIN', pr.variant, 'Galibiyet Sayısı (WIN)') + rad('tp_var', 'WON', pr.variant, 'Kazanılan Oyun Sayısı (WON)') + rad('tp_var', 'BWG', pr.variant, 'Siyah ile Galibiyet Sayısı (BWG)'))
        + box('Oyun sayısı', rad('tp_var', 'BPG', pr.variant, 'Siyah ile oynanan oyun sayısı (BPG)'))
        + chk('tp_forfW', pr.forfWin, 'hükmenleri say') + chk('tp_bye', true, 'Tur atlama kazanç sayıldı', true);
    }
    A.dialog(`<h3>Eşitlik bozma ayarları</h3><p class="muted" style="margin-top:0"><b>${nm}</b></p>${body}
      <div class="row tight" style="margin-top:12px"><button class="b" id="tp_ok">Tamam</button><button class="b sec" data-close>İptal</button></div>`, d => {
      $('#tp_ok', d).onclick = () => {
        const v = (id) => { const e = d.querySelector('input[name="' + id + '"]:checked'); return e ? e.value : null; };
        const on = (id) => { const e = d.querySelector('#' + id); return !!(e && e.checked); };
        const q = {};
        if (ku === 'directfide') q.forfP = on('tp_forfP');
        else if (ku === 'buchc1' || ku === 'sb') {
          q.best = +v('tp_best') || 0; q.worst = +v('tp_worst') || 0; q.forfP = on('tp_forfP'); if (ku === 'buchc1') q.fore = on('tp_fore');
          if (on('tp_v26')) c.settings.tbUnplayed = 'fide2026'; else if (c.settings.tbUnplayed === 'fide2026') c.settings.tbUnplayed = 'sm';
        } else if (ku === 'aob') q.fore = on('tp_fore');
        else if (ku === 'wins') { q.variant = v('tp_var') || 'WIN'; q.forfWin = on('tp_forfW'); }
        else {
          const n = (id, d) => { const e = d.querySelector('#' + id), x = e ? parseFloat(String(e.value).replace(',', '.')) : NaN; return Number.isFinite(x) ? x : null; };
          if (ku === 'mp') Object.assign(q, { win: n('tp_win', d), draw: n('tp_draw', d), loss: n('tp_loss', d), forfLoss: n('tp_floss', d), unplayed: on('tp_unp') });
          else if (ku === 'mpbw') Object.assign(q, { winW: n('tp_ww', d), winB: n('tp_wb', d), drawW: n('tp_dw', d), drawB: n('tp_db', d), loss: n('tp_l', d) });
          else if (ku === 'rrp') q.minRating = n('tp_min', d);
          else if (ku === 'perf') Object.assign(q, { mode: +v('tp_mode') || 1, def: n('tp_def', d), limit400: on('tp_lim'), special: on('tp_spc') });
          else if (ku === 'avgr') Object.assign(q, { best: +v('tp_best') || 0, worst: +v('tp_worst') || 0, minRating: n('tp_min', d) });
          else if (ku === 'prog') q.worst = +v('tp_worst') || 0;
          else if (ku === 'koya') q.pct = n('tp_pct', d);
          else if (ku === 'tpr') Object.assign(q, { type: v('tp_type') || 'TPR', minRating: n('tp_min', d) });
          for (const kk of Object.keys(q)) if (q[kk] === null) delete q[kk];   // geçersiz sayı → varsayılan
        }
        c.settings.tbParams = c.settings.tbParams || {}; c.settings.tbParams[ku] = Object.assign({}, E.TB_PARAM_DEFS[ku].def, q);
        tbUI.us = ku; A.save(); d.close(); A.render();
      };
    });
  });
  ACT.tbReset = guard(() => { const c = CAT(); tbUI.us = ''; tbUI.av = ''; c.settings[tbKey(c)] = E.DEFAULT_TB[M.sysOf(c)].slice(); c.settings.tbParams = E.defaultTbParams(); A.save(); A.render(); });

  /* ============================================================= SPORCULAR */
  /* Sporcu tablosunda gösterilecek sütunlar (kullanıcı seçer; bu cihazda saklanır) */
  const maskTC = (s) => (s && s.length === 11 ? s.slice(0, 3) + '******' + s.slice(-2) : (s || ''));
  const SPC = {
    no: { l: 'No', def: 1, th: '<th class="n">No</th>', td: ({ p }) => `<td class="n c-no">${p.no || ''}</td>` },
    name: { l: 'Soyad Ad', def: 1, th: '<th>Soyad Ad</th>', td: ({ p, other }) => `<td class="c-nm"><b>${esc(nmt(p))}</b>${p.female ? ' <span class="pill gray">K</span>' : ''}${other[p.kisiId] ? ` <span class="pill gray" title="${esc(other[p.kisiId].join(', '))}">+${other[p.kisiId].length} kategori</span>` : ''}</td>` },
    club: { l: 'Kulüp', def: 1, th: '<th>Kulüp</th>', td: ({ p }) => `<td class="c-club" title="${esc(p.club)}">${esc(clubS(p.club))}</td>` },
    fed: { l: 'Federasyon', def: 2, th: '<th>Fed</th>', td: ({ p }) => `<td class="c-x" data-l="Fed">${esc(p.fed)}</td>` },
    yr: { l: 'Doğum yılı', def: 1, th: '<th class="n">Doğum</th>', td: ({ p }) => `<td class="n c-yr" data-l="Doğum">${esc(p.birthYear || '')}</td>` },
    ukd: { l: 'UKD', def: 1, th: '<th class="n">UKD</th>', td: ({ p }) => `<td class="n c-ukd" data-l="UKD">${p.rating || ''}</td>` },
    elo: { l: 'ELO', def: 1, th: '<th class="n">ELO</th>', td: ({ p }) => `<td class="n c-elo" data-l="ELO">${p.elo || ''}</td>` },
    fide: { l: 'FIDE No', def: 2, th: '<th>FIDE No</th>', td: ({ p }) => `<td class="c-x" data-l="FIDE">${esc(p.fideNo)}</td>` },
    title: { l: 'Unvan', def: 2, th: '<th>Unvan</th>', td: ({ p }) => `<td class="c-x" data-l="Unvan">${esc(p.title || '')}</td>` },
    tc: { l: 'TC kimlik (maskeli) – kişisel veri', def: 0, th: '<th>TC</th>', td: ({ p }) => `<td class="c-x" data-l="TC">${esc(maskTC(p.tc))}</td>` },
    tel: { l: 'Telefon – kişisel veri', def: 0, th: '<th>Telefon</th>', td: ({ p }) => `<td class="c-x" data-l="Tel">${esc(p.tel || '')}</td>` },
    status: { l: 'Durum', def: 1, th: '<th>Durum</th>', td: ({ p, wd }) => `<td class="c-st">${wd ? A.stIco('x', 'Çekildi' + (p.wdFrom ? ' (' + p.wdFrom + '. turdan)' : ''), 'err') : (p.joinRound > 1 ? '<span class="pill warn">' + p.joinRound + '. turdan</span>' : A.stIco('ok', 'Aktif'))}</td>` }
  };
  const SPC_KEY = 'eslestirme-spcols';
  const spCols = () => {
    let sv = null; try { sv = JSON.parse(localStorage.getItem(SPC_KEY) || 'null'); } catch (e) { /* yok */ }
    if (Array.isArray(sv)) { const o = Object.keys(SPC).filter(k => sv.includes(k)); if (o.length) return o; }
    const wide = window.innerWidth > 1100;
    return Object.keys(SPC).filter(k => SPC[k].def === 1 || (SPC[k].def === 2 && wide));
  };
  ACT.spCols = () => {
    const cur = new Set(spCols());
    A.dialog(`<h3>Sporcular tablosunda gösterilecek bilgiler</h3><p class="muted" style="margin-top:0">Seçiminiz bu cihazda saklanır.</p>
      ${Object.keys(SPC).map(k => `<label class="chk"><input type="checkbox" data-k="${k}" ${cur.has(k) ? 'checked' : ''}> ${esc(SPC[k].l)}</label>`).join('')}
      <div class="note" style="margin-top:8px">TC kimlik ve telefon kişisel veridir (KVKK). Ekranı başkalarına göstermeden önce kapatın; ekran görüntüsü paylaşırken dikkat edin.</div>
      <div class="row tight" style="margin-top:12px"><button class="b" id="sc_ok">Uygula</button><button class="b sec" id="sc_def">Varsayılan</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#sc_ok', d).onclick = () => { const v = [...d.querySelectorAll('input[data-k]')].filter(x => x.checked).map(x => x.dataset.k); if (!v.length) return A.toast('En az bir sütun seçin.'); try { localStorage.setItem(SPC_KEY, JSON.stringify(v)); } catch (e) { /* yok */ } d.close(); A.render(); };
      $('#sc_def', d).onclick = () => { try { localStorage.removeItem(SPC_KEY); } catch (e) { /* yok */ } d.close(); A.render(); };
    });
  };
  const spSel = new Set();
  /* Sporcu tablosu: sütun başlığına tıklayınca sıralama + arama kutusu (yalnız görünümü etkiler; başlangıç numaraları değişmez) */
  const spView = { k: '', dir: 1, q: '' };
  const SP_NUM = { no: 1, yr: 1, ukd: 1, elo: 1, fide: 1 }, SP_DESC1 = { ukd: 1, elo: 1 };
  const SP_VAL = {
    no: (p) => p.no || 0, name: (p) => nm(p), club: (p) => p.club || '', fed: (p) => p.fed || '', yr: (p) => +p.birthYear || 0, ukd: (p) => p.rating || 0, elo: (p) => p.elo || 0,
    fide: (p) => +p.fideNo || 0, title: (p) => p.title || '', tc: (p) => p.tc || '', tel: (p) => p.tel || '', status: (p) => (p.status === 'withdrawn' ? 2 : (p.joinRound > 1 ? 1 : 0))
  };
  const spCmp = (k, dir) => (a, b) => {
    const x = SP_VAL[k](a), y = SP_VAL[k](b), ex = (v) => v === 0 || v === '';
    if (ex(x) !== ex(y)) return ex(x) ? 1 : -1;   // boş değerler her zaman sonda
    return (SP_NUM[k] || k === 'status' ? x - y : String(x).localeCompare(String(y), 'tr')) * dir;
  };
  const spHay = (p) => [p.no, nmt(p), p.surname, p.firstname, p.club, p.fed, p.fideNo, p.rating, p.elo, p.birthYear, p.title].join(' ');
  const spNorm = (t) => String(t || '').toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (ch) => 'cgiosu'['çğıöşü'.indexOf(ch)]);   // 'isik' = 'Işık'
  const spTh = (k, th) => th.replace(/^<th([^>]*)>([\s\S]*)<\/th>$/, (m, at, inner) => {
    const on = spView.k === k, ar = on ? (spView.dir > 0 ? ' ▲' : ' ▼') : '';
    return `<th${at} data-act="spSort" data-a="${k}" tabindex="0" style="cursor:pointer;user-select:none" title="Sıralamak için tıklayın" aria-sort="${on ? (spView.dir > 0 ? 'ascending' : 'descending') : 'none'}">${inner}${ar}</th>`;
  });
  ACT.spSort = (el) => { const k = el.dataset.a; if (!SP_VAL[k]) return; if (spView.k === k) { if (spView.dir === (SP_DESC1[k] ? -1 : 1)) spView.dir = -spView.dir; else spView.k = ''; } else { spView.k = k; spView.dir = SP_DESC1[k] ? -1 : 1; } A.render(); };
  ACT.spQClear = () => { spView.q = ''; A.render(); };
  document.addEventListener('input', (e) => {
    const t = e.target; if (!t || t.id !== 'sp_q') return;
    spView.q = t.value; const q = spNorm(spView.q).trim().split(/\s+/).filter(Boolean); let shown = 0;
    document.querySelectorAll('table.sp tr[data-q]').forEach(tr => { const ok = q.every(w => tr.dataset.q.includes(w)); tr.style.display = ok ? '' : 'none'; if (ok) shown++; });
    const cn = document.getElementById('sp_cnt'); if (cn) cn.textContent = q.length ? shown + ' sporcu bulundu' : '';
  });
  document.addEventListener('keydown', (e) => { const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t && t.tagName === 'TH' && t.dataset && t.dataset.act === 'spSort') { e.preventDefault(); ACT.spSort(t); } });
  function vSpor(tn, c) {
    const cols = spCols();
    const n = c.players.length, locked = c.started && c.system === 'berger', canAdd = M.canAddPlayer(c);
    const can = M.canDelete(c), reo = M.canReorder(c), sel = [...spSel].filter(id => c.players.some(p => p.id === id));
    const others = tn.cats.filter(x => x !== c && !x.rounds.length);
    const players = c.players.slice().sort((a, b) => (a.no || 9999) - (b.no || 9999) || E.startRating(b) - E.startRating(a));
    if (spView.k && SP_VAL[spView.k] && cols.includes(spView.k)) players.sort(spCmp(spView.k, spView.dir)); else spView.k = '';
    const sq = spNorm(spView.q).trim().split(/\s+/).filter(Boolean), shown0 = sq.length ? players.filter(p => sq.every(w => spNorm(spHay(p)).includes(w))).length : 0;
    const other = {}; tn.cats.forEach(x => { if (x !== c) x.players.forEach(p => { (other[p.kisiId] = other[p.kisiId] || []).push(x.name); }); });
    const quota = +tn.info.quota || 0, tot = M.countPlayers(tn);
    return `<h2>Sporcular <span class="pill">${n}</span></h2>${quota && tot > quota ? `<div class="note err noprint">Yönergedeki kontenjan ${quota} sporcu; şu an turnuvada ${tot} sporcu var.</div>` : ''}
    <div class="card noprint"><div class="row tight">
      <button class="b" data-act="addP" ${canAdd ? '' : 'disabled'}>+ Sporcu ekle</button>
      <button class="b" data-act="impP" ${canAdd ? '' : 'disabled'}>📄 Excel / CSV yükle</button>
      <button class="b sec" data-act="fromT" ${canAdd ? '' : 'disabled'}>Başka kategoriden aktar</button>
      ${can && n ? `<span class="tb-sep" aria-hidden="true"></span><button class="b sec" data-act="spAll">${sel.length === n ? 'Seçimi kaldır' : 'Tümünü seç'}</button><button class="b red" data-act="delSel" ${sel.length ? '' : 'disabled'}>Seçilenleri sil${sel.length ? ' (' + sel.length + ')' : ''}</button>${sel.length ? `<span class="selcount">${sel.length} / ${n} seçili</span>` : ''}` : ''}
      ${reo && n > 1 ? '<button class="b sec" data-act="spResort" title="UKD/ELO → unvan → soyad A–Z kuralıyla tüm numaraları yeniden verir">↻ Başlangıç sıralamasını yenile</button>' : ''}
      <button class="b sec" data-act="spCols" title="Tabloda gösterilecek bilgileri seçin">☰ Sütunlar</button>
      <button class="b sec" data-act="print">Yazdır</button></div>
      ${n > 1 ? `<div class="row tight" style="margin-top:8px;align-items:center"><input id="sp_q" type="search" value="${esc(spView.q)}" placeholder="Sporcu ara: ad, soyad, kulüp, no, UKD, ELO, FIDE…" aria-label="Sporcu ara" style="flex:1 1 260px;max-width:420px" autocomplete="off"><span class="muted" id="sp_cnt">${sq.length ? shown0 + ' sporcu bulundu' : ''}</span></div>` : ''}
      ${!c.started ? `<div class="note info">Başlangıç sıralaması: <b>kuvvet puanı</b> (UKD/ELO’nun yükseği) → <b>unvan</b> → <b>alfabetik</b>. ${n > R.BERGER_MAX ? '' : 'Berger sisteminde numaralar <b>kura ile</b> verilir (başlatılırken). '}${n && n <= R.BERGER_MAX ? '<button class="b sm sec" data-act="drawB">Kura çek</button>' : ''}</div>` : ''}
      ${c.started && c.system === 'swiss' && !canAdd ? '<div class="note">Prosedür md.17(3): 2. tur eşlendirmesi duyurulduktan sonra yeni sporcu alınmaz.</div>' : ''}
      ${locked ? '<div class="note">Berger turnuvası başladı; sporcu listesi kilitli (çekilme yapılabilir).</div>' : ''}</div>
    <div class="card"><div class="tblw fit"><table class="sp"><tr>${can ? `<th class="noprint c-chk"><input type="checkbox" data-act="spAllChk" ${n && sel.length === n ? 'checked' : ''} aria-label="Tümünü seç / kaldır"></th>` : ''}${cols.map(k => (SP_VAL[k] ? spTh(k, SPC[k].th) : SPC[k].th)).join('')}<th class="noprint"></th></tr>
    ${players.map(p => { const wd = p.status === 'withdrawn'; const ctx = { p, wd, other }; return `<tr data-q="${esc(spNorm(spHay(p)))}" ${sq.length && !sq.every(w => spNorm(spHay(p)).includes(w)) ? 'style="display:none"' : ''} class="${wd ? 'out' : ''}${spSel.has(p.id) ? ' sel' : ''}">${can ? `<td class="noprint c-chk"><input type="checkbox" data-act="spChk" data-a="${p.id}" ${spSel.has(p.id) ? 'checked' : ''} aria-label="Seç"></td>` : ''}${cols.map(k => SPC[k].td(ctx)).join('')}
      <td class="noprint act-cell">${A.ib('editP', p.id, 'edit', 'Düzenle', 'sec', locked ? 'disabled' : '')}
        ${others.length && can ? A.ib('moveP', p.id, 'move', 'Kategori değiştir') : ''}
        ${wd ? A.ib('reactP', p.id, 'undo', 'Çekilmeyi geri al') : (c.started && !can ? A.ib('wdP', p.id, 'wd', 'Turnuvadan çekil', 'red') : '')}
        ${can ? A.ib('delP', p.id, 'del', 'Sporcuyu sil', 'red') : ''}</td></tr>`; }).join('') || `<tr><td colspan="${cols.length + 2}" class="muted">Henüz sporcu eklenmedi. Excel/CSV içe aktarın, tablodan yapıştırın veya tek tek ekleyin.</td></tr>`}
    </table></div></div>
    <div class="row tight noprint wnav" style="margin-top:12px"><button class="b" data-act="goAyar" ${n < 3 ? 'disabled title="En az 3 sporcu gerekli"' : ''}>İleri → Kategori ve tur başlat</button></div>`;
  }
  /* Şablonun TÜM bilgi alanları tek formda (Sporcu ekle/düzenle + sihirbaz elle ekleme). x: id öneki. */
  const TITLES = ['GM', 'IM', 'WGM', 'FM', 'WIM', 'CM', 'WFM', 'WCM'];
  const pForm = (p, x) => { x = x || 'f_'; return `<div class="row"><div><label>firstname (ad) *</label><input id="${x}ad" required aria-required="true" value="${esc(p.firstname || '')}" maxlength="60"></div><div><label>surname (soyad) *</label><input id="${x}soyad" required aria-required="true" value="${esc(p.surname || '')}" maxlength="60"></div></div>
    <div class="row" style="margin-top:8px"><div><label>Unvan</label><select id="${x}title"><option value=""></option>${TITLES.map(t => `<option ${p.title === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><label>Cinsiyet</label><select id="${x}f"><option value="">Belirtilmedi</option><option value="0" ${p.female === false ? 'selected' : ''}>Erkek</option><option value="1" ${p.female ? 'selected' : ''}>Kız / Kadın</option></select></div>
    <div><label>Doğum tarihi</label><input id="${x}bd" type="date" value="${esc(p.birthDate || '')}"></div></div>
    <div class="row" style="margin-top:8px"><div><label>UKD (ulusal puan)</label><input id="${x}rating" type="number" min="0" max="4000" value="${p.rating || ''}"></div><div><label>ELO</label><input id="${x}elo" type="number" min="0" max="4000" value="${p.elo || ''}"></div>
    <div><label>FIDE No</label><input id="${x}fide" value="${esc(p.fideNo || '')}" maxlength="12" inputmode="numeric"></div><div><label>Federasyon</label><input id="${x}fed" value="${esc(p.fed || '')}" maxlength="4"></div></div>
    <div class="row" style="margin-top:8px"><div><label>Kulüp</label><input id="${x}club" value="${esc(p.club || '')}" maxlength="80"></div><div><label>Kulüp No</label><input id="${x}kno" value="${esc(p.kulupNo || '')}" maxlength="12"></div></div>
    <details style="margin-top:8px"><summary>Diğer şablon alanları (Tip, Kaynak, atitle)</summary><div class="row" style="margin-top:8px"><div><label>Tip</label><input id="${x}tip" value="${esc(p.tip || '')}" maxlength="20"></div><div><label>Kaynak</label><input id="${x}kay" value="${esc(p.kaynak || '')}" maxlength="40"></div><div><label>atitle</label><input id="${x}at" value="${esc(p.atitle || '')}" maxlength="12"></div></div></details>
    <div class="row" style="margin-top:8px">${A.piiInput(x + 'tc', p.tc, 'ID no (TC kimlik)')}${A.piiInput(x + 'tel', p.tel, 'TEL')}</div>
    <div class="row" style="margin-top:8px"><div><label>EMAIL</label><input id="${x}email" type="email" value="${esc(p.email || '')}" maxlength="120" autocomplete="off"></div><div><label title="Eşitlik bozma [5]: sıra doğrulamak için hakem değeri">Elle sıra değeri [5]</label><input id="${x}man" type="number" step="0.5" value="${p.tbManual == null ? '' : p.tbManual}" placeholder="boş"></div></div>`; };
  function readForm(d, p, x) {
    x = x || 'f_';
    const v = (id) => $('#' + x + id, d).value.trim();
    const rt = (n) => { n = Math.round(+n || 0); return n >= 100 && n <= 4000 ? n : 0; };
    p.firstname = I.up(v('ad')); p.surname = I.up(v('soyad')); p.rating = rt(v('rating')); p.elo = rt(v('elo')); p.title = v('title');
    p.club = v('club').slice(0, 80); p.kulupNo = v('kno').slice(0, 12); p.tip = v('tip').slice(0, 20); p.kaynak = v('kay').slice(0, 40); p.atitle = I.up(v('at')).slice(0, 12);
    const dt = I.parseDate(v('bd')); p.birthDate = dt.birthDate; p.birthYear = dt.birthYear || (p.birthYear && !v('bd') ? p.birthYear : '');
    if (!v('bd') && !dt.birthYear) { p.birthDate = ''; p.birthYear = ''; }
    p.female = v('f') === '' ? null : v('f') === '1'; p.fideNo = I.digits(v('fide')).slice(0, 12); p.fed = v('fed').toUpperCase().slice(0, 4);
    if (v('man') === '' || !isFinite(+v('man'))) delete p.tbManual; else p.tbManual = +v('man');
    p.tc = I.digits(v('tc')).slice(0, 11); p.tel = I.normTel(v('tel')).slice(0, 12); p.email = v('email').slice(0, 120);
    return p;
  }
  const NAME_REQ = 'firstname (ad) ve surname (soyad) boş olamaz';
  A.NAME_REQ = NAME_REQ; A.pForm = pForm; A.readForm = readForm;
  ACT.addP = guard(() => {
    const c0 = CAT(), st = M.addStage(c0);
    if (!st) return A.toast('Sporcu ekleme yalnızca 2. tur eşlendirilmeden önce yapılabilir.', 5000);
    const byeP = st === 'round1' && c0.rounds[0].byes.find(b => b.type === 'bye');
    const info = st === 'round1' ? `<div class="note info" style="margin-top:10px">1. tur eşlendirmesi <b>bozulmaz</b>; sporcu listenin sonuna eklenir. ${byeP ? `1. turda bye’daki <b>${esc(nm(pById(c0, byeP.p)))}</b> ile yeni masada eşleştirilir.` : '1. turda bye olmadığı için sporcu 1. turu oynamamış (puansız) sayılır.'}</div>`
      : st === 'round2' ? '<div class="note info" style="margin-top:10px">Sporcu 2. turdan itibaren eklenir; başlangıç sıralaması yeniden yapılır, sonra 2. turu eşlendirirsiniz.</div>' : '';
    A.dialog(`<h3>Sporcu ekle</h3>${pForm({})}${info}<div class="row tight" style="margin-top:14px"><button class="b" id="ok">Ekle</button><button class="b sec" data-close>Vazgeç</button></div>`,
    d => { A.bindPII(d); $('#ok', d).onclick = async () => {
      const p = readForm(d, M.newPlayer({})); if (!p.firstname || !p.surname) return A.toast(NAME_REQ);
      const c = CAT(); d.close();
      if (st === 'round1') {
        try { await A.snap('sporcu-1-tur'); M.addToRound1(c, p); } catch (e) { return A.toast(e.message, 6000); }
        A.save(); rv[c.id] = 1; A.render(); return A.toast('Sporcu listenin sonuna ve 1. tura eklendi', 5000);
      }
      const l = M.addPlayers(c, [p]); A.save(); A.render(); if (l) A.toast('2. turdan itibaren turnuvaya alındı');
    }; });
  });
  ACT.editP = guard((el) => { const c = CAT(), p = pById(c, el.dataset.a); A.dialog(`<h3>Sporcuyu düzenle</h3>${pForm(p)}${c.started && c.rounds.length > 3 ? '<div class="note">4. turdan sonra başlangıç numarası değiştirilemez; puan değişikliği yalnızca görüntüyü etkiler.</div>' : ''}<div class="row tight" style="margin-top:14px"><button class="b" id="ok">Kaydet</button><button class="b sec" data-close>Vazgeç</button></div>`,
    d => { A.bindPII(d); $('#ok', d).onclick = () => { const q = readForm(d, Object.assign({}, p)); if (!q.firstname || !q.surname) return A.toast(NAME_REQ); Object.assign(p, q); refreshNumbers(c); A.save(); d.close(); A.render(); }; }); });
  function refreshNumbers(c) { if (c.started) { if (c.system === 'swiss' && c.rounds.length <= 3) M.renumber(c); } else if (!(c.bergerDrawn && c.players.length <= R.BERGER_MAX)) M.renumber(c); }
  ACT.spAllChk = (el) => { const ids = CAT().players.map(p => p.id); if (el.checked) ids.forEach(id => spSel.add(id)); else ids.forEach(id => spSel.delete(id)); A.render(); };
  ACT.spChk = (el) => { if (el.checked) spSel.add(el.dataset.a); else spSel.delete(el.dataset.a); A.render(); };
  ACT.spAll = () => { const c = CAT(), ids = c.players.map(p => p.id); if (ids.length && ids.every(id => spSel.has(id))) ids.forEach(id => spSel.delete(id)); else ids.forEach(id => spSel.add(id)); A.render(); };
  ACT.delSel = guard(async () => {
    const c = CAT(), ids = c.players.filter(p => spSel.has(p.id)).map(p => p.id); if (!ids.length) return;
    if (!(await A.ask(`Seçilen ${ids.length} sporcu silinsin mi? (Eşleştirme yapılmadığı için silinebilir; geri alınamaz, yedek alınır.)`, { ok: `${ids.length} sporcuyu sil`, danger: true }))) return;
    let k; try { await A.snap('toplu-silme'); k = M.deletePlayers(c, ids); } catch (e) { return A.toast(e.message); }
    ids.forEach(id => spSel.delete(id)); A.save(); A.render(); A.toast(k + ' sporcu silindi');
  });
  ACT.fixNames = guard(() => {
    const c = CAT(), ids = c.players.filter(p => spSel.has(p.id)).map(p => p.id), ex = c.players.slice(0, 3).map(p => nm(p));
    A.dialog(`<h3>Ad / soyad düzelt</h3><p class="muted" style="margin-top:0">Başlangıç sıralaması <b>soyada</b> göre yapılır. Liste “SOYAD AD” sırasıyla geldiyse ad ve soyad ters ayrılmış olabilir. Şu an: <b>${esc(ex.join(' · ') || '—')}</b>. ${ids.length ? `Yalnız <b>seçili ${ids.length} sporcuya</b> uygulanır.` : 'Tüm sporculara uygulanır (yalnız bazılarına uygulamak için önce kutularından seçin).'}</p>
      <div class="row tight" style="flex-direction:column;align-items:stretch;gap:8px">
        <button class="b" data-m="soyadad">İlk sözcük soyad, kalanı ad (SOYAD AD biçimi)</button>
        <button class="b sec" data-m="swap">Ad ile soyadı yer değiştir (herkes)</button>
        <button class="b sec" data-close>Vazgeç</button></div>
      <small class="muted">Çok sözcüklü soyadlar için sonradan “Düzenle”den elle düzeltebilirsiniz. İşlem yedek alır.</small>`,
    d => { $$('[data-m]', d).forEach(b => { b.onclick = async () => {
      const cc = CAT(); d.close(); let k; try { await A.snap('ad-soyad-duzelt'); k = M.fixNames(cc, b.dataset.m, ids); } catch (e) { return A.toast(e.message); }
      A.save(); A.render(); A.toast(k ? k + ' sporcunun ad/soyadı düzeltildi' + (M.canReorder(cc) ? '; başlangıç sıralaması yenilendi' : '') : 'Değişiklik gerekmedi', 5000);
    }; }); });
  });
  ACT.spResort = guard(() => { const c = CAT(); let ch; try { ch = M.resortStart(c); } catch (e) { return A.toast(e.message); } A.save(); A.render(); A.toast('Başlangıç sıralaması yenilendi (UKD/ELO → unvan → soyad)' + (c.rounds.length && ch.length ? '. Numarası değişen sporcular (' + ch.length + ') bilgilendirilmeli: ' + ch.slice(0, 6).map(x => x.from + '→' + x.to).join(', ') + (ch.length > 6 ? '…' : '') : ''), c.rounds.length ? 8000 : 3000); });
  ACT.delP = guard(async (el) => {
    const c = CAT(), p = pById(c, el.dataset.a);
    if (!(await A.ask(`${nm(p)} silinsin mi? (Eşleştirme yapılmadığı için silinebilir; geri alınamaz.)`, { ok: 'Sil', danger: true }))) return;
    try { await A.snap('sporcu-silme'); M.deletePlayer(c, p.id); } catch (e) { return A.toast(e.message); } A.save(); A.render(); A.toast('Sporcu silindi');
  });
  function wdDialog(c, p, o) {
    o = o || {};
    const berger = c.system === 'berger', last = c.rounds[c.rounds.length - 1];
    if (!berger && last && last.pairings.some(x => !x.result)) return A.toast(`${c.rounds.length}. tur eşlendi ama sonuçlar tamamlanmadı: çekilme için önce ${c.rounds.length}. turun tüm sonuçlarını girin (eşlendirme yanlışsa turu silin).`, 6000);
    const cr = M.completedRounds(c);
    const pr = berger ? (c.rounds[cr] && c.rounds[cr].pairings.find(x => (x.w === p.id || x.b === p.id) && !x.result)) : (last && last.pairings.find(x => (x.w === p.id || x.b === p.id) && !x.result));
    const pending = !!pr, rn = berger ? cr + 1 : (pending ? c.rounds.length : c.rounds.length + 1);
    const canOnce = pending || !berger;
    const onceTxt = pending ? `Sadece bu tur (${rn}. tur): bu turdaki eşleşme sporcu aleyhine hükmen sayılır; sonraki turlarda oynamaya devam eder` : `Sadece bu tur (${rn}. tur): ${rn}. turda eşleşmez (0 puan), sonraki turlarda oynamaya devam eder`;
    const nowTxt = pending ? `Bu tur ve sonraki turlar (${rn}. turdan itibaren): bu turdaki eşleşme hükmen, sonraki turlarda eşleşmez (turnuvadan çekilir)` : `Bu tur ve sonraki turlar (${rn}. turdan itibaren): ${rn}. turdan itibaren eşleşmez (turnuvadan çekilir)`;
    const tn = TN(); const elsewhere = tn.cats.filter(x => x !== c && x.started && x.players.some(q => q.kisiId === p.kisiId && q.status === 'active'));
    A.dialog(`<h3>${esc(nm(p))} – Çekilme</h3>
      <label class="chk ${canOnce ? '' : 'dis'}"><input type="radio" name="wd" value="once" ${canOnce ? 'checked' : 'disabled'}> ${esc(onceTxt)}</label>
      <label class="chk"><input type="radio" name="wd" value="now" ${canOnce ? '' : 'checked'}> ${esc(nowTxt)}</label>
      ${canOnce && !pending && !berger ? `<label style="margin-top:8px">“Sadece bu tur” için puan (C.05 6.7(4): yarım bye sporcu başına en çok ${c.settings.halfByeMax == null ? 1 : c.settings.halfByeMax} kez)</label><select id="wd_skip"><option value="zero">0 puan</option><option value="half" ${M.halfByeCount(c, p.id) >= (c.settings.halfByeMax == null ? 1 : c.settings.halfByeMax) ? 'disabled' : ''}>½ puan (yarım bye)</option></select>` : ''}
      <label style="margin-top:8px">Neden (isteğe bağlı)</label><input id="wd_note" maxlength="150" placeholder="Örn. hastalık, ayrıldı">
      ${elsewhere.length ? `<label class="chk" style="margin-top:8px"><input type="checkbox" id="wd_other"> Başka kategorilerden de çek (${esc(elsewhere.map(x => x.name).join(', '))})</label>` : ''}
      <div class="note info" style="margin-top:8px">“Bu tur ve sonraki turlar”da sporcu listede ve sıralamada kalır, kalan turlarda eşleşmez, ödül sırası almaz (md.19/3). “Geri al” ile yeniden alınabilir.</div>
      <div class="row tight"><button class="b red" id="ok">Çekilme</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#ok', d).onclick = async () => {
        const mode = $('input[name=wd]:checked', d).value, note = $('#wd_note', d).value;
        try {
          await A.snap('çekilme'); const r = M.withdrawPlayer(c, p.id, { mode, note, skipType: $('#wd_skip', d) ? $('#wd_skip', d).value : 'zero' });
          if ($('#wd_other', d) && $('#wd_other', d).checked) elsewhere.forEach(x => { const q = x.players.find(z => z.kisiId === p.kisiId); try { M.withdrawPlayer(x, q.id, { mode, note, skipType: $('#wd_skip', d) ? $('#wd_skip', d).value : 'zero' }); } catch (e) { /* o kategoride çekilemiyorsa atla */ } });
          A.save(); d.close(); A.toast(r.once ? (r.skipped ? `${r.wdFrom}. turda eşleşmeyecek` : `Yalnız ${r.wdFrom}. tur için hükmen işlendi`) : `Çekildi (${r.wdFrom}. turdan itibaren${r.forfeited ? ', ' + r.forfeited + ' oyun hükmen' : ''})`); A.render();
        } catch (e) { A.toast(e.message, 5000); }
      };
    });
  }
  ACT.wdP = guard((el) => { const c = CAT(); wdDialog(c, pById(c, el.dataset.a)); });
  ACT.wdP2 = guard((el) => { const c = CAT(); wdDialog(c, pById(c, el.dataset.a)); });
  ACT.reactP = guard(async (el) => {
    const c = CAT(), p = pById(c, el.dataset.a);
    if (!(await A.ask(`${nm(p)} yeniden turnuvaya alınsın mı?${c.system === 'berger' ? ' (Otomatik hükmen sonuçlar silinir; elle girilenler korunur.)' : ' (Sonraki eşleştirmede tekrar yer alır; kaçırdığı turlar 0 puan kalır.)'}`, { ok: 'Geri al' }))) return;
    await A.snap('çekilme-geri-al'); M.reactivatePlayer(c, p.id); A.save(); A.render();
  });
  ACT.moveP = guard((el) => {
    const { tn, cat } = CT(), p = pById(cat, el.dataset.a), others = tn.cats.filter(x => x !== cat && !x.rounds.length);
    A.dialog(`<h3>${esc(nm(p))} – kategoriyi değiştir</h3><label>Hedef kategori</label><select id="mv_to">${others.map(x => `<option value="${x.id}">${esc(x.name)} (${x.players.length})</option>`).join('')}</select>
      <div class="note info">Yalnız iki kategoride de eşleştirme yapılmamışsa taşınabilir.</div><div class="row tight"><button class="b" id="ok">Taşı</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#ok', d).onclick = () => { try { M.movePlayer(tn, cat.id, p.id, $('#mv_to', d).value); A.save(); d.close(); A.render(); A.toast('Sporcu taşındı'); } catch (e) { A.toast(e.message); } };
    });
  });
  ACT.drawB = guard(() => { const c = CAT(); M.drawBerger(c); A.save(); A.render(); A.toast('Kura çekildi'); });
  ACT.demoP = guard(() => {
    A.dialog(`<h3>Deneme verisi</h3><label>Kaç deneme sporcusu eklensin?</label><input type="number" id="dn" value="24" min="1" max="300"><div class="row tight" style="margin-top:10px"><button class="b" id="ok">Ekle</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#ok', d).onclick = () => {
        const n = Math.max(1, Math.min(300, +$('#dn', d).value || 0)); const clubs = ['RİZE', 'TRABZON', 'ARTVİN', 'ORDU', 'GİRESUN'], list = [];
        for (let i = 1; i <= n; i++) list.push({ firstname: 'SPORCU' + i, surname: 'DENEME' + String.fromCharCode(65 + (i * 7) % 26), rating: Math.random() < 0.2 ? 0 : 1000 + Math.floor(Math.random() * 700), club: clubs[i % 5], birthYear: 2008 + (i % 8), female: i % 4 === 0 });
        M.addPlayers(CAT(), list); A.save(); d.close(); A.render();
      };
    });
  });
  /* ---- içe aktarma (aynı importer; tüm satırlar bu kategoriye girer) */
  function importDialog(res, name) {
    const parsed = res.players;
    if (!parsed.length) return A.toast(res.errors[0] || 'Sporcu satırı bulunamadı. Başlıkları kontrol edin (firstname, surname, ulusal rating, Kulup, DogTar).', 6000);
    parsed.forEach(p => { p.id = M.uid(); p.kisiId = p.id; });
    const years = parsed.map(p => p.birthYear).filter(Boolean);
    const lo = years.length ? Math.min(...years) : '', hi = years.length ? Math.max(...years) : '';
    A.dialog(`<h3>İçe aktar: ${parsed.length} sporcu bulundu</h3><p class="muted">${esc(name || '')} · eşleme: <b>${res.info.mode === 'sablon' ? 'şablon biçimi' : 'tahmini'}</b> · ${res.errors.length} hata, ${res.warnings.length} uyarı. Tüm satırlar <b>${esc(CAT().name)}</b> kategorisine eklenir.</p>
      ${res.errors.length ? `<details class="iss err"><summary>${res.errors.length} hata (bu satırlar alınmadı)</summary><ul>${res.errors.slice(0, 30).map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
      
      <p class="muted">İsterseniz doğum yılı aralığı verin (boş bırakırsanız hepsi alınır).</p>
      <div class="row"><div><label>Doğum yılı (en erken)</label><input id="y1" type="number" placeholder="${lo}"></div><div><label>Doğum yılı (en geç)</label><input id="y2" type="number" placeholder="${hi}"></div></div>
      <div id="cnt" class="note ok" style="margin-top:10px">${parsed.length} sporcu eklenecek</div>
      <div class="row tight"><button class="b" id="ok">İçe aktar</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      const sel = () => { const a = +$('#y1', d).value || 0, b = +$('#y2', d).value || 9999; return parsed.filter(p => (!a && b === 9999) ? true : (p.birthYear && p.birthYear >= a && p.birthYear <= b)); };
      const upd = () => { $('#cnt', d).textContent = sel().length + ' sporcu eklenecek'; };
      $('#y1', d).oninput = upd; $('#y2', d).oninput = upd;
      $('#ok', d).onclick = async () => { const l = sel(); d.close(); await A.snap('içe-aktarma'); const late = M.addPlayers(CAT(), l); A.save(); A.render(); A.toast(l.length + ' sporcu eklendi' + (late ? ' (' + late + ' sporcu 2. turdan itibaren)' : '')); };
    });
  }
  /** Önce şablon başlıkları; uyuşmazsa net uyarı + yalnız onayla tahmini eşleme. */
  async function parseAsk(rows) {
    let res = I.parseRegistration(rows, { maxYear: new Date().getFullYear() });
    if (res.notTemplate) {
      if (!(await A.ask(res.warnings[0] + '.\n\nBu dosya şablon biçiminde değil. Sütunları adlarına göre tahmin ederek yüklemek ister misiniz? (Önizlemeyi kontrol edin; şablonu “Şablonu indir” ile alabilirsiniz.)', { title: 'Şablon biçimi bulunamadı', ok: 'Tahmini eşleme ile yükle' }))) return null;
      res = I.parseRegistration(rows, { maxYear: new Date().getFullYear(), loose: true });
    }
    return res;
  }
  ACT.impP = guard(() => A.pickFile('.xlsx,.xls,.csv,.txt', async (f) => {
    try { const wb = I.readWorkbook(XLSX, await f.arrayBuffer(), f.size); const res = await parseAsk(I.sheetRows(XLSX, wb.Sheets[wb.SheetNames[0]])); if (res) importDialog(res, f.name); } catch (e) { A.toast(e.message, 6000); }
  }));
  ACT.fromT = guard(() => {
    const { tn, cat } = CT(); const src = [];
    Object.values(A.db().tournaments).forEach(t => t.cats.forEach(c => { if (c !== cat && c.players.length) src.push({ t, c }); }));
    if (!src.length) return A.toast('Aktarılacak başka kategori yok');
    A.dialog(`<h3>Başka kategoriden / turnuvadan sporcu aktar</h3><label>Kaynak</label><select id="ft">${src.map(x => `<option value="${x.t.id}|${x.c.id}">${esc(x.t.info.name)} › ${esc(x.c.name)} (${x.c.players.length})</option>`).join('')}</select>
      <div class="row" style="margin-top:8px"><div><label>Doğum yılı en erken</label><input type="number" id="fy1"></div><div><label>en geç</label><input type="number" id="fy2"></div></div>
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="fnew" checked> Zaten listede olanları (ad+soyad aynı) atla</label>
      <div class="tblw" style="max-height:300px;margin-top:8px"><table id="ftl"></table></div>
      <div class="row tight" style="margin-top:10px"><button class="b" id="ok">Seçilenleri aktar</button><button class="b sec" id="all">Tümünü seç / kaldır</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      const have = new Set(cat.players.map(p => I.fold(p.firstname + p.surname)));
      const get = () => { const [t, c] = $('#ft', d).value.split('|'); return A.db().tournaments[t].cats.find(x => x.id === c); };
      const rows = () => { const a1 = +$('#fy1', d).value || 0, a2 = +$('#fy2', d).value || 9999; return get().players.filter(p => (!a1 && a2 === 9999) || (p.birthYear && p.birthYear >= a1 && p.birthYear <= a2)).filter(p => !($('#fnew', d).checked && have.has(I.fold(p.firstname + p.surname)))); };
      const draw = () => { $('#ftl', d).innerHTML = '<tr><th></th><th>Soyad Ad</th><th>Kulüp</th><th>Doğum</th><th>UKD</th></tr>' + rows().map(p => `<tr><td><input type="checkbox" class="fc" data-id="${esc(p.id)}" checked style="width:auto"></td><td>${esc(nm(p))}</td><td>${esc(p.club)}</td><td>${esc(p.birthYear || '')}</td><td>${p.rating || ''}</td></tr>`).join(''); };
      ['ft', 'fy1', 'fy2', 'fnew'].forEach(i => { $('#' + i, d).onchange = draw; }); draw();
      $('#all', d).onclick = () => { const cs = $$('.fc', d); const on = cs.some(c => !c.checked); cs.forEach(c => { c.checked = on; }); };
      $('#ok', d).onclick = () => {
        const ids = new Set($$('.fc', d).filter(c => c.checked).map(c => c.dataset.id));
        const list = get().players.filter(p => ids.has(p.id)).map(p => { const q = M.newPlayer(Object.assign({}, p, { id: undefined })); q.kisiId = p.kisiId; return q; });
        d.close(); const late = M.addPlayers(cat, list); A.save(); A.render(); A.toast(list.length + ' sporcu aktarıldı' + (late ? ' (2. turdan itibaren)' : ''));
      };
    });
  });
  ACT.tplBlank = () => { XLSX.writeFile(window.Template.buildBlank(XLSX), 'sporcu-kayit-sablonu.xlsx'); A.toast('Boş şablon indirildi (2 örnek satır içerir, silebilirsiniz).'); };
  ACT.expP = async () => {
    const { tn } = CT(); const list = window.Template.entriesOf(tn);
    if (!list.length) return A.toast('Listede sporcu yok.');
    if (!(await A.ask('İndirilen dosya sporcuların ID no (TC kimlik) bilgisini içerir. Güvenli bir yerde saklayın, başkalarıyla paylaşmayın.', { title: 'Sporcu listesi (şablon biçimi)', ok: 'İndir' }))) return;
    XLSX.writeFile(window.Template.buildList(XLSX, list), A.safeName(tn.info.name) + '-sporcu-listesi.xlsx');
  };

  /* ============================================================= TURLAR */
  const completed = (c) => M.completedRounds(c);
  function vRounds(tn, c) {
    if (!c.started) return `<h2>Turlar</h2><div class="card"><div class="note">Bu kategori henüz başlatılmadı. “Kategori ve tur başlat” sekmesinde sistemi, tur sayısını ve programı kontrol edip <b>İleri</b> ile kategoriyi başlatın’a basın.</div><a class="b" href="#/t/${tn.id}/${c.id}/ayar">Ayar sekmesine git</a></div>`;
    autoSched(tn, c);
    const sys = c.system, Rn = M.totalRounds(c), cr = completed(c);
    let view = rv[c.id] != null ? rv[c.id] : 1;
    let h = `<h2>${sysName(sys)} <small class="muted">• ${Rn} tur • ${esc(c.name)}</small></h2>`;
    const lastPaired = c.rounds.length;
    const maxShow = sys === 'berger' ? Rn : Math.min(Rn, lastPaired + (lastPaired < Rn && cr === lastPaired ? 1 : 0));
    view = Math.min(view, Math.max(1, maxShow)); if (sys !== 'berger' && view < 1) view = 1; rv[c.id] = view;
    const tabs = [];
    for (let r = 1; r <= Math.max(1, maxShow); r++) {
      const rd = c.rounds[r - 1]; const done = rd && rd.pairings.length && rd.pairings.every(p => p.result);
      tabs.push(`<button class="b sm ${r === view ? '' : 'sec'}" data-act="goR" data-a="${r}">${r}. Tur ${done ? '✓' : rd ? '' : '•'}</button>`);
    }
    if (sys === 'berger') tabs.unshift(`<button class="b sm ${view === 0 ? '' : 'sec'}" data-act="goR" data-a="0">Tümü</button>`);
    h += `<div class="card noprint"><div class="row tight" style="gap:6px">${tabs.join('')}</div></div>`;
    if (sys === 'berger' && view === 0) return h + allRoundsPanel(tn, c);
    const rd = c.rounds[view - 1];
    let out = h + (!rd ? pairPanel(tn, c, view) : roundPanel(tn, c, rd, view));
    if (rd && view >= 1 && view <= cr) out += `<h2 class="noprint" style="margin-top:18px">${view}. tur sonrası <small class="muted">sıralama ve çapraz tablo</small></h2><h3>${view}. tur sonrası sıralama</h3>${standCard(tn, c, view)}<h3>${view}. tur sonrası çapraz tablo</h3>${crossCard(tn, c, view)}`;
    return out;
  }

  /* ============================================================= SONUÇLAR (tur sonuç listesi, Swiss-Manager "Tur sonuçları" biçimi) */
  const hf = (v) => { v = +v || 0; const w = Math.floor(v + 1e-9), h = Math.abs(v - w) > 0.25; return h ? (w ? String(w) : '') + '½' : String(w); };   // 4½, ½, 3
  const dmy = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : (d || ''); };
  const sonR = {};
  ACT.sonR = (el) => { sonR[CAT().id] = +el.value; A.render(); };
  function ratingAvg(c) { const r = c.players.map(p => E.startRating(p)).filter(x => x > 0); return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : 0; }
  function sonucTable(tn, c, round) {
    const rd = c.rounds[round - 1]; if (!rd) return '';
    const hist = E.buildHistory(M.stateOf(c), round - 1), pts = (p) => E.totalPoints(hist.get(p.id) || []);
    const RS = { '1-0': '1 - 0', '1/2': '½ - ½', '0-1': '0 - 1', '+-': '+ - -', '-+': '- - +', '--': '- - -' };
    const RS2 = { '+-': '+ / -', '-+': '- / +', '--': '- / -' };
    const inf = tn.info, sx = (c.schedule && c.schedule.rounds[round - 1]) || {};
    const when = sx.d ? dmy(sx.d) + (sx.t ? ' da ' + sx.t : '') : '';
    const dates = inf.date ? dmy(inf.date) + (inf.dateEnd && inf.dateEnd !== inf.date ? " 'e " + dmy(inf.dateEnd) : '') : '';
    const row = (k, v) => v ? `<tr><td style="border:0;padding:1px 14px 1px 0;font-weight:700;white-space:nowrap">${k}</td><td style="border:0;padding:1px 0">: ${esc(v)}</td></tr>` : '';
    const ra = ratingAvg(c);
    let h = `<div class="card sonuc"><div class="row tight noprint" style="margin-bottom:8px"><select data-act="sonR" style="width:auto">${Array.from({ length: c.rounds.length }, (_, i) => `<option value="${i + 1}" ${round === i + 1 ? 'selected' : ''}>${i + 1}. tur</option>`).join('')}</select><button class="b sec" data-act="print">Yazdır</button></div>
      <div style="font-weight:700;font-size:15px">${esc(inf.name || '')}</div><div style="font-weight:700;font-size:15px;margin-bottom:8px">${esc(c.name)}</div>
      <table style="border:0;width:auto;margin-bottom:10px">${row('Organizatör(ler)', inf.organizer)}${row('Turnuva Direktörü', inf.director)}${row('Başhakem', inf.arbiter)}${row('Hakem', inf.referees)}${row('Şehir', inf.place)}${row('Rating-Ø', ra ? String(ra) : '')}${row('Tarih', dates)}</table>
      <div style="font-weight:700;margin:12px 0 6px">Tur ${round}${when ? ' de ' + esc(when) : ''}</div>
      <div class="tblw"><table class="sont"><tr><th class="n">MASA</th><th class="n">B.NO.</th><th>White</th><th class="n">PUAN</th><th class="c">SONUÇ</th><th class="n">PUAN</th><th>Black</th><th class="n">B.NO.</th></tr>`;
    rd.pairings.forEach(pr => {
      const w = pById(c, pr.w), b = pById(c, pr.b); if (!w || !b) return;
      h += `<tr><td class="n">${pr.board}</td><td class="n">${w.no}</td><td>${esc(nmt(w))}</td><td class="n">${hf(pts(w))}</td><td class="c">${pr.result ? (RS[pr.result] === undefined ? '' : (RS2[pr.result] || RS[pr.result])) : ''}</td><td class="n">${hf(pts(b))}</td><td>${esc(nmt(b))}</td><td class="n">${b.no}</td></tr>`;
    });
    (rd.byes || []).forEach(by => { const p = pById(c, by.p); if (p) h += `<tr><td class="n">–</td><td class="n">${p.no}</td><td>${esc(nmt(p))}</td><td class="n">${hf(pts(p))}</td><td class="c muted" colspan="3">${by.type === 'bye' ? 'bye (dinleniyor)' : by.type === 'half' ? 'yarım puan (gelmedi)' : 'eşlenmedi (0 puan)'}</td><td></td></tr>`; });
    return h + '</table></div></div>';
  }
  function vSonuc(tn, c) {
    if (!c.started || !c.rounds.length) return '<h2>Sonuçlar</h2><div class="card"><div class="note">Henüz eşlendirilmiş tur yok.</div></div>';
    const view = Math.min(Math.max(sonR[c.id] || c.rounds.length, 1), c.rounds.length); sonR[c.id] = view;
    return `<h2>Sonuçlar <small class="muted">${view}. tur • ${esc(c.name)}</small></h2>${sonucTable(tn, c, view)}`;
  }
  /* Berger: tüm turların eşlendirmesi tek sayfada (salt okunur; sonuç girişi tur sekmelerinden) */
  function allRoundsPanel(tn, c) {
    const RS = { '1-0': '1 - 0', '1/2': '½ - ½', '0-1': '0 - 1', '+-': '+ / -', '-+': '- / +', '--': '- / -' };
    let h = `<div class="card"><div class="row tight noprint" style="margin-bottom:8px"><button class="b sm sec" data-act="print">Yazdır</button></div>
      <div class="printonly"><b>${esc(tn.info.name)} – ${esc(c.name)}</b> – Tüm turların eşlendirmesi ${esc(A.fmtDate(tn.info.date))}</div><div class="tblw"><table class="allr"><tr><th class="n">Tur</th><th class="n">Masa</th><th>Beyaz</th><th class="n">Sonuç</th><th>Siyah</th></tr>`;
    c.rounds.forEach((rd, ri) => {
      rd.pairings.forEach((pr, i) => {
        const w = pById(c, pr.w), b = pById(c, pr.b);
        h += `<tr${i === 0 && ri > 0 ? ' style="border-top:2px solid var(--line)"' : ''}><td class="n">${i === 0 ? '<b>' + (ri + 1) + '</b>' : ''}</td><td class="n">${pr.board}</td><td>${w.no} ${esc(nmt(w))}</td><td class="n">${RS[pr.result] || '–'}</td><td>${b.no} ${esc(nmt(b))}</td></tr>`;
      });
      (rd.byes || []).forEach(by => { const p = pById(c, by.p); if (p) h += `<tr><td class="n"></td><td class="n">–</td><td>${p.no} ${esc(nmt(p))}</td><td class="n">–</td><td class="muted">${by.type === 'bye' ? 'dinleniyor' : 'oynamıyor'}</td></tr>`; });
    });
    return h + '</table></div></div>';
  }
  function warnings(c, round) {
    const out = []; const hist = E.buildHistory(M.stateOf(c), round - 1);
    for (const p of c.players) {
      if (p.status === 'withdrawn') continue;
      const h = hist.get(p.id) || [], mine = h.slice((p.joinRound || 1) - 1);
      const lastLoss = mine.length && (mine[mine.length - 1].kind === 'floss');
      const missed = mine.filter(x => x.kind === 'floss' || x.kind === 'none').length;
      if (lastLoss) out.push({ p, why: 'Son turda hükmen yenik (gelmedi?)' }); else if (missed >= 2) out.push({ p, why: missed + ' turda oynamadı' });
    }
    return out;
  }
  /* Eşlendirmeden çıkarılan sporcular: çekilenler (tüm turlar) ve yalnız sıradaki turu atlayanlar (tek tur) */
  function outBox(c, round, withSkip) {
    const wd = c.players.filter(p => p.status === 'withdrawn' && (p.wdFrom || 1) <= round).sort((a, b) => a.no - b.no);
    const sk = withSkip ? Object.keys(c.skipNext || {}).map(id => c.players.find(x => x.id === id)).filter(p => p && p.status !== 'withdrawn' && (p.joinRound || 1) <= round).sort((a, b) => a.no - b.no) : [];
    if (!wd.length && !sk.length) return '';
    const row = (p, txt) => `<tr class="out"><td class="n">${p.no}</td><td>${esc(nm(p))}</td><td>${txt}</td></tr>`;
    return `<div class="card"><h3>Eşlendirmeden çıkarılan sporcular (${wd.length + sk.length})</h3><div class="tblw"><table><tr><th class="n">No</th><th>Sporcu</th><th>Durum</th></tr>
      ${sk.map(p => row(p, '<b>Yalnız bu tur</b> atlıyor (' + ((c.skipNext || {})[p.id] === 'half' ? '½ puan' : '0 puan') + ')')).join('')}
      ${wd.map(p => row(p, '<b>Tüm turlar:</b> ' + (p.wdFrom || round) + '. turdan itibaren çekildi' + (p.wdNote ? ' – ' + esc(p.wdNote) : ''))).join('')}</table></div></div>`;
  }
  function pairPanel(tn, c, round) {
    if (c.system === 'berger') return '<div class="card">Bu tur Berger tablosunda mevcut değil.</div>';
    const prev = c.rounds[round - 2];
    if (round > 1 && !(prev && prev.pairings.every(p => p.result))) return `<div class="card"><div class="note">${round - 1}. turun tüm sonuçları girilmeden ${round}. tur eşlendirilemez.</div></div>`;
    const Rn = M.totalRounds(c);
    if (round > Rn) return '<div class="card">Tüm turlar tamamlandı.</div>';
    const act = c.players.filter(p => p.status !== 'withdrawn' && (p.joinRound || 1) <= round);
    const hist = E.buildHistory(M.stateOf(c), round - 1);
    const rows = act.map(p => { const h = hist.get(p.id) || [], ci = E.colorInfo(h); return { p, pts: E.totalPoints(h), ci, h }; }).sort((a, b) => b.pts - a.pts || a.p.no - b.p.no);
    const skipN = c.skipNext || {};
    let h = `<div class="card noprint"><h3>${round}. tur eşlendirmesi ${roundWhen(c, round) ? `<span class="pill">🕘 ${esc(roundWhen(c, round))}</span>` : ''}</h3>
      <div style="margin:6px 0 10px"><button class="b big" data-act="pair" data-a="${round}">${round}. turu eşleştir</button></div>`;
    if (round === 1) h += `<div class="note info">1. tur: sporcular ortadan ikiye bölünür (S1/S2), çapraz eşlenir. Renk kurası: <b>1 nolu sporcu ${c.settings.initialWhite ? 'beyaz' : 'siyah'}</b> ile başlar (Ayar sekmesinden değiştirilebilir). Tek sayıda sporcu varsa en alttaki sporcu tur atlar.</div>`;
    const ns = M.noShows(c), ex = c.excuse || {};
    h += `<div class="note info">Prosedür md.17(5): <b>dilekçe vermeden</b> son turda hükmen yenik (-/+ , +/-) gelmeyen sporcu <b>çekilmiş sayılır</b> ve bu turdan itibaren eşlendirmeden çıkarılır. Dilekçesi (mazereti) olan sporcuyu aşağıdan işaretleyin; o oynamaya devam eder. Sonradan ayrılan sporcular için Sporcular sekmesindeki <b>“Çekilme”</b> kullanılır.</div>`;
    if (ns.length) h += `<div class="note">${ns.map(p => `<div style="margin:3px 0"><b>${esc(nm(p))}</b> – son turda hükmen yenik (gelmedi): ${ex[p.id] ? '<b>dilekçesi var → eşlendirmeye alınacak</b>' : '<b>dilekçe yok → çekilmiş sayılıp eşlendirmeden çıkarılacak</b>'} <button class="b sm ${ex[p.id] ? 'sec' : ''}" data-act="excuseP" data-a="${p.id}">${ex[p.id] ? 'Dilekçeyi kaldır' : 'Dilekçesi var'}</button></div>`).join('')}</div>`;
    h += `<div class="tblw"><table><tr><th class="n">Sıra</th><th class="n">No</th><th>Sporcu</th><th class="n">Puan</th><th>Renkler</th><th class="n">Rf</th><th>Tercih</th></tr>
      ${rows.map((r, i) => `<tr><td class="n">${i + 1}</td><td class="n">${r.p.no}</td><td>${esc(nm(r.p))}</td><td class="n">${fmt(r.pts)}</td>
        <td>${r.h.map(x => x.played ? (x.color === 'W' ? 'b' : 's') : (x.kind === 'bye' ? 'B' : x.kind === 'fwin' ? '+' : x.kind === 'floss' ? '-' : '·')).join(' ') || '–'}</td>
        <td class="n">${r.ci.seq.length ? (r.ci.cd > 0 ? '+' : '') + r.ci.cd : ''}</td><td>${r.ci.pref ? (r.ci.pref === 'W' ? 'Beyaz' : 'Siyah') + (r.ci.strength === 2 ? ' (mutlak)' : r.ci.strength === 1 ? ' (güçlü)' : '') : ''}</td>
</tr>`).join('')}</table></div>
      <p class="muted" style="margin:8px 0">Renkler: b = beyaz, s = siyah, B = bye, + / - = hükmen. Rf = renk farkı (beyaz − siyah).</p>
    </div>` + outBox(c, round, true);
    return h;
  }
  ACT.excuseP = guard((el) => { const c = CAT(); c.excuse = c.excuse || {}; if (c.excuse[el.dataset.a]) delete c.excuse[el.dataset.a]; else c.excuse[el.dataset.a] = true; A.save(); A.render(); });
  ACT.pair = guard((el) => {
    const c = CAT(), round = +el.dataset.a;
    if (A.licGate && !A.licGate(c.id, round).ok) return;
    el.disabled = true; el.textContent = 'Eşleştiriliyor…';
    setTimeout(() => {
      try { const res = M.pairRound(c, round); rv[c.id] = round; A.save(); A.snap('eşleştirme-' + c.name + '-' + round); A.render(); A.toast(round + '. tur eşleştirildi' + (res.notes.length ? ' – uyarı var' : '')); }
      catch (e) { A.save(); A.render(); A.toast('Eşleştirme yapılamadı: ' + e.message, 7000); }
    }, 30);
  });
  function roundPanel(tn, c, rd, round) {
    const hist = E.buildHistory(M.stateOf(c), round - 1);
    const pts = (p) => E.totalPoints(hist.get(p.id) || []);
    const done = rd.pairings.every(p => p.result), cnt = rd.pairings.filter(p => p.result).length, Rn = M.totalRounds(c);
    let h = `<div class="card"><div class="row tight noprint" style="margin-bottom:8px"><span class="pill ${done ? '' : 'warn'}">${cnt}/${rd.pairings.length} sonuç girildi</span>
      <button class="b sm sec" data-act="print">Eşlendirme / sonuç yazdır</button>
      ${c.system === 'swiss' && !rd.pairings.some(p => p.result) && round === c.rounds.length ? `<button class="b sm red" data-act="delRound" data-a="${round}">Bu turu sil / yeniden eşleştir</button>` : ''}
      ${c.system === 'swiss' && done && round === c.rounds.length && round < Rn ? `<button class="b sm" data-act="goR" data-a="${round + 1}">${round + 1}. tur eşlendirmesine geç →</button>` : ''}
      ${done && round === Rn ? '<button class="b sm" data-act="goStand">Sonuçlar →</button>' : ''}</div>
      ${done && round === Rn ? `<div class="note info noprint">🏁 <b>${allFinished(tn) ? 'Turnuva bitmiştir' : esc(c.name) + ' kategorisi tamamlandı'}.</b> Son tur sonuçları girildi. ${allFinished(tn) && tn.status !== 'arsiv' ? `<button class="b sm" data-act="setSt" data-a="${tn.id}|arsiv">Turnuvayı arşive taşı</button>` : (tn.status === 'arsiv' ? '(arşivde)' : 'Diğer kategoriler sürüyor.')}</div>` : ''}
      <div class="printonly"><b>${esc(tn.info.name)} – ${esc(c.name)}</b> – ${round}. Tur Eşlendirmesi ${esc(roundWhen(c, round) || A.fmtDate(tn.info.date))} – ${esc(defTimeTxt(c))}</div>
      ${roundWhen(c, round) ? `<div class="pill noprint" style="margin-bottom:8px">🕘 ${esc(roundWhen(c, round))}</div>` : ''}`;
    (rd.notes || []).forEach(n => { h += `<div class="note">${esc(n)}</div>`; });
    h += `<div class="bd hd" style="font-size:12px;color:var(--mut);border-bottom:2px solid var(--line)"><div class="bn">Masa</div><div>Beyaz</div><div style="text-align:center">Sonuç</div><div>Siyah</div><div class="noprint">Sonuç gir</div></div>`;
    const whyOf = (board) => { const e = (rd.explain || []).find(x => x.board === board && x.bye == null); return e ? `<details class="why noprint" style="margin:0 0 6px 38px"><summary style="cursor:pointer;font-size:12px;color:var(--mut)">ⓘ Neden bu eşleşme?</summary><ul style="margin:4px 0 4px 18px;font-size:13px">${e.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''; };
    rd.pairings.forEach((pr, i) => {
      const w = pById(c, pr.w), b = pById(c, pr.b);
      const bt = (val, label, cls) => `<button class="rb ${cls || ''} ${pr.result === val ? 'on' : ''}" data-act="res" data-a="${round}|${i}|${val}" aria-pressed="${pr.result === val}">${label}</button>`;
      const shown = { '1-0': '1 - 0', '1/2': '½ - ½', '0-1': '0 - 1', '+-': '+ / -', '-+': '- / +', '--': '- / -' }[pr.result] || '–';
      h += `<div class="bd"><div class="bn">${pr.board}</div>
        <div class="nm nw"><b><span class="wchip"></span>${esc(nm(w))}</b><small>${w.no} • ${fmt(pts(w))} p ${rtg(w) ? '• ' + rtg(w) : ''}${w.status === 'withdrawn' ? ' • çekildi' : ''}</small></div>
        <div class="rc ${pr.result ? '' : 'rcnone'}" aria-label="Sonuç">${shown}</div>
        <div class="nm nk"><b><span class="bchip"></span>${esc(nm(b))}</b><small>${b.no} • ${fmt(pts(b))} p ${rtg(b) ? '• ' + rtg(b) : ''}${b.status === 'withdrawn' ? ' • çekildi' : ''}</small></div>
        <div class="rs noprint">${bt('1-0', '1-0')}${bt('1/2', '½-½')}${bt('0-1', '0-1')}${bt('+-', '+/-', 'f')}${bt('-+', '-/+', 'f')}${bt('--', '-/-', 'f')}
          <button class="rb f noprint" title="Renkleri değiştir" data-act="swapC" data-a="${round}|${i}" aria-label="Renkleri değiştir">⇄</button></div></div>${whyOf(pr.board)}`;
    });
    rd.byes.forEach(by => {
      const p = pById(c, by.p); if (!p) return;
      const lbl = by.rest ? 'Dinleniyor (Berger: puan verilmez)' : by.type === 'bye' ? 'Bye (tur atlıyor)' : by.type === 'half' ? '½ puan (oynamıyor)' : 'Oynamıyor (0 puan)';
      h += `<div class="bd"><div class="bn">–</div>
        <div class="nm nw"><b>${esc(nm(p))}</b><small>${p.no} • ${fmt(pts(p))} p ${rtg(p) ? '• ' + rtg(p) : ''}</small></div>
        <div class="rc">–</div>
        <div class="nm nk"><span class="muted">${lbl}</span></div>
        <div class="rs noprint"></div></div>`;
    });

    const byeWhy = (rd.explain || []).filter(x => x.bye != null || (x.board == null && x.lines)).map(x => `<details class="why noprint" style="margin:0 0 6px 38px"><summary style="cursor:pointer;font-size:12px;color:var(--mut)">ⓘ ${x.bye != null ? 'Neden bu sporcu bye aldı?' : 'Uyarı'}</summary><ul style="margin:4px 0 4px 18px;font-size:13px">${x.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>`).join('');
    h += byeWhy;
    const free = (c.system === 'swiss' && !done && round === c.rounds.length) ? M.freeAfterStart(c, round) : [];
    if (free.length >= 2) {
      const opt = free.map(p => `<option value="${p.id}">${p.no} – ${esc(nm(p))}</option>`).join('');
      h += `<div class="note info noprint" style="margin-top:10px"><b>Oyunsuz kalan sporcuları eşleştir (C.05 6.7(3))</b><div class="row tight" style="margin-top:6px"><select id="xp_a" style="width:auto">${opt}</select><select id="xp_b" style="width:auto">${opt}</select>
        <label class="chk"><input type="checkbox" id="xp_ok"> Hakem ve iki sporcu onayladı</label><button class="b sm" data-act="extraP" data-a="${round}">Eşleştir</button></div><small class="muted">Daha önce oynamış çift eşleştirilemez. PAB / 0 puan kaydı varsa kalkar.</small></div>`;
    }
    return h + `<p class="muted noprint" style="margin-top:10px">Hükmen: <b>+/-</b> beyaz, <b>-/+</b> siyah kazanır; <b>-/-</b> iki oyuncu da gelmedi (0-0). ⇄ ile renkler elle değiştirilebilir (sonuç girilmemişken).</p></div>` + outBox(c, round, false);
  }
  const catFinished = (x) => x.started && x.rounds.length && M.completedRounds(x) >= M.totalRounds(x);
  const allFinished = (tn) => tn.cats.length > 0 && tn.cats.every(catFinished);
  ACT.res = guard(async (el) => {
    const [r, i, val] = el.dataset.a.split('|'), c = CAT(), pr = c.rounds[r - 1].pairings[+i];
    if (A.licGate && !A.licGate(c.id, +r).ok) return;
    /* Sonraki tur eşlendirmesi yayınlanmışken (Berger: sonraki turlarda sonuç varken) girilmiş eski sonucu değiştirme/silme onay ister */
    const later = c.system === 'berger' ? c.rounds.slice(+r).some(rd => rd.pairings.some(x => x.result)) : +r < c.rounds.length;
    if (pr.result && later && !(await A.ask(`${r}. turdaki bu sonuç değiştirilecek, ancak sonraki tur(lar) bu sonuca göre ${c.system === 'berger' ? 'oynanmış' : 'eşlendirilmiş'}.\nSıralama ve sonraki tur eşlendirmeleri geçersiz kalabilir. Devam edilsin mi?`, { title: 'Eski sonuç değiştiriliyor', ok: 'Evet, değiştir', danger: true }))) return;
    const rdd = c.rounds[r - 1], was = rdd.pairings.every(x => x.result);
    M.setResult(c, +r, +i, val);
    { const tn0 = CT().tn; if (tn0.status === 'tamamlandi' && !allFinished(tn0)) { M.setStatus(tn0, 'aktif'); A.toast('Sonuç değişti: turnuva yeniden “Devam eden” listesinde', 5000); } }
    A.save(); A.render();
    if (!was && rdd.pairings.every(x => x.result)) {
      /* Tur tamamlandı: otomatik yedek (uygulama içi anlık yedek; Yedek ekranından geri yüklenir) */
      const ok = await A.snap(`otomatik: ${c.name} ${r}. tur sonuçları tamam`);
      const { tn } = CT();
      if (catFinished(c)) {
        if (allFinished(tn) && tn.status === 'aktif') {
          M.setStatus(tn, 'tamamlandi'); A.save(); A.render();
          if (await A.ask(`“${tn.info.name}” turnuvasının tüm kategorileri tamamlandı.\n\nTurnuva “Tamamlanan turnuvalar” listesine taşındı. İsterseniz şimdi arşive de taşıyabilirsiniz (salt okunur olur, istediğiniz zaman geri çıkarabilirsiniz).`, { title: '🏁 Turnuva tamamlandı', ok: 'Arşive taşı', no: 'Tamamlananlarda kalsın' })) { M.setStatus(tn, 'arsiv'); A.save(); A.toast('Turnuva arşive taşındı'); A.render(); }
        } else A.toast(`🏁 ${c.name} kategorisi tamamlandı.${ok ? ' Otomatik yedek alındı.' : ''}`, 5000);
      } else if (ok) A.toast(`${r}. tur sonuçları tamam – otomatik yedek alındı`);
    }
  });
  ACT.extraP = guard((el) => {
    const c = CAT(), a = $('#xp_a').value, b = $('#xp_b').value;
    if (!$('#xp_ok').checked) return A.toast('Önce “Hakem ve iki sporcu onayladı” kutusunu işaretleyin (6.7(3)).', 5000);
    try { M.addExtraPairing(c, +el.dataset.a, a, b); A.save(); A.render(); A.toast('Oyunsuz kalan iki sporcu eşleştirildi'); } catch (e) { A.toast(e.message, 5000); }
  });
  ACT.swapC = guard((el) => { const [r, i] = el.dataset.a.split('|'); const pr = CAT().rounds[r - 1].pairings[+i]; if (pr.result) return A.toast('Önce sonucu silin'); [pr.w, pr.b] = [pr.b, pr.w]; A.save(); A.render(); });
  ACT.delRound = guard(async (el) => {
    const c = CAT(); if (!(await A.ask('Bu turun eşlendirmesi silinsin mi?', { ok: 'Sil', danger: true }))) return;
    const r = +el.dataset.a, rd = c.rounds[r - 1];
    (rd.skip || []).forEach(id => { c.skipNext = c.skipNext || {}; const by = rd.byes.find(b => b.p === id); c.skipNext[id] = by && by.type === 'half' ? 'half' : 'zero'; });
    c.rounds.splice(r - 1, 1); A.save(); A.render();
  });

  /* ============================================================= SIRALAMA */
  const standings = (c, upto) => E.computeStandings(M.stateOf(c), { upto, order: tbOrder(c) });
  function standCard(tn, c, upto) {
    const rows = standings(c, upto), order = tbOrder(c), cols = order.filter(k => k !== 'direct' && k !== 'directfide'), hasRes = order.some(k => k === 'direct' || k === 'directfide');
    let prize = 0;
    return `<div class="card"><div class="printonly"><b>${esc(CT().tn.info.name)} – ${esc(c.name)}</b> – ${upto}. Tur Sonrası Sıralama ${esc(A.fmtDate(CT().tn.info.date))} ${esc(CT().tn.info.place)}</div>
    <div class="tblw"><table class="st"><tr><th class="n">Sıra</th><th class="n ph">B.No</th><th class="c-nm">Soyad Ad</th><th class="ph">Kulüp</th><th class="n ph2">UKD/ELO</th><th class="n">Puan</th>${hasRes ? '<th class="n" title="Doğrudan karşılaşma: eş puanlıların tümü birbiriyle oynamışsa aralarındaki sonuç (SM: Res.)">Res.</th>' : ''}${cols.map(k => `<th class="n" title="${esc(E.TB_DEFS[k].name)}">${E.TB_DEFS[k].short}</th>`).join('')}<th class="n" title="Çekilen sporcuya ödül verilmez">Ödül</th></tr>
    ${rows.map(r => { const wd = r.p.status === 'withdrawn'; const pz = wd ? '' : ++prize; return `<tr class="${wd ? 'out' : ''}"><td class="n"><b>${r.tied ? "" : r.rank}</b></td><td class="n ph">${r.p.no}</td><td class="c-nm"><b>${esc(nmt(r.p))}</b>${r.p.female ? ' <span class="pill gray">K</span>' : ''}${wd ? ` <span class="pill err">çekildi${r.p.wdFrom ? ' (' + r.p.wdFrom + '. turdan)' : ''}</span>` : ''}</td><td class="ph" title="${esc(r.p.club)}">${esc(clubS(r.p.club))}</td><td class="n ph2">${rtg(r.p)}</td><td class="n"><b>${fmt(r.pts)}</b></td>${hasRes ? `<td class="n">${fmt(r.res) || 0}</td>` : ''}
      ${cols.map(k => `<td class="n">${k === 'fide86' ? fmt(r.tb.buchc1) + '/' + fmt(r.tb.buch) : ['avgr', 'avgrc1', 'apro', 'appo'].includes(k) ? fmt(r.tb[k], 1) : fmt(r.tb[k])}</td>`).join('')}<td class="n">${pz}</td></tr>`; }).join('')}</table></div>
    <p class="muted" style="margin-top:8px">Eşitlik bozma sırası: ${order.map((k, i) => `${i + 1}) ${tbName(k, c)}${tbLab(k, c)}`).join(' → ')}. Oynanmayan turlar için sanal rakip uygulaması kullanılır; ayarlanmış puanda oynanmayan her tur ½ sayılır.</p></div>`;
  }
  const roundSel = (c, cr, upto) => Array.from({ length: cr }, (_, i) => `<option value="${i + 1}" ${upto === i + 1 ? 'selected' : ''}>${i + 1}. tur sonrası</option>`).join('');
  function vStand(tn, c) {
    const cr = completed(c);
    if (!c.started || !cr) return '<h2>Sıralama</h2><div class="card"><div class="note">Henüz tamamlanmış tur yok. Bir turun tüm sonuçları girilince sıralama burada görünür.</div></div>';
    const upto = Math.min(sr[c.id] || cr, cr);
    const final = upto === M.totalRounds(c);
    return `<h2>Sıralama ${final ? '<span class="pill">Final</span>' : ''} <small class="muted">${esc(c.name)}</small></h2>
    <div class="card noprint"><div class="row tight"><select data-act="standR" style="width:auto">${roundSel(c, cr, upto)}</select><button class="b sec" data-act="expStand">Excel’e aktar</button><button class="b sec" data-act="expSM" title="Swiss-Manager’da açılan .TUNx dosyası">SM dosyası (.TUNx)</button><button class="b sec" data-act="expTRF" title="FIDE hakem raporu / JaVaFo-bbpPairings için TRF dosyası (alan düzeni manual’de yok; hakem doğrulamalı)">TRF indir</button><button class="b sec" data-act="print">Yazdır</button></div></div>
    ${standCard(tn, c, upto)}`;
  }
  ACT.standR = (el) => { sr[CAT().id] = +el.value; rv[CAT().id] = +el.value; A.render(); };
  ACT.expSM = () => {
    const { tn, cat: c } = CT();
    try {
      const bytes = window.TunXOut.build(c, tn.info);
      const nmf = (tn.info.name + '_' + c.name).replace(/[^\wÇĞİÖŞÜçğıöşü-]+/g, '_').slice(0, 60);
      const dt = new Date(), z = (n) => String(n).padStart(2, '0'), stamp = dt.getFullYear() + z(dt.getMonth() + 1) + z(dt.getDate()) + '-' + z(dt.getHours()) + z(dt.getMinutes());
      A.download(new Blob([bytes], { type: 'application/octet-stream' }), nmf + '_' + stamp + '.TUNx');
      const wr = window.TunXOut.warnings ? window.TunXOut.warnings(c) : [];
      A.toast('Kategori yedeği (.TUNx) hazır' + (c.rounds.length ? ' (' + c.rounds.length + ' tur, o anki sonuçlarla)' : '') + '. Swiss-Manager’da Dosya › Turnuvayı Aç ile açılır; Eşlendir’e “SM dosyası” ile geri yüklenebilir.' + (wr.length ? ' UYARI: ' + wr.join(' ') : ''), wr.length ? 12000 : 6000);
    } catch (e) { A.toast('SM dosyası üretilemedi: ' + e.message, 6000); }
  };
  ACT.expTRF = () => {
    const { tn, cat: c } = CT();
    try {
      const txt = window.TrfOut.build(c, tn.info);
      const nmf = (tn.info.name + '_' + c.name).replace(/[^\wÇĞİÖŞÜçğıöşü-]+/g, '_').slice(0, 60);
      A.download(new Blob([txt], { type: 'text/plain;charset=utf-8' }), nmf + '.trf');
      A.toast('TRF dosyası hazır (B02 8.1). Alan düzeni FIDE belgesiyle hakem tarafından doğrulanmalıdır.', 7000);
    } catch (e) { A.toast('TRF üretilemedi: ' + e.message, 6000); }
  };
  ACT.expStand = () => {
    const { tn, cat: c } = CT(), cr = completed(c), upto = Math.min(sr[c.id] || cr, cr);
    const RS = { '1-0': '1-0', '0-1': '0-1', '1/2': '½-½', '+-': '+/-', '-+': '-/+', '--': '-/-' };
    const pairings = []; c.rounds.forEach((rd, i) => rd.pairings.forEach(p => pairings.push([i + 1, p.board, nm(pById(c, p.w)), p.result ? RS[p.result] : '', nm(pById(c, p.b))])));
    const wb = window.XlsxOut.buildResults(XLSX, { rows: standings(c, upto), order: tbOrder(c), defs: E.TB_DEFS, nm: nmt, clubMax: c.system === 'berger' ? 25 : 0, cross: crossData(c, upto), pairings });
    XLSX.writeFile(wb, A.safeName(tn.info.name + ' ' + c.name) + '-sonuclar.xlsx');
  };

  /* ============================================================= ÇAPRAZ TABLO */
  function cellTxt(x, byId) {
    const op = x.opp != null ? byId.get(x.opp) : null; const r = (v) => (v === 1 ? '1' : v === 0.5 ? '0,5' : '0');
    if (x.kind === 'game') return `${op.no}${x.color === 'W' ? 'b' : 's'}${r(x.pts)}`;
    if (x.kind === 'fwin') return `${op.no}${x.forfeitColor === 'W' ? 'b' : 's'}+`;
    if (x.kind === 'floss') return `${op.no}${x.forfeitColor === 'W' ? 'b' : 's'}-`;
    if (x.kind === 'bye') return 'bye'; if (x.kind === 'half') return '½*'; return '–';
  }
  function crossData(c, upto) {
    const rows = standings(c, upto), byId = new Map(c.players.map(p => [p.id, p])), order = tbOrder(c).filter(k => k !== 'direct' && k !== 'directfide');
    if (c.system === 'berger') {
      const byNo = rows.slice().sort((a, b) => a.p.no - b.p.no);
      const out = [['Sıra', 'B.No', 'Soyad Ad', ...byNo.map(r => r.p.no), 'Puan', ...order.map(k => E.TB_DEFS[k].short)]];
      rows.forEach(r => { const line = [r.tied ? "" : r.rank, r.p.no, nmw(r.p)]; byNo.forEach(cc => { if (cc.p.id === r.p.id) { line.push('■'); return; } line.push(r.hist.filter(x => x.opp === cc.p.id && x.kind !== 'none').map(x => (x.pending ? '' : fmt(x.pts) || '0')).join(' ')); }); line.push(r.pts, ...order.map(k => Math.round(r.tb[k] * 100) / 100)); out.push(line); });
      return out;
    }
    const out = [['Sıra', 'B.No', 'Soyad Ad', 'Rtg', ...Array.from({ length: upto }, (_, i) => (i + 1) + '. Tur'), 'Puan', ...order.map(k => E.TB_DEFS[k].short)]];
    rows.forEach(r => out.push([r.tied ? "" : r.rank, r.p.no, nmw(r.p), rtg(r.p), ...r.hist.slice(0, upto).map(x => cellTxt(x, byId)), r.pts, ...order.map(k => Math.round(r.tb[k] * 100) / 100)]));
    return out;
  }
  function crossCard(tn, c, upto) {
    const data = crossData(c, upto);
    return `<div class="card">
      <div class="printonly"><b>${esc(tn.info.name)} – ${esc(c.name)}</b> – ${upto}. tur sonrası çapraz tablo ${esc(A.fmtDate(tn.info.date))}</div>
      <div class="tblw"><table><tr>${data[0].map((x, i) => `<th class="${i > 2 ? 'c' : ''}">${esc(x)}</th>`).join('')}</tr>
      ${data.slice(1).map(r => `<tr>${r.map((x, i) => `<td class="${i > 2 ? 'c' : ''}">${i > 2 && typeof x === 'number' && i >= r.length - (tbOrder(c).length + 1) ? fmt(x) : esc(x)}</td>`).join('')}</tr>`).join('')}</table></div>
      <p class="muted" style="margin-top:8px">${c.system === 'swiss' ? 'Hücre: rakip numarası + renk (b = beyaz, s = siyah) + sonuç. + / - hükmen, bye = tur atlama.' : 'Satırdaki sporcunun sütundaki sporcuya karşı aldığı puan.'}</p></div>`;
  }
  function vCross(tn, c) {
    const cr = completed(c);
    if (!c.started || !cr) return '<h2>Çapraz Tablo</h2><div class="card"><div class="note">Henüz tamamlanmış tur yok.</div></div>';
    const upto = Math.min(sr[c.id] || cr, cr);
    return `<h2>Çapraz Tablo <small class="muted">${upto}. tur sonrası • ${esc(c.name)}</small></h2><div class="card noprint"><div class="row tight"><select data-act="standR" style="width:auto">${roundSel(c, cr, upto)}</select><button class="b sec" data-act="print">Yazdır</button></div></div>
      ${crossCard(tn, c, upto)}`;
  }

  /* ============================================================= KURALLAR */
  /* Eşitlik bozma tabloları: kullanılan (varsayılan sıralarda yer alan) ölçütler numarasına göre; kalanlar açılır liste */
  function tbTables() {
    const D = E.DEFAULT_TB, num = (k) => { const m = /\[(\d+)\]/.exec(E.TB_DEFS[k].name); return m ? +m[1] : 9999; };
    const clean = (k) => E.TB_DEFS[k].name.replace(/\s*\[\d+\]\s*/, ' ').replace(/\s+/g, ' ').trim();
    const usedKeys = ['pts'].concat([...new Set([].concat(D.swiss, D.berger))]);
    const use = (k) => k === 'pts' ? 'Her iki sistem (ilk ölçüt)' : (D.swiss.includes(k) && D.berger.includes(k) ? 'Her iki sistem' : D.swiss.includes(k) ? 'İsviçre' : 'Berger');
    const byNo = (a, b) => num(a) - num(b) || clean(a).localeCompare(clean(b), 'tr');
    const row = (k, withUse) => `<tr><td class="n">${num(k) === 9999 ? '–' : num(k)}</td><td><b>${esc(clean(k))}</b></td><td>${esc(E.TB_DEFS[k].short)}</td>${withUse ? `<td>${use(k)}</td>` : ''}<td>${esc(E.TB_DEFS[k].desc || '')}</td></tr>`;
    const rest = E.TB_LIST.filter(k => !usedKeys.includes(k)).sort(byNo);
    return {
      used: `<div class="tblw"><table><tr><th class="n">No</th><th>Ölçüt</th><th>Kısa</th><th>Kullanıldığı sistem</th><th>Tanım</th></tr>${usedKeys.sort(byNo).map(k => row(k, true)).join('')}</table></div>`,
      rest: `<details class="gd"><summary><b>Diğer ölçütler (${rest.length})</b> – isteğe bağlı, Ayar sekmesinden seçilir</summary><div class="gdb"><div class="tblw"><table><tr><th class="n">No</th><th>Ölçüt</th><th>Kısa</th><th>Tanım</th></tr>${rest.map(k => row(k, false)).join('')}</table></div></div></details>`
    };
  }
  function vHelp() {
    const tb = tbTables();
    return `<div class="card help"><h2>Uygulanan kurallar</h2>
    <h3>Sistem ve tur sayısı</h3><p>Her kategori kendi sistemi ve tur sayısıyla oynanır. <b>Berger en çok 8 sporcu</b> ile oynanır; 9 ve üzeri sporcuda İsviçre sistemi kullanılır. Öneri tablosu:</p>
    <div class="tblw"><table><tr><th>Sporcu sayısı</th><th>Sistem</th><th class="n">Tur sayısı</th></tr>${R.RULE_TABLE.map(r => `<tr><td>${r.to == null ? r.from + ' ve üzeri' : r.from + ' – ' + r.to}</td><td>${r.label}</td><td class="n"><b>${r.rounds}</b></td></tr>`).join('')}</table></div>
    <h3>TSF Yarışma Yönergeleri Eki (yaş grupları, tempo, tur sayısı)</h3>
    <p>Yaş hesabı <b>sezon yılına</b> göredir: yaş = sezon bitiş yılı − doğum yılı (2026-2027 sezonu için 2027; “14 yaş ve altı” = 2013 ve sonrası doğumlular). Turnuva ayarlarındaki “Yaş hesabı yılı” alanı bu değeri verir. Emektar ≤1977, Kıdemli Emektar ≤1962 doğumlu; Açık kategori herkese açıktır; kız kategorileri yalnız kızlara ayrılabilir. Elo kategorilerinde A: Elo’su olan ya da UKD ≥1400; B: Elo’su olmayan ve UKD ≤1399 (ya da UKD’siz). A kategorisi, aralarında en az 400 Elo fark varsa bölünebilir. UKD kategorilerinde iki kategori arası en az 200 puan olmalı, son kategori derecelisi ve derecesizi birlikte alır.</p>
    <p>Zaman: 2400 ve üzeri Elo’lu sporcu varsa 90+30 (günde en çok 2 tur), yoksa 60+30 (günde en çok 3 tur). İki tur başlangıcı arasındaki en az süre:</p>
    <div class="tblw"><table><tr><th>Tempo</th>${R.TEMPO_GAP.map(g => `<td>${g.tempo}</td>`).join('')}</tr><tr><th>En az (dk)</th>${R.TEMPO_GAP.map(g => `<td class="n"><b>${g.min}</b></td>`).join('')}</tr></table></div>
    <p>Takım turnuvalarında tur sayısı: 3-4 takım çift tur, 5-8 takım tek tur, 9-16 takım 5, 17-24 takım 7, 25 ve üzeri 9 (İsviçre). Okullar arası takım: 9-16 takım 5, 17-64 takım 6, 65-128 takım 7.</p>
    <p>Berger tur sayısı: sporcu sayısı çiftse n−1, tekse n (tek sayıda her turda biri dinlenir, puan almaz); çift devrede ×2 (3-4 sporcu: 6 tur). Öneriyi hakem değiştirebilir (etiket “Elle”); “Öneriye dön” ile geri alınır. Sistem ve tur sayısı teknik toplantıda belirlenir ve kategori başlatıldıktan sonra değişmez (Prosedür md.17/4). Kayıt kontrolünden sonra 3’ten az sporcusu olan kategori oluşmamış sayılır (md.13/7).</p>
    <h3>Sporcu silme ve çekilme</h3><p><b>İlk tur eşlendirmesinden önce:</b> sporcu listeden silinebilir; yeni sporcu eklenebilir.</p>
    <p><b>İlk tur eşlendirmesinden sonra:</b> sporcu silinemez, yalnızca <b>çekilir</b>. Çekilen sporcu listede ve sıralamada kalır, kalan turlarda eşlendirilmez ve ödül sıralamasına alınmaz (Prosedür md.19/3). Çekilme, <b>Sporcular</b> sekmesindeki <b>“Çekilme”</b> düğmesiyle yapılır; önceki turun sonuçları tamamlanmış, sıradaki tur henüz eşlendirilmemiş olmalıdır. İki seçenek vardır:</p>
    <ul><li><b>Sadece bu tur:</b> sporcu yalnızca sıradaki turu atlar (0 puan) ve sonraki turlarda oynamaya devam eder.</li>
    <li><b>Bu tur ve sonraki turlar:</b> sporcu turnuvadan çekilmiş sayılır.</li>
    <li><b>Dilekçesiz gelmeyen sporcu:</b> son turda hükmen yenik (-/+) sonuçlanan sporcu, dilekçe vermediyse çekilmiş sayılır ve sonraki turlarda eşlendirilmez (md.17/5). Dilekçesi bulunan sporcu eşlendirme ekranında işaretlenir ve oynamaya devam eder.</li>
    <li><b>Geç gelenler:</b> 1. tur başlamadan gelen sporcu listeye alınır; 1. tur başladıktan sonra gelen sporcu 2. turdan itibaren eşlendirilir (md.17/2-3).</li>
    <li><b>Berger sisteminde</b> da çekilme yapılabilir: kalan oyunlar hükmen yenilgi sayılır, sporcu listede kalır (C.05, md.6.6).</li></ul>
    <h3>Başlangıç sıralaması</h3><p>Sporcular sırasıyla şu ölçütlere göre numaralandırılır: kuvvet puanı (UKD ve ELO’dan yüksek olan) → unvan (GM, IM, WGM, FM, WIM, CM, WFM, WCM) → soyada göre alfabetik sıra. Berger sisteminde numaralar kura ile verilir.</p>
    <h3>İsviçre eşlendirme kuralları</h3><p>Eşlendirme, FIDE Arbiter Manual 2026, C.04.3 (FIDE Dutch Sistemi) esaslarına göre yapılır.</p><ul>
    <li>Aynı iki sporcu birden fazla kez eşlendirilmez.</li>
    <li><b>Bye (PAB):</b> daha önce bye almamış ve oynamadan puan kazanmamış, en az puanlı sporcuya verilir. Bye’nin kime düşeceği, kalan sporcuların eşlendirilebilmesi koşuluyla eşlendirmenin başında belirlenir (C.04.3, C5).</li>
    <li>Oynamadan puan alan (bye, hükmen galibiyet, yarım puanlık bye) sporcu, o tur için tekrar bye alamaz.</li>
    <li>Renk farkı ±2’yi geçemez; aynı renk üst üste üç kez verilmez. Aynı mutlak renk tercihine sahip iki sporcu eşlendirilmez (son turda üst puan grubu için istisna uygulanır).</li>
    <li>Eşlendirme en yüksek puan grubundan başlar; her grup ortadan ikiye bölünür (S1/S2). Eşleşme sağlanamazsa önce S2 içinde yer değiştirme, ardından S1–S2 değişimi denenir; sonuç alınamazsa grubun en alttaki sporcusu bir alt gruba iner.</li>
    <li>Grubunda eşlendirilemeyen sporcu (floater) alt gruba iner; sonraki grubun da eşlendirilebilmesi gözetilir (C6–C8). Renk ve floater geçmişi ölçütleri C10–C21 sırasıyla uygulanır.</li>
    <li>Masa sırası: üstteki sporcunun puanı → çiftin toplam puanı → üstteki sporcunun başlangıç numarası.</li></ul>
    <h3>Berger sistemi</h3><p>Her sporcu, kategorideki diğer tüm sporcularla bir kez oynar. Sporcu sayısı çiftse tur sayısı n−1, tekse n’dir; tek sayıda her turda bir sporcu dinlenir ve bu tur için puan almaz. Başlangıç numaraları kura ile verilir; her turun eşleşmeleri ve renkleri FIDE Berger tablolarına göre belirlenir (C.05, Ek). İstenirse çift devre seçilir: ikinci devrede aynı eşleşmeler renkler ters olarak oynanır.</p>
    <h3>Eşitlik bozma</h3><p>Sporcular önce puana göre sıralanır; puanı eşit olanlar aşağıdaki tabloda gösterilen ölçütlerle, kategori için belirlenen sıraya göre ayrılır. Bir ölçüt eşitliği bozmuyorsa sıradaki ölçüte geçilir. Tüm ölçütler eşitse başlangıç numarası küçük olan önde gösterilir; kura gerekiyorsa “Elle” ölçütü kullanılır. Ölçüt sırası <b>Ayar</b> sekmesinden kategori başına değiştirilebilir. Varsayılan sıralar “Eşitlik bozma yöntemleri” belgesindeki öneriye göredir: <b>İsviçre:</b> Eş puan grubundaki sonuçlar [11] → Buchholz alttan −1 [84] → Sonneborn-Berger [85] → Rakiplerin Buchholz ortalaması [77] → Galibiyet sayısı [68]. <b>Berger:</b> Doğrudan karşılaşma [81] → Sonneborn-Berger [85] → Galibiyet sayısı [68].</p>
    <p><b>Kullanılan ölçütler</b> (numaralarına göre):</p>
    ${tb.used}
    ${tb.rest}
    <h3>Eşlendirme modu</h3><p>Varsayılan mod <b>FIDE 2026</b>’dır ve FIDE Arbiter Manual 2026 metnine uyar. Kategori bazında (Ayar › Eşlendirme modu) <b>Swiss-Manager uyumlu</b> mod seçilebilir; bu modda aşağıdaki noktalarda manual’den bilinçli olarak ayrılınır. Mod yalnızca sonraki turları etkiler.</p>
    <ol><li>Topscorer: puanı %50 olan sporcu da topscorer sayılır (manual 1.8: %50’nin <i>üstü</i>).</li>
    <li>1. tur renkleri listedeki sıraya göre verilir (manual 5.2.5: başlangıç sıra numarası paritesi).</li>
    <li>Hükmenle biten çift tekrar eşlendirilemez (manual [C1] notu: eşlendirilebilir).</li>
    <li>Yarım puanlık bye, PAB almayı engeller (manual C.04.1:4: engellemez).</li>
    <li>Oynanmamış oyunların Buchholz/SB hesabı Ayar’dan seçilir: ‘FIDE 2026 – Madde 16’ (varsayılan), ‘Swiss-Manager gibi’ veya eski ‘FIDE sanal rakip’. Manual’in Madde 16 başlığı “(Until 28th February 2026)” ifadesini taşır; aynı bölümdeki örnekler ve 16.4 tavan hükümleri yeni uygulamayı anlatır ve program bunlara uyar. Resmî uygulama için FIDE Handbook C.07 hakem tarafından teyit edilmelidir.</li>
    <li>Tüm eşitlik bozmalar eşitse kura yerine başlangıç numarası küçük olan öndedir.</li>
    <li>Berger’de hükmenli oyunun eşitlik bozması: ‘FIDE 2026’da hükmen normal oyun sayılır (C.07, md.15.2); Swiss-Manager modunda eski uygulama geçerlidir.</li></ol>
    <h3>Eşlendirme gerekçesi, oyunsuz kalanlar, default time</h3><p>Her eşleşmenin gerekçesi Turlar sekmesinde “ⓘ Neden bu eşleşme?” ile gösterilir (C.04.1:9; yazdırmada gizlidir). Oyunsuz kalan iki sporcu, hakemin ve sporcuların onayıyla, daha önce oynamadılarsa aynı turda eşlendirilebilir (C.05, md.6.7(3)). Yarım puanlık bye bir sporcuya turnuva boyunca en çok bir kez verilir (md.6.7(4); Ayar’dan değiştirilebilir). Default time (md.6.7): boş bırakılırsa 0 kabul edilir; sporcu saat başladığında masada bulunmalıdır (6.7.1), süre girilirse bu süre sonunda gelmeyen sporcu oyunu kaybeder (6.7.2). PAB puanı eşlendirme başladıktan sonra değiştirilemez (C.04.1:3). TPN düzeltmesi 4. tur eşlendirilene kadar yapılabilir (C.04.2:2.3).</p>
    <h3>Yaş kategorileri</h3><p>“N yaş ve altı” kategorisi, turnuva yılı − doğum yılı ≤ N koşuluyla belirlenir. Sporcu varsayılan olarak tek kategoride yer alır (en küçük yaş kategorisine alınır); sihirbazda “birden çok kategoride oynayabilsin” seçilirse sporcu kopyalanır.</p>
    <h2 id="takim-kurallari" style="margin-top:24px">Takım turnuvası kuralları</h2>
    <p class="muted" style="margin-top:0">Okul sporları takım turnuvaları için (Satranç Uygulama Esasları ve turnuva yönergesi). Bireysel kurallardan ayrıdır; Takım sayfasında uygulanır.</p>
    <h3>Takım ve kadro</h3><ul>
    <li>Takım listesinde en az <b>4</b>, en fazla <b>6</b> sporcu bulunur (2 yedek). Listedeki sıra <b>ana liste sırasıdır</b>; ilk 4 sporcu varsayılan maça çıkış listesidir.</li>
    <li><b>Maça çıkış listesi:</b> ana liste sırası bozulmadan herhangi 4 sporcu seçilir; masa sırası, seçilenlerin ana listedeki sırasıdır. Bir sporcunun masası, sonuç girildikten sonra değiştirilemez.</li>
    <li>Takım kategorisinin doğum aralığı dışında sporcu uyarı verir; kategoriden 1 yaş küçük sporcu ancak terfi lisansı ve veli izniyle oynayabilir.</li>
    <li>Aynı okuldan takımların eşlenmesine kısıt yoktur.</li></ul>
    <h3>Puanlama</h3><ul>
    <li><b>Maç puanı (MP): 2-1-0</b> (galibiyet 2, beraberlik 1, yenilgi 0). Masa puanı (OP) her masada 1 / ½ / 0’dır.</li>
    <li><b>Bye:</b> 1 maç puanı + 2 masa puanı (Ayarlanabilir). <b>Hükmenle kazanan takım:</b> 2 MP, masa puanı 4-0. Eksik sporcunun bulunduğu masa hükmen (+/-) sayılır.</li>
    <li>Masa sonucu seçenekleri: <b>1-0</b>, <b>1/2-1/2</b>, <b>0-1</b>; hükmen için +/-, -/+, -/-.</li>
    <li>İki maçı hükmenle sonuçlanan takım turnuvadan çıkarılır (yönerge md.8.5).</li></ul>
    <h3>Eşlendirme</h3><ul>
    <li>Bireysel İsviçre (FIDE Dutch) motoru takım eşlendirmesinde de kullanılır; Swiss-Manager’a yakın sonuç verir. İstenirse “FIDE C.04.6 saf” motor seçilebilir.</li>
    <li>Takım sayısına göre sistem ve tur sayısı yönergedeki çizelgeye göre önerilir; küçük takım sayılarında Berger uygulanır.</li>
    <li>Başlangıç sırası (TPN): takımlardaki sporcuların güç puanına göre; eşitlikte Türkçe alfabetik sıra. TPN elle de düzenlenebilir.</li>
    <li>Aynı takımlar tekrar eşlenmez; bye en düşük puanlı, daha önce bye/hükmen kazanmamış takıma verilir. Masa numaraları eşlendirme sırasına göre verilir.</li></ul>
    <h3>Sıralama (eşitlik bozma)</h3><p>Önce <b>maç puanı</b>; eşitlikte varsayılan sıra: <b>MP toplamı (rakiplerin MP’si, en düşük hariç)</b> → <b>masa puanı (OP)</b> → <b>aralarındaki maç</b> (yalnızca hâlâ eşit olan takımlar arasında; hepsi birbiriyle oynamışsa). Ölçütler Takım › Eşitlik bozma bölümünden değiştirilebilir.</p>
    <h3>Kaynaklar</h3><ul>
    <li>FIDE Arbiter Manual 2026: C.04.1 (Swiss sistemleri temel kuralları), C.04.2 (genel işleyiş), C.04.3 (FIDE Dutch Sistemi), C.05 (Berger tabloları), C.07 (eşitlik bozma).</li>
    <li>Türkiye Satranç Federasyonu: Satranç Yarışmaları Prosedürü ve Talimatı; “Eşitlik bozma yöntemleri” belgesi.</li>
    <li>FIDE Satranç Kuralları (oyun kuralları ve default time).</li></ul>
    <p class="muted">Bu program özel turnuvalarda eşlendirme ve sonuç takibi içindir; resmî UKD/ELO bildirimleri için kullanılmaz. Resmî sonuçlarda hakem kararı geçerlidir.</p>
    </div>`;
  }
})();
