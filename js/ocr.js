/* Fotoğraftan okuma (OCR): sporcu listesi ve yönerge. Tesseract.js + Türkçe model (vendor/ocr, internetsiz, ilk kullanımda yüklenir).
   Saf ayrıştırma işlevleri (DOM yok) testlidir; tarayıcı kısmı en altta. */
(function (root) {
  'use strict';
  const tu = (s) => String(s).toLocaleUpperCase('tr');
  const NAMEWORD = /^[\p{L}][\p{L}'’.\-]*$/u;
  const HEADWORDS = /^(SIRA|NO|ADI|AD|SOYADI|SOYAD|ADI-SOYADI|D\.?YILI|DOĞUM|DOGUM|KULÜP|KULUP|KULÜBÜ|KULUBU|İL|IL|TC|UKD|ELO|LİSTE|LISTESI|LİSTESİ|SPORCU)$/;

  /** Tek satırı ayrıştırır; sporcu satırı değilse null. order: 'sa' = SOYAD AD (varsayılan), 'as' = AD SOYAD. */
  function parseLine(raw, order) {
    let s = String(raw || '').replace(/[|_~=—–“”"“”‘’`´]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    let no = '';
    let m = /^[^\p{L}\p{N}]*(\d{1,3})\s*[.)\-:]?\s+(?=\p{L})/u.exec(s);
    if (m) { no = m[1]; s = s.slice(m[0].length); }
    let tc = ''; s = s.replace(/\b(\d{11})\b/, (a, b) => { tc = b; return ' '; });
    let year = '', birthDate = '';
    const dm = /\b(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})\b/.exec(s);
    if (dm) { year = +dm[3]; birthDate = year + '-' + String(+dm[2]).padStart(2, '0') + '-' + String(+dm[1]).padStart(2, '0'); }
    else { const ym = /\b((?:19|20)\d{2})\b/.exec(s); if (ym) year = +ym[1]; }
    if (!year && !no) return null;
    let head = s, tail = '';
    const cut = dm ? dm.index : (year ? s.search(new RegExp('\\b' + year + '\\b')) : -1);
    if (cut >= 0) { head = s.slice(0, cut); tail = s.slice(cut + (dm ? dm[0].length : 4)); }
    const toks = head.split(' ').map(t => t.replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, '')).filter(t => t.length > 1 || /^\p{L}$/u.test(t) && t.length === 1 && false);
    const name = toks.filter(t => NAMEWORD.test(t));
    if (name.length < 2 || name.every(t => HEADWORDS.test(tu(t)))) return null;
    let rating = ''; const ct = [];
    tail.split(' ').forEach(t => { const x = t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, ''); if (!x) return; if (/^\d{3,4}$/.test(x) && +x >= 700 && +x <= 2900 && !rating) rating = +x; else if (/^\p{L}/u.test(x) && x.length > 1) ct.push(tu(x)); });
    const N = name.map(tu);
    const sur = order === 'as' ? N[N.length - 1] : N[0], first = order === 'as' ? N.slice(0, -1).join(' ') : N.slice(1).join(' ');
    return { no, surname: sur, firstname: first, birthYear: year || '', birthDate, club: ct.join(' '), rating, tc };
  }
  function parsePlayers(text, order) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach(l => { const p = parseLine(l, order); if (p) out.push(p); });
    return out;
  }

  /** OCR sözcüklerini (satır başına ortak y ile) yönerge ayrıştırıcının beklediği sayfa öğelerine çevirir (595 pt genişlik, y yukarı doğru). */
  function toYonPages(lines, imgW, imgH) {
    const W = 595, k = W / imgW, H = imgH * k, items = [];
    (lines || []).forEach(ln => {
      const y = H - ((ln.bbox.y0 + ln.bbox.y1) / 2) * k;
      (ln.words || []).forEach(w => { const s = String(w.text || '').trim(); if (s) items.push({ s, x: w.bbox.x0 * k, y, w: (w.bbox.x1 - w.bbox.x0) * k }); });
    });
    return [{ w: W, h: H, items }];
  }

  const API = { parseLine, parsePlayers, toYonPages };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  /* ================= Tarayıcı kısmı ================= */
  const abs = (p) => new URL(p, document.baseURI).href;
  let workerP = null;
  function loadScript(src) {
    return new Promise((ok, no) => { if (root.Tesseract) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('OCR bileşeni yüklenemedi (çevrimdışıysanız bir kez internetle açıp tekrar deneyin).')); document.head.appendChild(s); });
  }
  let prog = null;
  async function engine() {
    if (workerP) return workerP;
    workerP = (async () => {
      await loadScript('vendor/ocr/tesseract.min.js');
      return root.Tesseract.createWorker('tur', 1, {
        workerPath: abs('vendor/ocr/worker.min.js'), corePath: abs('vendor/ocr'), langPath: abs('vendor/ocr'), gzip: true, workerBlobURL: false,
        logger: (m) => { if (prog && m && m.status) prog(m.status, m.progress || 0); }
      });
    })();
    workerP.catch(() => { workerP = null; });
    return workerP;
  }
  /** Görseli küçültüp gri tonlamaya çevirir (telefon fotoğrafları çok büyük olur). */
  async function prep(file) {
    const bmp = await (root.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }) : Promise.reject(new Error('Bu tarayıcı görüntü okumayı desteklemiyor.')));
    const MAX = 2400, sc = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data; let lo = 255, hi = 0;
    for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; d[i] = d[i + 1] = d[i + 2] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = Math.max(40, hi - lo);   // basit kontrast germe
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, (d[i] - lo) * 255 / span)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(im, 0, 0);
    return c;
  }
  /** Dosyayı okur: {text, lines, w, h}. onProgress(durum, 0..1) */
  async function recognize(file, onProgress) {
    prog = onProgress || null;
    const w = await engine(), cv = await prep(file);
    const r = await w.recognize(cv, {}, { text: true, blocks: true });
    prog = null;
    const lines = []; (r.data.blocks || []).forEach(b => (b.paragraphs || []).forEach(p => (p.lines || []).forEach(l => lines.push(l))));
    return { text: r.data.text || '', lines: lines.length ? lines : (r.data.lines || []), w: cv.width, h: cv.height };
  }
  root.Ocr = Object.assign({ recognize }, API);
})(typeof window !== 'undefined' ? window : globalThis);
