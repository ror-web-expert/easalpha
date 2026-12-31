# EasAlpha POS desktop

The desktop shell for the EasAlpha till. It wraps the web POS (the Next.js app, `/pos`) in an Electron window and adds the two things a browser cannot do:

- direct ESC/POS printing to receipt and kitchen printers over the network or through the operating system's printer queue (a USB printer is one installed on the computer), exposed to the web POS as `window.easalphaDesktop`;
- the print server from the SPEC ("Kitchen display, printing and devices"): a small HTTP service on this computer that order-taker tablets print through. The admin panel stores this computer's IP as the Print Server and tablets connect to it automatically.

Everything else (orders, offline queue, sync, permissions) lives in the web app. If the web app cannot be reached on first load the shell shows a plain "Cannot reach the server" page with a Retry button; after the first successful load the web app's own offline queue takes over.

## Run in development

Requirements: Node 20, pnpm, and the web app running on http://localhost:3000.

```sh
cd easalpha-desktop
pnpm install
pnpm start          # compiles TypeScript to dist/ and launches Electron
pnpm test           # encoder and settings unit tests (node:test)
```

The window loads `${webUrl}/setup`: a machine that is already set up is forwarded to its own screen (till, kitchen display, token screen...); a new machine asks the owner or manager to sign in once and choose what it is (see `docs/OPERATIONS.md` section 3). "Set up this device again" in the EasAlpha menu re-runs that choice. `webUrl` defaults to http://localhost:3000 and is read from `settings.json` in the Electron user-data folder (Linux `~/.config/easalpha-desktop/settings.json`, Windows `%APPDATA%\easalpha-desktop\settings.json`). It can be changed from EasAlpha > Printers in the app menu.

If `pnpm start` prints `bad option: --...` the shell has `ELECTRON_RUN_AS_NODE=1` set (some editor terminals do this); run `env -u ELECTRON_RUN_AS_NODE pnpm start`.

## Build installers

```sh
pnpm dist:win       # Windows NSIS installer: one .exe holding the x64 and the ia32 app -> release/
pnpm dist:linux     # Linux AppImage and .deb -> release/
pnpm dist:mac       # macOS .dmg and .zip, Intel and Apple Silicon -> release/ (run on a Mac)
pnpm dist:dir       # unpacked folder only, for a quick check
```

Building the Windows installer on Linux needs Wine for the NSIS step; electron-builder prints what is missing. The `desktop` GitHub Actions workflow (`.github/workflows/desktop.yml`) builds all three on every change to this folder and attaches them to a GitHub Release on a `v*` tag; see `docs/OPERATIONS.md` section 3 and 4. The app icon is `build/icon.png` (copied from `easalpha-web/public/icon-512.png`). App id `com.easalpha.pos`, product name "EasAlpha POS".

## Self-update

`src/updater.ts` (electron-updater) checks the release feed 20 s after start and every 4 hours, downloads in the background and installs on quit, with a "Restart now / Later" prompt so a shift is never cut. The feed is `publish.url` in `package.json` as baked in at build time (the GitHub workflow sets it to the repository's latest release) or `updateUrl` in `settings.json`. Supported: Windows NSIS and Linux AppImage; the .deb and unsigned macOS builds report "not automatic" under About. "Check for updates" is in the EasAlpha menu. From 0.7.0 the app asks again when a shift is closed ("Update now?", the till calls `shiftClosed()`), and macOS and the `.deb`, which cannot install an update themselves, read the feed's version and say "A new version is ready" with a button to the Download page instead of downloading and failing (`src/updateCheck.ts`).

## Project layout

```
src/main.ts              Electron main process: window, menu, IPC, startup
src/updater.ts           self-update from the release feed (electron-updater)
src/updateCheck.ts       pure: auto or manual update per system, feed version, "is newer"
src/guard.ts             pure: which page may use the bridge, where the window may go, title, About line, crash rule
src/log.ts               logs/app.log in the user-data folder (512 KB, one older file)
src/preload.ts           exposes window.easalphaDesktop to the web POS
src/settingsPreload.ts   bridge for the printer settings window
src/settings.ts          settings.json read/write and sanitising
src/escpos.ts            pure ESC/POS encoder (PrintLine[] -> Buffer), plain-text renderer
src/printers.ts          printer selection, print dispatch, test print
src/printServer.ts       HTTP print server for tablets
src/transports/          network (TCP 9100), system (OS driver page), raw (bytes through the OS queue)
src/lanIp.ts             finds this machine's LAN IPv4
ui/settings.html         printer settings window (plain HTML, no framework)
ui/offline.html          "Cannot reach the server" page
```

## The contract the web POS uses

`window.easalphaDesktop` is exposed by a preload script with context isolation on.

```ts
type PrintLine =
  | { text: string; align?: "left" | "center" | "right"; bold?: boolean; size?: 1 | 2 }
  | { qr: string } | { barcode: string; bars?: string } | { feed: number } | { divider: true } | { cut: true } | { drawer: true };
type PrintJob = { role: "receipt" | "kitchen" | "report"; printerId?: string; lines: PrintLine[]; copies?: number };

interface EasAlphaDesktop {
  version: string;
  listPrinters(): Promise<{ id: string; name: string; kind: "network" | "system"; width: 58 | 80; role?: "receipt" | "kitchen" }[]>;
  print(job: PrintJob): Promise<{ ok: boolean; error?: string }>;
  openPrinterSettings(): void;
  printServer(): Promise<{ host: string; port: number; running: boolean }>;
}
```

`print` picks the printer by `printerId`, otherwise the printer whose role matches the job role (reports fall back to the receipt printer), otherwise the first configured printer. `copies` prints the job that many times (capped at 10). The web app detects the desktop with `if (window.easalphaDesktop)` and otherwise uses the browser print dialog.

## Printers

Open EasAlpha > Printers (Ctrl+Shift+P) or call `openPrinterSettings()`. Each printer has a name, kind, paper width (58 mm = 32 characters, 80 mm = 48 characters), an optional role (receipt or kitchen) and a receipt barcode mode.

**0.7.0.** One Windows installer for 32-bit and 64-bit (`win.target` nsis with `x64` and `ia32`; electron-builder joins them into one `EasAlpha POS Setup <version>.exe`, the name the Download page and `latest.yml` already use). The bridge answers only the web app's own page: every `easalpha:*` call must come from the top page of the till's window on the exact origin of `webUrl`, the Printers window's calls only from its own file, and `will-navigate` / `will-redirect` keep the window on that origin (`src/guard.ts`; before, an address that only started like the web app's passed). A crashed screen is opened again (the third crash in a minute asks), a hung one offers Wait or Open it again, the display stays awake while the till is open, and `logs/app.log` records starts, crashes, refused calls and update errors. The menu row is hidden on Windows and Linux until Alt; the window is titled "<business> - EasAlpha POS" (`setBusinessName`). About names the computer, for example "Windows 10 (10.0.19045), 64-bit; this app is the 32-bit one". Not tried on a real Windows PC or Mac yet.

**Reload keeps the page (0.6.2).** EasAlpha › Reload (Ctrl+R) reloads the page that is open, so Orders stays Orders and Home stays Home. Up to 0.6.1 it opened `/setup`, which sent a till to its menu. Only the offline page, or a page outside the web app, starts again from `/setup`. For apps still on 0.6.1 or older, the web app remembers the page in session storage as it unloads, and `/setup` brings the till back to it (`src/lib/till-entry.ts` in easalpha-web). A fresh launch opens the simple till on Home.

**No printer added (0.6.1).** A job sent before any printer is added answers "No printer has been added on this computer yet, so nothing printed. Open the EasAlpha menu, choose Printers and add the receipt printer, then print again." (`NO_PRINTER_ERROR`). The web till shows failed prints for 10 seconds in plain words, with an **Open Printers** button that calls `openPrinterSettings()`; through the print server the same reason reaches the tablet in the JSON reply.

| Kind | What to fill in | How it prints |
| --- | --- | --- |
| Network | IP address and port (default 9100) | Raw ESC/POS over TCP, 5 second timeout. Works with any Ethernet or Wi-Fi thermal printer. Barcodes as `GS k 73`, sized to the paper. |
| System | An OS printer from the list, and "Send as" | **Receipt commands** (default since 0.6.0, `systemMode: "raw"`): the same ESC/POS bytes as Network/USB go through the OS print queue as a RAW document (Windows: `winspool` `StartDocPrinter` with datatype RAW, through PowerShell and a small C# helper compiled once into the app's data folder; macOS/Linux: `lp -o raw`). The driver passes them on untouched, so the paper is cut and the drawer opens with any driver, Generic / Text Only included. If the driver refuses a RAW job (some Windows "v4" drivers), the job is printed as a driver page instead. **Driver page** (`systemMode: "driver"`): the lines as monospace HTML through Electron's `webContents.print`, on a page exactly as long as the receipt plus 12 mm for the cutter; the cut is then the driver's "cut at end of document" option. Use it only for printers that do not understand ESC/POS. |
| (USB, removed in 0.7.0) | | The direct USB kind never printed: its `usb` native module was not a dependency, so it was never in an installer. Install the USB printer in the operating system and add it as System. A printer saved as USB by an older version is kept as a System printer on the default queue, marked `wasUsb` until it is saved again in Printers, which shows "Was a direct USB printer". |

| Receipt barcode | Bytes | When |
| --- | --- | --- |
| Code 128 (default) | `GS k 73 n {B` + the number | Epson and most makes: the `{B` prefix selects code set B. |
| Code 128, plain | `GS k 73 n` + the number | Clone printers that print `{B` as part of the number, or skip the barcode. |
| Off | the number as a centred text row | Printers with no barcode support (a System printer in text mode, a kitchen printer). |

"Test print" sends a page with alignment, bold, double size, a QR code, a barcode (`261106-TEST-1`) and a cut so you can check the width setting and scan the barcode: if the scan starts with `{B`, switch the printer to plain.

### Half-printed, glued or uncut receipts

**No cut, or half a receipt (5 Dec 2026, fixed in 0.6.0).** Four causes, all fixed: a System printer printed a page, which has no cut command (now raw ESC/POS through the queue); the page was "80mm auto" tall, which Chromium does not support, so a long receipt was split over the driver's default page (now one page as long as the receipt, in the app and in the web till's browser printing); the cut was `GS V 1` right after the last line, so the cutter, a few lines above the print head, cut through the receipt's end (now `GS V 66 0`); and two jobs to one printer could interleave, and a network job was closed 150 ms after the last write (now one job at a time per printer, and the connection closes only once the printer has everything). The browser alone still cannot send a cut: the driver's "cut at end of document" option decides.

A receipt whose rows run together ("ChaiRs 80"), with labels missing, no cut, and the end of one receipt at the top of the next, was printed through the browser's print dialog (no desktop app, no print server) into a Windows driver in text mode, such as "Generic / Text Only". That is what the first client saw on 30 Oct 2026. The browser cannot cut paper or open the drawer; since 6 Nov 2026 the web till at least prints the same fixed-width rows the printer would, so the words stay apart and the last rows feed out. For a cut, install this app on the till PC and add the printer as Network (TCP 9100) or USB for raw ESC/POS. A printer that only has a Windows driver works as System when the driver is the maker's graphics driver with the paper set to 80 mm and the cut on "end of document"; Generic / Text Only prints text only and never cuts.

Printers are stored in `settings.json`:

```json
{
  "webUrl": "http://localhost:3000",
  "printServerPort": 9977,
  "updateUrl": "",
  "printers": [
    { "id": "p_1", "name": "Counter", "kind": "network", "host": "192.168.1.50", "port": 9100, "width": 80, "role": "receipt", "barcode": "code128" },
    { "id": "p_2", "name": "Kitchen", "kind": "network", "host": "192.168.1.51", "port": 9100, "width": 80, "role": "kitchen", "barcode": "off" },
    { "id": "p_3", "name": "Office", "kind": "system", "systemName": "HP_LaserJet", "width": 80, "barcode": "code128" }
  ]
}
```

### ESC/POS encoder

`src/escpos.ts` is a small, dependency-free encoder: `ESC @` init, codepage CP437 (`ESC t 0`), `ESC a` alignment, `ESC E` bold, `GS !` double size, `ESC d` feed, `GS V 66 0` feed-to-cutter and partial cut (since 0.6.0; a bare `GS V 1` cut through the last lines, which then came out at the top of the next receipt), `ESC p 0` drawer kick, the `GS ( k` QR sequence (model 2, module size 6, error correction M) and `GS k 73` Code 128 barcodes (HRI below; since 0.5.0, used for the receipt number). `encodeLines(lines, width, { barcode })` takes the printer's paper width and barcode mode. The barcode is sized for the paper: a Code 128 of n characters is 11 (n + 2) + 13 modules in code set B, plus a 10-module quiet zone each side; the encoder sends 2-dot modules (`GS w 2`, 64 dots high) when that fits the printable dots (576 on 80 mm, 384 on 58 mm), else 1-dot modules (`GS w 1`, 80 dots high so thin bars still scan), else no barcode at all, the number printed as a centred text row, because Epson-class firmware prints nothing for a symbol wider than the paper. A 14-character receipt number is therefore 2-dot on 80 mm and 1-dot on 58 mm; the limits are 21 and 47 characters on 80 mm, 12 and 29 on 58 mm. The System transport draws the barcode from the `bars` the web app sends with the line, at 0.33 mm a module or smaller so the symbol and its quiet zones fit the 72 mm or 48 mm body. Dividers are dashes across the full line width and long text wraps at the paper width. Only ASCII is encoded; any other character prints as `?` for now (see "Not done yet").

## Print server for tablets

The server starts with the app on `0.0.0.0`, port 9977 by default (change it in Printers; the server restarts).

- **Token.** `/printers` and `/print` need the install's token, shown under Printers and entered once in Admin, Settings, Print Server; tablets send it as `Authorization: Bearer <token>`. It is compared in constant time. `?token=` in the address still works in this release only (the answer carries `Deprecation: true`); the next release drops it, because an address lands in logs and browser history.
- **Which pages may call it.** A browser gets CORS headers only on a page from the web app's own address: `webUrl` plus `printServerOrigins` in `settings.json`, which defaults to `["https://easalpha.com"]` when absent. A self-hosted shop whose tablets open another address lists it there (for example `"printServerOrigins": ["http://192.168.1.5:3000"]`; an empty list leaves `webUrl` alone). A request from any other page, a preflight included, is answered 403 without CORS headers, so a website a tablet happens to open cannot print or kick the drawer through it. A request with no `Origin` (curl, a script on the till) is not a web page: the token alone decides.

| Route | Body | Response |
| --- | --- | --- |
| `GET /health` | | `{ "ok": true, "version": "0.1.0", "token_required": true }` |
| `GET /printers` | | the same list as `listPrinters()` |
| `POST /print` | a `PrintJob` as JSON | `{ "ok": true }` or `{ "ok": false, "error": "..." }` (HTTP 422 on a failed print) |

The Printers window shows "Tablets print through http://LAN-IP:PORT/print". Enter that IP and port as the Print Server in the admin panel's device settings; the tablets pick it up on their next sync. Give the till computer a fixed IP on the router so the address does not change. Allow the port through the Windows firewall on first run if prompted.

Example from a tablet or a shell:

```sh
curl -X POST http://192.168.1.10:9977/print -H 'Content-Type: application/json' -H 'Authorization: Bearer K7PQ2M9X' \
  -d '{"role":"kitchen","lines":[{"text":"Table 4","bold":true,"size":2},{"divider":true},{"text":"2 x Chicken Karahi"},{"feed":3},{"cut":true}]}'
```

## Not done yet

- **Direct USB printing** was removed in 0.7.0 (see the printer table). Bringing it back means adding the `usb` native module as a dependency and building it for every system and both Windows architectures.
- **Urdu on receipts.** Non-ASCII text prints as `?`. The plan is to render Urdu lines as a raster image (`GS v 0`) with a bundled Nastaliq font in a later phase; the `text` line shape does not need to change.
- **Logo image** at the top of the receipt (also a raster job, same phase as Urdu).
- **Code signing.** Updates and first-open warnings: the Windows and macOS builds are unsigned until certificates are bought (`CSC_LINK`, `CSC_KEY_PASSWORD` in CI); unsigned macOS builds cannot self-update.
- **`?token=` on the print server.** Still accepted in this release for hand-made links and scripts; remove it in the next one (`authorized()` in `src/printServer.ts`).
