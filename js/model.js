/* Veri modeli v2: turnuva > kategoriler > sporcular. Saf mantık (UMD, node'da test edilir).
 * engine.js'e DOKUNMAZ; her kategori kendi {players,rounds,settings} üçlüsünü motora verir. */
(function (root) {
  'use strict';
  const E = root.Engine || (typeof require !== 'undefined' ? require('../engine.js') : null);
  const R = root.Rules || (typeof require !== 'undefined' ? require('./rules.js') : null);
  const Tm = root.Team || (typeof require !== 'undefined' ? require('./team.js') : null);
  const SCHEMA = 2;
  const ID_RE = /^[A-Za-z0-9_-]{3,40}$/;
  const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];

  function uid() {
    let r = '';
    try { const a = new Uint32Array(3); (root.crypto || require('crypto').webcrypto).getRandomValues(a); r = [...a].map(x => x.toString(36)).join(''); }
    catch (e) { r = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
    return 'x' + r.slice(0, 14) + Date.now().toString(36).slice(-4);
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ------------------------------------------------------------ yapılar */
  function emptyDB() {
    return { schema: SCHEMA, saved: 0, cur: null, curCat: null, lastBackup: 0, dirty: false,
      prefs: { tsfUrlTpl: '', fideUrlTpl: 'https://ratings.fide.com/profile/{fideNo}' }, tournaments: {}, teams: {} };
  }
  function newSettings() {
    return { rounds: null, roundsManual: false, byePoints: 1, initialWhite: true, double: null,
      pairMode: 'fide2026',    // 'fide2026' (FIDE Arbiter Manual 2026'ya birebir, varsayılan) | 'sm' (Swiss-Manager uyumlu, isteğe bağlı)
      tbUnplayed: 'fide2026',  // oynanmamış turlar: 'fide2026' (C.07 Madde 16, varsayılan) | 'sm' | 'fide' (eski)
      halfByeMax: 1,           // C.05 6.7(4): yarım puanlık bye bir sporcu için turnuva boyunca en çok bu kadar (0 = kapalı)
      tbKoyaLimit: 0,          // Koya limiti (14.5): yarım puanlık adımlarla %50 eşiğinin üstüne eklenir
      tbSwiss: E.DEFAULT_TB.swiss.slice(), tbBerger: E.DEFAULT_TB.berger.slice(),
      tbParams: E.defaultTbParams() };   // eşitlik bozma parametreleri (Swiss-Manager "Parametre değiştir"); eski kayıtlarda yoktur → önceki davranış
  }
  function newCategory(name, o) {
    o = o || {};
    return { id: uid(), name: name || 'Kategori', short: o.short || shortOf(name), kind: o.kind || 'custom', ageMax: o.ageMax == null ? null : o.ageMax,
      refYear: o.refYear || null, birthFrom: o.birthFrom || '', birthTo: o.birthTo || '', sex: o.sex === 'K' || o.sex === 'E' ? o.sex : null,
      settings: newSettings(), system: null, sysPref: null, started: false, bergerDrawn: false, skipNext: {},
      schedule: null, players: [], rounds: [] };   // schedule.defaultTime: Art. 6.7 default time (dk), null = belirtilmedi
  }
  function shortOf(name) {
    const m = /^(\S)\s+KATEGOR/i.exec(String(name || '').trim());
    return m ? m[1].toLocaleUpperCase('tr') : String(name || '').trim();
  }
  function newTournament(info) {
    const now = Date.now();
    return { id: uid(), created: now, updated: now, status: 'aktif',
      info: Object.assign({ name: 'Yeni Turnuva', date: '', dateEnd: '', place: '', arbiter: '', deputy: '', director: '', organizer: '', referees: '', web: '', email: '', tempo: '', federation: 'TUR', refYear: null }, info || {}),
      assets: {}, card: {}, cats: [] };
  }
  /** Kulüp: şablondaki tek alan. Eski veride ayrı 'il' vardı: boşsa il'i al, ikisi de doluysa 'Kulüp / İl' birleştir (veri kaybı yok). */
  function clubOf(o) {
    const c = String(o.club || '').trim(), il = String(o.il || '').trim();
    if (!il) return c; if (!c || c === il) return il;
    return (c + ' / ' + il).slice(0, 80);
  }
  function newPlayer(o) {
    o = o || {};
    const id = o.id || uid();
    return { id, kisiId: o.kisiId || id, no: 0, firstname: String(o.firstname != null ? o.firstname : (o.ad || '')).trim(), surname: String(o.surname != null ? o.surname : (o.soyad || '')).trim(),   // ad/soyad: eski kayıtlardan göç title: o.title || '',
      rating: +o.rating || 0, elo: +o.elo || 0, birthDate: o.birthDate || '', birthYear: +o.birthYear || '',
      female: o.female == null ? null : !!o.female, club: clubOf(o), fed: o.fed || '', fideNo: o.fideNo || '',
      kulupNo: o.kulupNo == null ? '' : String(o.kulupNo), tip: o.tip || '', kaynak: o.kaynak || '', atitle: o.atitle || '',
      tc: o.tc || '', tel: o.tel || '', email: o.email || '', src: o.src || { gr: '', row: 0 },
      status: 'active', joinRound: 1, wdFrom: null, wdNote: '', ratingLog: [] };
  }

  /* ------------------------------------------------------------ kategori yardımcıları */
  const n2 = (c) => c.players.length;
  const stateOf = (c) => ({ players: c.players, rounds: c.rounds, settings: c.settings, system: c.system });
  const effDouble = (c) => (c.settings.double == null ? R.autoDouble(n2(c)) : !!c.settings.double);   // null = otomatik (3-4 sporcu çift devre)
  const suggest = (c) => R.suggestRounds(n2(c), c.settings.double);
  function sysOf(c) { return c.system || c.sysPref || (n2(c) > R.BERGER_MAX ? 'swiss' : 'berger'); }
  function totalRounds(c) {
    if (sysOf(c) === 'berger') return R.bergerRounds(n2(c), effDouble(c));
    return +c.settings.rounds || 0;
  }
  function completedRounds(c) {
    let k = 0;
    for (const r of c.rounds) { if (r.pairings.length && r.pairings.every(p => p.result)) k++; else break; }
    return k;
  }
  /** Tur sayısı: hakem elle değiştirmediyse (ve başlamadıysa) öneriyle güncellenir. */
  function recalcRounds(c) {
    if (c.started || c.settings.roundsManual) return;
    const s = suggest(c), n = n2(c);
    let r = s.rounds;
    if (sysOf(c) === 'swiss' && s.system === 'berger') r = Math.min(5, n - 1);
    c.settings.rounds = r;
  }
  /** C.04.1:3: PAB puanı turnuva boyunca sabittir; eşlendirme başladıktan sonra değiştirilemez (geçmiş turlar geriye dönük değişmesin). */
  function setByePoints(c, v) {
    v = +v;
    if (![0, 0.5, 1].includes(v)) throw new Error('Bye puanı 0, ½ veya 1 olmalıdır.');
    if (c.rounds.length) throw new Error('Bye (PAB) puanı eşlendirme başladıktan sonra değiştirilemez (C.04.1:3).');
    c.settings.byePoints = v;
  }
  function setRounds(c, v) {
    v = +v;
    if (!Number.isInteger(v)) throw new Error('Tur sayısı tam sayı olmalıdır (örn. 5).');
    if (!(v >= 1 && v <= 30)) throw new Error('Tur sayısı 1 ile 30 arasında olmalıdır.');
    if (c.system === 'berger' && c.started) throw new Error('Berger turnuvasında tur sayısı sporcu sayısına bağlıdır, değiştirilemez.');
    if (v < c.rounds.length) throw new Error('Tur sayısı, eşlendirilmiş tur sayısından (' + c.rounds.length + ') az olamaz.');
    c.settings.rounds = v; c.settings.roundsManual = true;
  }
  function resetRounds(c) {
    if (c.system === 'swiss' && c.rounds.length) { const sg = R.suggestRounds(n2(c)); if (sg && sg.rounds != null && sg.rounds < c.rounds.length) throw new Error('Öneri (' + sg.rounds + ') eşlendirilmiş tur sayısından az; öneriye dönülemez.'); }
    c.settings.roundsManual = false; const st = c.started; c.started = false; try { recalcRounds(c); } finally { c.started = st; } }
  /** Sistem seçimi (başlamadan önce): swiss n>=6, berger n<=8. */
  function setSystem(c, sys) {
    if (c.started) throw new Error('Turnuva başladıktan sonra sistem değiştirilemez.');
    const n = n2(c);
    if (sys === 'berger' && n > R.BERGER_MAX) throw new Error('Berger sistemi en çok ' + R.BERGER_MAX + ' sporcu için kullanılır.');
    if (sys === 'swiss' && n < 6) throw new Error('İsviçre sistemi en az 6 sporcu için seçilebilir.');
    c.sysPref = sys; resetRounds(c);
  }
  function renumber(c) {
    E.sortStartingList(c.players).forEach((p, i) => { p.no = i + 1; });
    c.players.sort((a, b) => a.no - b.no);
  }
  const canDelete = (c) => c.rounds.length === 0;
  const canAddPlayer = (c) => !c.started || (c.system === 'swiss' && c.rounds.length <= 1);

  /* Sürüm sınırları (Google Play sürümü: kategori başına en çok 10 sporcu). null = sınırsız. */
  const LIMITS = { players: null };
  const setLimits = (o) => { LIMITS.players = o && +o.players > 0 ? +o.players : null; };
  const limitMsg = () => 'Bu sürüm kategori başına en çok ' + LIMITS.players + ' sporcuyu destekler.';
  function checkRoom(c, n) { if (LIMITS.players && c.players.length + n > LIMITS.players) throw new Error(limitMsg() + ' Bu kategoride ' + c.players.length + ' sporcu var' + (n > 1 ? ', ' + n + ' sporcu eklenemedi.' : '.')); }
  function addPlayers(c, list) {
    checkRoom(c, list.length);
    let late = 0;
    const jr = c.started ? c.rounds.length + 1 : 1;
    list.forEach(p => {
      const q = (p.status && p.no !== undefined && p.joinRound) ? p : newPlayer(p);
      q.joinRound = c.started && c.rounds.length >= 1 ? jr : 1;
      if (q.joinRound > 1) late++;
      q.no = 0; c.players.push(q);
    });
    if (!c.started) c.bergerDrawn = false;
    renumber(c); recalcRounds(c);
    return late;
  }
  /** 1. tur eşlendi ama henüz tamamlanmadı (2. tur eşlenmedi) iken gelen sporcu: mevcut eşlendirme BOZULMAZ, sporcu listenin sonuna eklenir
   *  (son başlangıç numarası, yeniden numaralama yok). 1. turda bye'daki sporcu varsa yeni sporcuyla yeni bir masaya oturur;
   *  bye yoksa sporcu 1. turu oynamamış (puansız) sayılır. */
  const round1Open = (c) => c.started && c.system === 'swiss' && c.rounds.length === 1 && c.rounds[0].pairings.some(x => !x.result);
  function addToRound1(c, p) {
    if (!round1Open(c)) throw new Error('1. tura ekleme yalnızca 1. tur eşlendikten sonra, 1. turun sonuçları tamamlanmadan yapılabilir.');
    const rd = c.rounds[0], bi = rd.byes.findIndex(b => b.type === 'bye');
    checkRoom(c, 1);
    const q = (p.status && p.no !== undefined && p.joinRound) ? p : newPlayer(p);
    q.joinRound = 1; q.no = c.players.reduce((m, x) => Math.max(m, x.no), 0) + 1; c.players.push(q);
    if (bi >= 0) {
      const byeP = c.players.find(x => x.id === rd.byes[bi].p);
      const qWhite = byeP.no % 2 === 0 ? !!c.settings.initialWhite : !c.settings.initialWhite;   // bye'daki sporcu başlangıç rengi kuralına göre
      rd.byes.splice(bi, 1);
      rd.pairings.push({ board: rd.pairings.length + 1, w: qWhite ? q.id : byeP.id, b: qWhite ? byeP.id : q.id, result: null });
      rd.notes = (rd.notes || []).concat(`${q.firstname} ${q.surname}: geç geldi, listenin sonuna eklendi; 1. turda bye’daki sporcuyla eşleştirildi.`);
    } else {
      rd.byes.push({ p: q.id, type: 'zero' });
      rd.notes = (rd.notes || []).concat(`${q.firstname} ${q.surname}: geç geldi, listenin sonuna eklendi; 1. turda eşleşecek rakip yok (puansız).`);
    }
    recalcRounds(c); return bi >= 0 ? 'bye' : 'zero';
  }
  /** Sporcu ekleme hangi aşamada: 'before' (başlamadı), 'round1' (1. tur sürüyor), 'round2' (1. tur bitti, 2. tur eşlenmedi), null (kapalı) */
  function addStage(c) {
    if (!c.started) return 'before';
    if (c.system !== 'swiss') return null;
    if (c.rounds.length === 1) return round1Open(c) ? 'round1' : 'round2';
    return c.rounds.length === 0 ? 'before' : null;
  }
  /** Toplu silme: yalnız hiç eşlendirme yokken. */
  function deletePlayers(c, ids) {
    if (!canDelete(c)) throw new Error('Eşleştirme yapıldıktan sonra sporcu silinemez; "Turnuvadan çek" kullanın.');
    const set = new Set(ids), n = c.players.length;
    c.players = c.players.filter(p => !set.has(p.id));
    const k = n - c.players.length;
    if (k) { c.bergerDrawn = false; renumber(c); recalcRounds(c); }
    return k;
  }
  /** Başlangıç sıralamasını tümüyle yeniden yapar (UKD/ELO → unvan → soyad A–Z); yalnız İsviçre'de ve ilk eşlendirmeden önce. */
  /** C.04.2:2.3: başlangıç sıralaması (TPN) düzeltmesi, 4. tur eşlenene kadar yapılabilir (İsviçre). */
  const canReorder = (c) => c.rounds.length <= 3 && sysOf(c) !== 'berger';
  function resortStart(c) {
    if (!canReorder(c)) throw new Error('Başlangıç sıralaması yalnızca İsviçre sisteminde ve 4. tur eşlenmeden önce yenilenebilir (C.04.2:2.3).');
    const before = new Map(c.players.map(p => [p.id, p.no]));
    renumber(c);
    return c.players.filter(p => before.get(p.id) !== p.no).map(p => ({ id: p.id, from: before.get(p.id), to: p.no }));   // değişen numaralar (oyuncuları bilgilendirmek için)
  }
  /** Ad/soyad ayrımını toplu düzeltir. 'soyadad': kayıt "SOYAD AD" sırasıyla yazılmış → ilk sözcük soyad, kalanı ad. 'swap': ad ↔ soyad yer değiştirir. */
  function fixNames(c, mode, ids) {
    const set = ids && ids.length ? new Set(ids) : null; let k = 0;
    c.players.forEach(p => {
      if (set && !set.has(p.id)) return;
      const full = [p.firstname, p.surname].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
      let ad, soyad;
      if (mode === 'swap') { ad = p.surname; soyad = p.firstname; }
      else { if (full.length < 2) return; soyad = full[0]; ad = full.slice(1).join(' '); }
      if (ad !== p.firstname || soyad !== p.surname) { p.firstname = ad; p.surname = soyad; k++; }
    });
    if (k && canReorder(c)) renumber(c);
    return k;
  }
  function deletePlayer(c, id) {
    if (!canDelete(c)) throw new Error('Eşleştirme yapıldıktan sonra sporcu silinemez; "Turnuvadan çek" kullanın.');
    const i = c.players.findIndex(p => p.id === id);
    if (i < 0) throw new Error('Sporcu bulunamadı.');
    c.players.splice(i, 1);
    c.bergerDrawn = false; renumber(c); recalcRounds(c);
  }


  /* ------------------------------------------------------------ başlat / eşleştir */
  function drawBerger(c, rnd) {
    rnd = rnd || Math.random;
    const ids = c.players.map(p => p.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    ids.forEach((id, i) => { c.players.find(p => p.id === id).no = i + 1; });
    c.players.sort((a, b) => a.no - b.no); c.bergerDrawn = true;
  }
  function buildBerger(c) {
    const tab = E.bergerTable(n2(c), effDouble(c));
    const byNo = new Map(c.players.map(p => [p.no, p.id]));
    c.rounds = tab.map(r => {
      const pairings = [], byes = [];
      r.forEach(p => { if (p.bye) byes.push({ p: byNo.get(p.bye), type: 'zero', rest: true }); else pairings.push({ board: pairings.length + 1, w: byNo.get(p.w), b: byNo.get(p.b), result: null }); });
      return { pairings, byes };
    });
  }
  /** Kategoriyi başlat: sistem kilitlenir. İsviçre'de tur oluşturmaz; Berger'de tüm tabloyu üretir. */
  function startCategory(c, rnd) {
    const n = n2(c);
    if (n < 3) throw new Error('En az 3 sporcu gerekir.');
    const sys = sysOf(c);
    if (sys === 'swiss' && !(totalRounds(c) >= 1)) throw new Error('Tur sayısı girilmemiş. Bu sporcu sayısı için öneri yok; tur sayısını elle girin.');
    c.system = sys;
    if (sys === 'swiss') renumber(c);
    else { if (!c.bergerDrawn) drawBerger(c, rnd); buildBerger(c); }
    c.started = true;
  }
  function unstartCategory(c) {
    if (c.rounds.some(r => r.pairings.some(p => p.result))) throw new Error('Sonuç girilmiş; başlatma geri alınamaz.');
    c.started = false; c.rounds = []; c.system = null;
  }
  /** İsviçre: round. turu eşleştirir (motor: E.pairSwiss). */
  /** Son turda hükmen yenik (gelmedi: -/+ , +/- veya -/-) sonuç alan, 'sadece bu tur' işaretli olmayan aktif sporcular (İsviçre). */
  function noShows(c) {
    if (c.system !== 'swiss' || !c.rounds.length) return [];
    const last = c.rounds[c.rounds.length - 1], out = [];
    last.pairings.forEach(pr => [[pr.w, '-+'], [pr.b, '+-']].forEach(([id, loss]) => {
      if ((pr.result === loss || pr.result === '--') && !String(pr.auto || '').startsWith('once:')) {
        const p = c.players.find(x => x.id === id); if (p && p.status !== 'withdrawn' && !out.includes(p)) out.push(p);
      }
    }));
    return out;
  }
  function pairRound(c, round) {
    /* Dilekçe vermeden hükmen yenik gelmeyen sporcu çekilmiş sayılır ve eşlendirmeden çıkarılır; dilekçesi olan (c.excuse) oynamaya devam eder. */
    const autoWd = noShows(c).filter(p => !(c.excuse && c.excuse[p.id]));
    autoWd.forEach(p => withdrawPlayer(c, p.id, { mode: 'next', note: 'Son turda hükmen yenik (gelmedi), dilekçe yok' }));
    const skip = Object.keys(c.skipNext || {}).filter(id => { const p = c.players.find(x => x.id === id); return p && p.status !== 'withdrawn' && (p.joinRound || 1) <= round; });
    const rd = { pairings: [], byes: [], skip };
    c.rounds.push(rd);
    try {
      const res = E.pairSwiss(stateOf(c), { round, totalRounds: totalRounds(c), initialWhite: c.settings.initialWhite });
      rd.pairings = res.pairs;
      skip.forEach(id => rd.byes.push({ p: id, type: c.skipNext[id] === 'half' ? 'half' : 'zero' }));
      if (res.bye) rd.byes.push({ p: res.bye, type: 'bye', pts: c.settings.byePoints != null ? +c.settings.byePoints : 1 });   // pts: o turdaki PAB puanı kayda geçer
      rd.notes = (res.notes || []).slice(); c.skipNext = {}; c.excuse = {};
      if (res.explain) rd.explain = res.explain;   // C.04.1:9 'neden bu eşleşme' (geriye uyumlu ek alan)
      rd.autoWd = autoWd.map(p => p.id);
      autoWd.forEach(p => rd.notes.push(`${p.firstname} ${p.surname}: son turda hükmen yenik (gelmedi, dilekçe yok) – çekilmiş sayıldı, eşlendirmeye alınmadı.`));
      return res;
    } catch (e) { c.rounds.pop(); autoWd.forEach(p => { try { reactivatePlayer(c, p.id); } catch (x) { /* yut */ } }); throw e; }
  }
  function setResult(c, r, i, val) {
    const pr = c.rounds[r - 1].pairings[i];
    pr.result = pr.result === val ? null : val; delete pr.auto;
    return pr;
  }

  /** Yarım puanlık bye sayısı (geçmişte kayıtlı + bekleyen) */
  function halfByeCount(c, pid) {
    let k = 0;
    c.rounds.forEach(rd => (rd.byes || []).forEach(b => { if (b.p === pid && b.type === 'half') k++; }));
    if (c.skipNext && c.skipNext[pid] === 'half') k++;
    return k;
  }
  /** Sıradaki turu atlama işareti: 'zero' (0 puan) | 'half' (½ puan; C.05 6.7(4) uyarınca en çok settings.halfByeMax kez). */
  function markSkip(c, pid, type) {
    if (type !== 'half' && type !== 'zero') throw new Error('Geçersiz tür.');
    c.skipNext = c.skipNext || {};
    if (type === 'half') {
      const mx = c.settings.halfByeMax == null ? 1 : +c.settings.halfByeMax;
      const had = halfByeCount(c, pid) - (c.skipNext[pid] === 'half' ? 1 : 0);
      if (had >= mx) throw new Error('Yarım puanlık bye bir sporcu için turnuva boyunca en çok ' + mx + ' kez verilebilir (C.05 6.7(4)).');
    }
    c.skipNext[pid] = type;
  }
  /** C.05 6.7(3): oyunsuz kalan iki sporcuyu (hakem ve iki sporcunun onayıyla) son turda eşleştirir. Daha önce oynadılarsa reddedilir. */
  function addExtraPairing(c, round, idA, idB) {
    if (c.system !== 'swiss') throw new Error('Yalnız İsviçre sisteminde.');
    if (round !== c.rounds.length) throw new Error('Yalnız en son eşlenen tura eklenebilir.');
    const rd = c.rounds[round - 1];
    if (!rd.pairings.some(x => !x.result)) throw new Error('Tur tamamlanmış; eşleşme eklenemez.');
    if (idA === idB) throw new Error('İki farklı sporcu seçin.');
    const free = freeAfterStart(c, round);
    if (!free.some(p => p.id === idA) || !free.some(p => p.id === idB)) throw new Error('Seçilen sporcular bu turda oyunsuz değil.');
    const hist = E.buildHistory(stateOf(c), round - 1);
    const a = c.players.find(p => p.id === idA), b = c.players.find(p => p.id === idB);
    if ((hist.get(idA) || []).some(x => x.kind === 'game' && x.opp === idB)) throw new Error('Bu iki sporcu daha önce oynadı.');
    const col = E.colorFor(stateOf(c), idA, idB, c.settings.initialWhite, round - 1);
    rd.byes = (rd.byes || []).filter(x => x.p !== idA && x.p !== idB);
    rd.skip = (rd.skip || []).filter(x => x !== idA && x !== idB);
    rd.pairings.push({ board: rd.pairings.length + 1, w: col.w, b: col.b, result: null, auto: 'extra' });
    rd.notes = (rd.notes || []).concat('6.7(3): ' + a.firstname + ' ' + a.surname + ' – ' + b.firstname + ' ' + b.surname + ' hakem ve iki sporcunun onayıyla eşleştirildi.');
    return rd.pairings[rd.pairings.length - 1];
  }
  /** Son turda oyunsuz kalan sporcular (bye/0/yarım bye alan ya da hiç kaydı olmayan, çekilmemiş). */
  function freeAfterStart(c, round) {
    const rd = c.rounds[round - 1]; if (!rd) return [];
    const played = new Set(); rd.pairings.forEach(x => { played.add(x.w); played.add(x.b); });
    return c.players.filter(p => !played.has(p.id) && (p.joinRound || 1) <= round && p.status !== 'withdrawn' && !(rd.byes || []).some(x => x.p === p.id && x.rest));
  }

  /* ------------------------------------------------------------ çekilme */
  const FORFEIT_LOSS = (isWhite) => (isWhite ? '-+' : '+-');   // sporcu aleyhine hükmen
  /** mode: 'next' = sonraki turdan itibaren, 'now' = bu turdan itibaren (bu turdaki sonuçsuz eşleşme hükmen). */
  function withdrawPlayer(c, pid, o) {
    o = o || {};
    const p = c.players.find(x => x.id === pid);
    if (!p) throw new Error('Sporcu bulunamadı.');
    if (p.status === 'withdrawn') throw new Error('Sporcu zaten turnuvadan çekilmiş.');
    if (!c.started) throw new Error('Turnuva başlamadan sporcu silinebilir; çekilme için önce turnuva başlamalıdır.');
    const mode = o.mode === 'now' ? 'now' : o.mode === 'once' ? 'once' : 'next';
    let wdFrom, forfeited = 0;
    if (mode === 'once') {   // yalnız bu tur: bu turdaki sonuçsuz eşleşme hükmen, sporcu aktif kalır
      const rd = c.system === 'berger' ? c.rounds[completedRounds(c)] : c.rounds[c.rounds.length - 1];
      const pr = rd && rd.pairings.find(x => (x.w === pid || x.b === pid) && !x.result);
      if (!pr && c.system !== 'berger') {   // sonuçlar tamam, sıradaki tur henüz eşlenmedi: sporcu yalnız sıradaki turu atlar
        const st = o.skipType === 'half' ? 'half' : 'zero';          // C.05 6.7(4): tür doğrudan seçilir (PAB puanından türetilmez)
        markSkip(c, pid, st);
        return { wdFrom: c.rounds.length + 1, forfeited: 0, once: true, skipped: true };
      }
      if (!pr) throw new Error('Bu turda sonuçsuz eşleşmesi yok.');
      pr.result = FORFEIT_LOSS(pr.w === pid); pr.auto = 'once:' + pid;
      return { wdFrom: c.rounds.indexOf(rd) + 1, forfeited: 1, once: true };
    }
    if (c.system === 'berger') {
      const cr = completedRounds(c);
      const from = mode === 'now' ? cr + 1 : cr + 2;
      c.rounds.forEach((rd, i) => {
        if (i + 1 < from) return;
        rd.pairings.forEach(pr => {
          if ((pr.w === pid || pr.b === pid) && !pr.result) { pr.result = FORFEIT_LOSS(pr.w === pid); pr.auto = 'wd:' + pid; forfeited++; }
        });
      });
      wdFrom = from;
    } else {
      const last = c.rounds[c.rounds.length - 1];
      if (mode === 'now' && last) {
        const pr = last.pairings.find(x => (x.w === pid || x.b === pid) && !x.result);
        if (pr) {
          pr.result = FORFEIT_LOSS(pr.w === pid); pr.auto = 'wd:' + pid; forfeited++;
          wdFrom = c.rounds.length;
        } else wdFrom = c.rounds.length + 1;
      } else wdFrom = c.rounds.length + 1;
      if (c.skipNext) delete c.skipNext[pid];
    }
    p.status = 'withdrawn'; p.wdFrom = wdFrom; p.wdRound = wdFrom - 1; p.wdNote = String(o.note || '').slice(0, 200);
    return { wdFrom, forfeited };
  }
  function reactivatePlayer(c, pid) {
    const p = c.players.find(x => x.id === pid);
    if (!p || p.status !== 'withdrawn') throw new Error('Sporcu çekilmiş durumda değil.');
    p.status = 'active'; p.wdFrom = null; delete p.wdRound; p.wdNote = '';
    let cleared = 0;
    c.rounds.forEach(rd => rd.pairings.forEach(pr => { if (pr.auto === 'wd:' + pid) { pr.result = null; delete pr.auto; cleared++; } }));
    return { cleared };
  }

  /* ------------------------------------------------------------ kategorileme */
  const GR_NONE = 'KATEGORİSİZ';
  /** Gr sütununa göre gruplar + elle girilen yaş sınırı grupları.
   *  o: { refYear, ageMaxes:[8,10], copy:false, stay:Set(playerId) -> yaş grubuna taşınmayacaklar } */
  function categorize(players, o) {
    o = o || {};
    const ages = (o.ageMaxes || []).slice().sort((a, b) => a - b);
    const ref = o.refYear || R.seasonYear('');
    const stay = o.stay || new Set();
    const grMap = new Map(), ageMap = new Map(ages.map(m => [m, []]));
    let noBirth = 0;
    const moved = {};
    for (const p of players) {
      const gr = (p.src && p.src.gr || '').trim() || GR_NONE;
      let toGr = true;
      if (ages.length && !stay.has(p.id)) {
        if (!p.birthYear) noBirth++;
        else {
          const fit = ages.filter(m => R.inAgeGroup(p.birthYear, ref, m));
          if (fit.length) {
            if (o.copy) fit.forEach(m => ageMap.get(m).push(p));
            else { ageMap.get(fit[0]).push(p); toGr = false; }
            (moved[fit[0]] = moved[fit[0]] || {})[gr] = ((moved[fit[0]] || {})[gr] || 0) + 1;
          }
        }
      }
      if (toGr) { if (!grMap.has(gr)) grMap.set(gr, []); grMap.get(gr).push(p); }
    }
    const cats = [];
    for (const [name, ps] of grMap) cats.push({ key: 'gr:' + name, name, short: shortOf(name), kind: 'gr', ageMax: null, players: ps });
    for (const m of ages) cats.push({ key: 'age:' + m, name: m + ' YAŞ VE ALTI', short: m + ' YAŞ', kind: 'age', ageMax: m, refYear: ref, players: ageMap.get(m) });
    return { cats, noBirth, moved };
  }
  /* ------------------------------------------------------------ yönerge kategorileri (doğum aralığı + cinsiyet) */
  const foldK = (s) => String(s == null ? '' : s).replace(/[İIıi]/g, 'i').toLowerCase().replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  /** Metinde kız/kadın ya da erkek kategorisi geçiyor mu: 'K' | 'E' | null (genel). */
  function sexOfText(s) {
    const w = ' ' + String(s || '').toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜ0-9]+/g, ' ') + ' ';
    if (/ (KIZ|KIZLAR|KADIN|KADINLAR|BAYAN|BAYANLAR) /.test(w)) return 'K';
    if (/ (ERKEK|ERKEKLER) /.test(w)) return 'E';
    return null;
  }
  /** Yönerge ayrıştırıcısının kategorileri -> sihirbaz kategorileri: her biri ayrı anahtar, doğum başlangıç/bitiş tarihi ve cinsiyet. */
  function yonCats(list) {
    return (list || []).map((c, i) => ({ key: 'y:' + i, name: String(c.name || 'Kategori').slice(0, 40), ageMax: c.ageMax == null ? null : c.ageMax,
      birthFrom: c.minYear ? c.minYear + '-01-01' : '', birthTo: c.maxYear ? c.maxYear + '-12-31' : '', sex: sexOfText(c.name) || sexOfText(c.crit) }));
  }
  /** Sporcu kategoriye uyuyor mu. age/sex: true | false | null (bilgi yok). ok = açıkça uymayan bir şey yok. */
  function catFit(p, c) {
    let age = null;
    if (c.birthFrom || c.birthTo) {
      if (p.birthDate) age = (!c.birthFrom || p.birthDate >= c.birthFrom) && (!c.birthTo || p.birthDate <= c.birthTo);
      else if (p.birthYear) { const y = +p.birthYear; age = (!c.birthFrom || y >= +c.birthFrom.slice(0, 4)) && (!c.birthTo || y <= +c.birthTo.slice(0, 4)); }
    }
    let sex = null;
    if (c.sex === 'K' && p.female != null) sex = p.female === true;
    else if (c.sex === 'E' && p.female != null) sex = p.female === false;
    return { age, sex, ok: age !== false && sex !== false };
  }
  const catKeyName = (n) => foldK(n).replace(/kategorisi?$/, '').replace(/veal(t|d)i$/, '');
  /** Bir Excel dosyasının sporcuları için kategori önerisi (yalnız öneri; hakem onaylar).
   *  Öncelik: Gr sütunu kategori adıyla eşleşiyor > dosya adında kategori adı geçiyor > sporcuların doğum tarihi/cinsiyeti uyuyor.
   *  o: { fileName, taken: Set(key) başka dosyaya eşlenmiş kategoriler } -> { best, free, scores:[{key, fit, out, score}] } */
  function suggestCat(players, cats, o) {
    o = o || {}; const taken = o.taken || new Set();
    const fn = foldK(String(o.fileName || '').replace(/\.[a-z0-9]+$/i, ''));
    const grs = players.map(p => catKeyName(p.src && p.src.gr)).filter(Boolean);
    const allF = players.length > 0 && players.every(p => p.female === true), anyM = players.some(p => p.female === false);
    const scores = cats.map(c => {
      const cn = catKeyName(c.name); let fit = 0, out = 0;
      players.forEach(p => { if (catFit(p, c).ok) fit++; else out++; });
      const grHit = !!cn && grs.length > 0 && grs.filter(g => g === cn).length * 2 > grs.length;
      const nameHit = !!cn && fn.includes(cn);
      let score = (grHit ? 10000 : 0) + (nameHit ? 2000 + cn.length * 100 : 0) + (players.length && !out ? 100 : 0) + fit * 2 - out * 5;
      if (c.sex === 'K' && allF) score += 50;
      if (!c.sex && anyM) score += 10;
      return { key: c.key, fit, out, score, grHit, nameHit };
    });
    const ord = scores.slice().sort((a, b) => b.score - a.score);
    const best = ord[0] || null;
    const free = ord.find(s => !taken.has(s.key) && (s.grHit || s.nameHit || (s.fit > 0 && !s.out))) || null;
    return { best, free, scores };
  }
  /** Elle eklenen tek sporcu için yönerge kategorisi: Gr adı eşleşirse o; değilse doğum tarihi (ve cinsiyet) kesin uyan kategori. Kız sporcu için kız kategorisi önce. */
  function placeInCat(p, cats) {
    const g = catKeyName(p.src && p.src.gr);
    const byName = g && cats.find(c => catKeyName(c.name) === g); if (byName) return byName.key;
    const fits = cats.filter(c => { const f = catFit(p, c); return f.ok && f.age === true; });
    if (!fits.length) return null;
    const pick = (p.female === true && fits.find(c => c.sex === 'K')) || fits.find(c => !c.sex) || fits[0];
    return pick.key;
  }

  function uniqueName(tn, name, exceptId) {
    const used = new Set(tn.cats.filter(c => c.id !== exceptId).map(c => c.name.toLocaleLowerCase('tr')));
    let n = String(name || 'Kategori').trim().slice(0, 40) || 'Kategori', k = 2, base = n;
    while (used.has(n.toLocaleLowerCase('tr'))) n = base + ' (' + (k++) + ')';
    return n;
  }
  /** specs: [{name,short,kind,ageMax,refYear,players:[ham sporcu]}] -> turnuvaya kategori olarak ekler (sporcular kopyalanır). */
  function addCategoriesTo(tn, specs) {
    if (LIMITS.players) { const big = specs.find(s => s.players.length > LIMITS.players); if (big) throw new Error(limitMsg() + ' “' + big.name + '” kategorisinde ' + big.players.length + ' sporcu var.'); }
    for (const s of specs) {
      const c = newCategory(uniqueName(tn, s.name), { kind: s.kind, ageMax: s.ageMax, refYear: s.refYear, short: s.short, birthFrom: s.birthFrom, birthTo: s.birthTo, sex: s.sex });
      c.short = c.short || c.name;
      tn.cats.push(c);
      const ps = s.players.map(raw => { if (!raw.kisiId) raw.kisiId = raw.id || uid(); return newPlayer(Object.assign({}, raw, { id: undefined })); });
      addPlayers(c, ps);
    }
    return tn;
  }

  /* ------------------------------------------------------------ kategori işlemleri */
  function deleteCategory(tn, cid) {
    const c = tn.cats.find(x => x.id === cid);
    if (!c) throw new Error('Kategori bulunamadı.');
    if (!canDelete(c)) throw new Error('Eşleştirmesi yapılmış kategori silinemez.');
    tn.cats.splice(tn.cats.indexOf(c), 1);
  }
  function movePlayer(tn, fromId, pid, toId) {
    const a = tn.cats.find(x => x.id === fromId), b = tn.cats.find(x => x.id === toId);
    if (!a || !b || a === b) throw new Error('Kategori seçimi geçersiz.');
    if (a.rounds.length || b.rounds.length) throw new Error('Kategorilerden birinde eşleştirme yapılmış; sporcu taşınamaz.');
    const i = a.players.findIndex(p => p.id === pid);
    if (i < 0) throw new Error('Sporcu bulunamadı.');
    checkRoom(b, 1);
    const [p] = a.players.splice(i, 1);
    a.bergerDrawn = false; renumber(a); recalcRounds(a);
    p.no = 0; b.players.push(p); b.bergerDrawn = false; renumber(b); recalcRounds(b);
  }
  /** Mevcut kategorilerden yaşa uyan sporcuları hedef kategoriye taşır/kopyalar (yalnız eşleştirmesi başlamamışlar). */
  function pullByAge(tn, cat, o) {
    const ref = o.refYear || tn.info.refYear || R.seasonYear(tn.info.date);
    let cnt = 0;
    if (cat.rounds.length) throw new Error('Hedef kategoride eşleştirme yapılmış.');
    const have = new Set(cat.players.map(p => p.kisiId));
    for (const src of tn.cats) {
      if (src === cat || src.rounds.length) continue;
      for (const p of src.players.slice()) {
        if (p.status !== 'active' || have.has(p.kisiId) || !R.inAgeGroup(p.birthYear, ref, o.max)) continue;
        if (LIMITS.players && cat.players.length >= LIMITS.players) throw new Error(limitMsg() + ' ' + cnt + ' sporcu alındı, kalanlar alınamadı.');
        if (o.copy) { const q = clone(p); q.id = uid(); q.no = 0; q.joinRound = 1; q.ratingLog = []; addPlayers(cat, [q]); }
        else { src.players.splice(src.players.indexOf(p), 1); src.bergerDrawn = false; renumber(src); recalcRounds(src); p.no = 0; addPlayers(cat, [p]); }
        have.add(p.kisiId); cnt++;
      }
    }
    return cnt;
  }

  /* ------------------------------------------------------------ durum / arşiv */
  function setStatus(tn, st) {
    if (!['aktif', 'tamamlandi', 'arsiv'].includes(st)) throw new Error('Geçersiz durum.');
    tn.status = st; tn.updated = Date.now();
    if (st === 'tamamlandi') tn.completedAt = Date.now();
    if (st === 'arsiv') tn.archivedAt = Date.now();
    if (st === 'aktif') { delete tn.archivedAt; delete tn.completedAt; }
  }
  const allDone = (tn) => tn.cats.length > 0 && tn.cats.every(c => c.started && totalRounds(c) > 0 && completedRounds(c) >= totalRounds(c));
  /* Ana sayfa / Takım listesi: varsayılan son n kayıt; all=true ise hepsi */
  const pickRecent = (list, all, n) => (all ? list.slice() : list.slice(0, n || 10));
  const countPlayers = (tn) => tn.cats.reduce((s, c) => s + c.players.length, 0);

  /* ------------------------------------------------------------ KVKK */
  function stripPII(db) {
    const d = clone(db);
    for (const t of Object.values(d.tournaments)) for (const c of t.cats) for (const p of c.players) { p.tc = ''; p.tel = ''; p.email = ''; }
    for (const t of Object.values(d.teams || {})) for (const m of t.teams) { m.tel = ''; for (const p of m.players) p.tc = ''; }
    return d;
  }
  const maskTC = (s) => { s = String(s || ''); return s.length >= 6 ? s.slice(0, 3) + '*'.repeat(s.length - 5) + s.slice(-2) : (s ? '***' : ''); };

  /* ------------------------------------------------------------ göç + doğrulama */
  function scanKeys(o, depth) {
    if (depth > 12) throw new Error('Veri çok derin iç içe.');
    if (Array.isArray(o)) { for (const x of o) scanKeys(x, depth + 1); return; }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (BAD_KEYS.includes(k)) throw new Error('Geçersiz anahtar bulundu: ' + k); scanKeys(o[k], depth + 1); }
  }
  function fixPlayer(p) {
    const q = newPlayer(p);
    q.id = ID_RE.test(String(p.id)) ? String(p.id) : uid();
    q.kisiId = ID_RE.test(String(p.kisiId)) ? String(p.kisiId) : q.id;
    q.no = +p.no || 0; q.status = p.status === 'withdrawn' ? 'withdrawn' : 'active'; q.joinRound = +p.joinRound || 1;
    q.wdFrom = p.wdFrom == null ? null : +p.wdFrom; if (p.wdRound != null) q.wdRound = +p.wdRound;
    if (p.tbManual != null && p.tbManual !== '' && isFinite(+p.tbManual)) q.tbManual = +p.tbManual;
    q.wdNote = String(p.wdNote || ''); q.ratingLog = Array.isArray(p.ratingLog) ? p.ratingLog.slice(0, 50) : [];
    ['firstname', 'surname', 'email', 'title', 'club', 'fed', 'fideNo', 'kulupNo', 'tip', 'kaynak', 'atitle', 'tc', 'tel', 'birthDate'].forEach(k => { q[k] = String(q[k] == null ? '' : q[k]).slice(0, 200); });
    return q;
  }
  function fixCat(c) {
    const base = newCategory(String(c.name || 'Kategori').slice(0, 40), c);
    const o = Object.assign(base, c);
    o.id = ID_RE.test(String(c.id)) ? String(c.id) : uid();
    o.settings = Object.assign(newSettings(), c.settings || {});
    if (o.settings.tbUnplayed === 'fide') o.settings.tbUnplayed = 'fide2026';   // eski “FIDE sanal rakip” seçeneği kaldırıldı
    if (!(c.settings && c.settings.tbParams && typeof c.settings.tbParams === 'object')) delete o.settings.tbParams;   // eski kayıt: parametresiz (önceki davranış korunur)
    ['tbSwiss', 'tbBerger'].forEach(k => { if (!Array.isArray(o.settings[k])) o.settings[k] = E.DEFAULT_TB[k === 'tbSwiss' ? 'swiss' : 'berger'].slice(); });
    // TSF belgesi (26/11/2026): eski varsayılan sıra ([11] vb.) olduğu gibi duruyorsa yeni varsayılana taşınır; hakemin elle değiştirdiği sıraya dokunulmaz.
    if (E.OLD_DEFAULT_TB.swiss.some(d => d.join() === o.settings.tbSwiss.join())) o.settings.tbSwiss = E.DEFAULT_TB.swiss.slice();
    if (E.OLD_DEFAULT_TB.berger.some(d => d.join() === o.settings.tbBerger.join())) o.settings.tbBerger = E.DEFAULT_TB.berger.slice();
    ['tbSwiss', 'tbBerger'].forEach(k => { o.settings[k] = o.settings[k].filter(x => E.TB_DEFS[x]); });
    if (!Array.isArray(c.players) || !Array.isArray(c.rounds || [])) throw new Error('Kategori verisi bozuk.');
    const idMap = new Map();
    o.players = c.players.map(p => { const q = fixPlayer(p); idMap.set(p.id, q.id); return q; });
    const mp = (id) => (idMap.has(id) ? idMap.get(id) : id);
    o.rounds = (c.rounds || []).map(r => ({
      pairings: (Array.isArray(r.pairings) ? r.pairings : []).map(x => Object.assign({}, x, { w: mp(x.w), b: mp(x.b) })),
      byes: (Array.isArray(r.byes) ? r.byes : []).map(x => Object.assign({}, x, { p: mp(x.p) })),
      skip: (Array.isArray(r.skip) ? r.skip : []).map(mp), notes: r.notes, explain: Array.isArray(r.explain) ? r.explain : undefined }));
    o.skipNext = {}; if (c.skipNext && typeof c.skipNext === 'object') for (const k of Object.keys(c.skipNext)) o.skipNext[mp(k)] = c.skipNext[k];
    return o;
  }
  /** Ham veriyi (v1 yerel/yedek, v2) güvenli v2 DB'ye çevirir. Geçersizse Error fırlatır. */
  function migrate(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Yedek dosyası geçerli bir veri içermiyor.');
    scanKeys(raw, 0);
    const db = emptyDB();
    if (raw.schema != null) {
      if (+raw.schema > SCHEMA) throw new Error('Bu yedek daha yeni bir sürüme ait (schema ' + raw.schema + '). Uygulamayı güncelleyin.');
      if (+raw.schema === SCHEMA) {
        if (!raw.tournaments || typeof raw.tournaments !== 'object') throw new Error('Yedekte turnuva bulunamadı.');
        for (const [k, t] of Object.entries(raw.tournaments)) {
          if (!ID_RE.test(k) || !t || !Array.isArray(t.cats)) throw new Error('Turnuva kaydı geçersiz.');
          const tn = Object.assign(newTournament(t.info), t);
          tn.id = k; tn.info = Object.assign(newTournament().info, t.info || {});
          if (!['aktif', 'tamamlandi', 'arsiv'].includes(tn.status)) tn.status = 'aktif';
          tn.cats = t.cats.map(fixCat); tn.assets = t.assets && typeof t.assets === 'object' ? t.assets : {};
          db.tournaments[k] = tn;
        }
        if (raw.teams && typeof raw.teams === 'object') for (const [k, t] of Object.entries(raw.teams)) { if (!ID_RE.test(k) || !t || !Array.isArray(t.teams)) continue; const f = Tm.fix(t); f.id = k; db.teams[k] = f; }
        db.cur = raw.cur && db.tournaments[raw.cur] ? raw.cur : null; db.curCat = raw.curCat || null;
        db.lastBackup = +raw.lastBackup || 0; db.saved = +raw.saved || 0;
        if (raw.prefs && typeof raw.prefs === 'object') db.prefs = Object.assign(db.prefs, raw.prefs);
        return db;
      }
    }
    if (raw.list && typeof raw.list === 'object') {   // v1
      for (const t of Object.values(raw.list)) {
        if (!t || !Array.isArray(t.players)) continue;
        const tn = newTournament(Object.assign({}, t.info));
        if (t.id && ID_RE.test(String(t.id))) tn.id = String(t.id);
        tn.created = t.created || tn.created;
        if (tn.info.date && /^\d{2}\.\d{2}\.\d{4}$/.test(tn.info.date)) { const [d, m, y] = tn.info.date.split('.'); tn.info.date = y + '-' + m + '-' + d; }
        const c = newCategory(String(t.info && (t.info.name2 || t.info.ageGroup) || 'Genel').slice(0, 40));
        c.settings = Object.assign(newSettings(), t.settings || {}, { roundsManual: true });
        c.system = t.system || null; c.started = !!t.started; c.bergerDrawn = !!t.bergerDrawn; c.skipNext = t.skipNext || {}; c.schedule = t.schedule || null;
        c.rounds = clone(t.rounds || []);
        c.players = t.players.map(p => Object.assign({}, p, { club: p.club || '', birthDate: '', kisiId: undefined,
          wdFrom: p.status === 'withdrawn' ? (p.wdRound != null ? +p.wdRound + 1 : null) : null }));
        tn.cats = [fixCat(c)];
        const cc = tn.cats[0];
        tn.status = cc.started && totalRounds(cc) > 0 && completedRounds(cc) >= totalRounds(cc) ? 'tamamlandi' : 'aktif';
        let id = tn.id; while (db.tournaments[id]) id = uid(); tn.id = id;
        db.tournaments[id] = tn;
      }
      db.cur = raw.cur && db.tournaments[raw.cur] ? raw.cur : null;
      db.migratedFromV1 = true;
      return db;
    }
    throw new Error('Yedek dosyası tanınmadı.');
  }
  /** İçe aktarılan DB'yi mevcutla birleştirir (aynı id varsa yeni id verilir). */
  function mergeDB(db, inc) {
    let n = 0;
    for (const t of Object.values(inc.tournaments)) {
      if (db.tournaments[t.id]) t.id = uid();
      db.tournaments[t.id] = t; n++;
    }
    if (!db.teams) db.teams = {};
    for (const t of Object.values(inc.teams || {})) { if (db.teams[t.id]) t.id = uid(); db.teams[t.id] = t; n++; }
    return n;
  }
  function exportBundle(db, o) {
    o = o || {};
    let d = o.includePII ? clone(db) : stripPII(db);
    const ids = o.tids || (o.tid ? [o.tid] : null);
    if (ids) { const all0 = { teams: d.teams || {} }, all = d.tournaments; d.tournaments = {}; ids.forEach(id => { if (all[id]) d.tournaments[id] = all[id]; }); d.cur = ids[0]; d.teams = {}; ids.forEach(id => { if (all0.teams && all0.teams[id]) d.teams[id] = all0.teams[id]; }); }
    d.exported = new Date().toISOString(); delete d.dirty;
    return d;
  }

  const API = { LIMITS, setLimits, tbKeysFromSm: E.tbKeysFromSm, deletePlayers, canReorder, resortStart, fixNames, addToRound1, addStage, effDouble, SCHEMA, ID_RE, uid, clone, emptyDB, newSettings, newCategory, newTournament, newPlayer, shortOf, n2, stateOf, suggest, sysOf, totalRounds, completedRounds,
    setByePoints, markSkip, halfByeCount, addExtraPairing, freeAfterStart, recalcRounds, drawBerger, buildBerger, startCategory, unstartCategory, pairRound, noShows, setResult, setRounds, resetRounds, setSystem, renumber, canDelete, canAddPlayer, addPlayers, deletePlayer, withdrawPlayer, noShows, reactivatePlayer,
    categorize, yonCats, sexOfText, catFit, suggestCat, placeInCat, uniqueName, addCategoriesTo, deleteCategory, movePlayer, pullByAge, setStatus, allDone, pickRecent, countPlayers, stripPII, maskTC, migrate, mergeDB, exportBundle, GR_NONE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Model = API;
})(typeof window !== 'undefined' ? window : globalThis);
