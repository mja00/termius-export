# termius-export

Read-only exporter for the modern **Termius** desktop app (macOS). It decrypts *your own*
saved hosts and writes them to an OpenSSH `ssh_config` and/or JSON.

Termius stores everything in an encrypted local vault (Chromium IndexedDB), so there is no plain
file to read. This tool reuses Termius's **own** native crypto to decrypt locally — no account
password, no cloud calls.

## Requirements

- macOS with Termius installed and logged in
- Node.js **22+** (uses the built-in `WebSocket` and test runner; zero npm dependencies)

## Usage

Termius must expose a Chrome DevTools port. Easiest is to let the tool launch it:

```sh
# Quit Termius first, then:
node bin/termius-export.js --launch --out ./out
```

Or start Termius yourself with `--remote-debugging-port=9222` and run without `--launch`.

```sh
node bin/termius-export.js --stdout            # print ssh_config to stdout
node bin/termius-export.js --out ./out         # write ./out/ssh_config + ./out/hosts.json
node bin/termius-export.js --include-secrets   # also export passwords + private keys (mode 600)
```

See `--help` for all flags (`--format`, `--port`, `--app-path`, `--local-key-file`).

## How it works

1. **Read (`lib/cdp.js`)** — attaches to Termius's running renderer over the Chrome DevTools
   Protocol and asks Chromium to read its own IndexedDB (`hosts`, `ssh_configs`, `ssh_identities`,
   `keys`, `groups`). This avoids parsing Chromium's LevelDB + structured-clone format by hand.
2. **Decrypt (`lib/decrypt-child.cjs`)** — runs under `ELECTRON_RUN_AS_NODE` inside Termius so it
   can load the app's native `@termius/libtermius` (libsodium) and `@termius/keytar`. Every stored
   value is a libsodium `crypto_secretbox` blob (base64, `version|type|24-byte nonce|ciphertext`)
   keyed by the device **`localKey`** from the macOS Keychain. It recursively decrypts every blob,
   parsing each record's `content` JSON so nested crypto-fields resolve too.
3. **Join (`lib/model.js`)** — resolves `host → ssh_config → identity → ssh_key` and the group tree.
4. **Format (`lib/format.js`)** — emits `ssh_config` blocks and `hosts.json`.

The account's "v5" schema and team vaults do **not** require the account password here: Termius
re-encrypts everything at rest with the device `localKey`, which is all the decrypt needs.

## Security

- **Read-only.** Never writes to Termius's data.
- The `localKey` and decrypted secrets are never printed or passed via argv; the decrypt child
  exchanges data over temp files (mode 600).
- Passwords and private keys are exported **only** with `--include-secrets`. Treat the output
  directory as sensitive; it is git-ignored by default.

## Prior art / credits

Architecture (CDP + `ELECTRON_RUN_AS_NODE`) inspired by
[`ZeroP27/termius-local-export`](https://github.com/ZeroP27/termius-local-export). The libsodium
blob format was cross-checked against [`ZacharyZcR/termius-exporter`](https://github.com/ZacharyZcR/termius-exporter).

## Disclaimer

Unofficial. Termius's internal storage can change without notice; pin/verify against your installed
version (developed against Termius macOS 9.32.x). For exporting your own data only.
