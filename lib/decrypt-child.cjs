#!/usr/bin/env node
// Runs under: ELECTRON_RUN_AS_NODE=1 /Applications/Termius.app/Contents/MacOS/Termius decrypt-child.cjs
// It reuses Termius' own native @termius/libtermius (libsodium) + @termius/keytar, so we never
// reimplement crypto. Reads an encrypted IndexedDB export (JSON), decrypts every value in place with
// the device `localKey`, and writes the decrypted tree back out.
//
// I/O is via files (paths passed as args) so nothing sensitive crosses argv/stdout.
const fs = require("node:fs");
const path = require("node:path");

main().catch((err) => {
  console.error(err && err.message ? err.message : String(err));
  process.exit(1);
});

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const encrypted = JSON.parse(fs.readFileSync(opts.input, "utf8"));

  const localKey = await loadLocalKey(opts);
  const cryptor = createCryptor(opts.libtermiusModule, localKey);

  const decrypted = decryptDeep(encrypted, cryptor);

  fs.mkdirSync(path.dirname(opts.output), { recursive: true, mode: 0o700 });
  fs.writeFileSync(opts.output, `${JSON.stringify(decrypted)}\n`, { mode: 0o600 });
  fs.chmodSync(opts.output, 0o600);
  process.stdout.write(`${JSON.stringify({ output: opts.output, localKeySource: opts.localKeySource })}\n`);
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--input") opts.input = argv[++i];
    else if (a === "--output") opts.output = argv[++i];
    else if (a === "--keytar-module") opts.keytarModule = argv[++i];
    else if (a === "--libtermius-module") opts.libtermiusModule = argv[++i];
    else if (a === "--local-key-file") opts.localKeyFile = argv[++i];
    else throw new Error(`unknown child arg: ${a}`);
  }
  for (const k of ["input", "output", "libtermiusModule"]) {
    if (!opts[k]) throw new Error(`missing child option: --${k}`);
  }
  return opts;
}

async function loadLocalKey(opts) {
  if (opts.localKeyFile) {
    opts.localKeySource = "local-key-file";
    return fs.readFileSync(opts.localKeyFile, "utf8").trim();
  }
  if (process.env.TERMIUS_LOCAL_KEY) {
    opts.localKeySource = "env";
    return process.env.TERMIUS_LOCAL_KEY.trim();
  }
  if (opts.keytarModule) {
    const keytar = require(opts.keytarModule);
    for (const service of ["Termius", "Termius (MAS)", "termius", "com.termius-dmg.mac"]) {
      try {
        const value = await keytar.getPassword(service, "localKey");
        if (looksLikeKey(value)) {
          opts.localKeySource = "keychain";
          return value;
        }
      } catch {
        // try next service name
      }
    }
  }
  throw new Error(
    "Cannot obtain Termius localKey. Grant Keychain access, or pass --local-key-file / TERMIUS_LOCAL_KEY.",
  );
}

function looksLikeKey(v) {
  return typeof v === "string" && /^[A-Za-z0-9+/=]{32,}$/.test(v);
}

function createCryptor(libtermiusModule, localKey) {
  const { crypto } = require(libtermiusModule);
  crypto.init();
  const system = crypto.systems.FromEncryptionKey(Buffer.from(localKey, "base64"));
  return (b64) => {
    const out = system.decrypt(Buffer.from(b64, "base64"));
    return out ? out.toString() : null;
  };
}

// Walk the export; decrypt every sodium blob (base64 starting with "B"). When a decrypted value is
// itself JSON (a record's `content`), parse it and keep recursing so nested crypto-fields resolve too.
function decryptDeep(value, decrypt) {
  if (typeof value === "string") return decryptString(value, decrypt);
  if (Array.isArray(value)) return value.map((v) => decryptDeep(v, decrypt));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = decryptDeep(v, decrypt);
    return out;
  }
  return value;
}

function decryptString(value, decrypt) {
  if (!isSodiumBlob(value)) return value;
  let plain;
  try {
    plain = decrypt(value);
  } catch {
    return value;
  }
  if (plain == null || !isTextual(plain)) return value;
  const parsed = tryJson(plain);
  return parsed === undefined ? plain : decryptDeep(parsed, decrypt);
}

function isSodiumBlob(value) {
  // Sodium ciphertext base64 begins with "B" (version byte 0x04..0x07); min frame 42 bytes.
  return typeof value === "string" && value.length >= 56 && value[0] === "B" && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function tryJson(s) {
  const t = s[0];
  if (t !== "{" && t !== "[") return undefined;
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function isTextual(s) {
  if (s.length === 0) return true;
  let printable = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127)) printable += 1;
  }
  return printable / s.length > 0.9;
}
