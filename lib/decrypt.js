import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHILD = path.join(here, "decrypt-child.cjs");

// Spawn the decrypt child inside Termius' own Node runtime (ELECTRON_RUN_AS_NODE) so it can load the
// app's native @termius/libtermius + @termius/keytar. We hand data over temp files, never argv/stdout.
export async function decryptExport(encrypted, { executable, keytarModule, libtermiusModule, localKeyFile } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "termius-export-"));
  const input = path.join(tmp, "encrypted.json");
  const output = path.join(tmp, "decrypted.json");
  fs.writeFileSync(input, JSON.stringify(encrypted), { mode: 0o600 });

  const args = [CHILD, "--input", input, "--output", output, "--libtermius-module", libtermiusModule];
  if (keytarModule) args.push("--keytar-module", keytarModule);
  if (localKeyFile) args.push("--local-key-file", localKeyFile);

  try {
    const meta = await run(executable, args);
    const decrypted = JSON.parse(fs.readFileSync(output, "utf8"));
    return { decrypted, localKeySource: meta.localKeySource };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function run(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`decrypt child exited ${code}: ${stderr.trim() || "unknown error"}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim().split("\n").pop()));
      } catch {
        resolve({});
      }
    });
  });
}
