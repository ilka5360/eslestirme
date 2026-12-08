// 50+ sentetik turnuva: Eşle motoruyla eşle, rastgele (rating ağırlıklı) sonuç, Eşle sıralaması; bireyseller için SM'ye .TUNx
'use strict';
const path = require('path'), fs = require('fs');
const APP = path.join(__dirname, '..', '..');   // depo kökü
const E = require(APP + '/engine.js'), M = require(APP + '/js/model.js'), O = require(APP + '/js/tunxout.js'), T = require(APP + '/js/tunx.js');
const Tm = require(APP + '/js/team.js'), TE = require(APP + '/js/teamengine.js');
const OUT = process.argv[2] || path.join(require('os').tmpdir(), 'esle_sim');
fs.mkdirSync(OUT + '/tunx', { recursive: true });

let seed = 20261208;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const SUR = ['YILMAZ', 'KAYA', 'DEMIR', 'ÇELIK', 'ŞAHIN', 'YILDIZ', 'ARSLAN', 'DOĞAN', 'KILIÇ', 'AYDIN', 'ÖZTÜRK', 'KURT', 'KOÇ', 'ÖZDEMIR', 'POLAT', 'ERDOĞAN', 'ÇETIN', 'KARA', 'AKSOY', 'TEKIN', 'GÜNEŞ', 'BULUT', 'TURAN', 'UZUN'];
const FN = ['ALI', 'AYŞE', 'MEHMET', 'ZEYNEP', 'EMIR', 'ELIF', 'YUSUF', 'DEFNE', 'OMER', 'ECRIN', 'KEREM', 'ASYA', 'MIRAN', 'NEHIR', 'ARDA', 'MELIS'];
const nameOf = (i) => ({ surname: SUR[i % SUR.length], firstname: FN[Math.floor(i / SUR.length) % FN.length] + (i >= SUR.length * FN.length ? ' CAN' : '') });

function result(rw, rb, pf) {
  const x = rnd();
  if (x < pf) return rnd() < 0.5 ? '+-' : '-+';
  const ew = 1 / (1 + Math.pow(10, (rb - rw) / 400)), y = rnd();
  const draw = 0.22;
  if (y < ew - draw / 2) return '1-0';
  if (y < ew + draw / 2) return '1/2';
  return '0-1';
}

function individual(id, n, opt) {
  const tn = M.newTournament({ name: 'ESLE SM TEST ' + id, date: '2026-12-08', dateEnd: '2026-12-09', arbiter: 'TEST HAKEM', place: 'TEST', tempo: '35+30' });
  const c = M.newCategory('T' + id);
  const players = [];
  for (let i = 0; i < n; i++) { const nm = nameOf(i * 7 + id); players.push(Object.assign(nm, { rating: rnd() < 0.15 ? 0 : 1000 + Math.round(rnd() * 900), birthDate: '2012-0' + (1 + (i % 9)) + '-1' + (i % 9) })); }
  // ad çakışmasını önle
  const seen = new Set(); players.forEach((p, i) => { let k = p.surname + ' ' + p.firstname; while (seen.has(k)) { p.firstname += 'A'; k = p.surname + ' ' + p.firstname; } seen.add(k); });
  M.addPlayers(c, players);
  const sys = n <= 8 ? 'berger' : 'swiss';
  M.setSystem(c, sys);
  M.startCategory(c, rnd);
  tn.cats.push(c);
  const byId = new Map(c.players.map(p => [p.id, p]));
  const total = M.totalRounds(c);
  for (let r = 1; r <= total; r++) {
    if (sys === 'swiss') {
      if (opt.absent && r > 1 && r < total && rnd() < 0.6) {   // bir sporcu bu turu (0 puan) atlar
        const act = c.players.filter(p => p.status !== 'withdrawn'); const p = act[Math.floor(rnd() * act.length)]; M.markSkip(c, p.id, 'zero');
      }
      M.pairRound(c, r);
    }
    const rd = c.rounds[r - 1];
    rd.pairings.forEach((pr, i) => {
      const v = result(byId.get(pr.w).rating || 1000, byId.get(pr.b).rating || 1000, opt.pf);
      pr.result = v;
      if ((v === '+-' || v === '-+') && sys === 'swiss') { c.excuse = c.excuse || {}; const loser = v === '+-' ? pr.b : pr.w; if (rnd() < 0.6) c.excuse[loser] = true; }
    });
  }
  const order = c.settings[sys === 'berger' ? 'tbBerger' : 'tbSwiss'];
  const st = E.computeStandings(M.stateOf(c), { order });
  const file = `T${String(id).padStart(2, '0')}_${sys}_${n}.TUNx`;
  fs.writeFileSync(OUT + '/tunx/' + file, Buffer.from(O.build(c, tn.info)));
  return { id, kind: 'bireysel', sys, n, rounds: total, file, order, settings: { tbUnplayed: c.settings.tbUnplayed, tbParams: c.settings.tbParams },
    players: c.players.map(p => ({ no: p.no, id: p.id, name: p.surname + ' ' + p.firstname, rating: p.rating, status: p.status })),
    rds: c.rounds.map(rd => ({ pairings: rd.pairings.map(p => [p.w, p.b, p.result]), byes: (rd.byes || []).map(b => [b.p, b.type]) })),
    esle: st.map(r => ({ rank: r.rank, no: r.p.no, pts: r.pts, tb: r.tb, res: r.res })) };
}

function team(id, n, opt) {
  const tn = Tm.newTournament({ name: 'ESLE TAKIM TEST ' + id, date: '2026-12-08', refYear: 2026 });
  for (let i = 0; i < n; i++) {
    const t = Tm.addTeam(tn, { name: 'OKUL ' + String.fromCharCode(65 + (i % 26)) + (i >= 26 ? 'X' : '') });
    for (let k = 0; k < 4 + (rnd() < 0.3 ? 1 : 0); k++) Tm.addPlayer(tn, t.id, { name: 'OYUNCU ' + (i * 10 + k), ukd: 1000 + Math.round(rnd() * 800), birth: '2012-05-05' });
  }
  tn.teams.forEach(t => { t.strength = t.players.slice(0, 4).reduce((a, p) => a + (+p.ukd || 0), 0) / 4; });
  try { Tm.seed && Tm.seed(tn); } catch (e) { /* yok */ }
  tn.teams.slice().sort((a, b) => b.strength - a.strength).forEach((t, i) => { t.tpn = i + 1; });
  if (opt.sys) Tm.setSysPref(tn, opt.sys);
  Tm.start(tn, {});
  const R = tn.settings.rounds;
  for (let r = 1; r <= R; r++) {
    const rr = Tm.pairNext(tn);
    rr.pairings.forEach((p, i) => {
      const sw = tn.teams.find(t => t.id === p.w).strength, sb = tn.teams.find(t => t.id === p.b).strength;
      if (rnd() < opt.ff) { const wwin = rnd() < 0.5; [0, 1, 2, 3].forEach(k => Tm.setBoard(tn, r, i, k, wwin ? 'F+' : 'F-')); return; }
      for (let k = 0; k < 4; k++) { const v = result(sw, sb, opt.pf); const val = { '1-0': '1', '1/2': '0.5', '0-1': '0', '+-': 'F+', '-+': 'F-' }[v]; Tm.setBoard(tn, r, i, k, val); }
    });
  }
  const st = Tm.standings(tn);
  return { id, kind: 'takim', sys: tn.settings.system, n, rounds: R, order: Tm.tbOrder(tn),
    teams: tn.teams.map(t => ({ id: t.id, tpn: t.tpn, name: t.name })),
    rds: tn.rounds.map(r => ({ pairings: r.pairings.map(p => ({ w: p.w, b: p.b, gw: p.gw, gb: p.gb, ff: p.ff, bd: p.bd })), byes: r.byes })),
    byeMP: tn.settings.bye.mp, byeGP: tn.settings.bye.gp,
    esle: st.map(x => ({ rank: x.rank, tpn: x.team.tpn, id: x.id, mp: x.mp, res: x.res, mpsum: x.mpsum, bt: x.bt, gp: x.gp })) };
}

const list = [];
let id = 1;
// Bireysel İsviçre: 26 turnuva
[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 27, 29, 31, 32, 33, 36, 40, 45, 52, 64].forEach((n, k) => list.push(individual(id++, n, { pf: k % 3 === 0 ? 0.04 : k % 3 === 1 ? 0.01 : 0, absent: k % 4 === 1 })));
// Bireysel Berger: 8 turnuva
[3, 4, 5, 6, 7, 8, 7, 8].forEach((n, k) => list.push(individual(id++, n, { pf: k % 2 ? 0.05 : 0 })));
// Takım İsviçre: 14, Takım Berger: 6
[9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 9, 12].forEach((n, k) => list.push(team(id++, n, { pf: k % 3 === 0 ? 0.03 : 0, ff: k % 4 === 2 ? 0.05 : 0 })));
[3, 4, 5, 6, 7, 8].forEach((n, k) => list.push(team(id++, n, { pf: k % 2 ? 0.03 : 0, ff: 0 })));
fs.writeFileSync(OUT + '/sim.json', JSON.stringify(list));
console.log(list.length, 'turnuva:', list.filter(x => x.kind === 'bireysel' && x.sys === 'swiss').length, 'bireysel İsviçre,', list.filter(x => x.kind === 'bireysel' && x.sys === 'berger').length, 'bireysel Berger,', list.filter(x => x.kind === 'takim' && x.sys === 'isvicre').length, 'takım İsviçre,', list.filter(x => x.kind === 'takim' && x.sys !== 'isvicre').length, 'takım Berger');
list.filter(x => x.kind === 'takim').forEach(x => console.log(x.id, x.sys, x.n, x.rounds, x.order.join(',')));
