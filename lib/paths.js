import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Termius ships native addons (@termius/keytar, @termius/libtermius) built for its
// own Electron runtime; we resolve them from the installed app rather than npm.
const MACOS_DEFAULT_APP = "/Applications/Termius.app";

export function resolveTermius({ appPath } = {}) {
  if (process.platform !== "darwin") {
    // The decrypt path is macOS-only for now (Keychain + app layout differ elsewhere).
    throw new Error(`termius-export currently supports macOS only (got ${process.platform}).`);
  }

  const app = appPath ? path.resolve(appPath) : MACOS_DEFAULT_APP;
  if (!fs.existsSync(app)) {
    throw new Error(`Termius app not found at ${app}. Pass --app-path to point at it.`);
  }

  const executable = path.join(app, "Contents/MacOS/Termius");
  const unpacked = path.join(app, "Contents/Resources/app.asar.unpacked/node_modules/@termius");
  const keytarModule = path.join(unpacked, "keytar");
  const libtermiusModule = path.join(unpacked, "libtermius");

  for (const [label, p] of [
    ["executable", executable],
    ["@termius/keytar", keytarModule],
    ["@termius/libtermius", libtermiusModule],
  ]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing ${label} at ${p}. Is this a standard Termius install?`);
    }
  }

  return { appPath: app, executable, keytarModule, libtermiusModule };
}

export function userDataDir() {
  return path.join(os.homedir(), "Library/Application Support/Termius");
}
