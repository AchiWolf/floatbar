# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `v0.2.2` (local candidate) | Yes |
| `v0.2.1` (published release) | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report potential security issues using **GitHub Private Vulnerability Reporting** on the repository's **Security** tab (once the repository is public and private reporting is enabled in repository settings).

When reporting, include:
- A clear description of the issue and potential impact.
- Steps to reproduce.
- The FloatBar version and Windows 11 build number.

Because FloatBar is maintained independently, there is no guaranteed response-time SLA, though reports are reviewed as time permits.

## Security Design Notes

- FloatBar does not collect telemetry, store credentials, or call third-party APIs.
- As of **v0.2.2**, there are **no outbound network connections by default**; the optional TCP latency probe to `1.1.1.1:443` is opt-in and disabled by default in the **Style** tab.
- Earlier published `v0.2.1` performed the bare TCP `1.1.1.1:443` latency probe every 2 seconds automatically (no payload data sent).
- Renderer isolation uses Electron `contextIsolation: true` and `nodeIntegration: false`.
- Portable Windows executables are currently unsigned; verify SHA-256 checksums against the official GitHub Releases page.
