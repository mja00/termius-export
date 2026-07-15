import fs from "node:fs";
import path from "node:path";
import { resolveTermius } from "./paths.js";
import { readIndexedDB } from "./cdp.js";
import { decryptExport } from "./decrypt.js";
import { buildHosts } from "./model.js";
import { assignAliases, toSshConfig, toJson } from "./format.js";

// Only the entity databases we need to resolve hosts + connection details.
const DB_NAMES = ["hosts", "ssh_configs", "ssh_identities", "ssh_config_identities", "keys", "groups"];

export async function runExport(opts = {}) {
  const termius = resolveTermius({ appPath: opts.appPath });

  const encrypted = await readIndexedDB({
    executable: termius.executable,
    port: opts.port ?? 9222,
    dbNames: DB_NAMES,
    launch: Boolean(opts.launch),
  });

  const { decrypted, localKeySource } = await decryptExport(encrypted, {
    executable: termius.executable,
    keytarModule: termius.keytarModule,
    libtermiusModule: termius.libtermiusModule,
    localKeyFile: opts.localKeyFile,
  });

  const hosts = buildHosts(decrypted);
  return { hosts, localKeySource };
}

// Write ssh config + json (+ optional secrets) to a directory. Returns the files written.
export function writeOutputs(hosts, { out, format = "both", includeSecrets = false } = {}) {
  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  const written = [];
  const keyFiles = includeSecrets ? writeKeyFiles(hosts, out) : new Map();

  if (format === "ssh" || format === "both") {
    const file = path.join(out, "ssh_config");
    fs.writeFileSync(file, toSshConfig(hosts, { includeSecrets, keyFiles }), { mode: 0o600 });
    written.push(file);
  }
  if (format === "json" || format === "both") {
    const file = path.join(out, "hosts.json");
    fs.writeFileSync(file, `${JSON.stringify(toJson(hosts, { includeSecrets }), null, 2)}\n`, { mode: 0o600 });
    written.push(file);
  }
  return written;
}

// Returns Map<alias, keyFilePath>. Keyed by alias so it matches toSshConfig's aliasing,
// which is deterministic across calls.
function writeKeyFiles(hosts, out) {
  const dir = path.join(out, "keys");
  const map = new Map();
  let wroteAny = false;
  for (const host of assignAliases(hosts)) {
    if (!host.privateKey) continue;
    if (!wroteAny) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      wroteAny = true;
    }
    const file = path.join(dir, `${host.alias}.key`);
    const body = host.privateKey.endsWith("\n") ? host.privateKey : `${host.privateKey}\n`;
    fs.writeFileSync(file, body, { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    map.set(host.alias, file);
  }
  return map;
}
