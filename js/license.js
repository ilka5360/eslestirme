/* Lisanslama çekirdeği (cihaz başı, yıllık, çevrimdışı imzalı anahtar).
   - Cihaz kodu: ilk açılışta üretilen rastgele 8 bayt (yerel depoda saklanır).
   - Lisans anahtarı: 14 bayt veri (sürüm, cihaz kodu, paket, veriliş, bitiş) + ECDSA P-256 imzası; Crockford Base32 ile yazılır.
   - İmzalama yalnızca yönetici aracında (özel anahtarla) yapılır; uygulamada yalnızca açık anahtar bulunur.
   - Açık anahtar tanımlı değilse (LIC_PUB = null) lisanslama kapalıdır ve her şey serbesttir. */
(function (root) {
  'use strict';
  const TRIAL_ROUNDS = 3, GRACE_DAYS = 30, EPOCH = Date.UTC(2020, 0, 1), DAY = 864e5;
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };

  function b32enc(bytes) {
    let bits = 0, val = 0, out = '';
    for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += ALPHA[(val >>> (bits - 5)) & 31]; bits -= 5; } }
    if (bits > 0) out += ALPHA[(val << (5 - bits)) & 31];
    return out;
  }
  function b32dec(str) {
    const s = String(str || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    let bits = 0, val = 0; const out = [];
    for (const ch of s) { const i = ALPHA.indexOf(ch); if (i < 0) return null; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
    return new Uint8Array(out);
  }
  const group = (s, n) => s.replace(new RegExp('(.{' + n + '})(?=.)', 'g'), '$1-');
  const hex = (u8) => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const unhex = (h) => { const s = String(h || '').replace(/[^0-9A-Fa-f]/g, ''); if (s.length !== 16) return null; const o = new Uint8Array(8); for (let i = 0; i < 8; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
  const fmtDev = (h) => group(h.toUpperCase(), 4);
  const dayNo = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - EPOCH) / DAY);
  const dayIso = (n) => new Date(EPOCH + n * DAY).toISOString().slice(0, 10);
  const isoOf = (d) => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 10); };
  const subtle = () => (root.crypto && root.crypto.subtle) || null;

  function payloadBytes(devHex, pkg, issued, expiry) {
    const dev = unhex(devHex); if (!dev) throw new Error('Cihaz kodu geçersiz (16 onaltılık karakter olmalı).');
    if (![1, 2, 3].includes(+pkg)) throw new Error('Paket 1, 2 veya 3 olmalıdır.');
    const a = dayNo(issued), b = dayNo(expiry); if (!(b >= a) || b > 65535 || a < 0) throw new Error('Tarihler geçersiz.');
    const p = new Uint8Array(14); p[0] = 1; p.set(dev, 1); p[9] = +pkg; p[10] = a >> 8; p[11] = a & 255; p[12] = b >> 8; p[13] = b & 255; return p;
  }
  /** Yönetici: özel anahtar (JWK) ile lisans anahtarı üretir. */
  async function sign(privJwk, devHex, pkg, issued, expiry) {
    const p = payloadBytes(devHex, pkg, issued, expiry);
    const key = await subtle().importKey('jwk', privJwk, ECDSA, false, ['sign']);
    const sig = new Uint8Array(await subtle().sign(SIG, key, p));
    const all = new Uint8Array(p.length + sig.length); all.set(p); all.set(sig, p.length);
    return group(b32enc(all), 5);
  }
  /** Anahtarı açık anahtarla doğrular; {dev, pkg, issued, expiry} ya da null. */
  async function verify(keyStr, pubJwk) {
    const raw = b32dec(keyStr); if (!raw || raw.length < 78) return null;
    const p = raw.slice(0, 14), sig = raw.slice(14, 78);
    if (p[0] !== 1) return null;
    try {
      const key = await subtle().importKey('jwk', pubJwk, ECDSA, false, ['verify']);
      if (!(await subtle().verify(SIG, key, sig, p))) return null;
    } catch (e) { return null; }
    return { dev: hex(p.slice(1, 9)), pkg: p[9], issued: dayIso((p[10] << 8) | p[11]), expiry: dayIso((p[12] << 8) | p[13]) };
  }
  /** Donanım kimliğinden 8 baytlık cihaz kodu türetir (16 onaltılık karakter). */
  async function derive(hw) {
    const d = new Uint8Array(await subtle().digest('SHA-256', new TextEncoder().encode('esle-device-v1|' + String(hw).trim().toLowerCase())));
    return hex(d.slice(0, 8));
  }
  async function genKeyPair() {
    const kp = await subtle().generateKey(ECDSA, true, ['sign', 'verify']);
    const priv = await subtle().exportKey('jwk', kp.privateKey), pub = await subtle().exportKey('jwk', kp.publicKey);
    return { priv, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } };
  }

  /** Uygulama içi lisans durumu. opts: {store:{get,set}, pub, now(), random(n)} */
  function make(opts) {
    const o = opts || {}, store = o.store, pub = o.pub || null, now = o.now || (() => new Date());
    const rnd = o.random || ((n) => { const u = new Uint8Array(n); root.crypto.getRandomValues(u); return u; });
    const get = (k) => { try { return store.get(k); } catch (e) { return null; } }, set = (k, v) => { try { store.set(k, v); } catch (e) { /* depo yok */ } };
    let st = { state: pub ? 'trial' : 'off' }, usedSet = new Set(), devHex = null;
    function device() { if (devHex) return devHex; let d = get('esle_dev'); if (!unhex(d)) { d = hex(rnd(8)); set('esle_dev', d); } return d; }
    function loadUsed() { try { usedSet = new Set(JSON.parse(get('esle_trial') || '[]')); } catch (e) { usedSet = new Set(); } }
    async function init() {
      devHex = o.hw ? await derive(o.hw) : null;   // Android/Windows: cihaz kodu donanım kimliğinden türetilir (silip kurmakla değişmez)
      device(); loadUsed();
      const today = isoOf(now()), seen = get('esle_seen');
      const rolled = !!seen && dayNo(today) < dayNo(seen) - 1;
      if (!seen || today > seen) set('esle_seen', today);
      if (!pub) { st = { state: 'off', used: usedSet.size, left: TRIAL_ROUNDS }; return st; }
      if (o.web) { st = { state: 'trial', web: true, used: usedSet.size, left: Math.max(0, TRIAL_ROUNDS - usedSet.size) }; return st; }   // web sürümü: yalnız tanıtım/deneme
      const key = get('esle_lic'); let lic = null, why = '';
      if (key) {
        lic = await verify(key, pub);
        if (!lic) why = 'Lisans anahtarı geçersiz.'; else if (lic.dev !== device()) { why = 'Bu lisans başka bir cihaz için üretilmiş.'; lic = null; }
      }
      if (lic) {
        const left = dayNo(lic.expiry) - dayNo(today);
        if (rolled) st = { state: 'expired', lic, left, why: 'Sistem saati geri alınmış görünüyor; tarihi düzeltin.' };
        else if (left >= 0) st = { state: 'valid', lic, left };
        else if (-left <= GRACE_DAYS) st = { state: 'grace', lic, left, graceLeft: GRACE_DAYS + left };
        else st = { state: 'expired', lic, left };
      } else st = { state: 'trial', why, used: usedSet.size, left: Math.max(0, TRIAL_ROUNDS - usedSet.size) };
      return st;
    }
    async function activate(keyStr) {
      if (!pub) return { ok: false, msg: 'Lisanslama bu sürümde etkin değil.' };
      if (o.web) return { ok: false, msg: 'Web sürümü tanıtım ve deneme içindir. Lisanslı kullanım için Android veya Windows uygulamasını kurun.' };
      const lic = await verify(keyStr, pub);
      if (!lic) return { ok: false, msg: 'Lisans anahtarı geçersiz. Anahtarı eksiksiz yapıştırdığınızdan emin olun.' };
      if (lic.dev !== device()) return { ok: false, msg: 'Bu anahtar başka bir cihaz için üretilmiş. Bu cihazın kodunu gönderip yeni anahtar isteyin.' };
      if (dayNo(lic.expiry) < dayNo(isoOf(now())) - GRACE_DAYS) return { ok: false, msg: 'Bu anahtarın süresi dolmuş (' + lic.expiry + ').' };
      set('esle_lic', keyStr.trim()); await init(); return { ok: true, msg: 'Lisans etkinleştirildi. Bitiş: ' + lic.expiry };
    }
    const keyOf = (catId, round) => catId + '|' + round;
    function allow(catId, round) {
      if (st.state === 'off' || st.state === 'valid' || st.state === 'grace') return { ok: true };
      if (usedSet.has(keyOf(catId, round))) return { ok: true };
      if (usedSet.size < TRIAL_ROUNDS) return { ok: true };
      return { ok: false, reason: st.state === 'expired' ? 'Lisans süresi doldu.' : 'Deneme sürümünde ' + TRIAL_ROUNDS + ' tur oynatılabilir; bu sınıra ulaşıldı.' };
    }
    function use(catId, round) {
      if (st.state === 'valid' || st.state === 'grace') return;
      usedSet.add(keyOf(catId, round)); set('esle_trial', JSON.stringify([...usedSet]));
      if (st.state === 'trial' || st.state === 'off') { st.used = usedSet.size; st.left = Math.max(0, TRIAL_ROUNDS - usedSet.size); }
    }
    return { init, activate, allow, use, device, status: () => st, enforced: !!pub };
  }
  const API = { make, sign, verify, derive, genKeyPair, b32enc, b32dec, fmtDev, unhex, hex, dayNo, dayIso, isoOf, TRIAL_ROUNDS, GRACE_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Lic = API;
})(typeof window !== 'undefined' ? window : globalThis);
