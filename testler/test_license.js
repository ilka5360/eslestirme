/* Lisanslama: imza, cihaz bağlama, süre, ek süre, saat geri alma, deneme (3 tur) */
const { assert, t, done } = require('./_h');
const L = require('../js/license.js');
const mem = () => { const m = {}; return { get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = v; }, m }; };
const clock = (iso) => { let d = new Date(iso + 'T12:00:00'); return { now: () => d, set: (x) => { d = new Date(x + 'T12:00:00'); } }; };
(async () => {
  const kp = await L.genKeyPair(), kp2 = await L.genKeyPair();
  const mk = (store, c, pub) => L.make({ store, pub: pub === undefined ? kp.pub : pub, now: c.now });
  let n = 0; const ok = async (name, fn) => { try { await fn(); console.log('  ✓ ' + name); n++; } catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e)); process.exitCode = 1; } };

  await ok('Base32 gidiş-dönüş ve karışabilen karakterler (O→0, I/L→1)', async () => {
    const u = new Uint8Array([0, 1, 2, 250, 255, 128, 7]); assert.deepEqual([...L.b32dec(L.b32enc(u)).slice(0, 7)], [...u]);
    assert.deepEqual([...L.b32dec('OIL')], [...L.b32dec('011')]);
  });
  await ok('imzalı anahtar doğrulanır; içerik geri okunur', async () => {
    const key = await L.sign(kp.priv, '0123456789ABCDEF', 2, '2026-12-01', '2027-12-01');
    const v = await L.verify(key, kp.pub); assert.deepEqual(v, { dev: '0123456789ABCDEF', pkg: 2, issued: '2026-12-01', expiry: '2027-12-01' });
    assert.ok(/^[0-9A-Z]{5}(-[0-9A-Z]{1,5})+$/.test(key));
  });
  await ok('başka anahtarla imzalı, bozulmuş veya kırpılmış anahtar reddedilir', async () => {
    const key = await L.sign(kp2.priv, '0123456789ABCDEF', 1, '2026-12-01', '2027-12-01');
    assert.equal(await L.verify(key, kp.pub), null);
    const good = await L.sign(kp.priv, '0123456789ABCDEF', 1, '2026-12-01', '2027-12-01');
    const bad = good.replace(/^(.{3})(.)/, (a, b, c) => b + (c === '0' ? '1' : '0'));
    assert.equal(await L.verify(bad, kp.pub), null); assert.equal(await L.verify(good.slice(0, 60), kp.pub), null);
  });
  await ok('tarih/paket/cihaz kodu hatalı girdiler imzalanmaz', async () => {
    await assert.rejects(() => L.sign(kp.priv, 'XYZ', 1, '2026-12-01', '2027-12-01'));
    await assert.rejects(() => L.sign(kp.priv, '0123456789ABCDEF', 4, '2026-12-01', '2027-12-01'));
    await assert.rejects(() => L.sign(kp.priv, '0123456789ABCDEF', 1, '2027-12-01', '2026-12-01'));
  });
  await ok('açık anahtar yoksa lisanslama kapalı ve her şey serbest', async () => {
    const c = clock('2026-12-01'), s = mk(mem(), c, null); await s.init(); assert.equal(s.status().state, 'off');
    for (let i = 1; i <= 10; i++) assert.ok(s.allow('c', i).ok);
  });
  await ok('lisanssız: her kategoride ilk 3 tur serbest, 4. tur ve sonrası kilitli; tur sayısı kategori/turnuva başına, sınırsız turnuva', async () => {
    const c = clock('2026-12-01'), s = mk(mem(), c); await s.init(); assert.equal(s.status().state, 'trial');
    for (const cat of ['a', 'b', 'c', 'd']) { for (let r = 1; r <= 3; r++) assert.ok(s.allow(cat, r).ok, cat + r); const x = s.allow(cat, 4); assert.equal(x.ok, false); assert.ok(x.reason.includes('4. tur')); assert.equal(s.allow(cat, 9).ok, false); }
  });
  await ok('geçerli lisans: sınırsız; kalan gün doğru; cihaz kodu kalıcı', async () => {
    const c = clock('2026-12-01'), st = mem(), s = mk(st, c); await s.init(); const dev = s.device();
    assert.equal(dev, mk(st, c).device());
    const key = await L.sign(kp.priv, dev, 3, '2026-12-01', '2027-12-01');
    const r = await s.activate(key); assert.ok(r.ok, r.msg);
    assert.equal(s.status().state, 'valid'); assert.equal(s.status().left, 365); assert.equal(s.status().lic.pkg, 3);
    for (let i = 1; i <= 12; i++) assert.ok(s.allow('c', i).ok);
    const s2 = mk(st, c); await s2.init(); assert.equal(s2.status().state, 'valid');
  });
  await ok('başka cihaz için üretilmiş anahtar etkinleşmez', async () => {
    const c = clock('2026-12-01'), s = mk(mem(), c); await s.init();
    const r = await s.activate(await L.sign(kp.priv, 'FFFFFFFFFFFFFFFF', 1, '2026-12-01', '2027-12-01')); assert.equal(r.ok, false); assert.ok(r.msg.includes('başka bir cihaz'));
    assert.equal(s.status().state, 'trial');
  });
  await ok('süre bitince 30 gün ek süre, sonra salt okunur (deneme hakkı bitmişse kilit)', async () => {
    const c = clock('2026-12-01'), st = mem(), s = mk(st, c); await s.init();
    await s.activate(await L.sign(kp.priv, s.device(), 1, '2026-12-01', '2027-01-10'));
    c.set('2027-01-10'); await s.init(); assert.equal(s.status().state, 'valid'); assert.equal(s.status().left, 0);
    c.set('2027-01-11'); await s.init(); assert.equal(s.status().state, 'grace'); assert.ok(s.allow('c', 1).ok);
    c.set('2027-02-09'); await s.init(); assert.equal(s.status().state, 'grace');
    c.set('2027-02-10'); await s.init(); assert.equal(s.status().state, 'expired');
    assert.ok(s.allow('c', 3).ok); assert.equal(s.allow('c', 4).ok, false); assert.ok(s.allow('c', 4).reason.includes('süresi doldu'));
  });
  await ok('sistem saati geri alınırsa lisans geçersiz sayılır', async () => {
    const c = clock('2027-06-01'), st = mem(), s = mk(st, c); await s.init();
    await s.activate(await L.sign(kp.priv, s.device(), 1, '2027-06-01', '2028-06-01'));
    assert.equal(s.status().state, 'valid');
    c.set('2027-03-01'); await s.init(); assert.equal(s.status().state, 'expired'); assert.ok(s.status().why.includes('saati'));
    c.set('2027-06-01'); await s.init(); assert.equal(s.status().state, 'valid');
  });
  await ok('yenileme: yeni anahtar eskisinin yerine geçer', async () => {
    const c = clock('2027-12-20'), st = mem(), s = mk(st, c); await s.init();
    await s.activate(await L.sign(kp.priv, s.device(), 1, '2026-12-01', '2027-12-01'));
    assert.equal(s.status().state, 'grace');
    const r = await s.activate(await L.sign(kp.priv, s.device(), 2, '2027-12-20', '2028-12-20')); assert.ok(r.ok); assert.equal(s.status().state, 'valid'); assert.equal(s.status().lic.pkg, 2);
  });
  await ok('donanım kimliğinden türetilen cihaz kodu: kalıcı, farklı kimlikte farklı; silip kurmada (boş depo) aynı', async () => {
    const d1 = await L.derive('ABCDEF-123'), d2 = await L.derive('abcdef-123 '), d3 = await L.derive('baska');
    assert.equal(d1, d2); assert.notEqual(d1, d3); assert.ok(/^[0-9A-F]{16}$/.test(d1));
    const c = clock('2026-12-01'), a = L.make({ store: mem(), pub: kp.pub, now: c.now, hw: 'ABCDEF-123' }); await a.init();
    assert.equal(a.device(), d1);
    const key = await L.sign(kp.priv, a.device(), 1, '2026-12-01', '2027-12-01'); assert.ok((await a.activate(key)).ok);
    const b = L.make({ store: mem(), pub: kp.pub, now: c.now, hw: 'ABCDEF-123' }); await b.init();   // uygulama silinip yeniden kuruldu: depo boş
    assert.equal(b.device(), a.device()); assert.ok((await b.activate(key)).ok); assert.equal(b.status().state, 'valid');
    const other = L.make({ store: mem(), pub: kp.pub, now: c.now, hw: 'baska' }); await other.init(); assert.equal((await other.activate(key)).ok, false);
  });
  await ok('web (donanım kimliği yok): rastgele kayıtlı kod; silinince (boş depo) kod değişir, eski anahtar geçmez', async () => {
    const c = clock('2026-12-01'), st = mem(), a = L.make({ store: st, pub: kp.pub, now: c.now }); await a.init();
    const key = await L.sign(kp.priv, a.device(), 1, '2026-12-01', '2027-12-01'); assert.ok((await a.activate(key)).ok);
    const same = L.make({ store: st, pub: kp.pub, now: c.now }); await same.init(); assert.equal(same.status().state, 'valid');
    const wiped = L.make({ store: mem(), pub: kp.pub, now: c.now }); await wiped.init(); assert.notEqual(wiped.device(), a.device()); assert.equal((await wiped.activate(key)).ok, false);
  });
  await ok('1 hafta deneme lisansı (paket 0): en çok 7 gün, ek süre yok, bitince ilk 3 tur', async () => {
    await assert.rejects(() => L.sign(kp.priv, '0123456789ABCDEF', 0, '2026-12-01', '2026-12-09'), /en çok 7/);
    const c = clock('2026-12-01'), st = mem(), s = mk(st, c); await s.init();
    const r = await s.activate(await L.sign(kp.priv, s.device(), 0, '2026-12-01', '2026-12-08')); assert.ok(r.ok, r.msg);
    assert.equal(s.status().state, 'valid'); assert.equal(s.status().lic.pkg, 0); assert.ok(s.allow('k', 6).ok);
    c.set('2026-12-08'); await s.init(); assert.equal(s.status().state, 'valid');
    c.set('2026-12-09'); await s.init(); assert.equal(s.status().state, 'expired'); assert.ok(s.allow('k', 3).ok); assert.equal(s.allow('k', 4).ok, false);
    const late = L.make({ store: mem(), pub: kp.pub, now: c.now }); await late.init(); assert.equal((await late.activate(await L.sign(kp.priv, late.device(), 0, '2026-12-01', '2026-12-08'))).ok, false);
  });
  console.log(n + ' test geçti'); if (process.exitCode) process.exit(1);
})();
