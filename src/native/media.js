const winHelper = require('./win-helper');

const VALID_ACTIONS = new Set(['toggle', 'next', 'prev']);
const TIMEOUT_MS = 3500;

const EMPTY_MEDIA = Object.freeze({
  available: false,
  title: '',
  artist: '',
  isPlaying: false,
  app: '',
  thumbnail: null,
});

async function getMedia() {
  const res = await winHelper.request('media_get', null, TIMEOUT_MS);
  if (!res || !res.ok || !res.data || !res.data.available) {
    return { ...EMPTY_MEDIA };
  }
  const data = res.data;
  const thumbnail =
    typeof data.thumbnail === 'string' && data.thumbnail.startsWith('data:image/')
      ? data.thumbnail
      : null;
  return {
    available: true,
    title: typeof data.title === 'string' ? data.title : '',
    artist: typeof data.artist === 'string' ? data.artist : '',
    isPlaying: Boolean(data.isPlaying),
    app: typeof data.app === 'string' ? data.app : '',
    thumbnail,
  };
}

async function mediaControl(action) {
  const normalized = String(action || '').toLowerCase();
  if (!VALID_ACTIONS.has(normalized)) {
    return { ok: false, action: normalized, error: `Invalid media action: ${action}` };
  }
  const res = await winHelper.request('media_ctrl', normalized, TIMEOUT_MS);
  return {
    ok: Boolean(res && res.ok && res.data && res.data.ok),
    action: normalized,
  };
}

module.exports = { getMedia, mediaControl };
