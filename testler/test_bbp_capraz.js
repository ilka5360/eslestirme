/* bbpPairings (FIDE onaylı Dutch eşleştirme programı) ile çapraz doğrulama: bbpPairings çıktısı beklenen değer olarak sabitlenmiştir.
 * Vakalar rastgele turnuvalardan alındı; [C5] (PAB puanı en düşük, C6/C7'den önce) ve [C8] (sonraki bracket'ın C6/C7'si) kontrol edilir. */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
function fromTrf(file, hist) {
  const L = fs.readFileSync(path.join(__dirname, file), 'utf8').split(/\r?\n/).filter(l => l.startsWith('001'));
  const rows = L.map(l => { const no = +l.slice(4, 8), cells = []; for (let i = 91; i + 8 <= l.length; i += 10) { const c = l.slice(i, i + 10).padEnd(10); cells.push({ opp: +c.slice(0, 4), col: c[5], res: c[7] }); } return { no, cells }; });
  const R = hist, c = M.newCategory('T');
  M.addPlayers(c, rows.map(r => ({ firstname: 'A' + r.no, surname: 'S' + r.no, rating: 3000 - r.no })));
  M.setSystem(c, 'swiss'); M.setRounds(c, R + 2); c.settings.pairMode = 'fide2026'; c.settings.tbUnplayed = 'fide2026'; M.startCategory(c);
  const id = new Map(c.players.map(p => [p.no, p.id])), rs = { '1': '1-0', '0': '0-1', '=': '1/2', '+': '+-', '-': '-+' };
  for (let r = 0; r < R; r++) {
    const rd = { pairings: [], byes: [], skip: [] }, seen = new Set();
    rows.forEach(row => { const cl = row.cells[r]; if (!cl) return;
      if (!cl.opp) { rd.byes.push({ p: id.get(row.no), type: cl.res === 'U' ? 'bye' : cl.res === 'H' ? 'half' : 'zero', pts: 1 }); return; }
      if (seen.has(row.no)) return; seen.add(row.no); seen.add(cl.opp);
      const w = cl.col === 'w' ? row.no : cl.opp, b = cl.col === 'w' ? cl.opp : row.no, mine = cl.col === 'w' ? cl.res : ({ '1': '0', '0': '1', '+': '-', '-': '+', '=': '=' })[cl.res];
      rd.pairings.push({ board: rd.pairings.length + 1, w: id.get(w), b: id.get(b), result: rs[mine] }); });
    c.rounds.push(rd);
  }
  return { c, R, no: new Map(c.players.map(p => [p.id, p.no])) };
}
const pairsOf = (c, R, no) => c.rounds[R].pairings.map(p => { const a = no.get(p.w), b = no.get(p.b); return a < b ? a + '-' + b : b + '-' + a; }).sort().join(' ');
t('[C5] PAB en düşük puanlı (0 puan) oyuncuya; alt bracket C6 daha kötü olsa bile (bbpPairings ile aynı)', () => {
  const { c, R, no } = fromTrf('fix_bbp_pab.trf', 2); M.pairRound(c, R + 1);
  const rd = c.rounds[R]; assert.equal(no.get(rd.byes.find(b => b.type === 'bye').p), 6);
  assert.equal(pairsOf(c, R, no), '1-11 2-4 3-9 5-7 8-10');
});
t('[C8] aşağı kayan, sonraki bracket C6/C7 en iyi olacak biçimde seçilir (bbpPairings ile aynı)', () => {
  const { c, R, no } = fromTrf('fix_bbp_c8.trf', 2); M.pairRound(c, R + 1);
  assert.equal(pairsOf(c, R, no), '1-5 2-6 3-4');
});
done('test_bbp_capraz');
