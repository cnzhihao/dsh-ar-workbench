/**
 * Plugin-owned storage over the Host storage hub (`ctx.storage`).
 * One KV unit named "ar-workbench": tables are kept in memory and every write is persisted per record.
 * Uses only the hub's documented contract (BackendRegistry → KvFacet.open → KvUnit), so the bundle has no dependencies.
 */
/** Storage unit names must match /^[a-z][a-z0-9_]*$/ (no hyphens). */
export const DOMAIN_NAME = 'ar_workbench';
export const DOMAIN_VERSION = 1;
export const TABLES = ['customers', 'contracts', 'receivables', 'payments', 'matches', 'invoices', 'logs', 'imports', 'audit'];
export const DEFAULT_SETTINGS = { weeklyDay: 1, unmatchedHours: 4, bossLabel: '老板' };

/** Field defaults applied on load and on write, so records written by older versions keep their shape. */
const DEFAULTS = {
  customers: { aliases: [], contact: null, owner: null, defaultTermsDays: null, status: 'active' },
  contracts: { contractNo: null, status: 'active', notes: null },
  receivables: { kind: 'other', dueDate: null, dueDaysAfterSign: null, signedDate: null, owner: null, status: 'open', disputeReason: null, promisedDate: null },
  payments: { memo: null, bankRef: null },
  matches: { note: null },
  invoices: { receivableId: null },
  logs: { channel: 'other', promisedDate: null },
  imports: {},
  audit: { before: null, after: null, reason: null },
};

function withDefaults(name, value) {
  return { ...(DEFAULTS[name] || {}), ...(value || {}) };
}

/**
 * Open the unit on the first backend that offers a KV facet.
 * Returns a handle shaped like a storage domain: table(name) → KvTable-like, global.get/set, close().
 */
export async function openStore(ctx, log) {
  const hub = ctx.storage;
  const names = hub.backend.names();
  const problems = [];
  let unit = null;
  let backendName = null;
  for (const n of names) {
    const backend = hub.backend.get(n);
    if (!backend?.kv) continue;
    try {
      unit = await backend.kv.open({ name: DOMAIN_NAME, version: DOMAIN_VERSION, tables: TABLES, hasGlobal: true });
      backendName = n;
      break;
    } catch (error) {
      problems.push(`${n}: ${error?.message || error}`);
    }
  }
  if (!unit) {
    throw new Error(`没有可用的存储后端（已尝试：${names.join(', ') || '无'}${problems.length ? `；${problems.join('；')}` : ''}）`);
  }
  log?.info?.(`ar-workbench: storage opened on backend "${backendName}"`);

  const loaded = await unit.loadAll();
  const tables = new Map();
  for (const name of TABLES) {
    const map = new Map();
    for (const [key, value] of Object.entries(loaded.tables?.[name] || {})) map.set(key, withDefaults(name, value));
    tables.set(name, map);
  }
  let globalValue = loaded.global && typeof loaded.global === 'object' ? { ...DEFAULT_SETTINGS, ...loaded.global } : { ...DEFAULT_SETTINGS };

  function makeTable(name) {
    const map = tables.get(name);
    return {
      get: (key) => map.get(key),
      entries: () => map.entries(),
      keys: () => map.keys(),
      get size() { return map.size; },
      async put(key, value) {
        const record = withDefaults(name, value);
        await unit.putRecord(name, key, record);
        map.set(key, record);
      },
      async delete(key) {
        await unit.deleteRecord(name, key);
        return map.delete(key);
      },
      async deleteMany(keys) {
        await unit.deleteRecords(name, keys);
        let n = 0;
        for (const key of keys) if (map.delete(key)) n++;
        return n;
      },
      async update(key, fn) {
        const next = withDefaults(name, fn(map.get(key)));
        await unit.putRecord(name, key, next);
        map.set(key, next);
        return next;
      },
    };
  }

  return {
    backendName,
    table: makeTable,
    global: {
      get: () => globalValue,
      async set(value) {
        globalValue = { ...DEFAULT_SETTINGS, ...value };
        await unit.setGlobal(globalValue);
      },
    },
    async close() {
      await unit.close();
    },
  };
}
