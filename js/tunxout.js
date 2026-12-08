/* Eşlendir kategorisini Swiss-Manager (.TUNx) dosyasına yazar. Saf mantık (UMD).
 * Sabit parçalar (başlık sayıları, 95 bölümü, tur satırı, sporcu bloğu) js/tunxtpl.js içindedir; değişen kısımlar yeniden üretilir:
 *   93 başlık dizgeleri · 95[4,21,23] tur/sporcu sayıları · a3 tur saatleri · a5 sporcular · b3 eşleşmeler · d3 bölüm konumları · e3 son. */
(function (root) {
  'use strict';
  const ENG = (typeof module !== 'undefined' && module.exports) ? require('../engine.js') : root.Engine;
  const TPL = (typeof module !== 'undefined' && module.exports) ? require('./tunxtpl.js') : root.TunXTpl;
  const b64 = (s) => { if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64')); const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
  const CODE = { '1-0': 1, '1/2': 2, '0-1': 3, '+-': 4, '-+': 5, '--': 6 };
  const TAG = (t) => [t, 0xff, 0x89, 0x44];

  function writer() {
    const parts = []; let len = 0;
    const push = (u) => { parts.push(u); len += u.length; };
    const u16 = (v) => push(new Uint8Array([v & 255, (v >> 8) & 255]));
    const str = (s) => { s = String(s == null ? '' : s); const u = new Uint8Array(2 + 2 * s.length); u[0] = s.length & 255; u[1] = s.length >> 8; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); u[2 + 2 * i] = c & 255; u[3 + 2 * i] = c >> 8; } push(u); };
    const out = () => { const r = new Uint8Array(len); let o = 0; parts.forEach(p => { r.set(p, o); o += p.length; }); return r; };
    return { push, u16, str, out, pos: () => len };
  }
  const ymd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]) : 0; };
  const put32 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; };
  const cut = (s, n) => String(s || '').slice(0, n);

  /** 95[31..46]: eşitlik bozma listesi (u16 adet + en çok 7 SM numarası).
   *  95[651 + 19·k ..]: k. sıradaki ölçütün parametre kaydı (19 bayt; SM'de kaydedilmiş dosyalardan çözüldü):
   *    +4 en kötü sonuç (Buchholz/SB "hesaplamaya alınmayan" en kötü), +5 bayraklar (bit0: hükmen /P veya WIN "hükmenleri say";
   *    WIN için bit7 = WIN türü), +18 "Valid from 1 March 2026" (Buchholz/SB; WIN kaydında da 1 durur).
   *  Doğrulama: TSF varsayılanıyla yazılan dosya SM'de "DE (P) [81]", "Buchholz (2026) (0,0,1,-,-,0,1) [84]", "SB (2026) (0,0,0,-,1) [85]",
   *  "AOB (-) [77]", "WIN (GP,0,P) [68]" olarak açılır (TSF belgesi Şekil 1). */
  function tbBlock(s95, cat) {
    const st = cat.settings || {}, sys = cat.system === 'berger' ? 'tbBerger' : 'tbSwiss';
    const keys = (Array.isArray(st[sys]) ? st[sys] : ENG.DEFAULT_TB[sys === 'tbBerger' ? 'berger' : 'swiss']).filter(k => ENG.SM_TB_NUM[k]).slice(0, 7);
    for (let o = 31; o < 47; o++) s95[o] = 0;
    s95[31] = keys.length; keys.forEach((k, i) => { const n = ENG.SM_TB_NUM[k]; s95[33 + 2 * i] = n & 255; s95[34 + 2 * i] = n >> 8; });
    for (let o = TB_PAR; o < TB_PAR + 7 * 19; o++) s95[o] = 0;
    const v26 = st.tbUnplayed !== 'sm';
    keys.forEach((k, i) => {
      const b = TB_PAR + 19 * i, pr = (st.tbParams && st.tbParams[k]) ? ENG.tbParamsOf(st, k) : (ENG.TB_PARAM_DEFS[k] ? Object.assign({}, ENG.TB_PARAM_DEFS[k].def) : null);
      if (k === 'directfide') s95[b + 5] = pr && pr.forfP ? 1 : 0;
      else if (k === 'buchc1' || k === 'sb') { s95[b + 4] = Math.max(0, Math.min(2, +(pr && pr.worst) || 0)); s95[b + 5] = pr && pr.forfP ? 1 : 0; s95[b + 18] = v26 ? 1 : 0; }
      else if (k === 'wins') { s95[b + 5] = 128 | (pr && pr.forfWin === false ? 0 : 1); s95[b + 18] = 1; }
    });
  }
  const TB_PAR = 651;
  /** cat: başlatılmış kategori (turlar ve sonuçlarla); info: { name, arbiter, organizer, place, referees, deputy, email, web, tempo, federation } */
  function build(cat, info) {
    info = info || {};
    if (!cat.started || !cat.players.length) throw new Error('Önce kategoriyi başlatın (sporcular ve eşleşmeler olmalı).');
    const players = cat.players.slice().sort((a, b) => a.no - b.no);
    const noOf = new Map(players.map(p => [p.id, p.no]));
    const R = cat.rounds.length, N = players.length;
    const W = writer();
    /* 93: başlık */
    const today = new Date(), tdy = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
    const d0 = ymd(info.date) || tdy, d1 = Math.max(ymd(info.dateEnd), d0);
    const rdate = (i) => ymd(cat.schedule && cat.schedule.rounds && cat.schedule.rounds[i] && cat.schedule.rounds[i].d) || d0;
    const hdr = b64(TPL.hdr); put32(hdr, 24, d0);   // 93 bölümünün 28. baytı = başlangıç tarihi (YYYYMMDD)
    W.push(new Uint8Array(TAG(0x93))); W.push(hdr);
    const age = cat.name;
    const fed = cut(info.federation || 'TUR', 6);
    [cut(info.name, 120), cut(cat.name, 60), '', cut(info.arbiter, 60), cut(info.organizer, 100), cut(info.place, 100), cut(info.referees, 100), '', '', '', '',
      cut(cat.name.replace(/[^\wÇĞİÖŞÜçğıöşü]+/g, '_') + '.TUNx', 60), '', cut(age, 60), cut(info.tempo, 60), '', '', '', '', '', fed, cut(info.deputy, 60), '', cut(info.email, 60), cut(info.web, 60), fed].forEach(s => W.str(s));
    W.push(new Uint8Array(212));   // başlık sonu: 212 sıfır bayt (SM bölüm boyutunu denetler)
    /* 95: sabit tablo; tur ve sporcu sayısı */
    const s95 = b64(TPL.s95).slice(); s95[4] = Math.max(4, R); s95[21] = R & 255; s95[22] = R >> 8; s95[23] = N & 255; s95[24] = N >> 8;
    tbBlock(s95, cat);
    put32(s95, 11, d0); put32(s95, 17, d1); put32(s95, 75, rdate(0)); put32(s95, 79, rdate(Math.max(0, R - 1)));
    const at95 = W.pos(); W.push(s95);
    /* a3: tur saatleri */
    const at3 = W.pos(); W.push(new Uint8Array(TAG(0xa3)));
    /* a3[48..49] = o turdaki b3 kayıt sayısı (SM her sporcuyu bir kayıtla bekler: eşleşme + bye + gelmedi) */
    const recCount = (i) => { const rd = cat.rounds[i], seen = new Set(); rd.pairings.forEach(p => { seen.add(p.w); seen.add(p.b); }); (rd.byes || []).forEach(b => seen.add(b.p)); return rd.pairings.length + (rd.byes || []).length + players.filter(p => !seen.has(p.id)).length; };
    const entry = b64(TPL.entry), entryOff = b64(TPL.entryOff), nEnt = Math.max(4, R), boards = Math.ceil(N / 2);
    const times = (cat.schedule && cat.schedule.rounds) || [];
    for (let i = 0; i < nEnt; i++) {
      const on = i < R, e = (on ? entry : entryOff).slice();
      const t = (times[i] && times[i].t) || (cat.schedule && cat.schedule.t1) || '10:00';
      for (let k = 0; k < 5; k++) { e[2 + 2 * k] = t.charCodeAt(k) || 48; e[3 + 2 * k] = 0; }
      if (on) { const rd = rdate(i); put32(e, 42, rd); put32(e, 56, rd); put32(e, 60, rd); e[46] = 1; e[47] = 0; const nr = recCount(i); e[48] = nr & 255; e[49] = nr >> 8; }
      W.push(e);
    }
    /* a5: sporcular */
    const at5 = W.pos(); W.push(new Uint8Array(TAG(0xa5)));
    const blk = b64(TPL.blk);
    players.forEach((p, i) => {
      W.str(cut(p.surname, 30)); W.str(cut(p.firstname, 30)); W.str(''); W.str(''); W.str(''); W.str(/[1-9]/.test(String(p.tc || '')) ? cut(String(p.tc).replace(/\D/g, '').padStart(11, '0').slice(-11), 11) : ''); W.u16(0); W.u16(0); W.u16(0); W.str(cut(p.club, 40));
      W.str(cut(p.fed, 3));
      const b = blk.slice(2); const el = Math.min(+p.elo || 0, 65535), uk = Math.min(+p.rating || 0, 65535), no = i + 1;
      b[46] = el & 255; b[47] = el >> 8; b[48] = uk & 255; b[49] = uk >> 8;
      b[44] = p.female ? 1 : 0;
      const bm = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(p.birthDate || ''));
      if (bm) put32(b, 52, (+bm[1]) * 10000 + (+bm[2]) * 100 + (+bm[3]));
      const fid = parseInt(String(p.fideNo || '').replace(/\D/g, ''), 10); if (fid > 0 && fid < 4294967295) put32(b, 62, fid);
      b[60] = no & 255; b[61] = no >> 8; b[94] = no & 255; b[95] = no >> 8;
      W.push(b);
    });
    /* b3: eşleşmeler */
    const at3b = W.pos(); W.push(new Uint8Array(TAG(0xb3)));
    const game = (w, bb, x) => { const g = new Uint8Array(21); g[0] = w & 255; g[1] = w >> 8; g[2] = bb & 255; g[3] = bb >> 8; g[4] = x & 255; g[5] = x >> 8; W.push(g); };
    cat.rounds.forEach(rd => {
      rd.pairings.forEach(p => game(noOf.get(p.w), noOf.get(p.b), CODE[p.result] || 0));
      /* SM sırası: önce PAB (65535/9), sonra eşlenmeyen/gelmeyen (65534) kayıtlar */
      (rd.byes || []).filter(by => by.type === 'bye').forEach(by => game(noOf.get(by.p), 65535, 9));
      (rd.byes || []).filter(by => by.type !== 'bye').forEach(by => game(noOf.get(by.p), 65534, 0));
      /* SM her turda her sporcuyu bir kayıtla bekler: eşleşmeyen/bye almayan sporcu 0 puanlı (gelmedi) yazılır */
      const seen = new Set(); rd.pairings.forEach(p => { seen.add(p.w); seen.add(p.b); }); (rd.byes || []).forEach(by => seen.add(by.p));
      players.forEach(p => { if (!seen.has(p.id)) game(p.no, 65534, 0); });
    });
    /* d3: bölüm konumları */
    const atd = W.pos(); W.push(new Uint8Array(TAG(0xd3)));
    const d3 = new Uint8Array(28); const dv = new DataView(d3.buffer); dv.setUint32(0, at3, true); dv.setUint32(4, at5, true); dv.setUint32(8, at3b, true); dv.setUint32(12, atd, true); W.push(d3);
    W.push(new Uint8Array(TAG(0xe3)));
    return W.out();
  }
  /** Dışa aktarmadan önce kullanıcıya gösterilecek uyarılar. Yarım puanlık bye (½): Swiss-Manager'ın yarım bye kodu bu depoda bilinmediğinden
   *  65534 / 0 (0 puanlı) olarak yazılır; SM'ye ½ puan olarak aktarılmaz. */
  function warnings(cat) {
    const out = [], noOf = new Map(cat.players.map(p => [p.id, p.no]));
    cat.rounds.forEach((rd, i) => (rd.byes || []).forEach(b => { if (b.type === 'half') out.push((i + 1) + '. tur, #' + noOf.get(b.p) + ': yarım puanlık bye SM dosyasına 0 puanlı olarak yazılır (½ puanı SM’de elle girin).'); }));
    return out;
  }
  const api = { build, warnings, CODE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TunXOut = api;
})(typeof window !== 'undefined' ? window : this);
