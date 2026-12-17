import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArService, localDate, addDays, normalizeName, coreName } from '../ar-service.js';
import { fakeDomain } from './fake-domain.mjs';

const today = localDate();
const setup = async () => new ArService(fakeDomain());

test('name normalization strips company suffixes', () => {
  assert.equal(normalizeName('杭州 明川（培训）有限公司'), '杭州明川有限公司');
  assert.equal(coreName('杭州明川培训有限公司'), '杭州明川');
  assert.equal(coreName('杭州明川培训'), '杭州明川');
});

test('contract creates deposit and pending-sign final; signing starts the clock', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({
    customerName: '杭州明川培训有限公司', title: '新员工培训', totalAmount: 100000, signDate: today, owner: '小王',
    nodes: [
      { label: '定金', kind: 'deposit', amount: 50000, dueDate: addDays(today, 7) },
      { label: '尾款', kind: 'final', amount: 50000, dueDaysAfterSign: 10 },
    ],
  });
  assert.equal(receivables.length, 2);
  let rs = s.receivables();
  assert.equal(rs.find((r) => r.kind === 'deposit').state, 'unpaid');
  assert.equal(rs.find((r) => r.kind === 'final').state, 'pending_sign');
  assert.equal(s.overview().aging.pending_sign, 50000);
  await s.markSigned({ id: rs.find((r) => r.kind === 'final').id, signedDate: today });
  rs = s.receivables();
  const fin = rs.find((r) => r.kind === 'final');
  assert.equal(fin.state, 'unpaid');
  assert.equal(fin.dueDate, addDays(today, 10));
  assert.equal(s.overview().aging.unpaid, undefined);
});

test('node amounts must sum to total', async () => {
  const s = await setup();
  await assert.rejects(
    () => s.addContract({ customerName: 'A公司', totalAmount: 100, signDate: today, nodes: [{ label: 'x', amount: 60 }] }),
    /不一致/,
  );
});

test('overdue bucket, promise date missed sorts first, logs record the promise', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({
    customerName: 'B公司', totalAmount: 1000, signDate: addDays(today, -40),
    nodes: [{ label: '全款', kind: 'other', amount: 1000, dueDate: addDays(today, -30) }],
  });
  const r = s.receivables()[0];
  assert.equal(r.state, 'overdue');
  assert.equal(r.bucket, '1-30');
  await assert.rejects(() => s.logCall({ receivableId: receivables[0].id, note: '' }), /写一句/);
  await s.logCall({ receivableId: receivables[0].id, who: '老板', note: '说下周付', promisedDate: addDays(today, -1) });
  const chase = s.chaseList();
  assert.equal(chase.length, 1);
  assert.equal(chase[0].promisedMissed, true);
  assert.equal(chase[0].promisedDate, addDays(today, -1));
  assert.equal(s.view().logs.length, 1);
});

test('importBank parses CSV, skips duplicates and non-income rows', async () => {
  const s = await setup();
  const csv = [
    '交易日期,付款方名称,交易金额,摘要,流水号',
    `${today},杭州明川培训有限公司,50000.00,培训尾款,SN001`,
    `${today},杭州明川培训有限公司,50000.00,培训尾款,SN001`,
    `${today},李四,-200.00,货款,SN002`,
    '',
  ].join('\n');
  const res = await s.importBank({ fileName: 'a.csv', text: csv });
  assert.equal(res.added, 1);
  assert.equal(res.skipped, 2);
  assert.equal(s.payments()[0].payer, '杭州明川培训有限公司');
  await assert.rejects(() => s.importBank({ text: 'a,b\n1,2\n' }), /表头/);
});

test('suggest ranks the right node; confirmMatch pays it and feeds the overview', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({
    customerName: '杭州明川培训', title: 'T', totalAmount: 50000, signDate: today,
    nodes: [{ label: '定金', kind: 'deposit', amount: 50000, dueDate: addDays(today, 7) }],
  });
  await s.importBank({ fileName: 'a.csv', text: `日期,付款方,金额\n${today},杭州明川培训有限公司,50000\n` });
  const pay = s.payments()[0];
  assert.equal(pay.unmatched, true);
  const sug = s.suggest({ paymentId: pay.id });
  assert.ok(sug.length >= 1);
  assert.equal(sug[0].receivable.id, receivables[0].id);
  assert.equal(sug[0].suggestedAmount, 50000);
  await assert.rejects(() => s.confirmMatch({ paymentId: pay.id, receivableId: receivables[0].id, amount: 60000 }), /超过/);
  await s.confirmMatch({ paymentId: pay.id, receivableId: receivables[0].id });
  assert.equal(s.receivables()[0].state, 'paid');
  assert.equal(s.payments()[0].unmatched, false);
  const o = s.overview();
  assert.equal(o.weekReceived, 50000);
  assert.equal(o.total, 0);
  // undo the match → node is open again
  await s.deleteMatch({ id: s.all('matches')[0].id });
  assert.equal(s.receivables()[0].state, 'unpaid');
});

test('partial payment keeps the node open and overdue-aware', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({ customerName: 'E公司', totalAmount: 1000, signDate: today, nodes: [{ label: 'x', amount: 1000, dueDate: addDays(today, -5) }] });
  await s.importBank({ text: `日期,付款方,金额\n${today},E公司,400\n` });
  await s.confirmMatch({ paymentId: s.payments()[0].id, receivableId: receivables[0].id });
  const r = s.receivables()[0];
  assert.equal(r.state, 'partial');
  assert.equal(r.overdueDays, 5);
  assert.equal(r.outstanding, 600);
  assert.equal(s.chaseList().length, 1);
});

test('dispute needs a reason and leaves aging; bad debt leaves totals', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({ customerName: 'C公司', totalAmount: 100, signDate: today, nodes: [{ label: 'x', amount: 100, dueDate: today }] });
  await assert.rejects(() => s.setDispute({ id: receivables[0].id, reason: '' }), /原因/);
  await s.setDispute({ id: receivables[0].id, reason: '客户说金额不对' });
  assert.equal(s.receivables()[0].state, 'disputed');
  assert.equal(s.overview().aging.disputed, 100);
  assert.equal(s.chaseList().length, 0);
  await s.setBadDebt({ id: receivables[0].id });
  assert.equal(s.overview().total, 0);
  await assert.rejects(() => s.confirmMatch({ paymentId: 'nope', receivableId: receivables[0].id }), /不存在/);
});

test('importInvoices links same customer and amount', async () => {
  const s = await setup();
  await s.addContract({ customerName: 'D公司', title: 'T', totalAmount: 3000, signDate: today, nodes: [{ label: '定金', kind: 'deposit', amount: 3000, dueDate: addDays(today, 3) }] });
  const csv = `发票号码,购买方名称,价税合计,开票日期\n001,D公司,3000.00,${today}\n`;
  const res = await s.importInvoices({ fileName: 'inv.csv', text: csv });
  assert.equal(res.added, 1);
  assert.equal(res.linked, 1);
  assert.equal(s.customerDetail(s.findCustomer('D公司').id).invoices.length, 1);
});

test('logCall keeps, sets or clears the promise date; view exposes per-node log summaries and matches', async () => {
  const s = await setup();
  const { receivables } = await s.addContract({ customerName: 'F公司', totalAmount: 100, signDate: today, nodes: [{ label: 'x', amount: 100, dueDate: addDays(today, -3) }] });
  const id = receivables[0].id;
  await s.logCall({ receivableId: id, note: '答应明天', promisedDate: addDays(today, 1) });
  assert.equal(s.get('receivables', id).promisedDate, addDays(today, 1));
  await s.logCall({ receivableId: id, note: '还没付' });
  assert.equal(s.get('receivables', id).promisedDate, addDays(today, 1), 'a call without a promise keeps the old date');
  const cleared = await s.logCall({ receivableId: id, note: '说定不了', clearPromise: true });
  assert.equal(cleared.receivable.promisedDate, null);
  const v = s.view();
  assert.equal(v.logByReceivable[id].count, 3);
  assert.equal(v.logByReceivable[id].last.note, '说定不了');
  await s.importBank({ text: `日期,付款方,金额\n${today},F公司,100\n` });
  await s.confirmMatch({ paymentId: s.payments()[0].id, receivableId: id });
  assert.equal(v.matches.length, 0, 'view is a snapshot');
  assert.equal(s.view().matches.length, 1);
  assert.equal(s.view().matches[0].payment.payer, 'F公司');
  assert.equal(s.view().matches[0].receivable.label, 'x');
});

test('week range starts on Monday', async () => {
  const s = await setup();
  const { start, end } = s.weekRange(today);
  assert.equal(new Date(`${start}T00:00:00`).getDay(), 1);
  assert.equal(addDays(start, 6), end);
});

test('updateSettings whitelists keys and unwraps { patch }', async () => {
  const s = await setup();
  const v = await s.updateSettings({ patch: { bossLabel: '张总', junk: 1 } });
  assert.equal(v.bossLabel, '张总');
  assert.equal('junk' in v, false);
  assert.equal('patch' in v, false);
  const w = await s.updateSettings({ weeklyDay: 99 });
  assert.equal(w.weeklyDay, 1);
  // a stale key stored earlier is dropped by the next write
  await s.settings.set({ weeklyDay: 1, unmatchedHours: 4, bossLabel: '老板', junk: 'x' });
  const cleaned = await s.updateSettings({});
  assert.equal('junk' in cleaned, false);
});
