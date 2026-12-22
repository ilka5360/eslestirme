'use strict';
{
// Sürüm bilgisi surum.json'dadır, programlar da aynı dosyayı okur. ZIP'ler bu klasörde, APK'lar (25 MB sınırı) GitHub Releases'tedir.
const APK = 'https://github.com/ilka5360/eslestirme/releases/download/satranc-latest/';
const URUN = [
  ['telefon', 'Android telefon', 'Masanın üstündeki telefona kurulur. APK dosyasını indirip dokunun. Yeni sürüm eskisinin üzerine kurulur, oyunlar silinmez.', 'APK indir'],
  ['tablet', 'Android tablet (çoklu masa)', 'Birden fazla masayı tek ekranda izler ve yayınlar. Bilgisayar gerekmez.', 'APK indir'],
  ['windows', 'Windows', 'ZIP dosyasını indirin, sağ tık › “Tümünü ayıkla” deyin ve baslat.cmd dosyasını çalıştırın. Bilgisayarda Python 3 kurulu olmalı.', 'ZIP indir'],
  ['masalar', 'Windows (yalnız çoklu masa)', 'Telefonlardaki maçları bilgisayarda izlemek ve yayınlamak için. ZIP dosyasını ayıklayıp coklu_masa_ac.pyw dosyasını açın.', 'ZIP indir']
];
const kutu = document.getElementById('indir');
const yap = (ad, sinif, metin) => { const e = document.createElement(ad); if (sinif) e.className = sinif; if (metin) e.textContent = metin; return e; };
fetch('surum.json', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((s) => {
    kutu.replaceChildren(...URUN.filter(([k]) => s[k]).map(([k, ad, aciklama, dugme]) => {
      const p = yap('div', 'p');
      const a = yap('a', 'btn b1', dugme);
      a.href = (s[k].dosya.endsWith('.apk') ? APK : '') + encodeURIComponent(s[k].dosya);
      a.rel = 'noopener';
      p.append(yap('h3', '', ad), yap('p', '', 'Sürüm ' + s[k].surum + (s[k].notlar ? ': ' + s[k].notlar : '')), yap('p', '', aciklama), a);
      return p;
    }));
  })
  .catch(() => { kutu.replaceChildren(yap('p', '', 'Sürüm bilgisi alınamadı. Sayfayı biraz sonra yenileyin.')); });
}
