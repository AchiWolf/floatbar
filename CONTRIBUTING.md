# Contributing to FloatBar

Thank you for your interest in contributing to FloatBar.

## Development Setup

1. Fork and clone the repository:
   ```powershell
   git clone https://github.com/AchiWolf/floatbar.git
   cd floatbar
   npm install
   ```
   *(If PowerShell blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd start`.)*
2. Start the app locally:
   ```powershell
   npm start
   ```
3. Run syntax checks before submitting:
   ```powershell
   npm run check
   ```
   You can also check additional `.js` files directly with `node --check <file>`.

## Pull Request Guidelines

- Keep changes focused and minimal.
- Do not introduce telemetry, advertisements, or unnecessary external dependencies.
- Preserve compatibility with Windows 11 and test changes against the live Electron window.
- Avoid patching Windows system files or injecting DLLs into Explorer.
- For UI changes, attach a screenshot or short clip of both Dark (**Obsidian**) and Light (**Ceramic**) themes.
- Update `README.md` if you add, remove, or change user-facing behavior.

## Good First Areas

- Option to disable or customize the TCP latency probe target
- Custom theme presets and original `.ico` / `.png` application icon
- Unit tests for `src/native/store.js`
- Documentation and multi-monitor edge-case fixes

## License

By contributing, you agree that your contributions will be licensed under the repository's [MIT License](LICENSE).
