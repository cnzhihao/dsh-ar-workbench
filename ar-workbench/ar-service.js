/**
 * Pure business logic for the AR workbench. The UI (HTTP) and the agent tool call the same methods.
 * Dates are local 'YYYY-MM-DD' strings; money is rounded to 2 decimals.
 */
const DAY_MS = 86400000;

export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const dt = parseDate(s);
  dt.setDate(dt.getDate() + n);
  return localDate(dt);
}
export function daysBetween(from, to) {
  return Math.round((parseDate(to) - parseDate(from)) / DAY_MS);
}
export function round2(n) {
  return Math.round(n * 100) / 100;
}
export function normalizeDate(raw) {
  const s = String(raw || '').trim();
  let m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!m) m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return null;
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}
/** Normalize a company name for matching: NFKC, lowercase, drop spaces, parentheses content and punctuation. */
export function normalizeName(s) {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]/g, '')
    .replace(/[（(][^)）]*[)）]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}
/** Strip common company suffixes (repeatedly, outermost first) so "XX培训有限公司" matches "XX培训". */
export function coreName(s) {
  let out = normalizeName(s);
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/(有限责任公司|股份有限公司|有限公司|股份公司|集团公司|集团|公司|培训中心|培训学校|培训)$/, '');
    if (next === out) break;
    out = next;
  }
  return out;
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Minimal CSV parser (quotes, CRLF, delimiter auto-detect among tab / comma / semicolon). */
export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/).find((l) => l.trim()) || '';
  const best = ['\t', ',', ';'].map((d) => ({ d, n: firstLine.split(d).length - 1 })).sort((a, b) => b.n - a.n)[0];
  const delim = best.n > 0 ? best.d : ',';
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function headerIndex(headers, candidates) {
  for (const c of candidates) {
    const n = normalizeName(c);
    const i = headers.findIndex((h) => h.includes(n));
    if (i >= 0) return i;
  }
  return -1;
}

/** Operations reachable from the HTTP API and the agent tool. */
export const OPS = new Set([
  'view', 'suggest',
  'addCustomer', 'updateCustomer',
  'addContract', 'addReceivable', 'updateReceivable',
  'markSigned', 'setDispute', 'clearDispute', 'setBadDebt', 'reopen',
  'logCall', 'setPromise',
  'importBank', 'importInvoices',
  'confirmMatch', 'deleteMatch',
  'updateSettings',
]);

/**
 * 只能人在页面上做的操作：回款入账（确认配单）和撤销入账。
 * AI 工具的操作列表里没有它们，硬传也拒绝；不靠 AI 自己传 confirmed 参数（参数是 AI 自己填的，拦不住）。
 */
export const USER_ONLY = new Set(['confirmMatch', 'deleteMatch']);

/** 没传操作人时的默认值（老代码、测试直接调 service 时）。 */
const DEFAULT_ACTOR = { via: 'page' };

export class ArService {
  constructor(domain) {
    this.d = domain;
    this.settings = domain.global;
  }
  table(n) { return this.d.table(n); }
  all(n) { return Array.from(this.table(n).entries(), ([, v]) => v); }
  get(n, id) { return this.table(n).get(id); }
  async put(n, v) { await this.table(n).put(v.id, v); return v; }
  async update(n, id, fn) { return this.table(n).update(id, fn); }
  /** Local timestamp 'YYYY-MM-DD HH:mm:ss.mmm' so date slices never drift across the UTC boundary. */
  now() {
    const d = new Date();
    const p = (n, w = 2) => String(n).padStart(w, '0');
    return `${localDate(d)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
  }
  today() { return localDate(); }
  settingsValue() { return this.settings.get(); }
  actorName(actor) { return actor?.name || this.settingsValue().bossLabel; }
  /** 记一条变更：谁、从哪个入口（页面 / AI）、改了什么（旧值 → 新值）、原因。 */
  async audit({ op, targetId, before = null, after = null, reason = null }, actor = DEFAULT_ACTOR) {
    return this.put('audit', { id: makeId('aud'), at: this.now(), op, targetId, before, after, reason, by: this.actorName(actor), via: actor?.via || 'page' });
  }

  // ---------- customers ----------
  async addCustomer({ name, aliases = [], contact = null, owner = null, defaultTermsDays = null }) {
    if (!name || !String(name).trim()) throw new Error('客户名称不能为空');
    const existing = this.findCustomer(name);
    if (existing) return existing;
    const c = {
      id: makeId('c'), name: String(name).trim(), aliases: (aliases || []).map((a) => String(a).trim()).filter(Boolean),
      contact: contact || null, owner: owner || null, defaultTermsDays: defaultTermsDays ?? null, status: 'active', createdAt: this.now(),
    };
    return this.put('customers', c);
  }
  async updateCustomer({ id, ...patch }) {
    const cur = this.get('customers', id);
    if (!cur) throw new Error('客户不存在');
    return this.update('customers', id, (v) => ({ ...v, ...patch, id: v.id }));
  }
  findCustomer(q) {
    const n = normalizeName(q);
    if (!n) return undefined;
    const list = this.all('customers');
    const core = coreName(q);
    return list.find((c) => c.id === q || normalizeName(c.name) === n || c.aliases.some((a) => normalizeName(a) === n))
      || list.find((c) => core && coreName(c.name) === core)
      || list.find((c) => { const cn = normalizeName(c.name); return cn && (cn.includes(n) || n.includes(cn)); });
  }
  async ensureCustomer(name, owner) {
    const ex = this.findCustomer(name);
    if (ex) return ex;
    return this.addCustomer({ name, owner: owner || null });
  }

  // ---------- contracts & receivables ----------
  /**
   * nodes: [{ label, kind, amount, dueDate?, dueDaysAfterSign?, owner? }]
   * Typical training contract: deposit (dueDate) + final (dueDaysAfterSign, starts as pending_sign).
   */
  async addContract({ customerId, customerName, contractNo, title, totalAmount, signDate, owner, nodes, notes }) {
    if (!Array.isArray(nodes) || nodes.length === 0) throw new Error('至少要有一个收款节点');
    const customer = customerId ? this.get('customers', customerId) : await this.ensureCustomer(customerName, owner);
    if (!customer) throw new Error('请填写客户名称');
    const total = round2(Number(totalAmount));
    if (!(total > 0)) throw new Error('合同总额要大于 0');
    const sum = round2(nodes.reduce((s, n) => s + Number(n.amount || 0), 0));
    if (Math.abs(sum - total) > 0.005) throw new Error(`节点金额合计 ${sum} 和合同总额 ${total} 不一致`);
    const at = this.now();
    const contract = await this.put('contracts', {
      id: makeId('ct'), customerId: customer.id, contractNo: contractNo || null, title: title || '培训合同', totalAmount: total,
      signDate: normalizeDate(signDate) || this.today(), status: 'active', notes: notes || null, createdAt: at,
    });
    const created = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const finalNode = n.dueDaysAfterSign !== undefined && n.dueDaysAfterSign !== null && n.dueDaysAfterSign !== '';
      const pendingSign = n.kind === 'final' && !n.dueDate;
      created.push(await this.put('receivables', {
        id: makeId('r'), contractId: contract.id, customerId: customer.id, seq: i + 1, label: n.label || (n.kind === 'deposit' ? '定金' : n.kind === 'final' ? '尾款' : `节点 ${i + 1}`),
        kind: n.kind || 'other', amount: round2(Number(n.amount)),
        dueDate: n.dueDate ? normalizeDate(n.dueDate) : null,
        dueDaysAfterSign: finalNode ? Number(n.dueDaysAfterSign) : null,
        signedDate: null, owner: n.owner || owner || customer.owner || null,
        status: pendingSign ? 'pending_sign' : 'open', disputeReason: null, promisedDate: null, createdAt: at,
      }));
    }
    return { contract, receivables: created };
  }
  async addReceivable(args) {
    const contract = this.get('contracts', args.contractId);
    if (!contract) throw new Error('合同不存在');
    const seq = this.all('receivables').filter((r) => r.contractId === contract.id).length + 1;
    return this.put('receivables', {
      id: makeId('r'), contractId: contract.id, customerId: contract.customerId, seq, label: args.label || `节点 ${seq}`,
      kind: args.kind || 'other', amount: round2(Number(args.amount)), dueDate: args.dueDate ? normalizeDate(args.dueDate) : null,
      dueDaysAfterSign: args.dueDaysAfterSign ? Number(args.dueDaysAfterSign) : null, signedDate: null,
      owner: args.owner || contract.owner || null, status: args.kind === 'final' && !args.dueDate ? 'pending_sign' : 'open',
      disputeReason: null, promisedDate: args.promisedDate || null, createdAt: this.now(),
    });
  }
  /** 改节点。改金额或到期日必须写原因，并记变更；金额不能改到比已核销的还少。 */
  async updateReceivable({ id, reason = null, ...patch }, actor = DEFAULT_ACTOR) {
    const cur = this.get('receivables', id);
    if (!cur) throw new Error('节点不存在');
    const allowed = ['label', 'amount', 'dueDate', 'dueDaysAfterSign', 'owner'];
    const next = { ...cur };
    for (const k of allowed) if (patch[k] !== undefined) next[k] = patch[k];
    if (patch.amount !== undefined) next.amount = round2(Number(patch.amount));
    if (patch.dueDate !== undefined) next.dueDate = patch.dueDate ? normalizeDate(patch.dueDate) : null;
    const before = {};
    const after = {};
    for (const k of allowed) if (next[k] !== cur[k]) { before[k] = cur[k]; after[k] = next[k]; }
    if (!Object.keys(after).length) return cur;
    if (('amount' in after || 'dueDate' in after) && !(reason && String(reason).trim())) throw new Error('改金额或到期日必须写原因');
    if ('amount' in after) {
      if (!(next.amount > 0)) throw new Error('金额要大于 0');
      const paid = round2((this.matchesByReceivable().get(id) || []).reduce((sum, m) => sum + m.amount, 0));
      if (next.amount < paid - 0.005) throw new Error(`金额不能改到比已核销的 ${paid} 还少；先撤销核销`);
    }
    const saved = await this.update('receivables', id, () => next);
    await this.audit({ op: 'updateReceivable', targetId: id, before, after, reason: reason ? String(reason).trim() : null }, actor);
    return saved;
  }
  // 以下改状态的操作都记变更（需求 §4、§9：核销、标争议、标坏账、改金额 / 到期日都要留痕）。
  async markSigned({ id, signedDate }, actor = DEFAULT_ACTOR) {
    const r = this.get('receivables', id);
    if (!r) throw new Error('节点不存在');
    const sd = normalizeDate(signedDate) || this.today();
    const dueDate = r.dueDaysAfterSign !== null && r.dueDaysAfterSign !== undefined ? addDays(sd, Number(r.dueDaysAfterSign)) : sd;
    const saved = await this.update('receivables', id, (v) => ({ ...v, signedDate: sd, dueDate, status: v.status === 'pending_sign' ? 'open' : v.status }));
    await this.audit({ op: 'markSigned', targetId: id, before: { signedDate: r.signedDate, dueDate: r.dueDate, status: r.status }, after: { signedDate: sd, dueDate, status: saved.status } }, actor);
    return saved;
  }
  async setDispute({ id, reason }, actor = DEFAULT_ACTOR) {
    if (!reason || !String(reason).trim()) throw new Error('标争议必须写原因');
    const r = this.get('receivables', id);
    if (!r) throw new Error('节点不存在');
    const saved = await this.update('receivables', id, (v) => ({ ...v, status: 'disputed', disputeReason: String(reason).trim() }));
    await this.audit({ op: 'setDispute', targetId: id, before: { status: r.status }, after: { status: 'disputed' }, reason: String(reason).trim() }, actor);
    return saved;
  }
  async clearDispute({ id }, actor = DEFAULT_ACTOR) {
    const r = this.get('receivables', id);
    if (!r) throw new Error('节点不存在');
    const saved = await this.update('receivables', id, (v) => ({ ...v, status: 'open' }));
    await this.audit({ op: 'clearDispute', targetId: id, before: { status: r.status }, after: { status: 'open' } }, actor);
    return saved;
  }
  async setBadDebt({ id, reason }, actor = DEFAULT_ACTOR) {
    const r = this.get('receivables', id);
    if (!r) throw new Error('节点不存在');
    const saved = await this.update('receivables', id, (v) => ({ ...v, status: 'bad_debt', disputeReason: reason || v.disputeReason }));
    await this.audit({ op: 'setBadDebt', targetId: id, before: { status: r.status }, after: { status: 'bad_debt' }, reason: reason || null }, actor);
    return saved;
  }
  async reopen({ id }, actor = DEFAULT_ACTOR) {
    const r = this.get('receivables', id);
    if (!r) throw new Error('节点不存在');
    const status = r.dueDate ? 'open' : 'pending_sign';
    const saved = await this.update('receivables', id, (v) => ({ ...v, status }));
    await this.audit({ op: 'reopen', targetId: id, before: { status: r.status }, after: { status } }, actor);
    return saved;
  }

  // ---------- collection logs & promises ----------
  async logCall({ receivableId, who, channel = 'other', note, promisedDate, clearPromise = false }) {
    const r = this.get('receivables', receivableId);
    if (!r) throw new Error('节点不存在');
    if (!note || !String(note).trim()) throw new Error('客户怎么说要写一句');
    // Without a new promise the previous promise date is kept; clearPromise drops it when the customer backs out.
    const pd = clearPromise ? null : promisedDate ? normalizeDate(promisedDate) : null;
    const log = await this.put('logs', {
      id: makeId('log'), receivableId: r.id, customerId: r.customerId, who: who || this.settingsValue().bossLabel, channel,
      note: String(note).trim(), promisedDate: pd, at: this.now(),
    });
    let receivable = r;
    if (clearPromise) receivable = await this.update('receivables', r.id, (v) => ({ ...v, promisedDate: null }));
    else if (pd) receivable = await this.update('receivables', r.id, (v) => ({ ...v, promisedDate: pd }));
    return { log, receivable };
  }
  async setPromise({ receivableId, promisedDate }) {
    const r = this.get('receivables', receivableId);
    if (!r) throw new Error('节点不存在');
    const pd = normalizeDate(promisedDate);
    if (!pd) throw new Error('承诺日格式应为 YYYY-MM-DD');
    return this.update('receivables', r.id, (v) => ({ ...v, promisedDate: pd }));
  }

  // ---------- computed views ----------
  matchesByReceivable() {
    const map = new Map();
    for (const m of this.all('matches')) {
      if (!map.has(m.receivableId)) map.set(m.receivableId, []);
      map.get(m.receivableId).push(m);
    }
    return map;
  }
  matchesByPayment() {
    const map = new Map();
    for (const m of this.all('matches')) {
      if (!map.has(m.paymentId)) map.set(m.paymentId, []);
      map.get(m.paymentId).push(m);
    }
    return map;
  }
  computeReceivable(r, byRecv, today) {
    const paid = round2((byRecv.get(r.id) || []).reduce((s, m) => s + m.amount, 0));
    const outstanding = round2(r.amount - paid);
    let overdueDays = 0;
    if (r.dueDate && outstanding > 0) overdueDays = Math.max(0, -daysBetween(today, r.dueDate));
    let state;
    if (r.status === 'bad_debt') state = 'bad_debt';
    else if (r.status === 'disputed') state = 'disputed';
    else if (outstanding <= 0) state = 'paid';
    else if (!r.dueDate) state = 'pending_sign';
    else if (paid > 0) state = 'partial';
    else {
      const dd = daysBetween(today, r.dueDate);
      state = dd > 0 ? 'unpaid' : dd === 0 ? 'due' : 'overdue';
    }
    const bucket = overdueDays === 0 ? (state === 'partial' || state === 'unpaid' || state === 'due' ? 'current' : null)
      : overdueDays <= 30 ? '1-30' : overdueDays <= 60 ? '31-60' : overdueDays <= 90 ? '61-90' : '90+';
    const openish = outstanding > 0 && state !== 'disputed' && state !== 'bad_debt';
    const promisedMissed = openish && !!r.promisedDate && r.promisedDate < today;
    const promisedToday = openish && r.promisedDate === today;
    return { ...r, paid, outstanding, state, overdueDays, bucket, promisedMissed, promisedToday };
  }
  receivables(today = this.today()) {
    const byRecv = this.matchesByReceivable();
    return this.all('receivables').map((r) => this.computeReceivable(r, byRecv, today)).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.seq - b.seq);
  }
  payments() {
    const byPay = this.matchesByPayment();
    return this.all('payments').map((p) => {
      const matched = round2((byPay.get(p.id) || []).reduce((s, m) => s + m.amount, 0));
      return { ...p, matched, remaining: round2(p.amount - matched), unmatched: p.amount - matched > 0.005 };
    }).sort((a, b) => b.date.localeCompare(a.date));
  }
  chaseList(today = this.today()) {
    return this.receivables(today)
      .filter((r) => r.outstanding > 0 && (r.promisedMissed || r.promisedToday || r.overdueDays > 0 || r.state === 'due'))
      .sort((a, b) => Number(b.promisedMissed) - Number(a.promisedMissed) || b.overdueDays - a.overdueDays || b.outstanding - a.outstanding);
  }
  weekRange(today = this.today()) {
    const dow = parseDate(today).getDay();
    const start = addDays(today, -((dow + 6) % 7)); // Monday
    return { start, end: addDays(start, 6) };
  }
  overview(today = this.today()) {
    const rs = this.receivables(today);
    const { start, end } = this.weekRange(today);
    const open = rs.filter((r) => r.outstanding > 0 && r.state !== 'bad_debt');
    const aging = { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0, pending_sign: 0, disputed: 0 };
    for (const r of rs) {
      if (r.outstanding <= 0 || r.state === 'bad_debt') continue;
      if (r.state === 'disputed') aging.disputed += r.outstanding;
      else if (r.state === 'pending_sign') aging.pending_sign += r.outstanding;
      else aging[r.bucket || 'current'] += r.outstanding;
    }
    const weekExpected = open.filter((r) => r.dueDate && r.dueDate >= start && r.dueDate <= end && r.state !== 'disputed').reduce((s, r) => s + r.outstanding, 0);
    const weekReceived = this.all('matches').filter((m) => m.confirmedAt.slice(0, 10) >= start && m.confirmedAt.slice(0, 10) <= end).reduce((s, m) => s + m.amount, 0);
    const total = open.reduce((s, r) => s + r.outstanding, 0);
    const overdue = open.filter((r) => r.overdueDays > 0 && r.state !== 'disputed').reduce((s, r) => s + r.outstanding, 0);
    const paid = rs.reduce((s, r) => s + r.paid, 0);
    for (const k of Object.keys(aging)) aging[k] = round2(aging[k]);
    return {
      today, week: { start, end },
      total: round2(total), overdue: round2(overdue), paid: round2(paid),
      weekExpected: round2(weekExpected), weekReceived: round2(weekReceived),
      counts: { open: open.length, overdue: open.filter((r) => r.overdueDays > 0).length, promisedMissed: rs.filter((r) => r.promisedMissed).length, pendingSign: rs.filter((r) => r.state === 'pending_sign').length, disputed: rs.filter((r) => r.state === 'disputed').length, unmatched: this.payments().filter((p) => p.unmatched).length },
      aging,
    };
  }
  customerDetail(customerId) {
    const c = this.get('customers', customerId);
    if (!c) throw new Error('客户不存在');
    const rs = this.receivables().filter((r) => r.customerId === customerId);
    return {
      customer: c,
      contracts: this.all('contracts').filter((x) => x.customerId === customerId),
      receivables: rs,
      outstanding: round2(rs.reduce((s, r) => s + (r.state === 'bad_debt' ? 0 : r.outstanding), 0)),
      logs: this.all('logs').filter((l) => l.customerId === customerId).sort((a, b) => b.at.localeCompare(a.at)),
      invoices: this.all('invoices').filter((i) => i.customerId === customerId),
    };
  }
  view() {
    const today = this.today();
    // Insertion order (the in-memory table keeps it) decides "latest" when stamps tie; display sorts newest first.
    const logsAll = this.all('logs');
    const logByReceivable = {};
    for (const l of logsAll) {
      if (!logByReceivable[l.receivableId]) logByReceivable[l.receivableId] = { count: 0, last: null };
      const entry = logByReceivable[l.receivableId];
      entry.count++;
      entry.last = l;
    }
    const logs = logsAll.map((l, i) => ({ l, i })).sort((a, b) => b.l.at.localeCompare(a.l.at) || b.i - a.i).map((x) => x.l);
    const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
    const matches = this.all('matches').map((m, i) => ({ m, i })).sort((a, b) => b.m.confirmedAt.localeCompare(a.m.confirmedAt) || b.i - a.i).slice(0, 50).map((x) => x.m).map((m) => ({
      ...m,
      payment: pick(this.get('payments', m.paymentId) || {}, ['payer', 'date', 'amount']),
      receivable: pick(this.get('receivables', m.receivableId) || {}, ['label', 'customerId', 'kind']),
    }));
    return {
      today,
      settings: this.settingsValue(),
      overview: this.overview(today),
      chase: this.chaseList(today),
      receivables: this.receivables(today),
      customers: this.all('customers'),
      contracts: this.all('contracts'),
      payments: this.payments(),
      logs: logs.slice(0, 200),
      logByReceivable,
      matches,
      invoices: this.all('invoices'),
      imports: this.all('imports').sort((a, b) => b.at.localeCompare(a.at)),
      /** 最近的变更记录（改金额、到期日，确认和撤销核销），新的在前。AI 用 view 就能回答「谁改过、为什么」。 */
      // 先倒序再按时间排：同一毫秒里的几条，也是后写的在前（sort 是稳定的）
      audit: this.all('audit').reverse().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
    };
  }

  // ---------- imports ----------
  async importBank({ fileName = '流水.csv', text }) {
    const all = parseCsv(text);
    if (all.length < 2) throw new Error('流水至少要有表头和一行数据');
    // 很多银行导出的文件，表头前面还有账号、起止日期这类信息行：在前 10 行里找第一行认得出的表头
    const PAYER = ['付款方名称', '付款方', '对方户名', '交易对手', '对方名称', '付款人', '对方账户名'];
    const IN = ['收入金额', '收入', '贷方发生额', '贷方'];
    const AMT = ['交易金额', '金额', '发生额'];
    const DATE = ['交易日期', '入账日期', '记账日期', '交易时间', '记账时间', '日期', '时间'];
    const isHeader = (row) => {
      const hs = row.map(normalizeName);
      return headerIndex(hs, PAYER) >= 0 && (headerIndex(hs, IN) >= 0 || headerIndex(hs, AMT) >= 0) && headerIndex(hs, DATE) >= 0;
    };
    const at0 = all.slice(0, 10).findIndex(isHeader);
    if (at0 < 0) throw new Error('认不出表头：至少要能认出"付款方"、"金额/收入"、"日期"三列（前 10 行里都没找到）');
    const rows = all.slice(at0);
    const headers = rows[0].map(normalizeName);
    const iPayer = headerIndex(headers, PAYER);
    const iIn = headerIndex(headers, IN);
    const iAmt = headerIndex(headers, AMT);
    const iDate = headerIndex(headers, DATE);
    const iMemo = headerIndex(headers, ['摘要', '用途', '附言', '备注', '交易摘要']);
    // 「序号」是行号，每次导出都会变，不能当流水号（当了会误删别的款、又重复导入同一笔）
    const iRef = headerIndex(headers, ['流水号', '交易流水号', '凭证号', '参考号']);
    const importId = makeId('imp');
    const at = this.now();
    const existing = this.all('payments');
    let added = 0;
    let skipped = 0;
    const problems = [];
    for (const r of rows.slice(1)) {
      const payer = (r[iPayer] || '').trim();
      const rawAmount = iIn >= 0 && (r[iIn] || '').trim() !== '' ? r[iIn] : r[iAmt] || '';
      const amount = parseFloat(String(rawAmount).replace(/[,，\s¥￥]/g, ''));
      const date = normalizeDate(r[iDate]);
      if (!payer || !(amount > 0)) { skipped++; continue; }
      if (!date) { problems.push(`日期认不出：${r[iDate]}`); skipped++; continue; }
      const bankRef = iRef >= 0 && r[iRef] ? r[iRef].trim() : null;
      // 两边都有流水号：只按流水号判重（同一天同一客户付两笔一样的钱，流水号不同，都要留下）；
      // 有一边没有流水号：才按日期 + 付款方 + 金额判重。
      const dup = existing.find((p) => (bankRef && p.bankRef
        ? p.bankRef === bankRef
        : p.date === date && p.payer === payer && p.amount === round2(amount)));
      if (dup) { skipped++; continue; }
      const p = { id: makeId('pay'), date, amount: round2(amount), payer, memo: iMemo >= 0 ? (r[iMemo] || '').trim() || null : null, bankRef, sourceFile: fileName, importId, createdAt: at };
      await this.put('payments', p);
      existing.push(p);
      added++;
    }
    await this.put('imports', { id: importId, kind: 'bank', fileName, rows: added, at });
    return { added, skipped, problems, importId };
  }
  async importInvoices({ fileName = '发票.csv', text, rows: jsonRows }) {
    const rows = jsonRows || parseCsv(text);
    if (!Array.isArray(rows) || rows.length === 0) throw new Error('没有发票数据');
    const hasHeader = rows[0].some((c) => /发票|号码|日期|金额|客户|购买方|价税/.test(String(c)));
    const data = hasHeader ? rows.slice(1) : rows;
    const headers = hasHeader ? rows[0].map(normalizeName) : null;
    let iNo = 0; let iCust = 1; let iAmt = 2; let iDate = 3;
    if (headers) {
      iNo = headerIndex(headers, ['发票号码', '发票号']);
      iCust = headerIndex(headers, ['购买方名称', '客户名称', '购方名称', '购买方', '客户']);
      iAmt = headerIndex(headers, ['价税合计', '金额', '价税合计金额', '合计金额']);
      iDate = headerIndex(headers, ['开票日期', '日期']);
      if (iNo < 0 || iCust < 0 || iAmt < 0 || iDate < 0) throw new Error('认不出表头：至少要能认出"发票号码"、"购买方/客户"、"金额"、"开票日期"');
    }
    const importId = makeId('imp');
    const open = this.receivables().filter((r) => r.outstanding > 0 && r.state !== 'bad_debt');
    const existingNos = new Set(this.all('invoices').map((i) => i.invoiceNo));
    let added = 0; let skipped = 0; let linked = 0;
    for (const r of data) {
      const invoiceNo = String(r[iNo] || '').trim();
      const customerName = String(r[iCust] || '').trim();
      const amount = round2(parseFloat(String(r[iAmt] || '').replace(/[,，\s¥￥]/g, '')));
      const invoiceDate = normalizeDate(r[iDate]);
      if (!invoiceNo || !customerName || !(amount > 0) || !invoiceDate) { skipped++; continue; }
      if (existingNos.has(invoiceNo)) { skipped++; continue; }
      const customer = await this.ensureCustomer(customerName);
      const receivable = open.find((x) => x.customerId === customer.id && Math.abs(x.outstanding - amount) < 0.005);
      const invoice = { id: makeId('inv'), invoiceNo, customerId: customer.id, amount, invoiceDate, receivableId: null, importId };
      if (receivable) { invoice.receivableId = receivable.id; linked++; }
      await this.put('invoices', invoice);
      existingNos.add(invoiceNo);
      added++;
    }
    await this.put('imports', { id: importId, kind: 'invoice', fileName, rows: added, at: this.now() });
    return { added, skipped, linked, importId };
  }

  // ---------- matching ----------
  suggest({ paymentId }) {
    const p = this.get('payments', paymentId);
    if (!p) throw new Error('到账不存在');
    const payer = normalizeName(p.payer);
    const payerCore = coreName(p.payer);
    const customers = this.all('customers');
    const scoredCustomers = customers.map((c) => {
      let s = 0;
      for (const raw of [c.name, ...c.aliases]) {
        const n = normalizeName(raw);
        if (!n) continue;
        if (n === payer) s = Math.max(s, 100);
        else if (payer.includes(n) || n.includes(payer)) s = Math.max(s, 80 - Math.min(30, Math.abs(n.length - payer.length)));
        else {
          const core = coreName(raw);
          if (core && payerCore && (payerCore.includes(core) || core.includes(payerCore))) s = Math.max(s, 50);
        }
      }
      return { customer: c, score: s };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    const open = this.receivables().filter((r) => r.outstanding > 0 && r.state !== 'bad_debt');
    const byPay = this.matchesByPayment();
    const remaining = round2(p.amount - (byPay.get(p.id) || []).reduce((s, m) => s + m.amount, 0));
    const out = [];
    for (const { customer, score } of scoredCustomers.slice(0, 3)) {
      for (const r of open.filter((x) => x.customerId === customer.id)) {
        let s = score;
        if (Math.abs(r.outstanding - remaining) < 0.005) s += 60;
        else if (remaining > r.outstanding) s += 15;
        if (r.promisedDate && Math.abs(daysBetween(p.date, r.promisedDate)) <= 7) s += 20;
        if (r.dueDate && daysBetween(p.date, r.dueDate) >= -7) s += 10;
        if (r.state === 'disputed') s -= 40;
        out.push({ receivable: r, customer, score: s });
      }
    }
    if (out.length === 0) for (const r of open) {
      if (Math.abs(r.outstanding - remaining) < 0.005) out.push({ receivable: r, customer: this.get('customers', r.customerId), score: 30 });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 3).map((x) => ({ ...x, suggestedAmount: round2(Math.min(remaining, x.receivable.outstanding)) }));
  }
  async confirmMatch({ paymentId, receivableId, amount, note }, actor = DEFAULT_ACTOR) {
    if (actor?.via === 'agent') throw new Error('确认配单是回款入账，只能由人在页面上点');
    const p = this.get('payments', paymentId);
    if (!p) throw new Error('到账不存在');
    const byPay = this.matchesByPayment();
    const remaining = round2(p.amount - (byPay.get(p.id) || []).reduce((s, m) => s + m.amount, 0));
    const r = this.receivables().find((x) => x.id === receivableId);
    if (!r) throw new Error('节点不存在');
    const amt = round2(amount === undefined || amount === null || amount === '' ? Math.min(remaining, r.outstanding) : Number(amount));
    if (!(amt > 0)) throw new Error('配单金额要大于 0');
    if (amt > remaining + 0.005) throw new Error(`配单金额 ${amt} 超过这笔到账剩余的 ${remaining}`);
    if (amt > r.outstanding + 0.005) throw new Error(`配单金额 ${amt} 超过节点剩余的 ${r.outstanding}`);
    if (r.state === 'bad_debt') throw new Error('坏账节点不能再核销，先恢复');
    const m = await this.put('matches', { id: makeId('m'), paymentId, receivableId, amount: amt, confirmedBy: this.actorName(actor), via: actor?.via || 'page', confirmedAt: this.now(), note: note || null });
    await this.audit({ op: 'confirmMatch', targetId: receivableId, after: { paymentId, amount: amt } }, actor);
    return m;
  }
  /** 撤销核销：核销记录删掉，但先记一条变更，看得出曾经核销过又撤销了。 */
  async deleteMatch({ id, reason = null }, actor = DEFAULT_ACTOR) {
    if (actor?.via === 'agent') throw new Error('撤销入账只能由人在页面上点');
    const m = this.get('matches', id);
    if (!m) throw new Error('核销记录不存在');
    await this.audit({ op: 'deleteMatch', targetId: m.receivableId, before: { matchId: m.id, paymentId: m.paymentId, amount: m.amount, confirmedBy: m.confirmedBy, confirmedAt: m.confirmedAt }, reason }, actor);
    await this.table('matches').delete(id);
    return { deleted: id };
  }
  async updateSettings(patch = {}) {
    const body = patch.patch && Object.keys(patch).length === 1 ? patch.patch : patch;
    const cur = this.settings.get();
    // Built from scratch so unknown keys stored by earlier versions are dropped on the next write.
    const next = {
      weeklyDay: Number.isInteger(body.weeklyDay) && body.weeklyDay >= 0 && body.weeklyDay <= 6 ? body.weeklyDay : cur.weeklyDay,
      unmatchedHours: Number.isInteger(body.unmatchedHours) && body.unmatchedHours >= 1 ? body.unmatchedHours : cur.unmatchedHours,
      bossLabel: typeof body.bossLabel === 'string' && body.bossLabel.trim() ? body.bossLabel.trim() : cur.bossLabel,
    };
    await this.settings.set(next);
    return next;
  }
}
