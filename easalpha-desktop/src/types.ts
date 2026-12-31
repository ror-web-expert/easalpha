// Shared types. The PrintLine / PrintJob / EasAlphaDesktop shapes are the contract
// the web POS calls on window.easalphaDesktop; keep names and shapes stable.

export type PrintLine =
  | { text: string; align?: "left" | "center" | "right"; bold?: boolean; size?: 1 | 2 }
  | { qr: string }
  /** Code 128 of the data, the data printed under it. `bars` ("1" a bar module, "0" a space) is set by the web app for
   *  transports that draw the bars themselves (the system driver); ESC/POS printers encode the data on their own. */
  | { barcode: string; bars?: string }
  | { feed: number }
  | { divider: true }
  | { cut: true }
  | { drawer: true };

export type PrintRole = "receipt" | "kitchen" | "report";
export type PrinterRole = "receipt" | "kitchen";
/** "usb" (a direct write through a native module that was never packed into the installer) was dropped in 0.7.0: a USB
 *  receipt printer is installed in the operating system and added as a System printer. */
export type PrinterKind = "network" | "system";
export type PaperWidth = 58 | 80;
/** How a { barcode } line reaches the printer: GS k 73 with the "{B" code set prefix (Epson and most makes), the same
 *  without the prefix (clones that print "{B" as part of the number), or the value as a text line (no barcode). */
export type BarcodeMode = "code128" | "plain" | "off";
/** How a system printer is sent a job: "raw" passes the ESC/POS bytes through the OS queue (cuts the paper, opens the
 *  drawer; any receipt printer); "driver" prints a page through the driver (printers that do not take ESC/POS). */
export type SystemMode = "raw" | "driver";

export type PrintJob = {
  role: PrintRole;
  printerId?: string;
  lines: PrintLine[];
  copies?: number;
};

export type PrintResult = { ok: boolean; error?: string };

/** A printer as stored in settings.json. */
export type PrinterConfig = {
  id: string;
  name: string;
  kind: PrinterKind;
  width: PaperWidth;
  role?: PrinterRole;
  /** Default "code128". */
  barcode?: BarcodeMode;
  /** network */
  host?: string;
  port?: number;
  /** system (OS printer queue name) */
  systemName?: string;
  /** system: default "raw". */
  systemMode?: SystemMode;
  /** Saved as a direct USB printer by a version before 0.7.0: it now prints through the default printer of this
   *  computer until someone picks its real one in Printers (saving the printer there clears this). */
  wasUsb?: true;
};

/** The shape returned to the web POS and the print server. */
export type PrinterInfo = {
  id: string;
  name: string;
  kind: PrinterKind;
  width: PaperWidth;
  role?: PrinterRole;
};

export type Settings = {
  webUrl: string;
  printServerPort: number;
  /** Tablets send this with every print job (Authorization: Bearer); without it anyone on the shop's network could print or open the drawer. */
  printServerToken?: string;
  /** Web addresses (origins) whose pages may call the print server, besides webUrl. Unset: webUrl and https://easalpha.com. */
  printServerOrigins?: string[];
  printers: PrinterConfig[];
  /** Release feed for self-update (a folder holding latest.yml and the installers). Empty = the feed built into the app. */
  updateUrl?: string;
  /** Touch terminals: open full screen at launch. */
  fullScreen?: boolean;
  /** Touch terminals: kiosk mode (full screen, no window controls); Ctrl+Shift+K leaves it. */
  kiosk?: boolean;
};

export type PrintServerStatus = { host: string; port: number; running: boolean; token?: string };

export const DEFAULT_SETTINGS: Settings = {
  webUrl: "https://easalpha.com",
  printServerPort: 9977,
  printers: [],
};
