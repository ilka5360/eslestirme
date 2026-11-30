/* Fotoğraftan okuma ekranları: sporcu listesi ve yönerge. Ocr (js/ocr.js) ayrıştırır, burada yalnız arayüz var. */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc } = A;
  const ST = { durum: 'Okunuyor…', 'loading tesseract core': 'Bileşen yükleniyor…', 'initializing tesseract': 'Hazırlanıyor…', 'loading language traineddata': 'Türkçe model yükleniyor…', 'initializing api': 'Hazırlanıyor…', 'recognizing text': 'Yazı okunuyor…' };
  const pct = (s, p) => (ST[s] || 'Okunuyor…') + (s === 'recognizing text' ? ' %' + Math.round(p * 100) : '');
  async function read(file, label) {
    if (file.size > 25 * 1024 * 1024) throw new Error('Görsel en çok 25 MB olabilir.');
    A.toast(label + ' (ilk kullanımda model yüklenir, 10-20 sn sürebilir)…', 20000);
    try { return await window.Ocr.recognize(file, (s, p) => { const t = $('#toast'); if (t) t.textContent = pct(s, p); }); }
    finally { const t = $('#toast'); if (t) t.classList.remove('show'); }
  }

  /** Sporcu listesi fotoğrafı → düzenlenebilir önizleme → onAdd(liste, kategoriAdı) */
  A.ocrPlayers = (opts) => A.pickFile('image/*', async (f) => {
    let res;
    try { res = await read(f, 'Fotoğraf okunuyor'); } catch (e) { A.toast(e.message || 'Fotoğraf okunamadı', 7000); return; }
    let order = 'sa', rows = [];
    const reparse = () => { rows = window.Ocr.parsePlayers(res.text, order); };
    reparse();
    if (!rows.length) { A.toast('Fotoğrafta sporcu satırı bulunamadı. Daha net ve düz çekilmiş bir fotoğraf deneyin; satırlarda ad, soyad ve doğum yılı olmalı.', 8000); return; }
    const body = () => `<table class="ocrt"><tr><th></th><th>Soyad</th><th>Ad</th><th>D.yılı</th><th>Kulüp</th></tr>${rows.map((r, i) => `<tr><td><input type="checkbox" data-i="${i}" checked aria-label="Al"></td>
      <td><input data-k="surname" data-i="${i}" value="${esc(r.surname)}"></td><td><input data-k="firstname" data-i="${i}" value="${esc(r.firstname)}"></td>
      <td><input data-k="birthYear" data-i="${i}" value="${esc(r.birthYear)}" inputmode="numeric"></td><td><input data-k="club" data-i="${i}" value="${esc(r.club)}"></td></tr>`).join('')}</table>`;
    A.dialog(`<h3>Fotoğraftan okunan ${rows.length} sporcu</h3><p class="muted" style="margin-top:0">Okuma hatalı olabilir: lütfen kontrol edip düzeltin. İşaretsiz satırlar alınmaz.</p>
      <div class="row"><div><label>Satırdaki sıra</label><select id="oc_ord"><option value="sa">Soyad Ad (örn. YILMAZ AHMET MERT)</option><option value="as">Ad Soyad (örn. AHMET MERT YILMAZ)</option></select></div>
      ${opts.askGr ? `<div><label>Kategori (Gr)</label><input id="oc_gr" value="${esc(opts.gr || '')}" placeholder="örn. 8 YAŞ VE ALTI"></div>` : ''}</div>
      <div class="tblw" style="max-height:48vh;margin-top:8px" id="oc_t">${body()}</div>
      <div class="row tight" style="margin-top:10px"><button class="b" id="oc_ok">Sporcuları ekle</button><button class="b sec" data-close>Vazgeç</button></div>`, d => {
      const bind = () => $$('#oc_t input', d).forEach(inp => {
        if (inp.type === 'checkbox') return;
        inp.oninput = () => { const r = rows[+inp.dataset.i]; r[inp.dataset.k] = inp.dataset.k === 'birthYear' ? (+inp.value.replace(/\D/g, '') || '') : inp.value.toLocaleUpperCase('tr'); };
      });
      bind();
      $('#oc_ord', d).onchange = (e) => { order = e.target.value; reparse(); $('#oc_t', d).innerHTML = body(); bind(); };
      $('#oc_ok', d).onclick = () => {
        const keep = $$('#oc_t input[type=checkbox]', d).filter(c => c.checked).map(c => rows[+c.dataset.i]).filter(r => r.surname && r.firstname);
        if (!keep.length) return A.toast('Eklenecek sporcu seçilmedi');
        const gr = opts.askGr ? ($('#oc_gr', d).value || '').trim() : '';
        d.close(); opts.onAdd(keep.map(r => ({ surname: r.surname.trim(), firstname: r.firstname.trim(), birthYear: r.birthYear || '', birthDate: r.birthDate || '', club: r.club || '', rating: r.rating || 0, tc: r.tc || '' })), gr);
      };
    });
  });

  /** Yönerge fotoğrafı → Yonerge.parse sonucu → cb(sonuç, dosyaAdı) */
  A.ocrYon = (cb) => A.pickFile('image/*', async (f) => {
    try {
      const o = await read(f, 'Yönerge fotoğrafı okunuyor');
      const r = window.Yonerge.parse(window.Ocr.toYonPages(o.lines, o.w, o.h));
      if (!r.ok) { A.toast('Fotoğraf yönerge olarak anlaşılamadı. Sayfayı düz, tam kadraja alıp gölgesiz çekin ya da bilgileri elle girin.', 9000); return; }
      cb(r, f.name);
    } catch (e) { A.toast(e.message || 'Fotoğraf okunamadı', 7000); }
  });
})();
