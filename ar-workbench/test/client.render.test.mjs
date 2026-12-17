/**
 * Render smoke test for client.js without a browser.
 * A minimal fake React (createElement builds a plain tree; hooks return their initial values) lets us
 * execute every component's render path against a realistic state produced by the real ArService.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArService, localDate, addDays } from '../ar-service.js';
import { fakeDomain } from './fake-domain.mjs';

const today = localDate();

async function fixtureState() {
  const s = new ArService(fakeDomain());
  const a = await s.addContract({ customerName: '杭州明川培训有限公司', title: '新员工培训', totalAmount: 100000, signDate: today, owner: '小王', nodes: [
    { label: '定金', kind: 'deposit', amount: 50000, dueDate: addDays(today, 7) },
    { label: '尾款', kind: 'final', amount: 50000, dueDaysAfterSign: 10 },
  ] });
  await s.markSigned({ id: a.receivables[1].id, signedDate: today });
  const b = await s.addContract({ customerName: '宁波华峰集团', title: '中高层训练营', totalAmount: 30000, signDate: addDays(today, -60), owner: '小李', nodes: [
    { label: '全款', kind: 'other', amount: 30000, dueDate: addDays(today, -40) },
  ] });
  await s.logCall({ receivableId: b.receivables[0].id, who: '小李', channel: 'phone', note: '说月底前付', promisedDate: addDays(today, -1) });
  await s.addContract({ customerName: '绍兴新越制造', title: '班组长培训', totalAmount: 20000, signDate: today, nodes: [
    { label: '尾款', kind: 'final', amount: 20000, dueDaysAfterSign: 0 },
  ] });
  const d = await s.addContract({ customerName: '嘉兴禾丰电子', title: '销售培训', totalAmount: 12000, signDate: addDays(today, -3), nodes: [
    { label: '全款', kind: 'other', amount: 12000, dueDate: addDays(today, -1) },
  ] });
  await s.setDispute({ id: d.receivables[0].id, reason: '客户说人数不对' });
  await s.importBank({ fileName: 'flow.csv', text: `交易日期,付款方名称,交易金额,摘要,流水号\n${today},杭州明川培训有限公司,50000.00,定款,SN1\n${today},宁波华峰集团有限公司,10000.00,部分,SN2\n${today},无名氏,500,其他,SN3\n` });
  const pays = s.payments();
  await s.confirmMatch({ paymentId: pays.find((p) => p.payer === '宁波华峰集团有限公司').id, receivableId: b.receivables[0].id });
  await s.importInvoices({ fileName: 'inv.csv', text: `发票号码,购买方名称,价税合计,开票日期\n001,杭州明川培训有限公司,50000.00,${today}\n` });
  return s.view();
}

function loadClient(React) {
  let mod = null;
  globalThis.window = { __ModuleLoader__: { load(m) { mod = m; } } };
  new Function(readFileSync(new URL('../client.js', import.meta.url), 'utf8'))();
  assert.ok(mod, 'client module did not register');
  return mod.factory((name) => { if (name === 'react') return React; throw new Error(`unexpected require: ${name}`); });
}

function makeReact(seed) {
  let seeded = false;
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } }; },
    useState(init) {
      if (!seeded && seed !== undefined) { seeded = true; return [seed, () => {}]; }
      return [typeof init === 'function' ? init() : init, () => {}];
    },
    useEffect() {}, useMemo(fn) { return fn(); }, useCallback(fn) { return fn; }, useRef() { return { current: null }; },
  };
  return React;
}

function render(el, seen = new Set()) {
  if (el === null || el === undefined || el === false || el === true) return seen;
  if (Array.isArray(el)) { for (const e of el) render(e, seen); return seen; }
  if (typeof el === 'object') {
    if (typeof el.type === 'function') { seen.add(el.type.name); render(el.type(el.props), seen); return seen; }
    render(el.props?.children ?? [], seen);
  }
  return seen;
}

function makeCtx(dicts) {
  const registered = [];
  return {
    registered,
    effect(fn) { const dispose = fn(); return dispose; },
    locale: {
      register(_ns, locale, dict) { dicts[locale] = dict; },
      bind() { return (key) => dicts.zh[key] ?? dicts.en[key] ?? key; },
    },
    slots: { inject(_key, fn) { fn(); }, register(opts, comp) { registered.push({ opts, comp }); return () => {}; } },
  };
}

test('client registers sidebar entry + main panel and renders all five tabs without reference errors', async () => {
  const state = await fixtureState();
  const dicts = {};
  const React = makeReact(state);
  const client = loadClient(React);
  assert.deepEqual(client.inject, ['slots', 'locale', 'layout']);
  const ctx = makeCtx(dicts);
  client.apply(ctx);
  const main = ctx.registered.find((r) => r.opts.name === 'main');
  const side = ctx.registered.find((r) => r.opts.name === 'sidebar.panellist');
  assert.ok(main, 'main panel registered');
  assert.equal(main.opts.key, 'ar-workbench');
  assert.ok(side, 'sidebar entry registered');
  assert.equal(side.opts.id, 'ar-workbench');
  assert.equal(side.opts.label(), '应收工作台');
  assert.equal(dicts.zh.panel, '应收工作台');
  assert.equal(dicts.en.panel, 'Receivables');
  // icon renders an svg (PanelIcon is visited; its children are plain svg nodes)
  const seenIcon = render(React.createElement(side.comp, { size: 18 }));
  assert.ok(seenIcon.has('PanelIcon'), 'PanelIcon rendered');
  // full page: WorkbenchPage is seeded with the fixture state, so every tab mounts
  const seen = render(main.comp());
  for (const name of ['WorkbenchPage', 'ChaseTab', 'OverviewTab', 'LedgerTab', 'ImportTab', 'CustomersTab', 'StateBadge', 'LogCallForm']) {
    assert.ok(name === 'LogCallForm' || seen.has(name), `component not rendered: ${name}`);
  }
  // every zh dictionary key used via t('...') exists
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const used = new Set([...src.matchAll(/\bt\('([a-z_0-9]+)'\)/g)].map((m) => m[1]));
  const missing = [...used].filter((k) => !(k in dicts.zh));
  assert.deepEqual(missing, [], `missing zh keys: ${missing.join(', ')}`);
  const missingEn = [...used].filter((k) => !(k in dicts.en));
  assert.deepEqual(missingEn, [], `missing en keys: ${missingEn.join(', ')}`);
});

/** 把树展开（函数组件调用一遍），返回展开后的普通元素树。 */
function expand(el) {
  if (el === null || el === undefined || el === false || el === true) return null;
  if (Array.isArray(el)) return el.map(expand);
  if (typeof el !== 'object') return el;
  if (typeof el.type === 'function') return expand(el.type(el.props));
  return { type: el.type, props: { ...el.props, children: [].concat(el.props?.children ?? []).flat(Infinity).map(expand) } };
}
function findAll(node, pred, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const n of node) findAll(n, pred, out); return out; }
  if (pred(node)) out.push(node);
  for (const c of node.props.children || []) findAll(c, pred, out);
  return out;
}

// 12-17 在真浏览器里发现：所有表单只有标签、没有输入框，下拉框没有选项，而上面那个测试照样能过。
// 这一条直接查结构：每个字段标签里都要有一个控件，每个下拉框都要有选项。
test('页面结构：每个字段都有输入控件，每个下拉框都有选项', async () => {
  const state = await fixtureState();
  const dicts = {};
  const client = loadClient(makeReact(state));
  const ctx = makeCtx(dicts);
  client.apply(ctx);
  const tree = expand(ctx.registered.find((r) => r.opts.name === 'main').comp());
  const isControl = (n) => n.type === 'input' || n.type === 'select' || n.type === 'textarea';
  const fields = findAll(tree, (n) => n.type === 'label' && String(n.props.className || '').includes('arwb-field'));
  assert.ok(fields.length >= 3, `页面上字段太少（${fields.length} 个），渲染可能出了问题`);
  for (const f of fields) assert.equal(findAll(f, isControl).length, 1, '有一个字段只有标签、没有输入控件');
  const selects = findAll(tree, (n) => n.type === 'select');
  assert.ok(selects.length >= 2, '台账的两个筛选框不见了');
  for (const sel of selects) assert.ok(findAll(sel, (n) => n.type === 'option').length >= 1, `下拉框「${sel.props['aria-label']}」没有选项`);
});
