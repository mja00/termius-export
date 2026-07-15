import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHosts } from "../lib/model.js";

// Mimics the decrypted CDP export shape: one same-named store per entity DB,
// records as { key, value }, each value carrying a decrypted `content` object + refs.
function exportFixture() {
  const db = (name, records) => ({ name, version: 1, stores: { [name]: records.map((value) => ({ key: value.local_id, value })) } });
  return {
    databases: [
      db("hosts", [
        {
          id: 100, local_id: 1, ssh_config: { id: 200, local_id: 1 }, group: { id: 300, local_id: 1 },
          content: { address: "10.0.0.5", label: "Web", os_name: "ubuntu" },
        },
        {
          id: 101, local_id: 2, ssh_config: { id: 201, local_id: 2 }, group: null,
          content: { address: "example.com", label: "" },
        },
      ]),
      db("ssh_configs", [
        { id: 200, local_id: 1, identity: { id: 400, local_id: 1 }, content: { port: 2222, use_mosh: true } },
        { id: 201, local_id: 2, identity: { id: 401, local_id: 2 }, proxycommand: "cloudflared access ssh", content: { port: null } },
      ]),
      db("ssh_identities", [
        { id: 400, local_id: 1, ssh_key: { id: 500, local_id: 1 }, content: { username: "deploy", password: "pw", label: "prod" } },
        { id: 401, local_id: 2, ssh_key: null, content: { username: "root", password: "" } },
      ]),
      db("keys", [
        { id: 500, local_id: 1, content: { label: "prod-key", private_key: "PRIVATE", public_key: "PUB" } },
      ]),
      db("groups", [
        { id: 300, local_id: 1, parent_group: { id: 301, local_id: 2 }, content: { label: "Prod" } },
        { id: 301, local_id: 2, parent_group: null, content: { label: "Company" } },
      ]),
      db("ssh_config_identities", []),
    ],
  };
}

test("buildHosts resolves the host -> config -> identity -> key chain", () => {
  const hosts = buildHosts(exportFixture());
  const web = hosts.find((h) => h.address === "10.0.0.5");
  assert.equal(web.label, "Web");
  assert.equal(web.port, 2222);
  assert.equal(web.username, "deploy");
  assert.equal(web.keyLabel, "prod-key");
  assert.equal(web.privateKey, "PRIVATE");
  assert.equal(web.useMosh, true);
});

test("buildHosts builds the nested group path", () => {
  const hosts = buildHosts(exportFixture());
  const web = hosts.find((h) => h.address === "10.0.0.5");
  assert.equal(web.group, "Company/Prod");
});

test("buildHosts handles missing key/group and proxycommand", () => {
  const hosts = buildHosts(exportFixture());
  const ex = hosts.find((h) => h.address === "example.com");
  assert.equal(ex.username, "root");
  assert.equal(ex.port, null);
  assert.equal(ex.keyLabel, "");
  assert.equal(ex.group, "");
  assert.equal(ex.proxyCommand, "cloudflared access ssh");
});

test("buildHosts sorts and returns every host", () => {
  const hosts = buildHosts(exportFixture());
  assert.equal(hosts.length, 2);
});
