/* Eşlendir – Windows sarmalayıcı (Electron). Web uygulaması ./app klasöründe yerel olarak çalışır; internet gerekmez.
   Uygulama file:// yerine özel "app://esle" adresinden açılır: fetch/Worker/WASM (fotoğraftan okuma) ve kalıcı depolama güvenilir çalışır. */
const { app, BrowserWindow, Menu, shell, protocol, net, ipcMain } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) { app.quit(); }
let win = null, forceQuit = false, ackTimer = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const ROOT = path.join(__dirname, 'app');
const MIME = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.html': 'text/html', '.css': 'text/css' };
function serve(req) {
  const u = new URL(req.url); let rel = decodeURIComponent(u.pathname); if (rel === '/' || rel === '') rel = '/index.html';
  const f = path.normalize(path.join(ROOT, rel));
  if (!f.startsWith(ROOT + path.sep)) return new Response('yasak', { status: 403 });
  return net.fetch(pathToFileURL(f).toString()).then(r => {
    const t = MIME[path.extname(f).toLowerCase()]; if (!t) return r;
    const h = new Headers(r.headers); h.set('content-type', t); return new Response(r.body, { status: r.status, headers: h });
  });
}
function create() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600, backgroundColor: '#0f2a24',
    title: 'Eşlendir', icon: path.join(ROOT, 'icon-512.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://esle/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (/^https?:/i.test(url)) { e.preventDefault(); shell.openExternal(url); } });
  /* Pencere kapatılırken önce uygulamaya sorulur (anlık yedek alınır, sonra çıkılır). Uygulama 2 sn içinde yanıt vermezse doğrudan kapatılır. */
  win.on('close', (e) => {
    if (forceQuit) return;
    e.preventDefault(); win.webContents.send('esle:close-request');
    clearTimeout(ackTimer); ackTimer = setTimeout(() => { forceQuit = true; app.quit(); }, 2000);
  });
  win.on('closed', () => { win = null; });
}
ipcMain.handle('esle:close-ack', () => { clearTimeout(ackTimer); });
ipcMain.handle('esle:exit', () => { forceQuit = true; clearTimeout(ackTimer); app.quit(); });
/* Lisans için makine kimliği (Windows MachineGuid; Windows'u yeniden kurmadıkça değişmez) */
ipcMain.handle('esle:hwid', () => new Promise((res) => {
  execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true, timeout: 5000 }, (e, out) => {
    const m = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{16,})/.exec(String(out || '')); res(m ? m[1].toLowerCase() : null);
  });
}));
app.whenReady().then(() => { protocol.handle('app', serve); create(); });
app.on('window-all-closed', () => app.quit());
