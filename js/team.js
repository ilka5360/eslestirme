/* Takım turnuvası – Faz 1: veri modeli, Excel (takım + sporcu) içe aktarma, kayıt kontrolü, başlangıç sırası.
 * Saf mantık (UMD); bireysel motordan (engine.js) bağımsızdır. */
(function (root) {
  'use strict';
  const collator = new Intl.Collator('tr');
  const ID_RE = /^[A-Za-z0-9_-]{4,40}$/;
  const uid = () => 't' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function fold(s) {
    s = String(s == null ? '' : s).replace(/[İIıi]/g, 'i').toLowerCase()
      .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  }
  const clean = (s) => String(s == null ? '' : s).replace(/[\s ]+/g, ' ').trim().slice(0, 200);
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const yearOf = (v) => {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear();
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).getUTCFullYear();
    const m = /(\d{4})/.exec(String(v == null ? '' : v)); return m ? +m[1] : 0;
  };

  const pad = (n) => String(n).padStart(2, '0');
  /** Doğum tarihi -> 'YYYY-MM-DD' (gün bilinmiyorsa sadece yıl: 'YYYY'); okunamazsa ''. */
  function toISO(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const t = String(v == null ? '' : v).trim(); let a;
    if ((a = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return a[1] + '-' + pad(+a[2]) + '-' + pad(+a[3]);
    if ((a = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/.exec(t))) return a[3] + '-' + pad(+a[2]) + '-' + pad(+a[1]);
    if ((a = /^(\d{4})$/.exec(t))) return a[1];
    return '';
  }
  const trDate = (iso) => { const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return a ? a[3] + '.' + a[2] + '.' + a[1] : (iso || ''); };
  /** Yönerge 2.2 kategori doğum aralıkları (sezon başlangıç yılı Y; 2024-25 için Y=2024). */
  function preset(kind, Y) {
    if (!(Y > 1990)) return { birthMin: '', birthMax: '' };
    if (kind === 'gencler') return { birthMin: (Y - 18) + '-09-01', birthMax: (Y - 14) + '-12-31' };      // Esaslar 2023-24: 01.09.2005 – 2009
    if (kind === 'minika') return { birthMin: (Y - 10) + '-09-01', birthMax: (Y - 8) + '-12-31' };       // 01.09.2013 – 2015
    if (kind === 'minikb') return { birthMin: (Y - 7) + '-01-01', birthMax: (Y - 6) + '-12-31' };        // 2016 – 2017
    if (kind === 'kucukler') return { birthMin: (Y - 11) + '-01-01', birthMax: (Y - 10) + '-12-31' };
    if (kind === 'yildizlar') return { birthMin: (Y - 14) + '-09-01', birthMax: (Y - 12) + '-12-31' };
    return { birthMin: '', birthMax: '' };
  }

  const TEAM_ALIAS = { mno: ['mno'], name: ['isim', 'takim', 'takimadi', 'okul'], captain: ['kaptan'], coach: ['antrenor'], group: ['grup', 'kategori'],
    approved: ['onaytakim'], cancelled: ['iptaltakim'], teamNo: ['takimno'], district: ['okulilcesi', 'ilce'], email: ['eposta'], tel: ['telefon'] };
  const PLAYER_ALIAS = { name: ['isim', 'adsoyad'], tc: ['idno', 'tc', 'tckn'], ukd: ['ulusalrating', 'ukd'], elo: ['ulsulararasirating', 'uluslararasirating', 'elo'],
    birth: ['dogtar', 'dogumtarihi', 'dogum'], sex: ['cinsiyet'], club: ['kulup'], fideno: ['fideno'], surname: ['surname', 'soyad'], first: ['firstname', 'ad'],
    board: ['masa'], group: ['kategori', 'gr'], mno: ['mno'], license: ['lisans'], approved: ['onaysporcu'], cancelled: ['iptaltakim'], no: ['no'] };

  function header(rows, alias) {
    for (let r = 0; r < Math.min(10, rows.length); r++) {
      const map = {}; let hits = 0;
      (rows[r] || []).forEach((c, i) => { const f = fold(c); if (!f) return; for (const k in alias) if (map[k] == null && alias[k].includes(f)) { map[k] = i; hits++; break; } });
      if (hits >= 3) return { row: r, map };
    }
    return null;
  }
  const yes = (v) => /^(evet|e|yes|true|1)$/i.test(clean(v));

  /** Takım listesi satırları -> [{mno,name,...}] */
  function parseTeams(rows) {
    const h = header(rows, TEAM_ALIAS); if (!h || h.map.name == null) throw new Error('Takım listesinde "isim" sütunu bulunamadı.');
    const out = [], g = (r, k) => (h.map[k] == null ? '' : r[h.map[k]]);
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i] || []; const name = clean(g(r, 'name')); if (!name) continue;
      out.push({ mno: Math.round(num(g(r, 'mno'))) || out.length + 1, name, captain: clean(g(r, 'captain')), coach: clean(g(r, 'coach')), group: clean(g(r, 'group')),
        district: clean(g(r, 'district')), tel: clean(g(r, 'tel')), cancelled: yes(g(r, 'cancelled')),
        approved: h.map.approved == null ? true : yes(g(r, 'approved')) });
    }
    return out;
  }
  /** Sporcu listesi satırları -> [{mno,board,name,...}] */
  function parsePlayers(rows) {
    const h = header(rows, PLAYER_ALIAS); if (!h || h.map.mno == null || (h.map.name == null && h.map.surname == null)) throw new Error('Sporcu listesinde "Mno" ve "isim" sütunları gerekli.');
    const out = [], g = (r, k) => (h.map[k] == null ? '' : r[h.map[k]]);
    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      let name = clean(g(r, 'name')); const sur = clean(g(r, 'surname')), first = clean(g(r, 'first'));
      if (!name) name = (sur + ' ' + first).trim(); if (!name) continue;
      const sx = clean(g(r, 'sex')).toUpperCase();
      out.push({ mno: Math.round(num(g(r, 'mno'))), board: Math.round(num(g(r, 'board'))) || 0, no: Math.round(num(g(r, 'no'))) || 0, name, surname: sur, firstname: first,
        tc: clean(g(r, 'tc')), ukd: Math.round(num(g(r, 'ukd'))), elo: Math.round(num(g(r, 'elo'))), birth: toISO(g(r, 'birth')), birthYear: yearOf(g(r, 'birth')), female: sx === 'F' || sx === 'K' || (!sx && /k[ıiİI]z/i.test(clean(g(r, 'group')))), group: clean(g(r, 'group')),
        club: clean(g(r, 'club')), fideno: clean(g(r, 'fideno')), license: /^var$/i.test(clean(g(r, 'license'))) ? true : (/^yok$/i.test(clean(g(r, 'license'))) ? false : null),
        cancelled: yes(g(r, 'cancelled')) });
    }
    return out;
  }

  const rating = (p) => Math.max(p.ukd || 0, p.elo || 0);
  /** Takım gücü: ana listedeki ilk 4 sporcunun (ratinge göre) ortalaması; ratingi olmayan sporcu 1000 sayılır, yuvarlanır (yönerge 8.1.3). */
  function strength(team, minR) {
    const lo = minR == null ? 1000 : Math.max(0, +minR || 0);   // Rtg-Ø için en düşük ELO/UKD (SM: 'Rtg-Ø için en düşük ELO/UKD')
    const r = team.players.map(rating).sort((a, b) => b - a).slice(0, 4).map(x => (x > 0 ? x : lo));
    return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : 0;
  }
  const iso10 = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  const tm5 = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || '').trim()) ? String(v).trim().replace(/^(\d):/, '0$1:') : '');
  /** Turnuva bilgisi: bilinen alanlar temizlenerek alınır (yedekten/yönergeden gelen veri için). */
  function fixInfo(raw) {
    const r = raw && typeof raw === 'object' ? raw : {}, o = { name: clean(r.name) || 'Takım turnuvası', date: iso10(r.date), dateEnd: iso10(r.dateEnd), place: clean(r.place), city: clean(r.city), district: clean(r.district),
      organizer: clean(r.organizer), director: clean(r.director), directorTel: clean(r.directorTel), arbiter: clean(r.arbiter), deadline: clean(r.deadline), tempo: clean(r.tempo), kategori: clean(r.kategori), mainName: clean(r.mainName),
      season: +r.season || 0, refYear: +r.refYear || new Date().getFullYear(), forfeitMin: Math.max(0, +r.forfeitMin || 15), lineupMin: Math.max(0, +r.lineupMin || 30), appealMin: Math.max(0, +r.appealMin || 15),
      birthMin: iso10(r.birthMin), birthMax: iso10(r.birthMax), femaleOnly: !!r.femaleOnly };
    o.schedule = (Array.isArray(r.schedule) ? r.schedule : []).slice(0, 60).map(e => ({ d: iso10(e && e.d), t: tm5(e && e.t), t2: tm5(e && e.t2), label: clean(e && e.label), note: clean(e && e.note), round: +(e && e.round) > 0 ? Math.min(+e.round, 20) : 0 }));
    o.sysTable = (Array.isArray(r.sysTable) ? r.sysTable : []).slice(0, 12).map(x => ({ min: +x.min || 0, max: x.max == null ? null : (+x.max || 0), type: ['berger', 'cift-berger', 'isvicre'].includes(x.type) ? x.type : 'isvicre', rMin: +x.rMin || 0, rMax: +x.rMax || 0 }));
    return o;
  }
  const newTournament = (info) => ({ id: uid(), kind: 'team', created: Date.now(), status: 'aktif',
    info: fixInfo(info),
    settings: { tieOrder: ['res', 'mpsum', 'bt', 'gp'], minRating: 1000, sysPref: null, roundsPref: null, initialWhite: true, engine: 'sm', system: null, rounds: null, minPlayers: 4, noShowLimit: 2, maxPlayers: 6, bye: { mp: 1, gp: 2 }, forfeitMP: 2, forfeitGP: 4 },
    teams: [], rounds: [], started: false, esame: [], nextAbsent: [], plan: {} });

  /** İki listeyi birleştirir; takımlar Mno ile eşlenir (ad değil). Uyarıları döndürür. */
  function build(teamRows, playerRows, info) {
    const tn = newTournament(info), warn = [];
    const all = parseTeams(teamRows), teams = all.filter(t => !t.cancelled && t.approved), players = parsePlayers(playerRows).filter(p => !p.cancelled);
    const skipped = new Set(all.filter(t => !t.approved || t.cancelled).map(t => t.mno));
    all.filter(t => !t.approved && !t.cancelled).forEach(t => warn.push(`${t.name}: onaysız takım, turnuvaya alınmadı (sporcuları da dışarıda).`));
    const byMno = new Map();
    for (const t of teams) {
      if (byMno.has(t.mno)) { warn.push(`Mno ${t.mno} birden çok takımda var: ${t.name}`); continue; }
      const o = { id: uid(), mno: t.mno, name: t.name, captain: t.captain, coach: t.coach, district: t.district, tel: t.tel, group: t.group, players: [], tpn: 0, tpnManual: false, withdrawn: false };
      byMno.set(t.mno, o); tn.teams.push(o);
    }
    let lost = 0;
    players.slice().sort((a, b) => (a.board || a.no) - (b.board || b.no) || a.no - b.no).forEach(p => {
      const t = byMno.get(p.mno); if (!t) { if (!skipped.has(p.mno)) lost++; return; }
      if (!t.group && p.group) t.group = p.group;
      t.players.push({ id: uid(), name: p.name, tc: p.tc, ukd: p.ukd, elo: p.elo, birth: p.birth, birthYear: p.birthYear, female: p.female, club: p.club, fideno: p.fideno, license: p.license });
    });
    if (lost) warn.push(`${lost} sporcu listede olmayan bir takım numarasına (Mno) bağlı; atlandı.`);
    tn.teams.forEach(t => { t.players.forEach((p, i) => { p.order = i + 1; }); });
    seed(tn);
    return { tn, warn: warn.concat(validate(tn)) };
  }

  /** Silme: ilk eşleme yapılana kadar serbest; sonrasında takım yalnız (İsviçre'de) turnuvadan çekilebilir. */
  const guardDel = (tn, what) => { if (tn.started) throw new Error(what + ' silinemez: eşleme yapıldıktan sonra silme kapalıdır. İsviçre sisteminde takım "Turnuvadan çek" ile sonraki turlardan çıkarılabilir.'); };
  /** Silinen sporcu/takıma bağlı tur kadro planı, yedek ve kaptan kayıtlarını temizler (kadro varsayılana döner). */
  function purgePlan(tn, tid, pid) {
    [tn.plan, tn.bench].forEach(m => { if (m) Object.values(m).forEach(r => { if (r && r[tid]) delete r[tid]; }); });
    if (tn.captains) Object.values(tn.captains).forEach(r => { if (r && r[tid] && (!pid || r[tid] === pid)) delete r[tid]; });
  }
  const guard = (tn) => { if (tn.started) throw new Error('Turnuva başladıktan sonra ana liste ve başlangıç sırası değiştirilemez (yönerge 8.1.4).'); };
  /** Başlangıç sırası (yalnız ilk turdan önce, kayıt/esame bittikten sonra hesaplanır; esame değişiklikleri otomatik yeniden sıralamaz): güç (azalan), eşitte alfabetik (Türkçe). Elle verilen TPN'ler (tpnManual) korunur. */
  function seed(tn) {
    const free = tn.teams.filter(t => !t.tpnManual && !t.withdrawn);
    const taken = new Set(tn.teams.filter(t => t.tpnManual).map(t => t.tpn));
    free.sort((a, b) => strength(b, tn.settings.minRating) - strength(a, tn.settings.minRating) || collator.compare(a.name, b.name));
    let n = 1; for (const t of free) { while (taken.has(n)) n++; t.tpn = n++; }
    return tn;
  }
  /** TPN'i elle ata: takımı hedef sıraya taşır, diğerlerini kaydırır, hepsini 1..N yapar. */
  function moveTpn(tn, teamId, to) {
    guard(tn);
    const list = tn.teams.filter(t => !t.withdrawn).sort((a, b) => a.tpn - b.tpn);
    const i = list.findIndex(t => t.id === teamId); if (i < 0) return false;
    const [t] = list.splice(i, 1); list.splice(Math.max(0, Math.min(list.length, to - 1)), 0, t);
    list.forEach((x, k) => { x.tpn = k + 1; x.tpnManual = true; });
    return true;
  }
  const resetTpn = (tn) => { guard(tn); tn.teams.forEach(t => { t.tpnManual = false; }); return seed(tn); };

  /** Kategori doğum aralığı dışındaysa 'young' (küçük: terfi ile oynayabilir) veya 'old' (büyük: oynayamaz), değilse ''. Yalnız yıl biliniyorsa sınırda belirsiz kalanlar uyarılmaz. */
  function ageIssue(inf, p) {
    const d = p.birth || (p.birthYear ? String(p.birthYear) : ''); if (!d || (!inf.birthMin && !inf.birthMax)) return '';
    const lo = inf.birthMin || '', hi = inf.birthMax || '';
    // Yalnızca yönergedeki doğum aralığı ile sporcunun doğum tarihi karşılaştırılır (bugünün tarihi kullanılmaz).
    // Esaslar md.2: terfi 1 yaşla sınırlı -> kategorinin son doğum yılından 1 yıl küçük 'young' (terfi), daha küçük 'toofar' (oynayamaz).
    const over = (d) => (hi && +d.slice(0, 4) - +hi.slice(0, 4) > 1 ? 'toofar' : 'young');
    if (d.length === 4) { if (lo && d < lo.slice(0, 4)) return 'old'; if (hi && d > hi.slice(0, 4)) return over(d); return ''; }
    if (lo && d < lo) return 'old'; if (hi && d > hi) return over(d); return '';
  }
  /** Aralık dışı sporcular: [{team, player, ok}] (kind: young|old; ok: null bekliyor | true terfi onaylı). */
  function ageIssues(tn) {
    const out = [];
    for (const t of tn.teams) for (const p of t.players) { const k = ageIssue(tn.info, p); if (k) out.push({ team: t, player: p, kind: k, ok: k === 'young' && p.ageOk === true ? true : null }); }
    return out;
  }

  /** Kayıt kontrolü: uyarı metinleri. */
  function validate(tn) {
    const w = [], s = tn.settings, inf = tn.info, tcs = new Map();
    for (const t of tn.teams) {
      const n = t.players.length;
      if (n < s.minPlayers) w.push(`${t.name}: ${n} sporcu var, en az ${s.minPlayers} gerekir.`);
      if (n > s.maxPlayers) w.push(`${t.name}: ${n} sporcu var, en çok ${s.maxPlayers} olabilir (4 asıl + 2 yedek).`);
      for (const p of t.players) {
        if (inf.femaleOnly && !p.female) w.push(`${t.name} / ${p.name}: kız takımı turnuvasında erkek sporcu.`);
        if (!p.birth && !p.birthYear) w.push(`${t.name} / ${p.name}: doğum tarihi yok.`);
        const ai = ageIssue(inf, p), dd = trDate(p.birth || p.birthYear);
        if (ai === 'old') w.push(`${t.name} / ${p.name}: doğum tarihi (${dd}) kategori aralığından BÜYÜK – oynayamaz, listeden çıkarılmalı.`);
        else if (ai === 'toofar') w.push(`${t.name} / ${p.name}: doğum tarihi (${dd}) kategoriden 1 yaştan fazla küçük (terfi yalnız 1 yaşla sınırlı) – oynayamaz, listeden çıkarılmalı.`);
        else if (ai === 'young' && p.ageOk !== true) w.push(`${t.name} / ${p.name}: doğum tarihi (${dd}) kategori aralığından küçük – terfi onayı ve terfi lisansı kontrolü bekliyor.`);
        if (p.tc) { if (tcs.has(p.tc)) w.push(`${p.name}: aynı T.C. kimlik no ${tcs.get(p.tc)} takımında da kayıtlı.`); else tcs.set(p.tc, t.name); }
      }
    }
    return w;
  }


  /* ---- Ana liste sırası: kayıt (Excel 'Masa') sırası; rating'e göre sıralama YOK (yönerge 8.1.1/8.1.4) ---- */
  /** Başlangıç sıra no (B.No): sporcunun ana listedeki sırası (1..n). */
  const startRank = (team, p) => team.players.indexOf(p) + 1;
  /** Tur kilidi: tur tamamlandıysa tamamı, aksi halde sonucu girilmiş maçın takımları için maça çıkış listesi değiştirilemez. */
  const hasRes = (p) => (p.bres || []).some(x => x !== '' && x != null);
  function roundLocked(tn, round, tid) {
    const r = tn.rounds[round - 1]; if (!r) return false;
    if (r.pairings.length && resultsComplete(r)) return true;
    if (!tid) return r.pairings.some(hasRes);
    const p = r.pairings.find(x => x.w === tid || x.b === tid); return !!(p && hasRes(p));
  }
  const lockGuard = (tn, round, tid) => { if (roundLocked(tn, round, tid)) throw new Error(`${round}. turun sonuçları girildiği için maça çıkış listesi değiştirilemez.`); };
  /* ---- Kaptan ---- */
  function setCaptain(tn, tid, pid, round) {
    const { t, p } = find(tn, tid, pid);
    if (round) lockGuard(tn, round, tid);
    if (round) { if (captainIdFor(tn, round, t) === p.id) return false; tn.captains = tn.captains || {}; (tn.captains[round] = tn.captains[round] || {})[tid] = p.id; if (!t.captainId) { t.captainId = p.id; t.captain = p.name; } log(tn, t, `${round}. tur kaptanı: ${p.name}`); return true; }
    if (t.captainId === p.id) return false;
    t.captainId = p.id; t.captain = p.name; log(tn, t, `kaptan: ${p.name}`); return true;
  }
  /** Tur kaptanı: o tur (veya daha önceki en son tur) için işaretlenen; yoksa takımın varsayılan kaptanı. */
  function captainIdFor(tn, round, t) {
    for (let r = round || 0; r >= 1; r--) { const id = tn.captains && tn.captains[r] && tn.captains[r][t.id]; if (id && t.players.some(p => p.id === id)) return id; }
    return t.captainId || '';
  }
  /** "SOYAD AD" (liste biçimi) → "AD SOYAD" (başlık biçimi): son sözcük dışındakiler değil, ilk sözcük soyadıdır. */
  const fullName = (n) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); if (w.length < 2) return w.join(' '); return w.slice(1).join(' ') + ' ' + w[0]; };
  const captainNameFor = (tn, round, t) => (t.players.find(p => p.id === captainIdFor(tn, round, t)) || {}).name || t.captain || '';
  const captainOf = (t) => t.players.find(p => p.id === t.captainId) || null;
  const captainName = (t) => (captainOf(t) || {}).name || t.captain || '';

  /* ---- Esame listesi güncelleme (ana liste değişiklikleri; kayıt altına alınır) ---- */
  const log = (tn, t, text) => { tn.esame.push({ at: Date.now(), team: t.name, text }); };
  const renum = (t) => { t.players.forEach((p, i) => { p.order = i + 1; }); };
  const find = (tn, tid, pid) => { const t = tn.teams.find(x => x.id === tid); if (!t) throw new Error('Takım bulunamadı.'); const p = pid ? t.players.find(x => x.id === pid) : null; if (pid && !p) throw new Error('Sporcu bulunamadı.'); return { t, p }; };
  const FIELDS = { name: 'ad soyad', tc: 'T.C. kimlik no', ukd: 'UKD', elo: 'ELO', birth: 'doğum tarihi', fideno: 'FIDE no' };
  function editPlayer(tn, tid, pid, f, v) {
    guard(tn); const { t, p } = find(tn, tid, pid); if (!FIELDS[f]) throw new Error('Geçersiz alan.');
    const old = p[f]; v = (f === 'ukd' || f === 'elo') ? Math.max(0, Math.round(+v) || 0) : (f === 'birth' ? toISO(v) : clean(v));
    if (f === 'birth') { if (!v) throw new Error('Doğum tarihi okunamadı (gg.aa.yyyy).'); p.birthYear = +v.slice(0, 4); p.ageOk = null; }
    if (old === v) return false; p[f] = v; log(tn, t, `${p.name}: ${FIELDS[f]} ${old || '-'} → ${v || '-'}`);
    return true;
  }
  function addPlayer(tn, tid, o) {
    const { t } = find(tn, tid); if (t.players.length >= tn.settings.maxPlayers) throw new Error('Ana listede en fazla ' + tn.settings.maxPlayers + ' sporcu olabilir.');
    const name = clean(o && o.name); if (!name) throw new Error('Ad soyad gerekli.');
    const p = { id: uid(), name, tc: clean(o.tc), ukd: Math.max(0, +o.ukd || 0), elo: Math.max(0, +o.elo || 0), birth: toISO(o.birth), birthYear: yearOf(o.birth), female: !!o.female, club: t.name, fideno: '', license: null, order: t.players.length + 1, ageOk: null };
    t.players.push(p); renum(t); log(tn, t, `${name}: listeye eklendi (${t.players.indexOf(p) + 1}. sıra)`); return p;
  }
  function removePlayer(tn, tid, pid, why) {
    guardDel(tn, 'Sporcu'); const { t, p } = find(tn, tid, pid); t.players.splice(t.players.indexOf(p), 1); renum(t); if (t.captainId === p.id) { t.captainId = ''; }   // altındaki sporcular bir yukarı kayar (B.No yeniden numaralanır)
    purgePlan(tn, tid, p.id);
    log(tn, t, `${p.name}: listeden çıkarıldı${why ? ' (' + why + ')' : ''}`); return true;
  }
  /** Takım numaralarını (TPN) sırayı bozmadan 1..N yapar (takım eklenip silindikten sonra). */
  function compactTpn(tn) { tn.teams.filter(t => !t.withdrawn).sort((a, b) => (a.tpn || 9999) - (b.tpn || 9999)).forEach((t, i) => { t.tpn = i + 1; }); tn.teams.filter(t => t.withdrawn && !t.tpn).forEach(t => { t.tpn = 0; }); }
  /** Takım bilgisi düzenleme (okul adı hariç ad değişimi çakışma denetler). */
  const TFIELDS = { name: 'okul / takım adı', coach: 'sorumlu öğretmen', captain: 'kaptan', district: 'ilçe', tel: 'telefon' };
  function editTeam(tn, tid, f, v) {
    const { t } = find(tn, tid); if (!TFIELDS[f]) throw new Error('Geçersiz alan.'); v = clean(v); if (f === 'name' && !v) throw new Error('Okul / takım adı boş olamaz.');
    if (f === 'name' && tn.teams.some(x => x !== t && sameName(x.name, v))) throw new Error('Bu adla bir takım zaten var.');
    const old = t[f] || ''; if (old === v) return false; t[f] = v; if (f === 'name') t.players.forEach(p => { p.club = v; });
    tn.esame.push({ at: Date.now(), team: t.name, text: `${TFIELDS[f]}: ${old || '-'} → ${v || '-'}` }); return true;
  }
  const uniqueName = (tn, name) => { if (!tn.teams.some(t => sameName(t.name, name))) return name; for (let i = 2; i < 50; i++) { const c = `${name} (${i})`; if (!tn.teams.some(t => sameName(t.name, c))) return c; } return name + ' (' + Date.now() + ')'; };
  const tcKey = (t) => t.players.map(p => p.tc || p.name).sort().join('|');
  const sameName = (a, b) => String(a).toLocaleLowerCase('tr') === String(b).toLocaleLowerCase('tr');
  const nextMno = (tn) => tn.teams.reduce((m, t) => Math.max(m, t.mno || 0), 0) + 1;
  /** Elle takım ekleme (yalnız ilk turdan önce). */
  /* Sürüm sınırı (Google Play sürümü: turnuva başına en çok 5 takım). null = sınırsız. */
  const LIMITS = { teams: null };
  const setLimits = (o) => { LIMITS.teams = o && +o.teams > 0 ? +o.teams : null; };
  const teamLimitMsg = () => 'Bu sürüm takım turnuvası başına en çok ' + LIMITS.teams + ' takımı destekler.';
  function addTeam(tn, o) {
    if (LIMITS.teams && tn.teams.length >= LIMITS.teams) throw new Error(teamLimitMsg());
    let name = clean(o && o.name); if (!name) throw new Error('Okul / takım adı gerekli.');
    name = uniqueName(tn, name);   // bir okulun birden fazla takımı olabilir: aynı ad "(2)", "(3)" ile ayrılır
    const t = { id: uid(), mno: nextMno(tn), name, captain: clean(o.captain), coach: clean(o.coach), district: clean(o.district), tel: clean(o.tel), group: clean(o.group), players: [], tpn: tn.started ? Math.max(0, ...tn.teams.map(x => x.tpn || 0)) + 1 : tn.teams.length + 1, tpnManual: !!tn.started, withdrawn: false, awardOk: false };
    tn.teams.push(t); tn.esame.push({ at: Date.now(), team: name, text: tn.started ? 'Takım turnuva başladıktan sonra eklendi (başlangıç sırası en sona)' : 'Takım eklendi' }); return t;
  }
  /** Takımı ve ona bağlı tüm sporcuları turnuvadan çıkarır (yalnız ilk turdan önce). */
  function removeTeam(tn, tid) {
    guardDel(tn, 'Takım'); const { t } = find(tn, tid); tn.teams.splice(tn.teams.indexOf(t), 1); compactTpn(tn); purgePlan(tn, tid, null);
    tn.esame.push({ at: Date.now(), team: t.name, text: `Takım ve ${t.players.length} sporcusu turnuvadan çıkarıldı` }); return t;
  }
  /** Excel'den gelen takımları (build sonucu) mevcut taslağa ekler; aynı adlı takım atlanır, Mno çakışırsa yeniden numaralanır. Eklenen takım sayısı döner. */
  function mergeTeams(tn, other) {
    let n = 0; const warn = [];
    other.teams.forEach(t => { if (LIMITS.teams && tn.teams.length >= LIMITS.teams) { warn.push(`${t.name}: ${teamLimitMsg()} Takım alınmadı.`); return; } const dup = tn.teams.find(x => sameName(x.name, t.name));
      if (dup && tcKey(dup) === tcKey(t)) { warn.push(`${t.name}: aynı takım zaten var (aynı sporcular), atlandı.`); return; }
      if (dup) { const nn = uniqueName(tn, t.name); warn.push(`${t.name}: aynı okulun başka bir takımı olarak "${nn}" adıyla eklendi.`); t.name = nn; t.players.forEach(p => { p.club = nn; }); }
      if (tn.teams.some(x => x.mno === t.mno)) t.mno = nextMno(tn); t.tpn = tn.started ? Math.max(0, ...tn.teams.map(x => x.tpn || 0)) + 1 : tn.teams.length + 1; t.tpnManual = !!tn.started; renum(t); tn.teams.push(t); n++; });
    return { n, warn };
  }
  function movePlayer(tn, tid, pid, dir) {
    guard(tn); const { t, p } = find(tn, tid, pid); const i = t.players.indexOf(p), j = i + (dir < 0 ? -1 : 1); if (j < 0 || j >= t.players.length) return false;
    t.players.splice(i, 1); t.players.splice(j, 0, p); renum(t); log(tn, t, `${p.name}: sıra ${i + 1} → ${j + 1}`); return true;
  }
  /** Terfi: kategoriden KÜÇÜK sporcu, lisansı üst kategoriye uygun (terfi) ise oynayabilir; hakem lisansı kontrol edip onaylar.
   *  Kategoriden BÜYÜK sporcu oynayamaz (yalnız çıkarılabilir). ok=false -> listeden çıkarılır. */
  function ageDecision(tn, tid, pid, ok) {
    const { t, p } = find(tn, tid, pid);
    if (ok) {
      guard(tn); if (ageIssue(tn.info, p) !== 'young') throw new Error('Yalnız kategoriden küçük sporcu terfi ile oynayabilir.');
      p.ageOk = true; log(tn, t, `${p.name}: TERFİ onaylandı (terfi lisansı kontrol edildi)`); return true;
    }
    return removePlayer(tn, tid, pid, 'yaş aralığı dışı');
  }
  /** Maça çıkış listesi taslağı. Varsayılan (yönerge 8.4.3/8.4.4): ana listedeki ilk dört; sonraki turlar için önceki turun dördü (verilirse). */
  function lineup(team, prev) {
    const ids = prev && prev.length === 4 && prev.every(id => team.players.some(p => p.id === id)) ? prev : team.players.slice(0, 4).map(p => p.id);
    const boards = team.players.filter(p => ids.includes(p.id)), res = team.players.filter(p => !ids.includes(p.id));
    return { boards, reserves: res };
  }

  /* ---- Turnuvayı başlatma ve tur eşleme (Faz 2) ---- */
  const eng = () => (typeof module !== 'undefined' && module.exports ? require('./teamengine.js') : root.TeamEngine);
  const activeTeams = (tn) => tn.teams.filter(t => !t.withdrawn);
  /** Başlatma: ana liste ve başlangıç sırası kilitlenir (yönerge 8.1.4). */
  function start(tn, o) {
    o = o || {}; if (tn.started) throw new Error('Turnuva zaten başladı.');
    const act = activeTeams(tn); if (act.length < 2) throw new Error('En az 2 takım gerekir.');
    const pend = ageIssues(tn).filter(x => x.ok == null); if (pend.length) throw new Error(`${pend.length} sporcunun yaş/terfi kararı bekliyor (Takımlar sayfası).`);
    const bad = validate(tn).filter(w => /en az|en çok/.test(w)); if (bad.length) throw new Error('Kadro hatası: ' + bad[0]);
    const nums = act.map(t => t.tpn).sort((a, b) => a - b); if (nums.some((n, i) => n !== i + 1)) throw new Error('Başlangıç sırası 1..N olmalı: "Başlangıç sırasını hesapla" düğmesine basın.');
    const sp = startPlan(tn); tn.settings.system = sp.sys; syncTieDefault(tn, sp.sys);
    if (sp.sys === 'isvicre' && sp.rounds > act.length - 1) throw new Error(`Tur sayısı (${sp.rounds}) takım sayısından (${act.length}) fazla: İsviçre'de en çok ${act.length - 1} tur eşlenebilir.`);
    if (sp.sys !== 'isvicre' && sp.rounds > 12) throw new Error(`Berger bu takım sayısı için ${sp.rounds} tur gerektirir (en çok 12); İsviçre seçin.`);
    tn.settings.rounds = Math.max(1, Math.min(+o.rounds || sp.rounds, 12)); tn.started = true; return tn;
  }
  /** Başlatma ekranı: seçili/önerilen sistem ve tur sayısı. */
  function startPlan(tn) {
    const n = activeTeams(tn).length, E = eng(), pl = E.plan(n), s = tn.settings;
    if (n < 2) return { n, sys: null, rounds: 0, sugSys: null, sugRounds: 0, manualSys: false, manualRounds: false };
    const sys = s.sysPref || pl.type, sug = E.roundsFor(sys, n), manualRounds = sys === 'isvicre' && !!s.roundsPref;
    return { n, sys, rounds: manualRounds ? s.roundsPref : sug, sugSys: pl.type, sugRounds: sug, manualSys: !!s.sysPref && s.sysPref !== pl.type, manualRounds };
  }
  /** TSF belgesi (26/11/2026): İsviçre ve Berger'in varsayılan sıraları farklıdır. Hakem sırayı elle değiştirmediyse (varsayılanlardan biri duruyorsa) sisteme uygun varsayılana geçilir. */
  function syncTieDefault(tn, sys) {
    const E = eng(), cur = (tn.settings.tieOrder || []).join(), isDef = [E.TB_DEFAULT, E.TB_BERGER].some(d => d.join() === cur);
    if (isDef && sys) tn.settings.tieOrder = (sys === 'isvicre' ? E.TB_DEFAULT : E.TB_BERGER).slice();
  }
  function setSysPref(tn, v) { guardStart(tn); tn.settings.sysPref = ['isvicre', 'berger', 'cift-berger'].includes(v) ? v : null; if (tn.settings.sysPref !== 'isvicre') tn.settings.roundsPref = null; syncTieDefault(tn, startPlan(tn).sys); }
  function setRoundsPref(tn, v) { guardStart(tn); v = Math.round(+v); tn.settings.roundsPref = v >= 1 ? Math.min(12, v) : null; }
  function setInitialWhite(tn, v) { guardStart(tn); tn.settings.initialWhite = !!v; }
  function setBye(tn, mp, gp) { guardStart(tn); mp = +mp; gp = +gp; if (!isFinite(mp) || !isFinite(gp) || mp < 0 || gp < 0) throw new Error('Bye puanı geçersiz.'); tn.settings.bye = { mp, gp }; }
  const guardStart = (tn) => { if (tn.started) throw new Error('Turnuva başladı: sistem, tur sayısı ve bye puanı değiştirilemez.'); };
  const roundsDone = (tn) => tn.rounds.length;
  const resultsComplete = (r) => r.pairings.every(p => p.gw != null && p.gb != null);
  /** Sonraki turu eşler ve tn.rounds'a ekler. */
  function pairNext(tn, o) {
    if (!tn.started) throw new Error('Önce turnuvayı başlatın.');
    if (tn.rounds.length >= tn.settings.rounds) throw new Error('Tüm turlar eşlendi.');
    const last = tn.rounds[tn.rounds.length - 1]; if (last && !resultsComplete(last)) throw new Error('Önceki turun sonuçları tamamlanmadı.');
    const autoOut = autoWithdraw(tn, tn.rounds.length + 1);
    const E = eng(), absent = ((o && o.absent) || tn.nextAbsent || []).filter(id => activeTeams(tn).some(t => t.id === id));
    const teams = activeTeams(tn).filter(t => !absent.includes(t.id)).map(t => ({ id: t.id, tpn: t.tpn }));
    if (teams.length < 2) throw new Error('Eşlenecek en az 2 takım gerekir.');
    const sys = tn.settings.system, r = tn.rounds.length + 1;
    const out = sys === 'isvicre' ? E.pairSwiss(teams, tn.rounds, { initialWhite: tn.settings.initialWhite !== false, mode: tn.settings.engine === 'fide' ? 'fide' : 'sm', byeMP: tn.settings.bye.mp, byeGP: tn.settings.bye.gp, totalRounds: tn.settings.rounds })
      : E.pairBerger(teams, r, sys === 'cift-berger' || tn.settings.rounds > teams.length);
    tn.rounds.push({ pairings: out.pairings.map(p => ({ w: p.w, b: p.b, gw: null, gb: null, ff: false, bres: ['', '', '', ''], bd: null })), byes: out.bye ? [out.bye] : [], absent, lineups: {} });
    tn.nextAbsent = []; ensureLineups(tn, tn.rounds.length);
    const rr = tn.rounds[tn.rounds.length - 1]; rr.autoOut = autoOut; return rr;
  }
  /** Masa sonucu: beyaz takımın oyun puanı (0-4, 0,5 adım); siyah = 4 - beyaz. */
  function setResult(tn, round, idx, gw) {
    const r = tn.rounds[round - 1], p = r && r.pairings[idx]; if (!p) throw new Error('Eşleşme bulunamadı.');
    if (gw === '' || gw == null) { p.gw = p.gb = null; return; }
    gw = +gw; if (!(gw >= 0 && gw <= 4) || (gw * 2) % 1) throw new Error('Oyun puanı 0 ile 4 arasında, 0,5 adımlı olmalı.');
    p.gw = gw; p.gb = 4 - gw; p.ff = false;
  }

  /* ---- Faz 3: kadro bildirimi, masa sonuçları, eksik sporcu, hükmen ---- */
  const BD = (n) => Array.from({ length: n }, () => null);
  /** Masaya çıkmayan sporcu sayacı (round'dan önceki turlar). Sınır: ayarlardaki noShowLimit (varsayılan 1; yönerge 8.5.4 metni 2). */
  function noShowCount(tn, round) {
    const n = {}; for (let r = 0; r < Math.min(round - 1, tn.rounds.length); r++) { const ns = tn.rounds[r].noshow || {};
      Object.values(ns).forEach(L => (L || []).forEach(id => { n[id] = (n[id] || 0) + 1; })); }
    return n;
  }
  const barredSet = (tn, round) => { const lim = Math.max(1, +tn.settings.noShowLimit || 2), c = noShowCount(tn, round), s = new Set();
    Object.keys(c).forEach(id => { if (c[id] >= lim) s.add(id); }); return s; };
  /** Verilen turda kadroya girebilecek sporcular (ana liste sırasıyla). */
  const eligible = (tn, teamId, round) => { const t = tn.teams.find(x => x.id === teamId); if (!t) return []; const bar = barredSet(tn, round); return t.players.filter(p => !bar.has(p.id)); };
  /** Varsayılan kadro (yönerge 8.4.3-8.4.4): 1. tur ana listedeki ilk dört; sonraki turlar önceki turun dördü (en son verilen kadro geçerlidir).
   *  Masaya çıkmayıp elenen sporcunun yerine yedek girer; yedek yoksa masa boş kalır. */
  function defaultSlots(tn, round, teamId) {
    const t = tn.teams.find(x => x.id === teamId); if (!t) return BD(4);
    const bar = barredSet(tn, round), idx = (id) => t.players.findIndex(p => p.id === id);
    const pl = tn.plan && tn.plan[round] && tn.plan[round][teamId];
    if (pl && pl.length === 4 && pl.every(id => id == null || (idx(id) >= 0 && !bar.has(id)))) return pl.slice();
    let base = null;
    for (let r = round - 2; r >= 0; r--) { const L = tn.rounds[r] && tn.rounds[r].lineups && tn.rounds[r].lineups[teamId];
      if (L && L.every(id => id == null || idx(id) >= 0) && L.some(id => id)) { base = L.filter(Boolean); break; } }
    let ids = (base || []).filter(id => !bar.has(id));
    if (!base) ids = [];
    for (const p of t.players) { if (ids.length >= 4) break; if (!bar.has(p.id) && !ids.includes(p.id)) ids.push(p.id); }
    ids.sort((x, y) => idx(x) - idx(y)); while (ids.length < 4) ids.push(null); return ids.slice(0, 4);
  }

  /** Maça çıkış listesinde sporcuyu yedeğe alır: ana listeden silinmez; altındaki sporcular bir yukarı kayar, yedekten ilk uygun sporcu sona girer. */
  function benchPlayer(tn, round, tid, pid) {
    lockGuard(tn, round, tid);
    const { t, p } = find(tn, tid, pid), R = tn.rounds[round - 1], bar = barredSet(tn, round), idx = (id) => t.players.findIndex(x => x.id === id);
    const cur = ((R && R.lineups && R.lineups[tid]) || defaultSlots(tn, round, tid)).slice();
    if (!cur.includes(p.id)) throw new Error('Sporcu zaten yedekte.');
    const ids = cur.filter(id => id && id !== p.id);
    for (const q of t.players) { if (ids.length >= 4) break; if (q.id !== p.id && !bar.has(q.id) && !ids.includes(q.id) && !cur.includes(q.id) && !((tn.bench && tn.bench[round] && tn.bench[round][tid]) || []).includes(q.id)) ids.push(q.id); }
    const bl = ((tn.bench && tn.bench[round] && tn.bench[round][tid]) || []).filter(x => x !== p.id);
    for (const id of bl.slice()) { if (ids.length >= 4) break; if (!bar.has(id) && !ids.includes(id)) { ids.push(id); bl.splice(bl.indexOf(id), 1); } }
    ids.sort((a, b) => idx(a) - idx(b)); while (ids.length < 4) ids.push(null);
    ((tn.bench = tn.bench || {})[round] = tn.bench[round] || {})[tid] = bl;
    const b = ((tn.bench = tn.bench || {})[round] = tn.bench[round] || {}); b[tid] = (b[tid] || []).filter(x => x !== p.id).concat(p.id);
    return applySlots(tn, round, tid, ids, `${p.name}: ${round}. tur maça çıkış listesinde yedeğe alındı`);
  }
  /** Yedekteki sporcuyu asile alır: listedeki en alt sıradaki asil sporcunun yerine geçer. */
  function promotePlayer(tn, round, tid, pid) {
    lockGuard(tn, round, tid);
    const { t, p } = find(tn, tid, pid), R = tn.rounds[round - 1], idx = (id) => t.players.findIndex(x => x.id === id);
    const cur = ((R && R.lineups && R.lineups[tid]) || defaultSlots(tn, round, tid)).slice();
    if (cur.includes(p.id)) throw new Error('Sporcu zaten asil listede.');
    const ids = cur.filter(Boolean); let out = null; if (ids.length >= 4) { ids.sort((a, b) => idx(a) - idx(b)); out = ids.pop(); }
    ids.push(p.id); ids.sort((a, b) => idx(a) - idx(b)); while (ids.length < 4) ids.push(null);
    tn.bench = tn.bench || {}; const bb = (tn.bench[round] = tn.bench[round] || {}); bb[tid] = (bb[tid] || []).filter(x => x !== p.id); if (out) bb[tid].push(out);
    return applySlots(tn, round, tid, ids, `${p.name}: ${round}. tur maça çıkış listesinde asile alındı`);
  }
  /** Başlangıca dön: o turun maça çıkış listesi, ana listedeki ilk dört (uygun) sporcuya sıfırlanır; yedek/çıkarma kayıtları silinir. */
  function resetLineup(tn, round, tid) {
    lockGuard(tn, round, tid);
    const { t } = find(tn, tid), bar = barredSet(tn, round), idx = (id) => t.players.findIndex(x => x.id === id);
    const ids = t.players.filter(p => !bar.has(p.id)).slice(0, 4).map(p => p.id); ids.sort((a, b) => idx(a) - idx(b)); while (ids.length < 4) ids.push(null);
    applySlots(tn, round, tid, ids, `${round}. tur maça çıkış listesi başlangıca döndürüldü`);
    if (tn.plan && tn.plan[round]) delete tn.plan[round][tid]; if (tn.bench && tn.bench[round]) delete tn.bench[round][tid]; return ids;
  }
  function applySlots(tn, round, tid, ids, text) {
    const R = tn.rounds[round - 1], t = tn.teams.find(x => x.id === tid);
    if (R && R.pairings && R.pairings.some(x => x.w === tid || x.b === tid)) setLineup(tn, round, tid, ids);
    else { if (R) { R.lineups = R.lineups || {}; R.lineups[tid] = ids; } tn.plan = tn.plan || {}; (tn.plan[round] = tn.plan[round] || {})[tid] = ids; }
    log(tn, t, text); return ids;
  }
  /** Turun maça çıkış sırası: önce 4 asil (ana liste sırasıyla), sonra yedekler; yedeğe alınanlar listenin en altında (alınış sırasıyla). */
  function roundOrder(tn, round, tid) {
    const t = tn.teams.find(x => x.id === tid), R = tn.rounds[round - 1];
    const sl = ((R && R.lineups && R.lineups[tid]) || defaultSlots(tn, round, tid)).filter(Boolean), by = (id) => t.players.find(p => p.id === id);
    const bn = ((tn.bench && tn.bench[round] && tn.bench[round][tid]) || []).filter(id => by(id) && !sl.includes(id));
    return sl.map(by).concat(t.players.filter(p => !sl.includes(p.id) && !bn.includes(p.id)), bn.map(by));
  }
  function ensureLineups(tn, round) {
    const r = tn.rounds[round - 1]; if (!r) return; r.lineups = r.lineups || {};
    const ids = [].concat(...r.pairings.map(p => [p.w, p.b]), r.byes || []);
    ids.forEach(id => { if (!r.lineups[id]) r.lineups[id] = defaultSlots(tn, round, id); });
  }
  /** Kadro kuralı: yalnız ana listedeki sporcular, tekrar yok, ana liste sırası bozulmadan (yönerge 8.4.2). Boş = eksik sporcu (masa +/-). */
  function checkSlots(team, slots, barred) {
    if (!Array.isArray(slots) || slots.length !== 4) return 'Kadro 4 masadan oluşur.';
    const idx = slots.filter(Boolean).map(id => team.players.findIndex(p => p.id === id));
    if (idx.some(i => i < 0)) return 'Kadroda ana listede olmayan sporcu var.';
    if (new Set(idx).size !== idx.length) return 'Aynı sporcu iki masada olamaz.';
    if (barred && slots.some(id => id && barred.has(id))) return 'Masaya çıkmayan sporcu sonraki turlarda kadroda yer alamaz (yönerge 8.5.4).';
    for (let i = 1; i < idx.length; i++) if (idx[i] < idx[i - 1]) return 'Kadro, ana liste sırasını bozmadan yazılmalıdır (küçük sıradaki sporcu daha üst masada).';
    return '';
  }
  /** Maça çıkış listesi kontrolü (yönerge 8.4/8.5 + esame değişiklik kuralı). errors: yazdırmayı engeller; warnings: bilgi. */
  function checkLineup(tn, round, tid) {
    const t = tn.teams.find(x => x.id === tid), R = tn.rounds[round - 1], errors = [], warnings = [];
    if (!t) return { errors: ['Takım bulunamadı.'], warnings };
    const slots = ((R && R.lineups && R.lineups[tid]) || defaultSlots(tn, round, tid)).slice(), bar = barredSet(tn, round);
    const e = checkSlots(t, slots, bar); if (e) errors.push(e);
    const ranks = slots.filter(Boolean).map(id => { const p = t.players.find(x => x.id === id); return p ? startRank(t, p) : 0; });
    for (let i = 1; i < ranks.length; i++) if (ranks[i] < ranks[i - 1]) { errors.push(`Kadro başlangıç sıra no (B.No) küçükten büyüğe sıralı olmalı (şu an: ${ranks.join('-')}).`); break; }
    const miss = slots.filter(x => !x).length;
    if (miss === 1) warnings.push('1 masa eksik (yönerge: en çok 1 eksikle oynanabilir; eksik masa hükmen kaybedilir).');
    if (miss >= 2) warnings.push(`${miss} masa eksik: yönergeye göre takım hükmen yenik sayılır.`);
    const inList = new Set(slots.filter(Boolean)), res = t.players.filter(p => !inList.has(p.id) && !bar.has(p.id));
    if (res.length > 2) warnings.push(`Yedek sayısı ${res.length} (en çok 2 yedek yazılır; fazlası forma basılmaz).`);
    return { errors, warnings };
  }
  function setLineup(tn, round, teamId, slots) {
    const r = tn.rounds[round - 1]; if (!r) throw new Error('Tur bulunamadı.');
    lockGuard(tn, round, teamId);
    const team = tn.teams.find(t => t.id === teamId), p = r.pairings.find(x => x.w === teamId || x.b === teamId);
    if (!team || (!p && !(r.byes || []).includes(teamId))) throw new Error('Takım bu turda oynamıyor.');
    const err = checkSlots(team, slots, barredSet(tn, round)); if (err) throw new Error(err);
    r.lineups = r.lineups || {}; r.lineups[teamId] = slots.map(x => x || null);
    if (p) { p.bres = ['', '', '', '']; recompute(tn, round, r.pairings.indexOf(p)); }
  }
  /** Masa planı: [{k, white: oyuncu|null, black: oyuncu|null}] */
  function boardPlan(tn, round, idx) {
    const r = tn.rounds[round - 1], p = r.pairings[idx], tw = tn.teams.find(t => t.id === p.w), tb = tn.teams.find(t => t.id === p.b);
    const lw = (r.lineups && r.lineups[p.w]) || defaultSlots(tn, round, p.w), lb = (r.lineups && r.lineups[p.b]) || defaultSlots(tn, round, p.b);
    return [0, 1, 2, 3].map(k => ({ k, white: tw.players.find(x => x.id === lw[k]) || null, black: tb.players.find(x => x.id === lb[k]) || null }));
  }
  /** Maç sonucunu masalardan hesaplar: eksik masa +/-; bir takımda 2+ eksik = hükmen (rakip 4-0, 2 MP); ikisinde de 2+ eksik = 0-0. */
  function recompute(tn, round, idx) {
    const p = tn.rounds[round - 1].pairings[idx], plan = boardPlan(tn, round, idx);
    const vw = plan.filter(b => !b.white).length, vb = plan.filter(b => !b.black).length;
    p.bres = (p.bres && p.bres.length === 4) ? p.bres : ['', '', '', ''];
    if (vw >= 2 || vb >= 2) {
      p.ff = true;
      if (vw >= 2 && vb >= 2) { p.bd = [[0, 0], [0, 0], [0, 0], [0, 0]]; p.gw = 0; p.gb = 0; }
      else if (vw >= 2) { p.bd = [[0, 1], [0, 1], [0, 1], [0, 1]]; p.gw = 0; p.gb = 4; }
      else { p.bd = [[1, 0], [1, 0], [1, 0], [1, 0]]; p.gw = 4; p.gb = 0; }
      return p;
    }
    p.ff = false; const bd = []; let ok = true;
    plan.forEach((b, k) => {
      if (!b.white && !b.black) bd.push([0, 0]); else if (!b.white) bd.push([0, 1]); else if (!b.black) bd.push([1, 0]);
      else { const v = p.bres[k]; if (v === '' || v == null) { ok = false; bd.push(null); } else if (v === 'F+') bd.push([1, 0]); else if (v === 'F-') bd.push([0, 1]); else if (v === 'FF') bd.push([0, 0]); else bd.push([+v, 1 - +v]); }
    });
    if (!ok) { p.bd = null; p.gw = p.gb = null; return p; }
    p.bd = bd; p.gw = bd.reduce((a, x) => a + x[0], 0); p.gb = bd.reduce((a, x) => a + x[1], 0); return p;
  }
  /** Masa sonucu: v = '1' (beyaz kazandı) | '0.5' | '0' (siyah kazandı) | '' (sil). */
  function setBoard(tn, round, idx, k, v) {
    const r = tn.rounds[round - 1], p = r && r.pairings[idx]; if (!p) throw new Error('Eşleşme bulunamadı.');
    if (!(k >= 0 && k < 4)) throw new Error('Geçersiz masa.');
    if (v !== '' && v != null && !['0', '0.5', '1', 'F+', 'F-', 'FF'].includes(String(v))) throw new Error('Masa sonucu 1, 1/2, 0, +/-, -/+ veya -/- olmalı.');
    p.bres = (p.bres && p.bres.length === 4) ? p.bres : ['', '', '', '']; p.bres[k] = v == null ? '' : String(v);
    return recompute(tn, round, idx);
  }
  /** Sporcu masaya çıkmadı: kadrodan düşer (masa boş = +/-), sonraki turlarda kadroya alınmaz; takımda 4 uygun sporcu kalmazsa sonraki eşlemede takım çıkarılır. */
  function setNoShow(tn, round, teamId, pid, v) {
    const r = tn.rounds[round - 1], team = tn.teams.find(t => t.id === teamId); if (!r || !team) throw new Error('Tur/takım bulunamadı.');
    if (!team.players.some(p => p.id === pid)) throw new Error('Sporcu bu takımda değil.');
    r.noshow = r.noshow || {}; const L = (r.noshow[teamId] || []).filter(x => x !== pid); if (v) L.push(pid);
    if (L.length) r.noshow[teamId] = L; else delete r.noshow[teamId];
    if (v) { const cur = (r.lineups && r.lineups[teamId]) || defaultSlots(tn, round, teamId); r.lineups = r.lineups || {};
      r.lineups[teamId] = cur.map(id => (id === pid ? null : id)); const p = r.pairings.find(x => x.w === teamId || x.b === teamId);
      if (p) { p.bres = ['', '', '', '']; recompute(tn, round, r.pairings.indexOf(p)); } }
    return L;
  }
  /** Eşleme öncesi: 4 uygun sporcusu kalmayan takımlar eşlemeden çıkarılır; çıkarılan takım adları döner. */
  function autoWithdraw(tn, round) {
    const out = []; activeTeams(tn).forEach(t => { if (eligible(tn, t.id, round).length < 4) { t.withdrawn = true; out.push(t.name);
      tn.esame.push({ at: Date.now(), team: t.name, text: 'Yedek sporcu kalmadığı için eşlemeden çıkarıldı (masaya çıkmayan sporcular).' }); } });
    return out;
  }
  const setAbsentNext = (tn, ids) => { tn.nextAbsent = (ids || []).filter(id => tn.teams.some(t => t.id === id)); };
  /** Uyarılar: hükmenle biten maç sayısı; iki hükmen turu olan takım turnuvadan çıkarılır (yönerge 8.5). */
  function forfeitInfo(tn) {
    const n = {}; tn.teams.forEach(t => { n[t.id] = 0; });
    tn.rounds.forEach((r, ri) => r.pairings.forEach((p, i) => { if (!p.ff) return; const plan = boardPlan(tn, ri + 1, i);
      if (plan.filter(b => !b.white).length >= 2) n[p.w]++; if (plan.filter(b => !b.black).length >= 2) n[p.b]++; }));
    return n;
  }
  /** Yönerge 5.2: yarışmadan çıkartılan veya son turda hükmen kaybeden takım ödül hakkı iddia edemez (başhakem aksi karar verirse geçerli: team.awardOk). Dönen: {takımId: neden|''} */
  function awardInfo(tn) {
    const o = {}, last = tn.rounds.length; tn.teams.forEach(t => { o[t.id] = ''; });
    tn.teams.forEach(t => { if (t.withdrawn) o[t.id] = t.wdWhy === 'cekildi' ? 'turnuvadan çekildi' : 'turnuvadan çıkarıldı'; });
    if (last && tn.settings.rounds && last >= tn.settings.rounds) tn.rounds[last - 1].pairings.forEach((p, i) => { if (!p.ff) return; const plan = boardPlan(tn, last, i);
      if (plan.filter(b => !b.white).length >= 2) o[p.w] = o[p.w] || 'son turda hükmen yenik'; if (plan.filter(b => !b.black).length >= 2) o[p.b] = o[p.b] || 'son turda hükmen yenik'; });
    tn.teams.forEach(t => { if (t.awardOk === true) o[t.id] = ''; });
    return o;
  }
  const setAwardOk = (tn, teamId, v) => { const t = tn.teams.find(x => x.id === teamId); if (!t) throw new Error('Takım bulunamadı.'); t.awardOk = !!v; };
  /** İlk dört derece: ödül dışı kalan takımlar atlanır. */
  function podium(tn, n) { const ai = awardInfo(tn); return standings(tn).filter(x => !ai[x.id]).slice(0, n || 4); }
  const setWithdrawn = (tn, teamId, v) => { const t = tn.teams.find(x => x.id === teamId); if (!t) throw new Error('Takım bulunamadı.'); t.withdrawn = !!v; t.wdRound = v ? tn.rounds.length : 0; t.wdWhy = v ? 'cikarildi' : ''; };
  /** Turnuvadan çekilme (yalnız İsviçre, eşleme başladıktan sonra): oynanmış/eşlenmiş maçlara dokunulmaz, sonraki turlarda eşlenmez, sıralamada kalır. */
  function withdrawTeam(tn, teamId) {
    const t = tn.teams.find(x => x.id === teamId); if (!t) throw new Error('Takım bulunamadı.');
    if (!tn.started) throw new Error('Turnuva başlamadan takım silinir; çekilme eşleme başladıktan sonra yapılır.');
    if (tn.settings.system !== 'isvicre') throw new Error('Yalnız İsviçre sistemi turnuvalarda takım çekilebilir (Berger tablosu bozulur).');
    if (t.withdrawn) throw new Error('Takım zaten turnuvada değil.');
    t.withdrawn = true; t.wdRound = tn.rounds.length; t.wdWhy = 'cekildi'; tn.nextAbsent = (tn.nextAbsent || []).filter(id => id !== t.id);
    tn.esame.push({ at: Date.now(), team: t.name, text: `Turnuvadan çekildi (${t.wdRound}. turdan sonra; sonraki turlarda eşlenmeyecek)` }); return t;
  }
  /** Çekilmeyi geri al: yalnız çekildiği turdan sonra yeni eşleme yapılmadıysa. */
  const canReinstate = (tn, t) => !!(t && t.withdrawn && t.wdWhy === 'cekildi' && tn.rounds.length === t.wdRound);
  function reinstateTeam(tn, teamId) {
    const t = tn.teams.find(x => x.id === teamId); if (!t) throw new Error('Takım bulunamadı.');
    if (!canReinstate(tn, t)) throw new Error('Çekilme geri alınamaz: sonraki tur eşlemesi yapıldı ya da takım çekilmedi.');
    t.withdrawn = false; t.wdRound = 0; t.wdWhy = '';
    tn.esame.push({ at: Date.now(), team: t.name, text: 'Turnuvadan çekilme geri alındı' }); return t;
  }
  function removeLastRound(tn) { if (!tn.rounds.length) throw new Error('Silinecek tur yok.'); tn.rounds.pop(); return tn; }
  /** Sıralama: MP → Res. → MPSum → BT (SM ile doğrulandı). Masa sonuçları (bd) girilmediyse BT 0 olur. */
  const TB_LABEL = { res: 'Aralarındaki maç (Res.) [14]', mpsum: 'Olympiad Khanty Mansysk Matchpoints (MPSum) [56]', bt: 'Masa eşitlik bozma (BT, 100/94/90/88) [15]', gp: 'Masa puanı (OP) [1]', sb: 'Sonneborn-Berger (SB, maç puanı)', wins: 'Kazanılan maç sayısı', bh: 'Buchholz (rakip maç puanları toplamı)', bh1: 'Buchholz -1 (en düşük rakip hariç)', bhgp: 'Buchholz masa puanı (rakiplerin OP toplamı)', gsb: 'Sonneborn-Berger (masa puanı)', bc: 'Masa sayısı (BC) [78]: masa no × masada alınan puan toplamı, düşük olan üstte', tbr: 'Üst masa sonuçları (TBR) [89]: 1. masa puanı, eşitse 2., 3., 4. masa', bbe: 'Alt masa eleme (BBE) [90]: alt masa çıkarılarak toplam (1-3, sonra 1-2, sonra 1. masa)' };
  /** Swiss-Manager eşitlik bozma numaraları (yalnız karşılığı kesin olanlar). Maç puanı = 13. */
  const TB_NO = { mp: 13, gp: 1, res: 14, mpsum: 56, bt: 15, bc: 78, tbr: 89, bbe: 90 };
  const TB_SHORT = { res: 'Res.', mpsum: 'MPSum', bt: 'BT', gp: 'OP', sb: 'SB', wins: 'Gal.', bh: 'BH', bh1: 'BH-1', bhgp: 'BH-OP', gsb: 'SB-OP', bc: 'BC', tbr: 'TBR', bbe: 'BBE' };
  const tbOrder = (tn) => eng().cleanOrder(tn.settings && tn.settings.tieOrder);
  /** Eşitlik bozma ölçütlerinin seçimi/sırası (Maç puanı her zaman ilk; en sonda kura). Turnuva sırasında da değişebilir: yalnız sıralamayı etkiler. */
  function setMinRating(tn, v) { guard(tn); tn.settings.minRating = Math.max(0, Math.round(+v) || 0); seed(tn); return tn.settings.minRating; }
  /** Eşitlik bozma değerinin görünümü (tablo/çıktı). */
  const fmtH = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const tbFmt = (k, x) => (k === 'bt' ? String(Math.round(x.bt)) : Array.isArray(x[k]) ? x[k].map(fmtH).join(' / ') : (k === 'gp' || k === 'sb' || k === 'bc') ? fmtH(x[k]) : String(x[k]));
  function setTieOrder(tn, order) { tn.settings.tieOrder = eng().cleanOrder(order); return tn.settings.tieOrder; }
  function standings(tn) {
    const E = eng(), act = activeTeams(tn), tpn = {}; tn.teams.forEach(t => { tpn[t.id] = t.tpn; });
    const done = tn.rounds.filter(r => resultsComplete(r)), by = new Map(tn.teams.map(t => [t.id, t]));
    return E.rank(tn.teams.map(t => t.id), done, tpn, { byeMP: tn.settings.bye.mp, byeGP: tn.settings.bye.gp, order: tbOrder(tn) }).map(x => Object.assign({ team: by.get(x.id) }, x));
  }

  /** Güvenli kopya: bilinmeyen alanlar atılır (yedekten gelen veri için). */
  function fix(raw) {
    const base = newTournament(raw && raw.info); const o = Object.assign(base, { id: ID_RE.test(String(raw && raw.id)) ? String(raw.id) : base.id });
    o.assets = raw && raw.assets && typeof raw.assets === 'object' ? raw.assets : {}; o.card = raw && raw.card && typeof raw.card === 'object' ? raw.card : {}; o.lastRatingBatch = raw && raw.lastRatingBatch ? String(raw.lastRatingBatch).slice(0, 40) : undefined; o.lastRatingAt = +(raw && raw.lastRatingAt) || undefined;
    o.groupId = ID_RE.test(String(raw && raw.groupId)) ? String(raw.groupId) : ''; o.created = +raw.created || base.created; o.status = ['aktif', 'tamamlandi', 'arsiv'].includes(raw.status) ? raw.status : 'aktif';
    o.settings = Object.assign(base.settings, raw.settings || {}); o.settings.tieOrder = eng().cleanOrder(o.settings.tieOrder); /* eski varsayılan → TSF belgesindeki yeni varsayılan; elle değiştirilmiş sıra korunur */ { const TE = eng(), cur = o.settings.tieOrder.join(); if ([['mpsum', 'gp', 'res'], ['res', 'mpsum', 'bt'], ['res', 'bt']].some(d => d.join() === cur)) o.settings.tieOrder = (['berger', 'cift-berger'].includes(o.settings.system) ? TE.TB_BERGER : TE.TB_DEFAULT).slice(); } o.settings.minRating = Math.max(0, Math.round(+o.settings.minRating) || 0); o.settings.sysPref = ['isvicre', 'berger', 'cift-berger'].includes(o.settings.sysPref) ? o.settings.sysPref : null; o.settings.roundsPref = +o.settings.roundsPref >= 1 ? Math.min(12, Math.round(+o.settings.roundsPref)) : null; o.settings.initialWhite = o.settings.initialWhite !== false; o.started = !!raw.started; o.plan = (raw.plan && typeof raw.plan === 'object') ? raw.plan : {}; o.captains = (raw.captains && typeof raw.captains === 'object') ? raw.captains : {}; o.bench = (raw.bench && typeof raw.bench === 'object') ? raw.bench : {}; o.esame = (Array.isArray(raw.esame) ? raw.esame : []).slice(-500).map(e => ({ at: +e.at || 0, team: clean(e.team), text: clean(e.text) })); o.rounds = [];
    o.teams = (Array.isArray(raw.teams) ? raw.teams : []).map(t => ({ id: ID_RE.test(String(t.id)) ? String(t.id) : uid(), mno: +t.mno || 0, name: clean(t.name), captain: clean(t.captain), coach: clean(t.coach),
      district: clean(t.district), tel: clean(t.tel), group: clean(t.group), tpn: +t.tpn || 0, tpnManual: !!t.tpnManual, withdrawn: !!t.withdrawn, wdRound: +t.wdRound || 0, wdWhy: ['cekildi', 'cikarildi'].includes(t.wdWhy) ? t.wdWhy : '', awardOk: t.awardOk === true, captainId: ID_RE.test(String(t.captainId || '')) ? String(t.captainId) : '',
      players: (Array.isArray(t.players) ? t.players : []).map((p, i) => ({ id: ID_RE.test(String(p.id)) ? String(p.id) : uid(), name: clean(p.name), tc: clean(p.tc), ukd: +p.ukd || 0, elo: +p.elo || 0,
        birth: toISO(p.birth), birthYear: +p.birthYear || 0, ageOk: p.ageOk === true ? true : null, female: !!p.female, club: clean(p.club), fideno: clean(p.fideno), license: p.license === true ? true : (p.license === false ? false : null), order: +p.order || i + 1, ratingLog: Array.isArray(p.ratingLog) ? p.ratingLog.slice(-50) : undefined })) }));
    const ok = new Set(o.teams.map(t => t.id)), g = (v) => (v == null || v === '' ? null : (isFinite(+v) ? Math.max(0, Math.min(4, +v)) : null));
    const pid = new Map(); o.teams.forEach(t => pid.set(t.id, new Set(t.players.map(p => p.id))));
    const bit = (x) => (Array.isArray(x) && x.length === 2 && isFinite(+x[0]) && isFinite(+x[1]) ? [Math.max(0, Math.min(1, +x[0])), Math.max(0, Math.min(1, +x[1]))] : null);
    o.rounds = (Array.isArray(raw.rounds) ? raw.rounds : []).slice(0, 20).map(r => {
      const lin = {}; Object.entries(r.lineups && typeof r.lineups === 'object' ? r.lineups : {}).forEach(([tid, L]) => {
        if (ok.has(tid) && Array.isArray(L) && L.length === 4) lin[tid] = L.map(id => (pid.get(tid).has(id) ? id : null)); });
      const nsh = {}; Object.entries(r.noshow && typeof r.noshow === 'object' ? r.noshow : {}).forEach(([tid, L]) => { if (ok.has(tid) && Array.isArray(L)) { const l = L.filter(id => pid.get(tid).has(id)); if (l.length) nsh[tid] = l; } });
      return {
        pairings: (Array.isArray(r.pairings) ? r.pairings : []).filter(p => ok.has(p.w) && ok.has(p.b)).map(p => {
          const bd = Array.isArray(p.bd) && p.bd.length === 4 && p.bd.every(bit) ? p.bd.map(bit) : null;
          return { w: p.w, b: p.b, gw: g(p.gw), gb: g(p.gb), ff: !!p.ff, bd, bres: (Array.isArray(p.bres) && p.bres.length === 4 ? p.bres : ['', '', '', '']).map(v => (['0', '0.5', '1'].includes(String(v)) ? String(v) : '')) };
        }),
        byes: (Array.isArray(r.byes) ? r.byes : []).filter(t => ok.has(t)), absent: (Array.isArray(r.absent) ? r.absent : []).filter(t => ok.has(t)), lineups: lin, noshow: nsh };
    });
    o.nextAbsent = (Array.isArray(raw.nextAbsent) ? raw.nextAbsent : []).filter(t => ok.has(t));
    return o;
  }

  const API = { LIMITS, setLimits, roundDone: (tn, round) => { const r = tn.rounds[round - 1]; return !!(r && r.pairings.length && resultsComplete(r)); }, roundLocked, fullName, checkLineup, resetLineup, captainIdFor, captainNameFor, roundOrder, startRank, setCaptain, captainOf, captainName, benchPlayer, promotePlayer, TB_LABEL, TB_SHORT, tbOrder, setTieOrder, setMinRating, tbFmt, TB_NO, startPlan, setSysPref, setRoundsPref, setInitialWhite, setBye, withdrawTeam, reinstateTeam, canReinstate, editTeam, fixInfo, addTeam, removeTeam, mergeTeams, compactTpn, awardInfo, setAwardOk, podium, noShowCount, eligible, setNoShow, autoWithdraw, defaultSlots, ensureLineups, checkSlots, setLineup, boardPlan, recompute, setBoard, setAbsentNext, forfeitInfo, setWithdrawn, start, pairNext, setResult, removeLastRound, standings, activeTeams, resultsComplete, toISO, trDate, preset, ageIssue, ageIssues, editPlayer, addPlayer, removePlayer, movePlayer, ageDecision, lineup, fold, parseTeams, parsePlayers, build, strength, rating, seed, moveTpn, resetTpn, validate, newTournament, fix, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Team = API;
})(typeof window !== 'undefined' ? window : globalThis);
