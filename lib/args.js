export const HELP = `termius-export — decrypt your own Termius hosts to an OpenSSH config or JSON

Usage:
  termius-export [options]

Options:
  --out <dir>          Output directory (default: ./termius-export)
  --format <fmt>       ssh | json | both (default: both)
  --stdout             Print the ssh config to stdout instead of writing files
  --include-secrets    Also export passwords + private keys (writes keys/ with mode 600)
  --launch             Launch Termius with a debug port if it is not already reachable
  --port <n>           Chrome DevTools remote-debugging port (default: 9222)
  --app-path <path>    Path to Termius.app (default: /Applications/Termius.app)
  --local-key-file <f> Read the localKey from a file instead of the macOS Keychain
  -h, --help           Show this help

Notes:
  Read-only: never writes to Termius data. Requires Termius (logged in) and Node 22+.
  Termius must expose a DevTools port; use --launch, or start it with --remote-debugging-port.`;

export function parseArgs(argv) {
  const opts = {
    out: "./termius-export",
    format: "both",
    stdout: false,
    includeSecrets: false,
    launch: false,
    port: 9222,
    appPath: null,
    localKeyFile: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--out": opts.out = need(argv, ++i, arg); break;
      case "--format": opts.format = need(argv, ++i, arg); break;
      case "--stdout": opts.stdout = true; break;
      case "--include-secrets": opts.includeSecrets = true; break;
      case "--launch": opts.launch = true; break;
      case "--port": opts.port = Number.parseInt(need(argv, ++i, arg), 10); break;
      case "--app-path": opts.appPath = need(argv, ++i, arg); break;
      case "--local-key-file": opts.localKeyFile = need(argv, ++i, arg); break;
      case "-h":
      case "--help": opts.help = true; break;
      default:
        throw new Error(`Unknown option: ${arg} (see --help)`);
    }
  }

  if (!["ssh", "json", "both"].includes(opts.format)) {
    throw new Error(`--format must be ssh, json, or both (got "${opts.format}")`);
  }
  if (!Number.isInteger(opts.port) || opts.port <= 0) {
    throw new Error("--port must be a positive integer");
  }
  return opts;
}

function need(argv, index, flag) {
  const value = argv[index];
  if (value === undefined || value.startsWith("--")) throw new Error(`${flag} requires a value`);
  return value;
}
