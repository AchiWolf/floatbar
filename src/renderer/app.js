/* ==========================================================================
   FloatBar v0.2 — Renderer Logic
   - Preserves v0.1 live pill countdown & widening fixes
   - Live album art + dominant color aura via 16x16 offscreen canvas
   - 3rd collapsed pill section for Scheduler / Notes (Latest / Pinned)
   - Expanded card Dashboard | Schedule switcher with focusable IPC
   - Magnetic drag-to-move with 5px drag threshold
   ========================================================================== */

(() => {
  const api = window.FloatBar || null;
  const MODES = ["default", "clear", "blur", "acrylic"];
  const DEMO_ORDER = ["charger", "track", "ping", "schedule"];
  const MAX_PING_SAMPLES = 20;
  const FOCUS_SECONDS = 25 * 60;
  const EVENT_DURATION_MS = 4000;
  const DEFAULT_AURA_RGB = "56, 189, 248";
  const STORAGE_KEY = "FloatBar.scheduler.v1";

  const $ = (id) => document.getElementById(id);
  const island = $("island");

  const els = {
    idleArt: $("idle-art"),
    idleDot: $("idle-status-dot"),
    idleClock: $("idle-clock"),
    idleWave: $("idle-wave"),
    idleBattIcon: $("idle-batt-icon"),
    idleBattPct: $("idle-batt-pct"),
    idleNoteSeg: $("idle-note-seg"),
    idleNoteIcon: $("idle-note-icon"),
    idleNoteText: $("idle-note-text"),

    eventBadge: $("event-badge"),
    eventTitle: $("event-title"),
    eventSubtitle: $("event-subtitle"),
    eventValue: $("event-value"),
    eventEq: $("event-eq"),
    eventBar: $("event-bar"),

    tabBtnDashboard: $("tab-btn-dashboard"),
    tabBtnSchedule: $("tab-btn-schedule"),
    tabBtnStyle: $("tab-btn-style"),
    glassOpacitySlider: $("glass-opacity-slider"),
    glassOpacityVal: $("glass-opacity-val"),
    btnAuraToggle: $("btn-aura-toggle"),
    btnSoundToggle: $("btn-sound-toggle"),
    btnPingToggle: $("btn-ping-toggle"),
    themeChips: Array.from(document.querySelectorAll(".theme-chip")),

    expClock: $("exp-clock"),
    expDate: $("exp-date"),
    expDot: $("exp-live-dot"),

    mediaCard: $("media-card"),
    mediaArtWrap: document.querySelector(".media-art-wrap"),
    mediaArt: $("media-art"),
    mediaEq: $("media-eq"),
    mediaTitle: $("media-title"),
    mediaArtist: $("media-artist"),
    btnPrev: $("btn-prev"),
    btnToggle: $("btn-toggle"),
    btnNext: $("btn-next"),
    iconPlay: $("icon-play"),
    iconPause: $("icon-pause"),

    segThumb: $("seg-thumb"),
    segButtons: Array.from(document.querySelectorAll("[data-mode]")),

    expBattIcon: $("exp-batt-icon"),
    expBattPct: $("exp-batt-pct"),
    expBattBadge: $("exp-batt-badge"),
    cpuBar: $("cpu-bar"),
    cpuVal: $("cpu-val"),
    ramBar: $("ram-bar"),
    ramVal: $("ram-val"),

    pingVal: $("ping-val"),
    pingSvg: $("ping-svg"),
    pingArea: $("ping-area"),
    pingLine: $("ping-line"),
    pingDot: $("ping-dot"),

    timerPill: $("timer-pill"),
    timerDisplay: $("timer-display"),
    btnTimerToggle: $("btn-timer-toggle"),
    btnTimerReset: $("btn-timer-reset"),
    timerIconPlay: $("timer-icon-play"),
    timerIconPause: $("timer-icon-pause"),

    btnTheme: $("btn-theme"),
    iconMoon: $("icon-moon"),
    iconSun: $("icon-sun"),
    btnDemo: $("btn-demo"),

    schedModeThumb: $("sched-mode-thumb"),
    schedModeButtons: Array.from(document.querySelectorAll(".sched-mode-btn")),
    schedForm: $("sched-form"),
    schedTitle: $("sched-title"),
    schedDue: $("sched-due"),
    schedCount: $("sched-count"),
    schedList: $("sched-list"),
  };

  // App State
  const state = {
    view: "idle", // "idle" | "event" | "expanded"
    tab: "dashboard", // "dashboard" | "schedule"
    theme: "dark",
    taskbarMode: "default",
    demoIndex: 0,
    isPointerDown: false,
    isHovered: false,
    isInputFocused: false,
    eventTimer: null,
    collapseTimer: null,
    lastPingAlertAt: 0,
    lastThumbUrl: "",
    rawAuraRgb: null,
    pingSamples: [],
    prevCharging: null,
    prevTrackKey: "",
    drag: {
      active: false,
      moved: false,
      startX: 0,
      startY: 0,
      offsetX: 0,
      offsetY: 0,
      pointerId: null,
    },
    metrics: {
      cpu: 0,
      ram: 0,
      pingMs: null,
      battery: {
        percent: 100,
        charging: false,
        wattage: null,
        timeLeft: null,
        hasBattery: true,
      },
    },
    media: {
      available: false,
      title: "",
      artist: "",
      isPlaying: false,
      app: "",
      thumbnail: null,
    },
    scheduler: {
      items: [],
      displayMode: "latest", // "latest" | "pinned"
      pinnedId: null,
    },
    focus: {
      remaining: FOCUS_SECONDS,
      running: false,
      interval: null,
    },
  };

  // Inline SVG icons
  const EVENT_ICONS = {
    charger: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.35 1.15a.6.6 0 0 1 .2.62L8.4 6.5h3.5a.6.6 0 0 1 .48.96l-5.7 7.4a.6.6 0 0 1-1.06-.5l1.15-4.86H3.3a.6.6 0 0 1-.48-.96l5.7-7.4a.6.6 0 0 1 .83-.1Z"/></svg>`,
    track: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M12.5 2.1a.6.6 0 0 1 .5.59v7.7a2.4 2.4 0 1 1-1.2-2.08V4.6L6.2 5.9v5.9a2.4 2.4 0 1 1-1.2-2.08V4.2a.6.6 0 0 1 .46-.58l6.8-1.5a.6.6 0 0 1 .24-.02Z"/></svg>`,
    ping: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8h2.5l1.6-4.2L8.1 12l2-5.4 1.4 1.4h3"/></svg>`,
    schedule: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3.2" width="11.6" height="10.6" rx="2"/><path d="M5.2 1.8v2.6M10.8 1.8v2.6M2.2 6.6h11.6"/></svg>`,
    timer: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8.6" r="5.4"/><path d="M8 5.6v3l2 1.2M6 1.8h4"/></svg>`,
  };

  const PIN_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9.8 2.2 4 4-1.2 1.2-1.1-.4L8.6 9.9l.4 1.6-1.2 1.2-2.5-2.5-2.8 2.8m0 0 .3-2.5 2.5-2.5L2.8 5.6 4 4.4l1.6.4L8.5 1.9l1.3.3Z"/></svg>`;
  const NOTE_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2.4"/><path d="M5.5 6.2h5M5.5 9.2h3.4"/></svg>`;
  const TRASH_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.2h10M6.2 4.2V3a1 1 0 0 1 1-1h1.6a1 1 0 0 1 1 1v1.2m1.8 0-.5 8.1a1.2 1.2 0 0 1-1.2 1.1H6.1a1.2 1.2 0 0 1-1.2-1.1L4.4 4.2"/></svg>`;
  const TIMER_ICON_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="var(--amber)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;display:block" aria-hidden="true"><circle cx="8" cy="8.5" r="5.5"/><path d="M8 5.6v3l2 1.2M6 1.8h4"/></svg>`;

  function batterySvg(percent, charging) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    const fillW = Math.max(1.5, (clamped / 100) * 11);
    let fillColor = "currentColor";
    if (charging) fillColor = "var(--emerald)";
    else if (clamped <= 20) fillColor = "var(--amber)";
    const bolt = charging
      ? `<path d="M8.8 2 6.2 5.6h2.1L7.3 9l2.7-3.8H7.9L8.8 2Z" fill="#0e1016" stroke="var(--emerald)" stroke-width="0.4"/>`
      : "";
    return `<svg viewBox="0 0 20 11" fill="none" aria-hidden="true">
      <rect x="0.75" y="0.9" width="15.5" height="9.2" rx="2.4" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.2"/>
      <rect x="2.9" y="2.8" width="${fillW.toFixed(1)}" height="5.4" rx="1.1" fill="${fillColor}"/>
      <path d="M17.8 3.6v3.8" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round"/>
      ${bolt}
    </svg>`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatCountdown(totalSec) {
    const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function formatDueShort(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
    if (sameDay) return `Today ${time}`;
    const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${day} ${time}`;
  }

  // ==========================================================================
  // Dynamic Album-Art Aura Sampling (offscreen 16x16 canvas)
  // ==========================================================================
  const auraCanvas = document.createElement("canvas");
  auraCanvas.width = 16;
  auraCanvas.height = 16;
  const auraCtx = auraCanvas.getContext("2d", { willReadFrequently: true });

  function setAuraRgb(rgbString) {
    document.documentElement.style.setProperty("--aura-rgb", rgbString || DEFAULT_AURA_RGB);
  }

  function applyThemeAwareAura() {
    if (!Array.isArray(state.rawAuraRgb)) {
      setAuraRgb(DEFAULT_AURA_RGB);
      return;
    }
    let [r, g, b] = state.rawAuraRgb;
    if (state.theme === "light") {
      // Darken pale/white covers so accent icons, eq bars, and active pins stay legible on Light Ceramic
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 155) {
        const scale = 135 / lum;
        r = Math.max(20, Math.round(r * scale));
        g = Math.max(20, Math.round(g * scale));
        b = Math.max(20, Math.round(b * scale));
      }
    } else {
      // Lift overly dark averages so the glass rim stays luminous in Dark Obsidian
      const avg = (r + g + b) / 3;
      if (avg < 85) {
        const lift = 85 / Math.max(avg, 1);
        r = Math.min(255, Math.round(r * lift));
        g = Math.min(255, Math.round(g * lift));
        b = Math.min(255, Math.round(b * lift));
      }
    }
    setAuraRgb(`${r}, ${g}, ${b}`);
  }

  function sampleAuraFromImage(src) {
    if (!src || !auraCtx) {
      state.rawAuraRgb = null;
      applyThemeAwareAura();
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        auraCtx.clearRect(0, 0, 16, 16);
        auraCtx.drawImage(img, 0, 0, 16, 16);
        const { data } = auraCtx.getImageData(0, 0, 16, 16);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weight = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 120) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          // Prefer vibrant mid-brightness pixels
          const w = 0.25 + sat * 1.8 * (1 - Math.abs(lum - 0.55));
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weight += w;
        }

        if (weight > 0) {
          state.rawAuraRgb = [
            Math.round(rSum / weight),
            Math.round(gSum / weight),
            Math.round(bSum / weight),
          ];
        } else {
          state.rawAuraRgb = null;
        }
        applyThemeAwareAura();
      } catch {
        state.rawAuraRgb = null;
        applyThemeAwareAura();
      }
    };
    img.onerror = () => {
      state.rawAuraRgb = null;
      applyThemeAwareAura();
    };
    img.src = src;
  }

  // ==========================================================================
  // State Transitions & Tabs
  // ==========================================================================
  function setIslandState(next) {
    if (state.view === next) return;
    state.view = next;
    island.classList.remove("state-idle", "state-event", "state-expanded");
    island.classList.add(`state-${next}`);

    if (next !== "event" && state.eventTimer) {
      clearTimeout(state.eventTimer);
      state.eventTimer = null;
    }

    if (next === "expanded" && state.collapseTimer) {
      clearTimeout(state.collapseTimer);
      state.collapseTimer = null;
    }

    if (next !== "expanded") {
      state.isInputFocused = false;
      els.schedTitle?.blur();
      els.schedDue?.blur();
      api?.setFocusable?.(false);
    } else if (state.tab === "schedule") {
      api?.setFocusable?.(true);
      setTimeout(() => {
        if (state.view === "expanded" && state.tab === "schedule") {
          els.schedTitle?.focus();
        }
      }, 80);
    }

    if (api && typeof api.setExpanded === "function") {
      api.setExpanded(next === "expanded");
    }
  }

  const VALID_THEMES = ["dark", "light", "sakura", "neon", "matcha", "solar"];
  const APPEARANCE_KEY = "FloatBar_appearance_v1";
  const DEFAULT_AURA_BY_THEME = {
    dark: [56, 189, 248],
    light: [2, 132, 199],
    sakura: [244, 114, 182],
    neon: [34, 211, 238],
    matcha: [74, 138, 92],
    solar: [251, 146, 60],
  };

  function setActiveTab(tab) {
    const next = tab === "style" ? "style" : "dashboard";
    state.tab = next;
    island.classList.toggle("tab-dashboard", next === "dashboard");
    island.classList.toggle("tab-schedule", false);
    island.classList.toggle("tab-style", next === "style");
    els.tabBtnDashboard.classList.toggle("is-active", next === "dashboard");
    els.tabBtnSchedule?.classList.toggle("is-active", false);
    els.tabBtnStyle?.classList.toggle("is-active", next === "style");
    els.tabBtnDashboard.setAttribute("aria-selected", String(next === "dashboard"));
    els.tabBtnSchedule?.setAttribute("aria-selected", "false");
    els.tabBtnStyle?.setAttribute("aria-selected", String(next === "style"));
    state.isInputFocused = false;
  }

  function showEventMorph(type, payload = {}) {
    if (state.view === "expanded" && !payload.force) return;

    if (state.eventTimer) {
      clearTimeout(state.eventTimer);
      state.eventTimer = null;
    }

    els.eventBadge.className = "event-badge";
    els.eventBar.className = "event-bar";
    els.eventEq.classList.remove("is-active");

    if (type === "charger") {
      const watts = payload.wattage ?? state.metrics.battery?.wattage ?? 65;
      els.eventBadge.classList.add("badge-charger");
      els.eventBadge.innerHTML = EVENT_ICONS.charger;
      els.eventTitle.textContent = "Charger Connected";
      els.eventSubtitle.textContent = watts >= 45 ? "Fast USB-PD charging" : "Standard AC power";
      els.eventValue.textContent = `${Math.round(watts)}W`;
      els.eventBar.classList.add("bar-emerald");
      els.eventBar.style.width = `${Math.max(25, Math.min(100, Math.round((watts / 100) * 100)))}%`;
    } else if (type === "track") {
      const title = payload.title || state.media.title || "Midnight Glass";
      const artist = payload.artist || state.media.artist || "Demo Studio";
      els.eventBadge.classList.add("badge-track");
      els.eventBadge.innerHTML = EVENT_ICONS.track;
      els.eventTitle.textContent = title;
      els.eventSubtitle.textContent = artist;
      els.eventValue.textContent = "Playing";
      els.eventEq.classList.add("is-active");
      els.eventBar.classList.add("bar-cyan");
      els.eventBar.style.width = "68%";
    } else if (type === "schedule") {
      const title = payload.title || payload.item?.title || "Scheduled Reminder";
      const dueStr = formatDueShort(payload.dueAt || payload.item?.dueAt) || "Due now";
      els.eventBadge.classList.add("badge-schedule");
      els.eventBadge.innerHTML = EVENT_ICONS.schedule;
      els.eventTitle.textContent = title;
      els.eventSubtitle.textContent = dueStr;
      els.eventValue.textContent = "Now";
      els.eventBar.classList.add("bar-indigo");
      els.eventBar.style.width = "100%";
    } else if (type === "timer") {
      els.eventBadge.classList.add("badge-timer");
      els.eventBadge.innerHTML = EVENT_ICONS.timer;
      els.eventTitle.textContent = "Focus Complete";
      els.eventSubtitle.textContent = "Take a short break";
      els.eventValue.textContent = "Done";
      els.eventBar.classList.add("bar-emerald");
      els.eventBar.style.width = "100%";
    } else {
      const ms = payload.pingMs ?? state.metrics.pingMs ?? 148;
      els.eventBadge.classList.add("badge-ping");
      els.eventBadge.innerHTML = EVENT_ICONS.ping;
      els.eventTitle.textContent = "Latency Spike";
      els.eventSubtitle.textContent = ms >= 160 ? "High jitter detected" : "Elevated network ping";
      els.eventValue.textContent = `${Math.round(ms)} ms`;
      els.eventBar.classList.add("bar-amber");
      els.eventBar.style.width = `${Math.max(32, Math.min(100, Math.round((ms / 220) * 100)))}%`;
    }

    setIslandState("event");
    state.eventTimer = setTimeout(() => {
      state.eventTimer = null;
      if (state.view === "event") {
        setIslandState("idle");
      }
    }, EVENT_DURATION_MS);
  }

  // ==========================================================================
  // Scheduler / Notes Helpers (3rd Collapsed Segment + Schedule Tab)
  // ==========================================================================
  function getActiveScheduleItem() {
    const { items, displayMode, pinnedId } = state.scheduler;
    if (!Array.isArray(items) || items.length === 0) return null;
    if (displayMode === "pinned" && pinnedId) {
      const pinned = items.find((it) => it.id === pinnedId);
      if (pinned) return pinned;
    }
    // Latest item (highest createdAt or last in array)
    return items
      .slice()
      .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  }

  function loadLocalScheduler() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items)) return parsed;
    } catch {}
    return null;
  }

  function saveLocalScheduler() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.scheduler));
    } catch {}
  }

  function applyScheduler(next) {
    if (!next || typeof next !== "object") return;
    state.scheduler = {
      items: Array.isArray(next.items) ? next.items : [],
      displayMode: next.displayMode === "pinned" ? "pinned" : "latest",
      pinnedId: next.pinnedId || null,
    };
    renderScheduler();
    updateIdleLivePill();
  }

  function renderScheduler() {
    if (!els.schedModeThumb || !els.schedCount || !els.schedList) return;
    const { items, displayMode, pinnedId } = state.scheduler;
    const isPinnedMode = displayMode === "pinned";

    els.schedModeThumb.style.transform = isPinnedMode ? "translateX(100%)" : "translateX(0%)";
    els.schedModeButtons.forEach((btn) => {
      const active = btn.dataset.schedMode === displayMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });

    els.schedCount.textContent = String(items.length);

    if (!items.length) {
      els.schedList.innerHTML = `<div class="sched-empty">No notes yet.<br/>Add one to show a 3rd pill section.</div>`;
      return;
    }

    const sorted = items
      .slice()
      .sort((a, b) => {
        if (a.id === pinnedId) return -1;
        if (b.id === pinnedId) return 1;
        return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
      });

    els.schedList.innerHTML = sorted
      .map((item) => {
        const pinned = item.id === pinnedId;
        const dueLabel = formatDueShort(item.dueAt);
        return `<div class="sched-item ${pinned ? "is-pinned" : ""}" data-id="${escapeHtml(item.id)}">
          <div class="sched-item-body">
            <div class="sched-item-title">${escapeHtml(item.title)}</div>
            ${dueLabel ? `<div class="sched-item-due tnum">${escapeHtml(dueLabel)}</div>` : ""}
          </div>
          <div class="sched-item-actions">
            <button class="sched-act-btn pin ${pinned ? "is-pinned" : ""}" type="button" data-action="pin" data-id="${escapeHtml(item.id)}" title="${pinned ? "Unpin" : "Pin to pill"}" aria-label="Pin item">
              ${PIN_SVG}
            </button>
            <button class="sched-act-btn del" type="button" data-action="delete" data-id="${escapeHtml(item.id)}" title="Delete" aria-label="Delete item">
              ${TRASH_SVG}
            </button>
          </div>
        </div>`;
      })
      .join("");
  }

  // ==========================================================================
  // Render Helpers (Preserving v0.1 live pill countdown + widening fixes)
  // ==========================================================================
  function updateIdleLivePill() {
    const hasMedia = Boolean(state.media.available && state.media.isPlaying && state.media.title);
    const hasTimer = Boolean(state.focus.running);
    const activeNote = null;
    const hasNote = false;

    island.classList.toggle("has-media", hasMedia);
    island.classList.toggle("has-timer", hasTimer);
    island.classList.toggle("has-note", hasNote);

    const now = new Date();
    const wallClock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const countdownText = formatCountdown(state.focus.remaining);

    // Idle Album Art thumbnail when media has thumbnail
    const showIdleArt = Boolean(hasMedia && state.media.thumbnail);
    els.idleArt.classList.toggle("hidden", !showIdleArt);
    els.idleDot.classList.toggle("hidden", showIdleArt);
    if (showIdleArt && els.idleArt.getAttribute("src") !== state.media.thumbnail) {
      els.idleArt.setAttribute("src", state.media.thumbnail);
    }

    // Left glass half: Track title (if music playing) > Countdown (if timer running) > Wall clock
    els.idleClock.classList.remove("is-track", "is-timer");
    if (hasMedia) {
      els.idleClock.textContent = state.media.title;
      els.idleClock.classList.add("is-track");
    } else if (hasTimer) {
      els.idleClock.textContent = countdownText;
      els.idleClock.classList.add("is-timer");
    } else {
      els.idleClock.textContent = wallClock;
    }

    // Middle matte half: Countdown (if both music AND timer active) > Battery %
    els.idleBattPct.classList.remove("is-timer");
    if (hasMedia && hasTimer) {
      els.idleBattIcon.innerHTML = TIMER_ICON_SVG;
      els.idleBattPct.textContent = countdownText;
      els.idleBattPct.classList.add("is-timer");
    } else {
      const pct = Math.max(0, Math.min(100, Math.round(Number(state.metrics.battery?.percent ?? 100))));
      const charging = Boolean(state.metrics.battery?.charging);
      els.idleBattIcon.innerHTML = batterySvg(pct, charging);
      els.idleBattPct.textContent = `${pct}%`;
    }

    // 3rd right segment disabled (removed with Schedule tab)
    if (els.idleNoteText && hasNote) {
      const isPinned = activeNote.id === state.scheduler.pinnedId;
      els.idleNoteIcon.innerHTML = isPinned ? PIN_SVG : NOTE_SVG;
      const truncated = activeNote.title.length > 18
        ? `${activeNote.title.slice(0, 17).trimEnd()}…`
        : activeNote.title;
      els.idleNoteText.textContent = truncated;
    } else if (els.idleNoteText) {
      els.idleNoteText.textContent = "";
    }

    if (hasTimer) {
      els.idleDot.className = `status-dot dot-timer${showIdleArt ? " hidden" : ""}`;
    } else {
      renderStatusDots();
    }
  }

  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    els.expClock.textContent = `${hh}:${mm}`;
    els.expDate.textContent = now.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    updateIdleLivePill();
  }

  function renderStatusDots() {
    const batt = state.metrics.battery || {};
    const ping = state.metrics.pingMs;
    let cls = "dot-ok";
    if (typeof ping === "number" && ping >= 120) cls = "dot-warn";
    else if (batt.charging) cls = "dot-charging";
    else if (batt.hasBattery && batt.percent <= 18) cls = "dot-warn";

    const hideIdle = els.idleDot.classList.contains("hidden");
    els.idleDot.className = `status-dot ${cls}${hideIdle ? " hidden" : ""}`;
    els.expDot.className = `status-dot ${cls}`;
  }

  function renderSparkline() {
    const samples = state.pingSamples;
    const W = 176;
    const H = 30;
    const padY = 4;

    if (!samples.length) {
      els.pingLine.setAttribute("points", `0,${H / 2} ${W},${H / 2}`);
      els.pingArea.setAttribute("points", `0,${H} ${W},${H}`);
      els.pingDot.setAttribute("cx", String(W));
      els.pingDot.setAttribute("cy", String(H / 2));
      return;
    }

    const maxVal = Math.max(60, ...samples, 1);
    const step = samples.length > 1 ? W / (samples.length - 1) : W;
    const coords = samples.map((val, idx) => {
      const x = samples.length > 1 ? idx * step : W;
      const norm = val / maxVal;
      const y = H - padY - norm * (H - padY * 2);
      return [x, Math.max(2, Math.min(H - 2, y))];
    });

    const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const firstX = coords[0][0].toFixed(1);
    const lastPt = coords[coords.length - 1];
    els.pingLine.setAttribute("points", linePts);
    els.pingArea.setAttribute("points", `${firstX},${H} ${linePts} ${lastPt[0].toFixed(1)},${H}`);
    els.pingDot.setAttribute("cx", lastPt[0].toFixed(1));
    els.pingDot.setAttribute("cy", lastPt[1].toFixed(1));
  }

  function applyMetrics(data) {
    if (!data || typeof data !== "object") return;

    const prevCharging = state.prevCharging;
    const nextBatt = { ...state.metrics.battery, ...(data.battery || {}) };
    const cpu = Math.max(0, Math.min(100, Math.round(Number(data.cpu) || 0)));
    const ram = Math.max(0, Math.min(100, Math.round(Number(data.ram) || 0)));
    const pingMs =
      data.pingMs === null || data.pingMs === undefined || Number.isNaN(Number(data.pingMs))
        ? null
        : Math.max(1, Math.round(Number(data.pingMs)));

    state.metrics = { cpu, ram, pingMs, battery: nextBatt };

    const pct = Math.max(0, Math.min(100, Math.round(Number(nextBatt.percent ?? 100))));
    const charging = Boolean(nextBatt.charging);
    els.expBattIcon.innerHTML = batterySvg(pct, charging);
    els.expBattPct.textContent = `${pct}%`;

    els.expBattBadge.className = "pill-badge";
    if (!nextBatt.hasBattery) {
      els.expBattBadge.classList.add("badge-neutral");
      els.expBattBadge.textContent = "AC Power";
    } else if (charging) {
      els.expBattBadge.classList.add("badge-charging");
      els.expBattBadge.textContent =
        nextBatt.wattage && nextBatt.wattage > 0 ? `⚡ ${Math.round(nextBatt.wattage)}W` : "⚡ Charging";
    } else if (pct <= 20) {
      els.expBattBadge.classList.add("badge-low");
      els.expBattBadge.textContent = nextBatt.timeLeft || "Low";
    } else {
      els.expBattBadge.classList.add("badge-neutral");
      els.expBattBadge.textContent = nextBatt.timeLeft || "Battery";
    }

    els.cpuBar.style.width = `${cpu}%`;
    els.cpuVal.textContent = `${cpu}%`;
    els.cpuBar.classList.toggle("is-warn", cpu >= 70 && cpu < 85);
    els.cpuBar.classList.toggle("is-crit", cpu >= 85);
    els.cpuVal.classList.toggle("is-warn", cpu >= 70 && cpu < 85);
    els.cpuVal.classList.toggle("is-crit", cpu >= 85);

    els.ramBar.style.width = `${ram}%`;
    els.ramVal.textContent = `${ram}%`;
    els.ramBar.classList.toggle("is-warn", ram >= 70 && ram < 85);
    els.ramBar.classList.toggle("is-crit", ram >= 85);
    els.ramVal.classList.toggle("is-warn", ram >= 70 && ram < 85);
    els.ramVal.classList.toggle("is-crit", ram >= 85);

    if (pingMs !== null) {
      state.pingSamples.push(pingMs);
      if (state.pingSamples.length > MAX_PING_SAMPLES) state.pingSamples.shift();
      els.pingVal.textContent = `${pingMs} ms`;
      let pCls = "ping-good";
      if (pingMs >= 120) pCls = "ping-bad";
      else if (pingMs >= 50) pCls = "ping-mid";
      els.pingVal.className = `ping-val tnum ${pCls}`;
      els.pingSvg.className.baseVal = `ping-svg ${pCls}`;
    } else {
      els.pingVal.textContent = state.pingEnabled ? "-- ms" : "Off";
      els.pingVal.className = "ping-val tnum ping-off";
      els.pingSvg.className.baseVal = "ping-svg ping-off";
    }

    renderSparkline();
    updateIdleLivePill();

    if (prevCharging === false && charging === true && nextBatt.hasBattery) {
      playSound("charge");
      showEventMorph("charger", { wattage: nextBatt.wattage });
    } else if (
      pingMs !== null &&
      pingMs >= 120 &&
      Date.now() - state.lastPingAlertAt > 15000
    ) {
      state.lastPingAlertAt = Date.now();
      showEventMorph("ping", { pingMs });
    }
    state.prevCharging = charging;
  }

  function applyMedia(data) {
    if (!data || typeof data !== "object") return;
    const thumbnail = typeof data.thumbnail === "string" && data.thumbnail.startsWith("data:image/")
      ? data.thumbnail
      : null;

    const next = {
      available: Boolean(data.available),
      title: String(data.title || "").trim(),
      artist: String(data.artist || "").trim(),
      isPlaying: Boolean(data.isPlaying),
      app: String(data.app || "").trim(),
      thumbnail,
    };

    const trackKey = `${next.title}::${next.artist}`;
    const hadTrack = state.prevTrackKey !== "";
    state.media = next;

    const hasTrack = next.available && next.title.length > 0;
    els.mediaCard.classList.toggle("is-idle", !hasTrack);
    els.mediaTitle.textContent = hasTrack ? next.title : "Nothing playing";
    els.mediaArtist.textContent = hasTrack
      ? next.artist || next.app || "Now playing"
      : "Start media to control";

    const hasArt = Boolean(hasTrack && next.thumbnail);
    els.mediaArtWrap.classList.toggle("has-art", hasArt);
    els.mediaArt.classList.toggle("hidden", !hasArt);
    if (hasArt && els.mediaArt.getAttribute("src") !== next.thumbnail) {
      els.mediaArt.setAttribute("src", next.thumbnail);
    }

    // Update dynamic aura color only when thumbnail actually changes
    const nextThumbKey = hasArt ? next.thumbnail : "";
    if (nextThumbKey !== state.lastThumbUrl) {
      state.lastThumbUrl = nextThumbKey;
      sampleAuraFromImage(hasArt ? next.thumbnail : null);
    }

    els.mediaEq.classList.toggle("is-active", hasTrack && next.isPlaying);
    els.idleWave.classList.toggle("is-playing", hasTrack && next.isPlaying);
    els.iconPlay.classList.toggle("hidden", next.isPlaying);
    els.iconPause.classList.toggle("hidden", !next.isPlaying);
    updateIdleLivePill();

    if (hasTrack && next.isPlaying && hadTrack && trackKey !== state.prevTrackKey) {
      showEventMorph("track", { title: next.title, artist: next.artist });
    }
    if (hasTrack) state.prevTrackKey = trackKey;
  }

  function applyTaskbarMode(mode) {
    const valid = MODES.includes(mode) ? mode : "default";
    state.taskbarMode = valid;
    const idx = MODES.indexOf(valid);
    els.segThumb.style.transform = `translateX(${idx * 100}%)`;
    els.segButtons.forEach((btn) => {
      const active = btn.dataset.mode === valid;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }

  function applyAppearance(patch = {}) {
    if (typeof patch.theme === "string" && VALID_THEMES.includes(patch.theme)) {
      state.theme = patch.theme;
      document.documentElement.setAttribute("data-theme", patch.theme);
      const isLightLike = patch.theme === "light" || patch.theme === "matcha";
      els.iconMoon.classList.toggle("hidden", isLightLike);
      els.iconSun.classList.toggle("hidden", !isLightLike);
      els.themeChips.forEach((chip) => {
        const active = chip.dataset.themeId === patch.theme;
        chip.classList.toggle("is-active", active);
        chip.setAttribute("aria-checked", String(active));
      });
    }
    if (patch.glassOpacity !== undefined) {
      const val = Math.max(20, Math.min(96, Math.round(Number(patch.glassOpacity) || 74)));
      state.glassOpacity = val;
      document.documentElement.style.setProperty("--glass-alpha", (val / 100).toFixed(2));
      if (els.glassOpacitySlider) {
        els.glassOpacitySlider.value = String(val);
        const pct = Math.round(((val - 20) / (96 - 20)) * 100);
        els.glassOpacitySlider.style.setProperty("--slider-pct", `${pct}%`);
      }
      if (els.glassOpacityVal) els.glassOpacityVal.textContent = `${val}%`;
    }
    if (typeof patch.auraEnabled === "boolean") {
      state.auraEnabled = patch.auraEnabled;
      if (els.btnAuraToggle) {
        els.btnAuraToggle.classList.toggle("is-on", patch.auraEnabled);
        els.btnAuraToggle.setAttribute("aria-checked", String(patch.auraEnabled));
      }
    }
    if (typeof patch.soundEnabled === "boolean") {
      state.soundEnabled = patch.soundEnabled;
      if (els.btnSoundToggle) {
        els.btnSoundToggle.classList.toggle("is-on", patch.soundEnabled);
        els.btnSoundToggle.setAttribute("aria-checked", String(patch.soundEnabled));
      }
    }
    if (typeof patch.pingEnabled === "boolean") {
      state.pingEnabled = patch.pingEnabled;
      if (els.btnPingToggle) {
        els.btnPingToggle.classList.toggle("is-on", patch.pingEnabled);
        els.btnPingToggle.setAttribute("aria-checked", String(patch.pingEnabled));
      }
      if (!patch.pingEnabled) {
        state.pingSamples = [];
        els.pingVal.textContent = "Off";
        els.pingVal.className = "ping-val tnum ping-off";
        els.pingSvg.className.baseVal = "ping-svg ping-off";
        renderSparkline();
      }
    }
    if (state.auraEnabled === false) {
      const base = DEFAULT_AURA_BY_THEME[state.theme] || [56, 189, 248];
      document.documentElement.style.setProperty("--aura-rgb", `${base[0]}, ${base[1]}, ${base[2]}`);
    } else if (state.rawAuraRgb) {
      applyThemeAwareAura();
    } else {
      const base = DEFAULT_AURA_BY_THEME[state.theme] || [56, 189, 248];
      document.documentElement.style.setProperty("--aura-rgb", `${base[0]}, ${base[1]}, ${base[2]}`);
    }
  }

  // ==========================================================================
  // Synthesized Web Audio Micro-Sounds (0 KB external assets!)
  // ==========================================================================
  let audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playSound(kind) {
    if (state.soundEnabled === false) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    try {
      if (kind === "charge") {
        // Warm rising two-note MagSafe-style crystal chime
        [523.25, 783.99].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = i === 0 ? "sine" : "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.085);
          gain.gain.setValueAtTime(0.0001, now + i * 0.085);
          gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.09 : 0.06, now + i * 0.085 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.55);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + i * 0.085);
          osc.stop(now + i * 0.085 + 0.58);
        });
      } else if (kind === "timer") {
        // Soft resonant singing-bowl fade
        [440, 659.25].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.08 : 0.045, now + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 1.3);
        });
      } else if (kind === "tick") {
        // Ultra-soft liquid glass micro-tick (~35ms)
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.032);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.038, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.04);
      } else if (kind === "snap") {
        // Subtle cushioned magnetic thock
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(92, now + 0.045);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.055, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.055);
      }
    } catch {}
  }

  function persistAppearance(patch) {
    applyAppearance(patch);
    if (api?.setAppearance) {
      api.setAppearance(patch);
    } else {
      try {
        localStorage.setItem(
          APPEARANCE_KEY,
          JSON.stringify({
            theme: state.theme,
            glassOpacity: state.glassOpacity ?? 74,
            auraEnabled: state.auraEnabled !== false,
            soundEnabled: state.soundEnabled !== false,
            pingEnabled: Boolean(state.pingEnabled),
          })
        );
      } catch {}
    }
  }

  function applyTheme(theme) {
    const next = VALID_THEMES.includes(theme) ? theme : "dark";
    applyAppearance({ theme: next });
  }

  // ==========================================================================
  // Focus Timer (25m)
  // ==========================================================================
  function renderTimer() {
    els.timerDisplay.textContent = formatCountdown(state.focus.remaining);
    els.timerPill.classList.toggle("is-running", state.focus.running);
    els.timerIconPlay.classList.toggle("hidden", state.focus.running);
    els.timerIconPause.classList.toggle("hidden", !state.focus.running);
    updateIdleLivePill();
  }

  function toggleTimer() {
    if (state.focus.running) {
      clearInterval(state.focus.interval);
      state.focus.interval = null;
      state.focus.running = false;
    } else {
      if (state.focus.remaining <= 0) state.focus.remaining = FOCUS_SECONDS;
      state.focus.running = true;
      state.focus.interval = setInterval(() => {
        if (state.focus.remaining > 0) {
          state.focus.remaining -= 1;
          renderTimer();
        } else {
          clearInterval(state.focus.interval);
          state.focus.interval = null;
          state.focus.running = false;
          renderTimer();
          playSound("timer");
          showEventMorph("timer", { force: false });
        }
      }, 1000);
    }
    renderTimer();
  }

  function resetTimer() {
    if (state.focus.interval) {
      clearInterval(state.focus.interval);
      state.focus.interval = null;
    }
    state.focus.running = false;
    state.focus.remaining = FOCUS_SECONDS;
    renderTimer();
  }

  // ==========================================================================
  // Magnetic Drag-to-Move & Click-Through IPC
  // ==========================================================================
  function triggerDemoCycle(explicitType, payloadObj) {
    const type = explicitType || DEMO_ORDER[state.demoIndex % DEMO_ORDER.length];
    state.demoIndex += 1;

    if (type === "charger") {
      showEventMorph("charger", { wattage: 65, force: true });
    } else if (type === "track") {
      showEventMorph("track", {
        title: state.media.title || "Glass Horizon",
        artist: state.media.artist || "Ambient Studio",
        force: true,
      });
    } else if (type === "schedule") {
      showEventMorph("schedule", {
        title: payloadObj?.title || getActiveScheduleItem()?.title || "Standup in 5m",
        dueAt: payloadObj?.dueAt || getActiveScheduleItem()?.dueAt || null,
        force: true,
      });
    } else {
      showEventMorph("ping", { pingMs: 146, force: true });
    }
  }

  function setIgnoreMouse(ignore) {
    if (api && typeof api.setIgnoreMouseEvents === "function") {
      api.setIgnoreMouseEvents(Boolean(ignore));
    }
  }

  function isInteractiveTarget(el) {
    return Boolean(el?.closest("button, input, textarea, select, label, a"));
  }

  island.addEventListener("mouseenter", () => {
    state.isHovered = true;
    if (state.collapseTimer) {
      clearTimeout(state.collapseTimer);
      state.collapseTimer = null;
    }
    setIgnoreMouse(false);
  });

  island.addEventListener("mouseleave", () => {
    state.isHovered = false;
    if (!state.isPointerDown && !state.drag.active) {
      setIgnoreMouse(true);
    }
    if (state.view === "expanded" && !state.isInputFocused) {
      state.collapseTimer = setTimeout(() => {
        state.collapseTimer = null;
        if (!state.isHovered && !state.isPointerDown && !state.isInputFocused && state.view === "expanded") {
          setIslandState("idle");
        }
      }, 240);
    }
  });

  island.addEventListener("pointerdown", (e) => {
    state.isPointerDown = true;
    if (e.button !== 0 || isInteractiveTarget(e.target)) return;

    state.drag.active = true;
    state.drag.moved = false;
    state.drag.startX = e.screenX;
    state.drag.startY = e.screenY;
    state.drag.offsetX = e.screenX - window.screenX;
    state.drag.offsetY = e.screenY - window.screenY;
    state.drag.pointerId = e.pointerId;
  });

  window.addEventListener("pointermove", (e) => {
    if (!state.drag.active) return;
    const dx = Math.abs(e.screenX - state.drag.startX);
    const dy = Math.abs(e.screenY - state.drag.startY);
    if (!state.drag.moved && dx <= 5 && dy <= 5) return;

    if (!state.drag.moved) {
      state.drag.moved = true;
      island.classList.add("is-dragging");
      try {
        island.setPointerCapture?.(state.drag.pointerId);
      } catch {}
    }

    api?.dragMove?.({
      screenX: e.screenX,
      screenY: e.screenY,
      offsetX: state.drag.offsetX,
      offsetY: state.drag.offsetY,
    });
  });

  function finishPointerInteraction() {
    const wasDragging = state.drag.active && state.drag.moved;
    state.isPointerDown = false;
    if (wasDragging) {
      island.classList.remove("is-dragging");
      try {
        if (state.drag.pointerId !== null) {
          island.releasePointerCapture?.(state.drag.pointerId);
        }
      } catch {}
      api?.dragEnd?.();
      playSound("snap");
      // Keep moved=true through the synchronous click event that follows pointerup
      setTimeout(() => {
        state.drag.moved = false;
      }, 40);
    } else {
      state.drag.moved = false;
    }
    state.drag.active = false;
    state.drag.pointerId = null;

    if (!state.isHovered && !state.isInputFocused) {
      setIgnoreMouse(true);
    }
  }

  window.addEventListener("pointerup", finishPointerInteraction);
  window.addEventListener("pointercancel", finishPointerInteraction);
  window.addEventListener("blur", finishPointerInteraction);

  island.addEventListener("click", (e) => {
    if (state.drag.moved) return;
    if (isInteractiveTarget(e.target)) return;
    if (state.view === "idle" || state.view === "event") {
      setIslandState("expanded");
    }
  });

  island.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.isInputFocused) {
        els.schedTitle?.blur();
        els.schedDue?.blur();
        return;
      }
      if (state.view !== "idle") setIslandState("idle");
    } else if ((e.key === "Enter" || e.key === " ") && state.view === "idle") {
      e.preventDefault();
      setIslandState("expanded");
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !state.isInputFocused && state.view !== "idle") {
      setIslandState("idle");
    }
  });

  // Tab switcher (Dashboard | Style)
  els.tabBtnDashboard.addEventListener("click", () => setActiveTab("dashboard"));
  els.tabBtnSchedule?.addEventListener("click", () => setActiveTab("dashboard"));

  // Focusable IPC for text inputs inside Schedule tab
  // NOTE: Do NOT call setFocusable(false) on individual input blur — that breaks datetime-local
  // popups and tabbing between inputs. Focusability is released on Dashboard switch or collapse.
  [els.schedTitle, els.schedDue].forEach((input) => {
    if (!input) return;
    input.addEventListener("pointerdown", () => {
      state.isInputFocused = true;
      api?.setFocusable?.(true);
    });
    input.addEventListener("focus", () => {
      state.isInputFocused = true;
      if (state.collapseTimer) {
        clearTimeout(state.collapseTimer);
        state.collapseTimer = null;
      }
      api?.setFocusable?.(true);
    });
    input.addEventListener("blur", () => {
      setTimeout(() => {
        const stillFocused =
          document.activeElement === els.schedTitle || document.activeElement === els.schedDue;
        if (!stillFocused) {
          state.isInputFocused = false;
        }
      }, 60);
    });
  });

  // Scheduler mode toggle (Latest / Pinned)
  els.schedModeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.schedMode === "pinned" ? "pinned" : "latest";
      state.scheduler.displayMode = mode;
      renderScheduler();
      updateIdleLivePill();
      if (api?.setSchedulerMode) {
        Promise.resolve(api.setSchedulerMode(mode)).catch(() => {});
      } else {
        saveLocalScheduler();
      }
    });
  });

  // Parse custom inline reminder time ("HH:MM" or "YYYY-MM-DD HH:MM") -> ISO string or null
  function parseInlineDue(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;
    const hm = text.match(/^(\d{1,2}):(\d{2})$/);
    if (hm) {
      const h = Number(hm[1]);
      const m = Number(hm[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        const d = new Date();
        d.setHours(h, m, 0, 0);
        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
        return d.toISOString();
      }
    }
    const parsed = new Date(text.replace(" ", "T"));
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
    return null;
  }

  // Quick reminder offset chips (+15m / +1h) — no native OS popup!
  document.querySelectorAll(".due-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const mins = Number(chip.dataset.offsetMin) || 15;
      const target = new Date(Date.now() + mins * 60000);
      const hh = String(target.getHours()).padStart(2, "0");
      const mm = String(target.getMinutes()).padStart(2, "0");
      if (els.schedDue) els.schedDue.value = `${hh}:${mm}`;
      els.schedTitle?.focus();
    });
  });

  // Scheduler quick-add form (removed with Schedule tab)
  els.schedForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = String(els.schedTitle.value || "").trim();
    if (!title) return;
    const dueVal = parseInlineDue(els.schedDue.value);
    const newItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      dueAt: dueVal,
      createdAt: Date.now(),
    };
    els.schedTitle.value = "";
    els.schedDue.value = "";

    if (api?.saveSchedulerItem) {
      Promise.resolve(api.saveSchedulerItem(newItem))
        .then((res) => {
          if (res && Array.isArray(res.items)) applyScheduler(res);
        })
        .catch(() => {});
    } else {
      state.scheduler.items.push(newItem);
      saveLocalScheduler();
      renderScheduler();
      updateIdleLivePill();
    }
  });

  // Scheduler list pin / delete actions
  els.schedList?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === "pin") {
      const nextPin = state.scheduler.pinnedId === id ? null : id;
      if (api?.pinSchedulerItem) {
        Promise.resolve(api.pinSchedulerItem(nextPin))
          .then((res) => {
            if (res && Array.isArray(res.items)) applyScheduler(res);
          })
          .catch(() => {});
      } else {
        state.scheduler.pinnedId = nextPin;
        if (nextPin) state.scheduler.displayMode = "pinned";
        saveLocalScheduler();
        renderScheduler();
        updateIdleLivePill();
      }
    } else if (action === "delete") {
      if (api?.deleteSchedulerItem) {
        Promise.resolve(api.deleteSchedulerItem(id))
          .then((res) => {
            if (res && Array.isArray(res.items)) applyScheduler(res);
          })
          .catch(() => {});
      } else {
        state.scheduler.items = state.scheduler.items.filter((it) => it.id !== id);
        if (state.scheduler.pinnedId === id) state.scheduler.pinnedId = null;
        saveLocalScheduler();
        renderScheduler();
        updateIdleLivePill();
      }
    }
  });

  // Media Buttons
  els.btnPrev.addEventListener("click", () => {
    api?.mediaControl?.("prev");
    if (!api) {
      applyMedia({
        available: true,
        title: "Frosted Dawn",
        artist: "Ambient Collective",
        isPlaying: true,
        app: "Demo Player",
        thumbnail: null,
      });
    }
  });

  els.btnToggle.addEventListener("click", () => {
    api?.mediaControl?.("toggle");
    if (!api) {
      applyMedia({ ...state.media, isPlaying: !state.media.isPlaying });
    }
  });

  els.btnNext.addEventListener("click", () => {
    api?.mediaControl?.("next");
    if (!api) {
      applyMedia({
        available: true,
        title: "Obsidian Drift",
        artist: "Nightfall Audio",
        isPlaying: true,
        app: "Demo Player",
        thumbnail: null,
      });
    }
  });

  // Taskbar Segmented Pill
  els.segButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      applyTaskbarMode(mode);
      api?.setTaskbarMode?.(mode);
    });
  });

  // Focus Timer Buttons
  els.btnTimerToggle.addEventListener("click", toggleTimer);
  els.btnTimerReset.addEventListener("click", resetTimer);

  // Theme Toggle
  els.btnTheme.addEventListener("click", () => {
    const next = state.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    api?.setTheme?.(next);
  });

  // Demo Morph Cycle
  els.btnDemo.addEventListener("click", () => {
    triggerDemoCycle();
  });

  // ==========================================================================
  // IPC Subscriptions & Browser Preview Fallback
  // ==========================================================================
  function startMockPreview() {
    let t = 0;
    state.pingSamples = [22, 24, 21, 27, 25, 29, 24, 22, 26, 23];

    const saved = loadLocalScheduler();
    applyScheduler(
      saved || {
        displayMode: "latest",
        pinnedId: null,
        items: [
          {
            id: "demo_1",
            title: "Ship FloatBar v0.2",
            dueAt: new Date(Date.now() + 45 * 60 * 1000).toISOString(),
            createdAt: Date.now() - 60000,
          },
        ],
      }
    );

    applyMedia({
      available: true,
      title: "Glass Horizon",
      artist: "Demo Sound Lab",
      isPlaying: true,
      app: "Demo Player",
      thumbnail: null,
    });

    applyMetrics({
      cpu: 28,
      ram: 54,
      pingMs: 23,
      battery: {
        percent: 82,
        charging: true,
        wattage: 65,
        timeLeft: "45m",
        hasBattery: true,
      },
    });

    setInterval(() => {
      t += 1;
      const cpu = Math.round(24 + 14 * Math.sin(t * 0.45) + (Math.random() * 6 - 3));
      const ram = Math.round(52 + 6 * Math.sin(t * 0.2));
      const pingMs = Math.round(20 + 8 * Math.abs(Math.sin(t * 0.6)) + Math.random() * 6);
      applyMetrics({
        cpu: Math.max(4, Math.min(96, cpu)),
        ram: Math.max(20, Math.min(94, ram)),
        pingMs,
        battery: {
          percent: 82,
          charging: true,
          wattage: 65,
          timeLeft: "45m",
          hasBattery: true,
        },
      });
    }, 1800);
  }

  function init() {
    updateClock();
    setInterval(updateClock, 1000);
    renderTimer();
    applyTaskbarMode("default");
    applyTheme("dark");
    applyAppearance({ theme: "dark", glassOpacity: 74, auraEnabled: true, soundEnabled: true, pingEnabled: false });
    setActiveTab("dashboard");
    renderScheduler();

    // Wire Style Tab controls
    els.tabBtnStyle?.addEventListener("click", () => {
      setActiveTab("style");
      playSound("tick");
    });
    els.glassOpacitySlider?.addEventListener("input", (e) => {
      applyAppearance({ glassOpacity: Number(e.target.value) });
    });
    els.glassOpacitySlider?.addEventListener("change", (e) => {
      persistAppearance({ glassOpacity: Number(e.target.value) });
      playSound("tick");
    });
    els.btnAuraToggle?.addEventListener("click", () => {
      persistAppearance({ auraEnabled: state.auraEnabled === false });
      playSound("tick");
    });
    els.btnSoundToggle?.addEventListener("click", () => {
      const next = state.soundEnabled === false;
      persistAppearance({ soundEnabled: next });
      if (next) playSound("tick");
    });
    els.btnPingToggle?.addEventListener("click", () => {
      persistAppearance({ pingEnabled: !state.pingEnabled });
      playSound("tick");
    });
    els.themeChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        persistAppearance({ theme: chip.dataset.themeId });
        playSound("tick");
      });
    });

    if (api) {
      api.onMetrics?.((data) => applyMetrics(data));
      api.onMedia?.((data) => applyMedia(data));
      api.onTaskbarMode?.((mode) => applyTaskbarMode(mode));
      api.onTheme?.((theme) => applyTheme(theme));
      api.onAppearanceChange?.((ap) => applyAppearance(ap));
      api.onSchedulerUpdate?.((data) => applyScheduler(data));
      api.onSchedulerDue?.((item) => {
        showEventMorph("schedule", {
          ...(item && typeof item === "object" ? item : {}),
          force: false,
        });
      });
      api.onDemoEvent?.((payload) => {
        const type = payload && typeof payload === "object" ? payload.type : payload;
        triggerDemoCycle(type, payload && typeof payload === "object" ? payload : null);
      });

      Promise.resolve(api.getMetrics?.()).then((m) => m && applyMetrics(m)).catch(() => {});
      Promise.resolve(api.getMedia?.()).then((m) => m && applyMedia(m)).catch(() => {});
      Promise.resolve(api.getScheduler?.()).then((s) => s && applyScheduler(s)).catch(() => {});
      Promise.resolve(api.getAppearance?.()).then((ap) => ap && applyAppearance(ap)).catch(() => {});
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || "null");
        if (saved) applyAppearance(saved);
      } catch {}
      startMockPreview();
    }
  }

  init();
})();
