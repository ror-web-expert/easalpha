// Exposed to the web POS as window.easalphaDesktop (contextIsolation on). The main process answers these calls only
// for a page of the web app itself (main.ts, fromTill): any other page in the window is refused.
import { contextBridge, ipcRenderer } from "electron";
import type { PrintJob, PrintResult, PrinterInfo, PrintServerStatus } from "./types";

const api = {
  version: process.env.EASALPHA_DESKTOP_VERSION ?? "0.0.0",
  listPrinters: (): Promise<PrinterInfo[]> => ipcRenderer.invoke("easalpha:listPrinters"),
  print: (job: PrintJob): Promise<PrintResult> => ipcRenderer.invoke("easalpha:print", job),
  openPrinterSettings: (): void => {
    void ipcRenderer.invoke("easalpha:openPrinterSettings");
  },
  printServer: (): Promise<PrintServerStatus> => ipcRenderer.invoke("easalpha:printServer"),
  // A copy on this computer's disk of what the till has not sent yet, and of each closed shift (backup.ts).
  backupPut: (rec: unknown): Promise<boolean> => ipcRenderer.invoke("easalpha:backupPut", rec),
  backupDone: (ids: (string | { id: string; v?: number })[]): Promise<boolean> => ipcRenderer.invoke("easalpha:backupDone", ids),
  backupPending: (businessId: string): Promise<unknown[]> => ipcRenderer.invoke("easalpha:backupPending", businessId),
  backupSaveShift: (doc: unknown): Promise<{ ok: boolean; file?: string; error?: string }> => ipcRenderer.invoke("easalpha:backupSaveShift", doc),
  backupInfo: (): Promise<{ dir: string; files: number; pending: number; keepDays: number; bytes: number }> => ipcRenderer.invoke("easalpha:backupInfo"),
  openBackupFolder: (): void => {
    void ipcRenderer.invoke("easalpha:openBackupFolder");
  },
  // The business this till is paired to, for the window's title ("Sky Cafe - EasAlpha POS").
  setBusinessName: (name: string): void => {
    void ipcRenderer.invoke("easalpha:setBusinessName", name).catch(() => undefined);
  },
  // A shift was just closed: the app asks "Update now?" when a new version is waiting.
  shiftClosed: (): Promise<boolean> => ipcRenderer.invoke("easalpha:shiftClosed"),
};

contextBridge.exposeInMainWorld("easalphaDesktop", api);
