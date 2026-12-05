// MEDIKIB untuk Windows & macOS: jendela aplikasi sendiri yang membuka server MEDIKIB.
// Alamat server diambil dari config.js di GitHub Pages (diperbarui otomatis oleh skrip tunnel),
// jadi aplikasi tetap tersambung walaupun alamat trycloudflare berganti.
const { app, BrowserWindow, shell, session, net, Menu, ipcMain, systemPreferences, Tray, nativeImage, dialog } = require('electron');
const https = require('https');
const IS_MAC = process.platform === 'darwin';
const path = require('path');
const fs = require('fs');

const CONFIG_URL = 'https://asetrsudlabuan.github.io/MEDIKIB/config.js';
const SPLASH_MIN_MS = 4600;
const LOAD_TIMEOUT_MS = 30000;
const ICON = path.join(__dirname, IS_MAC ? 'icon.png' : 'icon.ico');

let splash = null;
let main = null;
let appOrigin = '';
let startedAt = 0;
let shown = false;
let loadTimer = null;
let tray = null;
let quitting = false;
// Dibuka otomatis saat komputer menyala: langsung ke tray tanpa splash/jendela.
const START_HIDDEN = process.argv.includes('--hidden') || (IS_MAC && app.getLoginItemSettings().wasOpenedAsHidden);

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => showMain());
app.on('before-quit', () => { quitting = true; });

function showMain() {
  if (!shown && splash && !splash.isDestroyed()) { splash.show(); splash.focus(); return; }
  if (!main) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function setAutoStart(on) {
  app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: true, args: ['--hidden'] });
}

// Ikon di tray (dekat jam / menu bar Mac): MEDIKIB tetap berjalan agar notifikasi laporan tetap masuk.
function createTray() {
  let img = nativeImage.createFromPath(ICON);
  if (IS_MAC) img = img.resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.setToolTip('MEDIKIB – notifikasi laporan aktif');
  const build = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Buka MEDIKIB', click: showMain },
    ...(updateReady ? [{ label: 'Pasang pembaruan ' + updateReady + ' (mulai ulang)', click: () => { quitting = true; try { require('electron-updater').autoUpdater.quitAndInstall(false, true); } catch (_) { app.quit(); } } }] : []),
    { type: 'separator' },
    { label: 'Nyalakan saat komputer hidup', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: item => { setAutoStart(item.checked); writeStore({ autoStart: item.checked }); } },
    { type: 'separator' },
    { label: 'Keluar dari MEDIKIB', click: () => { quitting = true; app.quit(); } }
  ]));
  build();
  tray.on('click', showMain);
  tray.on('right-click', build);
}

const store = path.join(app.getPath('userData'), 'medikib.json');
function readStore() { try { return JSON.parse(fs.readFileSync(store, 'utf8')); } catch (_) { return {}; } }
function writeStore(patch) { try { fs.writeFileSync(store, JSON.stringify(Object.assign(readStore(), patch))); } catch (_) {} }

// Alamat server: file server-url.txt di folder data aplikasi bisa menimpa (mis. alamat LAN kantor).
async function resolveServerUrl() {
  try {
    const manual = fs.readFileSync(path.join(app.getPath('userData'), 'server-url.txt'), 'utf8').trim();
    if (/^https?:\/\//i.test(manual)) return manual;
  } catch (_) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    const res = await net.fetch(CONFIG_URL + '?t=' + Date.now(), { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    const text = await res.text();
    const m = text.match(/MEDIKIB_SERVER_URL\s*=\s*['"`]([^'"`]+)['"`]/);
    if (m && /^https?:\/\//i.test(m[1].trim())) {
      writeStore({ lastUrl: m[1].trim() });
      return m[1].trim();
    }
  } catch (_) {}
  return readStore().lastUrl || '';
}

function splashCall(js) {
  if (splash && !splash.isDestroyed()) splash.webContents.executeJavaScript(js).catch(() => {});
}

function createSplash() {
  splash = new BrowserWindow({
    width: 760, height: 560, frame: false, resizable: false, center: true,
    backgroundColor: '#06171B', icon: ICON, show: false, title: 'MEDIKIB',
    webPreferences: { preload: path.join(__dirname, 'preload-splash.js'), contextIsolation: true, sandbox: true }
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  splash.once('ready-to-show', () => splash.show());
  splash.on('closed', () => { splash = null; if (!shown && !quitting) { quitting = true; app.quit(); } });
}

function fail(message) {
  clearTimeout(loadTimer);
  if (!shown && splash && !splash.isDestroyed()) { splashCall('MedikibSplash.gagal(' + JSON.stringify(message) + ')'); return; }
  // Server terputus setelah aplikasi terbuka: tampilkan splash di jendela utama dengan tombol Coba lagi.
  main.loadFile(path.join(__dirname, 'splash.html')).then(() => {
    main.webContents.executeJavaScript('MedikibSplash.gagal(' + JSON.stringify(message) + ')').catch(() => {});
  }).catch(() => {});
}

function revealMain() {
  if (shown || !main) return;
  const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - startedAt));
  setTimeout(() => {
    if (shown) return;
    shown = true;
    if (START_HIDDEN) return; // dibuka otomatis: tetap di tray sampai ikon diklik
    splashCall('MedikibSplash.selesai()');
    const b = readStore().bounds;
    if (b && b.maximized) main.maximize();
    main.show();
    setTimeout(() => { if (splash && !splash.isDestroyed()) splash.destroy(); }, 650);
  }, wait);
}

function createMain() {
  const b = readStore().bounds || {};
  main = new BrowserWindow({
    width: b.width || 1440, height: b.height || 900, x: b.x, y: b.y,
    minWidth: 380, minHeight: 560, show: false, title: 'MEDIKIB',
    backgroundColor: '#06171B', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload-splash.js'), contextIsolation: true, sandbox: true, spellcheck: false, plugins: true, backgroundThrottling: false }
  });
  // Windows: tanpa menu. Mac: menu standar supaya Cmd+C / Cmd+V / Cmd+Q tetap jalan.
  Menu.setApplicationMenu(IS_MAC ? Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' },
    { label: 'Tampilan', submenu: [
      { label: 'Muat ulang', accelerator: 'Cmd+R', click: () => reloadApp(false) },
      { label: 'Muat ulang penuh', accelerator: 'Cmd+Shift+R', click: () => reloadApp(true) },
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }
  ]) : null);

  const saveBounds = () => { if (main && !main.isDestroyed()) writeStore({ bounds: Object.assign(main.getNormalBounds(), { maximized: main.isMaximized() }) }); };
  main.on('resize', saveBounds); main.on('move', saveBounds);
  // Tombol ✕ menyembunyikan ke tray, bukan menutup: notifikasi laporan tetap masuk.
  main.on('close', e => {
    saveBounds();
    if (quitting) return;
    e.preventDefault();
    main.hide();
    if (IS_MAC && app.dock) app.dock.hide();
    if (!readStore().trayTipShown && tray && process.platform === 'win32') {
      tray.displayBalloon({ iconType: 'info', title: 'MEDIKIB tetap berjalan', content: 'Notifikasi laporan tetap masuk. Untuk menutup sepenuhnya: klik kanan ikon MEDIKIB di dekat jam › Keluar.' });
      writeStore({ trayTipShown: true });
    }
  });
  main.on('show', () => { if (IS_MAC && app.dock) app.dock.show(); });
  main.on('closed', () => { main = null; });
  main.on('page-title-updated', e => { e.preventDefault(); main.setTitle('MEDIKIB'); });

  const wc = main.webContents;
  wc.on('did-finish-load', () => {
    const url = wc.getURL();
    if (url.startsWith('file:')) return;
    clearTimeout(loadTimer);
    revealMain();
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = dibatalkan oleh navigasi baru
    fail('Server MEDIKIB tidak menjawab (' + desc + '). Pastikan server & tunnel menyala, lalu coba lagi.');
  });

  // Tautan ke luar MEDIKIB dibuka di browser; dokumen/berkas (blob, data) dibuka di jendela aplikasi.
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('blob:') || url.startsWith('data:') || url === 'about:blank' || sameOrigin(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { icon: ICON, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { plugins: true } } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (url.startsWith('file:') || sameOrigin(url)) return;
    e.preventDefault();
    shell.openExternal(url);
  });

  // Pintasan: F5 muat ulang, Ctrl+Shift+R muat ulang penuh, Ctrl +/- / 0 zoom, F11 layar penuh.
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const k = input.key, ctrl = input.control || input.meta;
    if (k === 'F5' || (ctrl && !input.shift && k.toLowerCase() === 'r')) { e.preventDefault(); reloadApp(false); }
    else if (ctrl && input.shift && k.toLowerCase() === 'r') { e.preventDefault(); reloadApp(true); }
    else if (k === 'F11') { e.preventDefault(); main.setFullScreen(!main.isFullScreen()); }
    else if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4)); }
    else if (ctrl && k === '-') { e.preventDefault(); wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)); }
    else if (ctrl && k === '0') { e.preventDefault(); wc.setZoomLevel(0); }
  });
}

function sameOrigin(url) {
  try { return !!appOrigin && new URL(url).origin === appOrigin; } catch (_) { return false; }
}

async function openServer() {
  splashCall('MedikibSplash.progress(12,"Mencari alamat server…")');
  const url = await resolveServerUrl();
  if (!url) { fail('Alamat server belum bisa diambil. Periksa koneksi internet, lalu coba lagi.'); return; }
  try { appOrigin = new URL(url).origin; } catch (_) { appOrigin = ''; }
  splashCall('MedikibSplash.progress(35,"Menghubungkan ke server MEDIKIB…")');
  clearTimeout(loadTimer);
  loadTimer = setTimeout(() => fail('Server MEDIKIB terlalu lama menjawab. Pastikan server & tunnel menyala, lalu coba lagi.'), LOAD_TIMEOUT_MS);
  main.loadURL(url).catch(() => {});
}

async function reloadApp(hard) {
  if (!main) return;
  if (hard) await main.webContents.session.clearCache();
  if (main.webContents.getURL().startsWith('file:')) { await openServer(); return; }
  hard ? main.webContents.reloadIgnoringCache() : main.webContents.reload();
}


// ===== Pembaruan aplikasi =====
// Windows: unduh otomatis dari GitHub Releases (electron-updater), lalu tawarkan mulai ulang.
// Mac: belum bisa memasang sendiri tanpa sertifikat Apple, jadi tawarkan halaman unduh.
const RELEASES_LATEST = 'https://github.com/asetrsudlabuan/MEDIKIB/releases/latest';
const DOWNLOAD_PAGE = 'https://asetrsudlabuan.github.io/MEDIKIB/unduh/';
let updateReady = null;

function newerThan(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

// Versi rilis terbaru dibaca dari alamat pengalihan GitHub (tanpa batas API).
function latestTag() {
  return new Promise(resolve => {
    const req = https.get(RELEASES_LATEST, { headers: { 'User-Agent': 'MEDIKIB-Desktop' }, timeout: 15000 }, res => {
      const m = String(res.headers.location || '').match(/\/tag\/([^/?#]+)/);
      res.resume();
      resolve(m ? decodeURIComponent(m[1]) : '');
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(''));
  });
}

function askRestart(version) {
  updateReady = version;
  if (tray) tray.setToolTip('MEDIKIB – versi ' + version + ' siap dipasang');
  const install = () => { quitting = true; try { require('electron-updater').autoUpdater.quitAndInstall(false, true); } catch (_) { app.quit(); } };
  if (main && main.isVisible()) {
    dialog.showMessageBox(main, {
      type: 'info', buttons: ['Mulai ulang sekarang', 'Nanti'], defaultId: 0, cancelId: 1, noLink: true,
      title: 'Pembaruan MEDIKIB', message: 'MEDIKIB versi ' + version + ' siap dipasang.',
      detail: 'Aplikasi ditutup sebentar lalu terbuka kembali. Jika memilih "Nanti", pembaruan dipasang saat MEDIKIB ditutup.'
    }).then(r => { if (r.response === 0) install(); }).catch(() => {});
  } else if (tray && process.platform === 'win32') {
    tray.displayBalloon({ iconType: 'info', title: 'Pembaruan MEDIKIB siap', content: 'Versi ' + version + ' sudah diunduh. Klik pesan ini untuk memasang.' });
    tray.once('balloon-click', install);
  }
}

let macAsked = '';
async function checkMac() {
  const tag = await latestTag();
  if (!tag || !newerThan(tag, app.getVersion()) || macAsked === tag) return;
  macAsked = tag;
  const r = await dialog.showMessageBox(main && main.isVisible() ? main : undefined, {
    type: 'info', buttons: ['Buka halaman unduh', 'Nanti'], defaultId: 0, cancelId: 1, noLink: true,
    title: 'Pembaruan MEDIKIB', message: 'MEDIKIB versi ' + tag.replace(/^v/i, '') + ' tersedia.',
    detail: 'Unduh file .dmg terbaru, lalu seret MEDIKIB ke folder Applications untuk menimpa versi lama.'
  }).catch(() => ({ response: 1 }));
  if (r.response === 0) shell.openExternal(DOWNLOAD_PAGE);
}

function setupUpdates() {
  if (!app.isPackaged) return;
  if (process.platform === 'win32') {
    let au;
    try { au = require('electron-updater').autoUpdater; } catch (_) { return; }
    au.autoDownload = true;
    au.autoInstallOnAppQuit = true;
    au.on('update-downloaded', info => askRestart(info && info.version || ''));
    au.on('error', () => {});
    const check = () => au.checkForUpdates().catch(() => {});
    setTimeout(check, 20000);
    setInterval(check, 6 * 3600 * 1000);
  } else if (IS_MAC) {
    setTimeout(checkMac, 20000);
    setInterval(checkMac, 12 * 3600 * 1000);
  }
}

ipcMain.on('medikib-focus', () => showMain());

ipcMain.on('medikib-retry', async () => {
  startedAt = Date.now();
  await openServer();
});

app.whenReady().then(async () => {
  app.setAppUserModelId('id.rsudlabuan.medikib');
  // Izin kamera (Pindai QR), clipboard, layar penuh & notifikasi untuk halaman MEDIKIB.
  const allowed = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'notifications']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    const origin = (() => { try { return new URL(details.requestingUrl || wc.getURL()).origin; } catch (_) { return ''; } })();
    const ok = allowed.has(perm) && (origin === appOrigin || origin === 'file://');
    // Mac meminta izin kamera ke pengguna sekali (Pindai QR).
    if (ok && perm === 'media' && IS_MAC && systemPreferences.getMediaAccessStatus('camera') !== 'granted') {
      systemPreferences.askForMediaAccess('camera').then(cb).catch(() => cb(false));
      return;
    }
    cb(ok);
  });
  session.defaultSession.setPermissionCheckHandler((_wc, perm, origin) => allowed.has(perm) && (origin === appOrigin || !appOrigin));

  // Pertama kali dipasang: aktifkan "nyalakan saat komputer hidup" (bisa dimatikan dari menu tray).
  if (readStore().autoStart === undefined) { setAutoStart(true); writeStore({ autoStart: true }); }
  createTray();
  setupUpdates();
  startedAt = Date.now();
  if (!START_HIDDEN) createSplash();
  createMain();
  await openServer();
});

app.on('window-all-closed', () => { /* tetap berjalan di tray */ });
app.on('activate', () => showMain());
