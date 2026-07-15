import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

// We read the encrypted records straight from the running app's IndexedDB by driving
// its Chromium renderer over the DevTools Protocol. This avoids reimplementing a
// Chromium-LevelDB + blink-structured-clone parser. Approach inspired by
// github.com/ZeroP27/termius-local-export.

const OPEN = 1;

export async function readIndexedDB({ executable, port = 9222, dbNames = [], launch = false } = {}) {
  const base = `http://127.0.0.1:${port}`;
  let launched = null;

  if (!(await reachable(base))) {
    if (!launch) {
      throw new Error(
        `Termius DevTools not reachable at ${base}. Either start Termius with ` +
          `--remote-debugging-port=${port}, or rerun with --launch.`,
      );
    }
    launched = spawn(executable, [`--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1"], {
      detached: true,
      stdio: "ignore",
    });
    launched.unref();
    await waitFor(base, 30000);
  }

  const target = await findUiTarget(base);
  const client = await Cdp.connect(target.webSocketDebuggerUrl);
  try {
    return await evaluate(client, dbNames);
  } finally {
    client.close();
    if (launched) launched.kill();
  }
}

async function reachable(base) {
  try {
    const res = await fetch(`${base}/json/version`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitFor(base, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await reachable(base)) return;
    await delay(500);
  }
  throw new Error(`Timed out waiting for Termius DevTools at ${base}.`);
}

async function findUiTarget(base) {
  const res = await fetch(`${base}/json/list`);
  if (!res.ok) throw new Error(`Cannot list DevTools targets: HTTP ${res.status}`);
  const targets = await res.json();
  const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  // Termius' renderer is a file:// page under its ui-process bundle.
  const ui = pages.find((t) => t.url?.startsWith("file://") && t.url.includes("ui-process"));
  const target = ui || pages.find((t) => t.url?.startsWith("file://"));
  if (!target) {
    throw new Error(`No debuggable Termius page found at ${base}. Wrong app on this port?`);
  }
  return target;
}

async function evaluate(client, dbNames) {
  const expression = `(${browserExport.toString()})(${JSON.stringify(dbNames)})`;
  const res = await client.call("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    timeout: 60000,
  }, 70000);

  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || "Runtime.evaluate failed");
  }
  if (res.result.type !== "string") throw new Error("IndexedDB export did not return JSON text.");
  return JSON.parse(res.result.value);
}

// Serialized into the renderer; enumerates the requested IndexedDB databases/stores.
async function browserExport(dbNames) {
  const toPromise = (req) =>
    new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  const available = indexedDB.databases ? await indexedDB.databases() : [];
  const wanted = dbNames && dbNames.length > 0 ? dbNames.map((name) => ({ name })) : available.filter((d) => d && d.name);

  const databases = [];
  for (const info of wanted) {
    let db;
    try {
      db = await toPromise(indexedDB.open(info.name));
    } catch {
      continue;
    }
    const stores = {};
    for (const storeName of Array.from(db.objectStoreNames)) {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const keys = await toPromise(store.getAllKeys());
      const values = await toPromise(store.getAll());
      stores[storeName] = values.map((value, i) => ({ key: keys[i], value }));
    }
    databases.push({ name: db.name, version: db.version, stores });
    db.close();
  }
  return JSON.stringify({ href: location.href, databases });
}

class Cdp {
  static connect(url, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      if (typeof WebSocket !== "function") {
        reject(new Error("Global WebSocket unavailable; use Node.js 22+."));
        return;
      }
      const socket = new WebSocket(url);
      let settled = false;
      const timer = setTimeout(() => finish(() => reject(new Error(`Timed out connecting to CDP: ${url}`))), timeoutMs);
      const finish = (fn) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };
      socket.addEventListener("open", () => finish(() => resolve(new Cdp(socket))), { once: true });
      socket.addEventListener("error", () => finish(() => reject(new Error(`Cannot connect to CDP: ${url}`))), { once: true });
    });
  }

  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    socket.addEventListener("message", (e) => this.onMessage(e.data));
    socket.addEventListener("close", () => this.failAll(new Error("CDP connection closed")));
    socket.addEventListener("error", () => this.failAll(new Error("CDP connection error")));
  }

  call(method, params = {}, timeoutMs = 30000) {
    if (this.closed || this.socket.readyState !== OPEN) return Promise.reject(new Error("CDP not open."));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP call timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  onMessage(data) {
    const text = typeof data === "string" ? data : Buffer.from(data).toString("utf8");
    const msg = JSON.parse(text);
    if (!msg.id || !this.pending.has(msg.id)) return;
    const p = this.pending.get(msg.id);
    this.pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else p.resolve(msg.result);
  }

  close() {
    this.failAll(new Error("CDP connection closed"));
    try {
      this.socket.close();
    } catch {
      // best-effort
    }
  }

  failAll(error) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
  }
}
