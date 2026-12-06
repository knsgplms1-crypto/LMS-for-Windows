# LMS for Windows

A standalone, portable Windows Desktop WebView application for the existing **Leave Management System (LMS)** (`https://lms.knsgplms1.workers.dev`), built with **Electron 22.3.27** for **Windows 7 (SP1+)** compatibility.

This application wraps the live LMS web application directly without modifying or recreating its backend, authentication, Firestore database, or web UI.

---

## Key Features

- **Windows 7 Compatible Runtime:** Built on **Electron 22.3.27** (the final Electron major release supporting Windows 7, both 64-bit `x64` and 32-bit `x86`/`ia32`). Does not rely on WebView2 or Windows 10+ APIs.
- **Portable Executable (`LMS.EXE`):** Packaged as a standalone portable `.exe` with no installation wizard, MSI, NSIS setup, or administrator privileges required. Can run directly from any user folder or USB drive.
- **Clean Desktop Window:** Opens maximized by default, remembers window bounds/state in user-writable AppData, hides browser address bars/menus/DevTools, and uses a custom red-and-white LMS icon.
- **Full Download Support:** Intercepts Electron `will-download` events for `.xlsx`, `.xls`, `.pdf`, `.csv`, `.doc`, `.docx`, `.png`, `.jpg`, `.jpeg`, `.zip`, and generated blob downloads—always showing a native Windows **Save As** dialog, preserving filenames/extensions, displaying Windows taskbar progress, supporting concurrent/large downloads, and handling cancellations or errors gracefully.
- **Full File Upload Support:** Supports native Windows file pickers (`<input type="file">`), multiple file selection, and drag-and-drop uploads for Excel, PDF, and image files.
- **Hardened Security:** Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and `webSecurity: true`. No Node.js APIs are exposed to the remote website.
- **Desktop Shortcuts & Navigation:**
  - `Alt + Left Arrow` — Back
  - `Alt + Right Arrow` — Forward
  - `Ctrl + R` or `F5` — Reload
  - `F11` — Toggle Fullscreen
  - `Ctrl + P` — Native Print Dialog
  - `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` — Zoom In / Out / Reset
  - External links open safely in the default Windows browser; LMS and authentication popups remain inside the application.
- **Connection Handling:** Shows a clean startup loading screen and an informative offline error page with a **Reload LMS** button when internet access is unavailable.

---

## Project Structure

```text
LMS-for-Windows/
├── .github/
│   └── workflows/
│       └── build.yml          # GitHub Actions automated portable EXE build
├── assets/
│   ├── icon.ico               # Multi-resolution Windows icon (16–256px)
│   ├── icon.png               # 512x512 PNG application icon
│   └── icon.svg               # Source vector emblem
├── scripts/
│   └── generate-icons.js      # Pure-Node script to regenerate icon.png / icon.ico
├── main.js                    # Electron 22 main process
├── preload.js                 # Sandboxed preload script (offline retry only)
├── loading.html               # Startup connection splash view
├── offline.html               # Internet connection error view
├── electron-builder.yml       # Portable Windows build configuration (LMS.EXE)
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

---

## Automated Build via GitHub Actions (Recommended)

The repository includes `.github/workflows/build.yml`, which automatically builds portable `LMS.EXE` on a `windows-latest` runner on every push to `main` or manual `workflow_dispatch`:

1. Push this repository to GitHub (`LMS-for-Windows`, branch `main`).
2. Open the **Actions** tab in GitHub and select **Build LMS for Windows Portable** (or trigger it manually via **Run workflow**).
3. Download the artifact **`LMS-Windows-Portable`** (64-bit Windows) or **`LMS-Windows-Portable-x86`** (32-bit Windows 7).
4. Extract `LMS.EXE` and double-click to run directly on Windows 7 or newer—no installer needed.

---

## Local Windows Build Instructions

### Prerequisites

- **OS:** Windows 7 SP1, Windows 10, or Windows 11 (for building; target runtime supports Windows 7+)
- **Node.js:** Node.js 18 LTS or 20 LTS (Electron `22.3.27` bundles Node `16.17.1` internally)

### Commands

```bash
# 1. Install dependencies
npm ci

# 2. Run locally in development mode
npm start

# 3. Build 64-bit portable LMS.EXE (outputs dist-electron/x64/LMS.EXE)
npm run build:win64

# 4. Build 32-bit x86 portable LMS.EXE (outputs dist-electron/x86/LMS.EXE)
npm run build:win32
```

---

## Windows 7 Compatibility Notes

- **Electron 22.3.27** is the final Electron release line with official Windows 7 / 8 / 8.1 support (Chromium 108, Node 16.17.1).
- No native C++ Node modules or Windows 10+ APIs are used.
- `electron-builder` packages `LMS.EXE` using the `portable` target with `requestedExecutionLevel: asInvoker` (no administrator elevation required).
- Writable browser cache, cookies, Firestore IndexedDB persistence, and `window-state.json` are stored in `%APPDATA%\LMS` so `LMS.EXE` can be launched from read-only folders or USB drives.
- **Verification Notice:** Actual execution on physical Windows 7 hardware should be verified after downloading `LMS.EXE` from GitHub Actions Artifacts, as automated GitHub-hosted runners execute builds on Windows Server (`windows-latest`).
