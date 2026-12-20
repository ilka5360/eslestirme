// eslendir.com Worker: statik dosyalar (dist/) Cloudflare tarafından doğrudan sunulur.
// Bu betik yalnızca /api/ziyaret isteğini karşılar: günlük ve haftalık ziyaretçi sayacı.
// Sayılar tek bir Durable Object'te (SQLite) tutulur. IP, çerez veya kimlik kaydedilmez.

const GUN_TUT = 60;   // günlük sayaçlar 60 gün saklanır
const HAFTA_TUT = 20; // haftalık sayaçlar 20 hafta saklanır

// Türkiye saati (UTC+3, yaz saati yok) ile gün ve ISO hafta anahtarları
function anahtarlar(ms) {
  const t = new Date(ms + 3 * 3600 * 1000);
  const gk = t.toISOString().slice(0, 10); // 2026-12-20
  const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
  const gun = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - gun);
  const yil = d.getUTCFullYear();
  const hafta = Math.ceil(((d - Date.UTC(yil, 0, 1)) / 86400000 + 1) / 7);
  return { gk, hk: `${yil}-H${String(hafta).padStart(2, '0')}` };
}

const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  },
});

export class Sayac {
  constructor(ctx) { this.ctx = ctx; }

  async fetch(request) {
    const { g, h } = await request.json();
    const { gk, hk } = anahtarlar(Date.now());
    const st = this.ctx.storage;
    let gun = (await st.get('g:' + gk)) || 0;
    let hafta = (await st.get('h:' + hk)) || 0;
    if (g !== gk) { gun += 1; await st.put('g:' + gk, gun); }
    if (h !== hk) { hafta += 1; await st.put('h:' + hk, hafta); }
    // Eski kayıtları ara sıra temizle
    if (Math.random() < 0.02) {
      const sil = [];
      const gs = await st.list({ prefix: 'g:' });
      const hs = await st.list({ prefix: 'h:' });
      [...gs.keys()].sort().slice(0, Math.max(0, gs.size - GUN_TUT)).forEach((k) => sil.push(k));
      [...hs.keys()].sort().slice(0, Math.max(0, hs.size - HAFTA_TUT)).forEach((k) => sil.push(k));
      if (sil.length) await st.delete(sil.slice(0, 128));
    }
    return json({ gun, hafta, gk, hk });
  }
}

const temizAnahtar = (v) => (typeof v === 'string' && v.length <= 12 ? v : '');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ziyaret') {
      if (request.method !== 'POST') return json({ hata: 'yalnızca POST' }, 405);
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return json({ hata: 'izin yok' }, 403);
      let body = {};
      try { body = await request.json(); } catch (e) { body = {}; }
      const stub = env.SAYAC.get(env.SAYAC.idFromName('eslendir'));
      const r = await stub.fetch('https://sayac/', {
        method: 'POST',
        body: JSON.stringify({ g: temizAnahtar(body.g), h: temizAnahtar(body.h) }),
      });
      return json(await r.json());
    }
    // Statik dosyalarda olmayan adresler
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Bulunamadı', { status: 404 });
  },
};
