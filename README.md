# FloatBar

**Your Windows desktop, one little bar.**

A floating companion for Windows 11 that brings music controls, system stats, and focus tools together in one clean, interactive bar.

Free. Open source. No account required.

![Windows 11](https://img.shields.io/badge/Platform-Windows%2011-0078D4?style=flat-square&logo=windows11&logoColor=white)
![MIT License](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)
![Latest Release](https://img.shields.io/github/v/release/AchiWolf/floatbar?style=flat-square&color=6366F1&label=Release)
![Downloads](https://img.shields.io/github/downloads/AchiWolf/floatbar/total?style=flat-square&color=0EA5E9&label=Downloads)
![No Telemetry](https://img.shields.io/badge/Telemetry-None-0F172A?style=flat-square)

[Download for Windows](https://github.com/AchiWolf/floatbar/releases/latest) · [View Demo](#product-demonstration) · [Report a Bug](https://github.com/AchiWolf/floatbar/issues/new?template=bug_report.yml) · [Request a Feature](https://github.com/AchiWolf/floatbar/issues/new?template=feature_request.yml)

---

## Product Demonstration

![FloatBar Demo](docs/assets/floatbar-demo.gif)

![FloatBar — Your Windows desktop, one little bar](docs/assets/social-preview.jpg)

FloatBar sits near the top of your screen as a compact half-glass bar showing the time and battery level. When media plays, it expands to display the active track, album artwork, and subtle color tinting derived from the cover. Click the bar to open the full dashboard with playback controls, system metrics, focus timer, taskbar glass options, and theme settings.

---

## Key Features

| Feature | Benefit |
| --- | --- |
| **Music Controls** | Play, pause, skip tracks, and view track title and artist without switching windows. |
| **Dynamic Album Art** | Adapt the bar's rim, glow, and equalizer colors to the active cover artwork. |
| **System Stats** | Monitor CPU usage, RAM usage (with amber/coral threshold highlights), and optional network latency. |
| **Battery Insights** | View battery percentage, charging status, estimated time remaining, and charge/discharge wattage on supported hardware. |
| **Focus Timer** | Start a 25-minute focus session directly from your desktop, with the live countdown replacing the clock on the compact bar. |
| **Taskbar Glass** | Switch your Windows taskbar between **Off**, **Clear**, **Blur**, and **Acrylic** with one click. |
| **Magnetic Positioning** | Drag FloatBar anywhere and snap it cleanly to the top-left, top-center, or top-right edge. |
| **Fullscreen Auto-Hide** | Tuck FloatBar away automatically during fullscreen games, videos, and presentations. |
| **Themes & Glass Opacity** | Choose from **Obsidian**, **Ceramic**, **Sakura**, **Neon**, **Matcha**, and **Solar**, adjust glass opacity (`20%–96%`, default `74%`), and toggle album-art tinting. |
| **Subtle Sound Effects** | Optional synthesized chimes and clicks for charging, timer completion, theme changes, and edge snapping. |

---

## Installation (Windows Users)

No installer, Node.js, or developer tools are required.

1. Open the [latest release](https://github.com/AchiWolf/floatbar/releases/latest).
2. Download the portable 64-bit Windows executable (`FloatBar-<version>-x64.exe`).
3. Verify the SHA-256 checksum (optional):
   ```powershell
   Get-FileHash .\FloatBar-0.2.2-x64.exe -Algorithm SHA256
   ```
   - **Current release (`v0.2.2`):** `83a424f01fd4b18785c3504851d5c12452302847bd88a5d441e94d628afee67d` (`109,531,956 bytes`)
4. Double-click the executable to run FloatBar.

> **Windows SmartScreen warning:** FloatBar builds are currently **unsigned**. Windows may show *"Windows protected your PC"* on first launch. Click **More info → Run anyway** only if you downloaded the file from the official GitHub Releases page and verified its checksum.

To exit FloatBar, click the **`^` up-arrow** in the bottom-right corner of your Windows taskbar (near the clock), right-click the **FloatBar** icon, and select **Quit**.

---

## Controls & Usage

- **Click** the compact bar to expand the dashboard; move the pointer away or press **Esc** to collapse it.
- **Drag** the bar to reposition it; release near the top-left, top-center, or top-right edge to snap into place. Position persists locally across restarts.
- **Dashboard tab:** Playback controls, **Taskbar Glass** (**Off / Clear / Blur / Acrylic**), battery readout, CPU and RAM meters, latency sparkline (read-only display — toggle on/off from the system tray), **25:00** focus timer, quick dark/light toggle, and demo morph trigger.
- **Style tab:** **Glass Opacity** slider, **Album-Art Aura** toggle, **Sound FX** toggle, and 6 original themes (**Obsidian**, **Ceramic**, **Sakura**, **Neon**, **Matcha**, **Solar**).
- **System tray menu** *(click the **`^`** up-arrow near the taskbar clock if hidden)*: Show/Hide FloatBar, Reset Position (Top-Center), Auto-Hide on Fullscreen, **Latency Probe (1.1.1.1:443)** (**off by default**), Taskbar Glass mode, Dark Obsidian / Light Ceramic quick switch *(all 6 themes in the **Style** tab)*, Demo events, and Quit.
- **Tip on Next / Previous buttons:** On standalone YouTube videos (outside a playlist), Chrome disables skip buttons automatically via Windows SMTC — they activate automatically on playlists, YouTube Music, Spotify, and Apple Music.

---

## Privacy & Security

FloatBar requires no account, contains no advertisements, and includes no analytics, crash reporting, or telemetry.

**Default network behavior (v0.2.2+):**
- **No outbound network connections by default.** The optional **Latency Probe** is **disabled by default** in the **System Tray menu**.
- When you explicitly enable **Latency Probe**, FloatBar opens a bare TCP connection to **`1.1.1.1:443`** every 2 seconds (900 ms timeout) and immediately closes it to measure connection latency. No HTTP request and no personal data is transmitted.
- *(Note: The earlier published `v0.2.1` binary ran the `1.1.1.1:443` TCP latency probe automatically without an opt-in toggle.)*

**What stays on your device:**
- Position, snap zone, fullscreen auto-hide preference, theme, glass opacity, aura toggle, sound effect toggle, and latency probe toggle are saved locally in `%APPDATA%\floatbar\floatbar-state.json`.
- Media metadata and album artwork are read locally in memory from Windows System Media Transport Controls (SMTC) and are never uploaded or saved to disk.
- CPU, RAM, and battery data are read locally via Node.js `os` APIs and Windows CIM/WMI queries.
- Sound effects are synthesized locally via the Web Audio API (no external audio files).

**Background helper & taskbar behavior:**
- FloatBar runs a single hidden PowerShell helper (`win-helper.ps1`) to query battery status, fullscreen state, SMTC media sessions, and taskbar composition.
- **Taskbar Glass** uses an in-memory `SetWindowCompositionAttribute` call on `Shell_TrayWnd` and `Shell_SecondaryTrayWnd`. It does not patch system files or inject DLLs, and it restores the default taskbar state synchronously on quit.

---

## Compatibility & Known Limitations

- **Supported OS:** **Windows 11 (64-bit / x64)**. Some features may run on Windows 10, though taskbar glass effects vary by build.
- **Taskbar Glass (Windows 11 23H2 / 24H2 / 25H2):** Because Windows 11 renders parts of the taskbar with an internal XAML layer over an undocumented Win32 composition API, **Clear**, **Blur**, and **Acrylic** may appear subtle or inconsistent across builds. Explorer restarts reset taskbar styling.
- **Classic Windows Media Player (`wmplayer.exe`):** Does not consistently publish state to Windows SMTC. Modern players (Chromium browsers, Spotify, Apple Music, and the newer Windows 11 Media Player) provide reliable metadata and artwork.
- **Start Menu & File Explorer:** Intentionally unmodified. For full-shell glass customization, consider dedicated tools such as [MicaForEveryone](https://github.com/MicaForEveryone/MicaForEveryone) or [Windhawk](https://windhawk.net/).
- **Desktops without a battery:** Display `AC Power`.
- **Unsigned binary:** Portable Windows builds are currently unsigned and may trigger SmartScreen prompts.

---

## Running from Source

### Prerequisites

- **Windows 11** (x64)
- **Node.js** 18+ (includes `npm`)
- **PowerShell** (pre-installed on Windows)

### Setup

```powershell
git clone https://github.com/AchiWolf/floatbar.git
cd floatbar
npm install
npm start
```

> **PowerShell tip:** If execution policy blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd start`.

| Script | Description |
| --- | --- |
| `npm start` | Launch FloatBar in development mode |
| `npm run check` | Syntax-check `main.js`, `preload.js`, and `src/native/store.js` |
| `npm run dist` | Build the portable Windows `.exe` into `dist/` |

---

<details>
<summary><strong>Technical Architecture</strong></summary>

- **Runtime:** Electron `^44.13.3` with `electron-builder` `^26.18.0` (no frontend framework, zero external runtime npm dependencies)
- **Native integration:** Single lazily-spawned hidden PowerShell helper (`src/native/win-helper.ps1`) managed by `src/native/win-helper.js` with serialized FIFO JSON-line communication
- **Canvas & positioning (`main.js`):** `520 × 250 px` frameless transparent window, `top-offset: 8 px`, `edge-offset: 12 px`, magnetic snap threshold `48 px`
- **Polling intervals:** metrics `2000 ms` (battery CIM cached `8000 ms`), media `2500 ms` (with 1-poll miss debounce), fullscreen check `1800 ms`
- **Optional TCP latency probe (`src/native/metrics.js`):** `1.1.1.1:443`, `900 ms` timeout (disabled by default in v0.2.2+)
- **Thumbnails:** Read via reflected `AsStreamForRead(IInputStream)`, capped at `409600` bytes (`400 KB`), cached in memory per track; dominant aura color sampled on an offscreen `16 × 16` canvas with luminance clamping on light themes
- **Windows APIs:** WinRT `GlobalSystemMediaTransportControlsSessionManager`, `SetWindowCompositionAttribute`, `GetForegroundWindow` / `GetWindowRect` / `GetMonitorInfo`, `SetWindowLongPtrW` / `SetWindowPos`, and `Win32_Battery` / `root\wmi` `BatteryStatus`

</details>

---

## Roadmap

### Implemented
- [x] Half-glass compact bar, event morphs, and expanded dashboard
- [x] Music controls, album artwork, and dynamic color aura
- [x] CPU, RAM threshold coloring, battery wattage, and opt-in TCP latency sparkline
- [x] 25-minute focus timer with live countdown and completion chime
- [x] 6 original themes, glass opacity slider, aura toggle, sound effects, and original FloatBar icon
- [x] Magnetic edge snapping, fullscreen auto-hide, and reversible taskbar glass
- [x] Single persistent Windows helper daemon and portable Windows `.exe` build

### Planned
- [ ] **Notes & Reminders** — reintroduce with a focus-safe popup input strategy
- [ ] **Multi-Monitor Pinning** — explicit display selection on multi-monitor setups
- [ ] **Custom User Themes** — importable JSON color presets
- [ ] **Configurable Latency Probe Host** — choose a custom probe target
- [ ] **Signed Installer / Winget Package**
- [ ] **Lower-Footprint Native Shell** — explore Rust/Tauri or native C#

---

## Contributing

Contributions and bug reports are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

---

## License

Released under the [MIT License](LICENSE).

---

Built by **Slow Seed Studio**

Independent software, thoughtfully built.

[Explore Slow Seed](https://play.google.com/store/apps/details?id=com.slowseed.app)
