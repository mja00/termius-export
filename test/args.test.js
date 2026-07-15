import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../lib/args.js";

test("parseArgs applies defaults", () => {
  const o = parseArgs([]);
  assert.equal(o.out, "./termius-export");
  assert.equal(o.format, "both");
  assert.equal(o.port, 9222);
  assert.equal(o.includeSecrets, false);
});

test("parseArgs reads values and flags", () => {
  const o = parseArgs(["--out", "/tmp/x", "--format", "ssh", "--include-secrets", "--launch", "--port", "9333"]);
  assert.equal(o.out, "/tmp/x");
  assert.equal(o.format, "ssh");
  assert.equal(o.includeSecrets, true);
  assert.equal(o.launch, true);
  assert.equal(o.port, 9333);
});

test("parseArgs rejects an invalid format", () => {
  assert.throws(() => parseArgs(["--format", "yaml"]), /--format must be/);
});

test("parseArgs rejects a missing value", () => {
  assert.throws(() => parseArgs(["--out"]), /--out requires a value/);
});

test("parseArgs rejects unknown options", () => {
  assert.throws(() => parseArgs(["--nope"]), /Unknown option/);
});
