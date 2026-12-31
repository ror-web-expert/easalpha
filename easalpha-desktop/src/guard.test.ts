import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crashAction, isAppPage, isOwnFile, navigationVerdict, systemLine, windowTitle } from "./guard";
import { initLog, log, logFile } from "./log";

const WEB = "https://easalpha.com";
const OFFLINE = "/opt/EasAlpha POS/resources/app/ui/offline.html";

test("only a page of the web app itself counts as the till: the whole origin, never the start of the address", () => {
  for (const ok of ["https://easalpha.com", "https://easalpha.com/pos/orders?show=unpaid", "https://EASALPHA.com/setup", "https://easalpha.com:443/pos"]) assert.equal(isAppPage(ok, WEB), true, ok);
  for (const bad of [
    "https://easalpha.com.evil.test/pos", // passed before 0.7.0: the address only had to start the same
    "https://easalpha.com@evil.test/pos",
    "https://evil.test/https://easalpha.com/",
    "http://easalpha.com/pos", // not the secure site
    "https://easalpha.com:8443/pos",
    "https://www.easalpha.com/pos",
    "file:///home/x/easalpha.com/index.html",
    "javascript:alert(1)",
    "about:blank",
    "",
    null,
    undefined,
  ]) assert.equal(isAppPage(bad, WEB), false, String(bad));
});

test("a developer machine and an owner's own server are the configured address, port and all", () => {
  assert.equal(isAppPage("http://127.0.0.1:3000/pos", "http://127.0.0.1:3000"), true);
  assert.equal(isAppPage("http://127.0.0.1:3001/api/v1", "http://127.0.0.1:3000"), false);
  assert.equal(isAppPage("https://127.0.0.1:3000/pos", "http://127.0.0.1:3000"), false);
  // A server set as http that sends everyone on to https is still itself.
  assert.equal(isAppPage("https://pos.example.pk/setup", "http://pos.example.pk"), true);
  assert.equal(isAppPage("http://pos.example.pk/setup", "https://pos.example.pk"), false);
});

test("the window stays in the web app; another site opens in the browser; a file or a script goes nowhere", () => {
  assert.equal(navigationVerdict("https://easalpha.com/admin", WEB, OFFLINE), "stay");
  assert.equal(navigationVerdict("file:///opt/EasAlpha%20POS/resources/app/ui/offline.html?url=https%3A%2F%2Feasalpha.com%2Fsetup", WEB, OFFLINE), "stay");
  assert.equal(navigationVerdict("https://easalpha.com.evil.test/pos", WEB, OFFLINE), "browser");
  assert.equal(navigationVerdict("https://wa.me/923001234567", WEB, OFFLINE), "browser");
  assert.equal(navigationVerdict("mailto:support@easalpha.com", WEB, OFFLINE), "browser");
  assert.equal(navigationVerdict("file:///etc/passwd", WEB, OFFLINE), "block");
  assert.equal(navigationVerdict("file:///opt/EasAlpha%20POS/resources/app/ui/settings.html", WEB, OFFLINE), "block");
  assert.equal(navigationVerdict("javascript:alert(1)", WEB, OFFLINE), "block");
  assert.equal(navigationVerdict("data:text/html,<script>1</script>", WEB, OFFLINE), "block");
});

test("the app's own page on a Windows disk is recognised", () => {
  const file = "C:\\Program Files\\EasAlpha POS\\resources\\app\\ui\\settings.html";
  assert.equal(isOwnFile("file:///C:/Program%20Files/EasAlpha%20POS/resources/app/ui/settings.html", file), true);
  assert.equal(isOwnFile("file:///C:/Program%20Files/EasAlpha%20POS/resources/app/ui/other.html", file), false);
  assert.equal(isOwnFile("https://easalpha.com/ui/settings.html", file), false);
});

test("the window's title names the business once the till has said it", () => {
  assert.equal(windowTitle(), "EasAlpha POS");
  assert.equal(windowTitle("  "), "EasAlpha POS");
  assert.equal(windowTitle(" Sky   Cafe "), "Sky Cafe - EasAlpha POS");
  assert.ok(windowTitle("x".repeat(200)).length <= 75);
});

test("About says which Windows the computer has and whether the app is the 32-bit or the 64-bit one", () => {
  assert.equal(systemLine("win32", "10.0.19045", "x64"), "Windows 10 (10.0.19045), 64-bit");
  assert.equal(systemLine("win32", "10.0.22631", "x64"), "Windows 11 (10.0.22631), 64-bit");
  assert.equal(systemLine("win32", "10.0.19045", "ia32"), "Windows 10 (10.0.19045), 32-bit");
  // The 32-bit app on 64-bit Windows (WOW64).
  assert.equal(systemLine("win32", "10.0.19045", "ia32", { PROCESSOR_ARCHITEW6432: "AMD64" }), "Windows 10 (10.0.19045), 64-bit; this app is the 32-bit one");
  assert.equal(systemLine("win32", "6.1.7601", "ia32"), "Windows 7 (6.1.7601), 32-bit");
  assert.equal(systemLine("darwin", "23.4.0", "arm64"), "macOS (Darwin 23.4.0), Apple Silicon");
  assert.equal(systemLine("linux", "6.8.0-163-generic", "x64"), "Linux 6.8.0-163-generic, 64-bit");
});

test("a crashed screen is opened again, and the third crash in a minute asks instead", () => {
  let r = crashAction([], 1000);
  assert.deepEqual(r, { action: "reload", times: [1000] });
  r = crashAction(r.times, 20_000);
  assert.equal(r.action, "reload");
  r = crashAction(r.times, 40_000);
  assert.equal(r.action, "ask");
  // Two crashes an hour apart are two separate accidents.
  assert.equal(crashAction([1000, 2000], 3_600_000).action, "reload");
});

test("the log file is written, never fails, and keeps one older file when it is full", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-log-"));
  initLog(dir);
  assert.equal(logFile(), path.join(dir, "logs", "app.log"));
  log("info", "started", { a: 1 });
  log("error", new Error("boom"));
  const text = fs.readFileSync(logFile(), "utf8");
  assert.match(text, /INFO started \{"a":1\}\n/);
  assert.match(text, /ERROR Error: boom/);
  for (let i = 0; i < 400; i++) log("info", "x".repeat(3000));
  assert.ok(fs.existsSync(logFile() + ".1"), "the full file was set aside");
  assert.ok(fs.statSync(logFile()).size <= 512 * 1024);
  assert.deepEqual(fs.readdirSync(path.join(dir, "logs")).sort(), ["app.log", "app.log.1"]);
  // A folder that cannot be written is silence, not an error.
  initLog(path.join(dir, "logs", "app.log"));
  assert.doesNotThrow(() => log("info", "nowhere"));
  fs.rmSync(dir, { recursive: true, force: true });
});
