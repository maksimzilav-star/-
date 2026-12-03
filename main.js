const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const UKR = require('./shared.js');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let overlay = null, settingsWin = null, tray = null, helper = null, helperKey = '';
let S = UKR.DEFAULTS, layout = { icons: [], groundY: null }, overlayReady = false, fullscreen = false, quitting = false;
const file = () => path.join(app.getPath('userData'), 'settings.json');

function load() { try { S = UKR.merge(UKR.DEFAULTS, JSON.parse(fs.readFileSync(file(), 'utf8'))); } catch { S = JSON.parse(JSON.stringify(UKR.DEFAULTS)); } }
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(S, null, 2)); } catch {} }, 300); }

function send(ch, v) { if (overlay && !overlay.isDestroyed() && overlayReady) overlay.webContents.send(ch, v); }
function paused() { return S.paused || (S.pauseFullscreen && fullscreen); }
function pushAll() { send('settings', S); send('layout', layout); send('paused', paused()); }

function createOverlay() {
  const d = screen.getPrimaryDisplay(), b = d.bounds;
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, thickFrame: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, focusable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  overlay.setIgnoreMouseEvents(true);
  applyMode();
  overlay.loadFile('overlay.html');
  overlay.once('ready-to-show', () => { overlay.showInactive(); applyMode(); startHelper(); });
  overlay.on('closed', () => { overlay = null; overlayReady = false; });
}
function applyMode() {
  if (!overlay || overlay.isDestroyed()) return;
  if (S.mode === 'top') overlay.setAlwaysOnTop(true, 'screen-saver'); else overlay.setAlwaysOnTop(false);
}
function fitOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  const d = screen.getPrimaryDisplay(), b = d.bounds, wa = d.workArea;
  overlay.setBounds(b);
  const g = (wa.y === b.y && wa.height < b.height) ? wa.y + wa.height - b.y : null; // панель задач снизу
  layout.groundY = g;
  send('layout', layout);
}

function startHelper() {
  if (process.platform !== 'win32' || !overlay) return;
  const hwnd = overlay.getNativeWindowHandle();
  const h = hwnd.length >= 8 ? Number(hwnd.readBigUInt64LE(0)) : hwnd.readUInt32LE(0);
  const bottom = S.mode === 'desktop' ? 1 : 0;
  const key = h + ':' + bottom;
  if (helper && helperKey === key) return;
  stopHelper();
  helperKey = key;
  const script = app.isPackaged ? path.join(process.resourcesPath, 'helper', 'desktop-helper.ps1') : path.join(__dirname, 'helper', 'desktop-helper.ps1');
  helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Hwnd', String(h), '-Bottom', String(bottom), '-Interval', '1000'], { windowsHide: true });
  let buf = '';
  helper.stdout.on('data', (c) => {
    buf += c.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onHelper(line); }
  });
  helper.on('exit', () => { helper = null; });
  helper.on('error', () => { helper = null; });
}
function stopHelper() { if (helper) { try { helper.kill(); } catch {} helper = null; helperKey = ''; } }

function onHelper(line) {
  let j; try { j = JSON.parse(line); } catch { return; }
  const d = screen.getPrimaryDisplay();
  const icons = [];
  if (j.icons) for (const part of String(j.icons).split(';')) {
    const [x, y, w, h] = part.split(',').map(Number);
    if (![x, y, w, h].every(Number.isFinite)) continue;
    let r = { x, y, width: w, height: h };
    try { r = screen.screenToDipRect(null, r); } catch {}
    icons.push({ x: r.x - d.bounds.x, y: r.y - d.bounds.y, w: r.width, h: r.height });
  }
  const sig = JSON.stringify(icons);
  if (sig !== layout._sig) { layout.icons = icons; layout._sig = sig; send('layout', layout); }
  if (!!j.fs !== fullscreen) { fullscreen = !!j.fs; send('paused', paused()); }
}

function broadcast() {
  send('settings', S); send('paused', paused());
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings-changed', S);
  rebuildTray();
}
function setS(next, modeMayChange) {
  const oldMode = S.mode;
  S = UKR.merge(UKR.DEFAULTS, next);
  save();
  if (S.mode !== oldMode) { applyMode(); startHelper(); }
  app.setLoginItemSettings({ openAtLogin: !!S.autostart });
  broadcast();
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 560, height: 760, minWidth: 460, minHeight: 520, title: 'Украшалка', backgroundColor: '#14161f', autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile('settings.html');
  settingsWin.on('closed', () => { settingsWin = null; });
}

function rebuildTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Настройки…', click: openSettings },
    { label: S.paused ? '▶ Включить эффекты' : '⏸ Пауза', click: () => setS({ ...S, paused: !S.paused }) },
    { type: 'separator' },
    ...Object.entries(UKR.PRESETS).map(([id, p]) => ({ label: p.emoji + ' ' + p.name, click: () => applyPreset(id) })),
    { type: 'separator' },
    { label: 'Выход', click: () => { quitting = true; app.quit(); } }
  ]));
}
function applyPreset(id) {
  const p = UKR.PRESETS[id]; if (!p) return;
  setS({ ...S, paused: false, fx: UKR.merge(S.fx, p.fx) });
}

app.whenReady().then(() => {
  if (!gotLock) return;
  load();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')));
  tray.setToolTip('Украшалка');
  tray.on('click', openSettings);
  rebuildTray();
  createOverlay();
  ipcMain.on('overlay-ready', () => { overlayReady = true; fitOverlay(); pushAll(); });
  ipcMain.handle('get-settings', () => S);
  ipcMain.handle('set-settings', (_e, patch) => { setS(UKR.merge(S, patch)); return S; });
  ipcMain.handle('apply-preset', (_e, id) => { applyPreset(id); return S; });
  ipcMain.handle('info', () => ({ version: app.getVersion(), platform: process.platform }));
  ipcMain.on('quit-app', () => { quitting = true; app.quit(); });
  const refit = () => fitOverlay();
  screen.on('display-metrics-changed', refit); screen.on('display-added', refit); screen.on('display-removed', refit);
  if (!fs.existsSync(file())) openSettings(); // первый запуск
  app.setLoginItemSettings({ openAtLogin: !!S.autostart });
});
app.on('second-instance', openSettings);
app.on('window-all-closed', () => { /* живём в трее */ });
app.on('before-quit', () => { quitting = true; stopHelper(); });
