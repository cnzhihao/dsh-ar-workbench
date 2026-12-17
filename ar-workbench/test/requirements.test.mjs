/**
 * 需求一致性：docs/requirements-ar-workbench.md 里写了、代码还没做到的条目，登记成 todo 测试。
 * todo 失败不算整体失败，但每次自检都会列出来。做完一条，去掉 todo，它就变成正式测试。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArService } from '../ar-service.js';
import { fakeDomain } from './fake-domain.mjs';

test('§7 提醒：承诺日到了没付、逾期第 1 天、逾期跨档、待配单超时、每周固定日都要提醒', { todo: '现在只有该催清单；设置里的 unmatchedHours、weeklyDay 还没有代码用到' }, () => {
  const s = new ArService(fakeDomain());
  assert.equal(typeof s.reminders, 'function', '还没有提醒');
});

test('§10 第一版：合同台账能从 Excel 导入', { todo: '现在只能粘贴 CSV' }, () => {
  const s = new ArService(fakeDomain());
  assert.equal(typeof s.importContracts, 'function', '还没有合同台账导入');
});

test('§10 第一版：该催清单能按业务员导出（发群）', { todo: '还没有导出' }, () => {
  const s = new ArService(fakeDomain());
  assert.equal(typeof s.exportChaseList, 'function', '还没有该催清单导出');
});
