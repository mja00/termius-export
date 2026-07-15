#!/usr/bin/env node
import { parseArgs, HELP } from "../lib/args.js";
import { runExport, writeOutputs } from "../lib/index.js";
import { toSshConfig } from "../lib/format.js";

main().catch((err) => {
  console.error(`termius-export: ${err.message}`);
  process.exit(1);
});

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }

  const { hosts, localKeySource } = await runExport(opts);
  const withAddress = hosts.filter((h) => h.address);
  console.error(`Decrypted ${hosts.length} hosts (${withAddress.length} with an address) via localKey (${localKeySource}).`);

  if (opts.stdout) {
    process.stdout.write(toSshConfig(hosts, { includeSecrets: opts.includeSecrets }));
    return;
  }

  const written = writeOutputs(hosts, opts);
  console.error(`Wrote:\n${written.map((f) => `  ${f}`).join("\n")}`);
  if (opts.includeSecrets) console.error("Secrets included — the output directory contains private keys (mode 600).");
}
