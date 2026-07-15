import { test } from "node:test";
import assert from "node:assert/strict";
import { assignAliases, toSshConfig, toJson } from "../lib/format.js";

const hosts = () => [
  { label: "Web Server", address: "10.0.0.5", port: 2222, username: "deploy", group: "Prod", identityLabel: "prod", keyLabel: "prod-key", privateKey: "PRIV", password: "pw" },
  { label: "Web Server", address: "10.0.0.6", port: 22, username: "root", keyLabel: "" },
  { label: "", address: "example.com", port: null, username: "", proxyCommand: "cf access ssh" },
];

test("assignAliases slugifies and de-duplicates", () => {
  const aliased = assignAliases(hosts());
  assert.deepEqual(aliased.map((h) => h.alias), ["web-server", "web-server-2", "example-com"]);
});

test("toSshConfig renders fields and omits default port 22", () => {
  const cfg = toSshConfig(hosts());
  assert.match(cfg, /Host web-server\n {2}HostName 10\.0\.0\.5\n {2}User deploy\n {2}Port 2222/);
  // second host uses port 22 -> no Port line
  assert.match(cfg, /Host web-server-2\n {2}HostName 10\.0\.0\.6\n {2}User root\n/);
  assert.doesNotMatch(cfg, /Port 22\b/);
  assert.match(cfg, /Host example-com\n {2}HostName example\.com\n {2}ProxyCommand cf access ssh/);
});

test("toSshConfig references key files only with secrets", () => {
  const keyFiles = new Map([["web-server", "/out/keys/web-server.key"]]);
  const withSecrets = toSshConfig(hosts(), { includeSecrets: true, keyFiles });
  assert.match(withSecrets, /IdentityFile \/out\/keys\/web-server\.key/);
  const without = toSshConfig(hosts());
  assert.doesNotMatch(without, /IdentityFile/);
  assert.match(without, /# key: prod-key/);
});

test("toJson redacts secrets by default and includes them on request", () => {
  const plain = toJson(hosts());
  assert.equal("password" in plain[0], false);
  assert.equal("privateKey" in plain[0], false);
  const secret = toJson(hosts(), { includeSecrets: true });
  assert.equal(secret[0].password, "pw");
  assert.equal(secret[0].privateKey, "PRIV");
});
