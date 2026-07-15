// Turn the decrypted IndexedDB export into a flat list of hosts with their connection details,
// resolving the host -> ssh_config -> identity -> ssh_key -> group reference chain.

const DB = {
  hosts: "hosts",
  configs: "ssh_configs",
  identities: "ssh_identities",
  configIdentities: "ssh_config_identities",
  keys: "keys",
  groups: "groups",
};

export function buildHosts(decrypted) {
  const stores = indexStores(decrypted);
  const configs = refMap(stores[DB.configs]);
  const identities = refMap(stores[DB.identities]);
  const keys = refMap(stores[DB.keys]);
  const groups = refMap(stores[DB.groups]);
  const configIdentities = stores[DB.configIdentities] || [];

  const hosts = (stores[DB.hosts] || []).map((host) => {
    const config = resolve(configs, host.ssh_config);
    let identity = resolve(identities, field(config, "identity"));
    if (!identity && config) {
      const link = configIdentities.find((ci) => sameRef(ci.ssh_config, refOf(config)));
      identity = resolve(identities, link?.identity);
    }
    const key = resolve(keys, field(identity, "ssh_key"));

    return {
      label: field(host, "label") || "",
      address: field(host, "address") || "",
      port: numeric(field(config, "port")),
      username: field(identity, "username") || "",
      group: groupPath(groups, host.group),
      identityLabel: field(identity, "label") || "",
      keyLabel: field(key, "label") || "",
      useMosh: Boolean(field(config, "use_mosh")),
      agentForwarding: field(config, "agent_forwarding"),
      proxyCommand: config?.proxycommand || null,
      osName: field(host, "os_name") || null,
      lastUsed: field(host, "interaction_date") || null,
      // secrets — emitted only when the caller opts in
      password: field(identity, "password") || "",
      privateKey: field(key, "private_key") || "",
      publicKey: field(key, "public_key") || "",
      passphrase: field(key, "passphrase") || "",
    };
  });

  hosts.sort((a, b) => (a.label || a.address).localeCompare(b.label || b.address));
  return hosts;
}

function indexStores(decrypted) {
  const out = {};
  for (const db of decrypted.databases || []) {
    // Each Termius entity DB holds a single same-named object store.
    const records = Object.values(db.stores || {})[0] || [];
    out[db.name] = records.map((r) => r.value).filter(Boolean);
  }
  return out;
}

// Prefer the decrypted `content` model, fall back to the denormalized top-level copy.
function field(entity, key) {
  if (!entity) return undefined;
  const fromContent = entity.content && typeof entity.content === "object" ? entity.content[key] : undefined;
  return fromContent !== undefined && fromContent !== null ? fromContent : entity[key];
}

function refMap(records) {
  const map = new Map();
  for (const value of records || []) {
    if (value?.id != null) map.set(`id:${value.id}`, value);
    if (value?.local_id != null) map.set(`lid:${value.local_id}`, value);
  }
  return map;
}

function resolve(map, ref) {
  if (!ref) return null;
  if (ref.id != null && map.has(`id:${ref.id}`)) return map.get(`id:${ref.id}`);
  if (ref.local_id != null && map.has(`lid:${ref.local_id}`)) return map.get(`lid:${ref.local_id}`);
  return null;
}

function refOf(entity) {
  return { id: entity?.id, local_id: entity?.local_id };
}

function sameRef(a, b) {
  if (!a || !b) return false;
  return (a.id != null && a.id === b.id) || (a.local_id != null && a.local_id === b.local_id);
}

function groupPath(groups, ref) {
  const parts = [];
  let current = resolve(groups, ref);
  const guard = new Set();
  while (current && !guard.has(current)) {
    guard.add(current);
    const label = field(current, "label");
    if (label) parts.unshift(label);
    current = resolve(groups, current.parent_group);
  }
  return parts.join("/");
}

function numeric(v) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}
