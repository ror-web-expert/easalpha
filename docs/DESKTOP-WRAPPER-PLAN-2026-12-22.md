# Windows wrapper for the till: plan (G2 of the canteen speed work, 22 Dec 2026)

Plan only, no code. Written against `easalpha-desktop` 0.6.2 (Electron), which already exists, so this is a gap list
rather than a Tauri-or-Electron choice.

## What the desktop app already does

| Need in the work order | State in `easalpha-desktop` 0.6.2 |
|---|---|
| Silent receipt printing | Done. Network (TCP 9100), USB and System printers; ESC/POS encoded in `src/escpos.ts`; the web till sends `printJob` to the local print server and the desktop prints with no dialog (`via: "desktop"`). |
| Cash drawer kick | Done. The `{ drawer: true }` line sends `ESC p 0`; the web till asks for it on a cash payment. |
| Kitchen token slips | Done. The same print server, `role: "kitchen"`, on the printer the station maps to. |
| One window on the till PC | Done. `kiosk` or `fullScreen` in `settings.json`; the window opens `webUrl/setup`, which forwards a set-up machine to `/pos`. |
| Updates without cutting a shift | Done. `electron-updater`, installs on quit with a Restart now / Later prompt. |

## What is missing

1. **Auto start with Windows.** Not implemented. Electron's `app.setLoginItemSettings({ openAtLogin: true, path: process.execPath, args: ["--hidden"] })` on first run and from a checkbox under EasAlpha > Settings. NSIS installer option "Start EasAlpha when Windows starts" (per-user `HKCU\...\Run`, no admin). Tray icon so a closed window keeps the print server alive; the till reopens from the tray.
2. **Start URL `/pos/home`.** The wrapper opens `/setup`, which forwards to `/pos`. The simple till's home is `/pos/home`; the forward should follow the `pos.simple_mode` setting, which the web app already knows, so no wrapper change beyond letting `/setup` decide.
3. **Crash and power-loss recovery.** On start, if a shift is open and a receipt job was mid-print (print server queue is in memory today), reprint or show it under Attention. Persist the last 20 jobs to disk with their result.
4. **Offline first boot.** The wrapper's window needs the network once to load the shell; the service worker then caches it. Ship the web shell inside the installer (Next static export of the till routes) only if a client asks for a till that must open with no internet on day one. Not planned otherwise.
5. **Windows "v4" printer drivers refusing RAW.** Known, falls back to the driver page. Keep; document the maker's driver as the recommended install.

## Why Electron stays

Tauri would cut the installer from ~90 MB to ~10 MB, but the printing path (winspool RAW through a C# helper, USB via node) and the updater are built and proven on the first client's machine. A rewrite buys size, not features. Revisit when the Windows build needs signing anyway.

## Order of work (when approved)

1. Auto start + tray (half a day). 2. `/setup` honours simple mode (an hour). 3. Job log on disk (a day). Release as 0.7.0.
