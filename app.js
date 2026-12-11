/* Eşleştirme – çekirdek: veri, yönlendirme, Dashboard, sihirbaz, Arşiv, turnuva çerçevesi, yedekleme. */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc, ACT, fmt, fmtDate } = A;
  const M = window.Model, S = window.Store, R = window.Rules, I = window.Importer, E = window.Engine;
  A.M = M; A.S = S; A.E = E;
  A.VERSION = { no: 151, date: '11.12.2026', label: 'Beta' };   // sw.js içindeki önbellek adıyla (eslestirme-vNN) aynı tutulur

  /* ------------------------------------------------------------- veri */
  const boot = S.load();
  let DB = boot.db;
  let banner = boot.notice ? { msg: boot.notice, level: boot.level || 'ok' } : null;
  let quotaFail = false;
  A.db = () => DB;
  A.setDB = (d) => { DB = d; };
  A.save = (o) => {
    o = o || {};
    if (!o.clean) DB.dirty = true;
    const ok = S.save(DB);
    if (!ok && !quotaFail) { quotaFail = true; A.toast('KAYIT BAŞARISIZ: depolama dolu! Hemen yedek indirin.', 8000); }
    if (ok) quotaFail = false;
    S.fsSchedule(() => DB, (e) => A.toast('Dosyaya yazılamadı: ' + e.message));
    return ok;
  };
  A.snap = (reason) => { let n = ''; try { const c = A.ctx && A.ctx(); n = c && c.tn && c.tn.info && c.tn.info.name ? ' – ' + c.tn.info.name : ''; } catch (e) { /* turnuva dışı sayfa */ } return S.snapshot(DB, reason + n); };
  if (boot.migrated) { A.save({ clean: true }); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  /* ------------------------------------------------------------- yönlendirme */
  let R_ = { name: 'home' };
  const ID = M.ID_RE;
  function parseRoute() {
    const p = (location.hash || '#/').replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return ''; } });
    const n = p[0] || 'home';
    const r = { name: n, tid: null, cid: null, tab: null };
    if (['t', 'sorgu', 'kayit', 'kart'].includes(n)) {
      r.tid = ID.test(p[1] || '') ? p[1] : null;
      if (n === 't') { r.cid = p[2] === 'ayarlar' ? 'ayarlar' : (ID.test(p[2] || '') ? p[2] : null); r.tab = p[3] || 'spor'; }
    } else if (n === 'takim') { r.team = ID.test(p[1] || '') ? p[1] : null; r.tab = p[2] || '';
    } else if (!['home', 'yeni', 'arsiv', 'kurallar', 'yardim', 'lisans'].includes(n)) r.name = 'home';
    return r;
  }
  A.route = () => R_;
  A.go = (path) => { if (location.hash === '#/' + path) A.render(); else location.hash = '#/' + path; };
  A.ctx = () => {
    const tid = R_.tid || (['sorgu', 'kayit', 'kart'].includes(R_.name) ? DB.cur : null);
    let tn = tid && DB.tournaments[tid] || null;
    if (!tn && tid && (R_.name === 'sorgu' || R_.name === 'kart') && DB.teams && DB.teams[tid] && A.teamAsTn) tn = A.teamAsTn(DB.teams[tid]);   // takım turnuvası: UKD/ELO sayfası için sanal turnuva
    let cat = null;
    if (tn) cat = tn.cats.find(c => c.id === R_.cid) || (R_.cid === 'ayarlar' ? null : tn.cats.find(c => c.id === DB.curCat) || tn.cats[0] || null);
    return { tn, cat, tid: tn ? tn.id : null };
  };
  A.ro = () => { const { tn } = A.ctx(); return !!(tn && tn.status === 'arsiv' && ['t', 'kayit', 'kart', 'sorgu'].includes(R_.name)); };
  A.tnPath = (tn, cid, tab) => `t/${tn.id}${cid ? '/' + cid : ''}${tab ? '/' + tab : ''}`;

  A.after = [];

  const NAV = [['home', 'Anasayfa', 'p-knight'], ['t', 'Turnuva', 'p-rook'], ['takim', 'Takım', 'p-rook'], ['arsiv', 'Tüm turnuvalar', 'p-bishop'], ['sorgu', 'UKD/ELO', 'p-queen'], ['kart', 'Kartlar', 'p-king'], ['kurallar', 'Kurallar', 'p-bishop'], ['yardim', 'Yardım', 'p-queen']];
  function chrome() {
    const { tn } = A.ctx();
    const cur = DB.tournaments[DB.cur] ? DB.cur : null;
    const hrefs = { lisans: '#/lisans', kurallar: '#/kurallar', yardim: '#/yardim', home: '#/', t: cur ? '#/t/' + cur : '#/', arsiv: '#/arsiv', takim: '#/takim', sorgu: '#/sorgu' + (cur ? '/' + cur : ''), kayit: '#/kayit' + (cur ? '/' + cur : ''), kart: '#/kart' + (cur ? '/' + cur : '') };
    const TOPM = ['sorgu', 'kurallar', 'yardim'];   // mobilde üst menüde görünür
    const navA = ([k, l, ic]) => `<a href="${hrefs[k]}" class="${(R_.name === k || (k === 'home' && R_.name === 'yeni')) ? 'on' : ''}${TOPM.includes(k) ? ' tp' : ''}" ${R_.name === k ? 'aria-current="page"' : ''}><svg class="ic"><use href="#${ic}"/></svg><span>${l}</span></a>`;
    $('#nav').innerHTML = NAV.map(navA).join('');
    $('#nav2').innerHTML = NAV.filter(x => TOPM.includes(x[0])).map(navA).join('');
    document.title = (tn ? tn.info.name + ' – ' : '') + 'Eşlendir';
    const bb = $('#banner');
    const parts = [];
    if (banner) parts.push(`<div class="note ${banner.level === 'err' ? 'err' : 'ok'} bn"><span>${esc(banner.msg)}</span><button class="b sm sec" data-act="hideBanner">Tamam</button></div>`);
    if (upd) parts.push(`<div class="note info bn"><span><b>Yeni sürüm v${upd.no} hazır</b>${upd.notes ? ' – ' + esc(upd.notes) : ''}${A.native ? '. Android’de APK’yı indirip kurmanız gerekir; verileriniz silinmez.' : WIN ? '. Yeni Esle-Windows.zip dosyasını indirip eski klasörün üzerine ayıklayın; verileriniz silinmez.' : '.'}</span><span class="row tight"><button class="b sm" data-act="doUpdate">${A.native ? 'APK’yı indir' : WIN ? 'ZIP’i indir' : 'Güncelle'}</button><button class="b sm sec" data-act="hideUpd">Sonra</button></span></div>`);
    const lb = A.licBanner && A.licBanner(); if (lb) parts.push(`<div class="note ${lb.lvl === 'err' ? 'err' : 'info'} bn"><span>${esc(lb.msg)}</span><a class="b sm" href="#/lisans">Lisans</a></div>`);
    if (quotaFail) parts.push(`<div class="note err bn"><span><b>Kayıt başarısız:</b> tarayıcı depolaması dolu. Verileriniz kaybolabilir.</span><button class="b sm" data-act="backup">Şimdi yedek indir</button></div>`);
    bb.innerHTML = parts.join(''); A.bind(bb);
  }
  /* Windows: çıkış = anlık yedek + kapat */
  A.exitApp = async (confirm) => {
    if (!window.esleApp) return;
    if (A.exiting) return; A.exiting = true;
    try {
      if (confirm && !(await A.ask('Programdan çıkılsın mı? Çıkmadan önce tüm turnuvaların anlık yedeği alınır; verileriniz silinmez.', { title: 'Çıkış', ok: 'Yedekle ve çık' }))) { A.exiting = false; return; }
      if (Object.keys(DB.tournaments).length) { try { A.save(); await A.snap('kapanış'); } catch (e) { console.error(e); } }
    } finally { window.esleApp.exit(); }
  };
  if (window.esleApp) window.esleApp.onCloseRequest(() => A.exitApp(false));
  ACT.exitApp = () => A.exitApp(true);
  ACT.hideBanner = () => { banner = null; chrome(); };

  /* ---- Güncelleme denetimi: sitedeki version.json ile karşılaştırır ---- */
  const WIN = location.protocol === 'app:', WIN_URL = 'https://github.com/ilka5360/eslestirme/releases/download/windows-latest/Esle-Windows.zip';   // Windows masaüstü paketi (Electron, app://)
  const BASE = 'https://ilka5360.github.io/eslestirme/', APK_URL = 'https://github.com/ilka5360/eslestirme/releases/download/android-latest/Esle.apk';
  let upd = null;
  /* Google Play sürümü (window.ESLE_PLAY, yalnız Play paketinde): güncellemeler mağazadan gelir; uygulama dışı indirme/lisans yönlendirmesi yok. */
  A.PLAY = !!window.ESLE_PLAY;
  if (A.PLAY) { try { window.Model.setLimits({ players: 10 }); window.Team.setLimits({ teams: 5 }); } catch (e) { /* modüller yok */ } }
  A.checkUpdate = async (manual) => {
    if (A.PLAY) { if (manual) A.toast('Güncellemeler Google Play üzerinden gelir.'); return; }
    try {
      if (navigator.onLine === false) throw new Error('offline');
      const r = await fetch(BASE + 'version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const v = await r.json();
      /* Yalnızca-web sürümlerde version.json "no" alanı son Android/Windows paketinde kalır (paketler yeniden derlenmediği için bu cihazlarda "yeni sürüm" çıkmaz);
         web sürümü "web" alanından okunur. */
      const target = (A.native || WIN) ? +v.no : +(v.web || v.no);
      if (v && target > A.VERSION.no) { upd = v; chrome(); if (manual) A.toast('Yeni sürüm var: v' + v.no, 4000); }
      else { upd = null; chrome(); if (manual) A.toast('Güncelsiniz (v' + A.VERSION.no + ')'); }
    } catch (e) { if (manual) A.toast('Güncelleme denetlenemedi (internet bağlantısını kontrol edin).', 4500); }
  };
  ACT.chkUpd = () => A.checkUpdate(true);
  ACT.hideUpd = () => { upd = null; chrome(); };
  /* Güncelleme: GitHub Pages dosyaları birkaç dakika eski (CDN) sunabilir; sürüm bilgisi her seferinde taze okunur, bu yüzden "yeni sürüm var" görünüp
     yüklenmeyebilir. Çözüm: dosyaları her seferinde benzersiz adresle (önbelleği aşarak) indirip hizmet çalışanı önbelleğine kendimiz yazarız. */
  ACT.doUpdate = async () => {
    if (A.native || WIN) {
      /* Güncellemeden önce tüm turnuvaların yedeğini al: kurulum sorun çıkarırsa veri yedekten geri yüklenir */
      const go = () => { if (A.native) location.href = APK_URL; else { window.open(WIN_URL, '_blank'); A.toast('İndirme tarayıcıda başlatıldı. İndirince zip’i ayıklayıp Esle.exe’yi yeniden açın.', 7000); } };
      const all = Object.keys(DB.tournaments);
      if (!all.length) { go(); return; }
      A.dialog(`<h3>Önce yedek alın</h3><p style="margin-top:0">Güncelleme sırasında bir sorun çıkarsa turnuva verileriniz silinebilir. Şimdi <b>${all.length} turnuvanın</b> yedeği indirilecek, ardından güncelleme başlayacak.</p>
        <div class="note">Yedek dosyası TC kimlik ve telefon bilgilerini içerir; güvenli saklayın. Yedek dosyasını telefon dışına da (bilgisayar, e-posta) kopyalamanız önerilir.</div>
        <div class="row tight" style="margin-top:12px"><button class="b" id="up_ok">Yedek al ve güncelle</button><button class="b sec" id="up_skip">Yedeksiz devam et</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
        $('#up_ok', d).onclick = async () => { try { await runBackup(all, true, false); d.close(); A.render(); go(); } catch (e) { A.fail(e); } };
        $('#up_skip', d).onclick = () => { d.close(); go(); };
      });
      return;
    }   // paket dosyaları programın içindedir; önbelleğe yazılamaz
    A.toast('Güncelleniyor…', 15000);
    try {
      const root = new URL('./', location.href).href, stamp = Date.now();
      const getFresh = async (f) => { const r = await fetch(root + f + (f.includes('?') ? '&' : '?') + 'u=' + stamp, { cache: 'no-store' }); if (!r.ok) throw new Error(f + ' (' + r.status + ')'); return r; };
      const swTxt = await (await getFresh('sw.js')).text();
      const vName = (/const V = '([^']+)'/.exec(swTxt) || [])[1], list = /const FILES = \[([\s\S]*?)\];/.exec(swTxt);
      if (!vName || !list || !window.caches) throw new Error('önbellek kullanılamıyor');
      const files = [...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
      const fresh = [];
      for (const f of files) { const r = await getFresh(f); fresh.push([f, await r.blob(), r.headers.get('content-type')]); }
      const cache = await caches.open(vName);
      for (const [f, b, ct] of fresh) {
        const mk = () => new Response(b, { status: 200, headers: ct ? { 'content-type': ct } : {} });
        await cache.put(new Request(root + f), mk());
        if (f === 'index.html') { await cache.put(new Request(root), mk()); await cache.put(new Request(root + 'index.html'), mk()); }
      }
      for (const k of await caches.keys()) if (k !== vName) await caches.delete(k);
      try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) reg.update(); } catch (e) { /* yok */ }
      location.reload();
    } catch (e) {
      A.toast('Güncelleme indirilemedi (' + (e && e.message || e) + '). Birkaç dakika sonra tekrar deneyin.', 7000);
    }
  };
  setTimeout(() => A.checkUpdate(false), 4000);

  const SAFE_TM = new Set(['tmSetSt', 'tmBackup', 'tmPrintR', 'tmPrintBlank', 'tmCapCards', 'tmCapCard', 'tmEsTeam', 'tmEsRound', 'tmToggleAll', 'tmOut', 'goTool']);
  const SAFE_RO = new Set(['goR', 'standR', 'expStand', 'print', 'goStand', 'unarchive', 'expP', 'goTab', 'hideBanner', 'backup', 'backupFull', 'openT', 'goCat', 'goTool']);
  A.render = function () {
    R_ = parseRoute();
    const ctx = A.ctx();
    if (R_.tid && !ctx.tn) { R_ = { name: 'home' }; if (location.hash !== '#/') history.replaceState(null, '', '#/'); }
    if (ctx.tn && R_.name !== 'home') { DB.cur = ctx.tn.id; if (ctx.cat) DB.curCat = ctx.cat.id; }
    chrome();
    A.after = [];
    let out;
    try {
      const v = { home: vHome, yeni: vWizard, arsiv: vArsiv, kurallar: toolView('kurallar'), yardim: toolView('yardim'), lisans: toolView('lisans'), t: vTournament, takim: toolView('takim'), sorgu: toolView('sorgu'), kayit: toolView('kayit'), kart: toolView('kart') }[R_.name];
      out = v(ctx);
    } catch (e) { console.error(e); out = `<div class="note err">Sayfa çizilemedi: ${esc(e.message)}</div>`; }
    const app = $('#app'); app.innerHTML = out; A.bind(app);
    if (A.ro() && R_.name === 't') $$('[data-act]', app).forEach(el => { if (!SAFE_RO.has(el.dataset.act)) el.disabled = true; });
    { const tm = R_.name === 'takim' && R_.team && DB.teams && DB.teams[R_.team]; if (tm && tm.status === 'arsiv') $$('[data-act]', app).forEach(el => { if (!SAFE_TM.has(el.dataset.act)) el.disabled = true; }); }
    const fns = A.after.slice(); A.after = []; fns.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  };
  function toolView(name) { return (ctx) => (A.views[name] ? A.views[name](ctx) : '<div class="note err">Modül yüklenemedi.</div>'); }
  window.addEventListener('hashchange', () => { A.render(); window.scrollTo(0, 0); });

  /* ------------------------------------------------------------- yardımcılar */
  const today = () => new Date().toISOString().slice(0, 10);
  /** Yedek dosya adı: <turnuva adı>_yedek_<yıl-ay-gün>_<saat-dakika> (yerel saat; dosya adında ':' olmaz). */
  const backupName = (nm) => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${nm}_yedek_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}.json`; };
  const yearOf = (d) => R.seasonYear(d);   // yaş hesabı yılı: sezon bitiş yılı (TSF yönerge eki)
  const sorted = () => Object.values(DB.tournaments).sort((a, b) => (b.info.date || '').localeCompare(a.info.date || '') || b.created - a.created);
  const catLine = (c) => { const tr = M.totalRounds(c); return `<span class="chip" title="${esc(c.name)}"><b>${esc(c.short || c.name)}</b> ${c.players.length}${tr ? ' · ' + tr + ' tur' : ''}${c.started ? ' · ' + M.completedRounds(c) + '/' + tr : ''}</span>`; };
  /* v54: simge düğmeleri — metin yerine simge, üzerine gelince/odaklanınca açıklama (data-tip) */
  const ICO = {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
    move: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 11v5M9.5 13.5L12 11l2.5 2.5"/>',
    undo: '<path d="M3 7v6h6"/><path d="M3 13a9 9 0 103-6.7L3 9"/>',
    wd: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M17 8l5 5M22 8l-5 5"/>',
    del: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    ok: '<path d="M20 6L9 17l-5-5"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    arch: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 001 1h12a1 1 0 001-1V8M10 12h4"/>'
  };
  A.ico = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[n] || ''}</svg>`;
  A.ib = (act, id, icon, tip, cls, extra) => `<button class="b sm ib ${cls || 'sec'}" data-act="${act}"${id != null ? ` data-a="${id}"` : ''} data-tip="${esc(tip)}" aria-label="${esc(tip)}" ${extra || ''}>${A.ico(icon)}</button>`;
  A.stIco = (icon, tip, cls) => `<span class="sti ${cls || ''}" data-tip="${esc(tip)}" role="img" aria-label="${esc(tip)}" tabindex="0">${A.ico(icon)}</span>`;
  const statusPill = (tn) => ({ aktif: A.stIco('ok', 'Aktif'), tamamlandi: A.stIco('ok', 'Tamamlandı', 'warn'), arsiv: A.stIco('arch', 'Arşiv', 'gray') }[tn.status]);
  const progress = (tn) => { let d = 0, t = 0; tn.cats.forEach(c => { const tr = M.totalRounds(c); if (tr) { t += tr; d += Math.min(M.completedRounds(c), tr); } }); return t ? Math.round(d * 100 / t) : 0; };

  /* ============================================================= DASHBOARD */
  /* Ana sayfa / Takım sayfası ortak: durum kartları (Devam eden / Tamamlanan / Arşiv), seçilen duruma göre son 10 kayıt + "Tümü" */
  const STF = { t: { f: 'aktif', all: false }, tm: { f: 'aktif', all: false } };
  A.stState = STF;
  const ST_TTL = { aktif: 'Devam eden turnuvalar', tamamlandi: 'Tamamlanan turnuvalar', arsiv: 'Arşivdeki turnuvalar' };
  A.statCards = (scope, c) => `<div class="stats stf" role="group" aria-label="Turnuva durumu">${[['aktif', 'Devam eden'], ['tamamlandi', 'Tamamlanan'], ['arsiv', 'Arşiv']].map(([k, l]) => `<button type="button" class="stcard ${STF[scope].f === k ? 'on' : ''}" data-act="stF" data-a="${scope}|${k}" aria-pressed="${STF[scope].f === k}"><b>${c[k]}</b><small>${l}</small></button>`).join('')}</div>`;
  A.stTitle = (scope) => ST_TTL[STF[scope].f];
  A.moreBtn = (scope, total) => total > 10 ? `<div style="text-align:center;margin:8px 0"><button class="b sec" data-act="stAll" data-a="${scope}">${STF[scope].all ? 'Yalnız son 10’u göster' : 'Tümü (' + total + ')'}</button></div>` : '';
  ACT.stF = (el) => { const [sc, f] = el.dataset.a.split('|'); STF[sc].f = f; STF[sc].all = false; A.render(); };
  ACT.stAll = (el) => { const sc = el.dataset.a; STF[sc].all = !STF[sc].all; A.render(); };
  const stStamp = (tn) => (tn.status === 'arsiv' ? tn.archivedAt : tn.status === 'tamamlandi' ? tn.completedAt : 0) || tn.updated || tn.created || 0;
  function vHome() {
    const all = Object.values(DB.tournaments), cnt = { aktif: 0, tamamlandi: 0, arsiv: 0 }; all.forEach(t => { cnt[t.status] = (cnt[t.status] || 0) + 1; });
    const F = STF.t.f, lst = F === 'aktif' ? sorted().filter(t => t.status === 'aktif') : all.filter(t => t.status === F).sort((a, b) => stStamp(b) - stStamp(a));
    const need = all.length && (!DB.lastBackup || Date.now() - DB.lastBackup > 864e5) && DB.dirty;
    const piece = (id) => `<svg class="pc"><use href="#${id}"/></svg>`;
    let h = `<section class="hero"><div class="heroin" style="position:relative">${window.esleApp ? '<button class="b sm sec" data-act="exitApp" style="position:absolute;top:10px;right:10px" title="Anlık yedek alıp programı kapatır">⏻ Çıkış</button>' : ''}<div class="pieces" aria-hidden="true">${['p-king', 'p-queen', 'p-rook', 'p-bishop', 'p-knight', 'p-pawn'].map(piece).join('')}</div>
      <h1>Eşlendir</h1><p>Satranç turnuvaları için İsviçre ve Berger eşlendirme, kayıt kontrol, yaka ve masa kartları.</p>
      <div class="row tight"><a class="b big" href="#/yeni">♟ Yeni turnuva</a><button class="b sec big" data-act="impBackup">Yedekten yükle</button><button class="b sec big" data-act="impSM" title="Swiss-Manager .TUNx dosyasını (birden çok seçilebilir, tek turnuvada birleşir) al">SM dosyası al (.TUNx)</button></div></div></section>
      <p class="muted ver" style="text-align:right;margin:4px 2px 0;font-size:12px">Sürüm v${A.VERSION.no}${A.VERSION.label ? ' ' + A.VERSION.label : ''} • ${A.VERSION.date} ${A.PLAY ? '' : '<button class="b sm sec" data-act="chkUpd" style="margin-left:6px">Güncellemeyi denetle</button>'}</p>
      ${A.statCards('t', cnt)}`;
    if (need) h += `<div class="note bn"><span>${DB.lastBackup ? 'Son yedek: ' + A.ago(DB.lastBackup) + ' ve sonrasında değişiklik yapıldı.' : 'Henüz yedek almadınız.'} Tarayıcı verisi silinirse turnuvalar kaybolur.</span><button class="b sm" data-act="backup">Yedek al</button></div>`;
    if (wizHasData() && (W.raw.length || W.manual.length || W.step > 1)) h += `<div class="note info bn"><span><b>Yarım kalan turnuva:</b> “${esc(W.info.name || 'adsız')}” (${W.raw.length + W.manual.length} sporcu, ${W.step}. adım)</span><span class="row tight"><a class="b sm" href="#/yeni">Devam et</a>${A.ib('wiDrop', null, 'del', 'Yarım kalan turnuvayı sil', 'red')}</span></div>`;
    h += `${A.PLAY ? '' : ((A.lic && A.lic.status().state === 'trial') ? `<div class="note info" style="margin:8px 0">Ücretsiz sürüm: her kategoride ilk <b>3 tur</b>. Bütün turlarıyla denemek için <a href="${A.licTrialMail ? A.licTrialMail() : '#/lisans'}"><b>1 hafta ücretsiz deneme lisansı isteyin</b></a> · <a href="#/lisans">Lisans ve cihaz kodu</a></div>` : '<p class="muted" style="margin:6px 2px;font-size:12px;text-align:right"><a href="#/lisans">Lisans ve cihaz kodu</a></p>')}<h2>${ST_TTL[F]} <small class="muted">${lst.length}</small></h2>`;
    if (!lst.length) h += `<div class="empty board"><div><h3>${all.length ? (F === 'aktif' ? 'Devam eden turnuva yok' : F === 'tamamlandi' ? 'Tamamlanan turnuva yok' : 'Arşivde turnuva yok') : 'İlk turnuvanı oluştur'}</h3><p class="muted">${all.length ? 'Yukarıdaki kartlardan başka bir durumu seçebilirsiniz.' : 'Sporcu kayıt Excel’ini yükleyin; kategoriler ve sporcular otomatik oluşur.'}</p>${F === 'aktif' || !all.length ? '<a class="b big" href="#/yeni">Turnuva oluştur</a>' : ''}</div></div>`;
    M.pickRecent(lst, STF.t.all, 10).forEach(tn => {
      h += `<div class="card tcard"><div class="tc-top"><div><h3 style="margin:0"><a href="#/t/${tn.id}">${esc(tn.info.name)}</a> ${statusPill(tn)}</h3>
        <div class="muted">${esc(fmtDate(tn.info.date))}${tn.info.place ? ' · ' + esc(tn.info.place) : ''} · ${M.countPlayers(tn)} sporcu</div></div>
        <div class="row tight"><a class="b" href="#/t/${tn.id}">Aç</a>${tn.status === 'arsiv' ? `<button class="b sec" data-act="setSt" data-a="${tn.id}|aktif">Arşivden çıkar</button>` : ''}<button class="b sec" data-act="tnMenu" data-a="${tn.id}" aria-label="Diğer işlemler">⋯</button></div></div>
        <div class="chips">${tn.cats.map(catLine).join('') || '<span class="muted">Kategori yok</span>'}</div>
        <div class="bar" title="İlerleme %${progress(tn)}"><i style="width:${progress(tn)}%"></i></div></div>`;
    });
    h += A.moreBtn('t', lst.length);
    h += vData();
    return h;
  }
  ACT.tnMenu = (el) => {
    const tn = DB.tournaments[el.dataset.a]; if (!tn) return;
    A.dialog(`<h3>${esc(tn.info.name)}</h3><div class="stack">
      <button class="b sec" data-act="dupT" data-a="${tn.id}">Kopyala (yalnız sporcular/ayarlar)</button>
      ${tn.status !== 'tamamlandi' ? `<button class="b sec" data-act="setSt" data-a="${tn.id}|tamamlandi">Tamamlandı olarak işaretle</button>` : `<button class="b sec" data-act="setSt" data-a="${tn.id}|aktif">Devam ediyor olarak işaretle</button>`}
      ${tn.status === 'arsiv' ? `<button class="b sec" data-act="setSt" data-a="${tn.id}|aktif">Arşivden çıkar</button>` : `<button class="b sec" data-act="setSt" data-a="${tn.id}|arsiv">Arşive taşı</button>`}
      <button class="b sec" data-act="backup" data-a="${tn.id}">Yedek indir (JSON)</button>
      <button class="b red" data-act="delT" data-a="${tn.id}">Sil…</button><button class="b sec" data-close>Kapat</button></div>`, d => A.bind(d));
  };
  ACT.setSt = async (el) => {
    let [id, st] = el.dataset.a.split('|'); const tn = DB.tournaments[id];
    if (st === 'arsiv' && !(await A.ask(`“${tn.info.name}” arşive taşınsın mı? Arşivdeki turnuva salt okunur olur; istediğiniz zaman geri çıkarabilirsiniz.`, { ok: 'Arşive taşı' }))) return;
    const fromArch = tn.status === 'arsiv';
    if (st === 'aktif' && fromArch && M.allDone(tn)) st = 'tamamlandi';   // arşivden çıkan, bitmiş turnuva Tamamlanan listesine döner
    M.setStatus(tn, st); A.save(); $('#dlg').open && $('#dlg').close(); A.toast(st === 'arsiv' ? 'Arşive taşındı' : fromArch ? 'Arşivden çıkarıldı' : st === 'aktif' ? 'Devam eden turnuvalara alındı' : 'Tamamlanan turnuvalara taşındı'); A.render();
  };
  ACT.unarchive = () => { const { tn } = A.ctx(); M.setStatus(tn, M.allDone(tn) ? 'tamamlandi' : 'aktif'); A.save(); A.toast('Arşivden çıkarıldı'); A.render(); };
  ACT.dupT = (el) => {
    const s = M.clone(DB.tournaments[el.dataset.a]); const tn = M.newTournament(s.info); tn.info.name += ' (kopya)'; tn.assets = {};
    tn.cats = s.cats.map(c => { const n = M.newCategory(c.name, c); n.settings = c.settings; n.settings.roundsManual = c.settings.roundsManual; n.schedule = c.schedule; M.addPlayers(n, c.players.map(p => { const q = M.newPlayer(Object.assign({}, p, { id: undefined })); q.kisiId = p.kisiId; return q; })); return n; });
    DB.tournaments[tn.id] = tn; A.save(); $('#dlg').open && $('#dlg').close(); A.toast('Kopya oluşturuldu (sonuçlar ve eşlendirmeler alınmadı)'); A.go('t/' + tn.id);
  };
  ACT.delT = async (el) => {
    const tn = DB.tournaments[el.dataset.a]; if (!tn) return;
    $('#dlg').open && $('#dlg').close();
    if (!(await A.ask(`“${tn.info.name}” turnuvası (${M.countPlayers(tn)} sporcu) silinecek.\nSilmeden önce JSON yedek indirmeniz önerilir.`, { title: 'Turnuvayı sil', ok: 'Devam', danger: true }))) return;
    if (!(await A.ask('Bu işlem GERİ ALINAMAZ. Turnuva ve görselleri kalıcı olarak silinsin mi?', { title: 'Son onay', ok: 'Evet, kalıcı sil', danger: true }))) return;
    await A.snap('silme-öncesi'); S.delTournamentImages(tn.id);
    delete DB.tournaments[tn.id]; if (DB.cur === tn.id) { DB.cur = null; DB.curCat = null; }
    A.save(); A.toast('Turnuva silindi (son anlık yedek bu tarayıcıda saklandı)'); if (R_.name === 't') A.go(''); else A.render();
  };

  /* ---------- Veri / yedek bölümü */
  function vData() {
    const F = S.F;
    return `<h2>Veri güvenliği</h2><div class="card noprint">
      <p style="margin-top:0">Son yedek: <b>${esc(A.ago(DB.lastBackup))}</b> ${DB.dirty && DB.lastBackup ? '<span class="pill warn">sonra değişiklik var</span>' : ''}</p>
      <div class="row tight"><button class="b" data-act="backup">Yedek al (JSON)</button><button class="b sec" data-act="impBackup">Yedekten yükle</button><button class="b sec" data-act="snaps">Anlık yedekler</button></div>
      <p class="muted" style="margin:10px 0 0">Veriler bu tarayıcıda saklanır. Yedek alırken TC kimlik ve telefon bilgileri <b>varsayılan olarak eklenir</b> (kişisel veridir; dosyayı güvenli saklayın, dilerseniz işareti kaldırabilirsiniz). Tarayıcı verisi temizlenirse kayıtlar silinir; düzenli yedek alın.</p>
      ${!F.supported ? '<div class="note">Bu tarayıcı otomatik dosyaya yazmayı desteklemiyor (Chrome/Edge masaüstü gerekir).</div>' :
        `<h3 style="margin-top:14px">Otomatik JSON dosyası</h3><p class="muted" style="margin:0 0 8px">Seçtiğiniz dosyaya her değişiklikte yazılır (TC/telefon yazılmaz). OneDrive klasörüne koyarsanız yedekli olur.</p>
        <div class="row tight">${F.state === 'bagli' ? `<span class="pill">Bağlı: ${esc(F.handle.name)}</span><button class="b sm sec" data-act="saveNow">Şimdi kaydet</button><button class="b sm sec" data-act="unlinkDb">Bağlantıyı kes</button>` :
          F.state === 'izin' ? `<span class="pill warn">${esc(F.handle.name)} – izin gerekli</span><button class="b sm" data-act="reDb">Etkinleştir</button><button class="b sm sec" data-act="unlinkDb">Kaldır</button>` :
          `<button class="b sec" data-act="newDb">Yeni dosya oluştur</button><button class="b sec" data-act="openDb">Mevcut dosyayı aç</button>`}${F.state === 'hata' ? '<span class="pill err">yazma hatası</span>' : ''}</div>
        ${F.state === 'bagli' && F.last ? `<p class="muted" style="margin:6px 0 0">Son yazma: ${F.last.toLocaleTimeString('tr-TR')}</p>` : ''}`}</div>`;
  }
  /* Yedek dosyasının nereye kaydedildiğini cihaza göre açıklar */
  A.saveWhere = () => {
    const ua = navigator.userAgent || '', ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), and = /Android/i.test(ua);
    if (A.native) return 'Açılan paylaşma menüsünde seçtiğiniz yere kaydedilir (ör. “Dosyalar / İndirilenler”, Drive). Menüyü kapattıysanız yedek alınmamış olur; yeniden deneyin.';
    if (ios) return 'iPhone/iPad: dosya “Dosyalar” uygulamasında, “İndirilenler” klasörüne (iCloud Drive veya Bu iPhone) kaydedilir. Paylaşma ekranı açılırsa “Dosyalara Kaydet” ile klasörü siz seçersiniz.';
    if (and) return 'Telefon/tablet: “İndirilenler” (Download) klasörüne kaydedildi; Dosyalar uygulamasından açabilirsiniz.';
    return 'Tarayıcınızın indirme klasörüne (genellikle “İndirilenler”) kaydedildi. Tarayıcı her seferinde yer soruyorsa seçtiğiniz klasördedir.';
  };
  /** Yedek dosyasını üretip indirir. tids: yedeklenecek turnuva kimlikleri (null = hepsi). */
  async function runBackup(tids, pii, img) {
    const b = M.exportBundle(DB, { includePII: pii, tids });
    if (img) {
      b.assets = {};
      for (const id of Object.keys(b.tournaments)) { b.assets[id] = {}; for (const slot of ['header', 'yHeader', 'footer', 'logoL', 'logoR', 'cardBg']) { const bl = await S.getBlob(id, slot); if (bl) b.assets[id][slot] = await S.toDataURL(bl); } }
    }
    const names = Object.keys(b.tournaments).map(id => b.tournaments[id].info.name);
    const nm = names.length === 1 ? A.safeName(names[0]) : (tids && tids.length ? `${names.length}-turnuva` : 'Tum-turnuvalar');
    const fname = backupName(nm);
    A.download(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }), fname);
    const actAll = Object.values(DB.tournaments).filter(t => t.status === 'aktif').every(t => b.tournaments[t.id]);
    if (!tids || actAll) { DB.lastBackup = Date.now(); DB.dirty = false; A.save({ clean: true }); }
    return { fname, pii, n: names.length };
  }
  const backupDone = (r) => A.dialog(`<h3>Yedek hazır</h3><p style="margin-top:0"><b>${esc(r.fname)}</b> <span class="muted">(${r.n} turnuva)</span></p>
    <p><b>Nerede:</b> ${esc(A.saveWhere())}</p>
    ${r.pii ? '<div class="note"><b>Bu dosyada TC kimlik ve telefon bilgileri var.</b> Kişisel veridir; güvenli saklayın, başkalarıyla paylaşmayın.</div>' : '<p class="muted">Bu yedekte TC kimlik ve telefon bilgileri yok.</p>'}
    <div class="row tight" style="margin-top:12px"><button class="b" data-close>Tamam</button></div>`);
  /** Turnuva ekranındaki tek tık tam yedek: yalnız bu turnuva, TC/telefon ve kart görselleri dahil. */
  ACT.backupFull = async () => {
    const { tn } = A.ctx(); if (!tn) return;
    try { const r = await runBackup([tn.id], true, true); A.render(); backupDone(r); } catch (e) { A.fail(e); }
  };
  ACT.backup = (el) => {
    const tid = el && el.dataset && el.dataset.a || null;
    $('#dlg').open && $('#dlg').close();
    const acts = tid ? [] : Object.values(DB.tournaments).filter(t => t.status === 'aktif').sort((a, b) => (b.created || 0) - (a.created || 0));
    if (!tid && !acts.length) return A.toast('Yedeklenecek aktif turnuva yok. Arşivdekiler için turnuvanın kendi sayfasındaki yedek düğmesini kullanın.', 5000);
    const list = tid ? '' : `<p class="muted" style="margin:0 0 6px">Yedeklenecek aktif turnuvalar${acts.length > 1 ? ' (istediklerinizi işaretleyin)' : ''}:</p>
      ${acts.length > 1 ? '<label class="chk"><input type="checkbox" id="bk_all" checked> <b>Tümü</b></label>' : ''}
      <div class="stack" style="margin:4px 0 8px">${acts.map(t => `<label class="chk"><input type="checkbox" class="bk_t" value="${esc(t.id)}" checked> ${esc(t.info.name)} <span class="muted">· ${M.countPlayers(t)} sporcu</span></label>`).join('')}</div>`;
    A.dialog(`<h3>${tid ? 'Turnuva yedeği' : 'Yedek indir'} (JSON)</h3>${list}
      <label class="chk"><input type="checkbox" id="bk_pii" checked> TC kimlik ve telefon bilgilerini de ekle <span class="muted">(yedekten dönünce bu bilgiler gerekir)</span></label>
      <div class="note"><b>Kişisel veri uyarısı (KVKK):</b> TC kimlik numarası ve telefon kişisel veridir. Bu bilgileri içeren yedek dosyasını yalnızca güvenli bir yerde saklayın; e-posta, mesajlaşma uygulamaları veya ortak klasörlerle paylaşmayın, işi bitince silin.</div>
      <label class="chk"><input type="checkbox" id="bk_img"> Kart görsellerini de ekle (dosya büyür)</label>
      <div class="row tight" style="margin-top:12px"><button class="b" id="bk_ok">İndir</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      const all = $('#bk_all', d), ts = [...d.querySelectorAll('.bk_t')];
      if (all) { all.onchange = () => ts.forEach(c => { c.checked = all.checked; }); ts.forEach(c => { c.onchange = () => { all.checked = ts.every(x => x.checked); }; }); }
      $('#bk_ok', d).onclick = async () => {
        try {
          const tids = tid ? [tid] : ts.filter(c => c.checked).map(c => c.value);
          if (!tids.length) return A.toast('En az bir turnuva seçin.');
          const r = await runBackup(tids, $('#bk_pii', d).checked, $('#bk_img', d).checked);
          d.close(); A.render(); backupDone(r);
        } catch (e) { A.fail(e); }
      };
    });
  };
  ACT.impBackup = () => A.pickFile('.json,application/json', async (f) => {
    if (f.size > S.MAX_JSON) return A.toast('Dosya çok büyük (en fazla 20 MB).');
    let raw, inc;
    try { raw = JSON.parse(await f.text()); inc = M.migrate(raw); } catch (e) { return A.toast('Yedek yüklenemedi: ' + (e instanceof SyntaxError ? 'geçerli bir JSON dosyası değil' : e.message), 6000); }
    const nTr = Object.keys(inc.tournaments).length, nTm = Object.keys(inc.teams || {}).length, n = nTr + nTm;
    if (!n) return A.toast('Yedekte turnuva bulunamadı.');
    A.dialog(`<h3>Yedekten yükle</h3><p><b>${n}</b> turnuva bulundu${nTm ? ` (${nTm} takım turnuvası kategorisi)` : ''}: ${Object.values(inc.tournaments).concat(Object.values(inc.teams || {})).slice(0, 6).map(t => esc(t.info.mainName || t.info.name)).join(', ')}${n > 6 ? '…' : ''}</p>
      <label class="chk"><input type="radio" name="im" value="merge" checked> Birleştir (mevcut turnuvalar korunur)</label>
      <label class="chk"><input type="radio" name="im" value="replace"> Değiştir (mevcut tüm turnuvaların yerine geçer)</label>
      <p class="muted">İşlemden önce otomatik anlık yedek alınır.</p>
      <div class="row tight"><button class="b" id="im_ok">Yükle</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#im_ok', d).onclick = async () => {
        const mode = $('input[name=im]:checked', d).value;
        if (mode === 'replace' && !(await A.ask('Mevcut tüm turnuvalar silinip yedektekiler yüklensin mi?', { ok: 'Değiştir', danger: true }))) return;
        await A.snap('içe-aktarma-öncesi');
        const idMap = {};
        if (mode === 'replace') { S.restorePII(inc, DB); inc.prefs = DB.prefs; inc.lastBackup = DB.lastBackup; Object.keys(inc.tournaments).forEach(k => { idMap[k] = k; }); DB = inc; }
        else for (const t of Object.values(inc.tournaments)) { const o = t.id; if (DB.tournaments[o]) t.id = M.uid(); idMap[o] = t.id; DB.tournaments[t.id] = t; }
        if (mode !== 'replace') { if (!DB.teams) DB.teams = {}; for (const t of Object.values(inc.teams || {})) { if (DB.teams[t.id]) t.id = M.uid(); DB.teams[t.id] = t; } }
        if (raw.assets && typeof raw.assets === 'object') for (const [oid, slots] of Object.entries(raw.assets)) {
          if (!idMap[oid] || !slots || typeof slots !== 'object') continue;
          const tn = DB.tournaments[idMap[oid]];
          for (const [slot, url] of Object.entries(slots)) { if (!['header', 'yHeader', 'footer', 'logoL', 'logoR', 'cardBg'].includes(slot)) continue; try { await S.putImage(tn.id, slot, await S.fromDataURL(url)); tn.assets[slot] = true; } catch (e) { /* geçersiz görsel atlanır */ } }
        }
        DB.cur = null; DB.curCat = null; A.save(); d.close(); A.toast(n + ' turnuva yüklendi'); A.go('');
      };
    });
  });
  /** Seçilen .TUNx dosyalarını okur (her biri bir kategori olur). Okunamayanlar atlanır ve ad + nedenle bildirilir. */
  async function readTunx(files) {
    const ok = [], bad = [];
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) { bad.push(f.name + ' (dosya çok büyük)'); continue; }
      try { const px = TunX.parse(new Uint8Array(await f.arrayBuffer())); ok.push({ f, px, r: TunX.toCategory(M, px) }); } catch (e) { bad.push(f.name + ' (' + e.message + ')'); }
    }
    return { ok, bad };
  }
  /** Okunan dosyaların kategorilerini turnuvaya ekler: ad çakışırsa (2), (3)… eklenir; aynı kişi (TC ya da ad+soyad+doğum) birden çok dosyada varsa tek kişi sayılır (“+N kategori”). */
  function addTunxCats(tn, list) {
    const key = (p) => (p.tc ? 'tc:' + p.tc : 'n:' + [p.surname, p.firstname, p.birthDate || p.birthYear || ''].join('|').toLocaleLowerCase('tr'));
    const known = new Map(); tn.cats.forEach(c => c.players.forEach(p => { if (!known.has(key(p))) known.set(key(p), p.kisiId); }));
    const added = [];
    for (const { r } of list) {
      const c = r.cat; c.name = M.uniqueName(tn, c.name); c.short = M.shortOf(c.name);
      c.players.forEach(p => { const k = key(p); if (known.has(k)) p.kisiId = known.get(k); else known.set(k, p.kisiId); });
      tn.cats.push(c); added.push(c);
    }
    return added;
  }
  const tunxRows = (list) => `<table><tr><th>Dosya</th><th>Kategori</th><th class="n">Sporcu</th><th class="n">Tur</th></tr>${list.map(({ f, px, r }) => { const played = r.cat.rounds.filter(x => x.pairings.length && x.pairings.every(p => p.result)).length; return `<tr><td>${esc(f.name)}</td><td>${esc(r.cat.name)}</td><td class="n">${px.players.length}</td><td class="n">${px.rounds.length}${px.rounds.length ? ` <span class="muted">(${played} tam)</span>` : ''}</td></tr>`; }).join('')}</table>`;
  /** Swiss-Manager (.TUNx) dosya(lar)ını yeni TEK turnuva olarak içe aktarır: her dosya turnuvanın bir kategorisi olur (sporcular, eşleşmeler, sonuçlar). */
  ACT.impSM = () => A.pickFiles('.tunx,.TUNx', async (files) => {
    const { ok, bad } = await readTunx(files);
    if (!ok.length) return A.toast('SM dosyası okunamadı: ' + (bad.join('; ') || 'dosya yok'), 7000);
    const first = ok[0];
    A.dialog(`<h3>Swiss-Manager dosyaları</h3>
      <label>Turnuva adı</label><input id="sm_name" maxlength="120" value="${esc(first.px.meta.name || first.f.name.replace(/\.tunx$/i, ''))}">
      <p class="muted">${ok.length} dosya tek turnuvada birleştirilir; her dosya ayrı bir kategori olur.${first.px.meta.tempo ? ' Tempo: ' + esc(first.px.meta.tempo) + '.' : ''} Yeni bir turnuva olarak eklenir; mevcut turnuvalarınıza dokunulmaz.</p>
      ${tunxRows(ok)}${bad.length ? `<div class="note warn">Okunamayan dosyalar atlanacak: ${esc(bad.join('; '))}</div>` : ''}
      <div class="row tight" style="margin-top:12px"><button class="b" id="sm_ok">İçe aktar</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      $('#sm_ok', d).onclick = async () => {
        await A.snap('sm-ice-aktarma-oncesi');
        const tn = M.newTournament(Object.assign({}, first.r.info, { name: ($('#sm_name', d).value || '').trim() || first.px.meta.name || first.f.name.replace(/\.tunx$/i, '') }));
        const cats = addTunxCats(tn, ok);
        DB.tournaments[tn.id] = tn; DB.cur = tn.id; DB.curCat = cats[0].id; A.save(); d.close();
        A.toast(ok.length > 1 ? `SM turnuvası içe aktarıldı (${ok.length} kategori)` : 'SM turnuvası içe aktarıldı'); A.go(A.tnPath(tn, cats[0].id, 'rounds'));
      };
    });
  });
  ACT.snaps = async () => {
    const l = await S.listSnaps();
    A.dialog(`<h3>Anlık yedekler</h3><p class="muted">Önemli işlemlerden önce bu tarayıcıda otomatik alınır (son 5). Tarayıcı verisi silinirse bunlar da silinir.</p>
      ${l.length ? `<table><tr><th>Zaman</th><th>Neden</th><th class="n">KB</th><th></th></tr>${l.map(x => `<tr><td>${esc(new Date(x.at).toLocaleString('tr-TR'))}</td><td>${esc(x.reason)}</td><td class="n">${Math.round(x.size / 1024)}</td><td>${A.ib('restoreSnap', x.id, 'undo', 'Bu yedeğe geri yükle')}</td></tr>`).join('')}</table>` : '<div class="note">Henüz anlık yedek yok.</div>'}
      <div class="row tight" style="margin-top:10px"><button class="b sec" data-close>Kapat</button></div>`, d => A.bind(d));
  };
  ACT.restoreSnap = async (el) => {
    if (!(await A.ask('Bu anlık yedek yüklensin mi? Mevcut veriler bunun yerine geçer (önce yeni bir anlık yedek alınır).', { ok: 'Geri yükle', danger: true }))) return;
    const d = await S.getSnap(+el.dataset.a); if (!d) return A.toast('Yedek okunamadı');
    await A.snap('geri-yükleme-öncesi'); DB = M.migrate(d); A.save(); $('#dlg').open && $('#dlg').close(); A.toast('Anlık yedek yüklendi'); A.go('');
  };
  const fsCb = { cur: () => DB, set: (d) => { S.restorePII(d, DB); DB = d; S.save(DB); A.toast('Veritabanı dosyasından yüklendi'); } };
  ACT.newDb = async () => { try { await S.fsBind(await window.showSaveFilePicker({ ...S.pickOpts, suggestedName: 'eslestirme-veritabani.json' })); await S.fsWrite(DB); A.render(); A.toast('Dosya bağlandı'); } catch (e) { if (e.name !== 'AbortError') A.fail(e); } };
  ACT.openDb = async () => {
    try {
      const [h] = await window.showOpenFilePicker(S.pickOpts); await h.requestPermission({ mode: 'readwrite' }); await S.fsBind(h); const d = await S.fsRead();
      if (d && !(await A.ask('Dosyadaki turnuvalar yüklensin mi? (Bu tarayıcıdaki mevcut kayıtların yerine geçer)', { ok: 'Yükle' }))) { await S.fsUnlink(); return A.render(); }
      if (d) { await A.snap('dosya-yükleme-öncesi'); S.restorePII(d, DB); DB = d; A.save(); } else await S.fsWrite(DB);
      A.render();
    } catch (e) { if (e.name !== 'AbortError') A.fail(e); }
  };
  ACT.reDb = async () => { try { if (await S.F.handle.requestPermission({ mode: 'readwrite' }) === 'granted') { await S.fsSync(fsCb); A.render(); } } catch (e) { A.toast('İzin verilmedi'); } };
  ACT.saveNow = async () => { try { await S.fsWrite(DB); A.render(); A.toast('Dosyaya yazıldı'); } catch (e) { A.toast('Yazılamadı'); } };
  ACT.unlinkDb = async () => { await S.fsUnlink(); A.render(); };

  /* ============================================================= ARŞİV */
  let archF = 'arsiv', archQ = '', archTab = 't';
  function vArsiv() {
    const ind = sorted(), tg = A.tmGroups ? A.tmGroups() : [];
    const cnt = (arr, get) => ({ all: arr.length, aktif: arr.filter(x => get(x) === 'aktif').length, tamamlandi: arr.filter(x => get(x) === 'tamamlandi').length, arsiv: arr.filter(x => get(x) === 'arsiv').length });
    const ci = cnt(ind, t => t.status), ct = cnt(tg, g => g.st), counts = archTab === 'tm' ? ct : ci;
    let l = ind, g2 = tg;
    if (archF !== 'all') { l = l.filter(t => t.status === archF); g2 = g2.filter(g => g.st === archF); }
    if (archQ) { const q = archQ.toLocaleLowerCase('tr'); l = l.filter(t => (t.info.name + ' ' + t.info.place).toLocaleLowerCase('tr').includes(q)); g2 = g2.filter(g => ((g.ms[0].info.mainName || g.ms[0].info.name) + ' ' + (g.ms[0].info.place || '')).toLocaleLowerCase('tr').includes(q)); }
    const stBtn = (st, on, off) => st === 'arsiv' ? `<button class="b sec" data-act="${on[0]}" data-a="${on[1]}|aktif">Arşivden çıkar</button>` : `<button class="b sec" data-act="${off[0]}" data-a="${off[1]}|arsiv">Arşive taşı</button>`;
    const tcard = (g) => { const f = g.ms[0], nm = f.info.mainName || f.info.name;
      return `<div class="card acard"><div class="ac-main"><h3 style="margin:0">${esc(nm)} <span class="pill">takım</span> ${A.tmStatusPill(g.st)}</h3>
        <div class="muted">${esc(fmtDate(f.info.date)) || 'tarih yok'}${f.info.place ? ' · ' + esc(f.info.place) : ''}</div>
        <div class="ac-meta"><span><b>${g.ms.length}</b> kategori</span><span><b>${g.ms.reduce((n, m) => n + m.teams.length, 0)}</b> takım</span><span><b>${g.ms.reduce((n, m) => n + m.teams.reduce((k, x) => k + x.players.length, 0), 0)}</b> sporcu</span></div>
        <div class="chips">${g.ms.map(m => `<span class="pill gray">${esc(m.info.kategori || m.info.name)}</span>`).join('')}</div></div>
        <div class="ac-act"><a class="b" href="#/takim/${g.ms[0].groupId ? 'grup/' + g.key : g.key}">Aç</a><button class="b sec" data-act="tmBackup" data-a="${g.key}">Yedek indir</button>
        ${stBtn(g.st, ['tmSetSt', g.key], ['tmSetSt', g.key])}</div></div>`; };
    const icard = (tn) => `<div class="card acard"><div class="ac-main"><h3 style="margin:0">${esc(tn.info.name)} ${statusPill(tn)}</h3>
        <div class="muted">${esc(fmtDate(tn.info.date)) || 'tarih yok'}${tn.info.place ? ' · ' + esc(tn.info.place) : ''}</div>
        <div class="ac-meta"><span><b>${tn.cats.length}</b> kategori</span><span><b>${M.countPlayers(tn)}</b> sporcu</span></div>
        <div class="chips">${tn.cats.map(catLine).join('')}</div></div>
        <div class="ac-act"><a class="b" href="#/t/${tn.id}">Aç</a><button class="b sec" data-act="backup" data-a="${tn.id}">Yedek indir</button>
        ${stBtn(tn.status, ['setSt', tn.id], ['setSt', tn.id])}<button class="b red" data-act="delT" data-a="${tn.id}">Sil</button></div></div>`;
    const chip = (k, lb) => `<button class="b sm ${archF === k ? '' : 'sec'}" data-act="archF" data-a="${k}">${lb} (${counts[k]})</button>`;
    const tab = (k, lb, n) => `<button class="b ${archTab === k ? '' : 'sec'}" data-act="archTab" data-a="${k}" role="tab" aria-selected="${archTab === k}">${lb} (${n})</button>`;
    const items = archTab === 'tm' ? g2.map(tcard) : l.map(icard);
    return `<h2>Tüm turnuvalar</h2><div class="card noprint"><div class="row tight" role="tablist" style="margin-bottom:8px">${tab('t', 'Bireysel turnuvalar', ci.all)}${tab('tm', 'Takım turnuvaları', ct.all)}</div>
      <div class="row" style="align-items:center">${chip('all', 'Tümü')}${chip('aktif', 'Devam eden')}${chip('tamamlandi', 'Tamamlanan')}${chip('arsiv', 'Arşiv')}
      <div style="flex:1 1 200px"><input type="search" placeholder="Turnuva ara…" value="${esc(archQ)}" data-act="archQ" aria-label="Turnuva ara"></div></div>
      <p class="muted" style="margin:8px 0 0">Bireysel ve takım turnuvaları ayrı sekmelerde listelenir. Arşivdeki turnuvaları “Arşivden çıkar” ile geri alabilirsiniz.</p></div>
      ${items.length ? items.join('') : `<div class="empty board"><div><h3>${archQ || archF !== 'all' ? 'Sonuç bulunamadı' : 'Henüz turnuva yok'}</h3><p class="muted">Durum düğmelerinden başka bir listeyi seçebilirsiniz.</p></div></div>`}`;
  }
  ACT.archF = (el) => { archF = el.dataset.a; A.render(); };
  ACT.archTab = (el) => { archTab = el.dataset.a; A.render(); };
  ACT.archQ = (el) => { archQ = el.value.trim(); A.render(); const i = $('input[type=search]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };

  /* Akış şeridi: turnuva kurulumundan çapraz tabloya adım adım */
  const FLOW = ['Turnuva bilgisi', 'Sporcular', 'Kategoriler', 'Özet / oluştur', 'Tur ve zaman bilgileri', 'Kategori / tur başlat', 'Eşlendirme ve sonuç', 'Sıralama', 'Çapraz tablo'];
  A.flowBar = (cur, href) => `<ol class="flow noprint" aria-label="Akış">${FLOW.map((l, i) => `<li class="${i + 1 === cur ? 'on' : i + 1 < cur ? 'done' : ''}">${href && href(i + 1) ? `<a href="${href(i + 1)}" ${i + 1 === cur ? 'aria-current="step"' : ''}>${l}</a>` : l}</li>`).join('')}</ol>`;
  /* ============================================================= SİHİRBAZ */
  let W = null;
  function wizReset() {
    const d = today();
    W = { step: 1, files: [], info: { name: '', date: d, dateEnd: '', place: '', arbiter: '', tempo: '35+30', refYear: yearOf(d) }, refManual: false, raw: [], manual: [],
      ageGroups: [], copy: false, stay: new Set(), names: {}, off: new Set(), merges: [], extra: [], lastCat: '', yon: null, yonRes: null, yonFile: '', yonCats: [] };
  }
  const wizPlayers = () => W.raw.concat(W.manual);
  /* Sihirbaz kategorileri: yönerge kategorileri (her biri ayrı: doğum aralığı + cinsiyet) + dosyası “ayrı kategori” seçilen Excel’ler + Gr / yaş grubuna göre dağıtılanlar. */
  function wizCats() {
    const yc = W.yonCats || [], byKey = new Map(), fixed = [], sep = [], rest = [];
    yc.forEach(c => { const o = { key: c.key, name: c.name, short: M.shortOf(c.name), kind: c.ageMax ? 'age' : 'custom', ageMax: c.ageMax, refYear: W.info.refYear, birthFrom: c.birthFrom, birthTo: c.birthTo, sex: c.sex, yon: true, files: [], players: [] }; byKey.set(c.key, o); fixed.push(o); });
    W.files.forEach(f => {
      const ps = f.players || [], t = f.target || 'gr';
      if (byKey.has(t)) { const c = byKey.get(t); c.players.push(...ps); c.files.push(f.name); }
      else if (t === 'new') sep.push({ key: 'f:' + f.fid, name: f.newName || fileCatName(f.name), short: M.shortOf(f.newName || fileCatName(f.name)), kind: 'custom', ageMax: null, files: [f.name], players: ps.slice() });
      else rest.push(...ps);
    });
    W.manual.forEach(p => { const k = yc.length ? M.placeInCat(p, yc) : null; if (k) byKey.get(k).players.push(p); else rest.push(p); });
    const cz = M.categorize(rest, { refYear: W.info.refYear, ageMaxes: W.ageGroups, copy: W.copy, stay: W.stay });
    let cats = fixed.concat(sep, cz.cats);
    W.merges.forEach((m, i) => {
      const hit = cats.filter(c => m.keys.includes(c.key)); if (hit.length < 2) return;
      const seen = new Set(), ps = []; hit.forEach(c => c.players.forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); ps.push(p); } }));
      const first = cats.indexOf(hit[0]); cats = cats.filter(c => !hit.includes(c)); cats.splice(Math.min(first, cats.length), 0, { key: 'm:' + i, name: m.name, short: M.shortOf(m.name), kind: 'custom', ageMax: null, players: ps });
    });
    W.extra.forEach((n, i) => cats.push({ key: 'x:' + i, name: n, short: M.shortOf(n), kind: 'custom', ageMax: null, players: [] }));
    return { cats, noBirth: cz.noBirth };
  }
  const fileCatName = (n) => String(n || 'Kategori').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim().toLocaleUpperCase('tr').slice(0, 40) || 'KATEGORİ';
  const sexTxt = (x) => (x === 'K' ? 'Kız' : x === 'E' ? 'Erkek' : 'Genel');
  const rangeTxt = (c) => (c.birthFrom || c.birthTo ? `${c.birthFrom ? fmtDate(c.birthFrom) : '…'} – ${c.birthTo ? fmtDate(c.birthTo) : '…'}` : '');
  const ycLabel = (c) => `${c.name}${rangeTxt(c) ? ' · ' + rangeTxt(c) : ''}${c.sex ? ' · ' + sexTxt(c.sex) : ''}`;
  const wName = (c) => (W.names[c.key] != null ? W.names[c.key] : c.name);
  const wizHasData = () => !!(W && (W.raw.length || W.manual.length || W.info.name.trim() || W.files.length));
  ACT.wiDrop = async () => { if (!(await A.ask('Yarım kalan turnuva taslağı (yüklenen Excel, eklenen sporcular, ayarlar) silinsin mi?', { ok: 'Taslağı sil', danger: true }))) return; W = null; A.render(); };
  ACT.wiRestart = async () => { if (!(await A.ask('Sihirbaz baştan başlasın mı? Yüklenen Excel ve eklenen sporcular silinir.', { ok: 'Baştan başla', danger: true }))) return; W = null; A.render(); };
  function vWizard() {
    const resumed = wizHasData() && (W.step > 1 || W.raw.length || W.manual.length);
    if (!W) wizReset();
    const steps = ['Bilgi', 'Sporcular', 'Kategoriler', 'Özet'];
    let h = `<h2>Yeni turnuva</h2>${resumed ? '<div class="note info bn"><span>Yarım kalan turnuva taslağınız devam ediyor.</span><button class="b sm sec" data-act="wiRestart">Baştan başla</button></div>' : ''}${A.flowBar(W.step)}`;
    h += [wiStep1, wiStep2, wiStep3, wiStep4][W.step - 1]();
    return h;
  }
  const wnav = (back, next, nextLabel, disabled) => `<div class="row tight wnav"><button class="b sec" data-act="wiGo" data-a="${back}">${back ? '← Geri' : 'Vazgeç'}</button>${next ? `<button class="b" data-act="wiGo" data-a="${next}" ${disabled ? 'disabled' : ''}>${nextLabel || 'İleri →'}</button>` : ''}</div>`;
  function wiStep1() {
    const f = (k, l, ph, type) => `<div><label>${l}</label><input data-act="wi" data-a="${k}" type="${type || 'text'}" value="${esc(W.info[k] || '')}" ${ph ? `placeholder="${esc(ph)}"` : ''} maxlength="120"></div>`;
    const yr = W.yonRes;
    const yonCard = `<div class="card"><h3>Yönergeden doldur <small class="muted">(isteğe bağlı)</small></h3>
      <p class="muted" style="margin-top:0">Yarışma yönergesi PDF’sini seçin: turnuva adı, tarih, yer, zaman kontrolü, kategoriler, tur sayısı ve tur saatleri otomatik doldurulur. Sporcuları sonra eklersiniz. Doldurulanları aşağıda kontrol edip düzeltebilirsiniz.</p>
      <button class="b sec" data-act="wiYon">📄 Yönerge PDF’si seç</button>
      ${yr ? `<div class="note ${yr.warnings.length ? '' : 'info'}" style="margin-top:10px"><b>${esc(W.yonFile || 'Yönerge')}</b> okundu: ${esc(yr.found.join(', ') || 'bilgi bulunamadı')}.${W.yonCats.length ? `<br>Kategoriler (${W.yonCats.length}): ${esc(W.yonCats.map(ycLabel).join('  |  '))}` : ''}${yr.extra.quota ? `<br>Kontenjan: ${yr.extra.quota} sporcu` : ''}${yr.warnings.length ? `<br>⚠ ${esc(yr.warnings.join(' '))}` : ''}</div>` : ''}</div>`;
    return yonCard + oldCard() + `<div class="card"><div class="row frm dates">${f('name', 'Turnuva adı *', 'Örn. Bahar Kupası Satranç Turnuvası')}${f('date', 'Başlama tarihi', '', 'date')}${f('dateEnd', 'Bitiş tarihi', '', 'date')}</div>
      <div class="row frm" style="margin-top:10px">${f('place', 'Yer', 'Spor salonu, şehir')}${f('arbiter', 'Başhakem')}${f('tempo', 'Zaman kontrolü', '35+30')}
      <div><label>Yaş hesabı yılı</label><input type="number" data-act="wi" data-a="refYear" min="1990" max="2100" value="${W.info.refYear}"><small class="muted">Yaş = bu yıl − doğum yılı</small></div></div><div class="note info">Başlama / bitiş tarihi ve zaman kontrolü, kategorilerin <b>Kategori ve tur başlat</b> sayfasına otomatik taşınır (1. tur 10:00, turlar arası 150 dk).</div></div>${wnav(0, 2, 'İleri →')}`;
  }
  /* Önceki / arşivdeki turnuvadan bilgi ve sporcu listesi al */
  function oldCard() {
    const list = sorted(); if (!list.length) return '';
    const opt = list.map(t => `<option value="${t.id}">${esc(t.info.name)} · ${esc(fmtDate(t.info.date))} · ${M.countPlayers(t)} sporcu${t.status === 'arsiv' ? ' · arşiv' : ''}</option>`).join('');
    return `<div class="card"><h3>Önceki turnuvadan al <small class="muted">(isteğe bağlı)</small></h3>
      <p class="muted" style="margin-top:0">Arşivdeki ya da kayıtlı herhangi bir turnuvanın bilgilerini ve sporcu listesini yeni turnuvaya kopyalar. Sonuçlar, eşlendirmeler ve çekilmeler alınmaz; sporcular yeni turnuvada sıfırdan başlar. Turnuva adı ve tarihi siz girersiniz.</p>
      <div class="row frm"><div style="flex:3 1 260px"><label>Turnuva</label><select id="ot_sel">${opt}</select></div></div>
      <label class="chk"><input type="checkbox" id="ot_info" checked> Turnuva bilgilerini al <span class="muted">(yer, başhakem, zaman kontrolü, organizatör, yaş kategorileri)</span></label>
      <label class="chk"><input type="checkbox" id="ot_pl" checked> Sporcu listesini al <span class="muted">(kişisel bilgiler ve kategori dahil)</span></label>
      <div class="row tight" style="margin-top:8px"><button class="b" data-act="wiFromTn">Al</button></div></div>`;
  }
  ACT.wiFromTn = () => {
    const tn = DB.tournaments[$('#ot_sel').value]; if (!tn) return A.toast('Turnuva seçin.');
    const wantInfo = $('#ot_info').checked, wantPl = $('#ot_pl').checked; if (!wantInfo && !wantPl) return A.toast('Alınacak bir şey seçin.');
    let np = 0, dup = 0;
    if (wantInfo) {
      ['place', 'arbiter', 'tempo', 'organizer', 'director', 'email', 'quota', 'deadline', 'forfeitMin', 'awards'].forEach(k => { if (tn.info[k]) W.info[k] = tn.info[k]; });
      const ages = tn.cats.filter(c => c.kind === 'age' && c.ageMax).map(c => c.ageMax);
      ages.forEach(a => { if (!W.ageGroups.includes(a)) W.ageGroups.push(a); });
      if (tn.info.refYear && !W.refManual && !W.info.name) { /* yaş hesabı yılı tarihe göre belirlenir */ }
    }
    if (wantPl) {
      const have = new Set(wizPlayers().map(p => p.kisiId || p.id)), seen = new Set(), ordered = tn.cats.slice().sort((a, b) => (a.kind === 'age') - (b.kind === 'age'));
      ordered.forEach(c => c.players.forEach(p => {
        const key = p.kisiId || p.id; if (seen.has(key)) return; seen.add(key);
        if (have.has(key)) { dup++; return; }
        const q = M.newPlayer(Object.assign({}, p, { id: undefined, kisiId: key, src: { gr: (p.src && p.src.gr) || (c.kind === 'age' ? '' : c.name) || 'KATEGORİ 1', row: 0 } }));
        W.manual.push(q); np++;
      }));
    }
    A.render(); A.toast(`“${tn.info.name}” turnuvasından ${wantInfo ? 'bilgiler' : ''}${wantInfo && wantPl ? ' ve ' : ''}${wantPl ? np + ' sporcu' : ''} alındı${dup ? ` (${dup} sporcu zaten listede)` : ''}.`, 5000);
  };
  /* Yönerge PDF'si → sihirbaz alanları (sporcular hariç). Mevcut turnuvalara dokunmaz. */
  const applyYon = (r, fname) => {
    const keep = ['name', 'date', 'dateEnd', 'place', 'tempo', 'organizer', 'director', 'email', 'arbiter'];
    keep.forEach(k => { if (r.info[k]) W.info[k] = r.info[k]; });
    if (r.extra.quota) W.info.quota = r.extra.quota;
    if (r.extra.deadline) W.info.deadline = r.extra.deadline;
    if (r.extra.forfeitMin) W.info.forfeitMin = r.extra.forfeitMin;
    if (r.extra.awards) W.info.awards = r.extra.awards;
    if (r.refOK && r.refYear) { W.info.refYear = r.refYear; W.refManual = true; }
    else if (r.info.date && !W.refManual) W.info.refYear = yearOf(r.info.date);
    W.ageGroups = []; W.extra = []; W.names = {}; W.off = new Set(); W.merges = []; W.stay = new Set(); W.copy = false;
    W.yonCats = M.yonCats(r.cats);   // her yönerge kategorisi ayrı satır (aynı yaştaki genel ve kız kategorileri karışmaz)
    W.files.forEach(e => { e.ok = false; e.target = suggestTarget(e).def; });   // önceden yüklenen Excel'ler yeniden onaylanır
    rebuildRaw();
    W.yon = { rounds: r.rounds, system: r.system, schedule: r.schedule }; W.yonRes = r; W.yonFile = fname;
  };
  ACT.wiYon = () => A.pickFile('.pdf,application/pdf', async (f) => {
    try {
      if (f.size > 10 * 1024 * 1024) throw new Error('PDF en çok 10 MB olabilir.');
      A.toast('Yönerge okunuyor…', 8000);
      const r = window.Yonerge.parse(await window.Yonerge.readFile(f));
      if (!r.ok) { A.toast(r.warnings.join(' ') || 'Yönerge okunamadı.', 6000); return; }
      applyYon(r, f.name); A.toast('Yönerge okundu – bilgileri kontrol edin.'); A.render();
    } catch (e) { A.toast(e.message || 'PDF okunamadı', 6000); }
  });
  ACT.wi = (el) => {
    const k = el.dataset.a; let v = el.value.trim();
    if (k === 'refYear') { W.info.refYear = Math.max(1990, Math.min(2100, +v || yearOf(W.info.date))); W.refManual = true; }
    else { W.info[k] = v; if (k === 'date' && !W.refManual && v) { W.info.refYear = yearOf(v); A.render(); } }
  };
  ACT.wiGo = (el) => {
    const to = +el.dataset.a;
    if (!to) { W = null; return A.go(''); }
    if (W.step === 1 && to > 1 && !W.info.name.trim()) return A.toast('Turnuva adı girin.');
    if (W.step === 2 && to > 2) { const w = W.files.find(e => !e.ok); if (w) return A.toast(`“${w.name}” dosyasının hangi kategoriye gireceğini onaylayın.`, 5000); }
    W.step = to; A.render(); window.scrollTo(0, 0);
  };
  function issues(list, cls) { return list.length ? `<details class="iss ${cls}"><summary>${list.length} ${cls === 'err' ? 'hata' : 'uyarı'}</summary><ul>${list.slice(0, 60).map(x => `<li>${esc(x)}</li>`).join('')}${list.length > 60 ? `<li>… ${list.length - 60} satır daha</li>` : ''}</ul></details>` : ''; }
  function wiStep2() {
    let h = `<div class="card"><h3>1) Sporcu kayıt Excel’i <small class="muted">(standart şablon)</small></h3>
      <p class="muted" style="margin-top:0">Sütun başlıkları standart şablondaki gibi olmalıdır. <button class="b sm sec" data-act="tplBlank">Şablonu indir (.xlsx)</button></p>
      <label class="drop" data-drop="wiFile"><input type="file" data-act="wiFile" accept=".xlsx,.xls,.csv" multiple hidden><b>Excel dosyalarını buraya bırakın</b><span>veya dokunup seçin (birden fazla dosya seçebilirsiniz; .xlsx, .xls, .csv · her biri en çok 5 MB)</span></label>`;
    W.files.forEach((s, i) => {
      h += `<div class="note ${s.res.errors.length && !s.res.players.length ? 'err' : 'ok'}"><b>${esc(s.name)}</b> <span class="pill ${s.res.info.mode === 'sablon' ? '' : 'warn'}">${s.res.info.mode === 'sablon' ? 'şablon biçimi' : 'tahmini eşleme'}</span>${s.sheets.length > 1 ? ` · sayfa: <select data-act="wiSheet" data-a="${i}" style="width:auto;display:inline-block">${s.sheets.map(n => `<option ${n === s.sheet ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}<br>${s.res.info.rows} satır okundu · ${s.res.players.length} sporcu alındı${s.dup ? ` (${s.dup} tanesi önceki dosyalarda olduğu için atlandı)` : ''} · ${s.res.errors.length} hata · ${s.res.warnings.length} uyarı
        <button class="b sm sec" data-act="wiClear" data-a="${i}" style="margin-left:8px">Dosyayı kaldır</button>${s.res.players.length ? tgtRow(s, i) : ''}</div>${issues(s.res.errors, 'err')}${issues(s.res.warnings, 'warn')}`;
    });
    if (W.files.length > 1) h += `<div class="note info">Toplam <b>${W.raw.length}</b> sporcu (${W.files.length} dosya). Her dosya onayladığınız kategoriye girer; dosyalar kendiliğinden birleştirilmez. Aynı kategoriye giren dosyalarda aynı kişi (TC no, yoksa ad + soyad + doğum tarihi) bir kez alınır.</div>`;
    h += `</div><div class="card"><h3>2) Elle sporcu ekle</h3>
      <div style="margin-bottom:8px"><label>Kategori (Gr)</label><input id="m_gr" list="grs" value="${esc(W.lastCat)}" placeholder="Örn. A KATEGORİSİ" maxlength="40"><datalist id="grs">${[...new Set(wizPlayers().map(p => p.src.gr).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>
      ${A.pForm({}, 'm_')}
      <div style="margin-top:10px"><button class="b" data-act="wiAdd">+ Sporcuyu ekle</button></div>
      ${W.manual.length ? `<div class="tblw" style="margin-top:10px;max-height:260px"><table><tr><th>Soyad Ad</th><th>Kategori</th><th class="n">UKD</th><th>Doğum</th><th></th></tr>${W.manual.map(p => `<tr><td>${esc(p.surname)} ${esc(p.firstname)}</td><td>${esc(p.src.gr)}</td><td class="n">${p.rating || ''}</td><td>${esc(fmtDate(p.birthDate))}</td><td><button class="b sm red" data-act="wiRm" data-a="${p.id}" aria-label="Kaldır">✕</button></td></tr>`).join('')}</table></div>` : ''}</div>
      <p class="muted">Excel yüklemeden, sporcu eklemeden de devam edebilirsiniz (boş kategorilerle başlanır).</p>`;
    return h + wnav(1, 3, 'İleri →');
  }
  /* Dosyalardaki sporcuları toplar; aynı kişi (TC, yoksa ad+soyad+doğum) aynı hedef kategoride yalnız ilk dosyada kalır.
     Ayrı kategorilere giden dosyalar birbirini etkilemez. */
  const scopeOf = (e) => (e.target === 'new' ? 'new:' + e.fid : e.target && e.target !== 'gr' ? e.target : 'gr');
  function rebuildRaw() {
    const seen = new Set(); W.raw = [];
    W.files.forEach(e => {
      e.dup = 0; e.players = []; const sc = scopeOf(e);
      e.res.players.forEach(p => {
        const k = sc + '#' + (p.tc ? 'tc:' + p.tc : 'n:' + I.fold(p.firstname + p.surname) + '|' + (p.birthDate || p.birthYear || ''));
        if (seen.has(k)) { e.dup++; return; }
        seen.add(k); e.players.push(p); W.raw.push(p);
      });
    });
  }
  /* Bir Excel dosyası için hedef önerisi. Yönerge kategorisi varsa doğum aralığı/cinsiyet/Gr/dosya adına göre; yoksa ilk dosya Gr'ye, sonrakiler ayrı kategoriye. */
  function suggestTarget(e) {
    const ps = e.res.players, yc = W.yonCats || [], others = W.files.filter(x => x !== e && x.ok);
    const taken = new Map(); others.forEach(x => { if (x.target && x.target !== 'gr') taken.set(x.target, (taken.get(x.target) || []).concat(x.name)); });
    if (!yc.length) return { def: others.length ? 'new' : 'gr', taken, sg: null };
    const sg = M.suggestCat(ps, yc, { fileName: e.name, taken: new Set(taken.keys()) });
    const bestTaken = sg.best && taken.has(sg.best.key);
    return { def: sg.best && !bestTaken ? sg.best.key : (sg.free ? sg.free.key : 'new'), taken, sg, bestTaken };
  }
  const tgtOptions = (e, st, cur) => {
    const n = e.res.players.length, yc = W.yonCats || [];
    const o = yc.map(c => { const sc = st.sg && st.sg.scores.find(x => x.key === c.key), tk = st.taken.get(c.key);
      return `<option value="${esc(c.key)}" ${cur === c.key ? 'selected' : ''}>${esc(ycLabel(c))}${sc ? ` — ${sc.fit}/${n} uygun` : ''}${tk ? ` — ${esc(tk.join(', '))} ile BİRLEŞİR` : ''}</option>`; }).join('');
    return o + `<option value="new" ${cur === 'new' ? 'selected' : ''}>Ayrı yeni kategori (bu dosyanın sporcuları)</option>`
      + `<option value="gr" ${cur === 'gr' ? 'selected' : ''}>Gr sütununa / yaş kategorilerine göre dağıt${W.files.filter(x => x !== e && x.ok && x.target === 'gr').length ? ' (diğer dosyalarla birleşebilir)' : ''}</option>`;
  };
  const fileSummary = (ps) => {
    const ys = {}; let k = 0, er = 0, u = 0; ps.forEach(p => { const y = p.birthYear || '?'; ys[y] = (ys[y] || 0) + 1; if (p.female === true) k++; else if (p.female === false) er++; else u++; });
    return `${ps.length} sporcu · doğum yılı: ${Object.keys(ys).sort().map(y => `${y} (${ys[y]})`).join(', ')} · Kız ${k}, Erkek ${er}${u ? `, cinsiyet belirsiz ${u}` : ''}`;
  };
  const misfitTxt = (ps, key) => {
    const c = (W.yonCats || []).find(x => x.key === key); if (!c) return '';
    const bad = ps.filter(p => !M.catFit(p, c).ok); if (!bad.length) return '';
    return `⚠ ${bad.length} sporcu bu kategorinin doğum aralığına${c.sex ? ' / cinsiyetine' : ''} uymuyor: ${bad.slice(0, 6).map(p => `${p.surname} ${p.firstname} (${p.birthDate ? fmtDate(p.birthDate) : p.birthYear || '?'}${p.female === true ? ', K' : p.female === false ? ', E' : ''})`).join('; ')}${bad.length > 6 ? ' …' : ''}. Kategoriye yine alınırlar; hakem kontrol eder.`;
  };
  /** Excel → kategori onay penceresi. Promise<boolean> (false = dosya eklenmesin). */
  function askTarget(e) {
    return new Promise(res => {
      const st = suggestTarget(e), ps = e.res.players, yc = W.yonCats || [];
      if (!yc.length && st.def === 'gr') { e.target = 'gr'; e.ok = true; return res(true); }   // yönergesiz ilk dosya: eski akış (Gr sütunu)
      const best = st.sg && st.sg.best && yc.find(c => c.key === st.sg.best.key);
      const d = document.createElement('dialog'); d.className = 'askdlg';
      d.innerHTML = `<h3>“${esc(e.name)}” hangi kategoriye girsin?</h3>
        <p class="muted" style="margin-top:0">${esc(fileSummary(ps))}</p>
        ${st.bestTaken && best ? `<div class="note warn">Bu dosya en çok <b>${esc(best.name)}</b> kategorisine uyuyor, ancak o kategoriye zaten <b>${esc(st.taken.get(best.key).join(', '))}</b> eşlendi. Otomatik birleştirilmedi: birleştirmek için listeden ${esc(best.name)} seçin, ayrı tutmak için başka bir kategori ya da “Ayrı yeni kategori” seçin.</div>` : ''}
        ${!yc.length && st.def === 'new' ? '<div class="note warn">Bu, eklenen ikinci (veya sonraki) Excel dosyası. Önceki dosyalarla otomatik birleştirilmez; ayrı kategori mi olsun, Gr sütununa göre mi dağıtılsın seçin.</div>' : ''}
        <label>Kategori</label><select id="tg_sel">${tgtOptions(e, st, st.def)}</select>
        <div id="tg_nw" ${st.def === 'new' ? '' : 'hidden'} style="margin-top:8px"><label>Yeni kategori adı</label><input id="tg_name" maxlength="40" value="${esc(e.newName || fileCatName(e.name))}"></div>
        <div id="tg_mis" class="note" hidden style="margin-top:8px"></div>
        <div class="row tight" style="margin-top:14px"><button class="b" id="tg_ok">Onayla</button><button class="b sec" id="tg_no">Dosyayı ekleme</button></div>`;
      document.body.appendChild(d);
      const sel = $('#tg_sel', d), upd = () => { $('#tg_nw', d).hidden = sel.value !== 'new'; const m = misfitTxt(ps, sel.value), b = $('#tg_mis', d); b.hidden = !m; b.textContent = m; };
      sel.onchange = upd; upd();
      let fin = false; const done = (v) => { if (fin) return; fin = true; try { d.close(); } catch (er) {} d.remove(); res(v); };
      $('#tg_ok', d).onclick = () => { e.target = sel.value; if (sel.value === 'new') e.newName = ($('#tg_name', d).value || '').trim().slice(0, 40) || fileCatName(e.name); e.ok = true; done(true); };
      $('#tg_no', d).onclick = () => done(false);
      d.addEventListener('cancel', (ev) => { ev.preventDefault(); done(false); });
      d.showModal();
    });
  }
  /* Adım 2'de dosya satırı: hedef kategori + onay durumu (değiştirilebilir). */
  function tgtRow(e, i) {
    const st = suggestTarget(e), cur = e.target || st.def, mis = misfitTxt(e.players || e.res.players, cur);
    return `<div class="row tight" style="margin-top:6px;align-items:center"><span>→ Kategori:</span><select data-act="wiTgt" data-a="${i}" style="width:auto;max-width:100%">${tgtOptions(e, st, cur)}</select>
      ${cur === 'new' ? `<input data-act="wiTgtName" data-a="${i}" value="${esc(e.newName || fileCatName(e.name))}" maxlength="40" style="width:auto" aria-label="Yeni kategori adı">` : ''}
      ${e.ok ? '<span class="pill">onaylandı</span>' : `<span class="pill warn">onay bekliyor</span><button class="b sm" data-act="wiTgtOk" data-a="${i}">Onayla</button>`}</div>${mis ? `<div class="muted" style="margin-top:4px">${esc(mis)}</div>` : ''}`;
  }
  ACT.wiTgt = async (el) => {
    const e = W.files[+el.dataset.a]; if (!e) return; const v = el.value;
    const other = W.files.filter(x => x !== e && x.ok && x.target === v && v !== 'new');
    if (other.length && v !== 'gr' && !(await A.ask(`“${e.name}” dosyası, “${other.map(x => x.name).join(', ')}” ile aynı kategoriye girecek ve sporcuları birleştirilecek. Onaylıyor musunuz?`, { title: 'Dosyalar birleşsin mi?', ok: 'Birleştir' }))) { A.render(); return; }
    e.target = v; e.ok = true; rebuildRaw(); A.render();
  };
  ACT.wiTgtName = (el) => { const e = W.files[+el.dataset.a]; if (e) { e.newName = el.value.trim().slice(0, 40) || fileCatName(e.name); A.render(); } };
  ACT.wiTgtOk = (el) => { const e = W.files[+el.dataset.a]; if (!e) return; e.target = e.target || suggestTarget(e).def; e.ok = true; rebuildRaw(); A.render(); };
  async function readWizFile(f, entry, sheetName) {
    if (f.size > I.LIMITS.bytes) throw new Error(`${f.name}: dosya çok büyük (${(f.size / 1048576).toFixed(1)} MB). En fazla 5 MB.`);
    let wb;
    if (entry) wb = entry.wb;
    else {
      if (W.files.some(x => x.name === f.name && x.file && x.file.size === f.size)) { A.toast(`“${f.name}” zaten eklendi.`); return; }
      wb = I.readWorkbook(XLSX, await f.arrayBuffer(), f.size);
    }
    const tryOrder = sheetName ? [sheetName] : wb.SheetNames;
    const pass = (loose) => { let res = null, used = null; for (const sn of tryOrder) { const r = I.parseRegistration(I.sheetRows(XLSX, wb.Sheets[sn]), { maxYear: new Date().getFullYear(), loose }); if (!res || (r.players.length > res.players.length)) { res = r; used = sn; } if (r.players.length) break; } return { res, used }; };
    let { res, used } = pass(false);
    if (res.notTemplate) {   // şablon başlıkları yok: net uyarı, yalnız onayla tahmini eşleme
      const ok = await A.ask(f.name + ': ' + res.warnings[0] + '.\n\nBu dosya şablon biçiminde değil. Sütunları adlarına göre tahmin ederek yüklemek ister misiniz? (Önizlemeyi kontrol edin; şablonu “Şablonu indir” ile alabilirsiniz.)', { title: 'Şablon biçimi bulunamadı', ok: 'Tahmini eşleme ile yükle' });
      if (!ok) return;
      ({ res, used } = pass(true));
    }
    res.players.forEach(p => { p.id = M.uid(); p.kisiId = p.id; });
    const isNew = !entry;
    if (!entry) { entry = { name: f.name, file: f, wb, sheets: wb.SheetNames, fid: M.uid(), target: null, ok: false }; W.files.push(entry); }
    entry.res = res; entry.sheet = used;
    if (isNew) entry.target = suggestTarget(entry).def;
    rebuildRaw();
    W.stay = new Set();
    if (res.errors.length && !res.players.length) A.toast(f.name + ': ' + res.errors[0], 6000);
    return isNew ? entry : null;
  }
  ACT.wiFile = async (el) => {
    const fl = el.files ? [...el.files] : []; if (!fl.length) return;
    for (const f of fl) {
      try {
        const e = await readWizFile(f); if (!e) continue;
        if (!e.res.players.length) { e.ok = true; continue; }
        A.render();
        if (!(await askTarget(e))) W.files.splice(W.files.indexOf(e), 1);
        rebuildRaw();
      } catch (er) { A.toast(er.message, 6000); }
    }
    A.render();
  };
  ACT.wiSheet = async (el) => { const e = W.files[+el.dataset.a]; try { if (e) await readWizFile(e.file, e, el.value); } catch (er) { A.toast(er.message); } A.render(); };
  ACT.wiClear = (el) => { W.files.splice(+el.dataset.a, 1); rebuildRaw(); W.stay = new Set(); A.render(); };
  ACT.wiRm = (el) => { W.manual = W.manual.filter(p => p.id !== el.dataset.a); A.render(); };
  ACT.wiAdd = () => {
    const root = $('#app'), id = M.uid(), p = A.readForm(root, { id, kisiId: id }, 'm_');
    if (!p.firstname || !p.surname) return A.toast(A.NAME_REQ);
    W.lastCat = $('#m_gr').value.trim();
    W.manual.push(Object.assign(M.newPlayer(Object.assign(p, { id })), { src: { gr: W.lastCat || 'KATEGORİ 1', row: 0 } }));
    A.render(); const i = $('#m_ad'); if (i) i.focus();
  };

  function wiStep3() {
    const { cats, noBirth } = wizCats();
    const noGr = wizPlayers().filter(p => !((p.src && p.src.gr) || '').trim()).length;
    const rows = cats.map(c => {
      const sug = R.suggestRounds(c.players.length), on = !W.off.has(c.key);
      const grc = {}; c.players.forEach(p => { const k = M.shortOf(p.src.gr) || p.src.gr || '?'; grc[k] = (grc[k] || 0) + 1; });
      const sx = () => { let k = 0, e = 0; c.players.forEach(p => { if (p.female === true) k++; else if (p.female === false) e++; }); return c.players.length ? `Kız ${k} · Erkek ${e}` : ''; };
      const detail = c.yon ? sx() : c.kind === 'age' ? Object.entries(grc).map(([k, v]) => `${esc(k)}:${v}`).join(' ') : '';
      return `<tr class="${on ? '' : 'off'}"><td><input type="checkbox" data-act="wiOn" data-a="${esc(c.key)}" ${on ? 'checked' : ''} aria-label="Oluşturulsun"></td>
        <td><input value="${esc(wName(c))}" data-act="wiName" data-a="${esc(c.key)}" maxlength="40" aria-label="Kategori adı"> ${c.yon ? yonCtl(c) : c.kind === 'age' ? `<small class="muted">${c.ageMax} yaş ve altı · doğum: ${fmtDate(R.ageMinBirthYear(W.info.refYear, c.ageMax) + '-01-01')} ve sonrası</small>` : c.files ? `<small class="muted">Excel: ${esc(c.files.join(', '))}</small>` : ''}</td>
        <td class="n"><b>${c.players.length}</b></td><td>${sug.system === 'swiss' ? 'İsviçre' : sug.system === 'berger' ? 'Berger' : '—'}</td><td class="n">${sug.rounds != null ? sug.rounds : (c.players.length >= 129 ? '<span class="pill warn">elle</span>' : '—')}</td>
        <td class="muted">${detail}</td><td><input type="checkbox" class="mg" data-key="${esc(c.key)}" aria-label="Birleştirmek için seç"></td></tr>`;
    }).join('');
    let h = `<div class="card"><h3>Kategoriler</h3>
      ${W.yonCats.length ? `<p class="muted" style="margin-top:0">Kategoriler yönergeden alındı (${W.yonCats.length} kategori); her birinin doğum başlangıç–bitiş tarihi ve cinsiyeti ayrıdır, buradan düzeltebilirsiniz. Excel dosyaları 2. adımda onayladığınız kategoriye girer; kategoriler kendiliğinden birleştirilmez.</p>` : W.files.length ? '<p class="muted" style="margin-top:0">Kategoriler Excel’deki <b>Gr</b> sütununa göre, Gr boş olan veya yaş kategorisine uyan sporcular doğum yılına göre oluşturuldu. Adı değiştirebilir, kategoriyi kapatabilir veya birleştirebilirsiniz.</p>' : ''}
      <div class="tblw"><table class="cats"><tr><th></th><th>Kategori</th><th class="n">Sporcu</th><th>Sistem</th><th class="n">Tur (öneri)</th><th>Dağılım</th><th title="Birleştir">⇄</th></tr>${rows || '<tr><td colspan="7" class="muted">Henüz kategori yok. Aşağıdan boş kategori ekleyin veya geri dönüp sporcu ekleyin.</td></tr>'}</table></div>
      <div class="row tight" style="margin-top:8px"><button class="b sm sec" data-act="wiMerge">Seçilenleri birleştir</button>${W.merges.length ? '<button class="b sm sec" data-act="wiUnmerge">Birleştirmeleri geri al</button>' : ''}</div>
      ${W.extra.length || !cats.length ? '' : ''}
      <div class="row" style="margin-top:10px;align-items:flex-end"><div><label>Boş kategori ekle</label><input id="wx_name" placeholder="Örn. KIZLAR" maxlength="40"></div><div style="flex:0 0 auto"><button class="b sec" data-act="wiExtra">Ekle</button></div></div></div>
      <div class="card"><h3>Yaş kategorisi ekle <small class="muted">(8 yaş ve altı, 10 yaş ve altı…)</small></h3>
      <div class="row" style="align-items:flex-end"><div><label>Yaş sınırı (N yaş ve altı)</label><input id="wa_max" type="number" min="4" max="30" placeholder="8"></div>
        <div><label>Referans yıl</label><input id="wa_ref" type="number" value="${W.info.refYear}"></div>
        <div style="flex:0 0 auto"><button class="b" data-act="wiAge">+ Ekle</button></div></div>
      ${W.raw.length || W.manual.length ? `<div class="chips" style="margin-top:8px"><span class="muted">Hızlı ekle:</span> ${[8, 10, 12, 14, 16, 18].filter(m => !W.ageGroups.includes(m)).map(m => `<button class="chip" data-act="wiAgeQ" data-a="${m}">+ ${m} yaş ve altı</button>`).join(' ')}<button class="chip" data-act="wiAgeQ" data-a="all">+ Hepsi (8-18)</button></div>` : ''}
      ${!W.ageGroups.length && noGr && !W.yonCats.length ? `<div class="note info">${noGr} sporcunun Gr alanı boş. Yaş kategorisi eklerseniz bu sporcular doğum yılına göre uygun kategoriye atanır.</div>` : ''}
      <label class="chk" style="margin-top:8px"><input type="checkbox" data-act="wiCopy" ${W.copy ? 'checked' : ''}> Aynı sporcu birden çok kategoride oynayabilsin <span class="muted">(Gr kategorisinde de kalır; varsayılan kapalı = sporcu en küçük yaş kategorisine <b>taşınır</b>)</span></label>
      ${W.ageGroups.length ? `<div class="chips" style="margin-top:8px">${W.ageGroups.slice().sort((a, b) => a - b).map(m => `<span class="chip">${m} yaş ve altı (doğum yılı ≥ ${R.ageMinBirthYear(W.info.refYear, m)}) <button class="x" data-act="wiAgeRm" data-a="${m}" aria-label="Kaldır">✕</button></span>`).join('')}</div>` : ''}
      ${noBirth && W.ageGroups.length ? `<div class="note">Doğum tarihi olmayan ${noBirth} sporcu yaş kategorilerine girmez.</div>` : ''}
      ${W.ageGroups.length && !W.copy ? wizMoveList(cats) : ''}</div>`;
    const off = cats.filter(c => W.off.has(c.key)).reduce((s, c) => s + c.players.length, 0);
    if (off) h += `<div class="note">Kapatılan kategorilerdeki ${off} sporcu turnuvaya alınmayacak.</div>`;
    return h + wnav(2, 4, 'İleri →');
  }
  /* Yönerge kategorisi satırı: doğum başlangıç / bitiş tarihi, cinsiyet, Excel dosyaları, uymayan sporcu uyarısı */
  function yonCtl(c) {
    const bad = c.players.filter(p => !M.catFit(p, c).ok).length;
    return `<div class="row tight" style="margin-top:4px;align-items:center;gap:6px"><small class="muted">Doğum</small><input type="date" data-act="wiBd" data-a="${esc(c.key)}|from" value="${esc(c.birthFrom || '')}" style="width:auto" aria-label="Doğum başlangıç tarihi"><small class="muted">–</small><input type="date" data-act="wiBd" data-a="${esc(c.key)}|to" value="${esc(c.birthTo || '')}" style="width:auto" aria-label="Doğum bitiş tarihi">
      <select data-act="wiSex" data-a="${esc(c.key)}" style="width:auto" aria-label="Cinsiyet"><option value="" ${!c.sex ? 'selected' : ''}>Genel</option><option value="K" ${c.sex === 'K' ? 'selected' : ''}>Kız</option><option value="E" ${c.sex === 'E' ? 'selected' : ''}>Erkek</option></select></div>
      <small class="muted">${c.files.length ? 'Excel: ' + esc(c.files.join(', ')) : 'Excel eşlenmedi'}</small>${bad ? ` <span class="pill warn" title="Doğum tarihi aralığına veya cinsiyete uymayan sporcu">⚠ ${bad} sporcu uymuyor</span>` : ''}`;
  }
  ACT.wiBd = (el) => { const [k, w] = el.dataset.a.split('|'), c = W.yonCats.find(x => x.key === k); if (!c) return; c[w === 'from' ? 'birthFrom' : 'birthTo'] = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : ''; A.render(); };
  ACT.wiSex = (el) => { const c = W.yonCats.find(x => x.key === el.dataset.a); if (!c) return; c.sex = el.value === 'K' || el.value === 'E' ? el.value : null; A.render(); };
  function wizMoveList(cats) {
    const age = cats.filter(c => c.kind === 'age' && c.players.length); if (!age.length) return '';
    const stayList = W.stay.size;
    return `<details style="margin-top:10px"><summary>Taşınan sporcular (${age.reduce((s, c) => s + c.players.length, 0)})${stayList ? ` · ${stayList} sporcu Gr’de bırakıldı` : ''}</summary>
      ${age.map(c => `<h4 style="margin:8px 0 4px">${esc(c.name)}</h4><div class="tblw" style="max-height:220px"><table><tr><th>Taşı</th><th>Soyad Ad</th><th>Gr</th><th class="n">Doğum</th></tr>${c.players.map(p => `<tr><td><input type="checkbox" data-act="wiMove" data-a="${p.id}" checked></td><td>${esc(p.surname)} ${esc(p.firstname)}</td><td>${esc(p.src.gr)}</td><td class="n">${p.birthYear}</td></tr>`).join('')}</table></div>`).join('')}
      ${stayList ? `<div class="muted" style="margin-top:6px">Gr’de bırakılan sporcular: ${[...W.stay].map(id => { const p = wizPlayers().find(x => x.id === id); return p ? `<button class="chip" data-act="wiMove" data-a="${p.id}" data-undo="1">${esc(p.surname)} ${esc(p.firstname)} ↶</button>` : ''; }).join(' ')}</div>` : ''}</details>`;
  }
  ACT.wiOn = (el) => { const k = el.dataset.a; if (el.checked) W.off.delete(k); else W.off.add(k); A.render(); };
  ACT.wiName = (el) => { W.names[el.dataset.a] = el.value.trim().slice(0, 40); };
  ACT.wiCopy = (el) => { W.copy = el.checked; A.render(); };
  ACT.wiMove = (el) => { const id = el.dataset.a; if (el.dataset.undo) W.stay.delete(id); else if (!el.checked) W.stay.add(id); else W.stay.delete(id); A.render(); };
  ACT.wiAge = () => {
    const m = Math.round(+$('#wa_max').value), ref = Math.round(+$('#wa_ref').value);
    if (!(m >= 4 && m <= 30)) return A.toast('Yaş sınırı 4 ile 30 arasında olmalı.');
    if (ref >= 1990 && ref <= 2100) W.info.refYear = ref;
    if (W.ageGroups.includes(m)) return A.toast(m + ' yaş ve altı zaten ekli.');
    W.ageGroups.push(m); A.render();
  };
  ACT.wiAgeQ = (el) => { const a = el.dataset.a; (a === 'all' ? [8, 10, 12, 14, 16, 18] : [+a]).forEach(m => { if (!W.ageGroups.includes(m)) W.ageGroups.push(m); }); A.render(); };
  ACT.wiAgeRm = (el) => { W.ageGroups = W.ageGroups.filter(m => m !== +el.dataset.a); A.render(); };
  ACT.wiExtra = () => { const n = $('#wx_name').value.trim(); if (!n) return A.toast('Kategori adı girin.'); W.extra.push(n.slice(0, 40)); A.render(); };
  ACT.wiMerge = () => {
    const keys = $$('.mg:checked').map(c => c.dataset.key); if (keys.length < 2) return A.toast('Birleştirmek için en az 2 kategori seçin.');
    const nm = 'BİRLEŞİK';
    A.dialog(`<h3>Kategorileri birleştir</h3><label>Yeni kategori adı</label><input id="mg_name" value="${nm}" maxlength="40"><div class="row tight" style="margin-top:12px"><button class="b" id="mg_ok">Birleştir</button><button class="b sec" data-close>Vazgeç</button></div>`,
      d => { $('#mg_ok', d).onclick = () => { W.merges.push({ keys, name: $('#mg_name', d).value.trim() || nm }); d.close(); A.render(); }; });
  };
  ACT.wiUnmerge = () => { W.merges = []; A.render(); };
  function wizFinal() {
    const { cats } = wizCats();
    const kept = cats.filter(c => !W.off.has(c.key));
    return { kept, excluded: cats.filter(c => W.off.has(c.key)).reduce((s, c) => s + c.players.length, 0) };
  }
  function wiStep4() {
    const { kept, excluded } = wizFinal();
    const tot = kept.reduce((s, c) => s + c.players.length, 0);
    return `<div class="card"><h3>${esc(W.info.name)}</h3><div class="muted">${esc(fmtDate(W.info.date))}${W.info.place ? ' · ' + esc(W.info.place) : ''}</div>
      <div class="stats" style="margin:10px 0"><div><b>${kept.length}</b><small>Kategori</small></div><div><b>${tot}</b><small>Sporcu kaydı</small></div></div>
      <table><tr><th>Kategori</th><th class="n">Sporcu</th><th>Sistem</th><th class="n">Tur</th></tr>${kept.map(c => { const s = R.suggestRounds(c.players.length); return `<tr><td>${esc(wName(c))}${rangeTxt(c) || c.sex ? ` <small class="muted">${esc([rangeTxt(c), c.sex ? sexTxt(c.sex) : ''].filter(Boolean).join(' · '))}</small>` : ''}</td><td class="n">${c.players.length}</td><td>${s.system === 'swiss' ? 'İsviçre' : s.system === 'berger' ? 'Berger' : '—'}</td><td class="n">${s.rounds != null ? s.rounds : '<span class="pill warn">elle girilecek</span>'}</td></tr>`; }).join('')}</table>
      ${excluded ? `<div class="note">${excluded} sporcu (kapatılan kategoriler) alınmayacak.</div>` : ''}
      <div class="note info">Tur sayıları öneridir; turnuva sayfasında her kategori için değiştirebilirsiniz.</div></div>
      ${wnav(3, 0)}<div class="row tight" style="margin-top:-6px"><button class="b big" data-act="wiCreate" ${kept.length ? '' : 'disabled'}>✔ Turnuvayı oluştur</button></div>`;
  }
  ACT.wiCreate = async () => {
    const { kept } = wizFinal(); if (!kept.length) return A.toast('En az bir kategori gerekli.');
    const info = Object.assign({}, W.info, { name: W.info.name.trim() });
    const tn = M.newTournament(info);
    M.addCategoriesTo(tn, kept.map(c => ({ name: wName(c) || c.name, short: c.short, kind: c.kind, ageMax: c.ageMax, refYear: c.refYear || W.info.refYear, birthFrom: c.birthFrom || '', birthTo: c.birthTo || '', sex: c.sex || null, players: c.players })));
    if (W.yon) tn.cats.forEach(c => {          // yönergeden gelen tur sayısı, sistem ve tur programı
      if (W.yon.system) c.sysPref = W.yon.system;
      if (W.yon.rounds && W.yon.system !== 'berger') { c.settings.rounds = W.yon.rounds; c.settings.roundsManual = true; }
      if (W.yon.schedule) {
        const S = JSON.parse(JSON.stringify(W.yon.schedule)), r0 = S.rounds[0], r1 = S.rounds[1];
        if (r0 && r0.t) S.t1 = r0.t;
        if (r0 && r1 && r0.d === r1.d && r0.t && r1.t) { const d = (+r1.t.slice(0, 2) * 60 + +r1.t.slice(3)) - (+r0.t.slice(0, 2) * 60 + +r0.t.slice(3)); if (d >= 30 && d <= 300) S.iv = d; }
        c.schedule = S;
      }
    });
    DB.tournaments[tn.id] = tn; DB.cur = tn.id; DB.curCat = tn.cats[0].id;
    A.save(); A.snap('sihirbaz-sonu'); W = null;
    A.toast(`Turnuva oluşturuldu: ${tn.cats.length} kategori, ${M.countPlayers(tn)} sporcu`);
    A.go(A.tnPath(tn, tn.cats[0].id, 'spor'));
  };

  /* ============================================================= TURNUVA ÇERÇEVESİ */
  const TABS = [['spor', 'Sporcular'], ['ayar', 'Kategori ve tur başlat'], ['rounds', 'Eşlendirme ve sonuç'], ['sonuc', 'Sonuçlar'], ['stand', 'Sıralama'], ['cross', 'Çapraz Tablo'], ['kayit', 'Kayıt kontrol']];
  function vTournament(ctx) {
    const { tn, cat } = ctx;
    if (!tn) return '<div class="note">Turnuva bulunamadı.</div>';
    if (!R_.cid) { setTimeout(() => A.go(A.tnPath(tn, 'ayarlar')), 0); return ''; }
    const ro = tn.status === 'arsiv';
    let h = `${ro ? `<div class="note bn"><span><b>Arşivdeki turnuva:</b> salt okunur görünüm.</span><button class="b sm" data-act="unarchive">Arşivden çıkar</button></div>` : ''}
      <div class="thead noprint"><div><h2 style="margin:0">${esc(tn.info.name)} ${statusPill(tn)}</h2><div class="muted">${esc(fmtDate(tn.info.date))}${tn.info.place ? ' · ' + esc(tn.info.place) : ''}</div></div>
      <div class="row tight"><button class="b sm" data-act="backupFull" title="Bu turnuvanın tam yedeğini (TC/telefon ve görseller dahil) indirir">💾 Yedekle</button>${cat && R_.cid !== 'ayarlar' ? `<button class="b sec sm" data-act="expSM" title="Seçili kategorinin o anki durumunu (eşleşmeler ve girilmiş sonuçlar) Swiss-Manager .TUNx yedeği olarak indirir. Turnuvanın herhangi bir anında alınabilir; kategori başlatılmış olmalıdır.">📦 Kategori yedeği (.TUNx)</button>` : ''}<a class="b sec sm" href="#/kart/${tn.id}">Kartlar</a><a class="b sec sm" href="#/sorgu/${tn.id}">UKD/ELO</a></div></div>`;
    const base = `#/t/${tn.id}`, home = R_.cid === 'ayarlar', c0 = cat || tn.cats.find(c => c.id === DB.curCat) || tn.cats[0], cb = c0 ? `${base}/${c0.id}` : base;
    const mainTabs = [['home', 'Ana sayfa', 'ti-home', `${base}/ayarlar`, home], ['spor', 'Sporcular', 'ti-users', c0 ? `${cb}/spor` : '', !home && R_.tab === 'spor'], ['ayar', 'Kategori ve tur başlat', 'ti-player-play', c0 ? `${cb}/ayar` : '', !home && R_.tab === 'ayar']];
    h += `<nav class="maintabs noprint" aria-label="Turnuva bölümleri">${mainTabs.map(([k, l, ic, href, on]) => href ? `<a class="${on ? 'on' : ''}" href="${href}" ${on ? 'aria-current="page"' : ''}>${l.replace('Kategori ve tur başlat', '<span class="lg">Kategori ve tur başlat</span><span class="sm">Tur başlat</span>')}</a>` : `<span class="dis" title="Önce kategori ekleyin">${l}</span>`).join('')}</nav>`;
    h += `<div class="cattabs noprint" role="tablist" aria-label="Kategoriler">${tn.cats.map(c => `<a role="tab" class="ctab ${cat && c.id === cat.id && !home ? 'on' : ''}" href="#/t/${tn.id}/${c.id}/${!home && R_.tab ? R_.tab : 'spor'}">${esc(c.name)} <span>${c.players.length}</span></a>`).join('')}
        <button class="ctab add" data-act="addCat">+ Kategori</button></div>`;
    h += `<div class="subtabs noprint">${TABS.filter(t => ['rounds', 'sonuc', 'stand', 'cross', 'kayit'].includes(t[0])).map(([k, l]) => c0 ? `<a class="${!home && R_.tab === k ? 'on' : ''}" href="${cb}/${k}">${l}</a>` : `<span class="dis">${l}</span>`).join('')}</div>`;
    if (home) return h + vTnSettings(tn);
    if (!cat) return h + '<div class="note">Bu turnuvada henüz kategori yok. “+ Kategori” ile ekleyin.</div>';
    const v = A.views.cat;
    return h + (v ? v(R_.tab, tn, cat) : '<div class="note err">Modül yüklenemedi.</div>');
  }
  A.stampCat = (cat) => `<span class="muted noprint">${esc(cat.name)}</span>`;

  function vTnSettings(tn) {
    const inf = (k, label, ph, type) => `<div><label>${label}</label><input data-act="info" data-a="${k}" type="${type || 'text'}" value="${esc(tn.info[k] == null ? '' : tn.info[k])}" ${ph ? `placeholder="${esc(ph)}"` : ''} maxlength="150"></div>`;
    return `<h2>Turnuva bilgileri</h2><div class="card">
      <div class="row frm dates">${inf('name', 'Turnuva adı')}${inf('date', 'Başlama tarihi', '', 'date')}${inf('dateEnd', 'Bitiş tarihi', '', 'date')}</div>
      <div class="row frm" style="margin-top:10px">${inf('place', 'Yer')}${inf('organizer', 'Organizatör(ler)')}${inf('tempo', 'Zaman kontrolü', '35+30')}${inf('federation', 'Federasyon', 'TUR')}</div>
      <div class="row" style="margin-top:10px">${inf('director', 'Turnuva direktörü')}${inf('arbiter', 'Başhakem')}${inf('deputy', 'Başhakem yardımcısı')}${inf('referees', 'Hakemler')}</div>
      <div class="row" style="margin-top:10px">${inf('quota', 'Kontenjan (sporcu)', '', 'number')}${inf('deadline', 'Son başvuru', '2026-10-30 21:00')}${inf('forfeitMin', 'Hükmen yenik süresi (dk)', '15', 'number')}${inf('awards', 'Ödüller')}</div>
      <div class="row" style="margin-top:10px">${inf('web', 'İnternet sayfası')}${inf('email', 'E-posta')}<div><label>Yaş hesabı yılı</label><input type="number" data-act="info" data-a="refYear" value="${tn.info.refYear || yearOf(tn.info.date)}" min="1990" max="2100"></div></div></div>
      <h2>Kategoriler</h2><div class="card"><table><tr><th>Kategori</th><th class="n">Sporcu</th><th class="n">Tur</th><th>Durum</th><th></th></tr>
      ${tn.cats.map(c => `<tr><td><input value="${esc(c.name)}" data-act="catName" data-a="${c.id}" maxlength="40" aria-label="Kategori adı">${rangeTxt(c) || c.sex ? `<br><small class="muted">Doğum: ${esc(rangeTxt(c) || '—')}${c.sex ? ' · ' + sexTxt(c.sex) : ''}</small>` : ''}</td><td class="n">${c.players.length}</td><td class="n">${M.totalRounds(c) || '—'}</td><td>${c.started ? (M.completedRounds(c) >= M.totalRounds(c) && M.totalRounds(c) ? 'bitti' : M.completedRounds(c) + '. tur bitti') : 'başlamadı'}</td>
        <td style="text-align:right">${A.ib('delCat', c.id, 'del', M.canDelete(c) ? 'Kategoriyi sil' : 'Eşleştirmesi yapılmış kategori silinemez', 'red', M.canDelete(c) ? '' : 'disabled')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Kategori yok</td></tr>'}</table>
      <div style="margin-top:10px"><button class="b" data-act="addCat">+ Kategori ekle</button></div></div>
      <h2>Durum</h2><div class="card"><p style="margin-top:0">Durum: ${statusPill(tn)} ${M.allDone(tn) && tn.status === 'aktif' ? '<span class="pill">tüm kategoriler bitti</span>' : ''}</p>
      <div class="row tight"><button class="b sec" data-act="setSt" data-a="${tn.id}|tamamlandi" ${tn.status === 'tamamlandi' ? 'disabled' : ''}>Tamamlandı olarak işaretle</button>
      <button class="b sec" data-act="setSt" data-a="${tn.id}|arsiv" ${tn.status === 'arsiv' ? 'disabled' : ''}>Arşive taşı</button><button class="b sec" data-act="backup" data-a="${tn.id}">Yedek indir</button><button class="b red" data-act="delT" data-a="${tn.id}">Turnuvayı sil…</button></div></div>`;
  }
  ACT.info = A.mut((el) => {
    const { tn } = A.ctx(); const k = el.dataset.a; let v = el.value.trim();
    if (k === 'refYear') v = Math.max(1990, Math.min(2100, +v || yearOf(tn.info.date)));
    if (k === 'name' && !v) { A.toast('Turnuva adı boş olamaz.'); return A.render(); }
    tn.info[k] = v; A.save();
  });
  ACT.catName = A.mut((el) => { const { tn } = A.ctx(); const c = tn.cats.find(x => x.id === el.dataset.a); const n = M.uniqueName(tn, el.value, c.id); c.name = n; c.short = M.shortOf(n); A.save(); A.render(); });
  ACT.delCat = A.mut(async (el) => {
    const { tn } = A.ctx(); const c = tn.cats.find(x => x.id === el.dataset.a);
    if (!(await A.ask(`“${c.name}” kategorisi${c.players.length ? ' ve içindeki ' + c.players.length + ' sporcu' : ''} silinsin mi?`, { ok: 'Sil', danger: true }))) return;
    await A.snap('kategori-silme'); M.deleteCategory(tn, c.id); A.save(); if (DB.curCat === c.id) DB.curCat = null; A.toast('Kategori silindi'); A.go(A.tnPath(tn, 'ayarlar'));
  });
  ACT.addCat = A.mut(() => {
    const { tn } = A.ctx();
    A.dialog(`<h3>Kategori ekle</h3><label>Kategori adı</label><input id="ac_name" maxlength="40" placeholder="Örn. 12 YAŞ VE ALTI">
      <div class="row" style="margin-top:8px"><div><label>Yaş sınırı (isteğe bağlı)</label><input id="ac_max" type="number" min="4" max="30" placeholder="12"></div><div><label>Referans yıl</label><input id="ac_ref" type="number" value="${tn.info.refYear || yearOf(tn.info.date)}"></div></div>
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="ac_pull" checked> Yaşa uyan sporcuları diğer kategorilerden getir <span class="muted">(yalnız eşleştirmesi başlamamış kategorilerden)</span></label>
      <label class="chk"><input type="checkbox" id="ac_copy"> Taşımak yerine kopyala</label>
      <div class="row tight" style="margin-top:12px"><button class="b" id="ac_ok">Ekle</button><button class="b sec" data-close>Vazgeç</button></div>
      <hr style="margin:14px 0 10px"><label>veya Swiss-Manager dosyasından</label>
      <div class="row tight"><button class="b sec" id="ac_tunx">📂 TUNx ile kategori ekle</button></div><small class="muted">Bir ya da birden çok .TUNx seçebilirsiniz; her dosya ayrı bir kategori olur (sporcular, eşleşmeler ve sonuçlarıyla).</small>`, d => {
      $('#ac_tunx', d).onclick = () => A.pickFiles('.tunx,.TUNx', async (files) => {
        const { ok, bad } = await readTunx(files);
        if (!ok.length) return A.toast('SM dosyası okunamadı: ' + (bad.join('; ') || 'dosya yok'), 7000);
        A.dialog(`<h3>Kategori ekle (TUNx)</h3><p class="muted" style="margin-top:0">“${esc(tn.info.name)}” turnuvasına ${ok.length} kategori eklenecek.</p>
          ${tunxRows(ok)}${bad.length ? `<div class="note warn">Okunamayan dosyalar atlanacak: ${esc(bad.join('; '))}</div>` : ''}
          <div class="row tight" style="margin-top:12px"><button class="b" id="ac_tok">Ekle</button><button class="b sec" data-close>Vazgeç</button></div>`, d2 => {
          $('#ac_tok', d2).onclick = async () => {
            await A.snap('tunx-kategori-ekleme');
            const cats = addTunxCats(tn, ok); DB.curCat = cats[0].id; A.save(); d2.close();
            A.toast(cats.length > 1 ? `${cats.length} kategori eklendi` : 'Kategori eklendi'); A.go(A.tnPath(tn, cats[0].id, 'rounds'));
          };
        });
      });
      $('#ac_ok', d).onclick = () => {
        const max = Math.round(+$('#ac_max', d).value) || null; const ref = Math.round(+$('#ac_ref', d).value) || yearOf(tn.info.date);
        const name = $('#ac_name', d).value.trim() || (max ? max + ' YAŞ VE ALTI' : 'Yeni kategori');
        const c = M.newCategory(M.uniqueName(tn, name), { kind: max ? 'age' : 'custom', ageMax: max, refYear: ref }); tn.cats.push(c);
        let n = 0; if (max && $('#ac_pull', d).checked) n = M.pullByAge(tn, c, { max, refYear: ref, copy: $('#ac_copy', d).checked });
        A.save(); d.close(); A.toast('Kategori eklendi' + (n ? ` (${n} sporcu getirildi)` : '')); A.go(A.tnPath(tn, c.id, 'spor'));
      };
    });
  });

  /* ------------------------------------------------------------- başlat */
  window.addEventListener('beforeunload', (e) => { if (window.esleApp) return; if (DB.dirty && Object.keys(DB.tournaments).length && (!DB.lastBackup || Date.now() - DB.lastBackup > 30 * 60000)) { e.preventDefault(); e.returnValue = ''; } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  S.fsInit(fsCb).then(() => A.render());
  A.render();
})();
