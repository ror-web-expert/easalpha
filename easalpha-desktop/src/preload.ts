// Exposed to the web POS as window.easalphaDesktop (contextIsolation on).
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
};

contextBridge.exposeInMainWorld("easalphaDesktop", api);
