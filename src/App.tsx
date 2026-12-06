/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Download,
  ExternalLink,
  FolderGit2,
  Keyboard,
  Lock,
  Monitor,
  Package,
  ShieldCheck,
  Upload,
  WifiOff,
} from 'lucide-react';

const TARGET_URL = 'https://lms.knsgplms1.workers.dev';

const CAPABILITIES = [
  {
    icon: Monitor,
    title: 'Windows 7 Compatible Runtime',
    detail:
      'Pinned to Electron 22.3.27 (Chromium 108, Node 16.17.1) without WebView2 or Windows 10+ APIs. Targets both x64 and x86 (32-bit) Windows 7.',
  },
  {
    icon: Package,
    title: 'Standalone Portable LMS.EXE',
    detail:
      'Packaged via electron-builder portable target with no installation wizard, MSI, or administrator elevation. Stores user cache in %APPDATA%\\LMS.',
  },
  {
    icon: Download,
    title: 'Native Save As Downloads',
    detail:
      'Intercepts all downloads (.xlsx, .xls, .pdf, .csv, .doc, .docx, images, .zip, and blob exports), opens native Save As, tracks taskbar progress, and handles cancellations.',
  },
  {
    icon: Upload,
    title: 'Complete File Upload Support',
    detail:
      'Supports HTML file inputs, native Windows file pickers, multiple file selection, and drag-and-drop uploads for Excel, PDF, and image files.',
  },
  {
    icon: ShieldCheck,
    title: 'Hardened Desktop Security',
    detail:
      'Enforces contextIsolation, sandbox, webSecurity, and nodeIntegration: false. Keeps LMS & auth popups in-app while routing external links to the default browser.',
  },
  {
    icon: WifiOff,
    title: 'Connection & Recovery Flow',
    detail:
      'Displays a red-and-white startup loading window and an informative offline error screen with Reload / Retry recovery when internet access drops.',
  },
];

const SHORTCUTS = [
  { keys: 'Alt + Left', action: 'Navigate Back' },
  { keys: 'Alt + Right', action: 'Navigate Forward' },
  { keys: 'Ctrl + R / F5', action: 'Reload LMS' },
  { keys: 'F11', action: 'Toggle Fullscreen' },
  { keys: 'Ctrl + P', action: 'Native Print Dialog' },
  { keys: 'Ctrl + + / - / 0', action: 'Zoom In / Out / Reset' },
];

export default function App() {
  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-red-600 to-red-800 text-sm font-extrabold tracking-wide text-white shadow-sm">
              LMS
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-neutral-950">
                LMS for Windows
              </h1>
              <p className="text-xs text-neutral-500">
                Portable Electron 22.3.27 Desktop Wrapper &middot; Target: Windows 7+
              </p>
            </div>
          </div>

          <a
            href={TARGET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
          >
            <span>Open Live LMS Web App</span>
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
          <div className="grid gap-6 md:grid-cols-4">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Display Name
              </div>
              <div className="mt-1 text-base font-semibold text-neutral-900">LMS</div>
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Output Deliverable
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-red-700">LMS.EXE</div>
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Framework Pin
              </div>
              <div className="mt-1 font-mono text-sm font-semibold text-neutral-900">
                electron@22.3.27
              </div>
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                GitHub Repository
              </div>
              <div className="mt-1 font-mono text-sm font-semibold text-neutral-900">
                LMS-for-Windows
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-neutral-500">
            Desktop Application Architecture
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="rounded-xl border border-neutral-200 bg-white p-5 shadow-xs"
                >
                  <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                    {item.detail}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2.5">
              <Keyboard className="h-5 w-5 text-red-600" />
              <h2 className="text-base font-semibold text-neutral-900">
                Desktop Keyboard Shortcuts
              </h2>
            </div>
            <dl className="divide-y divide-neutral-100 text-sm">
              {SHORTCUTS.map((shortcut) => (
                <div
                  key={shortcut.keys}
                  className="flex items-center justify-between py-2.5"
                >
                  <dt className="font-mono text-xs font-semibold text-neutral-800">
                    {shortcut.keys}
                  </dt>
                  <dd className="text-xs text-neutral-600">{shortcut.action}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2.5">
              <FolderGit2 className="h-5 w-5 text-red-600" />
              <h2 className="text-base font-semibold text-neutral-900">
                GitHub Actions Portable Build
              </h2>
            </div>
            <ol className="space-y-3 text-xs leading-relaxed text-neutral-600">
              <li>
                <span className="font-semibold text-neutral-900">1. Push to GitHub:</span>{' '}
                Commit this workspace to the <code className="font-mono text-neutral-800">LMS-for-Windows</code>{' '}
                repository on branch <code className="font-mono text-neutral-800">main</code>.
              </li>
              <li>
                <span className="font-semibold text-neutral-900">2. Automatic Workflow:</span>{' '}
                <code className="font-mono text-neutral-800">.github/workflows/build.yml</code> runs on{' '}
                <code className="font-mono text-neutral-800">windows-latest</code> with Node 20 and{' '}
                <code className="font-mono text-neutral-800">npm ci</code>.
              </li>
              <li>
                <span className="font-semibold text-neutral-900">3. Download Artifact:</span>{' '}
                Retrieve <code className="font-mono text-red-700">LMS-Windows-Portable</code> (x64) or{' '}
                <code className="font-mono text-red-700">LMS-Windows-Portable-x86</code> (32-bit Windows 7)
                containing <code className="font-mono text-neutral-800">LMS.EXE</code>.
              </li>
            </ol>
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-100 bg-red-50/70 px-3 py-2 text-xs text-red-900">
              <Lock className="h-4 w-4 shrink-0 text-red-600" />
              <span>
                Web preview files are excluded from <code className="font-mono">LMS.EXE</code> via{' '}
                <code className="font-mono">electron-builder.yml</code>.
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
