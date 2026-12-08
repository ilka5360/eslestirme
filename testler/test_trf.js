/* TRF dışa aktarma (B02 8.1): sabit sütun düzeni, sonuç kodları, XXR/XXC/BBW, gidiş-dönüş okuma, SM fixture'ı. Format manual'de yok: bkz. js/trfout.js uyarısı. */
const { assert, t, done, M } = require('./_h');
const E = require('../engine.js'), TRF = require('../js/trfout.js');
const RES = { 1: '1-0', 2: '1/2', 3: '0-1', 4: '+-', 5: '-+' };

/* küçük TRF okuyucu: 001 satırlarını sütunlardan çözer */
function parse(txt) {
  const lines = txt.split('\r\n').filter(Boolean), head = {}, pl = [];
  lines.forEach(l => { if (l.startsWith('001')) {
    const rounds = []; for (let o = 91; o + 8 <= l.length; o += 10) rounds.push({ opp: +l.slice(o, o + 4), color: l[o + 5], res: l[o + 7] });
    pl.push({ no: +l.slice(4, 8), sex: l[9], title: l.slice(10, 13).trim(), name: l.slice(14, 47).trim(), elo: l.slice(48, 52).trim(), fed: l.slice(53, 56).trim(), fide: l.slice(57, 68).trim(), birth: l.slice(69, 79).trim(), pts: +l.slice(80, 84), rank: +l.slice(85, 89), rounds, len: l.length });
  } else head[l.slice(0, 3)] = l.slice(4); });
  return { head, pl };
}
function sample() {
  const c = M.newCategory('A KATEGORİSİ'); M.addPlayers(c, Array.from({ length: 7 }, (_, i) => ({ firstname: 'Ad' + i, surname: 'Soy' + i, rating: 2000 - i * 10, elo: i === 0 ? 2100 : 0, fed: 'TUR', fideNo: i === 0 ? '12345678' : '', female: i === 1 ? true : null, birthDate: '2012-05-1' + i })));
  M.setSystem(c, 'swiss'); M.setRounds(c, 3); c.settings.byePoints = 1; M.startCategory(c);
  M.pairRound(c, 1);
  const rd = c.rounds[0]; rd.pairings[0].result = '1-0'; rd.pairings[1].result = '1/2'; rd.pairings[2].result = '+-';
  M.pairRound(c, 2); c.rounds[1].pairings.forEach((p, i) => { p.result = i === 0 ? '0-1' : '1-0'; });
  return c;
}
t('başlık satırları ve XXR/XXC/BBW; CRLF', () => {
  const c = sample(); const txt = TRF.build(c, { name: 'Test Turnuvası', place: 'Temu', date: '2026-11-29', dateEnd: '2026-11-30', arbiter: 'Hakem Bir', federation: 'TUR', tempo: '90+30' });
  assert.ok(txt.endsWith('\r\n')); const { head } = parse(txt);
  assert.equal(head['012'], 'Test Turnuvası - A KATEGORİSİ'); assert.equal(head['042'], '2026/11/29'); assert.equal(head['062'], '7'); assert.equal(head['072'], '1');
  assert.equal(head['092'], 'Individual: Swiss-System'); assert.equal(head['XXR'], '3'); assert.equal(head['XXC'], 'white1'); assert.equal(head['BBW'], '1.0');
});
t('001 satırı: sabit genişlik (91 + 10·tur), sütun konumları', () => {
  const c = sample(), txt = TRF.build(c, { name: 'T' }), { pl } = parse(txt);
  assert.equal(pl.length, 7);
  txt.split('\r\n').filter(l => l.startsWith('001')).forEach(l => { assert.equal(l.length, 91 + 10 * 2); assert.equal(l.slice(0, 3), '001'); assert.equal(l[3], ' '); assert.ok(/^ *\d+$/.test(l.slice(4, 8))); assert.ok('mw'.includes(l[9])); });
  const p1 = pl.find(x => x.no === 1); assert.equal(p1.fide, '12345678'); assert.equal(p1.elo, '2100'); assert.equal(p1.fed, 'TUR'); assert.equal(p1.name, 'Soy0, Ad0');
  assert.equal(pl.find(x => x.fide === '' && x.sex === 'w').no >= 1, true);
});
t('gidiş-dönüş: okunan eşleşme, renk ve sonuçlar cat.rounds ile aynı; puan ve sıra standings ile aynı', () => {
  const c = sample(), { pl } = parse(TRF.build(c, { name: 'T' }));
  const noOf = new Map(c.players.map(p => [p.id, p.no]));
  c.rounds.forEach((rd, ri) => rd.pairings.forEach(pr => {
    const w = pl.find(x => x.no === noOf.get(pr.w)).rounds[ri], b = pl.find(x => x.no === noOf.get(pr.b)).rounds[ri];
    assert.equal(w.opp, noOf.get(pr.b)); assert.equal(w.color, 'w'); assert.equal(b.opp, noOf.get(pr.w)); assert.equal(b.color, 'b');
    const code = { '1-0': ['1', '0'], '0-1': ['0', '1'], '1/2': ['=', '='], '+-': ['+', '-'], '-+': ['-', '+'] }[pr.result];
    assert.equal(w.res, code[0]); assert.equal(b.res, code[1]);
  }));
  const rows = E.computeStandings(M.stateOf(c), { order: c.settings.tbSwiss });
  rows.forEach(r => { const x = pl.find(q => q.no === r.p.no); assert.equal(x.pts, r.pts); assert.equal(x.rank, r.rank); });
});
t('PAB = U (rakip 0000, renk -), yarım bye = H, sıfır bye / çekilme = Z', () => {
  const c = sample();
  const bye = c.rounds[0].byes.find(b => b.type === 'bye'); assert.ok(bye);
  const { pl } = parse(TRF.build(c, { name: 'T' })); const p = pl.find(x => x.no === c.players.find(q => q.id === bye.p).no);
  assert.deepEqual(p.rounds[0], { opp: 0, color: '-', res: 'U' });
  c.rounds[1].byes = [{ p: c.players[0].id, type: 'half' }, { p: c.players[1].id, type: 'zero' }];
  c.rounds[1].pairings = c.rounds[1].pairings.filter(x => ![c.players[0].id, c.players[1].id].includes(x.w) && ![c.players[0].id, c.players[1].id].includes(x.b));
  const q = parse(TRF.build(c, { name: 'T' })).pl;
  assert.equal(q.find(x => x.no === c.players[0].no).rounds[1].res, 'H'); assert.equal(q.find(x => x.no === c.players[1].no).rounds[1].res, 'Z');
});
t('Berger: Round-Robin başlığı, XXC black1 (1 numara siyah)', () => {
  const c = M.newCategory('B'); M.addPlayers(c, Array.from({ length: 5 }, (_, i) => ({ firstname: 'a' + i, surname: 's' + i, rating: 1500 - i }))); M.setSystem(c, 'berger'); c.settings.initialWhite = false; M.startCategory(c, () => 0.5);
  c.rounds.forEach(rd => rd.pairings.forEach(p => { p.result = '1/2'; }));
  const { head, pl } = parse(TRF.build(c, { name: 'T' })); assert.equal(head['092'], 'Individual: Round-Robin'); assert.equal(head['XXC'], 'black1'); assert.equal(pl.length, 5);
});
t('SM fixture (fix_gen16.json, 16 sporcu, 6 tur): satır sayısı = sporcu sayısı; her tur eşleşmesi karşılıklı', () => {
  const fx = require('./fix_gen16.json');
  const c = M.newCategory('SM16'); M.addPlayers(c, fx.players.map(x => ({ surname: x[0], firstname: x[1], elo: x[2], rating: x[3], club: x[4] })));
  const sm = fx.rounds; M.setSystem(c, 'swiss'); M.setRounds(c, 6); M.startCategory(c);
  const idx = new Map(fx.players.map((x, i) => [x[0] + ' ' + x[1], i + 1])); c.players.forEach(p => { p.no = idx.get(p.surname + ' ' + p.firstname); });
  const byNo = new Map(c.players.map(p => [p.no, p.id]));
  c.rounds = sm.map(r => { const pairings = [], byes = []; r.forEach(([w, b, x]) => { if (b === 65535) byes.push({ p: byNo.get(w), type: 'bye' }); else if (b === 65534) byes.push({ p: byNo.get(w), type: 'zero' }); else pairings.push({ board: pairings.length + 1, w: byNo.get(w), b: byNo.get(b), result: RES[x] || null }); }); return { pairings, byes }; });
  const txt = TRF.build(c, { name: 'SM' }), { pl } = parse(txt);
  assert.equal(pl.length, fx.players.length);
  for (let ri = 0; ri < 6; ri++) pl.forEach(p => { const r = p.rounds[ri]; if (r.opp) { const o = pl.find(x => x.no === r.opp).rounds[ri]; assert.equal(o.opp, p.no, 'karşılıklı'); assert.notEqual(o.color, r.color); } });
});
done('test_trf');
