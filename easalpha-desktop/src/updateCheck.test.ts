import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { downloadPageUrl, feedFile, isNewer, noticeFor, parseFeedUrl, parseFeedVersion, updateMode } from "./updateCheck";

test("Windows and the AppImage update themselves; a Mac and a .deb are told to download", () => {
  assert.equal(updateMode("win32", {}, true), "auto");
  assert.equal(updateMode("linux", { APPIMAGE: "/home/x/EasAlpha POS-0.7.0.AppImage" }, true), "auto");
  assert.equal(updateMode("linux", {}, true), "manual"); // the .deb
  assert.equal(updateMode("darwin", {}, true), "manual"); // not signed: macOS will not install a download
  assert.equal(updateMode("win32", {}, false), "none"); // a development run
});

test("the feed file of each system and the version it names", () => {
  assert.equal(feedFile("win32"), "latest.yml");
  assert.equal(feedFile("darwin"), "latest-mac.yml");
  assert.equal(feedFile("linux"), "latest-linux.yml");
  const yml = "version: 0.7.0\nfiles:\n  - url: EasAlpha POS-0.7.0-mac.zip\n    sha512: abc\n    size: 1\npath: EasAlpha POS-0.7.0-mac.zip\nreleaseDate: '2027-01-02T10:00:00.000Z'\n";
  assert.equal(parseFeedVersion(yml), "0.7.0");
  assert.equal(parseFeedVersion("version: '1.2.3-beta.1'\r\n"), "1.2.3-beta.1");
  assert.equal(parseFeedVersion("<html>Not found</html>"), null);
  assert.equal(parseFeedUrl("provider: generic\nurl: https://easalpha.com/downloads/\nupdaterCacheDirName: easalpha-desktop-updater\n"), "https://easalpha.com/downloads");
  assert.equal(parseFeedUrl("provider: github\nowner: x\n"), null);
});

test("a version is newer only when it is later", () => {
  assert.equal(isNewer("0.7.0", "0.6.2"), true);
  assert.equal(isNewer("0.10.0", "0.9.9"), true);
  assert.equal(isNewer("1.0.0", "0.99.99"), true);
  assert.equal(isNewer("0.7.0", "0.7.0"), false);
  assert.equal(isNewer("0.6.2", "0.7.0"), false);
  assert.equal(isNewer("v0.7.1", "0.7.0"), true);
  assert.equal(isNewer("0.7.0", "0.7.0-beta.1"), true);
  assert.equal(isNewer("0.7.0-beta.1", "0.7.0"), false);
});

test("what the cashier is asked when a shift is closed", () => {
  assert.equal(noticeFor("downloaded", "auto"), "restart"); // "Update now?"
  assert.equal(noticeFor("manual", "manual"), "download"); // "A new version is ready, download it"
  for (const state of ["idle", "checking", "available", "up-to-date", "error", "unsupported"]) {
    assert.equal(noticeFor(state, "auto"), "none", state);
    assert.equal(noticeFor(state, "manual"), "none", state);
  }
  assert.equal(noticeFor("downloaded", "none"), "none");
  assert.equal(downloadPageUrl("https://easalpha.com/"), "https://easalpha.com/download");
});

test("the Windows installer is one file for 32-bit and 64-bit, and the other systems are as before", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  const win = pkg.build.win.target;
  assert.equal(win.length, 1, "one Windows target, so one installer");
  assert.equal(win[0].target, "nsis");
  assert.deepEqual([...win[0].arch].sort(), ["ia32", "x64"]);
  // electron-builder joins the two into one "EasAlpha POS Setup <version>.exe" unless this is switched off; that name
  // is what the Download page and latest.yml use.
  assert.notEqual(pkg.build.nsis.buildUniversalInstaller, false);
  assert.equal(pkg.build.nsis.artifactName, undefined);
  assert.equal(pkg.build.productName, "EasAlpha POS");
  assert.deepEqual(pkg.build.linux.target, ["AppImage", "deb"]);
  assert.deepEqual(pkg.build.mac.target.map((t: { target: string }) => t.target), ["dmg", "zip"]);
  // The direct USB driver was never a dependency; nothing native is built into the installers.
  assert.deepEqual(Object.keys(pkg.dependencies), ["electron-updater"]);
});
