'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  if (typeof cb !== 'function') return () => {};
  const handler = (_event, data) => cb(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('FloatBar', {
  // Metrics
  getMetrics: () => ipcRenderer.invoke('metrics:get'),
  onMetrics: (cb) => subscribe('metrics:update', cb),

  // Media
  getMedia: () => ipcRenderer.invoke('media:get'),
  onMedia: (cb) => subscribe('media:update', cb),
  mediaControl: (action) => ipcRenderer.invoke('media:control', action),

  // Taskbar glass mode
  setTaskbarMode: (mode) => ipcRenderer.invoke('taskbar:set-mode', mode),
  onTaskbarMode: (cb) => subscribe('taskbar:mode-changed', cb),

  // Theme & Appearance
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  onTheme: (cb) => subscribe('theme:changed', cb),
  getAppearance: () => ipcRenderer.invoke('appearance:get'),
  setAppearance: (patch) => ipcRenderer.invoke('appearance:set', patch),
  onAppearanceChange: (cb) => subscribe('appearance:changed', cb),

  // Scheduler / Notes
  getScheduler: () => ipcRenderer.invoke('scheduler:get'),
  saveSchedulerItem: (item) => ipcRenderer.invoke('scheduler:save-item', item),
  deleteSchedulerItem: (id) => ipcRenderer.invoke('scheduler:delete-item', id),
  setSchedulerMode: (mode) => ipcRenderer.invoke('scheduler:set-mode', mode),
  pinSchedulerItem: (id) => ipcRenderer.invoke('scheduler:pin-item', id),
  onSchedulerUpdate: (cb) => subscribe('scheduler:update', cb),
  onSchedulerDue: (cb) => subscribe('scheduler:due', cb),

  // Window interaction, drag & focus
  dragMove: (pos) => ipcRenderer.send('window:drag-move', pos),
  dragEnd: () => ipcRenderer.send('window:drag-end'),
  setFocusable: (flag) => ipcRenderer.send('window:set-focusable', Boolean(flag)),
  setExpanded: (state) => ipcRenderer.send('window:set-expanded', Boolean(state)),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('window:ignore-mouse', Boolean(ignore)),

  // Demo events
  onDemoEvent: (cb) => subscribe('demo:event', cb),
  triggerDemo: (type) => ipcRenderer.send('demo:trigger', type),

  // Window actions
  hideWindow: () => ipcRenderer.send('window:hide'),
  quitApp: () => ipcRenderer.send('app:quit'),
});
