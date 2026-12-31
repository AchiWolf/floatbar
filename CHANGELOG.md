# Changelog

All notable changes to FloatBar are documented in this file.

## [0.2.2] — 2026-12-31

- Portable artifact: `FloatBar-0.2.2-x64.exe` (`109,531,956 bytes`, SHA-256: `83a424f01fd4b18785c3504851d5c12452302847bd88a5d441e94d628afee67d`)

### Changed
- Upgraded runtime from EOL Electron 35 to **Electron `44.13.3`** (zero Electron/Chromium runtime advisories).
- Enabled renderer `sandbox: true`, denied unexpected popups (`setWindowOpenHandler`) and non-`file://` navigation (`will-navigate`).
- Fixed portable double-launch extraction wipe (`"portable": { "unpackDirName": true }`, using unique per-launch `$PLUGINSDIR\app` directory).
- Removed deadlocking `Register-ObjectEvent` timer inside `win-helper.ps1` (SMTC media checks dropped from `5001 ms` timeout to `5–219 ms`) and preserved the last valid battery reading instead of flashing fake `100%` charging on transient failures.
- Made the external TCP latency probe (`1.1.1.1:443`) **opt-in and disabled by default** (`pingEnabled: false`), placed in the **System Tray menu** to keep the **Style** tab cleanly balanced at 3 cards.
- Replaced the default Electron executable/window icon with an original minimal **FloatBar** icon (`build/icon.png` and multi-size `build/icon.ico`).
- Updated `README.md`, `SECURITY.md`, and `CHANGELOG.md` positioning, privacy disclosures, Windows compatibility notes, and checksum documentation.

## [0.2.1] — 2026-12-30 *(published)*

Initial release of FloatBar for Windows 11.

### Added
- Half-glass / matte floating bar with compact, event morph, and expanded states
- Windows SMTC music controls, album artwork extraction, and dynamic color aura with light-theme luminance clamping
- System stats: CPU usage, RAM usage with warning/critical thresholds (`70%` / `85%`), battery status and wattage readout, and 20-sample SVG TCP latency sparkline
- 25-minute **Focus Timer** with live compact countdown and completion event morph
- **Style** tab with **Glass Opacity** slider (`20%–96%`), **Album-Art Aura** toggle, **Sound FX** toggle, and 6 original themes (**Obsidian**, **Ceramic**, **Sakura**, **Neon**, **Matcha**, **Solar**)
- Synthesized Web Audio micro-sounds (charger chime, timer bell, glass tick, magnetic snap)
- Magnetic drag-to-move snapping to top-left, top-center, and top-right with local persistence
- Fullscreen auto-hide detection via Win32 foreground window bounds
- Reversible 1-click **Taskbar Glass** modes (**Off**, **Clear**, **Blur**, **Acrylic**) using `SetWindowCompositionAttribute`
- Single persistent hidden PowerShell helper (`win-helper.ps1`) with serialized FIFO JSON-line communication
- Portable 64-bit Windows build via `electron-builder` (`FloatBar-0.2.1-x64.exe`, SHA-256: `543421e81ef96f1a36f5f2365ebe9c460685379646e24583ba2bd10724ee58b1`)

### Removed
- Removed the **Schedule / Notes** tab and third collapsed bar segment from the UI due to Windows 11 non-focusable overlay popup glitches

### Known Limitations
- Portable `.exe` releases are currently unsigned
- Taskbar Glass effects vary across Windows 11 builds (23H2 / 24H2 / 25H2)
- Classic Windows Media Player (`wmplayer.exe`) does not reliably publish SMTC state
