/** In-memory stand-in for a storage-domain handle, used by the service tests. */
export function fakeDomain() {
  const tables = new Map();
  let globalValue = { weeklyDay: 1, unmatchedHours: 4, bossLabel: '老板' };
  const table = (name) => {
    if (!tables.has(name)) tables.set(name, new Map());
    const m = tables.get(name);
    return {
      get: (k) => m.get(k),
      entries: () => m.entries(),
      keys: () => m.keys(),
      get size() { return m.size; },
      put: async (k, v) => { m.set(k, structuredClone(v)); },
      delete: async (k) => m.delete(k),
      deleteMany: async (ks) => { let n = 0; for (const k of ks) if (m.delete(k)) n++; return n; },
      update: async (k, fn) => { const next = fn(m.get(k)); m.set(k, structuredClone(next)); return next; },
    };
  };
  return {
    table,
    global: { get: () => globalValue, set: async (v) => { globalValue = structuredClone(v); } },
    async close() {},
  };
}
