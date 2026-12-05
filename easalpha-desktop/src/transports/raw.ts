// "system" printers in raw mode: the ESC/POS bytes go through the operating system's print queue untouched, so a
// printer installed with a Windows driver (the maker's POS-80 driver, Generic / Text Only, a USB port) still gets the
// feed-and-cut and drawer commands. The driver-page mode (system.ts) renders a page, and a page has no cut: the
// driver cuts only if its own "cut at end of document" option is on, and only at the end of a page that may be too
// short for the receipt (client report, 5 Dec 2026: no cut, and sometimes half a receipt, on the web and desktop).
//
// Windows: winspool.drv OpenPrinter / StartDocPrinter("RAW") / WritePrinter through PowerShell. The helper is compiled
// once into the app's data folder and loaded from there on later jobs (compiling it each time costs about a second).
// macOS and Linux: `lp -o raw`.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HELPER_VERSION = 1;

/** The C# helper: one static Send(printer, file) that writes the file to the queue as a RAW document. */
export const RAW_HELPER_CS = `
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class EasAlphaRawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { [MarshalAs(UnmanagedType.LPWStr)] public string pDocName; [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPWStr)] public string pDataType; }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool OpenPrinter(string name, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)] static extern int StartDocPrinter(IntPtr h, int level, [In] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] buf, int count, out int written);
  public static void Send(string printer, string file) {
    byte[] data = File.ReadAllBytes(file);
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Cannot open printer '" + printer + "' (Windows error " + Marshal.GetLastWin32Error() + ")");
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = "EasAlpha receipt"; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("The printer driver refused a RAW job (Windows error " + Marshal.GetLastWin32Error() + "). Switch this printer to 'Driver page' in Printers.");
      try {
        if (!StartPagePrinter(h)) throw new Exception("StartPagePrinter failed (Windows error " + Marshal.GetLastWin32Error() + ")");
        int written;
        bool ok = WritePrinter(h, data, data.Length, out written);
        EndPagePrinter(h);
        if (!ok || written != data.Length) throw new Exception("Only " + written + " of " + data.Length + " bytes reached the printer (Windows error " + Marshal.GetLastWin32Error() + ")");
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}`;

/**
 * The PowerShell script. Printer name, job file, helper paths come in environment variables, so no name or path is
 * ever pasted into the script (a printer called "Bar's printer" would break quoting). An empty name means the
 * Windows default printer.
 */
export const RAW_PS1 = [
  "$ErrorActionPreference = 'Stop'",
  "try {",
  "  if (Test-Path -LiteralPath $env:EA_RAW_DLL) { Add-Type -LiteralPath $env:EA_RAW_DLL }",
  "  else {",
  "    $src = [IO.File]::ReadAllText($env:EA_RAW_CS)",
  "    try { Add-Type -TypeDefinition $src -OutputAssembly $env:EA_RAW_DLL; Add-Type -LiteralPath $env:EA_RAW_DLL } catch { Add-Type -TypeDefinition $src }",
  "  }",
  "  $name = $env:EA_RAW_PRINTER",
  "  if ([string]::IsNullOrEmpty($name)) { Add-Type -AssemblyName System.Drawing; $name = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }",
  "  [EasAlphaRawPrint]::Send($name, $env:EA_RAW_FILE)",
  "} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }",
].join("\n");

export type RawCommand = { file: string; args: string[]; env?: Record<string, string> };

/** The command that sends `jobFile` to `printer` on this platform (exported for the tests). */
export function rawCommand(platform: NodeJS.Platform, printer: string | undefined, jobFile: string, helperDir: string): RawCommand {
  if (platform === "win32") {
    return {
      file: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", RAW_PS1],
      env: {
        EA_RAW_PRINTER: printer ?? "",
        EA_RAW_FILE: jobFile,
        EA_RAW_CS: path.join(helperDir, `easalpha-raw-${HELPER_VERSION}.cs`),
        EA_RAW_DLL: path.join(helperDir, `easalpha-raw-${HELPER_VERSION}.dll`),
      },
    };
  }
  return { file: "lp", args: [...(printer ? ["-d", printer] : []), "-o", "raw", jobFile] };
}

let helperDirCache: string | undefined;

/** Where the compiled helper lives: Electron's data folder when running in the app, else the temp folder. */
function helperDir(): string {
  if (helperDirCache) return helperDirCache;
  let dir = os.tmpdir();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require("electron") as typeof import("electron");
    if (app?.getPath) dir = app.getPath("userData");
  } catch {
    /* outside Electron (tests) */
  }
  fs.mkdirSync(dir, { recursive: true });
  const cs = path.join(dir, `easalpha-raw-${HELPER_VERSION}.cs`);
  if (!fs.existsSync(cs)) fs.writeFileSync(cs, RAW_HELPER_CS);
  helperDirCache = dir;
  return dir;
}

/** Writes the bytes to the OS queue of `printer` (empty: the default printer) as a RAW job. */
export function sendRawToSystemPrinter(printer: string | undefined, data: Buffer, timeoutMs = 30000): Promise<void> {
  const jobFile = path.join(os.tmpdir(), `easalpha-job-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.bin`);
  fs.writeFileSync(jobFile, data);
  const cmd = rawCommand(process.platform, printer, jobFile, process.platform === "win32" ? helperDir() : os.tmpdir());
  return new Promise<void>((resolve, reject) => {
    execFile(cmd.file, cmd.args, { timeout: timeoutMs, windowsHide: true, env: { ...process.env, ...cmd.env } }, (err, _stdout, stderr) => {
      fs.rmSync(jobFile, { force: true });
      if (!err) return resolve();
      const why = String(stderr || "").trim() || err.message;
      reject(new Error(`Raw print to ${printer || "the default printer"} failed: ${why}`));
    });
  });
}
