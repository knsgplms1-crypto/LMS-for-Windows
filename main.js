'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const LMS_URL = 'https://lms.knsgplms1.workers.dev';
const LMS_ORIGIN = 'https://lms.knsgplms1.workers.dev';
const APP_NAME = 'LMS';
const APP_USER_MODEL_ID = 'com.knsgp.lms.desktop';
const ALLOW_DEBUG = process.env.LMS_DEBUG === '1';

const PRELOAD_PATH = path.join(__dirname, 'preload.js');
const LOADING_HTML_PATH = path.join(__dirname, 'loading.html');
const OFFLINE_HTML_PATH = path.join(__dirname, 'offline.html');
const LOADING_FILE_URL = pathToFileURL(LOADING_HTML_PATH).href;
const OFFLINE_FILE_URL = pathToFileURL(OFFLINE_HTML_PATH).href;
const ICON_PATH = path.join(
  __dirname,
  'assets',
  process.platform === 'win32' ? 'icon.ico' : 'icon.png'
);

// Ensure single instance so portable cache/session files in userData are never corrupted.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

let mainWindow = null;
let loadingWindow = null;
let saveStateTimer = null;
let showingOfflineScreen = false;
let isInitialStartup = true;
let downloadSequence = 0;

const activeDownloads = new Map();

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function getDefaultState() {
  return {
    bounds: {
      width: 1280,
      height: 800,
    },
    isMaximized: true,
    lastDownloadDir: app.getPath('downloads'),
  };
}

function isBoundsVisibleOnAnyDisplay(bounds) {
  if (
    !bounds ||
    typeof bounds.x !== 'number' ||
    typeof bounds.y !== 'number' ||
    typeof bounds.width !== 'number' ||
    typeof bounds.height !== 'number' ||
    bounds.width < 320 ||
    bounds.height < 240
  ) {
    return false;
  }

  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const area = display.workArea;
    const overlapX = Math.max(
      0,
      Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x)
    );
    const overlapY = Math.max(
      0,
      Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y)
    );
    return overlapX >= 100 && overlapY >= 100;
  });
}

function loadAppState() {
  const defaults = getDefaultState();
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    const state = {
      bounds: isBoundsVisibleOnAnyDisplay(parsed.bounds) ? parsed.bounds : defaults.bounds,
      isMaximized: typeof parsed.isMaximized === 'boolean' ? parsed.isMaximized : true,
      lastDownloadDir:
        typeof parsed.lastDownloadDir === 'string' && fs.existsSync(parsed.lastDownloadDir)
          ? parsed.lastDownloadDir
          : defaults.lastDownloadDir,
    };
    return state;
  } catch {
    return defaults;
  }
}

let appState = getDefaultState();

function persistAppState() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getStateFilePath(), JSON.stringify(appState, null, 2), 'utf8');
  } catch {
    // Ignore persistence errors on restricted filesystems.
  }
}

function scheduleSaveWindowState() {
  if (saveStateTimer) {
    clearTimeout(saveStateTimer);
  }
  saveStateTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    const maximized = mainWindow.isMaximized();
    appState.isMaximized = maximized;
    if (!maximized && !mainWindow.isMinimized() && !mainWindow.isFullScreen()) {
      appState.bounds = mainWindow.getBounds();
    }
    persistAppState();
  }, 250);
}

function isTrustedAuthHost(hostname) {
  if (!hostname) {
    return false;
  }
  const host = hostname.toLowerCase();
  return (
    host === 'accounts.google.com' ||
    host === 'apis.google.com' ||
    host === 'appleid.apple.com' ||
    host === 'login.microsoftonline.com' ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.web.app')
  );
}

function isAllowedInAppUrl(targetUrl) {
  if (!targetUrl || typeof targetUrl !== 'string') {
    return false;
  }
  if (
    targetUrl === 'about:blank' ||
    targetUrl.startsWith('blob:') ||
    targetUrl.startsWith('data:')
  ) {
    return true;
  }
  try {
    const parsed = new URL(targetUrl);
    if (parsed.origin === LMS_ORIGIN) {
      return true;
    }
    if (parsed.protocol === 'https:' && isTrustedAuthHost(parsed.hostname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isLocalAppPage(targetUrl) {
  return (
    typeof targetUrl === 'string' &&
    (targetUrl.startsWith(LOADING_FILE_URL) || targetUrl.startsWith(OFFLINE_FILE_URL))
  );
}

function isSafeExternalUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

function openExternalSafely(targetUrl) {
  if (!isSafeExternalUrl(targetUrl)) {
    return;
  }
  shell.openExternal(targetUrl).catch(() => {
    // Ignore OS shell errors if no default handler is configured.
  });
}

function sanitizeFilename(rawName) {
  const base = path.basename(String(rawName || 'download').trim());
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+$/, '');
  return cleaned || 'download';
}

function buildFileFilters(filename) {
  const ext = path.extname(filename).replace('.', '').toLowerCase();
  const filters = [];

  if (ext === 'xlsx' || ext === 'xls') {
    filters.push({ name: 'Excel Files', extensions: ['xlsx', 'xls'] });
  } else if (ext === 'pdf') {
    filters.push({ name: 'PDF Document', extensions: ['pdf'] });
  } else if (ext === 'csv') {
    filters.push({ name: 'CSV File', extensions: ['csv'] });
  } else if (ext === 'doc' || ext === 'docx') {
    filters.push({ name: 'Word Document', extensions: ['docx', 'doc'] });
  } else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
    filters.push({ name: 'Image Files', extensions: ['png', 'jpg', 'jpeg'] });
  } else if (ext === 'zip') {
    filters.push({ name: 'ZIP Archive', extensions: ['zip'] });
  } else if (ext) {
    filters.push({ name: `${ext.toUpperCase()} File`, extensions: [ext] });
  }

  filters.push({ name: 'All Files', extensions: ['*'] });
  return filters;
}

function updateTaskbarProgress() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  if (activeDownloads.size === 0) {
    if (mainWindow.webContents.isLoading()) {
      mainWindow.setProgressBar(2);
    } else {
      mainWindow.setProgressBar(-1);
    }
    return;
  }

  let received = 0;
  let total = 0;
  let hasUnknownTotal = false;

  for (const entry of activeDownloads.values()) {
    received += entry.receivedBytes;
    if (entry.totalBytes > 0) {
      total += entry.totalBytes;
    } else {
      hasUnknownTotal = true;
    }
  }

  if (hasUnknownTotal || total <= 0) {
    mainWindow.setProgressBar(2);
  } else {
    mainWindow.setProgressBar(Math.max(0, Math.min(1, received / total)));
  }
}

function createLoadingWindow() {
  if (loadingWindow && !loadingWindow.isDestroyed()) {
    return;
  }

  loadingWindow = new BrowserWindow({
    width: 420,
    height: 250,
    frame: false,
    resizable: false,
    movable: true,
    center: true,
    show: false,
    alwaysOnTop: false,
    skipTaskbar: false,
    title: APP_NAME,
    icon: ICON_PATH,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: false,
    },
  });

  loadingWindow.setMenuBarVisibility(false);
  loadingWindow.loadFile(LOADING_HTML_PATH);
  loadingWindow.once('ready-to-show', () => {
    if (loadingWindow && !loadingWindow.isDestroyed()) {
      loadingWindow.show();
    }
  });
  loadingWindow.on('closed', () => {
    loadingWindow = null;
  });
}

function closeLoadingWindow() {
  if (loadingWindow && !loadingWindow.isDestroyed()) {
    loadingWindow.close();
  }
  loadingWindow = null;
}

function revealMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (!mainWindow.isVisible()) {
    if (appState.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
  }
  closeLoadingWindow();
  isInitialStartup = false;
}

function showOfflineErrorScreen(errorCode, errorDescription, failedUrl) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  showingOfflineScreen = true;
  mainWindow.setProgressBar(-1);
  mainWindow.loadFile(OFFLINE_HTML_PATH, {
    query: {
      code: String(errorCode || ''),
      desc: String(errorDescription || 'Unable to reach the LMS server.'),
      url: String(failedUrl || LMS_URL),
    },
  });
  revealMainWindow();
}

function attachWebContentsSecurityAndShortcuts(win, contents) {
  // Keep application window title consistently "LMS" as required.
  contents.on('page-title-updated', (event) => {
    event.preventDefault();
    if (!win.isDestroyed()) {
      win.setTitle(APP_NAME);
    }
  });

  // Handle keyboard shortcuts cleanly without exposing browser toolbars or DevTools.
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') {
      return;
    }

    const key = (input.key || '').toLowerCase();

    // Block DevTools shortcuts for ordinary users.
    if (!ALLOW_DEBUG) {
      const isDevToolsShortcut =
        input.key === 'F12' ||
        (input.control && input.shift && (key === 'i' || key === 'j' || key === 'c'));
      if (isDevToolsShortcut) {
        event.preventDefault();
        return;
      }
    }

    // Back: Alt + Left Arrow
    if (input.alt && !input.control && !input.shift && input.key === 'ArrowLeft') {
      event.preventDefault();
      if (contents.canGoBack()) {
        contents.goBack();
      }
      return;
    }

    // Forward: Alt + Right Arrow
    if (input.alt && !input.control && !input.shift && input.key === 'ArrowRight') {
      event.preventDefault();
      if (contents.canGoForward()) {
        contents.goForward();
      }
      return;
    }

    // Reload: Ctrl + R or F5
    if (
      (input.control && !input.alt && !input.shift && key === 'r') ||
      (!input.control && !input.alt && !input.shift && input.key === 'F5')
    ) {
      event.preventDefault();
      if (showingOfflineScreen && win === mainWindow) {
        contents.loadURL(LMS_URL);
      } else {
        contents.reload();
      }
      return;
    }

    // Fullscreen: F11
    if (!input.control && !input.alt && !input.shift && input.key === 'F11') {
      event.preventDefault();
      if (!win.isDestroyed()) {
        win.setFullScreen(!win.isFullScreen());
      }
      return;
    }

    // Native Print: Ctrl + P
    if (input.control && !input.alt && !input.shift && key === 'p') {
      event.preventDefault();
      contents.print({ silent: false, printBackground: true }, () => {
        // Print dialog handled natively by Windows.
      });
      return;
    }

    // Zoom controls: Ctrl + (+/=), Ctrl + -, Ctrl + 0
    if (input.control && !input.alt && (input.key === '=' || input.key === '+')) {
      event.preventDefault();
      const current = contents.getZoomLevel();
      contents.setZoomLevel(Math.min(3, current + 0.5));
      return;
    }

    if (input.control && !input.alt && input.key === '-') {
      event.preventDefault();
      const current = contents.getZoomLevel();
      contents.setZoomLevel(Math.max(-3, current - 0.5));
      return;
    }

    if (input.control && !input.alt && input.key === '0') {
      event.preventDefault();
      contents.setZoomLevel(0);
    }
  });

  // Minimal desktop right-click menu (Clipboard, Navigation, Print; no Inspect Element).
  contents.on('context-menu', (_event, params) => {
    const template = [];

    if (params.isEditable) {
      template.push(
        { label: 'Cut', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Copy', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Paste', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'Select All', role: 'selectAll', enabled: params.editFlags.canSelectAll }
      );
    } else if (params.selectionText && params.selectionText.trim().length > 0) {
      template.push({ label: 'Copy', role: 'copy' });
    }

    if (template.length > 0) {
      template.push({ type: 'separator' });
    }

    template.push(
      {
        label: 'Back',
        enabled: contents.canGoBack(),
        click: () => contents.goBack(),
      },
      {
        label: 'Forward',
        enabled: contents.canGoForward(),
        click: () => contents.goForward(),
      },
      {
        label: 'Reload',
        click: () => {
          if (showingOfflineScreen && win === mainWindow) {
            contents.loadURL(LMS_URL);
          } else {
            contents.reload();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Print...',
        click: () => {
          contents.print({ silent: false, printBackground: true }, () => {});
        },
      }
    );

    const contextMenu = Menu.buildFromTemplate(template);
    contextMenu.popup({ window: win });
  });

  // Control window.open popups: keep LMS & auth popups in-app, route external links to default browser.
  contents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isAllowedInAppUrl(targetUrl)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          title: APP_NAME,
          icon: ICON_PATH,
          width: 1024,
          height: 768,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            preload: PRELOAD_PATH,
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            devTools: ALLOW_DEBUG,
          },
        },
      };
    }

    openExternalSafely(targetUrl);
    return { action: 'deny' };
  });

  contents.on('did-create-window', (childWin) => {
    childWin.setMenuBarVisibility(false);
    childWin.setTitle(APP_NAME);
    attachWebContentsSecurityAndShortcuts(childWin, childWin.webContents);
  });

  // Keep LMS & auth flows inside app; open external URLs in default Windows browser; block stray file:// drops.
  contents.on('will-navigate', (event, targetUrl) => {
    if (isLocalAppPage(targetUrl)) {
      return;
    }

    if (targetUrl.startsWith('file://')) {
      event.preventDefault();
      return;
    }

    if (!isAllowedInAppUrl(targetUrl)) {
      event.preventDefault();
      openExternalSafely(targetUrl);
    }
  });
}

function setupSessionHandlers() {
  const defaultSession = session.defaultSession;

  // Restrict browser permissions to safe capabilities on the LMS origin only.
  defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const requestingUrl = webContents.getURL();
    let originAllowed = false;
    try {
      originAllowed = new URL(requestingUrl).origin === LMS_ORIGIN;
    } catch {
      originAllowed = false;
    }

    const allowedPermissions = new Set([
      'clipboard-read',
      'clipboard-sanitized-write',
      'fullscreen',
      'notifications',
    ]);

    callback(originAllowed && allowedPermissions.has(permission));
  });

  // Complete native Windows Save As download handling (supports Excel, PDF, CSV, Word, Images, ZIP, blobs).
  defaultSession.on('will-download', (_event, item, webContents) => {
    const rawWin = BrowserWindow.fromWebContents(webContents);
    const parentWin =
      rawWin && !rawWin.isDestroyed() && rawWin.isVisible() ? rawWin : mainWindow;
    const filename = sanitizeFilename(item.getFilename());
    const baseDir =
      appState.lastDownloadDir && fs.existsSync(appState.lastDownloadDir)
        ? appState.lastDownloadDir
        : app.getPath('downloads');
    const defaultPath = path.join(baseDir, filename);

    let savePath;
    try {
      savePath = dialog.showSaveDialogSync(parentWin, {
        title: 'Save File',
        defaultPath,
        filters: buildFileFilters(filename),
      });
    } catch {
      savePath = undefined;
    }

    if (!savePath) {
      item.cancel();
      return;
    }

    appState.lastDownloadDir = path.dirname(savePath);
    persistAppState();

    item.setSavePath(savePath);

    downloadSequence += 1;
    const downloadId = downloadSequence;
    activeDownloads.set(downloadId, {
      filename,
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
    });
    updateTaskbarProgress();

    item.on('updated', (_updateEvent, state) => {
      const entry = activeDownloads.get(downloadId);
      if (!entry) {
        return;
      }
      entry.receivedBytes = item.getReceivedBytes();
      entry.totalBytes = item.getTotalBytes();
      if (state === 'interrupted') {
        entry.totalBytes = 0;
      }
      updateTaskbarProgress();
    });

    item.once('done', (_doneEvent, state) => {
      activeDownloads.delete(downloadId);
      updateTaskbarProgress();

      if (state === 'completed' || state === 'cancelled') {
        return;
      }

      const targetWin =
        parentWin && !parentWin.isDestroyed() ? parentWin : mainWindow;
      const downloadUrl = item.getURL();
      const canRetry =
        typeof downloadUrl === 'string' &&
        (downloadUrl.startsWith('https://') || downloadUrl.startsWith('http://'));

      const buttons = canRetry ? ['Retry Download', 'Close'] : ['Close'];
      dialog
        .showMessageBox(targetWin, {
          type: 'error',
          title: 'Download Failed',
          message: `Could not download "${filename}".`,
          detail: `Download stopped with status: ${state}. Please check your internet connection and write permissions for the selected folder.`,
          buttons,
          defaultId: 0,
          cancelId: buttons.length - 1,
        })
        .then((result) => {
          if (canRetry && result.response === 0 && webContents && !webContents.isDestroyed()) {
            webContents.downloadURL(downloadUrl);
          }
        })
        .catch(() => {});
    });
  });
}

function createMainWindow() {
  appState = loadAppState();

  const windowOptions = {
    title: APP_NAME,
    icon: ICON_PATH,
    width: appState.bounds.width,
    height: appState.bounds.height,
    minWidth: 800,
    minHeight: 600,
    show: false,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    minimizable: true,
    maximizable: true,
    closable: true,
    resizable: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      devTools: ALLOW_DEBUG,
      spellcheck: true,
    },
  };

  if (typeof appState.bounds.x === 'number' && typeof appState.bounds.y === 'number') {
    windowOptions.x = appState.bounds.x;
    windowOptions.y = appState.bounds.y;
  }

  mainWindow = new BrowserWindow(windowOptions);
  mainWindow.setMenuBarVisibility(false);

  attachWebContentsSecurityAndShortcuts(mainWindow, mainWindow.webContents);

  mainWindow.on('resize', scheduleSaveWindowState);
  mainWindow.on('move', scheduleSaveWindowState);
  mainWindow.on('maximize', scheduleSaveWindowState);
  mainWindow.on('unmaximize', scheduleSaveWindowState);
  mainWindow.on('close', () => {
    if (saveStateTimer) {
      clearTimeout(saveStateTimer);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      const maximized = mainWindow.isMaximized();
      appState.isMaximized = maximized;
      if (!maximized && !mainWindow.isMinimized() && !mainWindow.isFullScreen()) {
        appState.bounds = mainWindow.getBounds();
      }
      persistAppState();
    }
  });

  mainWindow.on('closed', () => {
    closeLoadingWindow();
    mainWindow = null;
  });

  mainWindow.webContents.on('did-start-loading', () => {
    updateTaskbarProgress();
  });

  mainWindow.webContents.on('did-stop-loading', () => {
    updateTaskbarProgress();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    const currentUrl = mainWindow.webContents.getURL();
    if (!isLocalAppPage(currentUrl)) {
      if (showingOfflineScreen) {
        showingOfflineScreen = false;
        mainWindow.webContents.clearHistory();
      }
      revealMainWindow();
    }
    updateTaskbarProgress();
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) {
        return;
      }
      if (isLocalAppPage(validatedURL)) {
        revealMainWindow();
        return;
      }
      showOfflineErrorScreen(errorCode, errorDescription, validatedURL);
    }
  );

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') {
      return;
    }
    showOfflineErrorScreen(
      'RENDERER_CRASHED',
      `The page process stopped unexpectedly (${details.reason}). Click Reload LMS to recover.`,
      LMS_URL
    );
  });

  createLoadingWindow();
  mainWindow.loadURL(LMS_URL);

  // Fallback reveal in case network hangs longer than expected during initial startup.
  setTimeout(() => {
    if (isInitialStartup && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      revealMainWindow();
    }
  }, 12000);
}

ipcMain.handle('lms:retry-connection', (event) => {
  const senderUrl = event.senderFrame ? event.senderFrame.url : '';
  if (!senderUrl.startsWith(OFFLINE_FILE_URL)) {
    return { ok: false, error: 'Unauthorized caller' };
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(LMS_URL);
    return { ok: true };
  }
  return { ok: false, error: 'Window unavailable' };
});

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setupSessionHandlers();
  createMainWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
