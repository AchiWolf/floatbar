const winHelper = require('./win-helper');

const VALID_MODES = new Set(['default', 'clear', 'blur', 'acrylic']);

let currentMode = 'default';

function getCurrentMode() {
  return currentMode;
}

async function setTaskbarMode(mode) {
  const normalized = String(mode || '').toLowerCase();
  if (!VALID_MODES.has(normalized)) {
    return {
      ok: false,
      mode: currentMode,
      error: `Invalid taskbar mode: ${mode}`,
    };
  }

  if (process.platform !== 'win32') {
    currentMode = normalized;
    return { ok: false, mode: currentMode, error: 'Unsupported platform' };
  }

  const res = await winHelper.request('taskbar', normalized, 5000);
  if (!res || !res.ok) {
    return {
      ok: false,
      mode: currentMode,
      error: (res && res.error) || 'Failed to update taskbar',
    };
  }

  currentMode = normalized;
  const updated = res.data && typeof res.data.updated === 'number' ? res.data.updated : 0;
  return { ok: true, mode: currentMode, updated };
}

module.exports = { setTaskbarMode, getCurrentMode };
