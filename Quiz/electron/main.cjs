const { app, BrowserWindow, ipcMain, dialog, Menu, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const os = require('os');
const net = require('net');
const { ObsController } = require('./obsController.cjs');
const { createEditionsManager } = require('./editionsManager.cjs');

// Disable autoplay gesture requirements and prevent Chromium from freezing video/animations
// when gamesWindow is behind other windows (essential for OBS window capture on macOS)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

let presenterWindow;
let gamesWindow;
let scoresWindow;
let broadcastWindow = null;
let obsController = null;
let editionsManager = null;
let activePort = 3001;

function resolveEditionsRootDir() {
  if (!app.isPackaged) {
    return path.resolve(__dirname, '../../Edizioni');
  }
  const siblingDir = path.resolve(process.resourcesPath, '../../../Edizioni');
  if (fs.existsSync(siblingDir)) {
    return siblingDir;
  }
  return path.join(app.getPath('userData'), 'Edizioni');
}

function getEditionsManager() {
  if (!editionsManager) {
    editionsManager = createEditionsManager({
      editionsRootDir: resolveEditionsRootDir(),
      publicDir: path.join(__dirname, '../public'),
      legacyConfigPath: path.join(__dirname, '../src/data/quiz_setup_config.json'),
      userDataConfigPath: path.join(app.getPath('userData'), 'quiz_setup_config.json'),
    });
  }
  return editionsManager;
}

function broadcastSetupToAllClients(setupConfig) {
  if (!setupConfig) return;
  latestSetupConfig = setupConfig;
  latestNadiaSetup = setupConfig?.nadia || null;
  latestMaxSetup = setupConfig?.max || null;
  try {
    latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(setupConfig);
  } catch {}

  const teamNames = Array.isArray(setupConfig?.punteggi?.nomiSquadre)
    ? setupConfig.punteggi.nomiSquadre
    : undefined;
  if (teamNames && teamNames.length === 3) {
    try {
      latestLocalStorage['playstate_team_names'] = JSON.stringify(teamNames);
    } catch {}
  }

  const statePayload = {
    setupStateUpdate: setupConfig,
    nadiaSetup: latestNadiaSetup,
    maxSetup: latestMaxSetup,
    teamNames,
  };

  for (const win of [presenterWindow, gamesWindow, scoresWindow, broadcastWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('state-update', statePayload);
    }
  }

  const wsMessage = JSON.stringify({
    type: 'state-update',
    data: {
      slides: latestSlides,
      activeSlideId: latestActiveSlideId,
      activeSlide: latestActiveSlide,
      setupStateUpdate: setupConfig,
      nadiaSetup: latestNadiaSetup,
      maxSetup: latestMaxSetup,
    },
  });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(wsMessage);
    }
  }
}

function createWindows() {
  const commonWebPreferences = {
    preload: path.join(__dirname, 'preload.cjs'),
    nodeIntegration: false,
    contextIsolation: true,
    backgroundThrottling: false,
  };

  // 1. Presenter Window
  presenterWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'IMPERIO - Relatore',
    webPreferences: commonWebPreferences
  });

  // 2. Games Window
  gamesWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    useContentSize: true,
    fullscreenable: true,
    backgroundColor: '#000000',
    title: 'IMPERIO - Giochi',
    webPreferences: commonWebPreferences
  });
  gamesWindow.webContents.setAudioMuted(true);
  gamesWindow.webContents.on('did-finish-load', () => {
    gamesWindow.webContents.setAudioMuted(true);
  });

  // 3. Scores Window
  scoresWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    useContentSize: true,
    fullscreenable: true,
    backgroundColor: '#000000',
    title: 'IMPERIO - Punti',
    webPreferences: commonWebPreferences
  });
  scoresWindow.webContents.setAudioMuted(true);
  scoresWindow.webContents.on('did-finish-load', () => {
    scoresWindow.webContents.setAudioMuted(true);
  });

  const isDev = process.env.NODE_ENV === 'development';
  
  if (isDev) {
    presenterWindow.loadURL('http://localhost:5173/?mode=presenter');
    gamesWindow.loadURL('http://localhost:5173/?mode=games');
    scoresWindow.loadURL('http://localhost:5173/?mode=scores');
    
    // Optional: open devtools on presenter by default
    // presenterWindow.webContents.openDevTools();
  } else {
    presenterWindow.loadFile(path.join(__dirname, '../dist/index.html'), { query: { mode: 'presenter' } });
    gamesWindow.loadFile(path.join(__dirname, '../dist/index.html'), { query: { mode: 'games' } });
    scoresWindow.loadFile(path.join(__dirname, '../dist/index.html'), { query: { mode: 'scores' } });
  }

  // Handle close events to avoid errors when interacting with closed windows
  presenterWindow.on('closed', () => { presenterWindow = null; });
  gamesWindow.on('closed', () => { gamesWindow = null; });
  scoresWindow.on('closed', () => { scoresWindow = null; });

  [gamesWindow, scoresWindow].forEach((win) => {
    if (!win) return;
    const notifyViewport = () => {
      setTimeout(() => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('viewport-changed');
        }
      }, 50);
    };
    win.on('enter-full-screen', notifyViewport);
    win.on('leave-full-screen', notifyViewport);
    win.on('resize', notifyViewport);
  });

  createMenu();
}

function createMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Nuova Presentazione',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            if (presenterWindow) presenterWindow.webContents.send('new-requested');
          }
        },
        {
          label: 'Apri...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            await handleOpenFile();
          }
        },
        { type: 'separator' },
        {
          label: 'Salva',
          accelerator: 'CmdOrCtrl+S',
          click: () => {
            if (presenterWindow) presenterWindow.webContents.send('save-requested');
          }
        },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Modifica',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Visualizza',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers per il File System
async function handleOpenFile() {
  const { canceled, filePaths } = await dialog.showOpenDialog(presenterWindow, {
    title: 'Apri Presentazione IMPERIO',
    filters: [
      { name: 'IMPERIO Presentation', extensions: ['imp'] },
      { name: 'Tutti i file', extensions: ['*'] }
    ],
    properties: ['openFile']
  });

  if (!canceled && filePaths.length > 0) {
    try {
      const fileContent = fs.readFileSync(filePaths[0], 'utf-8');
      const data = JSON.parse(fileContent);
      if (presenterWindow) presenterWindow.webContents.send('file-opened', data);
    } catch (error) {
      dialog.showErrorBox('Errore', 'Impossibile leggere il file. Formato non valido.');
    }
  }
}

ipcMain.handle('dialog:openFile', handleOpenFile);

ipcMain.handle('dialog:saveFile', async (event, data) => {
  const { canceled, filePath } = await dialog.showSaveDialog(presenterWindow, {
    title: 'Salva Presentazione IMPERIO',
    filters: [
      { name: 'IMPERIO Presentation', extensions: ['imp'] }
    ],
    defaultPath: 'Nuova Presentazione.imp'
  });

  if (!canceled && filePath) {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
      return { success: true, filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
  return { success: false, canceled: true };
});

ipcMain.on('get-local-media-base-url', (event) => {
  event.returnValue = `http://127.0.0.1:${activePort}`;
});

ipcMain.handle('read-setup-file', async () => {
  try {
    const mgr = getEditionsManager();
    const active = mgr.getActiveEdition();
    if (active?.config) {
      return active.config;
    }
  } catch (e) {
    console.error('Errore lettura edizione attiva:', e);
  }

  const devPath = path.join(__dirname, '../src/data/quiz_setup_config.json');
  const prodPath = path.join(app.getPath('userData'), 'quiz_setup_config.json');
  
  if (fs.existsSync(devPath)) {
    try {
      return JSON.parse(fs.readFileSync(devPath, 'utf-8'));
    } catch (e) {
      console.error("Errore lettura dev setup file:", e);
    }
  }
  if (fs.existsSync(prodPath)) {
    try {
      return JSON.parse(fs.readFileSync(prodPath, 'utf-8'));
    } catch (e) {
      console.error("Errore lettura prod setup file:", e);
    }
  }
  return null;
});

ipcMain.handle('write-setup-file', async (event, data) => {
  try {
    const mgr = getEditionsManager();
    const saveRes = mgr.saveActiveEditionConfig(data);
    if (saveRes.locked) {
      return saveRes;
    }
    if (saveRes.success) {
      if (data) {
        latestSetupConfig = data;
        try {
          latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(data);
        } catch {}
      }
      return saveRes;
    }
  } catch (e) {
    console.error('Errore salvataggio edizione attiva:', e);
  }

  // Fallback legacy se non esiste ancora alcuna edizione
  const devDir = path.join(__dirname, '../src/data');
  const devPath = path.join(devDir, 'quiz_setup_config.json');
  const prodPath = path.join(app.getPath('userData'), 'quiz_setup_config.json');
  
  let success = false;
  if (fs.existsSync(devDir)) {
    try {
      fs.writeFileSync(devPath, JSON.stringify(data, null, 2), 'utf-8');
      success = true;
    } catch (e) {
      console.error("Errore scrittura dev setup file:", e);
    }
  }
  try {
    fs.writeFileSync(prodPath, JSON.stringify(data, null, 2), 'utf-8');
    success = true;
  } catch (e) {
    console.error("Errore scrittura prod setup file:", e);
  }
  if (data) {
    latestSetupConfig = data;
    try {
      latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(data);
    } catch {}
  }
  return { success };
});

ipcMain.handle('save-asset-file', async (_event, { fileName, base64, sourcePath, category }) => {
  try {
    const mgr = getEditionsManager();
    const edRes = await mgr.saveAssetToActiveEdition({ fileName, base64, sourcePath, category });
    if (edRes.locked || edRes.success) {
      return edRes;
    }
    if (!edRes.noActiveEdition) {
      return edRes;
    }

    const publicDir = path.join(__dirname, '../public');
    if (!fs.existsSync(publicDir)) {
      return { success: false, error: 'Cartella public non disponibile (build pacchettizzata)' };
    }

    let targetSubdir = '';
    const lowerName = fileName.toLowerCase();
    const isVideo =
      category === 'video' ||
      lowerName.endsWith('.mp4') ||
      lowerName.endsWith('.webm') ||
      lowerName.endsWith('.mov') ||
      lowerName.endsWith('.mkv') ||
      lowerName.endsWith('.m4v');

    if (isVideo) {
      targetSubdir = 'Video';
    } else if (category === 'audio_strumenti' || lowerName.includes('strument')) {
      targetSubdir = 'Audio/strumenti';
    } else if (category === 'audio_soluzione' || lowerName.includes('soluzion')) {
      targetSubdir = 'Audio/soluzioni a conferma';
    } else if (category === 'audio_stacchetto' || lowerName.includes('stacchett')) {
      targetSubdir = 'Audio/stacchetto';
    } else if (
      lowerName.endsWith('.mp3') ||
      lowerName.endsWith('.wav') ||
      lowerName.endsWith('.ogg') ||
      lowerName.endsWith('.m4a')
    ) {
      targetSubdir = 'Audio/strumenti';
    } else if (
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp') ||
      lowerName.endsWith('.gif') ||
      lowerName.endsWith('.svg')
    ) {
      targetSubdir = 'Icone/nessuno_img';
    } else {
      targetSubdir = 'Icone';
    }

    const fullTargetDir = path.join(publicDir, targetSubdir);
    if (!fs.existsSync(fullTargetDir)) {
      fs.mkdirSync(fullTargetDir, { recursive: true });
    }

    const cleanFileName = path.basename(fileName);
    const targetFilePath = path.join(fullTargetDir, cleanFileName);
    const alreadyExisted = fs.existsSync(targetFilePath);

    if (sourcePath && typeof sourcePath === 'string' && fs.existsSync(sourcePath)) {
      const resolvedSrc = path.resolve(sourcePath);
      const resolvedDst = path.resolve(targetFilePath);
      if (resolvedSrc !== resolvedDst) {
        await fs.promises.copyFile(resolvedSrc, resolvedDst);
      }
    } else if (base64 && typeof base64 === 'string') {
      const base64Data = base64.replace(/^data:[^;]+;base64,/, '');
      await fs.promises.writeFile(targetFilePath, Buffer.from(base64Data, 'base64'));
    } else {
      return { success: false, error: 'Nessun file sorgente o contenuto fornito' };
    }

    // Aggiungi cache-buster quando si sostituisce un file esistente o un video,
    // così <video> e la finestra pubblica ricaricano immediatamente il nuovo contenuto.
    const cacheSuffix = isVideo || alreadyExisted ? `?v=${Date.now()}` : '';
    const publicUrl = `/${targetSubdir}/${cleanFileName}${cacheSuffix}`;
    console.log(`[AssetSaver] File salvato in cartella pubblica: ${targetFilePath} -> ${publicUrl}`);
    return { success: true, publicUrl };
  } catch (err) {
    console.error('[AssetSaver] Errore salvataggio asset:', err);
    return { success: false, error: err.message };
  }
});

async function withPrintableHtmlWindow(html, runAction) {
  const tmpHtmlPath = path.join(
    os.tmpdir(),
    `imperio_print_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.html`
  );
  let printWin = null;
  try {
    fs.writeFileSync(tmpHtmlPath, html, 'utf-8');
    printWin = new BrowserWindow({
      show: false,
      width: 1200,
      height: 850,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await printWin.loadFile(tmpHtmlPath);
    return await runAction(printWin);
  } finally {
    if (printWin && !printWin.isDestroyed()) {
      printWin.destroy();
    }
    try {
      if (fs.existsSync(tmpHtmlPath)) {
        fs.unlinkSync(tmpHtmlPath);
      }
    } catch {
      // ignora errori di pulizia file temporaneo
    }
  }
}

ipcMain.handle('save-html-pdf', async (_event, { html, defaultFileName = 'document.pdf', landscape = true, pageSize = 'A4' }) => {
  try {
    const parentWin = presenterWindow && !presenterWindow.isDestroyed() ? presenterWindow : undefined;
    const { canceled, filePath } = await dialog.showSaveDialog(parentWin, {
      title: 'Salva PDF',
      defaultPath: defaultFileName,
      filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
    });

    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }

    const pdfBuffer = await withPrintableHtmlWindow(html, (printWin) =>
      printWin.webContents.printToPDF({
        pageSize: pageSize || 'A4',
        landscape: Boolean(landscape),
        printBackground: true,
        preferCSSPageSize: true,
      })
    );

    fs.writeFileSync(filePath, pdfBuffer);
    return { success: true, filePath };
  } catch (err) {
    console.error('[SaveHtmlPdf] Errore:', err);
    return { success: false, error: err.message };
  }
});

const previewMetaMap = new Map();

ipcMain.handle(
  'open-html-preview',
  async (_event, { html, title = 'Anteprima Stampa', landscape = true, pageSize = 'A4', defaultPdfName = 'document.pdf' }) => {
    const tmpHtmlPath = path.join(
      os.tmpdir(),
      `imperio_preview_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.html`
    );
    try {
      fs.writeFileSync(tmpHtmlPath, html, 'utf-8');
      const previewWin = new BrowserWindow({
        width: 1220,
        height: 860,
        title,
        show: true,
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, 'previewPreload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      const wcId = previewWin.webContents.id;
      previewMetaMap.set(wcId, {
        landscape: Boolean(landscape),
        pageSize: pageSize || 'A4',
        defaultPdfName: defaultPdfName || 'document.pdf',
      });
      previewWin.on('closed', () => {
        previewMetaMap.delete(wcId);
        try {
          if (fs.existsSync(tmpHtmlPath)) {
            fs.unlinkSync(tmpHtmlPath);
          }
        } catch {
          // ignora errori di pulizia file temporaneo
        }
      });
      await previewWin.loadFile(tmpHtmlPath);
      previewWin.focus();
      return { success: true };
    } catch (err) {
      console.error('[OpenHtmlPreview] Errore:', err);
      try {
        if (fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
      } catch {
        // ignora
      }
      return { success: false, error: err.message };
    }
  }
);

ipcMain.handle('preview-print', async (event) => {
  const meta = previewMetaMap.get(event.sender.id) || { landscape: true, pageSize: 'A4' };
  return new Promise((resolve) => {
    event.sender.print(
      {
        silent: false,
        printBackground: true,
        landscape: meta.landscape,
        pageSize: meta.pageSize,
      },
      (success, failureReason) => {
        if (success) {
          resolve({ success: true });
        } else if (failureReason === 'cancelled' || failureReason === 'canceled') {
          resolve({ success: false, canceled: true });
        } else {
          resolve({ success: false, error: failureReason || 'Stampa non completata' });
        }
      }
    );
  });
});

let localServer;
let wss;
const clients = new Set();
let latestSlides = null;
let latestActiveSlideId = '';
let latestActiveSlide = null;
let latestSetupConfig = null;
let latestNadiaSetup = null;
let latestMaxSetup = null;
const latestLocalStorage = {};
let latestLaunchpadState = { playingPadIds: [], masterVolume: 0.9 };
let latestLaunchpadPads = null;

function loadSetupConfigFromDisk() {
  try {
    const mgr = getEditionsManager();
    const active = mgr.getActiveEdition();
    if (active?.config) {
      latestSetupConfig = active.config;
      if (!latestLocalStorage['imperio_quiz_setup_config_v1']) {
        latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(active.config);
      }
      return active.config;
    }
  } catch (e) {
    console.error('Errore lettura edizione attiva per broadcast:', e);
  }

  const devPath = path.join(__dirname, '../src/data/quiz_setup_config.json');
  const prodPath = path.join(app.getPath('userData'), 'quiz_setup_config.json');
  for (const candidate of [devPath, prodPath]) {
    if (fs.existsSync(candidate)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
        latestSetupConfig = parsed;
        if (!latestLocalStorage['imperio_quiz_setup_config_v1']) {
          latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(parsed);
        }
        return parsed;
      } catch (e) {
        console.error('Errore lettura setup iniziale per broadcast:', e);
      }
    }
  }
  return null;
}

function getClientConnectionSummary() {
  const uniqueIpads = new Set();
  const uniqueBroadcasts = new Set();
  const uniqueObsRemotes = new Set();
  for (const client of clients) {
    if (client.readyState === 1) {
      const id = client.deviceId || client._socket?.remoteAddress || 'unknown';
      if (client.clientRole === 'broadcast') {
        uniqueBroadcasts.add(id);
      } else if (client.clientRole === 'obs-remote') {
        uniqueObsRemotes.add(id);
      } else {
        uniqueIpads.add(id);
      }
    }
  }
  return {
    ipadConnected: uniqueIpads.size > 0,
    ipadCount: uniqueIpads.size,
    broadcastConnected: uniqueBroadcasts.size > 0,
    broadcastCount: uniqueBroadcasts.size,
    obsRemoteCount: uniqueObsRemotes.size,
  };
}

function getAllIpAddresses() {
  const interfaces = os.networkInterfaces();
  const validAddresses = [];

  for (const name of Object.keys(interfaces)) {
    const lowerName = name.toLowerCase();
    
    // Escludiamo interfacce virtuali, VPN, ponti e adattatori di servizio
    if (
      lowerName.includes('virtual') ||
      lowerName.includes('vpn') ||
      lowerName.includes('vbox') ||
      lowerName.includes('vmnet') ||
      lowerName.includes('utun') ||
      lowerName.includes('docker') ||
      lowerName.includes('bridge') ||
      lowerName.includes('awdl') ||
      lowerName.includes('p2p') ||
      lowerName.includes('gif') ||
      lowerName.includes('stf') ||
      lowerName.includes('ap0')
    ) {
      continue;
    }

    for (const iface of interfaces[name]) {
      // Filtriamo IPv4 non interni e che non siano link-local (169.254.x.x)
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        validAddresses.push({
          name: name,
          address: iface.address
        });
      }
    }
  }
  return validAddresses;
}

function getLocalIpAddress() {
  const validAddresses = getAllIpAddresses();

  if (validAddresses.length === 0) {
    return 'localhost';
  }

  // Diamo priorità alle interfacce di rete fisiche (en0, en1, en*, wlan*, eth*)
  const priorityPatterns = ['en0', 'en1', 'en', 'wlan', 'wlo', 'eth'];
  for (const pattern of priorityPatterns) {
    const found = validAddresses.find(addr => addr.name.toLowerCase().startsWith(pattern));
    if (found) {
      return found.address;
    }
  }

  // Fallback sul primo IP non interno valido trovato
  return validAddresses[0].address;
}

function startLocalServer() {
  loadSetupConfigFromDisk();
  const expressApp = express();
  
  // Abilita CORS per compatibilità con Safari / iPad / OBS Browser Source / Electron Media
  expressApp.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.header('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });

  // Serve i file multimediali isolati delle Edizioni (IMPERIO/Edizioni/<id>/media/...)
  // con supporto HTTP Range nativo per streaming fluido di video e audio
  const mgrForStatic = getEditionsManager();
  expressApp.use(
    '/editions',
    express.static(mgrForStatic.editionsRootDir, {
      fallthrough: true,
      acceptRanges: true,
      setHeaders: (res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );

  // Endpoint bootstrap JSON per OBS Browser Source / Broadcast HUD
  expressApp.get('/api/broadcast-bootstrap', (_req, res) => {
    if (!latestSetupConfig) {
      loadSetupConfigFromDisk();
    }
    res.json({
      port: activePort,
      slides: latestSlides,
      activeSlideId: latestActiveSlideId,
      activeSlide: latestActiveSlide,
      setupConfig: latestSetupConfig,
      nadiaSetup: latestNadiaSetup || latestSetupConfig?.nadia || null,
      maxSetup: latestMaxSetup || latestSetupConfig?.max || null,
      localStorage: latestLocalStorage,
    });
  });

  // Endpoint REST leggeri per la Mini-Regia OBS Remota (?mode=obs-remote su telefono/iPad/2° PC)
  expressApp.options('/api/obs/:action', (_req, res) => {
    res.sendStatus(204);
  });

  expressApp.get('/api/obs/state', (_req, res) => {
    if (!obsController) {
      return res.json({ connected: false, connecting: false, scenes: [], currentScene: '', recording: false });
    }
    res.json(obsController.getPublicState());
  });

  expressApp.get('/api/obs/screenshot', async (req, res) => {
    if (!obsController) {
      return res.status(503).json({ ok: false, error: 'Controller OBS non inizializzato' });
    }
    try {
      const width = Math.min(1280, Math.max(320, parseInt(String(req.query.w || '768'), 10) || 768));
      const height = Math.min(720, Math.max(180, parseInt(String(req.query.h || '432'), 10) || 432));
      const quality = Math.min(90, Math.max(30, parseInt(String(req.query.q || '62'), 10) || 62));
      const shot = await obsController.getProgramScreenshot({ width, height, quality });
      res.json({ ok: true, ...shot });
    } catch (err) {
      res.status(503).json({ ok: false, error: err.message || 'Anteprima non disponibile' });
    }
  });

  expressApp.post('/api/obs/scene', express.json(), async (req, res) => {
    if (!obsController) {
      return res.status(503).json({ ok: false, error: 'Controller OBS non inizializzato' });
    }
    try {
      const state = await obsController.setScene(req.body?.sceneName);
      res.json({ ok: true, state });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message || 'Errore cambio scena' });
    }
  });

  expressApp.post('/api/obs/record', express.json(), async (req, res) => {
    if (!obsController) {
      return res.status(503).json({ ok: false, error: 'Controller OBS non inizializzato' });
    }
    try {
      const state = await obsController.controlRecord(req.body?.action || 'toggle');
      res.json({ ok: true, state });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message || 'Errore controllo registrazione' });
    }
  });

  const distPath = path.join(__dirname, '../dist');

  // In Development Mode (npm run dev), inoltra le richieste HTTP a Vite su 5173
  if (process.env.NODE_ENV === 'development') {
    expressApp.use((req, res, next) => {
      if (req.headers.upgrade === 'websocket') return next();
      const proxyReq = http.request(
        `http://127.0.0.1:5173${req.url}`,
        { method: req.method, headers: req.headers },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );
      proxyReq.on('error', () => {
        // Fallback a dist se il server di dev non risponde
        next();
      });
      req.pipe(proxyReq, { end: true });
    });
  }
  
  // Serve static dist folder in production
  expressApp.use(express.static(distPath));
  
  // Fallback to index.html for SPA
  expressApp.use((req, res, next) => {
    if (req.headers.upgrade === 'websocket' || req.method !== 'GET') return next();
    if (fs.existsSync(path.join(distPath, 'index.html'))) {
      res.sendFile(path.join(distPath, 'index.html'));
    } else {
      res.send('IMPERIO Local Server (Vite Development Mode active). Load from http://localhost:5173/?mode=ipad');
    }
  });

  localServer = http.createServer(expressApp);
  
  wss = new WebSocketServer({ noServer: true });
  
  localServer.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const parsedUrl = new URL(request.url, `http://${host}`);
      if (parsedUrl.pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          ws.deviceId = parsedUrl.searchParams.get('deviceId') || socket.remoteAddress;
          const rawDevId = String(ws.deviceId || '');
          ws.clientRole =
            parsedUrl.searchParams.get('role') ||
            (rawDevId.startsWith('broadcast_')
              ? 'broadcast'
              : rawDevId.startsWith('obs_remote_')
              ? 'obs-remote'
              : 'ipad');
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch (e) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, request) => {
    const devId = ws.deviceId || request?.socket?.remoteAddress || 'client';
    ws.deviceId = devId;

    // Chiudi eventuali connessioni socket orfane dello stesso dispositivo
    for (const client of clients) {
      if (client !== ws && client.deviceId === devId) {
        try { client.close(); } catch(e){}
        clients.delete(client);
      }
    }

    clients.add(ws);
    broadcastConnectionStatus();
    
    // Send initial state to the newly connected client
    if (!latestSetupConfig) {
      loadSetupConfigFromDisk();
    }
    ws.send(JSON.stringify({
      type: 'init-state',
      data: {
        slides: latestSlides,
        activeSlideId: latestActiveSlideId,
        activeSlide: latestActiveSlide,
        setupConfig: latestSetupConfig,
        nadiaSetup: latestNadiaSetup || latestSetupConfig?.nadia || null,
        maxSetup: latestMaxSetup || latestSetupConfig?.max || null,
        localStorage: latestLocalStorage,
        launchpadState: latestLaunchpadState,
        launchpadPads: latestLaunchpadPads,
        obsState: obsController ? obsController.getPublicState() : null,
      }
    }));
    
    ws.on('message', (message) => {
      try {
        const msg = JSON.parse(message);
        if (msg.type === 'request-state') {
          if (!latestSetupConfig) {
            loadSetupConfigFromDisk();
          }
          ws.send(JSON.stringify({
            type: 'init-state',
            data: {
              slides: latestSlides,
              activeSlideId: latestActiveSlideId,
              activeSlide: latestActiveSlide,
              setupConfig: latestSetupConfig,
              nadiaSetup: latestNadiaSetup || latestSetupConfig?.nadia || null,
              maxSetup: latestMaxSetup || latestSetupConfig?.max || null,
              localStorage: latestLocalStorage,
              launchpadState: latestLaunchpadState,
              launchpadPads: latestLaunchpadPads,
              obsState: obsController ? obsController.getPublicState() : null,
            }
          }));
        } else if (msg.type === 'local-storage-update') {
          const update = msg.data;
          latestLocalStorage[update.key] = update.value;
          
          // Forward state update to all Electron windows
          const ipcState = { localStorageUpdate: update };
          if (presenterWindow && !presenterWindow.webContents.isDestroyed()) {
            presenterWindow.webContents.send('state-update', ipcState);
          }
          if (gamesWindow && !gamesWindow.webContents.isDestroyed()) {
            gamesWindow.webContents.send('state-update', ipcState);
          }
          if (scoresWindow && !scoresWindow.webContents.isDestroyed()) {
            scoresWindow.webContents.send('state-update', ipcState);
          }
          if (broadcastWindow && !broadcastWindow.webContents.isDestroyed()) {
            broadcastWindow.webContents.send('state-update', ipcState);
          }
          
          // Broadcast to all OTHER WebSocket clients
          const wsMessage = JSON.stringify({
            type: 'local-storage-update',
            data: update
          });
          for (const client of clients) {
            if (client !== ws && client.readyState === 1) { // 1 = OPEN
              client.send(wsMessage);
            }
          }
        } else if (msg.type === 'launchpad-command') {
          // Route remote Launchpad playback/volume commands exclusively to Presenter window on PC
          if (presenterWindow && !presenterWindow.webContents.isDestroyed()) {
            presenterWindow.webContents.send('launchpad-command', msg.data);
          }
        } else if (msg.type === 'launchpad-pads-update') {
          if (Array.isArray(msg.data?.pads)) {
            latestLaunchpadPads = msg.data.pads;
            if (presenterWindow && !presenterWindow.webContents.isDestroyed()) {
              presenterWindow.webContents.send('launchpad-pads-from-remote', msg.data.pads);
            }
            const wsMessage = JSON.stringify({
              type: 'launchpad-pads-update',
              data: { pads: msg.data.pads }
            });
            for (const client of clients) {
              if (client !== ws && client.readyState === 1) {
                client.send(wsMessage);
              }
            }
          }
        }
      } catch (err) {
        console.error('Error handling websocket message:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastConnectionStatus();
    });

    ws.on('error', () => {
      clients.delete(ws);
      broadcastConnectionStatus();
    });
  });

  return new Promise((resolveServer) => {
    let settled = false;
    function tryListen() {
      localServer.listen(activePort, '0.0.0.0', () => {
        console.log(`Server locale dell'iPad avviato su http://${getLocalIpAddress()}:${activePort}`);
        if (!settled) {
          settled = true;
          resolveServer(activePort);
        }
      });
    }

    localServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Porta ${activePort} già in uso, provo la porta successiva ${activePort + 1}...`);
        activePort++;
        tryListen();
      } else {
        console.error("Errore del server locale:", err);
        if (!settled) {
          settled = true;
          resolveServer(activePort);
        }
      }
    });

    tryListen();
  });
}

function broadcastConnectionStatus() {
  const status = getClientConnectionSummary();
  if (presenterWindow && !presenterWindow.webContents.isDestroyed()) {
    presenterWindow.webContents.send('ipad-connection-status', status);
  }
}

// IPC Handler for State Synchronization
ipcMain.on('broadcast-state', (event, state) => {
  if (state.slides !== undefined) latestSlides = state.slides;
  if (state.activeSlideId !== undefined) latestActiveSlideId = state.activeSlideId;
  if (state.activeSlide !== undefined) latestActiveSlide = state.activeSlide;
  if (state.setupStateUpdate !== undefined) {
    latestSetupConfig = state.setupStateUpdate;
    try {
      latestLocalStorage['imperio_quiz_setup_config_v1'] = JSON.stringify(state.setupStateUpdate);
    } catch {}
  }
  if (state.nadiaSetup !== undefined) {
    latestNadiaSetup = state.nadiaSetup;
  } else if (state.setupStateUpdate?.nadia) {
    latestNadiaSetup = state.setupStateUpdate.nadia;
  }
  if (state.maxSetup !== undefined) {
    latestMaxSetup = state.maxSetup;
  } else if (state.setupStateUpdate?.max) {
    latestMaxSetup = state.setupStateUpdate.max;
  }
  if (state.localStorageUpdate) {
    const { key, value } = state.localStorageUpdate;
    latestLocalStorage[key] = value;
    if (key === 'imperio_quiz_setup_config_v1' && typeof value === 'string') {
      try {
        latestSetupConfig = JSON.parse(value);
      } catch {}
    }
  }

  // Broadcast state to all windows except the sender
  if (presenterWindow && event.sender !== presenterWindow.webContents && !presenterWindow.webContents.isDestroyed()) {
    presenterWindow.webContents.send('state-update', state);
  }
  if (gamesWindow && event.sender !== gamesWindow.webContents && !gamesWindow.webContents.isDestroyed()) {
    gamesWindow.webContents.send('state-update', state);
  }
  if (scoresWindow && event.sender !== scoresWindow.webContents && !scoresWindow.webContents.isDestroyed()) {
    scoresWindow.webContents.send('state-update', state);
  }
  if (broadcastWindow && event.sender !== broadcastWindow.webContents && !broadcastWindow.webContents.isDestroyed()) {
    broadcastWindow.webContents.send('state-update', state);
  }

  // Forward updates to connected web clients
  const wsMessage = JSON.stringify({
    type: state.localStorageUpdate ? 'local-storage-update' : 'state-update',
    data: state.localStorageUpdate ? state.localStorageUpdate : {
      slides: latestSlides,
      activeSlideId: latestActiveSlideId,
      activeSlide: latestActiveSlide,
      setupStateUpdate: state.setupStateUpdate,
      nadiaSetup: state.nadiaSetup || state.setupStateUpdate?.nadia,
      maxSetup: state.maxSetup || state.setupStateUpdate?.max,
    }
  });

  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(wsMessage);
    }
  }
});

ipcMain.on('launchpad-state', (_event, state) => {
  if (!state) return;
  latestLaunchpadState = state;
  const wsMessage = JSON.stringify({
    type: 'launchpad-state',
    data: state
  });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(wsMessage);
    }
  }
});

ipcMain.on('launchpad-pads', (_event, pads) => {
  if (!Array.isArray(pads)) return;
  latestLaunchpadPads = pads;
  const wsMessage = JSON.stringify({
    type: 'launchpad-pads-update',
    data: { pads }
  });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(wsMessage);
    }
  }
});

ipcMain.handle('get-server-url', () => {
  const ip = getLocalIpAddress();
  return `http://${ip}:${activePort}`;
});

ipcMain.handle('get-all-ip-addresses', () => {
  const addresses = getAllIpAddresses();
  return {
    addresses: addresses,
    defaultIp: getLocalIpAddress(),
    port: activePort
  };
});

ipcMain.handle('get-broadcast-info', () => {
  const ip = getLocalIpAddress();
  const status = getClientConnectionSummary();
  return {
    port: activePort,
    localBaseUrl: `http://localhost:${activePort}`,
    networkBaseUrl: `http://${ip}:${activePort}`,
    hudUrl: `http://localhost:${activePort}/?mode=broadcast-hud`,
    camHudUrl: `http://localhost:${activePort}/?mode=broadcast-hud&scene=cam`,
    fullBroadcastUrl: `http://${ip}:${activePort}/?mode=broadcast`,
    obsRemoteUrl: `http://${ip}:${activePort}/?mode=obs-remote`,
    broadcastConnected: status.broadcastConnected,
    broadcastCount: status.broadcastCount,
    obsRemoteCount: status.obsRemoteCount,
  };
});

ipcMain.handle('obs:get-state', () => {
  if (!obsController) {
    return {
      connected: false,
      connecting: false,
      authError: '',
      lastError: '',
      currentScene: '',
      scenes: [],
      recording: false,
      recordingPaused: false,
      recordingDurationMs: 0,
      config: { enabled: true, host: '127.0.0.1', port: 4455, hasPassword: false },
    };
  }
  return obsController.getPublicState();
});

ipcMain.handle('obs:update-config', (_event, config) => {
  if (!obsController) return { ok: false, error: 'Controller OBS non attivo' };
  const state = obsController.updateConfig(config || {});
  return { ok: true, state };
});

ipcMain.handle('obs:set-scene', async (_event, sceneName) => {
  if (!obsController) return { ok: false, error: 'Controller OBS non attivo' };
  try {
    const state = await obsController.setScene(sceneName);
    return { ok: true, state };
  } catch (err) {
    return { ok: false, error: err.message || 'Errore cambio scena OBS' };
  }
});

ipcMain.handle('obs:control-record', async (_event, action) => {
  if (!obsController) return { ok: false, error: 'Controller OBS non attivo' };
  try {
    const state = await obsController.controlRecord(action || 'toggle');
    return { ok: true, state };
  } catch (err) {
    return { ok: false, error: err.message || 'Errore controllo registrazione OBS' };
  }
});

ipcMain.handle('obs:get-screenshot', async (_event, options = {}) => {
  if (!obsController) return { ok: false, error: 'Controller OBS non attivo' };
  try {
    const shot = await obsController.getProgramScreenshot(options);
    return { ok: true, ...shot };
  } catch (err) {
    return { ok: false, error: err.message || 'Anteprima OBS non disponibile' };
  }
});

ipcMain.handle('open-broadcast-preview', async (_event, options = {}) => {
  const mode = options.mode === 'broadcast-hud' ? 'broadcast-hud' : 'broadcast';
  const scene = options.scene === 'cam' ? 'cam' : 'quiz';
  const query = { mode, preview: '1', ...(scene === 'cam' ? { scene: 'cam' } : {}) };
  const queryString = new URLSearchParams(query).toString();
  const isDev = process.env.NODE_ENV === 'development';

  if (broadcastWindow && !broadcastWindow.isDestroyed()) {
    if (isDev) {
      await broadcastWindow.loadURL(`http://localhost:5173/?${queryString}`);
    } else {
      await broadcastWindow.loadFile(path.join(__dirname, '../dist/index.html'), { query });
    }
    broadcastWindow.focus();
    return { success: true };
  }

  broadcastWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    fullscreenable: true,
    backgroundColor: '#09090b',
    title: 'IMPERIO - Anteprima Broadcast OBS',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  broadcastWindow.webContents.setAudioMuted(true);
  broadcastWindow.webContents.on('did-finish-load', () => {
    if (!broadcastWindow || broadcastWindow.isDestroyed()) return;
    broadcastWindow.webContents.setAudioMuted(true);
    broadcastWindow.webContents.send('state-update', {
      slides: latestSlides,
      activeSlideId: latestActiveSlideId,
      activeSlide: latestActiveSlide,
      setupStateUpdate: latestSetupConfig,
      nadiaSetup: latestNadiaSetup || latestSetupConfig?.nadia || null,
      maxSetup: latestMaxSetup || latestSetupConfig?.max || null,
    });
  });

  broadcastWindow.on('closed', () => {
    broadcastWindow = null;
  });

  const notifyViewport = () => {
    setTimeout(() => {
      if (broadcastWindow && !broadcastWindow.isDestroyed()) {
        broadcastWindow.webContents.send('viewport-changed');
      }
    }, 50);
  };
  broadcastWindow.on('enter-full-screen', notifyViewport);
  broadcastWindow.on('leave-full-screen', notifyViewport);
  broadcastWindow.on('resize', notifyViewport);

  if (isDev) {
    await broadcastWindow.loadURL(`http://localhost:5173/?${queryString}`);
  } else {
    await broadcastWindow.loadFile(path.join(__dirname, '../dist/index.html'), { query });
  }

  return { success: true };
});

const FIXED_BUZZER_IP = '192.168.1.142';

async function findBuzzerIp(_preferredIp) {
  // IP fisso per la pulsantiera ESP32: ws://192.168.1.142:81
  // Rimossa la scansione dinamica della sottorete (.1 - .254) per velocizzare l'avvio
  return FIXED_BUZZER_IP;
}

ipcMain.handle('find-buzzer-ip', async (_event, _currentIp) => {
  return await findBuzzerIp();
});

ipcMain.handle('check-esp32-status', async (_event, ip) => {
  const targetIp = ip || FIXED_BUZZER_IP;
  return new Promise((resolve) => {
    const req = http.get(`http://${targetIp}/status`, { timeout: 2000 }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(true);
        } else {
          resolve(false);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
  });
});

ipcMain.handle('esp32-leggi', async (_event, ip) => {
  const targetIp = ip || FIXED_BUZZER_IP;
  return new Promise((resolve) => {
    const req = http.get(`http://${targetIp}/leggi`, { timeout: 400 }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(data.trim().toLowerCase());
        } else {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => {
      resolve(null);
    });
  });
});

ipcMain.handle('esp32-sblocca', async (_event, ip) => {
  const targetIp = ip || FIXED_BUZZER_IP;
  return new Promise((resolve) => {
    const req = http.get(`http://${targetIp}/sblocca`, { timeout: 1500 }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve(res.statusCode === 200);
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
  });
});

// ─── IPC Handlers: Gestione Edizioni / Preset ────────────────────────────────
ipcMain.handle('editions:list', async () => {
  try {
    return { success: true, ...getEditionsManager().listEditions() };
  } catch (err) {
    return { success: false, error: err.message, rootDir: resolveEditionsRootDir(), activeEditionId: null, editions: [] };
  }
});

ipcMain.handle('editions:get-active', async () => {
  try {
    return { success: true, ...getEditionsManager().getActiveEdition() };
  } catch (err) {
    return { success: false, error: err.message, edition: null, config: null };
  }
});

ipcMain.handle('editions:activate', async (_event, editionId) => {
  try {
    const res = getEditionsManager().activateEdition(editionId);
    if (res.success && res.config) {
      broadcastSetupToAllClients(res.config);
    }
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:create', async (_event, payload) => {
  try {
    const res = getEditionsManager().createEdition(payload || {});
    if (res.success && res.config && payload?.activate !== false) {
      broadcastSetupToAllClients(res.config);
    }
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:duplicate', async (_event, payload) => {
  try {
    const { sourceId, ...rest } = payload || {};
    const res = getEditionsManager().duplicateEdition(sourceId, rest);
    if (res.success && res.config && rest.activate !== false) {
      broadcastSetupToAllClients(res.config);
    }
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:update-meta', async (_event, { editionId, updates }) => {
  try {
    return getEditionsManager().updateEditionMeta(editionId, updates);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:delete', async (_event, editionId) => {
  try {
    const res = getEditionsManager().deleteEdition(editionId);
    if (res.success && res.switchedConfig) {
      broadcastSetupToAllClients(res.switchedConfig);
    }
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:prune-media', async (_event, editionId) => {
  try {
    return getEditionsManager().pruneEditionMedia(editionId);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:export-package', async (_event, editionId) => {
  try {
    const mgr = getEditionsManager();
    const { editions } = mgr.listEditions();
    const found = editions.find((e) => e.id === editionId);
    const defaultName = `${(found?.name || editionId || 'Edizione').replace(/[\\/:*?"<>|]+/g, ' ').trim()}.imperio`;
    const parentWin = presenterWindow && !presenterWindow.isDestroyed() ? presenterWindow : undefined;
    const { canceled, filePath } = await dialog.showSaveDialog(parentWin, {
      title: 'Esporta Pacchetto Edizione IMPERIO',
      defaultPath: defaultName,
      filters: [{ name: 'Pacchetto Edizione IMPERIO', extensions: ['imperio', 'zip'] }],
    });
    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }
    return await mgr.exportEditionPackage(editionId, filePath);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:import-package', async () => {
  try {
    const parentWin = presenterWindow && !presenterWindow.isDestroyed() ? presenterWindow : undefined;
    const { canceled, filePaths } = await dialog.showOpenDialog(parentWin, {
      title: 'Importa Pacchetto Edizione IMPERIO',
      filters: [
        { name: 'Pacchetto Edizione IMPERIO', extensions: ['imperio', 'zip'] },
        { name: 'Tutti i file', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (canceled || !filePaths || filePaths.length === 0) {
      return { success: false, canceled: true };
    }
    return await getEditionsManager().importEditionPackage(filePaths[0]);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('editions:open-folder', async (_event, editionId) => {
  try {
    const mgr = getEditionsManager();
    const target = editionId ? mgr.getEditionDir(editionId) : mgr.editionsRootDir;
    const errMsg = await shell.openPath(target);
    return errMsg ? { success: false, error: errMsg } : { success: true, path: target };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

app.whenReady().then(async () => {
  // Migra automaticamente IMPERIO VIII come primo preset archiviato se Edizioni/ è vuoto
  try {
    getEditionsManager().migrateLegacyIfNeeded();
  } catch (err) {
    console.error('[Editions] Errore migrazione iniziale:', err);
  }
  // Configura i permessi per la Web Serial API sulla sessione di default
  session.defaultSession.on('select-serial-port', (event, portList, webContents, callback) => {
    event.preventDefault();
    if (portList && portList.length > 0) {
      // Cerca una porta ESP32/serial tipica o ripiega sulla prima
      const espPort = portList.find(device => 
        device.portName.includes('usbserial') || 
        device.portName.includes('usbmodem') || 
        device.portName.includes('ttyUSB') || 
        device.portName.includes('COM')
      ) || portList[0];
      console.log(`Porta seriale auto-selezionata in Electron: ${espPort.portName} (${espPort.portId})`);
      callback(espPort.portId);
    } else {
      callback(''); // Nessuna porta trovata
    }
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (permission === 'serial') {
      return true;
    }
    return false;
  });

  session.defaultSession.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'serial') {
      return true;
    }
    return false;
  });

  obsController = new ObsController({
    configPath: path.join(app.getPath('userData'), 'obs_ws_config.json'),
    onStateChange: (obsState) => {
      if (presenterWindow && !presenterWindow.webContents.isDestroyed()) {
        presenterWindow.webContents.send('obs-state-update', obsState);
      }
      const wsPayload = JSON.stringify({
        type: 'obs-state-update',
        data: obsState,
      });
      for (const client of clients) {
        if (client.readyState === 1 && client.clientRole === 'obs-remote') {
          client.send(wsPayload);
        }
      }
    },
  });
  obsController.start();

  await startLocalServer();
  createWindows();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindows();
    }
  });
});

app.on('before-quit', () => {
  if (obsController) {
    obsController.stop();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
