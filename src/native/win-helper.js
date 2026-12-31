const path = require('path');
const { spawn } = require('child_process');

const SCRIPT_PATH = path.join(__dirname, 'win-helper.ps1').replace('app.asar', 'app.asar.unpacked');
const DEFAULT_TIMEOUT_MS = 5000;

let child = null;
let stdoutBuf = '';
let nextId = 1;
let inFlight = null;
const queue = [];
let shuttingDown = false;
let exitHookRegistered = false;

function registerExitHook() {
  if (exitHookRegistered) return;
  exitHookRegistered = true;
  process.once('exit', () => {
    shutdown();
  });
}

function clearInFlightTimer() {
  if (inFlight && inFlight.timer) {
    clearTimeout(inFlight.timer);
    inFlight.timer = null;
  }
}

function failInFlight(errMsg, allowRetry) {
  if (!inFlight) return;
  const item = inFlight;
  inFlight = null;
  clearInFlightTimer();

  if (allowRetry && !shuttingDown && item.retries < 1) {
    item.retries += 1;
    queue.unshift(item);
    return;
  }

  item.resolve({ ok: false, data: null, error: errMsg });
}

function handleStdoutChunk(chunk) {
  stdoutBuf += chunk.toString('utf8');
  let nlIdx = stdoutBuf.indexOf('\n');
  while (nlIdx !== -1) {
    const raw = stdoutBuf.slice(0, nlIdx).trim();
    stdoutBuf = stdoutBuf.slice(nlIdx + 1);
    nlIdx = stdoutBuf.indexOf('\n');

    if (!raw || !raw.startsWith('{')) continue;

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      continue;
    }

    if (inFlight && msg.id === inFlight.id) {
      const item = inFlight;
      inFlight = null;
      clearInFlightTimer();
      item.resolve({
        ok: Boolean(msg.ok),
        data: msg.data === undefined ? null : msg.data,
        error: msg.error || null,
      });
      pumpQueue();
    }
  }
}

function ensureProcess() {
  if (child && !child.killed && child.exitCode === null) {
    return true;
  }
  if (shuttingDown || process.platform !== 'win32') {
    return false;
  }

  registerExitHook();
  stdoutBuf = '';

  try {
    const proc = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        SCRIPT_PATH,
        '-ParentPid',
        String(process.pid),
      ],
      {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );

    child = proc;

    proc.stdout.on('data', handleStdoutChunk);
    proc.stderr.on('data', () => {
      // Drain stderr so pipe never blocks
    });

    const onClose = () => {
      if (child !== proc) return;
      child = null;
      failInFlight('Helper process exited unexpectedly', true);
      if (!shuttingDown && queue.length > 0) {
        pumpQueue();
      } else {
        while (queue.length > 0) {
          const item = queue.shift();
          item.resolve({ ok: false, data: null, error: 'Helper unavailable' });
        }
      }
    };

    proc.once('exit', onClose);
    proc.once('error', onClose);
    return true;
  } catch (err) {
    child = null;
    return false;
  }
}

function pumpQueue() {
  if (inFlight || queue.length === 0) return;

  if (!ensureProcess()) {
    while (queue.length > 0) {
      const item = queue.shift();
      item.resolve({ ok: false, data: null, error: 'Helper unavailable' });
    }
    return;
  }

  const item = queue.shift();
  inFlight = item;

  item.timer = setTimeout(() => {
    if (inFlight !== item) return;
    inFlight = null;
    item.resolve({ ok: false, data: null, error: `Helper timeout (${item.timeoutMs}ms)` });
    // Restart stuck helper cleanly so future requests recover
    if (child) {
      const stale = child;
      child = null;
      try {
        stale.kill();
      } catch {
        // Ignore kill failure
      }
    }
    pumpQueue();
  }, item.timeoutMs);

  try {
    const payload = JSON.stringify({ id: item.id, cmd: item.cmd, arg: item.arg }) + '\n';
    child.stdin.write(payload, 'utf8');
  } catch (err) {
    failInFlight(err && err.message ? err.message : 'stdin write failed', true);
    pumpQueue();
  }
}

function request(cmd, arg = null, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, data: null, error: 'Unsupported platform' });
  }
  if (shuttingDown) {
    return Promise.resolve({ ok: false, data: null, error: 'Helper shutting down' });
  }

  return new Promise((resolve) => {
    queue.push({
      id: nextId++,
      cmd: String(cmd),
      arg,
      timeoutMs: Math.max(500, Number(timeoutMs) || DEFAULT_TIMEOUT_MS),
      retries: 0,
      timer: null,
      resolve,
    });
    pumpQueue();
  });
}

function shutdown() {
  shuttingDown = true;
  if (inFlight) {
    failInFlight('Helper shutting down', false);
  }
  while (queue.length > 0) {
    const item = queue.shift();
    item.resolve({ ok: false, data: null, error: 'Helper shutting down' });
  }
  if (child) {
    const proc = child;
    child = null;
    try {
      if (proc.stdin && !proc.stdin.destroyed) {
        proc.stdin.end();
      }
    } catch {
      // Ignore
    }
    try {
      proc.kill();
    } catch {
      // Ignore
    }
  }
}

module.exports = { request, shutdown };
