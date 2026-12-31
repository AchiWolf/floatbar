const os = require('os');
const net = require('net');
const winHelper = require('./win-helper');

const BATTERY_CACHE_MS = 8000;
const PING_HOST = '1.1.1.1';
const PING_PORT = 443;
const PING_TIMEOUT_MS = 900;

const DEFAULT_BATTERY = Object.freeze({
  percent: 100,
  charging: true,
  wattage: null,
  timeLeft: null,
  hasBattery: false,
});

let prevCpuTotals = readCpuTotals();
let hasCpuSample = false;

let cachedBattery = { ...DEFAULT_BATTERY };
let lastBatteryFetchAt = 0;
let batteryInFlight = null;

function readCpuTotals() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (let i = 0; i < cpus.length; i += 1) {
    const t = cpus[i].times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

function calcCpuPercent(prev, curr) {
  const totalDelta = curr.total - prev.total;
  const idleDelta = curr.idle - prev.idle;
  if (totalDelta <= 0) return 0;
  const usage = (1 - idleDelta / totalDelta) * 100;
  return Math.min(100, Math.max(0, Math.round(usage * 10) / 10));
}

async function getCpuPercent() {
  const now = readCpuTotals();
  if (!hasCpuSample || now.total - prevCpuTotals.total < 10) {
    const start = now;
    await new Promise((resolve) => setTimeout(resolve, 120));
    const end = readCpuTotals();
    prevCpuTotals = end;
    hasCpuSample = true;
    return calcCpuPercent(start, end);
  }
  const pct = calcCpuPercent(prevCpuTotals, now);
  prevCpuTotals = now;
  return pct;
}

function getRamPercent() {
  const total = os.totalmem();
  if (!total) return 0;
  const used = total - os.freemem();
  const pct = (used / total) * 100;
  return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
}

let activePingSocket = null;
let finishActivePing = null;

function cancelActivePing() {
  if (typeof finishActivePing === 'function') {
    const fn = finishActivePing;
    finishActivePing = null;
    fn(null);
  }
  if (activePingSocket) {
    try {
      activePingSocket.destroy();
    } catch {}
    activePingSocket = null;
  }
}

function measurePingMs() {
  cancelActivePing();
  return new Promise((resolve) => {
    let settled = false;
    const socket = new net.Socket();
    activePingSocket = socket;
    const startNs = process.hrtime.bigint();

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (activePingSocket === socket) activePingSocket = null;
      if (finishActivePing === finish) finishActivePing = null;
      try {
        socket.destroy();
      } catch {}
      resolve(value);
    };
    finishActivePing = finish;

    socket.setTimeout(PING_TIMEOUT_MS);

    socket.once('connect', () => {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      finish(Math.max(1, Math.round(elapsedMs)));
    });

    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));

    try {
      socket.connect(PING_PORT, PING_HOST);
    } catch {
      finish(null);
    }
  });
}

function formatMinutes(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0 || minutes >= 60000) {
    return null;
  }
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

async function fetchBatteryWindows() {
  const res = await winHelper.request('battery', null, 5000);
  if (!res || !res.ok || !res.data) {
    // Keep last real battery reading instead of flashing fake 100% charging!
    return cachedBattery && cachedBattery.hasBattery ? cachedBattery : { ...DEFAULT_BATTERY };
  }
  const data = res.data;
  if (!data.hasBattery) {
    return cachedBattery && cachedBattery.hasBattery ? cachedBattery : { ...DEFAULT_BATTERY };
  }
  const pct = Number(data.percent);
  const watts = data.wattage === null || data.wattage === undefined ? null : Number(data.wattage);
  return {
    hasBattery: true,
    percent: Number.isFinite(pct) ? Math.min(100, Math.max(0, Math.round(pct))) : 100,
    charging: Boolean(data.charging),
    wattage: watts !== null && Number.isFinite(watts) ? watts : null,
    timeLeft: formatMinutes(data.minutesLeft),
  };
}

async function getBattery() {
  if (process.platform !== 'win32') {
    return { ...DEFAULT_BATTERY };
  }
  const now = Date.now();
  if (lastBatteryFetchAt > 0 && now - lastBatteryFetchAt < BATTERY_CACHE_MS) {
    return cachedBattery;
  }
  if (!batteryInFlight) {
    batteryInFlight = fetchBatteryWindows()
      .then((result) => {
        cachedBattery = result;
        lastBatteryFetchAt = Date.now();
        return result;
      })
      .finally(() => {
        batteryInFlight = null;
      });
  }
  return batteryInFlight;
}

async function getMetrics(options = {}) {
  const pingEnabled = Boolean(options && options.pingEnabled);
  if (!pingEnabled) {
    cancelActivePing();
  }
  const [cpu, pingMs, battery] = await Promise.all([
    getCpuPercent(),
    pingEnabled ? measurePingMs() : Promise.resolve(null),
    getBattery(),
  ]);

  return {
    cpu,
    ram: getRamPercent(),
    pingMs,
    battery,
    timestamp: Date.now(),
  };
}

module.exports = { getMetrics, measurePingMs, cancelActivePing };
