'use strict';
const assert = require('assert');
const T = require('../js/team.js'), M = require('../js/model.js');
const fx = require('./fix_takim_kucukler.json');
const r = T.build(fx.takim, fx.sporcu, { name: 'Küçükler Genel', refYear: 2025 });
const tn = r.tn;
assert.strictEqual(tn.teams.length, 18, '18 takım');
assert.strictEqual(tn.teams.reduce((n, t) => n + t.players.length, 0), 91, '91 sporcu');
tn.teams.forEach(t => assert(t.players.length >= 4 && t.players.length <= 6, t.name));
// TPN: 1..18 benzersiz
assert.deepStrictEqual(tn.teams.map(t => t.tpn).sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
// güç azalan sırada, eşitte alfabetik
const o = tn.teams.slice().sort((a, b) => a.tpn - b.tpn);
for (let i = 1; i < o.length; i++) {
  const a = T.strength(o[i - 1]), b = T.strength(o[i]);
  assert(a >= b, 'güç sırası'); if (a === b) assert(new Intl.Collator('tr').compare(o[i - 1].name, o[i].name) <= 0, 'alfabetik');
}
// masa sırası korunur
assert.deepStrictEqual(tn.teams[0].players.map(p => p.order), tn.teams[0].players.map((_, i) => i + 1));
// elle TPN
const x = o[10]; assert(T.moveTpn(tn, x.id, 1)); assert.strictEqual(x.tpn, 1); assert(x.tpnManual);
assert.deepStrictEqual(tn.teams.map(t => t.tpn).sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
T.resetTpn(tn); assert.strictEqual(tn.teams.find(t => t.id === x.id).tpn, 11);
// doğrulama
const t2 = JSON.parse(JSON.stringify(tn)); t2.teams[0].players.length = 3; t2.info.femaleOnly = true;
assert(T.validate(t2).some(w => /en az 4/.test(w)) && T.validate(t2).some(w => /erkek/.test(w)));
// kalıcılık: migrate / exportBundle / mergeDB
const db = M.emptyDB(); db.teams[tn.id] = tn;
const db2 = M.migrate(JSON.parse(JSON.stringify(db)));
assert.strictEqual(Object.keys(db2.teams).length, 1); assert.strictEqual(db2.teams[tn.id].teams.length, 18);
assert.strictEqual(db2.teams[tn.id].teams[3].tpn, tn.teams[3].tpn);
const ex = M.exportBundle(db, {}); assert(ex.teams[tn.id].teams.every(t => t.players.every(p => p.tc === '')), 'TC yedekte silinir');
assert(db.teams[tn.id].teams.some(t => t.players.some(p => p.tc)), 'orijinal bozulmadı');
const d3 = M.emptyDB(); assert.strictEqual(M.mergeDB(d3, db2), 1); assert(d3.teams[tn.id]);
console.log('takım testi tamam: 18 takım, 91 sporcu');
// onaysız takım: takım ve sporcuları alınmaz
{
  const tk = JSON.parse(JSON.stringify(fx.takim)), ai = tk[0].indexOf('Onay Takım');
  tk[3][ai] = 'HAYIR';
  const mno = tk[3][0], nPl = fx.sporcu.slice(1).filter(r => r[fx.sporcu[0].indexOf('Mno')] === mno).length;
  const r2 = T.build(tk, fx.sporcu, {});
  assert.strictEqual(r2.tn.teams.length, 17);
  assert(!r2.tn.teams.some(t => t.mno === mno));
  assert.strictEqual(r2.tn.teams.reduce((n, t) => n + t.players.length, 0), 91 - nPl);
  assert(r2.warn.some(w => /onaysız/.test(w)) && !r2.warn.some(w => /listede olmayan/.test(w)));
  console.log('onaysız takım testi tamam');
}
// yaş aralığı + esame güncelleme + maça çıkış taslağı
{
  const r3 = T.build(fx.takim, fx.sporcu, Object.assign({ refYear: 2025 }, T.preset('kucukler', 2024))), t3 = r3.tn;
  assert.strictEqual(T.preset('kucukler', 2024).birthMin, '2013-01-01'); assert.strictEqual(T.preset('yildizlar', 2024).birthMin, '2010-09-01');
  const iss = T.ageIssues(t3); assert.strictEqual(iss.length, 1); assert.strictEqual(iss[0].kind, 'young'); assert(r3.warn.some(w => /terfi onayı/.test(w)));
  const { team, player } = iss[0], n0 = team.players.length;
  T.ageDecision(t3, team.id, player.id, true);                       // onay -> uyarı kalkar, sporcu kalır
  assert(!T.validate(t3).some(w => /terfi onayı/.test(w))); assert.strictEqual(team.players.length, n0);
  assert.strictEqual(T.ageIssues(t3)[0].ok, true);
  // esame
  const m = t3.teams[1], p = m.players[0];
  const ordBefore = t3.teams.map(x => x.tpn).join(); assert(T.editPlayer(t3, m.id, p.id, 'ukd', 99999)); assert.strictEqual(t3.teams.map(x => x.tpn).join(), ordBefore, 'esame sırayı değiştirmez');
  assert(T.editPlayer(t3, m.id, p.id, 'ukd', 1500)); assert.strictEqual(p.ukd, 1500);
  assert(T.movePlayer(t3, m.id, m.players[1].id, -1)); assert.strictEqual(m.players[0].order, 1);
  const before = m.players.length; T.removePlayer(t3, m.id, m.players[0].id, 'test'); assert.strictEqual(m.players.length, before - 1);
  assert(m.players.every((x, i) => x.order === i + 1));
  const full = t3.teams.find(x => x.players.length === 6); if (full) assert.throws(() => T.addPlayer(t3, full.id, { name: 'X Y' }), /en fazla/);
  const small = t3.teams.find(x => x.players.length < 6); T.addPlayer(t3, small.id, { name: 'YENİ SPORCU', birth: '01.01.2013', ukd: 900 });
  assert(t3.esame.length >= 5);
  // büyük sporcu: terfi onayı verilemez
  const old = t3.teams[2].players[0]; old.birth = '2009-05-05'; old.birthYear = 2009; assert.strictEqual(T.ageIssues(t3).find(x => x.player === old).kind, 'old'); assert.throws(() => T.ageDecision(t3, t3.teams[2].id, old.id, true), /küçük/);
  T.ageDecision(t3, team.id, player.id, false);                      // (onaylıyken de çıkarılabilir)
  t3.started = true; assert.throws(() => T.resetTpn(t3), /başladıktan/); assert.throws(() => T.editPlayer(t3, m.id, m.players[0].id, 'ukd', 1), /başladıktan/);
  const L = T.lineup(t3.teams[0]); assert.strictEqual(L.boards.length, 4); assert.deepStrictEqual(L.boards.map(x => x.id), t3.teams[0].players.slice(0, 4).map(x => x.id));
  // yedek kayıt: esame kaydı kalıcı
  const d = M.emptyDB(); d.teams[t3.id] = t3; const d2 = M.migrate(JSON.parse(JSON.stringify(d))); assert.strictEqual(d2.teams[t3.id].esame.length, t3.esame.length);
  console.log('yaş/esame/çıkış testi tamam');
}
// Faz 2: başlatma, 6 tur eşleme/sonuç/sıralama, kalıcılık
{
  const r = T.build(fx.takim, fx.sporcu, Object.assign({ refYear: 2025 }, T.preset('kucukler', 2024))), tn = r.tn;
  assert.throws(() => T.start(tn), /terfi|yaş/);                    // bekleyen terfi kararı başlatmayı engeller
  const iss = T.ageIssues(tn)[0]; T.ageDecision(tn, iss.team.id, iss.player.id, true);
  assert.throws(() => T.pairNext(tn), /başlat/);
  T.start(tn, {}); assert.strictEqual(tn.settings.rounds, 6); assert.strictEqual(tn.settings.system, 'isvicre');
  assert.throws(() => T.editPlayer(tn, tn.teams[0].id, tn.teams[0].players[0].id, 'ukd', 5), /başladıktan/);
  for (let i = 1; i <= 6; i++) {
    const R = T.pairNext(tn); assert.strictEqual(R.pairings.length, 9);
    if (i < 6) assert.throws(() => T.pairNext(tn), /tamamlanmadı/);
    R.pairings.forEach((p, k) => T.setResult(tn, i, k, [3, 2, 2.5, 1, 4, 0.5, 2, 3.5, 1.5][k]));
  }
  assert.throws(() => T.pairNext(tn), /Tüm turlar/); assert.throws(() => T.setResult(tn, 1, 0, 5), /0 ile 4/);
  const st = T.standings(tn); assert.strictEqual(st.length, 18); assert(st[0].mp >= st[17].mp);
  const meet = new Set(); tn.rounds.forEach(R => R.pairings.forEach(p => { const k = [p.w, p.b].sort().join(); assert(!meet.has(k)); meet.add(k); }));
  const d = M.emptyDB(); d.teams[tn.id] = tn; const d2 = M.migrate(JSON.parse(JSON.stringify(d)));
  assert.strictEqual(d2.teams[tn.id].rounds.length, 6); assert.strictEqual(d2.teams[tn.id].rounds[2].pairings[0].gw, tn.rounds[2].pairings[0].gw);
  T.removeLastRound(tn); assert.strictEqual(tn.rounds.length, 5);
  console.log('tur eşleme akışı tamam');
}
// Faz 3: kadro, masa sonuçları, eksik sporcu, hükmen, BT, devamsız takım
{
  const r = T.build(fx.takim, fx.sporcu, Object.assign({ refYear: 2025 }, T.preset('kucukler', 2024))), tn = r.tn;
  const iss = T.ageIssues(tn)[0]; T.ageDecision(tn, iss.team.id, iss.player.id, true); T.start(tn, {});
  const R1 = T.pairNext(tn);
  // varsayılan kadro: ana listedeki ilk dört
  R1.pairings.forEach(p => [p.w, p.b].forEach(id => assert.deepStrictEqual(R1.lineups[id], tn.teams.find(t => t.id === id).players.slice(0, 4).map(x => x.id))));
  const plan = T.boardPlan(tn, 1, 0); assert.strictEqual(plan.filter(b => b.white && b.black).length, 4);
  // sonuç eksikken tamamlanmaz; 4 masa girilince oyun puanı ve masa puanları hesaplanır
  [['1', 0], ['0.5', 1], ['0', 2]].forEach(([v, k]) => T.setBoard(tn, 1, 0, k, v)); assert.strictEqual(R1.pairings[0].gw, null);
  T.setBoard(tn, 1, 0, 3, '1'); const p0 = R1.pairings[0]; assert.strictEqual(p0.gw, 2.5); assert.strictEqual(p0.gb, 1.5); assert.deepStrictEqual(p0.bd[1], [0.5, 0.5]);
  assert.throws(() => T.setBoard(tn, 1, 0, 0, '2'), /Masa sonucu/);
  T.setBoard(tn, 1, 0, 0, 'F+'); T.setBoard(tn, 1, 0, 1, 'F-'); T.setBoard(tn, 1, 0, 2, 'FF'); assert.deepStrictEqual(R1.pairings[0].bd.slice(0, 3), [[1, 0], [0, 1], [0, 0]]);
  // kadro kuralları (sonuç girilmiş maçta liste kilitli; kuralları denemek için sonuçları temizle)
  assert.throws(() => T.setLineup(tn, 1, R1.pairings[0].w, [null, null, null, null]), /değiştirilemez/); [0, 1, 2, 3].forEach(k => T.setBoard(tn, 1, 0, k, ''));
  const w = tn.teams.find(t => t.id === p0.w); const ids = w.players.map(x => x.id);
  assert.throws(() => T.setLineup(tn, 1, p0.w, [ids[1], ids[0], ids[2], ids[3]]), /sırasını bozmadan/);
  assert.throws(() => T.setLineup(tn, 1, p0.w, [ids[0], ids[0], ids[2], ids[3]]), /iki masada|sırasını/);
  if (ids.length >= 5) { T.setLineup(tn, 1, p0.w, [ids[0], ids[1], ids[2], ids[4]]); assert.strictEqual(p0.gw, null, 'kadro değişince masa sonuçları sıfırlanır'); T.setLineup(tn, 1, p0.w, ids.slice(0, 4)); }
  // eksik sporcu: tek eksik -> o masa +/- ; sonuç yine hesaplanır
  const p1 = R1.pairings[1], cur = R1.lineups[p1.b].slice(); T.setLineup(tn, 1, p1.b, [cur[0], cur[1], null, cur[3]]);
  [['1', 0], ['1', 1], ['1', 3]].forEach(([v, k]) => T.setBoard(tn, 1, 1, k, v));
  assert.strictEqual(p1.ff, false); assert.deepStrictEqual(p1.bd[2], [1, 0]); assert.strictEqual(p1.gw, 4);
  // iki eksik: hükmen, rakip 4-0, 2 MP; BT masa ağırlıklarıyla 372
  const p2 = R1.pairings[2]; T.setLineup(tn, 1, p2.w, [null, null, R1.lineups[p2.w][2], R1.lineups[p2.w][3]]);
  assert.strictEqual(p2.ff, true); assert.strictEqual(p2.gw, 0); assert.strictEqual(p2.gb, 4);
  assert.strictEqual(T.forfeitInfo(tn)[p2.w], 1);
  // iki takım da 2+ eksik: 0-0
  const p3 = R1.pairings[3]; T.setLineup(tn, 1, p3.w, [null, null, R1.lineups[p3.w][2], R1.lineups[p3.w][3]]); T.setLineup(tn, 1, p3.b, [null, null, R1.lineups[p3.b][2], R1.lineups[p3.b][3]]);
  assert.strictEqual(p3.gw, 0); assert.strictEqual(p3.gb, 0); assert.strictEqual(p3.ff, true);
  // kalan eşleşmeleri tamamla
  R1.pairings.forEach((p, i) => { if (p.gw == null) [0, 1, 2, 3].forEach(k => T.setBoard(tn, 1, i, k, '0.5')); });
  const st = T.standings(tn), win = st.find(x => x.id === p2.b); assert.strictEqual(win.mp >= 2, true); assert.strictEqual(win.bt >= 372, true);
  const lose = st.find(x => x.id === p3.w); assert.strictEqual(lose.mp, 0);   // çift hükmen: ikisi de 0 MP
  // 2. tur: devamsız takım eşlenmez; kadro bir önceki turdan gelir
  const absentId = tn.teams[5].id; T.setAbsentNext(tn, [absentId]); const R2 = T.pairNext(tn);
  assert(!R2.pairings.some(p => p.w === absentId || p.b === absentId) && !R2.byes.includes(absentId) && R2.absent.includes(absentId));
  const pw = R2.pairings[0].w; assert.deepStrictEqual(R2.lineups[pw], R1.lineups[pw] || R2.lineups[pw]);
  // kalıcılık
  const d = M.emptyDB(); d.teams[tn.id] = tn; const d2 = M.migrate(JSON.parse(JSON.stringify(d))), t2 = d2.teams[tn.id];
  assert.deepStrictEqual(t2.rounds[0].pairings[1].bd, p1.bd); assert.deepStrictEqual(t2.rounds[0].lineups[p1.b], R1.lineups[p1.b]); assert.deepStrictEqual(t2.rounds[1].absent, [absentId]);
  // masaya çıkmayan sporcu: sonraki turda kadroya girmez, yedek girer; yedek kalmazsa takım çıkar
  { const tw = tn.teams.find(x => x.id === R2.pairings[0].w), pl = tw.players, L2 = R2.lineups[tw.id], gone = L2[0];
    tn.settings.noShowLimit = 1; T.setNoShow(tn, 2, tw.id, gone, true); assert.strictEqual(R2.lineups[tw.id][0], null);
    R2.pairings.forEach((p, i) => [0, 1, 2, 3].forEach(k => { if (p.gw == null) T.setBoard(tn, 2, i, k, '0.5'); }));
    const D3 = T.defaultSlots(tn, 3, tw.id); assert(!D3.includes(gone)); assert.strictEqual(D3.filter(Boolean).length, Math.min(4, pl.length - 1));
    assert(T.checkSlots(tw, [gone, null, null, null], new Set([gone])));
    assert.strictEqual(T.eligible(tn, tw.id, 3).length, pl.length - 1);
    const need = pl.length - 1 < 4; const R3 = T.pairNext(tn); assert.strictEqual(tw.withdrawn, need); if (!need) assert(!R3.lineups[tw.id].includes(gone)); }
  assert.strictEqual(T.newTournament({}).settings.noShowLimit, 2);
  // 2 tur çıkmayan sporcu elenir (varsayılan limit 2); yönerge 5.2 ödül dışı
  { const tm = T.newTournament({}); tm.settings.noShowLimit = 2; const mk = (n) => ({ id: T.uid(), name: n, players: [], withdrawn: false });
    const A = mk('A'); for (let i = 0; i < 6; i++) A.players.push({ id: T.uid(), name: 'a' + i }); tm.teams = [A, mk('B')]; tm.teams.forEach((x, i) => { x.tpn = i + 1; }); tm.started = true; tm.settings.rounds = 3; tm.settings.system = 'cift-berger';
    const gone = A.players[0].id; const mkR = () => ({ pairings: [{ w: A.id, b: tm.teams[1].id, gw: 2, gb: 2, ff: false, bd: null, bres: ['', '', '', ''] }], byes: [], absent: [], lineups: {} });
    tm.rounds.push(mkR()); T.ensureLineups(tm, 1); T.setNoShow(tm, 1, A.id, gone, true);
    assert(T.defaultSlots(tm, 2, A.id).includes(gone));            // 1 çıkmama: hâlâ kadroda
    tm.rounds.push(mkR()); T.ensureLineups(tm, 2); T.setNoShow(tm, 2, A.id, gone, true);
    const D = T.defaultSlots(tm, 3, A.id); assert(!D.includes(gone) && D.filter(Boolean).length === 4);   // 2 çıkmama: elenir, yedek girer
    assert.strictEqual(T.eligible(tm, A.id, 3).length, 5);
    A.players.slice(1, 3).forEach(x => T.setNoShow(tm, 2, A.id, x.id, true)); assert.strictEqual(T.eligible(tm, A.id, 3).length, 5);
    T.setNoShow(tm, 1, A.id, A.players[1].id, true); T.setNoShow(tm, 1, A.id, A.players[2].id, true); assert.strictEqual(T.eligible(tm, A.id, 3).length, 3);
    // ödül: çıkarılan ve son turda hükmen yenik
    tm.rounds.push(mkR()); const R3 = tm.rounds[2]; R3.pairings.forEach(p => { p.gw = null; p.gb = null; }); T.setLineup(tm, 3, A.id, [A.players[3].id, null, null, null]);
    assert.strictEqual(R3.pairings[0].ff, true); assert(T.awardInfo(tm)[A.id]); T.setAwardOk(tm, A.id, true); assert.strictEqual(T.awardInfo(tm)[A.id], '');
    T.setAwardOk(tm, A.id, false); A.withdrawn = true; assert(T.awardInfo(tm)[A.id]); }
  console.log('Faz 3 testi tamam');
}
// Faz 4 çıktıları
{
  const fs = require('fs'), T = require('../js/team.js'), O = require('../js/tmout.js'), E = require('../js/teamengine.js'), assert = require('assert');
  const r4 = T.build(require('./fix_takim_kucukler.json').takim, require('./fix_takim_kucukler.json').sporcu, { name: 'Çıktı Testi', refYear: 2025 }), tn = r4.tn; T.seed(tn);
  T.ageIssues(tn).forEach(x => { if (x.kind === 'young') T.ageDecision(tn, x.team, x.player, true); else if (x.ok == null) T.ageDecision(tn, x.team, x.player, false); });
  T.start(tn, {}); const R = T.pairNext(tn);
  R.pairings.forEach((p, i) => [0, 1, 2, 3].forEach(k => T.setBoard(tn, 1, i, k, k % 2 ? '1' : '0.5')));
  const bad = (h) => assert(typeof h === 'string' && h.length > 200 && !/undefined|NaN|\[object/.test(h));
  [O.pairingList(tn, 1), O.boardPairings(tn, 1, T), O.matchCards(tn, 1, T), O.crossTable(tn, E), O.standingsTable(tn, T)].forEach(bad);
  assert.strictEqual((O.matchCards(tn, 1, T).match(/Maç Kartı/g) || []).length, R.pairings.length);
  tn.teams[0].name = '<b>x</b>'; assert(!O.standingsTable(tn, T).includes('<b>x</b>'));
  console.log('Faz 4 çıktı testi tamam');
}
// Kurulum: elle takım/sporcu ekleme-silme, Excel birleştirme, bilgi temizleme
{
  const T = require('../js/team.js'), assert = require('assert'), fx = require('./fix_takim_kucukler.json');
  const tn = T.newTournament({ name: 'Kurulum', date: '2025-02-18', schedule: [{ d: '2025-02-18', t: '9:30', label: '1. Tur', round: 1 }, { d: 'kötü', t: 'x' }], hack: '<img>' });
  assert.strictEqual(tn.info.hack, undefined); assert.strictEqual(tn.info.schedule[0].t, '09:30'); assert.strictEqual(tn.info.schedule[1].d, '');
  const a = T.addTeam(tn, { name: 'Atatürk Ortaokulu', coach: 'X' }), b = T.addTeam(tn, { name: 'Bahçe Ortaokulu' });
  assert.strictEqual(T.addTeam(tn, { name: 'atatürk ortaokulu' }).name, 'atatürk ortaokulu (2)'); T.removeTeam(tn, tn.teams[2].id);   // aynı okulun ikinci takımı ad sonuna (2) alır
  assert.throws(() => T.addTeam(tn, { name: '' }));
  const p = T.addPlayer(tn, a.id, { name: 'Ali Veli', tc: '37574798323', birth: '15.03.2013', ukd: 1200 }); T.addPlayer(tn, b.id, { name: 'Ayşe Y', birth: '2014-01-01' });
  assert.strictEqual(a.players.length, 1); T.removePlayer(tn, a.id, p.id); assert.strictEqual(a.players.length, 0);
  T.addPlayer(tn, a.id, { name: 'Ali Veli' }); const r = T.build(fx.takim, fx.sporcu, { name: 'x', refYear: 2025 }); const m = T.mergeTeams(tn, r.tn);
  assert.strictEqual(m.n, 18); assert.strictEqual(tn.teams.length, 20); assert.strictEqual(new Set(tn.teams.map(t => t.mno)).size, 20); assert.strictEqual(new Set(tn.teams.map(t => t.tpn)).size, 20);
  T.removeTeam(tn, a.id); assert.strictEqual(tn.teams.length, 19); assert.deepStrictEqual(tn.teams.map(t => t.tpn).sort((x, y) => x - y), Array.from({ length: 19 }, (_, i) => i + 1));
  assert(!tn.teams.some(t => t.name === 'Atatürk Ortaokulu'));
  tn.started = true; assert.throws(() => T.removeTeam(tn, b.id)); const late = T.addTeam(tn, { name: 'Yeni' }); assert(late.tpnManual && late.tpn > b.tpn); tn.teams.splice(tn.teams.indexOf(late), 1);
  const t2 = T.fix(JSON.parse(JSON.stringify(tn))); assert.strictEqual(t2.info.schedule[0].t, '09:30'); assert.strictEqual(t2.teams.length, 19);
  console.log('Kurulum testi tamam');
}
// --- Takım bilgisi düzenleme (esame ekranı): ad değişince sporcuların kulübü de güncellenir, çakışma engellenir
{
  const Tm = require('../js/team.js'), tn = Tm.newTournament({ name: 'x' });
  const a = Tm.addTeam(tn, { name: 'A Okulu' }), b = Tm.addTeam(tn, { name: 'B Okulu' }); Tm.addPlayer(tn, a.id, { name: 'Ali', tc: '1', birth: '01.01.2013' });
  assert.strictEqual(Tm.editTeam(tn, a.id, 'coach', 'Hoca X'), true); assert.strictEqual(a.coach, 'Hoca X');
  assert.throws(() => Tm.editTeam(tn, a.id, 'name', 'b okulu'), /zaten var/); assert.throws(() => Tm.editTeam(tn, a.id, 'name', ' '), /boş/);
  Tm.editTeam(tn, a.id, 'name', 'C Okulu'); assert.strictEqual(a.players[0].club, 'C Okulu'); assert.strictEqual(Tm.editTeam(tn, a.id, 'coach', 'Hoca X'), false);
}
console.log('takım bilgisi düzenleme tamam');
// --- Yaş: yalnız yönerge aralığı ile doğum tarihi; terfi 1 yaşla sınırlı; yeni kategori ön ayarları (Esaslar 2023-24 ile birebir)
{
  const Tm = require('../js/team.js'), E = require('../js/teamengine.js');
  assert.deepStrictEqual(Tm.preset('gencler', 2023), { birthMin: '2005-09-01', birthMax: '2009-12-31' });
  assert.deepStrictEqual(Tm.preset('yildizlar', 2023), { birthMin: '2009-09-01', birthMax: '2011-12-31' });
  assert.deepStrictEqual(Tm.preset('kucukler', 2023), { birthMin: '2012-01-01', birthMax: '2013-12-31' });
  assert.deepStrictEqual(Tm.preset('minika', 2023), { birthMin: '2013-09-01', birthMax: '2015-12-31' });
  assert.deepStrictEqual(Tm.preset('minikb', 2023), { birthMin: '2016-01-01', birthMax: '2017-12-31' });
  assert.deepStrictEqual(Tm.preset('kucukler', 0), { birthMin: '', birthMax: '' });
  const inf = { birthMin: '2013-01-01', birthMax: '2014-12-31' };
  const k = (b) => Tm.ageIssue(inf, { birth: b });
  assert.strictEqual(k('2013-01-01'), ''); assert.strictEqual(k('2014-12-31'), ''); assert.strictEqual(k('2012-12-31'), 'old');
  assert.strictEqual(k('2015-06-01'), 'young'); assert.strictEqual(k('2016-01-01'), 'toofar');
  assert.strictEqual(Tm.ageIssue({}, { birth: '2001-01-01' }), '');   // aralık yoksa denetim yok
  const tn = Tm.newTournament({ name: 'x', birthMin: '2013-01-01', birthMax: '2014-12-31' }), a = Tm.addTeam(tn, { name: 'A' });
  const p1 = Tm.addPlayer(tn, a.id, { name: 'Terfi', tc: '1', birth: '01.01.2015' }), p2 = Tm.addPlayer(tn, a.id, { name: 'Çok küçük', tc: '2', birth: '01.01.2016' });
  assert.strictEqual(Tm.ageDecision(tn, a.id, p1.id, true), true); assert.throws(() => Tm.ageDecision(tn, a.id, p2.id, true), /terfi/);
  // son eşitlik bozma: masa puanı
  const r = E.rank([1, 2], [{ pairings: [{ w: 1, b: 2, gw: 2, gb: 2 }] }], { 1: 1, 2: 2 }, {});
  assert.strictEqual(r[0].mp, r[1].mp);
}
console.log('yaş/terfi ve kategori ön ayarları tamam');
// --- Eşitlik bozma ölçütleri seçilebilir/sıralanabilir
{
  const Tm = require('../js/team.js'), E = require('../js/teamengine.js');
  const R = [{ pairings: [{ w: 1, b: 2, gw: 2, gb: 2, bd: [[1, 0], [0, 1], [1, 0], [0, 1]] }, { w: 3, b: 4, gw: 3, gb: 1, bd: [[1, 0], [1, 0], [1, 0], [0, 1]] }] }];
  // 1 ve 2 ayrı ayrı 1 MP; aralarında oynadılar ama grup 2'den büyük olmadığı için Res.=1-1 eşit. BT: 1. takım 100+90=190, 2. takım 94+88=182
  const tpn = { 1: 2, 2: 1, 3: 3, 4: 4 };
  const a = E.rank([1, 2, 3, 4], R, tpn, { order: ['bt'] }).map(x => x.id), b = E.rank([1, 2, 3, 4], R, tpn, { order: [] }).map(x => x.id);
  assert.deepStrictEqual(a.slice(0, 3), [3, 1, 2]);       // BT 1'i 2'nin önüne koyar
  assert.deepStrictEqual(b.slice(0, 3), [3, 2, 1]);       // ölçüt yok: kura (başlangıç sırası, 2 numaralı takım TPN 1)
  assert.deepStrictEqual(E.cleanOrder(['gp', 'x', 'gp', 'sb']), ['gp', 'sb']); assert.deepStrictEqual(E.cleanOrder(null), E.TB_DEFAULT);
  const tn = Tm.newTournament({ name: 'x' }); assert.deepStrictEqual(Tm.tbOrder(tn), ['res', 'mpsum', 'bt', 'gp']);
  Tm.setTieOrder(tn, ['sb', 'res']); assert.deepStrictEqual(Tm.fix(JSON.parse(JSON.stringify(tn))).settings.tieOrder, ['sb', 'res']);
  const sb = E.tieBreaks([1, 2, 3, 4], R, {}); assert(sb[1].sb >= 0 && typeof sb[3].sb === 'number');
}
console.log('eşitlik bozma ölçütleri tamam');
// --- Excel: takım/sporcu kategorisi (Kategori/Gr sütunu) takıma taşınır, 'Kız' grubunda cinsiyet kız sayılır
{
  const Tm = require('../js/team.js');
  const teams = [['Mno', 'isim', 'Onay Takım'], [1, 'A Okulu', 'EVET'], [2, 'B Okulu', 'EVET']];
  const pl = [['Mno', 'isim', 'Kategori', 'ID no'], [1, 'Ali', 'KÜÇÜKLER AÇIK', '1'], [2, 'Ayşe', 'YILDIZLAR KIZ', '2']];
  const r = Tm.build(teams, pl, {}), g = (n) => r.tn.teams.find(t => t.name === n);
  assert.strictEqual(g('A Okulu').group, 'KÜÇÜKLER AÇIK'); assert.strictEqual(g('B Okulu').group, 'YILDIZLAR KIZ');
  assert.strictEqual(g('B Okulu').players[0].female, true); assert.strictEqual(g('A Okulu').players[0].female, false);
}
console.log('Excel kategori ayrımı tamam');
// --- Bir okulun birden fazla takımı: aynı sporcularla gelen tekrar atlanır, farklı sporcularla gelen "(2)" adıyla eklenir
{
  const Tm = require('../js/team.js'), tn = Tm.newTournament({ name: 'x' });
  const mk = (name, tcs) => ({ id: Tm.uid(), mno: 1, name, players: tcs.map((tc, i) => ({ id: Tm.uid(), name: 'P' + tc, tc, club: name, order: i + 1 })), group: '' });
  assert.strictEqual(Tm.mergeTeams(tn, { teams: [mk('Vtgöyü Ortaokulu', ['1', '2', '3', '4'])] }).n, 1);
  assert.strictEqual(Tm.mergeTeams(tn, { teams: [mk('Vtgöyü Ortaokulu', ['4', '3', '2', '1'])] }).n, 0);        // aynı takım tekrar yüklendi
  const r = Tm.mergeTeams(tn, { teams: [mk('Vtgöyü Ortaokulu', ['5', '6', '7', '8'])] });
  assert.strictEqual(r.n, 1); assert.deepStrictEqual(tn.teams.map(t => t.name), ['Vtgöyü Ortaokulu', 'Vtgöyü Ortaokulu (2)']); assert.strictEqual(tn.teams[1].players[0].club, 'Vtgöyü Ortaokulu (2)');
  assert.strictEqual(Tm.fix(JSON.parse(JSON.stringify(Object.assign({}, tn, { groupId: 'abcd1234' })))).groupId, 'abcd1234');
}
console.log('çok takımlı okul ve ana turnuva grubu tamam');
// --- v122: takım gücü, kaptan, yedeğe alma, rating sırası, yeni eşitlik bozmalar, yaka kartı
{
  const assert = require('assert'), Tm = require('../js/team.js'), E = require('../js/teamengine.js'), O = require('../js/tmout.js');
  const P = (n, u) => ({ id: Tm.uid(), name: n, ukd: u, elo: 0, tc: '', birth: '', birthYear: 0 });
  assert.strictEqual(Tm.strength({ players: [P('a', 1500), P('b', 1400), P('c', 1301), P('d', 0), P('e', 0)] }), Math.round((1500 + 1400 + 1301 + 1000) / 4));
  assert.strictEqual(Tm.strength({ players: [P('a', 1500), P('b', 1401), P('c', 0), P('d', 0)] }), Math.round((1500 + 1401 + 2000) / 4));
  assert.strictEqual(Tm.strength({ players: [P('a', 1000), P('b', 1000), P('c', 1000), P('d', 1000), P('e', 2000)] }), Math.round((2000 + 3000) / 4));
  assert.strictEqual(Tm.strength({ players: [] }), 0);
  const tn = Tm.newTournament({ name: 'x' });
  const m = Tm.addTeam(tn, { name: 'A Okulu' }), t = tn.teams[0];
  ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].forEach((n, i) => Tm.addPlayer(tn, t.id, { name: n, ukd: [1500, 1400, 1300, 1200, 1100, 1000][i], birth: '01.01.2012' }));
  Tm.setCaptain(tn, t.id, t.players[2].id); assert.strictEqual(Tm.captainName(t), 'p3');
  // yedeğe al: ana listeden silinmez, alttakiler yukarı kayar
  const r = 1, ids = (x) => x.map(id => id && t.players.find(p => p.id === id).name);
  assert.deepStrictEqual(ids(Tm.defaultSlots(tn, r, t.id)), ['p1', 'p2', 'p3', 'p4']);
  Tm.benchPlayer(tn, r, t.id, t.players[1].id);
  assert.strictEqual(t.players.length, 6); assert.deepStrictEqual(ids(Tm.defaultSlots(tn, r, t.id)), ['p1', 'p3', 'p4', 'p5']);
  assert.deepStrictEqual(Tm.roundOrder(tn, r, t.id).map(p => p.name), ['p1', 'p3', 'p4', 'p5', 'p6', 'p2']);
  Tm.promotePlayer(tn, r, t.id, t.players[1].id); assert.deepStrictEqual(ids(Tm.defaultSlots(tn, r, t.id)), ['p1', 'p2', 'p3', 'p4']);
  assert.deepStrictEqual(Tm.fix(JSON.parse(JSON.stringify(tn))).plan, tn.plan);
  // ana liste sırası ratinge göre değişmez (kayıt sırası)
  t.players[0].ukd = 900; Tm.editPlayer(tn, t.id, t.players[0].id, 'ukd', 800); assert.strictEqual(Tm.startRank(t, t.players[0]), 1); assert.strictEqual(t.players[0].name, 'p1');
  assert(!Tm.validate(tn).some(w => /büyükten küçüğe/.test(w)));
  Tm.removePlayer(tn, t.id, t.players[5].id); Tm.addPlayer(tn, t.id, { name: 'zz', ukd: 2500, birth: '01.01.2012' }); assert.strictEqual(t.players[5].name, 'zz');
  // yeni eşitlik bozma anahtarları
  ['wins', 'bh', 'bh1', 'bhgp', 'gsb'].forEach(k => assert(E.TB_KEYS.includes(k) && Tm.TB_LABEL[k] && Tm.TB_SHORT[k]));
  const R = [{ pairings: [{ w: 1, b: 2, gw: 3, gb: 1 }, { w: 3, b: 4, gw: 2, gb: 2 }] }, { pairings: [{ w: 1, b: 3, gw: 2.5, gb: 1.5 }, { w: 2, b: 4, gw: 3, gb: 1 }] }];
  const tb = E.tieBreaks([1, 2, 3, 4], R, {}); assert.strictEqual(tb[1].wins, 2); assert(typeof tb[1].bh === 'number' && tb[1].bh1 <= tb[1].bh);
  assert.deepStrictEqual(E.rank([1, 2, 3, 4], R, { 1: 1, 2: 2, 3: 3, 4: 4 }, { order: ['wins', 'bh'] }).map(x => x.id)[0], 1);
  // yaka kartı: 10 kart / sayfa
  const tms = Array.from({ length: 11 }, (_, i) => ({ name: 'Okul ' + i, captain: 'Kaptan ' + i, players: [] }));
  const html = O.captainCards(tn, tms, Tm); assert.strictEqual((html.match(/TAKIM KAPTANI/g) || []).length, 11); assert.strictEqual((html.match(/page-break-after/g) || []).length, 2);
}
console.log('v122 testleri tamam');
{
  const assert = require('assert'), Tm = require('../js/team.js');
  const src = require('fs').readFileSync(__dirname + '/../js/team.js', 'utf8'); assert(/'F\+', 'F-', 'FF'/.test(src));
}
console.log('v122b testleri tamam');
{
  const assert = require('assert'), Tm = require('../js/team.js');
  const tn = Tm.newTournament({ name: 'y' }); Tm.addTeam(tn, { name: 'B Okulu' }); const t = tn.teams[0];
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((n, i) => Tm.addPlayer(tn, t.id, { name: n, ukd: 1600 - i * 100, birth: '01.01.2012' }));
  const nm = (x) => x.map(id => id && t.players.find(p => p.id === id).name), P = (n) => t.players.find(p => p.name === n).id;
  Tm.setCaptain(tn, t.id, P('a')); Tm.setCaptain(tn, t.id, P('c'), 2);
  assert.strictEqual(Tm.captainNameFor(tn, 1, t), 'a'); assert.strictEqual(Tm.captainNameFor(tn, 2, t), 'c'); assert.strictEqual(Tm.captainNameFor(tn, 3, t), 'c');
  Tm.benchPlayer(tn, 1, t.id, P('a')); Tm.benchPlayer(tn, 1, t.id, P('b'));
  assert.deepStrictEqual(nm(Tm.defaultSlots(tn, 1, t.id)), ['c', 'd', 'e', 'f']); assert.deepStrictEqual(Tm.roundOrder(tn, 1, t.id).map(p => p.name), ['c', 'd', 'e', 'f', 'a', 'b']);
  Tm.promotePlayer(tn, 1, t.id, P('b')); assert.deepStrictEqual(Tm.roundOrder(tn, 1, t.id).map(p => p.name), ['b', 'c', 'd', 'e', 'a', 'f']);
  Tm.resetLineup(tn, 1, t.id); assert.deepStrictEqual(Tm.roundOrder(tn, 1, t.id).map(p => p.name), ['a', 'b', 'c', 'd', 'e', 'f']);
}
console.log('v125 testleri tamam');
{
  const assert = require('assert'), T = require('../js/team.js');
  const tn = T.newTournament({ name: 'g', kategori: 'K', birthMin: '2010-01-01', birthMax: '2015-12-31' });
  for (let i = 0; i < 4; i++) { const t = T.addTeam(tn, { name: 'Okul ' + i }); for (let j = 0; j < 4; j++) T.addPlayer(tn, t.id, { name: `S${i}${j}`, ukd: 1500 - i * 50 - j * 10, birth: '01.01.2012' }); }
  T.seed(tn); T.start(tn, {}); const R1 = T.pairNext(tn); R1.pairings.forEach((p, k) => T.setResult(tn, 1, k, 2));
  const late = T.addTeam(tn, { name: 'Geç Okul' }); for (let j = 0; j < 4; j++) T.addPlayer(tn, late.id, { name: `G${j}`, ukd: 1200 - j, birth: '01.01.2012' });
  assert.strictEqual(late.players.length, 4); assert.strictEqual(late.tpn, 5);
  const R2 = T.pairNext(tn); assert([].concat(...R2.pairings.map(p => [p.w, p.b]), R2.byes || []).includes(late.id), 'geç eklenen takım 2. turda eşlendi');
}
console.log('geç ekleme testi tamam');
{
  const assert = require('assert'), T = require('../js/team.js');
  const tn = T.newTournament({ name: 'k', kategori: 'K', birthMin: '2010-01-01', birthMax: '2015-12-31' });
  for (let i = 0; i < 4; i++) { const t = T.addTeam(tn, { name: 'O' + i }); for (let j = 0; j < 6; j++) T.addPlayer(tn, t.id, { name: `S${i}${j}`, ukd: 1500 - j * 10, birth: '01.01.2012' }); }
  T.seed(tn); const a = tn.teams[0];
  assert.deepStrictEqual(T.checkLineup(tn, 1, a.id).errors, []);
  T.benchPlayer(tn, 1, a.id, a.players[1].id); assert.deepStrictEqual(T.checkLineup(tn, 1, a.id).errors, []);
  // B.No sırası bozuk plan
  tn.plan[1][a.id] = [a.players[2].id, a.players[0].id, a.players[3].id, a.players[4].id]; assert(T.checkLineup(tn, 1, a.id).errors.length >= 1);
  tn.plan[1][a.id] = [a.players[0].id, a.players[2].id, a.players[3].id, null]; const ck = T.checkLineup(tn, 1, a.id); assert.deepStrictEqual(ck.errors, []); assert(ck.warnings.length);
  // ana liste ters rating sırasında olsa da hata verilmez (kayıt sırası esas)
  a.players.reverse(); assert(!T.checkLineup(tn, 1, a.id).errors.some(x => /ratinge göre/.test(x)));
}
console.log('v129 testleri tamam');
{
  const assert = require('assert'), T = require('../js/team.js');
  assert.strictEqual(T.fullName('YILMAZ NKHAVA ALI'), 'NKHAVA ALI YILMAZ'); assert.strictEqual(T.fullName('LDOA'), 'LDOA'); assert.strictEqual(T.fullName(''), '');
  const tn = T.newTournament({ name: 'k', kategori: 'K', birthMin: '2010-01-01', birthMax: '2015-12-31' });
  for (let i = 0; i < 4; i++) { const t = T.addTeam(tn, { name: 'O' + i }); for (let j = 0; j < 6; j++) T.addPlayer(tn, t.id, { name: `S${i}${j}`, ukd: 1500 - j * 10, birth: '01.01.2012' }); }
  T.seed(tn); const a = tn.teams[0], P = a.players;
  // yedekler tükenince yedeğe alınan geri gelir (asile al gerekmez)
  for (let k = 0; k < 4; k++) { const cur = T.roundOrder(tn, 1, a.id); T.benchPlayer(tn, 1, a.id, cur[0].id); }
  assert.strictEqual(T.roundOrder(tn, 1, a.id).slice(0, 4).filter(Boolean).length, 4);
  T.resetLineup(tn, 1, a.id);
  T.start(tn, {}); T.pairNext(tn); const r = tn.rounds[0];
  assert.strictEqual(T.roundLocked(tn, 1, a.id), false); assert.strictEqual(T.roundDone(tn, 1), false);
  T.benchPlayer(tn, 1, a.id, a.players[0].id);   // eşleme sonrası, sonuç yok: serbest
  const pi = r.pairings.findIndex(x => x.w === a.id || x.b === a.id);
  T.setBoard(tn, 1, pi, 0, '1');
  assert.strictEqual(T.roundLocked(tn, 1, a.id), true);
  assert.throws(() => T.benchPlayer(tn, 1, a.id, T.roundOrder(tn, 1, a.id)[0].id), /değiştirilemez/);
  assert.throws(() => T.resetLineup(tn, 1, a.id), /değiştirilemez/);
  assert.throws(() => T.setCaptain(tn, a.id, a.players[1].id, 1), /değiştirilemez/);
  assert.throws(() => T.setLineup(tn, 1, a.id, T.defaultSlots(tn, 1, a.id)), /değiştirilemez/);
  r.pairings.forEach((p, i) => [0, 1, 2, 3].forEach(k => { if (!(i === pi && k === 0)) T.setBoard(tn, 1, i, k, '0.5'); }));
  assert.strictEqual(T.roundDone(tn, 1), true);
  tn.teams.forEach(t => assert.strictEqual(T.roundLocked(tn, 1, t.id), true));
}
console.log('v130 testleri tamam');

// v133: silme (eşleme öncesi), turnuvadan çekilme (İsviçre, eşleme sonrası)
{
  const mk = () => { const x = T.build(fx.takim, fx.sporcu, { name: 'S', refYear: 2025 }).tn; return x; };
  const a = mk(), t0 = a.teams[0], names = t0.players.map(p => p.name), cnt = a.teams.length;
  // sporcu sil: altındakiler yukarı kayar, B.No yeniden numaralanır
  T.removePlayer(a, t0.id, t0.players[0].id);
  assert.deepStrictEqual(t0.players.map(p => p.name), names.slice(1)); assert.deepStrictEqual(t0.players.map(p => p.order), t0.players.map((_, i) => i + 1));
  // takım sil: sporcular da gider, TPN 1..N
  const victim = a.teams[1]; T.removeTeam(a, victim.id); assert.strictEqual(a.teams.length, cnt - 1); assert(!a.teams.includes(victim));
  assert.deepStrictEqual(a.teams.map(t => t.tpn).sort((x, y) => x - y), a.teams.map((_, i) => i + 1));
  // eşleme öncesi çekilme yok
  assert.throws(() => T.withdrawTeam(a, a.teams[0].id), /başlamadan/);
  T.start(a, {}); T.pairNext(a);
  // eşleme sonrası silme yok, çekilme var
  assert.throws(() => T.removePlayer(a, a.teams[0].id, a.teams[0].players[0].id), /silinemez/); assert.throws(() => T.removeTeam(a, a.teams[0].id), /silinemez/);
  const w = a.teams[3], r1 = JSON.stringify(a.rounds[0]);
  T.withdrawTeam(a, w.id); assert(w.withdrawn && w.wdWhy === 'cekildi' && w.wdRound === 1); assert.strictEqual(JSON.stringify(a.rounds[0]), r1, 'oynanmış tura dokunulmaz');
  assert(T.canReinstate(a, w)); assert.throws(() => T.withdrawTeam(a, w.id), /zaten/);
  T.reinstateTeam(a, w.id); assert(!w.withdrawn); T.withdrawTeam(a, w.id);
  assert.strictEqual(T.awardInfo(a)[w.id], 'turnuvadan çekildi');
  // sonraki tur: çekilen takım eşlenmez, 1. tur maçı sıralamada kalır
  a.rounds[0].pairings.forEach((p, i) => T.setResult(a, 1, i, 2));
  const R2 = T.pairNext(a); assert(![].concat(...R2.pairings.map(p => [p.w, p.b]), R2.byes).includes(w.id));
  assert(T.standings(a).some(x => x.id === w.id)); assert(!T.canReinstate(a, w)); assert.throws(() => T.reinstateTeam(a, w.id), /geri alınamaz/);
  // kayıttan yükleme çekilme bilgisini korur
  const b = T.fix(JSON.parse(JSON.stringify(a))); const wb = b.teams.find(x => x.id === w.id); assert(wb.withdrawn && wb.wdWhy === 'cekildi' && wb.wdRound === 1);
  // Berger'de çekilme yok
  const c = mk(); c.teams = c.teams.slice(0, 6); T.compactTpn(c); T.start(c, {}); assert.strictEqual(c.settings.system, 'berger'); assert.throws(() => T.withdrawTeam(c, c.teams[0].id), /İsviçre/);
  console.log('v133 silme/çekilme testleri tamam');
}

// v134: başlatma ekranı ayarları (sistem, tur sayısı, 1. tur rengi, bye)
{
  const mk = () => T.build(fx.takim, fx.sporcu, { name: 'S', refYear: 2025 }).tn;
  const a = mk(), n = a.teams.length;   // 18 takım
  let sp = T.startPlan(a); assert.deepStrictEqual([sp.n, sp.sys, sp.rounds, sp.manualSys, sp.manualRounds], [18, 'isvicre', 6, false, false]);
  T.setRoundsPref(a, 4); sp = T.startPlan(a); assert.deepStrictEqual([sp.rounds, sp.manualRounds, sp.sugRounds], [4, true, 6]);
  T.setRoundsPref(a, 0); assert.strictEqual(T.startPlan(a).rounds, 6);
  T.setSysPref(a, 'berger'); sp = T.startPlan(a); assert.deepStrictEqual([sp.sys, sp.rounds, sp.manualSys], ['berger', 17, true]); assert.throws(() => T.start(a, {}), /en çok 12/);
  T.setSysPref(a, null); assert.strictEqual(T.startPlan(a).sys, 'isvicre');
  T.setBye(a, 2, 4); assert.deepStrictEqual(a.settings.bye, { mp: 2, gp: 4 }); assert.throws(() => T.setBye(a, 'x', 1), /geçersiz/);
  T.setInitialWhite(a, false); T.setRoundsPref(a, 5); T.start(a, {}); assert.strictEqual(a.settings.rounds, 5); assert.strictEqual(a.settings.system, 'isvicre');
  assert.throws(() => T.setSysPref(a, 'berger'), /başladı/); assert.throws(() => T.setBye(a, 1, 2), /başladı/);
  const R = T.pairNext(a), p0 = R.pairings[0], by = new Map(a.teams.map(t => [t.id, t.tpn]));   // 1 nolu takım siyahla başlar: tek TPN'li (ilk masa) takım siyah
  const first = [p0.w, p0.b].map(id => by.get(id)); const odd = first.find(x => x % 2 === 1); assert.strictEqual(p0.b, a.teams.find(t => t.tpn === odd).id, 'initialWhite=false: tek TPN siyah');
  // yönergeyle aynı sistem seçilince öneri sayılır; 6 takım: Berger → İsviçre'ye çevrilebilir
  const c = mk(); c.teams = c.teams.slice(0, 6); T.compactTpn(c); assert.deepStrictEqual([T.startPlan(c).sys, T.startPlan(c).rounds], ['berger', 5]);
  T.setSysPref(c, 'isvicre'); sp = T.startPlan(c); assert.deepStrictEqual([sp.sys, sp.rounds, sp.manualSys], ['isvicre', 5, true]); T.setRoundsPref(c, 6); assert.throws(() => T.start(c, {}), /fazla/);
  T.setRoundsPref(c, 4); T.start(c, {}); assert.deepStrictEqual([c.settings.system, c.settings.rounds], ['isvicre', 4]);
  const d = T.fix(JSON.parse(JSON.stringify(c))); assert.deepStrictEqual([d.settings.sysPref, d.settings.roundsPref, d.settings.initialWhite], ['isvicre', 4, true]);
  console.log('v134 başlatma ekranı testleri tamam');
}

/* v136: durum/arşiv, görsel/kart ayarı ve UKD/ELO kaydı yedekten dönünce korunur; yedek paketi yalnız takım turnuvası içerir */
{
  const M = require('../js/model.js');
  const t = T.newTournament({ name: 'Yedek', kategori: 'K' }); T.addTeam(t, { name: 'A' }); T.addPlayer(t, t.teams[0].id, { name: 'Ali Veli', ukd: 900 });
  t.status = 'arsiv'; t.assets = { header: true }; t.card = { masa: { dashZero: true } }; t.teams[0].players[0].ratingLog = [{ at: 1, ukd: [900, 1500], elo: [0, 0], src: 'x', batch: 'b1' }]; t.lastRatingBatch = 'b1';
  const db = M.emptyDB(); db.teams[t.id] = t;
  const b = M.exportBundle(db, { includePII: true, tids: [t.id] });
  assert.deepStrictEqual([Object.keys(b.tournaments).length, Object.keys(b.teams)], [0, [t.id]]);
  const back = M.migrate(JSON.parse(JSON.stringify(b))).teams[t.id];
  assert.strictEqual(back.status, 'arsiv'); assert.deepStrictEqual(back.assets, { header: true }); assert.strictEqual(back.card.masa.dashZero, true);
  assert.strictEqual(back.teams[0].players[0].ratingLog[0].batch, 'b1'); assert.strictEqual(back.lastRatingBatch, 'b1');
  console.log('v136 yedek/arşiv testleri tamam');
}
