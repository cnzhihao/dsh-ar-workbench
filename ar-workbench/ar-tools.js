/**
 * Agent tool: one entry point `ar_workbench` with an `action` parameter. It calls the same service
 * methods as the page, so what the boss sees and what the agent writes stay consistent.
 * 回款入账（confirmMatch）和撤销入账（deleteMatch）只能由人在页面上点：不在 action 列表里，硬传也拒绝。
 * 说明文字里写的操作名必须和 action 列表一致（test/gates.test.mjs 会检查）。
 */
import { OPS, USER_ONLY } from './ar-service.js';

const READ_ACTIONS = ['view', 'suggest', 'customer'];
const WRITE_ACTIONS = ['addCustomer', 'addContract', 'addReceivable', 'updateReceivable', 'markSigned', 'setDispute', 'clearDispute', 'setBadDebt', 'reopen', 'logCall', 'setPromise', 'importBank', 'importInvoices', 'updateSettings'];
export const AGENT_ACTIONS = [...READ_ACTIONS, ...WRITE_ACTIONS];
const AGENT = { via: 'agent', name: 'AI' };

function text(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

export function defineTools(service) {
  return [
    {
      name: 'ar_workbench',
      description: [
        '应收工作台（企业培训：合同 → 定金/尾款收款节点）。所有数据只在本机。',
        '读：view 看总览和该催清单；customer 查某个客户欠多少、哪几笔、承诺哪天、催过几次；suggest 对某笔待配单到账给出配单建议。',
        '写：logCall 记一条催收（可带客户答应的付款日 promisedDate，到了没付会自动提醒）；addContract 新建合同和收款节点（定金带 dueDate，尾款带 dueDaysAfterSign 并从"待签字"开始）；markSigned 客户已签字；setDispute 标争议（reason 必填）；updateReceivable 改节点（改金额或到期日必须带 reason）；importBank 导入网银流水 CSV 文本。',
        '回款入账（确认配单）和撤销入账只能由老板在页面「导入与配单」里点，这个工具做不了：给出 suggest 的建议后，请老板去页面上确认。',
        '金额单位为元，日期为 YYYY-MM-DD。',
      ].join('\n'),
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: AGENT_ACTIONS, description: '要做的操作。' },
          customerId: { type: 'string', description: '客户 id（customer、addContract 等用；没有 id 时用 customerName）。' },
          customerName: { type: 'string', description: '客户名称，按名称匹配或新建。' },
          contractNo: { type: 'string', description: 'addContract：合同编号，可省。' },
          title: { type: 'string', description: 'addContract：合同/项目名称。' },
          totalAmount: { type: 'number', description: 'addContract：合同总额（元）。' },
          signDate: { type: 'string', description: 'addContract：签订日期 YYYY-MM-DD。' },
          owner: { type: 'string', description: '负责人（业务员）名字。' },
          nodes: { type: 'array', description: 'addContract：收款节点数组，每项 { label, kind: deposit|final|other, amount, dueDate?, dueDaysAfterSign? }；尾款只给 dueDaysAfterSign 时从"待签字"开始。', items: { type: 'object' } },
          receivableId: { type: 'string', description: '收款节点 id。' },
          signedDate: { type: 'string', description: 'markSigned：客户签字日期 YYYY-MM-DD。' },
          reason: { type: 'string', description: 'setDispute / setBadDebt / updateReceivable：原因（标争议必填；改金额或到期日必填）。' },
          note: { type: 'string', description: 'logCall：客户怎么说。' },
          who: { type: 'string', description: 'logCall：谁催的。' },
          channel: { type: 'string', enum: ['wechat', 'phone', 'visit', 'email', 'other'], description: 'logCall：渠道。' },
          promisedDate: { type: 'string', description: '客户答应的付款日 YYYY-MM-DD。' },
          fileName: { type: 'string', description: '导入文件名。' },
          text: { type: 'string', description: '导入的 CSV 文本（网银流水或发票明细）。' },
          paymentId: { type: 'string', description: '到账（流水）id。' },
          amount: { type: 'number', description: 'updateReceivable：新金额（元）。' },
          patch: { type: 'object', description: 'updateSettings：要改的设置。' },
        },
        required: ['action'],
      },
      output: {
        schema: { type: 'object' },
        render: (_args, value) => text(value),
      },
      timeoutMs: 30000,
      async execute(args) {
        const { action, confirmed: _ignored, ...rest } = args || {};
        if (USER_ONLY.has(action)) return { ok: false, error: '回款入账和撤销入账只能由老板在页面「导入与配单」里点，AI 做不了。' };
        if (action === 'customer') return service.customerDetail(rest.customerId || service.findCustomer(rest.customerName || rest.customerId)?.id);
        if (typeof action !== 'string' || !OPS.has(action) || !AGENT_ACTIONS.includes(action)) throw new Error(`未知操作：${action}`);
        if (action === 'updateSettings') return { ok: true, value: await service.updateSettings(rest.patch || rest) };
        const value = await service[action](rest, AGENT);
        return { ok: true, value };
      },
    },
  ];
}
