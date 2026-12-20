'use strict';
{
const APP = '/app/';
const APK = 'https://github.com/ilka5360/eslestirme/releases/download/android-latest/Esle.apk';
const WIN = 'https://github.com/ilka5360/eslestirme/releases/download/windows-latest/Esle-Windows.zip';
const I = {
  sw: '<path d="M4 6h7M4 12h10M4 18h6M15 5l5 3-5 3M17 14l3 3-3 3"/>',
  tm: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5"/>',
  tb: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  sm: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 15l2 2 4-4"/>',
  xl: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  cd: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h6M7 14h4"/>',
  el: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z"/>',
  of: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 3l18 18"/>',
  bk: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>'
};
const ico = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;
const FEAT = [
  ['sw', 'İsviçre ve Berger eşlendirme', 'FIDE Dutch sistemiyle İsviçre, 8 sporcuya kadar tek/çift devre Berger. Renk, bye, geç gelen ve çekilen sporcu kuralları; her eşleşme için “neden bu eşleşme?” açıklaması.'],
  ['tm', 'Takım turnuvaları', 'Okul sporları yönergesine uygun takım turnuvası: 4+2 kadro, maça çıkış listeleri, esame güncelleme, terfi onayı, masa sonuçları ve maç kartları.'],
  ['tb', 'TSF eşitlik bozma', 'Yeni TSF yöntemleri varsayılan gelir; parametreler Swiss-Manager ayarlarıyla aynıdır. Ölçütleri seçip sırasını değiştirebilirsiniz.'],
  ['sm', 'Swiss-Manager dosyaları', 'Swiss-Manager (.TUNx) turnuvalarını içe alın; Eşlendir’de hazırladığınız kategoriyi eşitlik bozma ayarlarıyla birlikte .TUNx olarak verin. TRF çıktısı da var.'],
  ['xl', 'Excel ile kayıt', 'TSF sporcu kayıt Excel’ini yükleyin; sporcular yaşa göre kategorilere kendiliğinden yerleşir. Kayıt kontrol listesi Excel/PDF olarak çıkar.'],
  ['cd', 'Yaka ve masa kartları', 'Her sporcu için yaka kartı ve masa kartı; kendi logolarınızla, yazdırmaya hazır.'],
  ['el', 'UKD / ELO güncelleme', 'FIDE aylık derecelendirme listesini indirip turnuvadaki sporcuların ELO’larını FIDE numarasıyla tek seferde güncelleyin; TSF UKD sorgusuna hızlı bağlantı.'],
  ['of', 'İnternetsiz çalışır', 'Salonda bağlantı olmasa da sorun yok: program ve veriler cihazınızdadır. Telefon, tablet ve bilgisayarda aynı görünüm.'],
  ['bk', 'Yedek ve arşiv', 'Turnuvanın her an tam yedeğini alın, başka cihazda geri yükleyin. Biten turnuvalar arşivde salt okunur saklanır.']
];
document.getElementById('feat').innerHTML = FEAT.map(([k, t, d]) => `<div class="f"><div class="ic">${ico(k)}</div><h3>${t}</h3><p>${d}</p></div>`).join('');

const SHOTS = [
  ['pc-siralama', 'Sıralama', 'Sıralama: puan ve TSF eşitlik bozma sütunları; Excel, Swiss-Manager (.TUNx), TRF çıktısı ve yazdırma.', 540],
  ['pc-eslendirme', 'Eşlendirme', 'Eşlendirme ve sonuç girişi: masa masa tek dokunuşla sonuç; hükmen ve “neden bu eşleşme?” açıklaması.', 800],
  ['pc-capraz', 'Çapraz tablo', 'Çapraz tablo: her turdaki rakip, renk ve sonuç; eşitlik bozma değerleriyle birlikte.', 540],
  ['tel-eslendirme', 'Telefonda', 'Telefonda da tüm turnuva yönetimi: tur seçimi, eşlendirme ve sonuç girişi.', 1600]
];
const tabs = document.getElementById('tabs'), shot = document.getElementById('shot'), cap = document.getElementById('cap');
tabs.innerHTML = SHOTS.map(([f, t], i) => `<button role="tab" id="t${i}" aria-selected="${i === 0}">${t}</button>`).join('');
const show = (i) => {
  const [f, t, c, h] = SHOTS[i];
  shot.src = 'img/' + f + '.webp'; shot.alt = c; shot.height = h; shot.width = f.startsWith('tel') ? 800 : 1200;
  shot.classList.toggle('tel', f.startsWith('tel'));
  cap.textContent = c;
  tabs.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
};
tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(+b.id.slice(1)); });
tabs.addEventListener('keydown', (e) => { const cur = SHOTS.findIndex((_, k) => tabs.children[k].getAttribute('aria-selected') === 'true'); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = (cur + (e.key === 'ArrowRight' ? 1 : SHOTS.length - 1)) % SHOTS.length; show(n); tabs.children[n].focus(); } });
show(0);

const PLAT = [
  ['Web (tarayıcı)', 'Kurulum yok: Chrome veya Edge ile açın. “Ana ekrana ekle” ile telefonda uygulama gibi çalışır; ilk açılıştan sonra internet gerekmez.', APP, 'Tarayıcıda aç'],
  ['Android', 'Esle.apk dosyasını indirip dokunun. Kurulumda “bilinmeyen kaynaklara izin ver” sorulabilir. Yeni sürüm eskisinin üzerine veri kaybı olmadan kurulur.', APK, 'APK indir'],
  ['Windows', 'Esle-Windows.zip dosyasını indirin, sağ tık › “Tümünü ayıkla” deyin ve klasördeki Esle.exe’yi çalıştırın.', WIN, 'Windows paketini indir']
];
document.getElementById('plat').innerHTML = PLAT.map(([t, d, u, b], i) => `<div class="p"><h3>${t}</h3><p>${d}</p><a class="btn ${i ? 'b2' : 'b1'}" href="${u}" rel="noopener">${b}</a></div>`).join('');

const FAQ = [
  ['Verilerim nerede saklanıyor?', 'Turnuva ve sporcu bilgileri yalnızca kendi cihazınızda saklanır; hiçbir sunucuya gönderilmez. Başka cihaza geçmek için programdaki Yedek düğmesiyle yedek alıp diğer cihazda yükleyin.'],
  ['İnternet bağlantısı gerekir mi?', 'Hayır. Eşlendirme, sonuç ve çıktılar internetsiz çalışır. Yalnızca FIDE listesini indirmek veya UKD sorgusu yapmak için bağlantı gerekir.'],
  ['Swiss-Manager ile birlikte kullanabilir miyim?', 'Evet. Swiss-Manager’da hazırlanmış bir turnuvayı (.TUNx) Eşlendir’e alabilir, Eşlendir’deki kategoriyi .TUNx olarak Swiss-Manager’da açabilirsiniz. Eşitlik bozma sırası ve parametreleri dosyaya yazılır.'],
  ['Resmî UKD/ELO turnuvalarında kullanılır mı?', 'Eşlendir özel turnuvalar, kulüp ve okul çalışmaları için tasarlanmıştır. Resmî UKD/ELO raporlarında federasyonun istediği program ve dosyalar kullanılmalıdır; Eşlendir’in .TUNx çıktısı bu dosyaları hazırlamayı kolaylaştırır.'],
  ['Kaç sporcu ve kategoriyle çalışır?', 'Bir turnuvada birden fazla kategori açabilirsiniz; her kategorinin kendi tur sayısı ve sistemi olur. 8 sporcuya kadar Berger, 9 ve üstü İsviçre önerilir; tur sayısı sporcu sayısına göre önerilir, isterseniz değiştirebilirsiniz.'],
  ['Ücretsiz deneme nasıl alınır?', 'Programda Lisans ve cihaz kodu sayfasındaki “1 hafta ücretsiz deneme iste” düğmesine basın ya da cihaz kodunuzu info@eslendir.com adresine gönderin. Gelen deneme anahtarını aynı sayfaya yapıştırdığınızda bütün turlar 7 gün boyunca açılır. Süre bitince program ilk 3 tur sınırına döner; turnuva verileriniz silinmez.'],
  ['Lisans başka cihaza taşınır mı?', 'Lisans cihaz başınadır. Android ve Windows’ta cihaz kodu donanımdan üretildiği için program silinip yeniden kurulsa da lisans geçerli kalır. Yeni cihaz için o cihazın kodunu gönderip anahtar istemeniz gerekir.']
];
document.getElementById('faq').innerHTML = FAQ.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('');
}

// Ziyaretçi sayacı: aynı tarayıcı bir günde ve bir haftada yalnızca bir kez sayılır.
// Tarayıcıda yalnızca en son sayıldığı gün/hafta anahtarı tutulur; kişisel veri yoktur.
{
  const box = document.getElementById('ziyaret');
  if (box) {
    let son = {};
    try { son = JSON.parse(localStorage.getItem('eslendir-ziyaret') || '{}') || {}; } catch (e) { son = {}; }
    const fmt = (n) => Number(n || 0).toLocaleString('tr-TR');
    fetch('/api/ziyaret', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ g: son.g || '', h: son.h || '' }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        document.getElementById('z-gun').textContent = fmt(d.gun);
        document.getElementById('z-hafta').textContent = fmt(d.hafta);
        try { localStorage.setItem('eslendir-ziyaret', JSON.stringify({ g: d.gk, h: d.hk })); } catch (e) { /* gizli mod */ }
      })
      .catch(() => { box.hidden = true; });
  }
}
