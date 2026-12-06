/* İsviçre eşlendirme düzeltmeleri (FIDE Arbiter Manual 2026, C.04.1-C.04.3): [C2] [C3] [C9] 5.2.2, masa sırası, float işaretleri,
 * pairMode ('sm' varsayılan | 'fide2026': topscorer '>', hükmenli çift tekrar eşlenir, yarım bye PAB'ı engellemez, 1. tur rengi TPN paritesi),
 * 'neden bu eşleşme' açıklaması (C.04.1:9). */
const { assert, t, done } = require('./_h');
const E = require('../engine.js');
const T = E._t;
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), no: i + 1, surname: 'S' + (i + 1), firstname: 'x', rating: 2000 - i * 10, status: 'active', joinRound: 1 }));
const G = (w, b, result) => ({ w, b, result });
const pr = (res) => res.pairs.map(p => p.w + '-' + p.b).sort().join(' ');
const OPT = (round, tr, extra) => Object.assign({ round, totalRounds: tr, initialWhite: true }, extra || {});

/* ---- yardımcı: son turda iki topscorer-olmayan/olan sporcu, ikisi de aynı mutlak renk tercihli (geçmiş: 8 tur) */
function lastRoundState(scoreA, scoreB) {
  // A ve B 8'er oyun oynadı (kukla rakiplerle), renk 'BWBBWBWB' (W=3,B=5 → mutlak W tercihi); puan scoreA / scoreB
  const col = 'BWBBWBWB';
  const players = [{ id: 'A', no: 1, surname: 'A', firstname: 'a', rating: 1900, status: 'active', joinRound: 1 }, { id: 'B', no: 2, surname: 'B', firstname: 'b', rating: 1800, status: 'active', joinRound: 1 }];
  const rounds = [];
  const mkRes = (sc, k) => { let w = Math.floor(sc); let half = sc - w; const arr = Array.from({ length: 8 }, (_, i) => (i < w ? 1 : (i === w && half ? 0.5 : 0))); return arr[k]; };
  for (let k = 0; k < 8; k++) {
    const pairings = [];
    ['A', 'B'].forEach((id, q) => {
      const d = 'D' + id + k, sc = q === 0 ? scoreA : scoreB, v = mkRes(sc, k), white = col[k] === 'W';
      if (k === 0) players.push({ id: d, no: 100 + players.length, surname: d, firstname: 'd', rating: 1000, status: 'withdrawn', joinRound: 1 });
      else players.push({ id: d, no: 100 + players.length, surname: d, firstname: 'd', rating: 1000, status: 'withdrawn', joinRound: 1 });
      const resW = white ? v : 1 - v;   // beyaz için puan
      pairings.push(G(white ? id : d, white ? d : id, resW === 1 ? '1-0' : resW === 0.5 ? '1/2' : '0-1'));
    });
    rounds.push({ pairings, byes: [] });
  }
  return { players, rounds, settings: { byePoints: 1 } };
}
t("topscorer: totalRounds 9, 4 puan: 'sm' topscorer sayar (≥ %50) → son turda mutlak çakışma serbest; 'fide2026' sayar değil (> %50)", () => {
  const st = lastRoundState(4, 4);
  const sm = E.pairSwiss(st, OPT(9, 9)); assert.equal(sm.relaxedLevel, 0);
  const f = E.pairSwiss(Object.assign({}, st, { settings: { byePoints: 1, pairMode: 'fide2026' } }), OPT(9, 9)); assert.equal(f.relaxedLevel, -1);
  const f45 = E.pairSwiss(Object.assign({}, lastRoundState(4.5, 4.5), { settings: { byePoints: 1, pairMode: 'fide2026' } }), OPT(9, 9)); assert.equal(f45.relaxedLevel, 0, '4,5 puan topscorer');
});
t('[C3] muafiyet: topscorer ile topscorer-olmayan aynı mutlak tercihle eşlenebilir (|| )', () => {
  const st = lastRoundState(5, 3);
  assert.equal(E.pairSwiss(st, OPT(9, 9)).relaxedLevel, 0);
  assert.equal(E.pairSwiss(Object.assign({}, st, { settings: { byePoints: 1, pairMode: 'fide2026' } }), OPT(9, 9)).relaxedLevel, 0);
  // iki topscorer-olmayan: eşlenemez (fide2026)
  assert.equal(E.pairSwiss(Object.assign({}, lastRoundState(3, 3), { settings: { byePoints: 1, pairMode: 'fide2026' } }), OPT(9, 9)).relaxedLevel, -1);
});

/* ---- 5.2.2 */
const hOf = (s) => s.split('').map((c, i) => ({ r: i + 1, kind: 'game', opp: 'x', color: c, pts: 1, played: true }));
const pl = (no, s) => { const h = hOf(s); return { p: { id: 'q' + no }, no, h, ci: E.colorInfo(h), score: 0 }; };
t('5.2.2: iki mutlak tercih çakışırsa renk farkı geniş olan tercihini alır', () => {
  const a = pl(1, 'BBWBWB'), b = pl(2, 'WWBWBB');   // #1: cd −2 (mutlak W), #2: son iki oyun B,B → mutlak W (cd 0)
  assert.equal(a.ci.pref, 'W'); assert.equal(b.ci.pref, 'W'); assert.equal(a.ci.strength, 2); assert.equal(b.ci.strength, 2);
  const c1 = E.assignColors(a, b, true); assert.equal(c1.w, a); assert.equal(c1.rule, '5.2.2');
  const c2 = E.assignColors(b, a, true); assert.equal(c2.w, a, 'sıralama yönünden bağımsız');
});
t('5.2.1-5.2.5 etiketleri ve gerekçe metni döner', () => {
  const a = pl(1, 'W'), b = pl(2, 'B'); const c = E.assignColors(a, b, true);
  assert.equal(c.rule, '5.2.1'); assert.ok(/renk tercihi/.test(c.why));
  const n = E.assignColors({ ci: E.colorInfo([]), h: [], no: 1 }, { ci: E.colorInfo([]), h: [], no: 2 }, true); assert.equal(n.rule, '5.2.5');
});

/* ---- masa sırası */
t('masa sırası 3. ölçüt: üstteki sporcunun TPN\'i (alttakinin değil)', () => {
  const X = { _hi: { score: 1, no: 5 }, _lo: { score: 0, no: 2 } }, Y = { _hi: { score: 1, no: 3 }, _lo: { score: 0, no: 4 } };
  assert.ok(T.tableCmp(Y, X) < 0, 'hi#3 çifti önce'); assert.ok(T.tableCmp(X, Y) > 0);
});

/* ---- float işaretleri */
t('floatMark: yarım bye = D (oynamadan kayıptan fazla puan), PAB = D, hükmen galibiyet = D, hükmen yenilgi = float değil', () => {
  const hist = new Map([['a', [{ r: 1, kind: 'half', pts: 0.5, opp: null }, { r: 2, kind: 'bye', pts: 1, opp: null }, { r: 3, kind: 'fwin', pts: 1, opp: 'b' }, { r: 4, kind: 'floss', pts: 0, opp: 'b' }]], ['b', [{ r: 1, kind: 'bye', pts: 1 }, { r: 2, kind: 'bye', pts: 1 }, { r: 3, kind: 'floss', pts: 0, opp: 'a' }, { r: 4, kind: 'fwin', pts: 1, opp: 'a' }]]]);
  assert.deepEqual(T.floatMarks(hist, 'a'), ['D', 'D', 'D', '-']);
});
t('floatMark: oynanmış oyunda puan farkına göre D / U', () => {
  const hist = new Map([['a', [{ r: 1, kind: 'game', pts: 1, opp: 'b' }, { r: 2, kind: 'game', pts: 0, opp: 'c' }]], ['b', [{ r: 1, kind: 'game', pts: 0, opp: 'a' }, { r: 2, kind: 'bye', pts: 1 }]], ['c', [{ r: 1, kind: 'bye', pts: 2 }, { r: 2, kind: 'game', pts: 1, opp: 'a' }]]]);
  assert.deepEqual(T.floatMarks(hist, 'a'), ['-', 'U']);   // R2: a 1 puan, rakip c 2 puan → yukarı float
  assert.deepEqual(T.floatMarks(hist, 'c'), ['D', 'D']);
});

/* ---- pairMode: hükmenli çift tekrar eşleşmesi */
t("hükmenle biten çift: 'sm'de tekrar eşlenemez (hata), 'fide2026'da eşlenir; bekleyen sonuçlu oyun her iki modda engeller", () => {
  const pls = mk(2);
  const forf = { players: pls, rounds: [{ pairings: [G('p1', 'p2', '+-')], byes: [] }], settings: { byePoints: 1 } };
  assert.throws(() => E.pairSwiss(forf, OPT(2, 3)));
  const f = E.pairSwiss(Object.assign({}, forf, { settings: { byePoints: 1, pairMode: 'fide2026' } }), OPT(2, 3));
  assert.equal(f.pairs.length, 1);
  const played = { players: pls, rounds: [{ pairings: [G('p1', 'p2', '1-0')], byes: [] }], settings: { byePoints: 1, pairMode: 'fide2026' } };
  assert.throws(() => E.pairSwiss(played, OPT(2, 3)));
  const pend = { players: pls, rounds: [{ pairings: [G('p1', 'p2', null)], byes: [] }], settings: { byePoints: 1, pairMode: 'fide2026' } };
  assert.throws(() => E.pairSwiss(pend, OPT(2, 3)));
});
/* ---- 1. tur rengi */
t("1. tur rengi: 1. turda eşlenmeyenler çıkarılır, kalanlar yukarıdan aşağı sıralanır; iki modda da aynı (Rize 14 yaş turnuvası)", () => {
  const pls = mk(6);
  const st = (pm) => ({ players: pls, rounds: [{ pairings: [], byes: [], skip: ['p2', 'p5'] }], settings: { byePoints: 1, pairMode: pm } });
  const sm = E.pairSwiss(st('sm'), OPT(1, 3)), f = E.pairSwiss(st('fide2026'), OPT(1, 3));
  assert.equal(pr(sm), 'p1-p4 p6-p3'); assert.equal(pr(f), 'p1-p4 p6-p3');
});
/* ---- PAB kuralları */
t('[C2] PAB değeri 0 iken de PAB almış sporcu tekrar PAB alamaz (pts>0 şartı kaldırıldı)', () => {
  const st = { players: mk(5), settings: { byePoints: 0 }, rounds: [{ pairings: [G('p1', 'p2', '1-0'), G('p3', 'p4', '1-0')], byes: [{ p: 'p5', type: 'bye' }] }] };
  const r = E.pairSwiss(st, OPT(2, 5)); assert.notEqual(r.bye, 'p5'); assert.ok(r.bye);
});
t("yarım bye: 'sm'de PAB'ı engeller, 'fide2026'da engellemez (explainNot ve eşlendirme)", () => {
  const st = (pm) => ({ players: mk(3), settings: { byePoints: 1, pairMode: pm }, rounds: [{ pairings: [G('p1', 'p2', '1-0')], byes: [{ p: 'p3', type: 'half' }] }] });
  assert.ok(E.explainNot(st('sm'), { round: 2 }, 'p3', 'p1').some(x => /bye/.test(x)));
  assert.ok(!E.explainNot(st('fide2026'), { round: 2 }, 'p3', 'p2').some(x => /bye/.test(x)));
});
/* ---- [C9] */
t('[C9] PAB alacak adaylar arasında oynadığı oyun sayısı en az olan (R2\'de oynamayan p6 yerine p4) — yalnız fide2026 modunda', () => {
  const pls = mk(7);
  const st = { players: pls, settings: { byePoints: 1, pairMode: 'fide2026' }, rounds: [
    { pairings: [G('p1', 'p2', '1-0'), G('p3', 'p4', '1-0'), G('p5', 'p6', '1/2')], byes: [{ p: 'p7', type: 'bye' }] },
    { pairings: [G('p1', 'p3', '1-0'), G('p2', 'p5', '1/2'), G('p7', 'p4', '1/2')], byes: [{ p: 'p6', type: 'zero' }] }] };
  const r = E.pairSwiss(st, OPT(3, 5)); assert.equal(r.bye, 'p4');
});

/* ---- rastgele sağlamlık: her iki modda her tur geçerli (rematch yok, tek PAB, herkes eşlendi) */
function rng(seed) { let x = seed; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }
for (const mode of ['sm', 'fide2026']) t(`rastgele turnuvalar (${mode}): her turda herkes bir kez eşlenir, tekrar yok, PAB tekrarı yok`, () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed * 7919), n = 9 + (seed % 6), R = 5;
    const pls = mk(n), rounds = [], st = { players: pls, rounds, settings: { byePoints: 1, pairMode: mode } };
    const seen = new Set(), pab = new Set();
    for (let rd = 1; rd <= R; rd++) {
      rounds.push({ pairings: [], byes: [], skip: [] });
      const res = E.pairSwiss(st, OPT(rd, R));
      const ids = new Set();
      res.pairs.forEach(p => { ids.add(p.w); ids.add(p.b); const k = [p.w, p.b].sort().join('|'); assert.ok(!seen.has(k), 'tekrar eşleşme'); seen.add(k); });
      if (res.bye) { assert.ok(!pab.has(res.bye), 'PAB tekrarı'); pab.add(res.bye); ids.add(res.bye); }
      assert.equal(ids.size, n);
      rounds[rd - 1].pairings = res.pairs.map(p => Object.assign({}, p, { result: ['1-0', '0-1', '1/2'][Math.floor(r() * 3)] }));
      rounds[rd - 1].byes = res.bye ? [{ p: res.bye, type: 'bye' }] : [];
    }
  }
});

/* ---- açıklama (C.04.1:9) */
t("'neden bu eşleşme': 1. tur 8 sporcu → 4 masa, S1/S2 + renk '5.2.5'; eşlendirme açıklamadan etkilenmez", () => {
  const st = { players: mk(8), rounds: [{ pairings: [], byes: [] }], settings: { byePoints: 1 } };
  const a = E.pairSwiss(st, OPT(1, 4)), b = E.pairSwiss(st, OPT(1, 4));
  assert.equal(a.explain.length, a.pairs.length); assert.equal(JSON.stringify(a.pairs), JSON.stringify(b.pairs));
  a.explain.forEach(e => { assert.ok(e.lines.some(l => /S1/.test(l))); assert.ok(e.lines.some(l => /5\.2\.5/.test(l))); });
});
t('açıklama: bye gerekçesi ve float satırları; son tur topscorer notu', () => {
  const st = { players: mk(5), settings: { byePoints: 1 }, rounds: [{ pairings: [G('p1', 'p2', '1-0'), G('p3', 'p4', '1-0')], byes: [{ p: 'p5', type: 'bye' }] }] };
  const r = E.pairSwiss(st, OPT(2, 5));
  const bye = r.explain.find(e => e.bye); assert.ok(bye && /PAB/.test(bye.lines[0]) && /oynadığı oyun/.test(bye.lines[0]));
  assert.equal(r.explain.filter(e => e.board != null).length, r.pairs.length);
  const ls = E.pairSwiss(lastRoundState(5, 5), OPT(9, 9));
  assert.ok(ls.explain.some(e => e.lines.some(l => /Son tur istisnası/.test(l))));
});
t('explainNot: oynamış çift / aynı mutlak tercih / farklı puan grubu', () => {
  const st = { players: mk(4), settings: { byePoints: 1 }, rounds: [{ pairings: [G('p1', 'p2', '1-0'), G('p3', 'p4', '0-1')], byes: [] }] };
  const x = E.explainNot(st, { round: 2 }, 'p1', 'p2');
  assert.ok(x.some(l => /Daha önce/.test(l)) && x.some(l => /Farklı puan/.test(l)));
});
done('test_fide_dutch');
