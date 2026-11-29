/* FIDE Arbiter Manual 2026 C.07 Madde 16 ('fide2026' oynanmamış tur modu) + 10.x performans ölçütleri + DE 6.2/6.3.
 * Manual örnekleri: Laxman (BH 57→55, BH-C1 50, SB 37.25), Örnek 01 (51→49.5), 02, 03, 04, 06. 'sm' ve 'fide' kodu değişmemiş olmalı. */
const { assert, t, done } = require('./_h');
const E = require('../engine.js');
const T = E._t;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + ' beklenen ' + b + ' bulunan ' + a);

/* spec: [kind, opp, pts] tur sırasıyla; hist kaydı üretir */
const mkRecs = (id, spec, jr) => spec.map((s, i) => ({ r: i + 1, kind: s[0], opp: s[1] || null, pts: s[2] == null ? 0 : s[2], played: s[0] === 'game', color: null }));
function run(N, own, spec, opps, extraPlayers) {
  // opps: { id: adj } -> boş katkılı rakipler; extraPlayers: { id: {spec, pts} } gerçek kayıtlı rakipler
  const hist = new Map([['T', mkRecs('T', spec)]]);
  const players = [{ id: 'T', joinRound: 1 }];
  for (const id of Object.keys(opps || {})) { hist.set(id, []); players.push({ id, joinRound: 1 }); }
  const ptsMap = new Map([['T', own]]); Object.keys(opps || {}).forEach(id => ptsMap.set(id, opps[id]));
  for (const [id, x] of Object.entries(extraPlayers || {})) { hist.set(id, mkRecs(id, x.spec)); players.push({ id, joinRound: 1 }); ptsMap.set(id, x.pts); }
  const recs = T.f26Records(hist, players);
  const out = T.f26Contribs(recs, (id) => ptsMap.get(id), N).get('T');
  const items = out.items;
  const sum = (a) => a.reduce((s, o) => s + o.v, 0);
  return { items, bh: sum(items), c1: sum(T.cutLeast(items, 1)), sb: items.reduce((s, o) => s + o.res * o.v, 0), sbc1: items.reduce((s, o) => s + o.res * o.v, 0) - T.sbCut26(items) };
}
const G = (o, p) => ['game', o, p];

t('Laxman (N=10, 7 puan): BH 55, BH-C1 50 (VUR=5 atılır), SB 37.25', () => {
  const adjs = [5, 5, 6.5, null, 4.5, 6, 5, 6.5, 5.5, 6], res = [1, 1, 0, 0, 1, 0.5, 1, 0.5, 1, 1];
  const opps = {}, spec = adjs.map((a, i) => { if (a == null) return ['none', null, 0]; opps['O' + i] = a; return G('O' + i, res[i]); });
  const r = run(10, 7, spec, opps);
  near(r.bh, 55, 'BH'); near(r.c1, 50, 'BH-C1'); near(r.sb, 37.25, 'SB');
  assert.equal(r.items[3].vur, true);
});
t('Örnek 01 (N=9, 7 puan): hükmen galibiyet, planlanan rakip adj 5.5 (son 2 tur çekilmiş 16.2.5) → BH 49.5', () => {
  const adjs = [5, 5.5, 5, 4.5, 6, 5.5, 'W', 6.5, 6]; const opps = {}, spec = [];
  adjs.forEach((a, i) => { if (a === 'W') spec.push(['fwin', 'W', 1]); else { opps['O' + i] = a; spec.push(G('O' + i, 1)); } });
  // W: 4.5 puan, 8. ve 9. tur oynamadı ('none', 0 puan) → adj = 4.5 + 0.5 + 0.5 = 5.5
  const r = run(9, 7, spec, opps, { W: { spec: [G('O1', 1), G('O2', 1), G('O3', 1), G('O4', 0.5), G('O5', 0.5), G('O6', 0.5), ['floss', 'T', 0], ['none'], ['none']], pts: 4.5 } });
  near(r.items[6].v, 5.5, 'R7 dummy'); near(r.bh, 49.5, 'BH');
});
t('Örnek 02 (N=9, 4 puan): R1 PAB → min(4, 0.5·9) = 4.0', () => {
  const r = run(9, 4, [['bye', null, 1], ...Array.from({ length: 8 }, (_, i) => G('O' + i, 0.5))], Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['O' + i, 3])));
  near(r.items[0].v, 4, 'PAB');
});
t('Örnek 03 (N=10, 6.5 puan): hükmen yenilgi + çekilme → BH 63, BH-C1 58', () => {
  const adjs = [3.5, 6, 6.5, 7.5, 6.5, 8, 6.5, 7]; const opps = {}, spec = adjs.map((a, i) => { opps['O' + i] = a; return G('O' + i, 0.5); });
  spec.push(['floss', 'W', 0]); spec.push(['none', null, 0]);
  const r = run(10, 6.5, spec, opps, { W: { spec: [['bye', null, 1], ...Array.from({ length: 8 }, () => ['none']), ['none']], pts: 7.5 } });
  near(r.items[8].v, 6.5, 'R9 min(6.5,7.5)'); near(r.items[9].v, 5, 'R10 min(6.5,5)');
  near(r.bh, 63, 'BH'); near(r.c1, 58, 'BH-C1');
});
t('Örnek 04 (N=10, 9.5 puan): hükmen galibiyet, rakip 0 puan + 9 çekilme turu (adj 4.5) → BH 69', () => {
  const adjs = [5, 6, 7, 8, 7, 7, 8.5, 8, 8]; const opps = {}, spec = [['fwin', 'W', 1]];
  adjs.forEach((a, i) => { opps['O' + i] = a; spec.push(G('O' + i, 1)); });
  const r = run(10, 9.5, spec, opps, { W: { spec: [['floss', 'T', 0], ...Array.from({ length: 9 }, () => ['none'])], pts: 0 } });
  near(r.items[0].v, 4.5, 'R1'); near(r.bh, 69, 'BH');
});
t('Örnek 06 (N=5, 3.5 puan): yarım bye (16.2.3) → BH 14.0, BH-C1 11.5', () => {
  const r = run(5, 3.5, [G('A', 1), ['half', null, 0.5], G('B', 0.5), G('C', 0.5), G('D', 0.5)], { B: 1.5, C: 3.5, D: 3.5 },
    { A: { spec: [G('T', 0), ['bye', null, 1], ['fwin', 'Z', 1], ['none'], ['none']], pts: 2 } });
  near(r.items[0].v, 3, 'adj(#12) = 2 + ½ + ½'); near(r.items[1].v, 2.5, 'yarım bye'); near(r.bh, 14, 'BH'); near(r.c1, 11.5, 'BH-C1');
});
t('istek bye sınıflaması: son turda → 16.2.5, sonrasında oynanan oyun varsa 16.2.3', () => {
  const hist = new Map([['T', mkRecs('T', [['none'], G('X', 1), ['none']])], ['X', []]]);
  const rs = T.f26Records(hist, [{ id: 'T', joinRound: 1 }, { id: 'X', joinRound: 1 }]).get('T');
  assert.deepEqual(rs.map(z => z.cat), ['16.2.3', 'game', '16.2.5']);
});

/* ---- gerçek computeStandings: 'sm' / 'fide' / 'fide2026' ayrımı */
const mk = (id, no) => ({ id, kisiId: id, no, firstname: id, surname: id, rating: 1500, elo: 0, status: 'active', joinRound: 1 });
const P6 = ['T', 'A', 'B', 'C', 'D', 'E'].map((id, i) => mk(id, i + 1));
const R6 = [
  { pairings: [{ w: 'T', b: 'A', result: '1-0' }, { w: 'B', b: 'C', result: '1/2' }, { w: 'D', b: 'E', result: '1-0' }], byes: [] },
  { pairings: [{ w: 'A', b: 'B', result: '1-0' }, { w: 'C', b: 'D', result: '1/2' }], byes: [{ p: 'T', type: 'zero' }, { p: 'E', type: 'bye' }] },
  { pairings: [{ w: 'T', b: 'B', result: '1/2' }, { w: 'A', b: 'C', result: '1-0' }, { w: 'D', b: 'E', result: '1/2' }], byes: [] }];
const st = (mode, order) => E.computeStandings({ players: P6, rounds: R6, settings: { byePoints: 1, tbUnplayed: mode }, system: 'swiss' }, { order: order || ['buch'] });
const rowT = (rows) => rows.find(r => r.p.id === 'T').tb;
t("computeStandings 'fide2026': BH 4.5, BH-C1 3, SB 2.5 (zero bye = 16.2.3, tavan 0.5·N)", () => {
  const a = rowT(st('fide2026'));
  near(a.buch, 4.5); near(a.buchc1, 3); near(a.sb, 2.5);
});
t("'sm' (varsayılan) ve 'fide' kodu değişmedi: zero bye değeri 0 → BH 3", () => {
  near(rowT(st('sm')).buch, 3); near(rowT(st(undefined)).buch, 3);
  assert.ok(Number.isFinite(rowT(st('fide')).buch));
});
t('FB: son turdaki oyunlar ½-½ sayılır; son tur sonucu değişse FB değişmez', () => {
  const R2 = JSON.parse(JSON.stringify(R6)); R2[2].pairings[1].result = '0-1'; R2[2].pairings[2].result = '1-0';
  const a = E.computeStandings({ players: P6, rounds: R6, settings: { byePoints: 1 }, system: 'swiss' }, { order: ['fb'] });
  const b = E.computeStandings({ players: P6, rounds: R2, settings: { byePoints: 1 }, system: 'swiss' }, { order: ['fb'] });
  for (const p of P6) near(a.find(r => r.p.id === p.id).tb.fb, b.find(r => r.p.id === p.id).tb.fb, 'FB ' + p.id);
  assert.ok(Number.isFinite(rowT(a).fbc1));
});
t('Madde 16 modu: tüm ölçütler sayı üretir', () => {
  const rows = st('fide2026', Object.keys(E.TB_DEFS));
  for (const r of rows) for (const k of Object.keys(E.TB_DEFS).filter(x => x !== 'direct' && x !== 'directfide')) assert.ok(Number.isFinite(r.tb[k]), k);
});

/* ---- 10.x performans ölçütleri */
const mk2 = (id, no, rating) => ({ id, kisiId: id, no, firstname: id, surname: id, rating, elo: 0, status: 'active', joinRound: 1 });
t('APRO = rakiplerin TPR ortalaması, APPO = rakiplerin PTP ortalaması (10.4/10.5); sıfır puanda PTP = en düşük rakip − 800 (10.3)', () => {
  const P = [mk2('a', 1, 2000), mk2('b', 2, 1800), mk2('c', 3, 1600)];
  const rounds = [{ pairings: [{ w: 'a', b: 'b', result: '1-0' }], byes: [{ p: 'c', type: 'zero' }] }, { pairings: [{ w: 'a', b: 'c', result: '1/2' }], byes: [{ p: 'b', type: 'zero' }] }];
  const s = E.computeStandings({ players: P, rounds, settings: { byePoints: 1 }, system: 'swiss' }, { order: ['pts'] });
  const g = (id) => s.find(r => r.p.id === id).tb;
  assert.equal(g('b').ptp, 2000 - 800, 'b: tek rakip a (2000), 0 puan → 1200');
  near(g('a').apro, (g('b').perf + g('c').perf) / 2, 'APRO(a) = ort. TPR');
  near(g('a').appo, (g('b').ptp + g('c').ptp) / 2, 'APPO(a) = ort. PTP');
});
t("ARO yuvarlaması yalnız 'fide2026'da (2,5 → 3)", () => {
  const P = [mk2('a', 1, 2000), mk2('b', 2, 1501), mk2('c', 3, 1500)];
  const rounds = [{ pairings: [{ w: 'a', b: 'b', result: '1-0' }], byes: [{ p: 'c', type: 'zero' }] }, { pairings: [{ w: 'a', b: 'c', result: '1-0' }], byes: [{ p: 'b', type: 'zero' }] }];
  const f = (m) => E.computeStandings({ players: P, rounds, settings: { byePoints: 1, tbUnplayed: m }, system: 'swiss' }, { order: ['avgr'] }).find(r => r.p.id === 'a').tb.avgr;
  near(f('sm'), 1500.5); near(f('fide2026'), 1501);
});
t('BPG, STD, TPN, RTNG, Koya limiti', () => {
  const s = st('sm', ['bpg', 'std', 'tpn', 'rtng', 'koya']);
  const a = s.find(r => r.p.id === 'A').tb;     // A: R1 siyah, R2 beyaz, R3 beyaz
  assert.equal(a.bpg, 1); near(a.std, 2); assert.equal(a.tpn, -2); assert.equal(a.rtng, 1500);
  const k0 = E.computeStandings({ players: P6, rounds: R6, settings: { byePoints: 1, tbKoyaLimit: 0 }, system: 'swiss' }, { order: ['koya'] });
  const k2 = E.computeStandings({ players: P6, rounds: R6, settings: { byePoints: 1, tbKoyaLimit: 2 }, system: 'swiss' }, { order: ['koya'] });
  const sumK = (x) => x.reduce((q, r) => q + r.tb.koya, 0);
  assert.ok(sumK(k2) <= sumK(k0));
  const k3 = E.computeStandings({ players: P6, rounds: R6, settings: { byePoints: 1 }, system: 'swiss' }, { order: ['koya'], koyaLimit: 2 });
  near(sumK(k3), sumK(k2));
});
t("WON/REP: 'fide2026'da hükmen galibiyet WON'a, yarım bye REP'e girmez; 'sm' aynı kalır", () => {
  const P = [mk('X', 1), mk('Y', 2), mk('Z', 3), mk('W', 4)];
  const rounds = [{ pairings: [{ w: 'X', b: 'Y', result: '+-' }, { w: 'Z', b: 'W', result: '1-0' }], byes: [] }, { pairings: [{ w: 'X', b: 'Z', result: '1-0' }], byes: [{ p: 'Y', type: 'half' }, { p: 'W', type: 'zero' }] }];
  const g = (m) => E.computeStandings({ players: P, rounds, settings: { byePoints: 1, tbUnplayed: m }, system: 'swiss' }, { order: ['won', 'rep'] });
  const x = (m, id) => g(m).find(r => r.p.id === id).tb;
  assert.equal(x('sm', 'X').won, 2); assert.equal(x('fide2026', 'X').won, 1);
  assert.equal(x('sm', 'Y').rep, 2); assert.equal(x('fide2026', 'Y').rep, 0);   // Y: R1 hükmen yenilgi, R2 yarım bye
  assert.equal(x('sm', 'W').rep, 1); assert.equal(x('fide2026', 'W').rep, 1);   // W: 1 oyun + sıfır bye
});

/* ---- DE 6.2 / 6.3 */
t("DE 6.2 (Berger, 'directfide'): ayrı sıralamada kalan beraberliklere DE yeniden uygulanır (p4, R4'te p1'i yendi → p4 önde)", () => {
  const vec = [['1<8', '2<7', '3<6', '4<5'], ['8<5', '6=4', '7<3', '1=2'], ['2=8', '3<1', '4=7', '5<6'], ['8=6', '7<5', '1<4', '2=3'], ['3>8', '4=2', '5=1', '6<7'], ['8=7', '1>6', '2=5', '3=4'], ['4<8', '5>3', '6<2', '7>1']];   // a<b: siyah(b) kazandı, a>b: beyaz(a) kazandı
  const tab = E.bergerTable(8, false);
  const P = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + (i + 1), kisiId: 'p' + (i + 1), no: i + 1, firstname: 'p', surname: 'p' + (i + 1), rating: 0, elo: 0, status: 'active', joinRound: 1 }));
  const rounds = tab.map((r, ri) => ({ pairings: r.map((pr, k) => {
    let res = null;
    for (const e of vec[ri]) { const m = /^(\d)([<>=])(\d)$/.exec(e), a = +m[1], b = +m[3]; if ((a === pr.w && b === pr.b) || (a === pr.b && b === pr.w)) { const aw = a === pr.w; res = m[2] === '=' ? '1/2' : (m[2] === '>' ? (aw ? '1-0' : '0-1') : (aw ? '0-1' : '1-0')); } }
    return { board: k + 1, w: 'p' + pr.w, b: 'p' + pr.b, result: res };
  }), byes: [] }));
  const ord = (key) => E.computeStandings({ players: P, rounds, settings: {}, system: 'berger' }, { order: [key], isBerger: true }).map(r => r.p.id).join(',');
  assert.equal(ord('directfide'), 'p5,p7,p2,p8,p4,p1,p6,p3');
  assert.equal(ord('direct'), 'p5,p7,p2,p8,p1,p4,p6,p3');   // [11] (SM) eski davranış: yeniden uygulanmaz
});
const sink = (n) => Array.from({ length: n }, (_, i) => mk('S' + i, 10 + i));
t("DE 6.3 (Swiss, 'directfide'): kalan oyunlar ne olursa olsun tek lider önce gelir; [11] değişmez", () => {
  // A (no 3): B'yi ve C'yi yendi (DE 2) + iki yenilgi = 2 puan; B (no 1) ve C (no 2) de 2 puan, B-C oynamadı → A kesin lider
  const P = [mk('B', 1), mk('C', 2), mk('A', 3)].concat(sink(8));
  const g = (w, b, r) => ({ w, b, result: r });
  const rounds = [
    { pairings: [g('A', 'B', '1-0'), g('C', 'S0', '1-0'), g('S1', 'S2', '1/2'), g('S3', 'S4', '1/2'), g('S5', 'S6', '1/2'), g('S7', 'S0', '1/2')].slice(0, 5), byes: [] },
    { pairings: [g('A', 'C', '1-0'), g('B', 'S0', '1-0')], byes: [] },
    { pairings: [g('S1', 'A', '1-0'), g('B', 'S2', '1-0'), g('C', 'S3', '0-1')], byes: [] },
    { pairings: [g('S4', 'A', '1-0'), g('S5', 'B', '1-0'), g('C', 'S6', '1-0')], byes: [] }];
  const pts = (key) => E.computeStandings({ players: P, rounds, settings: { byePoints: 1 }, system: 'swiss' }, { order: [key, 'tpn'] });
  const a = pts('directfide'), sm = pts('direct');
  const grp = (rows) => rows.filter(r => r.pts === rows.find(x => x.p.id === 'A').pts).map(r => r.p.id).join(',');
  assert.ok(['A', 'B', 'C'].every(id => a.find(r => r.p.id === id).pts === 2), 'A,B,C 2 puan');
  assert.equal(grp(a).split(',').slice(0, 3).join(','), 'A,B,C');
  assert.notEqual(grp(sm).split(',').slice(0, 3).join(','), 'A,B,C');   // [11]: grup tümüyle oynamadı → uygulanmaz → TPN: B,C,A
});
done('test_fide2026');
