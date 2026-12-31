'use strict';

const fs = require('fs');
const path = require('path');

const STATE_FILENAME = 'FloatBar-state.json';
const VALID_SNAP_ZONES = ['top-center', 'top-left', 'top-right', 'free'];
const VALID_DISPLAY_MODES = ['latest', 'pinned'];
const VALID_THEMES = ['dark', 'light', 'sakura', 'neon', 'matcha', 'solar'];

let stateFilePath = null;
let cachedState = null;

function createDefaultState() {
  return {
    position: null,
    snapZone: 'top-center',
    autoHideFullscreen: true,
    appearance: {
      theme: 'dark',
      glassOpacity: 74,
      auraEnabled: true,
      soundEnabled: true,
      pingEnabled: false,
    },
    scheduler: {
      items: [],
      displayMode: 'latest',
      pinnedId: null,
    },
  };
}

function normalizePosition(pos) {
  if (
    pos &&
    typeof pos === 'object' &&
    typeof pos.x === 'number' &&
    Number.isFinite(pos.x) &&
    typeof pos.y === 'number' &&
    Number.isFinite(pos.y)
  ) {
    return { x: Math.round(pos.x), y: Math.round(pos.y) };
  }
  return null;
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') return null;
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!title) return null;

  const id =
    typeof item.id === 'string' && item.id.trim()
      ? item.id.trim()
      : `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const dueAt =
    typeof item.dueAt === 'string' && item.dueAt.trim()
      ? item.dueAt.trim()
      : null;

  const createdAt =
    typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();

  return { id, title, dueAt, createdAt };
}

function normalizeState(raw) {
  const defaults = createDefaultState();
  if (!raw || typeof raw !== 'object') return defaults;

  const snapZone = VALID_SNAP_ZONES.includes(raw.snapZone)
    ? raw.snapZone
    : defaults.snapZone;

  const autoHideFullscreen =
    typeof raw.autoHideFullscreen === 'boolean'
      ? raw.autoHideFullscreen
      : defaults.autoHideFullscreen;

  const rawScheduler = raw.scheduler && typeof raw.scheduler === 'object' ? raw.scheduler : {};
  const items = Array.isArray(rawScheduler.items)
    ? rawScheduler.items.map(normalizeItem).filter(Boolean)
    : [];

  const displayMode = VALID_DISPLAY_MODES.includes(rawScheduler.displayMode)
    ? rawScheduler.displayMode
    : defaults.scheduler.displayMode;

  const rawPinned =
    typeof rawScheduler.pinnedId === 'string' && rawScheduler.pinnedId.trim()
      ? rawScheduler.pinnedId.trim()
      : null;
  const pinnedId = rawPinned && items.some((it) => it.id === rawPinned) ? rawPinned : null;

  const rawAppearance = raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {};
  const theme = VALID_THEMES.includes(rawAppearance.theme)
    ? rawAppearance.theme
    : defaults.appearance.theme;
  const rawOpacity = Number(rawAppearance.glassOpacity);
  const glassOpacity = Number.isFinite(rawOpacity)
    ? Math.max(20, Math.min(96, Math.round(rawOpacity)))
    : defaults.appearance.glassOpacity;
  const auraEnabled = typeof rawAppearance.auraEnabled === 'boolean'
    ? rawAppearance.auraEnabled
    : defaults.appearance.auraEnabled;
  const soundEnabled = typeof rawAppearance.soundEnabled === 'boolean'
    ? rawAppearance.soundEnabled
    : defaults.appearance.soundEnabled;
  const pingEnabled = typeof rawAppearance.pingEnabled === 'boolean'
    ? rawAppearance.pingEnabled
    : defaults.appearance.pingEnabled;

  return {
    position: normalizePosition(raw.position),
    snapZone,
    autoHideFullscreen,
    appearance: {
      theme,
      glassOpacity,
      auraEnabled,
      soundEnabled,
      pingEnabled,
    },
    scheduler: {
      items,
      displayMode,
      pinnedId,
    },
  };
}

function resolveStatePath(customPath) {
  if (customPath) return customPath;
  if (stateFilePath) return stateFilePath;
  const { app } = require('electron');
  stateFilePath = path.join(app.getPath('userData'), STATE_FILENAME);
  return stateFilePath;
}

function loadState(customPath) {
  const target = resolveStatePath(customPath);
  stateFilePath = target;
  try {
    if (fs.existsSync(target)) {
      const text = fs.readFileSync(target, 'utf8');
      cachedState = normalizeState(JSON.parse(text));
    } else {
      cachedState = createDefaultState();
    }
  } catch (_err) {
    cachedState = createDefaultState();
  }
  return getState();
}

function saveState(nextState) {
  const target = resolveStatePath();
  cachedState = normalizeState(nextState || cachedState);
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(cachedState, null, 2), 'utf8');
  } catch (_err) {
    // Keep in-memory state usable even if disk write fails
  }
  return getState();
}

function cloneScheduler(scheduler) {
  return {
    items: scheduler.items.map((it) => ({ ...it })),
    displayMode: scheduler.displayMode,
    pinnedId: scheduler.pinnedId,
  };
}

function getState() {
  if (!cachedState) {
    return loadState();
  }
  return {
    position: cachedState.position ? { ...cachedState.position } : null,
    snapZone: cachedState.snapZone,
    autoHideFullscreen: cachedState.autoHideFullscreen,
    scheduler: cloneScheduler(cachedState.scheduler),
  };
}

function setPosition(position, snapZone) {
  if (!cachedState) loadState();
  cachedState.position = normalizePosition(position);
  cachedState.snapZone = VALID_SNAP_ZONES.includes(snapZone) ? snapZone : 'free';
  return saveState(cachedState);
}

function setAutoHideFullscreen(enabled) {
  if (!cachedState) loadState();
  cachedState.autoHideFullscreen = Boolean(enabled);
  return saveState(cachedState);
}

function getScheduler() {
  return getState().scheduler;
}

function saveSchedulerItem(item) {
  if (!cachedState) loadState();
  const normalized = normalizeItem(item);
  if (!normalized) {
    return getScheduler();
  }

  const existingIdx = cachedState.scheduler.items.findIndex((it) => it.id === normalized.id);
  if (existingIdx >= 0) {
    cachedState.scheduler.items[existingIdx] = normalized;
  } else {
    cachedState.scheduler.items.unshift(normalized);
  }

  saveState(cachedState);
  return getScheduler();
}

function deleteSchedulerItem(id) {
  if (!cachedState) loadState();
  const targetId = typeof id === 'string' ? id.trim() : '';
  if (!targetId) return getScheduler();

  cachedState.scheduler.items = cachedState.scheduler.items.filter((it) => it.id !== targetId);
  if (cachedState.scheduler.pinnedId === targetId) {
    cachedState.scheduler.pinnedId = null;
  }

  saveState(cachedState);
  return getScheduler();
}

function setSchedulerMode(mode) {
  if (!cachedState) loadState();
  if (!VALID_DISPLAY_MODES.includes(mode)) {
    return getScheduler();
  }
  cachedState.scheduler.displayMode = mode;
  saveState(cachedState);
  return getScheduler();
}

function pinSchedulerItem(id) {
  if (!cachedState) loadState();
  const targetId = typeof id === 'string' && id.trim() ? id.trim() : null;
  if (targetId && cachedState.scheduler.items.some((it) => it.id === targetId)) {
    cachedState.scheduler.pinnedId = targetId;
  } else {
    cachedState.scheduler.pinnedId = null;
  }
  saveState(cachedState);
  return getScheduler();
}

function getAppearance() {
  if (!cachedState) loadState();
  return { ...cachedState.appearance };
}

function setAppearance(patch) {
  if (!cachedState) loadState();
  if (!patch || typeof patch !== 'object') return getAppearance();
  const next = { ...cachedState.appearance };
  if (typeof patch.theme === 'string' && VALID_THEMES.includes(patch.theme)) {
    next.theme = patch.theme;
  }
  if (patch.glassOpacity !== undefined) {
    const val = Number(patch.glassOpacity);
    if (Number.isFinite(val)) {
      next.glassOpacity = Math.max(20, Math.min(96, Math.round(val)));
    }
  }
  if (typeof patch.auraEnabled === 'boolean') {
    next.auraEnabled = patch.auraEnabled;
  }
  if (typeof patch.soundEnabled === 'boolean') {
    next.soundEnabled = patch.soundEnabled;
  }
  if (typeof patch.pingEnabled === 'boolean') {
    next.pingEnabled = patch.pingEnabled;
  }
  cachedState.appearance = next;
  saveState(cachedState);
  return getAppearance();
}

module.exports = {
  loadState,
  getState,
  saveState,
  setPosition,
  setAutoHideFullscreen,
  getAppearance,
  setAppearance,
  getScheduler,
  saveSchedulerItem,
  deleteSchedulerItem,
  setSchedulerMode,
  pinSchedulerItem,
};
