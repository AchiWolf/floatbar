const winHelper = require('./win-helper');

const TIMEOUT_MS = 3000;

async function isFullscreenActive() {
  const res = await winHelper.request('fullscreen', null, TIMEOUT_MS);
  if (!res || !res.ok || !res.data) {
    return false;
  }
  return Boolean(res.data.fullscreen);
}

module.exports = { isFullscreenActive };
