/* Swiss-Manager 3 tur sonu sıralaması (14 YAŞ ve altı, 22 sporcu; 1. turda eşlenmemiş oyuncu var) ile karşılaştırma.
 * 'sm' (Swiss-Manager gibi) modu SM ile birebir; v148'den beri FIDE 2026 modunda da AOB SM [77] gibi hesaplanır (TSF belgesi 26/11/2026), bu dosyada iki mod da SM ile birebir. */
const fs = require('fs'), path = require('path');
const { assert, t, done, M } = require('./_h');
const T = require('../js/tunx.js'), E = require('../engine.js');
const c = T.toCategory(M, T.parse(new Uint8Array(fs.readFileSync(path.join(__dirname, 'sm_14yas.TUNx'))))).cat;
const SM = JSON.parse(fs.readFileSync(path.join(__dirname, 'fix_sm_14yas_3tur.json'), 'utf8')).satirlar;
const num = (s) => +String(s).replace(',', '.').replace('½', '.5');
const run = (m) => E.computeStandings({ players: c.players, rounds: c.rounds, settings: Object.assign({}, c.settings, { tbUnplayed: m }), system: c.system }, { upto: 3, order: E.DEFAULT_TB.swiss });
const diff = (rows) => { const d = []; rows.forEach((r, i) => { const s = SM[i];
  if (s[1] !== r.p.no) d.push(i + 1 + ': no'); if (Math.abs(num(s[3]) - r.tb.buchc1) > .01) d.push(i + 1 + ': bh1'); if (Math.abs(num(s[4]) - r.tb.sb) > .01) d.push(i + 1 + ': sb');
  if (Math.abs(num(s[5]) - r.tb.aob) > .01) d.push(i + 1 + ': aob'); if (Math.abs(num(s[6]) - r.tb.wins) > .01) d.push(i + 1 + ': win'); }); return d; };
t('SM gibi mod: sıra, Bh-1, SB, AOB, WIN SM ile birebir', () => assert.deepEqual(diff(run('sm')), []));
t('FIDE 2026 modu (varsayılan, v148): AOB da SM [77] gibi; sıra, Bh-1, SB, AOB, WIN SM ile birebir', () => assert.deepEqual(diff(run('fide2026')), []));
done('test_swissmanager_14yas');
