'use strict';

const path = require('path');
const { execFileSync } = require('child_process');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  nativeImage,
  screen,
} = require('electron');
const store = require('./src/native/store');

const WIN_WIDTH = 520;
const WIN_HEIGHT = 250;
const TOP_OFFSET = 8;
const EDGE_OFFSET = 12;
const SNAP_THRESHOLD = 48;

const METRICS_INTERVAL_MS = 2000;
const MEDIA_INTERVAL_MS = 2500;
const FULLSCREEN_INTERVAL_MS = 1800;
const SCHEDULER_CHECK_MS = 15000;
const STALE_OVERDUE_MS = 5 * 60 * 1000;

const TASKBAR_MODES = ['default', 'clear', 'blur', 'acrylic'];
const THEMES = ['dark', 'light', 'sakura', 'neon', 'matcha', 'solar'];

let mainWindow = null;
let tray = null;
let metricsTimer = null;
let mediaTimer = null;
let fullscreenTimer = null;
let schedulerTimer = null;

let currentTaskbarMode = 'default';
let taskbarChanged = false;
let currentTheme = 'dark';
let isExpanded = false;
let isQuitting = false;
let taskbarRestored = false;

let hiddenByFullscreen = false;
let userHidden = false;
let fullscreenPollInFlight = false;
const notifiedDueIds = new Set();

// --- Safe dynamic native module loaders ---

function safeRequire(relPath) {
  try {
    return require(path.join(__dirname, relPath));
  } catch (_err) {
    return null;
  }
}

function defaultMetrics() {
  return {
    cpu: 0,
    ram: 0,
    pingMs: null,
    battery: {
      percent: 100,
      charging: true,
      wattage: null,
      timeLeft: null,
      hasBattery: false,
    },
    timestamp: Date.now(),
  };
}

function defaultMedia() {
  return {
    available: false,
    title: '',
    artist: '',
    isPlaying: false,
    app: '',
    thumbnail: null,
  };
}

async function fetchMetrics() {
  const mod = safeRequire('./src/native/metrics');
  if (!mod || typeof mod.getMetrics !== 'function') {
    return defaultMetrics();
  }
  try {
    const appearance = store.getAppearance();
    const data = await mod.getMetrics({ pingEnabled: Boolean(appearance && appearance.pingEnabled) });
    return data && typeof data === 'object' ? data : defaultMetrics();
  } catch (_err) {
    return defaultMetrics();
  }
}

async function fetchMedia() {
  const mod = safeRequire('./src/native/media');
  if (!mod || typeof mod.getMedia !== 'function') {
    return defaultMedia();
  }
  try {
    const data = await mod.getMedia();
    return data && typeof data === 'object' ? data : defaultMedia();
  } catch (_err) {
    return defaultMedia();
  }
}

async function runMediaControl(action) {
  const mod = safeRequire('./src/native/media');
  if (!mod || typeof mod.mediaControl !== 'function') {
    return false;
  }
  try {
    return await mod.mediaControl(action);
  } catch (_err) {
    return false;
  }
}

async function checkFullscreenActive() {
  const mod = safeRequire('./src/native/fullscreen');
  if (!mod || typeof mod.isFullscreenActive !== 'function') {
    return false;
  }
  try {
    return Boolean(await mod.isFullscreenActive());
  } catch (_err) {
    return false;
  }
}

async function applyTaskbarMode(mode) {
  const normalized = TASKBAR_MODES.includes(mode) ? mode : 'default';
  const mod = safeRequire('./src/native/taskbar');
  if (mod && typeof mod.setTaskbarMode === 'function') {
    try {
      await mod.setTaskbarMode(normalized);
    } catch (_err) {
      // Keep UI responsive even if Win32 call fails
    }
  }
  currentTaskbarMode = normalized;
  if (normalized !== 'default') {
    taskbarChanged = true;
  }
  sendToRenderer('taskbar:mode-changed', currentTaskbarMode);
  rebuildTrayMenu();
  return currentTaskbarMode;
}

function shutdownWinHelper() {
  const mod = safeRequire('./src/native/win-helper');
  if (mod && typeof mod.shutdown === 'function') {
    try {
      mod.shutdown();
    } catch (_err) {
      // Best-effort cleanup on exit
    }
  }
}

function restoreTaskbarSync() {
  if (!taskbarChanged || taskbarRestored) return;
  taskbarRestored = true;
  if (process.platform !== 'win32') return;
  const scriptPath = path.join(__dirname, 'src', 'native', 'taskbar.ps1').replace('app.asar', 'app.asar.unpacked');
  try {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-Mode',
        'default',
      ],
      { windowsHide: true, timeout: 2500, stdio: 'ignore' }
    );
  } catch (_err) {
    // Best-effort synchronous restore on exit
  }
}

// --- Programmatic Tray Icon (32x32 RGBA rounded half-glass pill) ---

function createTrayIcon() {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const cx = x < 10 ? 10 : x > 21 ? 21 : x;
      const cy = 15.5;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const outerR = 8.2;
      const innerR = 6.9;

      if (dist > outerR) {
        buf[idx + 3] = 0;
        continue;
      }

      const alphaFactor = dist > outerR - 1 ? Math.max(0, outerR - dist) : 1;

      if (dist > innerR) {
        buf[idx] = 220;
        buf[idx + 1] = 235;
        buf[idx + 2] = 255;
        buf[idx + 3] = Math.round(210 * alphaFactor);
      } else if (x < 16) {
        const sheen = Math.max(0, 1 - (y - 8) / 16);
        buf[idx] = Math.round(70 + 85 * sheen);
        buf[idx + 1] = Math.round(165 + 70 * sheen);
        buf[idx + 2] = Math.round(225 + 25 * sheen);
        buf[idx + 3] = Math.round(235 * alphaFactor);
      } else {
        buf[idx] = 18;
        buf[idx + 1] = 22;
        buf[idx + 2] = 32;
        buf[idx + 3] = Math.round(248 * alphaFactor);

        const ddx = x - 22.5;
        const ddy = y - 15.5;
        if (Math.sqrt(ddx * ddx + ddy * ddy) <= 2.3) {
          buf[idx] = 56;
          buf[idx + 1] = 232;
          buf[idx + 2] = 165;
          buf[idx + 3] = 255;
        }
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

// --- Window positioning & magnetic snapping ---

function getSnapTargets(workArea) {
  return [
    {
      zone: 'top-center',
      x: Math.round((workArea.width - WIN_WIDTH) / 2) + workArea.x,
      y: workArea.y + TOP_OFFSET,
    },
    {
      zone: 'top-left',
      x: workArea.x + EDGE_OFFSET,
      y: workArea.y + TOP_OFFSET,
    },
    {
      zone: 'top-right',
      x: workArea.x + workArea.width - WIN_WIDTH - EDGE_OFFSET,
      y: workArea.y + TOP_OFFSET,
    },
  ];
}

function clampToWorkArea(x, y, workArea) {
  const maxX = workArea.x + Math.max(0, workArea.width - WIN_WIDTH);
  const maxY = workArea.y + Math.max(0, workArea.height - WIN_HEIGHT);
  return {
    x: Math.max(workArea.x, Math.min(maxX, Math.round(x))),
    y: Math.max(workArea.y, Math.min(maxY, Math.round(y))),
  };
}

function computeRestoredPosition() {
  const state = store.getState();
  const primary = screen.getPrimaryDisplay().workArea;

  let display = null;
  if (state.position) {
    display = screen.getDisplayMatching({
      x: state.position.x,
      y: state.position.y,
      width: WIN_WIDTH,
      height: WIN_HEIGHT,
    });
  }
  const workArea = display ? display.workArea : primary;

  if (state.snapZone && state.snapZone !== 'free') {
    const targets = getSnapTargets(workArea);
    const match = targets.find((t) => t.zone === state.snapZone);
    if (match) return { x: match.x, y: match.y };
  }

  if (state.position) {
    return clampToWorkArea(state.position.x, state.position.y, workArea);
  }

  const centerTarget = getSnapTargets(primary)[0];
  return { x: centerTarget.x, y: centerTarget.y };
}

function applyStoredPosition(win) {
  if (!win || win.isDestroyed()) return;
  const pos = computeRestoredPosition();
  win.setPosition(pos.x, pos.y, false);
}

function resetPositionTopCenter() {
  const { workArea } = screen.getPrimaryDisplay();
  const centerTarget = getSnapTargets(workArea)[0];
  store.setPosition({ x: centerTarget.x, y: centerTarget.y }, 'top-center');
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setPosition(centerTarget.x, centerTarget.y, false);
    if (!mainWindow.isVisible()) {
      userHidden = false;
      hiddenByFullscreen = false;
      mainWindow.showInactive();
    }
  }
  rebuildTrayMenu();
}

function handleDragMove(payload) {
  if (!mainWindow || mainWindow.isDestroyed() || !payload || typeof payload !== 'object') {
    return;
  }
  const screenX = Number(payload.screenX);
  const screenY = Number(payload.screenY);
  const offsetX = Number(payload.offsetX);
  const offsetY = Number(payload.offsetY);
  if (
    !Number.isFinite(screenX) ||
    !Number.isFinite(screenY) ||
    !Number.isFinite(offsetX) ||
    !Number.isFinite(offsetY)
  ) {
    return;
  }

  const display = screen.getDisplayNearestPoint({ x: Math.round(screenX), y: Math.round(screenY) });
  const workArea = display ? display.workArea : screen.getPrimaryDisplay().workArea;
  const clamped = clampToWorkArea(screenX - offsetX, screenY - offsetY, workArea);
  mainWindow.setPosition(clamped.x, clamped.y, false);
}

function handleDragEnd() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const [rawX, rawY] = mainWindow.getPosition();
  const display = screen.getDisplayNearestPoint({
    x: rawX + Math.round(WIN_WIDTH / 2),
    y: rawY + Math.round(WIN_HEIGHT / 2),
  });
  const workArea = display ? display.workArea : screen.getPrimaryDisplay().workArea;
  const targets = getSnapTargets(workArea);

  let bestTarget = null;
  let bestDist = Infinity;
  for (const target of targets) {
    const dist = Math.hypot(rawX - target.x, rawY - target.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestTarget = target;
    }
  }

  let finalPos;
  let snapZone;
  if (bestTarget && bestDist <= SNAP_THRESHOLD) {
    finalPos = { x: bestTarget.x, y: bestTarget.y };
    snapZone = bestTarget.zone;
  } else {
    finalPos = clampToWorkArea(rawX, rawY, workArea);
    snapZone = 'free';
  }

  mainWindow.setPosition(finalPos.x, finalPos.y, false);
  store.setPosition(finalPos, snapZone);
}

// --- Window creation & helpers ---

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send(channel, payload);
  }
}

function toggleWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isVisible()) {
    userHidden = true;
    hiddenByFullscreen = false;
    mainWindow.hide();
  } else {
    userHidden = false;
    hiddenByFullscreen = false;
    applyStoredPosition(mainWindow);
    mainWindow.showInactive();
  }
  rebuildTrayMenu();
}

function triggerDemo(type) {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
    userHidden = false;
    hiddenByFullscreen = false;
    applyStoredPosition(mainWindow);
    mainWindow.showInactive();
    rebuildTrayMenu();
  }
  sendToRenderer('demo:event', { type, timestamp: Date.now() });
}

function stripWindowFrame() {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return;
  const helper = safeRequire('./src/native/win-helper');
  if (!helper || typeof helper.request !== 'function') return;
  try {
    const buf = mainWindow.getNativeWindowHandle();
    const hwnd = buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : String(buf.readUInt32LE(0));
    helper.request('strip_frame', hwnd, 1500).catch(() => {});
  } catch (_err) {
    // Best-effort frame strip
  }
}

function createWindow() {
  const { x, y } = computeRestoredPosition();

  mainWindow = new BrowserWindow({
    title: '',
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    x,
    y,
    icon: path.join(__dirname, 'build', 'icon.png'),
    frame: false,
    thickFrame: false,
    titleBarStyle: 'hidden',
    roundedCorners: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenu(null);
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // Deny any unexpected popup windows or navigation away from index.html
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url || !url.startsWith('file://')) {
      e.preventDefault();
    }
  });

  mainWindow.on('page-title-updated', (e) => {
    e.preventDefault();
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    stripWindowFrame();
    mainWindow.showInactive();
    rebuildTrayMenu();
    pushInitialState();
  });

  mainWindow.on('focus', () => {
    stripWindowFrame();
  });

  mainWindow.on('show', rebuildTrayMenu);
  mainWindow.on('hide', rebuildTrayMenu);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function pushInitialState() {
  const [metrics, media] = await Promise.all([fetchMetrics(), fetchMedia()]);
  sendToRenderer('metrics:update', metrics);
  sendToRenderer('media:update', media);
  sendToRenderer('taskbar:mode-changed', currentTaskbarMode);
  sendToRenderer('theme:changed', currentTheme);
  sendToRenderer('appearance:changed', store.getAppearance());
  sendToRenderer('scheduler:update', store.getScheduler());
}

// --- Scheduler due checker ---

function seedOverdueItemsAtStartup() {
  const now = Date.now();
  const { items } = store.getScheduler();
  for (const item of items) {
    if (!item.dueAt) continue;
    const dueMs = Date.parse(item.dueAt);
    if (Number.isFinite(dueMs) && now - dueMs > STALE_OVERDUE_MS) {
      notifiedDueIds.add(item.id);
    }
  }
}

function checkDueSchedulerItems() {
  const now = Date.now();
  const { items } = store.getScheduler();
  for (const item of items) {
    if (!item.dueAt || notifiedDueIds.has(item.id)) continue;
    const dueMs = Date.parse(item.dueAt);
    if (!Number.isFinite(dueMs)) continue;
    if (dueMs <= now) {
      notifiedDueIds.add(item.id);
      if (hiddenByFullscreen || userHidden) continue;
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        applyStoredPosition(mainWindow);
        mainWindow.showInactive();
      }
      sendToRenderer('scheduler:due', item);
    }
  }
}

// --- Fullscreen auto-hide checker ---

async function pollFullscreen() {
  if (fullscreenPollInFlight) return;
  const state = store.getState();
  if (!state.autoHideFullscreen || !mainWindow || mainWindow.isDestroyed()) return;

  fullscreenPollInFlight = true;
  try {
    const active = await checkFullscreenActive();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!store.getState().autoHideFullscreen) return;

    if (active) {
      if (mainWindow.isVisible() && !userHidden) {
        hiddenByFullscreen = true;
        mainWindow.hide();
      }
    } else if (hiddenByFullscreen && !userHidden) {
      hiddenByFullscreen = false;
      applyStoredPosition(mainWindow);
      mainWindow.showInactive();
    }
  } finally {
    fullscreenPollInFlight = false;
  }
}

// --- System Tray ---

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const isVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  const autoHideFullscreen = store.getState().autoHideFullscreen;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: isVisible ? 'Hide FloatBar' : 'Show FloatBar',
      click: toggleWindowVisibility,
    },
    {
      label: 'Reset Position (Top-Center)',
      click: resetPositionTopCenter,
    },
    {
      label: 'Auto-Hide on Fullscreen',
      type: 'checkbox',
      checked: autoHideFullscreen,
      click: (menuItem) => {
        const next = Boolean(menuItem.checked);
        store.setAutoHideFullscreen(next);
        if (!next && hiddenByFullscreen && !userHidden && mainWindow && !mainWindow.isDestroyed()) {
          hiddenByFullscreen = false;
          applyStoredPosition(mainWindow);
          mainWindow.showInactive();
        }
        rebuildTrayMenu();
      },
    },
    {
      label: 'Latency Probe (1.1.1.1:443)',
      type: 'checkbox',
      checked: Boolean(store.getAppearance().pingEnabled),
      click: (menuItem) => {
        const next = Boolean(menuItem.checked);
        const updated = store.setAppearance({ pingEnabled: next });
        if (!next) {
          const mod = safeRequire('./src/native/metrics');
          if (mod && typeof mod.cancelActivePing === 'function') {
            mod.cancelActivePing();
          }
        }
        sendToRenderer('appearance:changed', updated);
        fetchMetrics().then((m) => sendToRenderer('metrics:update', m)).catch(() => {});
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Taskbar Glass',
      submenu: [
        {
          label: 'Default',
          type: 'radio',
          checked: currentTaskbarMode === 'default',
          click: () => applyTaskbarMode('default'),
        },
        {
          label: 'Clear',
          type: 'radio',
          checked: currentTaskbarMode === 'clear',
          click: () => applyTaskbarMode('clear'),
        },
        {
          label: 'Blur',
          type: 'radio',
          checked: currentTaskbarMode === 'blur',
          click: () => applyTaskbarMode('blur'),
        },
        {
          label: 'Acrylic',
          type: 'radio',
          checked: currentTaskbarMode === 'acrylic',
          click: () => applyTaskbarMode('acrylic'),
        },
      ],
    },
    {
      label: 'Theme',
      submenu: [
        {
          label: 'Dark Obsidian',
          type: 'radio',
          checked: currentTheme === 'dark',
          click: () => {
            currentTheme = 'dark';
            sendToRenderer('theme:changed', currentTheme);
            rebuildTrayMenu();
          },
        },
        {
          label: 'Light Ceramic',
          type: 'radio',
          checked: currentTheme === 'light',
          click: () => {
            currentTheme = 'light';
            sendToRenderer('theme:changed', currentTheme);
            rebuildTrayMenu();
          },
        },
      ],
    },
    {
      label: 'Trigger Demo Event',
      submenu: [
        {
          label: 'Charger Plug-in',
          click: () => triggerDemo('charger'),
        },
        {
          label: 'Track Change',
          click: () => triggerDemo('track'),
        },
        {
          label: 'High Ping',
          click: () => triggerDemo('ping'),
        },
      ],
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray() {
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('FloatBar v0.2.2');
  tray.on('click', toggleWindowVisibility);
  rebuildTrayMenu();
}

// --- Polling loops ---

let mediaMissCount = 0;
let lastValidMedia = null;

function startPolling() {
  stopPolling();

  metricsTimer = setInterval(async () => {
    const metrics = await fetchMetrics();
    sendToRenderer('metrics:update', metrics);
  }, METRICS_INTERVAL_MS);

  mediaTimer = setInterval(async () => {
    const media = await fetchMedia();
    if (media && media.available && media.title) {
      mediaMissCount = 0;
      lastValidMedia = media;
      sendToRenderer('media:update', media);
    } else {
      mediaMissCount += 1;
      // Grace debounce: Windows Media Player sometimes drops SMTC for 1 poll on track change
      if (mediaMissCount >= 2 || !lastValidMedia) {
        lastValidMedia = null;
        sendToRenderer('media:update', media);
      }
    }
  }, MEDIA_INTERVAL_MS);

  fullscreenTimer = setInterval(() => {
    pollFullscreen();
  }, FULLSCREEN_INTERVAL_MS);

  schedulerTimer = setInterval(() => {
    checkDueSchedulerItems();
  }, SCHEDULER_CHECK_MS);
}

function stopPolling() {
  if (metricsTimer) {
    clearInterval(metricsTimer);
    metricsTimer = null;
  }
  if (mediaTimer) {
    clearInterval(mediaTimer);
    mediaTimer = null;
  }
  if (fullscreenTimer) {
    clearInterval(fullscreenTimer);
    fullscreenTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

// --- IPC Handlers ---

function registerIpc() {
  ipcMain.handle('metrics:get', async () => fetchMetrics());

  ipcMain.handle('media:get', async () => fetchMedia());

  ipcMain.handle('media:control', async (_event, action) => {
    const ok = await runMediaControl(action);
    // Give media app/browser SMTC ~180ms to flip PlaybackStatus/track metadata before re-syncing
    setTimeout(async () => {
      const updated = await fetchMedia();
      sendToRenderer('media:update', updated);
    }, 180);
    setTimeout(async () => {
      const updated = await fetchMedia();
      sendToRenderer('media:update', updated);
    }, 600);
    return ok;
  });

  ipcMain.handle('taskbar:set-mode', async (_event, mode) => {
    return applyTaskbarMode(mode);
  });

  ipcMain.handle('theme:set', (_event, theme) => {
    const normalized = THEMES.includes(theme) ? theme : 'dark';
    currentTheme = normalized;
    const updated = store.setAppearance({ theme: normalized });
    sendToRenderer('theme:changed', currentTheme);
    sendToRenderer('appearance:changed', updated);
    rebuildTrayMenu();
    return currentTheme;
  });

  ipcMain.handle('appearance:get', () => store.getAppearance());

  ipcMain.handle('appearance:set', (_event, patch) => {
    const prevPing = Boolean(store.getAppearance().pingEnabled);
    const updated = store.setAppearance(patch);
    currentTheme = updated.theme;
    sendToRenderer('appearance:changed', updated);
    sendToRenderer('theme:changed', currentTheme);
    if (Boolean(updated.pingEnabled) !== prevPing) {
      if (!updated.pingEnabled) {
        const mod = safeRequire('./src/native/metrics');
        if (mod && typeof mod.cancelActivePing === 'function') {
          mod.cancelActivePing();
        }
      }
      fetchMetrics().then((m) => sendToRenderer('metrics:update', m)).catch(() => {});
    }
    rebuildTrayMenu();
    return updated;
  });

  // Scheduler IPC
  ipcMain.handle('scheduler:get', () => store.getScheduler());

  ipcMain.handle('scheduler:save-item', (_event, item) => {
    const updated = store.saveSchedulerItem(item);
    if (item && item.id) {
      notifiedDueIds.delete(item.id);
    }
    sendToRenderer('scheduler:update', updated);
    return updated;
  });

  ipcMain.handle('scheduler:delete-item', (_event, id) => {
    if (id) {
      notifiedDueIds.delete(id);
    }
    const updated = store.deleteSchedulerItem(id);
    sendToRenderer('scheduler:update', updated);
    return updated;
  });

  ipcMain.handle('scheduler:set-mode', (_event, mode) => {
    const updated = store.setSchedulerMode(mode);
    sendToRenderer('scheduler:update', updated);
    return updated;
  });

  ipcMain.handle('scheduler:pin-item', (_event, id) => {
    const updated = store.pinSchedulerItem(id);
    sendToRenderer('scheduler:update', updated);
    return updated;
  });

  // Magnetic drag IPC
  ipcMain.on('window:drag-move', (_event, pos) => {
    handleDragMove(pos);
  });

  ipcMain.on('window:drag-end', () => {
    handleDragEnd();
  });

  // Focusable permanently disabled (prevents Win11 ghost titlebar strip)
  ipcMain.on('window:set-focusable', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setFocusable(false);
  });

  ipcMain.on('window:set-expanded', (_event, state) => {
    isExpanded = Boolean(state);
    if (isExpanded && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.on('window:ignore-mouse', (_event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (ignore) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.on('demo:trigger', (_event, type) => {
    triggerDemo(type);
  });

  ipcMain.on('window:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      userHidden = true;
      hiddenByFullscreen = false;
      mainWindow.hide();
      rebuildTrayMenu();
    }
  });

  ipcMain.on('app:quit', () => {
    isQuitting = true;
    app.quit();
  });
}

// --- Single-instance lock & App lifecycle ---

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) {
        userHidden = false;
        hiddenByFullscreen = false;
        applyStoredPosition(mainWindow);
        mainWindow.showInactive();
      }
      rebuildTrayMenu();
    }
  });

  app.whenReady().then(() => {
    store.loadState();
    seedOverdueItemsAtStartup();
    registerIpc();
    createTray();
    createWindow();
    startPolling();

    screen.on('display-metrics-changed', () => {
      applyStoredPosition(mainWindow);
    });
    screen.on('display-added', () => {
      applyStoredPosition(mainWindow);
    });
    screen.on('display-removed', () => {
      applyStoredPosition(mainWindow);
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopPolling();
    restoreTaskbarSync();
    shutdownWinHelper();
  });

  app.on('window-all-closed', (event) => {
    if (!isQuitting) {
      event.preventDefault();
    }
  });
}
