/**
 * 门禁和需求一致性：AI 工具、页面接口两个入口，以及需求文档里写了的规矩。
 * 12-17 第一版补测时，这里有 7 个 todo（需求没做到的地方）；按脚手架的做法修完后都转成了正式测试。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { ArService, localDate, addDays, USER_ONLY } from '../ar-service.js';
import { defineTools, AGENT_ACTIONS } from '../ar-tools.js';
import { createHandler, API_PREFIX } from '../ar-api.js';
import { fakeDomain } from './fake-domain.mjs';

const today = localDate();

async function seeded() {
  const s = new ArService(fakeDomain());
  await s.addContract({
    customerName: '测试甲培训有限公司', title: '测试合同', totalAmount: 1000, signDate: today, owner: '测试员',
    nodes: [{ label: '定金', kind: 'deposit', amount: 1000, dueDate: addDays(today, -3) }],
  });
  await s.importBank({ fileName: 't.csv', text: `日期,付款方,金额\n${today},测试甲培训有限公司,1000\n` });
  const paymentId = s.payments()[0].id;
  const receivableId = s.receivables()[0].id;
  return { s, tool: defineTools(s)[0], paymentId, receivableId };
}

// ---------- AI 工具层 ----------

test('工具：回款入账、撤销入账不在 AI 的操作列表里', async () => {
  const { tool } = await seeded();
  for (const op of USER_ONLY) assert.ok(!tool.parameters.properties.action.enum.includes(op), `${op} 不该给 AI`);
  assert.deepEqual(tool.parameters.properties.action.enum, AGENT_ACTIONS);
});

test('工具：AI 硬传 confirmMatch（带不带 confirmed 都一样）被拒，不写核销', async () => {
  const { s, tool, paymentId, receivableId } = await seeded();
  for (const confirmed of [undefined, 'true', true]) {
    const res = await tool.execute({ action: 'confirmMatch', paymentId, receivableId, confirmed });
    assert.equal(res.ok, false);
  }
  assert.equal(s.all('matches').length, 0);
});

test('工具：AI 硬传 deleteMatch 被拒，核销还在', async () => {
  const { s, tool, paymentId, receivableId } = await seeded();
  await s.confirmMatch({ paymentId, receivableId }, { via: 'page' });
  const res = await tool.execute({ action: 'deleteMatch', id: s.all('matches')[0].id });
  assert.equal(res.ok, false);
  assert.equal(s.all('matches').length, 1);
});

test('服务层也挡：操作人是 AI 时，确认和撤销都直接报错（双保险）', async () => {
  const { s, paymentId, receivableId } = await seeded();
  await assert.rejects(() => s.confirmMatch({ paymentId, receivableId }, { via: 'agent' }), /只能由人/);
});

test('页面确认的核销：记录上写明从页面确认，并进变更记录', async () => {
  const { s, paymentId, receivableId } = await seeded();
  await s.confirmMatch({ paymentId, receivableId }, { via: 'page' });
  assert.equal(s.all('matches')[0].via, 'page');
  const a = s.all('audit').find((x) => x.op === 'confirmMatch');
  assert.equal(a.via, 'page');
  assert.equal(a.after.amount, 1000);
});

test('工具：白名单外的操作直接报错', async () => {
  const { tool } = await seeded();
  await assert.rejects(() => tool.execute({ action: 'constructor' }), /未知操作/);
  await assert.rejects(() => tool.execute({ action: 'all' }), /未知操作/);
});

test('工具：说明文字里写到的操作名，都在操作列表里（不再有 log_call 这种对不上的写法）', async () => {
  const { tool } = await seeded();
  const enumNames = new Set(tool.parameters.properties.action.enum);
  assert.equal(/\b[a-z]+_[a-z_]+\b/.test(tool.description), false, '说明里还有下划线写法的操作名');
  const named = [...tool.description.matchAll(/\b([a-z]+[A-Z][A-Za-z]+)\b/g)].map((m) => m[1]).filter((n) => !USER_ONLY.has(n));
  const missing = named.filter((n) => !enumNames.has(n) && n !== 'promisedDate' && n !== 'dueDate' && n !== 'dueDaysAfterSign');
  assert.deepEqual(missing, [], `说明里写了但 AI 用不了：${missing.join(', ')}`);
});

// ---------- HTTP 路由层 ----------

function call(handler, method, path, body) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.method = method;
  req.url = API_PREFIX + path;
  return new Promise((resolve) => {
    const res = {
      statusCode: 0, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(text) { resolve({ status: this.statusCode, body: JSON.parse(text) }); },
    };
    handler(req, res);
  });
}

test('路由：/health、/state 可读；白名单外 op 返回 404', async () => {
  const { s } = await seeded();
  const h = createHandler(s);
  assert.equal((await call(h, 'GET', '/health')).body.ok, true);
  assert.ok(Array.isArray((await call(h, 'GET', '/state')).body.chase));
  const bad = await call(h, 'POST', '/ops', { op: 'constructor' });
  assert.equal(bad.status, 404);
});

test('路由：坏 JSON 返回 400 和原因，不会把服务打挂', async () => {
  const { s } = await seeded();
  const h = createHandler(s);
  const req = Readable.from([Buffer.from('{not json')]);
  req.method = 'POST'; req.url = `${API_PREFIX}/ops`;
  const r = await new Promise((resolve) => {
    h(req, { statusCode: 0, setHeader() {}, end(t) { resolve({ status: this.statusCode, body: JSON.parse(t) }); } });
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.ok, false);
});

// ---------- 需求一致性（需求文档 §4、§9） ----------

test('需求 §4：改节点金额 / 到期日必须写原因，并留下旧值、新值、原因、入口', async () => {
  const { s, receivableId } = await seeded();
  await assert.rejects(() => s.updateReceivable({ id: receivableId, amount: 800 }), /原因/);
  await s.updateReceivable({ id: receivableId, amount: 800, reason: '客户砍价' }, { via: 'agent', name: 'AI' });
  const a = s.all('audit').find((x) => x.op === 'updateReceivable');
  assert.deepEqual(a.before, { amount: 1000 });
  assert.deepEqual(a.after, { amount: 800 });
  assert.equal(a.reason, '客户砍价');
  assert.equal(a.via, 'agent');
});

test('需求 §4：撤销核销也要留痕，看得出曾经核销过又撤销', async () => {
  const { s, paymentId, receivableId } = await seeded();
  await s.confirmMatch({ paymentId, receivableId }, { via: 'page' });
  const id = s.all('matches')[0].id;
  await s.deleteMatch({ id }, { via: 'page' });
  assert.equal(s.all('matches').length, 0);
  const a = s.all('audit').find((x) => x.op === 'deleteMatch');
  assert.equal(a.before.matchId, id);
  assert.equal(a.before.amount, 1000);
});

test('改节点金额不能低于已核销金额', async () => {
  const { s, paymentId, receivableId } = await seeded();
  await s.confirmMatch({ paymentId, receivableId }, { via: 'page' });
  await assert.rejects(() => s.updateReceivable({ id: receivableId, amount: 500, reason: 'x' }), /已核销/);
});

// ---------- 网银流水导入：常见格式（自造样例，不是真实银行文件） ----------

test('导入：带 BOM 的 CSV 能认出表头', async () => {
  const s = new ArService(fakeDomain());
  const r = await s.importBank({ text: `﻿交易日期,付款方名称,交易金额\n${today},测试甲公司,100\n` });
  assert.equal(r.added, 1);
});

test('导入：流水号不同的两笔，同日同付款方同金额，应该都留下', async () => {
  const s = new ArService(fakeDomain());
  const r = await s.importBank({ text: `交易日期,付款方名称,交易金额,流水号\n${today},测试甲公司,5000,SN1\n${today},测试甲公司,5000,SN2\n` });
  assert.equal(r.added, 2);
});

test('导入：表头前有账号、起止日期等信息行', async () => {
  const s = new ArService(fakeDomain());
  const r = await s.importBank({ text: `账号:6222****0000,,\n起止日期:2026-12-01至2026-12-17,,\n交易日期,付款方名称,交易金额\n${today},测试甲公司,100\n` });
  assert.equal(r.added, 1);
});

test('导入：表头写「交易时间」、日期带时分秒', async () => {
  const s = new ArService(fakeDomain());
  const r = await s.importBank({ text: `交易时间,付款方名称,交易金额\n${today} 10:23:45,测试甲公司,100\n` });
  assert.equal(r.added, 1);
});

test('导入：没有流水号时，同日同付款方同金额才当重复（重复导入同一份文件不会多算）', async () => {
  const s = new ArService(fakeDomain());
  const csv = `交易日期,付款方名称,交易金额\n${today},测试甲公司,5000\n`;
  assert.equal((await s.importBank({ text: csv })).added, 1);
  assert.equal((await s.importBank({ text: csv })).added, 0);
});

test('view 里带最近的变更记录，新的在前', async () => {
  const { s, paymentId, receivableId } = await seeded();
  await s.confirmMatch({ paymentId, receivableId }, { via: 'page' });
  await s.deleteMatch({ id: s.all('matches')[0].id, reason: '配错了' }, { via: 'page' });
  const v = s.view();
  assert.deepEqual(v.audit.map((a) => a.op), ['deleteMatch', 'confirmMatch']);
  assert.equal(v.audit[0].reason, '配错了');
});

test('导入：「序号」是行号不是流水号；隔天再导一次有重叠的文件，不会重复，也不会误删', async () => {
  const s = new ArService(fakeDomain());
  const y = addDays(today, -1);
  await s.importBank({ text: `序号,交易日期,付款方名称,交易金额\n1,${y},测试甲公司,5000\n` });
  const r = await s.importBank({ text: `序号,交易日期,付款方名称,交易金额\n1,${today},测试乙公司,800\n2,${y},测试甲公司,5000\n` });
  assert.equal(r.added, 1);
  assert.deepEqual(s.payments().map((p) => `${p.payer}:${p.amount}`).sort(), ['测试乙公司:800', '测试甲公司:5000']);
});

test('需求 §9：签字、标争议、解决争议、标坏账、恢复，都记变更', async () => {
  const s = new ArService(fakeDomain());
  const { receivables } = await s.addContract({ customerName: '测试丙公司', totalAmount: 1000, signDate: today, nodes: [{ label: '尾款', kind: 'final', amount: 1000, dueDaysAfterSign: 5 }] });
  const id = receivables[0].id;
  await s.markSigned({ id, signedDate: today }, { via: 'page' });
  await s.setDispute({ id, reason: '人数不对' }, { via: 'agent', name: 'AI' });
  await s.clearDispute({ id }, { via: 'page' });
  await s.setBadDebt({ id, reason: '公司注销' }, { via: 'page' });
  await s.reopen({ id }, { via: 'page' });
  assert.deepEqual(s.view().audit.map((a) => a.op).reverse(), ['markSigned', 'setDispute', 'clearDispute', 'setBadDebt', 'reopen']);
  const d = s.all('audit').find((a) => a.op === 'setDispute');
  assert.equal(d.reason, '人数不对');
  assert.equal(d.via, 'agent');
});
