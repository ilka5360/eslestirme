/* Lisans arayüzü: durum, cihaz kodu, anahtar girişi, kapı (gate). Çekirdek: js/license.js */
(function () {
  'use strict';
  const A = window.App, { $, esc, ACT } = A;
  const store = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
  /* Donanım kimliği: Android → ANDROID_ID (Capacitor Device), Windows → makine kimliği (Electron). Web'de yok. */
  const isApp = !!(A.native || window.esleHw);
  async function hwId() {
    try {
      if (A.native) { const C = window.Capacitor, D = (C.Plugins && C.Plugins.Device) || C.registerPlugin('Device'); const r = await D.getId(); return (r && r.identifier) || null; }
      if (window.esleHw) return await window.esleHw.id();
    } catch (e) { /* kimlik okunamadı: rastgele kayıtlı koda dönülür */ }
    return null;
  }
  const base = { store, pub: window.LIC_PUB || null };
  let lic = A.lic = window.Lic.make(base);   // başlangıç yer tutucusu; kimlik okununca gerçek örnekle değişir
  A.licReady = hwId().then(async (hw) => { lic = window.Lic.make(Object.assign({ hw, web: !isApp }, base)); A.lic = lic; await lic.init(); try { A.render(); } catch (e) { /* ilk çizim öncesi */ } });
  const MAIL = 'esle5360@gmail.com';
  const PK = { 1: '1 cihaz', 2: '2 cihaz', 3: '3 cihaz' };
  const trDate = (iso) => iso.split('-').reverse().join('.');

  /** Kapı: {ok} ya da {ok:false, reason}. Engellenirse uyarı gösterir. */
  A.licGate = (catId, round) => {
    const r = lic.allow(catId, round);
    if (!r.ok) {
      A.dialog(`<h3>Lisans gerekli</h3><p>${esc(r.reason)}</p><p class="muted">Programı kullanmaya devam etmek için lisans anahtarı girin. Mevcut turnuvalarınızı görüntüleyebilir, yazdırabilir ve yedekleyebilirsiniz.</p>
        <div class="row tight" style="margin-top:12px"><a class="b" href="#/lisans" data-close>Lisans sayfası</a><button class="b sec" data-close>Kapat</button></div>`);
    }
    return r;
  };
  /** Üst şerit metni (null: gösterme). */
  A.licBanner = () => {
    const s = lic.status();
    if (s.web) return s.left === 0 ? { lvl: 'err', msg: 'Web sürümünün 3 turluk deneme hakkı doldu. Lisanslı kullanım için Android veya Windows uygulamasını kurun.' } : null;
    if (s.state === 'trial' && s.left === 0) return { lvl: 'err', msg: 'Deneme sürümünün 3 turluk hakkı doldu. Devam etmek için lisans anahtarı girin.' };
    if (s.state === 'grace') return { lvl: 'info', msg: `Lisans süreniz doldu; ${s.graceLeft} gün ek süre var. Yenilemek için lisans sayfasına bakın.` };
    if (s.state === 'expired') return { lvl: 'err', msg: s.why || 'Lisans süresi doldu; program salt okunur çalışıyor.' };
    if (s.state === 'valid' && s.left <= 30) return { lvl: 'info', msg: `Lisansınızın bitmesine ${s.left} gün kaldı (${trDate(s.lic.expiry)}).` };
    return null;
  };
  function statusHtml() {
    const s = lic.status();
    if (s.state === 'off') return '<p><b>Lisanslama bu sürümde etkin değil.</b> Program sınırsız çalışır.</p>';
    if (s.web) return `<p><b>Web sürümü tanıtım ve deneme içindir</b> (en fazla 3 tur${s.left > 0 ? ', kalan hak: ' + s.left : ', hak doldu'}). Lisanslı kullanım için <b>Android</b> veya <b>Windows</b> uygulamasını kurun.</p>`;
    if (s.state === 'trial') return `<p><b>Deneme sürümü.</b> ${s.left > 0 ? `Kalan hak: <b>${s.left}</b> tur (toplam 3 tur).` : 'Deneme hakkı doldu.'}${s.why ? ` <span class="muted">${esc(s.why)}</span>` : ''}</p>`;
    const l = s.lic, base = `Paket: <b>${PK[l.pkg]}</b> · Bitiş: <b>${trDate(l.expiry)}</b>`;
    if (s.state === 'valid') return `<p><b>Lisanslı.</b> ${base} · Kalan: ${s.left} gün</p>`;
    if (s.state === 'grace') return `<p><b>Süre doldu – ek süre.</b> ${base} · Ek sürenin bitmesine ${s.graceLeft} gün</p>`;
    return `<p><b>Lisans geçersiz / süresi doldu.</b> ${base}${s.why ? '<br>' + esc(s.why) : ''}<br>Program salt okunur çalışır: görüntüleme, yazdırma ve yedekleme açıktır.</p>`;
  }
  A.views.lisans = function () {
    if (lic.status().web) return `<div class="card help"><h2>Lisans</h2>${statusHtml()}</div>`;
    const dev = window.Lic.fmtDev(lic.device());
    return `<div class="card help"><h2>Lisans</h2>${statusHtml()}
      <h3>Cihaz kodu</h3><p class="muted" style="margin-top:0">Lisans bu cihaza özeldir. Aşağıdaki cihaz kodunu <b>${MAIL}</b> adresine e-posta ile gönderin. Lisans anahtarı, e-postayı gönderdiğiniz adrese e-posta ile iletilecektir.</p>
      <div class="row tight"><input readonly id="lc_dev" value="${dev}" style="font-family:monospace;font-size:18px;letter-spacing:1px;max-width:340px" aria-label="Cihaz kodu"><button class="b sec" data-act="licCopy">Kopyala</button><a class="b" href="mailto:${MAIL}?subject=${encodeURIComponent('Esle lisans istegi')}&body=${encodeURIComponent('Merhaba,\nEsle icin lisans istiyorum.\nCihaz kodu: ' + dev + '\nAd soyad / kurum: \nIstenen paket (1/2/3 cihaz): ')}">E-posta ile gönder</a></div>
      <h3>Lisans anahtarı</h3><textarea id="lc_key" rows="3" placeholder="Lisans anahtarını buraya yapıştırın" style="width:100%;font-family:monospace"></textarea>
      <div class="row tight" style="margin-top:8px"><button class="b" data-act="licAct">Etkinleştir</button></div>
      <p class="muted" style="font-size:12px;margin-top:14px">Lisans yıllıktır ve cihaz başınadır (1, 2 veya 3 cihaz paketi; her cihaz için ayrı anahtar). Cihaz kodu bu cihazın donanım kimliğinden üretilir: programı silip yeniden kurmak kodu değiştirmez ve aynı anahtar çalışmaya devam eder. Telefon/bilgisayar değişir ya da fabrika ayarına dönülürse yeni kod ve yeni anahtar gerekir. Önce <b>Yedek</b> alın.</p></div>`;
  };
  ACT.licCopy = async () => {
    const v = $('#lc_dev').value; try { await navigator.clipboard.writeText(v); A.toast('Cihaz kodu kopyalandı'); } catch (e) { $('#lc_dev').select(); A.toast('Kodu seçili metinden kopyalayın'); }
  };
  ACT.licAct = async () => {
    const k = $('#lc_key').value.trim(); if (!k) { A.toast('Anahtarı yapıştırın'); return; }
    const r = await lic.activate(k); A.toast(r.msg, 6000); if (r.ok) A.render();
  };
})();
