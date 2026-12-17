/**
 * Client half of the AR workbench: a sidebar entry ("应收工作台") that opens a full central panel.
 * Plain React (no build step); styles use only --dsw-alias-* theme tokens; all copy goes through ctx.locale.
 * All five tabs stay mounted (hidden) so switching never loses in-progress input.
 */
window.__ModuleLoader__.load({
  id: '@local/ar-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback, useRef } = React;

    const NS = 'arWorkbench';
    const PANEL_ID = 'ar-workbench';
    const API = '/api/ar-workbench';
    /** Name match (100) + exact amount (60) + date window (10): only these are pre-selected / batch-accepted. */
    const AUTO_ACCEPT = 160;

    const DICT = {
      zh: {
        panel: '应收工作台',
        tab_chase: '该催清单', tab_overview: '总览', tab_ledger: '应收台账', tab_import: '导入与配单', tab_customers: '客户',
        reload: '刷新', loading: '读取中…', error_prefix: '读取失败：', failed_suffix: '笔失败',
        kpi_total: '应收总额', kpi_overdue: '逾期总额', kpi_week_expected: '本周预计回款', kpi_week_received: '本周实际回款',
        kpi_open_count: '笔未收', kpi_overdue_count: '笔逾期',
        aging_title: '账龄分布', aging_sub: '按欠了多久分档', aging_current: '未到期', aging_pending_sign: '待签字', aging_disputed: '争议',
        overdue_prefix: '逾期 ', days_suffix: ' 天',
        count_pending_sign: '待签字', count_unmatched: '待配单', count_dispute: '争议', count_promise_missed: '承诺日已过',
        onboarding_title: '还没录合同，三步开始用',
        onboarding_1: '在「应收台账」新建合同：客户、总额、定金和到期日、尾款签字后几天到期。',
        onboarding_2: '客户打款后，出纳把网银流水导成 CSV，粘贴到「导入与配单」。',
        onboarding_3: '系统按付款方 + 金额给出配单建议，你确认后才核销。',
        go_ledger: '去新建合同', go_import: '去导入流水',
        chase_hint: '按负责人分组；各组内承诺日已过的排最前，其次逾期最久的。',
        chase_empty: '今天没有该催的款。到期、逾期和承诺日到了没付的节点会自动出现在这里。',
        col_customer: '客户', col_node: '收款节点', col_outstanding: '未收', col_state: '状态', col_promised: '承诺日', col_lastcall: '上次催收', col_action: '操作', col_owner: '负责人', col_amount: '金额', col_paid: '已收', col_due: '到期日',
        due_on: '到期', no_due_date: '签字后定', contract_prefix: '合同：', unassigned: '未分配', count_units: '笔', total_label: '合计',
        never_called: '未催过', called_n: '催过 ', times: ' 次', last_on: '最近 ',
        st_paid: '已回款', st_partial: '部分回款', st_pending_sign: '待签字', st_disputed: '争议', st_bad_debt: '坏账', st_due: '今天到期', st_unpaid: '未到期',
        promise_missed: '承诺日已过未付', promise_today: '承诺今天付',
        log_call: '记催收', cancel: '取消', submit: '保存', need_note: '先写一句客户怎么说',
        f_who: '谁催的', f_channel: '渠道', f_note: '客户怎么说', f_promise: '答应付款日', keep_promise: '不填则保留上次承诺', clear_promise: '清除承诺日（客户这次没答应）',
        ch_wechat: '微信', ch_phone: '电话', ch_visit: '上门', ch_email: '邮件', ch_other: '其他',
        logged_prefix: '已记录催收：', promise_until: '答应 ', pay_suffix: ' 付', no_promise: '（未承诺日期）',
        ledger_hint: '所有合同和收款节点；到期、逾期、部分回款按日期自动算，不用手动改。',
        ledger_empty: '还没有合同。点右上角「新建合同」开始。',
        filter_all: '全部状态', filter_open: '未收', filter_overdue: '逾期', filter_pending_sign: '待签字', filter_disputed: '争议', filter_paid: '已回款', filter_bad_debt: '坏账',
        filter_owner_all: '全部负责人', new_contract: '新建合同',
        f_customer: '客户名称', f_contract_no: '合同编号（可空）', f_title: '合同 / 项目名称', f_total: '合同总额（元）', f_sign_date: '签订日期', f_owner: '负责人（业务员）',
        f_deposit: '定金金额（元）', f_deposit_due: '定金到期日', f_final_days: '尾款：签字后几天到期', f_final_amount: '尾款金额（元）',
        final_note: '尾款 = 总额 − 定金，自动算出', deposit_too_big: '定金不能大于合同总额',
        final_hint: '尾款先记为「待签字」；客户签完字那天点「客户已签字」，再过 N 天算到期。',
        mark_signed: '客户已签字', mark_signed_prompt: '签字日期', dispute: '标争议', dispute_reason_prompt: '原因（客户说哪里不对，必填）', change_reason: '改原因', resolve: '争议已解决', bad_debt: '标坏账', baddebt_confirm: '确认标坏账？停止催收，并从应收总额中剔除。', baddebt_reason: '原因（可空）', reopen: '恢复',
        signed_prefix: '已签字，尾款 ', due_on_word: ' 到期',
        import_hint: '出纳每天从网银导出流水，把 CSV 内容粘贴进来；系统按付款方名称 + 金额 + 日期给出配单建议，你确认后才核销。',
        f_file_name: '文件名', f_csv: '粘贴 CSV 内容（第一行是表头）', import_bank: '导入流水', import_invoices: '导入发票明细', importing: '导入中…',
        invoices_hint: '柠檬云导出的发票明细（发票号码、购买方、金额、开票日期），导入后自动挂到同客户、同金额的节点上。',
        today_flow: '今日流水：+', reimport: '重新导入', today_invoices: '今日发票：+',
        import_done_prefix: '已导入 ', import_skipped: ' 跳过 ', import_skipped_hint: '（重复或金额为 0）', import_problems: '认不出的行', unmatched_below: '下方待配单 ',
        suggest_failed: '建议计算失败：', retry: '重试',
        unmatched_title: '待配单', unmatched_empty: '没有待配单的到账。',
        today_matched: '今日已核销', col_payer: '付款方', col_date: '日期', col_memo: '摘要', remaining: '剩余', left_to_match: '还剩 ', left_unit: ' 待配',
        suggest_loading: '计算建议…', suggest_none: '没有自动建议，手动选一个节点',
        pick_manual: '手动选择节点', confirm_match: '确认配单', confirm_hint: '确认后这笔到账记到该收款节点上；核销错了可在下方「今日已核销」里撤销。',
        match_amount: '配单金额',
        accept_all: '接受全部高置信建议', accept_all_none: '没有可一键接受的建议（需要付款方全称和金额都匹配）', accept_all_confirm: '确认核销这 ', accept_all_unit: ' 笔',
        undo: '撤销', undo_confirm: '确认撤销这笔核销？', undo_hint: '撤销后这笔到账回到待配单，节点恢复未收。', match_prefix: '已核销 ',
        score_exact: '付款方全称 · 金额都匹配', score_name: '付款方匹配', score_amount: '金额匹配',
        customers_hint: '培训客户的档案和欠款；点一行看明细。', search_customer: '搜客户名称', customers_empty: '还没有客户。新建合同时填的客户会自动建档案。',
        detail_title: '欠款明细', detail_logs: '催收记录', detail_invoices: '发票', detail_empty: '还没有记录', no_customer: '点左边一个客户看明细',
        total_outstanding: '合计未收', called_total: '共催 ', invoice_no: '发票号',
        toast_contract_prefix: '已新建合同：', nodes_suffix: ' 个收款节点', toast_undo: '已撤销核销', toast_dispute: '已标争议', toast_resolved: '争议已解决，节点回到逾期', toast_baddebt: '已标坏账', toast_reopen: '已恢复',
      },
      en: {
        panel: 'Receivables',
        tab_chase: 'To chase', tab_overview: 'Overview', tab_ledger: 'Ledger', tab_import: 'Import & match', tab_customers: 'Customers',
        reload: 'Reload', loading: 'Loading…', error_prefix: 'Failed to load: ', failed_suffix: ' failed',
        kpi_total: 'Outstanding', kpi_overdue: 'Overdue', kpi_week_expected: 'Expected this week', kpi_week_received: 'Received this week',
        kpi_open_count: ' open', kpi_overdue_count: ' overdue',
        aging_title: 'Aging', aging_sub: 'by how long it has been owed', aging_current: 'Not due', aging_pending_sign: 'Awaiting sign-off', aging_disputed: 'Disputed',
        overdue_prefix: 'Overdue ', days_suffix: ' d',
        count_pending_sign: 'Awaiting sign-off', count_unmatched: 'Unmatched', count_dispute: 'Disputed', count_promise_missed: 'Promise missed',
        onboarding_title: 'No contracts yet — three steps to start',
        onboarding_1: 'Create a contract under “Ledger”: customer, total, deposit and due date, final payment N days after sign-off.',
        onboarding_2: 'When a customer pays, have the cashier export the bank statement as CSV and paste it under “Import & match”.',
        onboarding_3: 'Suggestions use payer + amount; nothing is written off until you confirm.',
        go_ledger: 'Create a contract', go_import: 'Import a statement',
        chase_hint: 'Grouped by owner; within each group missed promises first, then longest overdue.',
        chase_empty: 'Nothing to chase today. Due, overdue and missed-promise nodes appear here automatically.',
        col_customer: 'Customer', col_node: 'Node', col_outstanding: 'Outstanding', col_state: 'State', col_promised: 'Promised', col_lastcall: 'Last call', col_action: 'Actions', col_owner: 'Owner', col_amount: 'Amount', col_paid: 'Paid', col_due: 'Due',
        due_on: 'due', no_due_date: 'after sign-off', contract_prefix: 'Contract: ', unassigned: 'Unassigned', count_units: '', total_label: 'Total',
        never_called: 'Never called', called_n: 'Called ', times: '×', last_on: 'Last ',
        st_paid: 'Paid', st_partial: 'Partial', st_pending_sign: 'Awaiting sign-off', st_disputed: 'Disputed', st_bad_debt: 'Bad debt', st_due: 'Due today', st_unpaid: 'Not due',
        promise_missed: 'promise missed', promise_today: 'promised today',
        log_call: 'Log a call', cancel: 'Cancel', submit: 'Save', need_note: 'Write what the customer said first',
        f_who: 'Who called', f_channel: 'Channel', f_note: 'What the customer said', f_promise: 'Promised date', keep_promise: 'Leave empty to keep the previous promise', clear_promise: 'Clear promise (customer backed out)',
        ch_wechat: 'WeChat', ch_phone: 'Phone', ch_visit: 'Visit', ch_email: 'Email', ch_other: 'Other',
        logged_prefix: 'Logged: ', promise_until: 'promised to pay ', pay_suffix: '', no_promise: '(no date promised)',
        ledger_hint: 'All contracts and nodes; due, overdue and partial states are computed from dates.',
        ledger_empty: 'No contracts yet. Click “New contract” in the top right.',
        filter_all: 'All states', filter_open: 'Open', filter_overdue: 'Overdue', filter_pending_sign: 'Awaiting sign-off', filter_disputed: 'Disputed', filter_paid: 'Paid', filter_bad_debt: 'Bad debt',
        filter_owner_all: 'All owners', new_contract: 'New contract',
        f_customer: 'Customer', f_contract_no: 'Contract no. (optional)', f_title: 'Contract / project', f_total: 'Total (CNY)', f_sign_date: 'Signed on', f_owner: 'Owner (sales)',
        f_deposit: 'Deposit (CNY)', f_deposit_due: 'Deposit due', f_final_days: 'Final: due N days after sign-off', f_final_amount: 'Final (CNY)',
        final_note: 'Final = total − deposit, computed automatically', deposit_too_big: 'Deposit cannot exceed the total',
        final_hint: 'The final node starts as “awaiting sign-off”; click “Signed off” on the sign-off day, then it is due after N days.',
        mark_signed: 'Signed off', mark_signed_prompt: 'Sign-off date', dispute: 'Dispute', dispute_reason_prompt: 'Reason (what the customer disputes; required)', change_reason: 'Change reason', resolve: 'Resolved', bad_debt: 'Bad debt', baddebt_confirm: 'Mark as bad debt? Collection stops and it leaves the outstanding total.', baddebt_reason: 'Reason (optional)', reopen: 'Reopen',
        signed_prefix: 'Signed off; final due ', due_on_word: '',
        import_hint: 'Paste the CSV your cashier exports from online banking daily; suggestions use payer name + amount + date, and nothing is written off until you confirm.',
        f_file_name: 'File name', f_csv: 'Paste CSV (first row is the header)', import_bank: 'Import statement', import_invoices: 'Import invoices', importing: 'Importing…',
        invoices_hint: 'Invoice details exported from 柠檬云 (number, buyer, amount, date); linked to same-customer, same-amount nodes.',
        today_flow: 'Today’s statement: +', reimport: 'Import again', today_invoices: 'Today’s invoices: +',
        import_done_prefix: 'Imported ', import_skipped: ' skipped ', import_skipped_hint: ' (duplicates or zero amounts)', import_problems: 'Unreadable rows', unmatched_below: 'to match below ',
        suggest_failed: 'Suggestion failed: ', retry: 'Retry',
        unmatched_title: 'Unmatched', unmatched_empty: 'No unmatched receipts.',
        today_matched: 'Written off today', col_payer: 'Payer', col_date: 'Date', col_memo: 'Memo', remaining: 'Remaining', left_to_match: '', left_unit: ' left to match',
        suggest_loading: 'Suggesting…', suggest_none: 'No suggestion; pick a node manually',
        pick_manual: 'Pick a node', confirm_match: 'Confirm match', confirm_hint: 'Writes this receipt onto the node. A wrong match can be undone under “Written off today” below.',
        match_amount: 'Amount',
        accept_all: 'Accept all high-confidence suggestions', accept_all_none: 'Nothing to accept in one click (exact payer name and amount must both match)', accept_all_confirm: 'Confirm these ', accept_all_unit: '',
        undo: 'Undo', undo_confirm: 'Undo this write-off?', undo_hint: 'The receipt goes back to unmatched and the node reopens.', match_prefix: 'Written off ',
        score_exact: 'Exact payer · amount matches', score_name: 'Payer matches', score_amount: 'Amount matches',
        customers_hint: 'Training customers and what they owe; click a row for details.', search_customer: 'Search customers', customers_empty: 'No customers yet. Customers are created when you add a contract.',
        detail_title: 'Outstanding detail', detail_logs: 'Collection log', detail_invoices: 'Invoices', detail_empty: 'No records yet', no_customer: 'Pick a customer on the left',
        total_outstanding: 'Total outstanding', called_total: 'Called ', invoice_no: 'Invoice no.',
        toast_contract_prefix: 'Contract created: ', nodes_suffix: ' nodes', toast_undo: 'Write-off undone', toast_dispute: 'Marked disputed', toast_resolved: 'Dispute resolved; node is overdue again', toast_baddebt: 'Marked as bad debt', toast_reopen: 'Reopened',
      },
    };

    // ---------- API ----------
    async function fetchState() {
      const res = await fetch(`${API}/state`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      return res.json();
    }
    async function callOp(op, args) {
      const res = await fetch(`${API}/ops`, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op, args: args || {} }),
      });
      const body = await res.json().catch(() => ({ ok: false, error: `${res.status}` }));
      if (!body.ok) throw new Error(body.error || 'request failed');
      return body.value;
    }

    // ---------- helpers ----------
    const money = (n) => Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const dayOf = (stamp) => String(stamp || '').slice(0, 10);
    const customerName = (state, id) => state.customers.find((c) => c.id === id)?.name || id;
    const contractTitle = (state, r) => state.contracts.find((c) => c.id === r.contractId)?.title || '';
    const scoreKey = (s) => (s >= AUTO_ACCEPT ? 'score_exact' : s >= 100 ? 'score_name' : 'score_amount');

    const CSS = `
.arwb-root{height:100%;overflow:auto;box-sizing:border-box;padding:28px clamp(24px,4vw,48px) 48px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-family:inherit;font-size:13px;line-height:1.5}
.arwb-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.arwb-title{font-size:20px;font-weight:600;margin:0}
.arwb-sub{color:var(--dsw-alias-label-secondary);font-size:12px;display:flex;gap:8px;align-items:center}
.arwb-tabs{display:flex;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:20px}
.arwb-tab{padding:8px 12px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;border-bottom:2px solid transparent;font:inherit;font-size:13px}
.arwb-tab[aria-selected=true]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.arwb-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;border-radius:6px}
.arwb-badge{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:12px;line-height:18px;background:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-weight:500;vertical-align:middle;white-space:nowrap}
.arwb-badge.warn{color:var(--dsw-alias-state-warn-primary)}
.arwb-badge.danger{color:var(--dsw-alias-state-error-primary)}
.arwb-badge.ok{color:var(--dsw-alias-state-success-primary)}
.arwb-badge.plain{margin-left:0}
.arwb-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px}
.arwb-kpi{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:14px 16px}
.arwb-kpi-label{color:var(--dsw-alias-label-secondary);font-size:12px}
.arwb-kpi-value{font-size:24px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums}
.arwb-kpi-value.danger{color:var(--dsw-alias-state-error-primary)}
.arwb-kpi-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.arwb-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:16px;margin-bottom:16px}
.arwb-card-flush{padding:0;overflow:hidden}
.arwb-card h3{margin:0 0 12px;font-size:14px;font-weight:600}
.arwb-card h3 .arwb-sub{font-weight:400;margin-left:8px}
.arwb-onboard{border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;padding:24px;margin-top:8px}
.arwb-onboard h3{margin:0 0 12px;font-size:15px}
.arwb-onboard ol{margin:0 0 14px;padding-left:20px;color:var(--dsw-alias-label-secondary);display:grid;gap:6px}
.arwb-onboard .arwb-actions{margin-left:20px}
.arwb-group{font-weight:600;margin:16px 0 6px;font-size:13px}
.arwb-group .arwb-muted{font-weight:400}
.arwb-table-wrap{overflow-x:auto}
.arwb-table{width:100%;border-collapse:collapse}
.arwb-table th{text-align:left;font-weight:500;color:var(--dsw-alias-label-secondary);font-size:12px;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-border-l1);white-space:nowrap}
.arwb-table td{padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.arwb-table tr:last-child td{border-bottom:0}
.arwb-table tr.clickable{cursor:pointer}
.arwb-table tr.clickable:hover td{background:var(--dsw-alias-border-l1)}
.arwb-table tr.clickable:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.arwb-table tr.selected td{background:var(--dsw-alias-border-l1);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary)}
.arwb-formrow td{background:var(--dsw-alias-border-l1);padding:12px}
.arwb-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.arwb-muted{color:var(--dsw-alias-label-secondary);font-size:12px}
.arwb-success{color:var(--dsw-alias-state-success-primary)}
.arwb-btn{font:inherit;font-size:12px;padding:5px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}
.arwb-btn:hover:not(:disabled){background:var(--dsw-alias-border-l1);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2)}
.arwb-btn.primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);border-color:transparent}
.arwb-btn.primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);opacity:.85;box-shadow:none}
.arwb-btn.danger{color:var(--dsw-alias-state-error-primary)}
.arwb-btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
.arwb-btn.link{border:0;background:transparent;padding:0;color:var(--dsw-alias-brand-primary);cursor:pointer;font:inherit;font-size:12px}
.arwb-input,.arwb-select,.arwb-textarea{font:inherit;font-size:13px;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-sizing:border-box;min-width:0}
.arwb-input:focus,.arwb-select:focus,.arwb-textarea:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
.arwb-textarea{width:100%;min-height:120px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;resize:vertical}
.arwb-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px 12px;align-items:end}
.arwb-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.arwb-field input,.arwb-field select{width:100%}
.arwb-field.wide{grid-column:1/-1}
.arwb-field .arwb-error{margin-top:2px}
.arwb-rowform{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px 12px;align-items:end;margin:0}
.arwb-rowform .arwb-check{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.arwb-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.arwb-toolbar .arwb-spacer{flex:1}
.arwb-empty{padding:32px;text-align:center;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l2);border-radius:10px}
.arwb-error{padding:8px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;color:var(--dsw-alias-state-error-primary);margin-bottom:12px;font-size:12px}
.arwb-notice{padding:8px 12px;border:1px solid var(--dsw-alias-state-success-primary);border-radius:8px;color:var(--dsw-alias-state-success-primary);margin-bottom:12px;font-size:12px}
.arwb-aging{display:grid;grid-template-columns:120px 1fr 110px;gap:6px 12px;align-items:center}
.arwb-bar{height:8px;background:var(--dsw-alias-border-l1);border-radius:999px;overflow:hidden}
.arwb-bar>i{display:block;height:100%;background:var(--dsw-alias-brand-primary)}
.arwb-bar.warn>i{background:var(--dsw-alias-state-warn-primary)}
.arwb-bar.danger>i{background:var(--dsw-alias-state-error-primary)}
.arwb-bar.muted>i{background:var(--dsw-alias-state-idle-primary)}
.arwb-radio{display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:8px;cursor:pointer}
.arwb-radio:hover{background:var(--dsw-alias-border-l1)}
.arwb-radio input{margin:0}
.arwb-2col{display:grid;grid-template-columns:minmax(240px,1fr) 2fr;gap:16px}
.arwb-imports{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px}
@media (max-width:900px){.arwb-2col{grid-template-columns:1fr}}
.arwb-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.arwb-toast{position:sticky;top:12px;z-index:5;margin:0 auto 12px;max-width:760px;padding:10px 14px;border-radius:8px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);font-size:13px;box-shadow:0 6px 24px color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.arwb-toast.err{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.arwb-toast.ok{border-color:var(--dsw-alias-state-success-primary)}
.arwb-log{padding:6px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.arwb-log:last-child{border-bottom:0}
`;

    function Styles() { return h('style', { 'data-arwb': '1' }, CSS); }

    function StateBadge({ r, t }) {
      let cls = '';
      let label = '';
      switch (r.state) {
        case 'paid': cls = 'ok'; label = t('st_paid'); break;
        case 'pending_sign': label = t('st_pending_sign'); break;
        case 'disputed': cls = 'warn'; label = t('st_disputed'); break;
        case 'bad_debt': label = t('st_bad_debt'); break;
        case 'partial': cls = r.overdueDays > 0 ? 'danger' : 'ok'; label = t('st_partial') + (r.overdueDays > 0 ? ` · ${t('overdue_prefix')}${r.overdueDays}${t('days_suffix')}` : ''); break;
        case 'due': cls = 'warn'; label = t('st_due'); break;
        case 'overdue': cls = 'danger'; label = `${t('overdue_prefix')}${r.overdueDays}${t('days_suffix')}`; break;
        default: label = t('st_unpaid');
      }
      const extra = r.promisedMissed ? t('promise_missed') : r.promisedToday ? t('promise_today') : null;
      return h('span', null,
        h('span', { className: `arwb-badge plain ${cls}` }, label),
        extra && h('span', { className: 'arwb-badge danger' }, extra),
      );
    }

    function Empty({ text }) { return h('div', { className: 'arwb-empty' }, text); }
    // Field / select are called as plain functions with children as extra arguments
    // (Field({ label }, input(...))), so collect them from the rest parameters.
    function Field({ label, children, wide, hint, error }, ...rest) {
      const kids = rest.length ? rest : children;
      return h('label', { className: `arwb-field${wide ? ' wide' : ''}` }, h('span', null, label), kids,
        error ? h('span', { className: 'arwb-error' }, error) : hint ? h('span', { className: 'arwb-muted' }, hint) : null);
    }
    const input = (props) => h('input', { className: 'arwb-input', ...props });
    const select = (props, ...kids) => h('select', { className: 'arwb-select', ...props }, ...kids);
    const CHANNELS = ['wechat', 'phone', 'visit', 'email', 'other'];

    /** One full-width table row that hosts an inline form under the row it belongs to. */
    function InlineFormRow({ cols, children }) {
      return h('tr', { className: 'arwb-formrow' }, h('td', { colSpan: cols }, children));
    }

    function LogCallForm({ r, t, run, bossLabel, state, onDone }) {
      const [who, setWho] = useState(r.owner || bossLabel || '');
      const [channel, setChannel] = useState('wechat');
      const [note, setNote] = useState('');
      const [promisedDate, setPromised] = useState('');
      const [clearPromise, setClear] = useState(false);
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');
      const submit = async (e) => {
        e?.preventDefault?.();
        if (busy || !note.trim()) return;
        setBusy(true); setErr('');
        const res = await run('logCall',
          { receivableId: r.id, who, channel, note, promisedDate: promisedDate || null, clearPromise },
          (v) => `${t('logged_prefix')}${customerName(state, r.customerId)} · ${v.receivable.promisedDate ? `${t('promise_until')}${v.receivable.promisedDate}${t('pay_suffix')}` : t('no_promise')}`);
        setBusy(false);
        if (res.ok) onDone();
        else setErr(res.error);
      };
      return h('form', { className: 'arwb-rowform', onSubmit: submit },
        Field({ label: t('f_who') }, input({ value: who, 'aria-label': t('f_who'), onChange: (e) => setWho(e.target.value) })),
        Field({ label: t('f_channel') }, select({ value: channel, 'aria-label': t('f_channel'), onChange: (e) => setChannel(e.target.value) },
          CHANNELS.map((c) => h('option', { key: c, value: c }, t(`ch_${c}`))))),
        Field({ label: t('f_note') },
          input({ value: note, autoFocus: true, 'aria-label': t('f_note'), placeholder: t('f_note'), onChange: (e) => setNote(e.target.value) })),
        Field({ label: t('f_promise'), hint: r.promisedDate && !clearPromise ? `${t('keep_promise')}（${r.promisedDate}）` : '' },
          input({ type: 'date', value: promisedDate, disabled: clearPromise, 'aria-label': t('f_promise'), onChange: (e) => setPromised(e.target.value) })),
        r.promisedDate ? h('label', { className: 'arwb-check' }, input({ type: 'checkbox', checked: clearPromise, onChange: (e) => setClear(e.target.checked) }), t('clear_promise')) : h('span', null),
        h('div', { className: 'arwb-actions' },
          h('button', { type: 'submit', className: 'arwb-btn primary', disabled: busy || !note.trim() }, busy ? t('loading') : t('submit')),
          h('button', { type: 'button', className: 'arwb-btn', onClick: onDone }, t('cancel')),
          !note.trim() && h('span', { className: 'arwb-muted' }, t('need_note'))),
        err && h('div', { className: 'arwb-error', style: { gridColumn: '1 / -1', margin: 0 } }, err),
      );
    }

    function NewContractForm({ t, run, owners, customers, onDone }) {
      const [f, setF] = useState({ customerName: '', contractNo: '', title: '', totalAmount: '', signDate: todayStr(), owner: '', depositAmount: '', depositDue: '', finalDays: '0' });
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');
      const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
      const total = Number(f.totalAmount) || 0;
      const deposit = Number(f.depositAmount) || 0;
      const finalAmt = Math.round((total - deposit) * 100) / 100;
      const depositTooBig = deposit > total;
      const canSubmit = !busy && f.customerName.trim() && total > 0 && !depositTooBig;
      const submit = async (e) => {
        e?.preventDefault?.();
        if (!canSubmit) return;
        setBusy(true); setErr('');
        const nodes = [];
        if (deposit > 0) nodes.push({ label: '定金', kind: 'deposit', amount: deposit, dueDate: f.depositDue || f.signDate });
        if (finalAmt > 0) nodes.push({ label: '尾款', kind: 'final', amount: finalAmt, dueDaysAfterSign: Number(f.finalDays) || 0 });
        const res = await run('addContract',
          { customerName: f.customerName.trim(), contractNo: f.contractNo.trim() || null, title: f.title.trim() || '培训合同', totalAmount: total, signDate: f.signDate, owner: f.owner.trim() || null, nodes },
          (v) => `${t('toast_contract_prefix')}${v.contract.title}（${v.receivables.length}${t('nodes_suffix')}）`);
        setBusy(false);
        if (res.ok) onDone();
        else setErr(res.error);
      };
      const customerOptions = customers.flatMap((c) => [c.name, ...c.aliases]).filter(Boolean);
      return h('form', { className: 'arwb-card', onSubmit: submit },
        h('h3', null, t('new_contract')),
        h('div', { className: 'arwb-form' },
          Field({ label: t('f_customer') }, input({ value: f.customerName, autoFocus: true, list: 'arwb-customers', 'aria-label': t('f_customer'), onChange: set('customerName') })),
          h('datalist', { id: 'arwb-customers' }, customerOptions.map((n) => h('option', { key: n, value: n }))),
          Field({ label: t('f_contract_no') }, input({ value: f.contractNo, onChange: set('contractNo') })),
          Field({ label: t('f_title') }, input({ value: f.title, onChange: set('title') })),
          Field({ label: t('f_total') }, input({ type: 'number', min: '0', step: '0.01', value: f.totalAmount, onChange: set('totalAmount') })),
          Field({ label: t('f_sign_date') }, input({ type: 'date', value: f.signDate, onChange: set('signDate') })),
          Field({ label: t('f_owner') }, input({ value: f.owner, list: 'arwb-owners', 'aria-label': t('f_owner'), onChange: set('owner') })),
          h('datalist', { id: 'arwb-owners' }, owners.map((o) => h('option', { key: o, value: o }))),
          Field({ label: t('f_deposit'), error: depositTooBig ? t('deposit_too_big') : null }, input({ type: 'number', min: '0', step: '0.01', value: f.depositAmount, 'aria-invalid': depositTooBig, onChange: set('depositAmount') })),
          Field({ label: t('f_deposit_due') }, input({ type: 'date', value: f.depositDue, onChange: set('depositDue') })),
          Field({ label: t('f_final_amount'), hint: t('final_note') }, input({ value: money(finalAmt), disabled: true })),
          Field({ label: t('f_final_days') }, input({ type: 'number', min: '0', step: '1', value: f.finalDays, onChange: set('finalDays') })),
          h('div', { className: 'arwb-field' }, h('span', null, '\u00a0'), h('div', { className: 'arwb-actions' },
            h('button', { type: 'submit', className: 'arwb-btn primary', disabled: !canSubmit }, busy ? t('loading') : t('submit')),
            h('button', { type: 'button', className: 'arwb-btn', onClick: onDone }, t('cancel')))),
        ),
        h('p', { className: 'arwb-muted' }, t('final_hint')),
        err && h('div', { className: 'arwb-error' }, err),
      );
    }

    function ChaseTab({ state, t, run, goTab }) {
      const [openId, setOpenId] = useState(null);
      const cols = 7;
      const groups = useMemo(() => {
        const m = new Map();
        for (const r of state.chase) { const k = r.owner || t('unassigned'); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
        return Array.from(m.entries()).map(([owner, rows]) => ({
          owner, rows,
          urgency: Math.max(...rows.map((r) => Number(r.promisedMissed) * 1e6 + r.overdueDays)),
          missed: rows.filter((r) => r.promisedMissed).length,
        })).sort((a, b) => b.urgency - a.urgency);
      }, [state.chase, t]);
      if (state.contracts.length === 0) {
        return h('div', { className: 'arwb-onboard' },
          h('h3', null, t('onboarding_title')),
          h('ol', null, h('li', null, t('onboarding_1')), h('li', null, t('onboarding_2')), h('li', null, t('onboarding_3'))),
          h('div', { className: 'arwb-actions' },
            h('button', { className: 'arwb-btn primary', onClick: () => goTab('ledger', { newContract: true }) }, t('go_ledger')),
            h('button', { className: 'arwb-btn', onClick: () => goTab('import') }, t('go_import'))),
        );
      }
      if (!state.chase.length) return h(Empty, { text: t('chase_empty') });
      const lastCell = (r) => {
        const ll = state.logByReceivable?.[r.id];
        if (!ll?.last) return h('span', { className: 'arwb-badge plain danger' }, t('never_called'));
        return h('span', null, `${t('last_on')}${dayOf(ll.last.at)} · ${t(`ch_${ll.last.channel}`)}`, h('div', { className: 'arwb-muted' }, `${t('called_n')}${ll.count}${t('times')}`));
      };
      return h('div', null,
        h('p', { className: 'arwb-muted' }, t('chase_hint')),
        groups.map(({ owner, rows, missed }) => h('section', { key: owner },
          h('div', { className: 'arwb-group' }, owner,
            h('span', { className: 'arwb-muted' }, ` · ${rows.length} ${t('count_units')} · ${t('total_label')} ${money(rows.reduce((s, r) => s + r.outstanding, 0))}${missed ? ` · ${missed} ${t('count_promise_missed')}` : ''}`)),
          h('div', { className: 'arwb-card arwb-card-flush arwb-table-wrap' },
            h('table', { className: 'arwb-table' },
              h('thead', null, h('tr', null, ['col_customer', 'col_node', 'col_outstanding', 'col_state', 'col_promised', 'col_lastcall', 'col_action'].map((k) => h('th', { key: k }, t(k))))),
              h('tbody', null, rows.flatMap((r) => [
                h('tr', { key: r.id },
                  h('td', null, h('strong', null, customerName(state, r.customerId)), h('div', { className: 'arwb-muted' }, t('contract_prefix'), contractTitle(state, r))),
                  h('td', null, r.label, h('div', { className: 'arwb-muted' }, r.dueDate ? `${t('due_on')} ${r.dueDate}` : t('no_due_date'))),
                  h('td', { className: 'arwb-num' }, money(r.outstanding)),
                  h('td', null, h(StateBadge, { r, t })),
                  h('td', null, r.promisedDate || '—'),
                  h('td', null, lastCell(r)),
                  h('td', null, h('button', { className: 'arwb-btn', 'aria-expanded': openId === r.id, onClick: () => setOpenId(openId === r.id ? null : r.id) }, t('log_call'))),
                ),
                openId === r.id && h(InlineFormRow, { key: `${r.id}-form`, cols },
                  h(LogCallForm, { r, t, run, bossLabel: state.settings.bossLabel, state, onDone: () => setOpenId(null) })),
              ])),
            )),
        )),
      );
    }

    function OverviewTab({ state, t, goTab }) {
      const o = state.overview;
      const maxBar = Math.max(1, ...Object.values(o.aging));
      const rows = [['current', ''], ['1-30', 'warn'], ['31-60', 'warn'], ['61-90', 'danger'], ['90+', 'danger'], ['pending_sign', 'muted'], ['disputed', 'muted']];
      return h('div', null,
        h('div', { className: 'arwb-kpis' },
          h('div', { className: 'arwb-kpi' }, h('div', { className: 'arwb-kpi-label' }, t('kpi_total')), h('div', { className: 'arwb-kpi-value' }, money(o.total)), h('div', { className: 'arwb-kpi-note' }, `${o.counts.open} ${t('kpi_open_count')}`)),
          h('div', { className: 'arwb-kpi' }, h('div', { className: 'arwb-kpi-label' }, t('kpi_overdue')), h('div', { className: o.overdue > 0 ? 'arwb-kpi-value danger' : 'arwb-kpi-value' }, money(o.overdue)), h('div', { className: 'arwb-kpi-note' }, `${o.counts.overdue} ${t('kpi_overdue_count')}`)),
          h('div', { className: 'arwb-kpi' }, h('div', { className: 'arwb-kpi-label' }, t('kpi_week_expected')), h('div', { className: 'arwb-kpi-value' }, money(o.weekExpected)), h('div', { className: 'arwb-kpi-note' }, `${o.week.start} – ${o.week.end}`)),
          h('div', { className: 'arwb-kpi' }, h('div', { className: 'arwb-kpi-label' }, t('kpi_week_received')), h('div', { className: 'arwb-kpi-value' }, money(o.weekReceived)), h('div', { className: 'arwb-kpi-note' }, `${o.week.start} – ${o.week.end}`)),
        ),
        h('div', { className: 'arwb-toolbar' },
          h('button', { className: 'arwb-btn', onClick: () => goTab('ledger', { filter: 'pending_sign' }) }, `${t('count_pending_sign')} ${o.counts.pendingSign}`),
          h('button', { className: 'arwb-btn', onClick: () => goTab('import') }, `${t('count_unmatched')} ${o.counts.unmatched}`),
          h('button', { className: 'arwb-btn', onClick: () => goTab('ledger', { filter: 'disputed' }) }, `${t('count_dispute')} ${o.counts.disputed}`),
          h('button', { className: 'arwb-btn', onClick: () => goTab('chase') }, `${t('count_promise_missed')} ${o.counts.promisedMissed}`),
        ),
        h('div', { className: 'arwb-card' },
          h('h3', null, t('aging_title'), h('span', { className: 'arwb-sub' }, t('aging_sub'))),
          h('div', { className: 'arwb-aging' }, rows.flatMap(([k, cls]) => [
            h('span', { key: `${k}-l` }, k === 'current' || k === 'pending_sign' || k === 'disputed' ? t(`aging_${k}`) : `${t('overdue_prefix')}${k}${t('days_suffix')}`),
            h('div', { key: `${k}-b`, className: `arwb-bar ${cls}` }, h('i', { style: { width: `${Math.round((o.aging[k] / maxBar) * 100)}%` } })),
            h('span', { key: `${k}-v`, className: 'arwb-num' }, money(o.aging[k])),
          ])),
        ),
      );
    }

    function LedgerTab({ state, t, run, cmd }) {
      const cols = 8;
      const [filter, setFilter] = useState('all');
      const [owner, setOwner] = useState('');
      const [adding, setAdding] = useState(false);
      const [open, setOpen] = useState(null); // { id, kind: 'sign' | 'dispute' | 'baddebt' | 'log' }
      const [reason, setReason] = useState('');
      const [signDate, setSignDate] = useState(todayStr());
      const [err, setErr] = useState('');
      const formRef = useRef(null);
      useEffect(() => {
        if (!cmd) return;
        if (cmd.filter) { setFilter(cmd.filter); setOwner(''); }
        if (cmd.newContract) { setAdding(true); setTimeout(() => formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50); }
      }, [cmd]);
      const owners = useMemo(() => Array.from(new Set(state.receivables.map((r) => r.owner).filter(Boolean))), [state.receivables]);
      const rows = useMemo(() => state.receivables.filter((r) => {
        if (owner && r.owner !== owner) return false;
        switch (filter) {
          case 'open': return r.outstanding > 0 && r.state !== 'bad_debt';
          case 'overdue': return r.overdueDays > 0 && r.state !== 'disputed' && r.state !== 'bad_debt';
          case 'pending_sign': return r.state === 'pending_sign';
          case 'disputed': return r.state === 'disputed';
          case 'paid': return r.state === 'paid';
          case 'bad_debt': return r.state === 'bad_debt';
          default: return true;
        }
      }), [state.receivables, filter, owner]);
      const act = async (op, args, okText) => {
        setErr('');
        const res = await run(op, args, okText);
        if (res.ok) { setOpen(null); setReason(''); }
        else setErr(res.error);
        return res;
      };
      const openForm = (r, kind) => { setOpen({ id: r.id, kind }); setReason(''); setErr(''); setSignDate(todayStr()); };
      const inlineRow = (r) => {
        if (!open || open.id !== r.id) return null;
        if (open.kind === 'log') return h(InlineFormRow, { key: `${r.id}-log`, cols }, h(LogCallForm, { r, t, run, bossLabel: state.settings.bossLabel, state, onDone: () => setOpen(null) }));
        if (open.kind === 'sign') return h(InlineFormRow, { key: `${r.id}-sign`, cols }, h('form', { className: 'arwb-rowform', onSubmit: (e) => { e.preventDefault(); act('markSigned', { id: r.id, signedDate: signDate }, (v) => `${t('signed_prefix')}${v.dueDate}${t('due_on_word')}`); } },
          Field({ label: t('mark_signed_prompt') }, input({ type: 'date', value: signDate, 'aria-label': t('mark_signed_prompt'), onChange: (e) => setSignDate(e.target.value) })),
          h('div', { className: 'arwb-actions' }, h('button', { type: 'submit', className: 'arwb-btn primary' }, t('submit')), h('button', { type: 'button', className: 'arwb-btn', onClick: () => setOpen(null) }, t('cancel'))),
          err && h('div', { className: 'arwb-error', style: { gridColumn: '1 / -1', margin: 0 } }, err)));
        if (open.kind === 'dispute') return h(InlineFormRow, { key: `${r.id}-dispute`, cols }, h('form', { className: 'arwb-rowform', onSubmit: (e) => { e.preventDefault(); act('setDispute', { id: r.id, reason }, t('toast_dispute')); } },
          Field({ label: t('dispute_reason_prompt') }, input({ value: reason, autoFocus: true, 'aria-label': t('dispute_reason_prompt'), onChange: (e) => setReason(e.target.value) })),
          h('div', { className: 'arwb-actions' }, h('button', { type: 'submit', className: 'arwb-btn primary', disabled: !reason.trim() }, t('submit')), h('button', { type: 'button', className: 'arwb-btn', onClick: () => setOpen(null) }, t('cancel'))),
          err && h('div', { className: 'arwb-error', style: { gridColumn: '1 / -1', margin: 0 } }, err)));
        if (open.kind === 'baddebt') return h(InlineFormRow, { key: `${r.id}-bad`, cols }, h('form', { className: 'arwb-rowform', onSubmit: (e) => { e.preventDefault(); act('setBadDebt', { id: r.id, reason: reason.trim() || null }, t('toast_baddebt')); } },
          h('p', { style: { gridColumn: '1 / -1', margin: 0 } }, t('baddebt_confirm')),
          Field({ label: t('baddebt_reason') }, input({ value: reason, 'aria-label': t('baddebt_reason'), onChange: (e) => setReason(e.target.value) })),
          h('div', { className: 'arwb-actions' }, h('button', { type: 'submit', className: 'arwb-btn danger' }, t('bad_debt')), h('button', { type: 'button', className: 'arwb-btn', onClick: () => setOpen(null) }, t('cancel'))),
          err && h('div', { className: 'arwb-error', style: { gridColumn: '1 / -1', margin: 0 } }, err)));
        return null;
      };
      return h('div', null,
        h('p', { className: 'arwb-muted' }, t('ledger_hint')),
        h('div', { className: 'arwb-toolbar' },
          select({ value: filter, 'aria-label': t('filter_all'), onChange: (e) => setFilter(e.target.value) }, ['all', 'open', 'overdue', 'pending_sign', 'disputed', 'paid', 'bad_debt'].map((k) => h('option', { key: k, value: k }, t(`filter_${k}`)))),
          select({ value: owner, 'aria-label': t('filter_owner_all'), onChange: (e) => setOwner(e.target.value) }, [h('option', { key: '', value: '' }, t('filter_owner_all')), ...owners.map((o) => h('option', { key: o, value: o }, o))]),
          h('span', { className: 'arwb-spacer' }),
          h('button', { className: 'arwb-btn primary', 'aria-expanded': adding, onClick: () => setAdding(!adding) }, t('new_contract')),
        ),
        h('div', { ref: formRef }, adding && h(NewContractForm, { t, run, owners, customers: state.customers, onDone: () => setAdding(false) })),
        !rows.length && h(Empty, { text: state.contracts.length === 0 ? t('ledger_empty') : t('chase_empty') }),
        !!rows.length && h('div', { className: 'arwb-card arwb-card-flush arwb-table-wrap' },
          h('table', { className: 'arwb-table' },
            h('thead', null, h('tr', null, ['col_customer', 'col_node', 'col_amount', 'col_outstanding', 'col_state', 'col_due', 'col_promised', 'col_action'].map((k) => h('th', { key: k }, t(k))))),
            h('tbody', null, rows.flatMap((r) => [
              h('tr', { key: r.id },
                h('td', null, h('strong', null, customerName(state, r.customerId)), h('div', { className: 'arwb-muted' }, contractTitle(state, r), r.owner ? ` · ${r.owner}` : '')),
                h('td', null, r.label),
                h('td', { className: 'arwb-num' }, money(r.amount), h('div', { className: 'arwb-muted' }, `${t('col_paid')} ${money(r.paid)}`)),
                h('td', { className: 'arwb-num' }, money(r.outstanding)),
                h('td', null, h(StateBadge, { r, t }), r.state === 'disputed' && r.disputeReason && h('div', { className: 'arwb-muted' }, r.disputeReason)),
                h('td', null, r.dueDate || t('no_due_date')),
                h('td', null, r.promisedDate || '—'),
                h('td', null, h('div', { className: 'arwb-actions' },
                  r.state === 'pending_sign' && h('button', { className: 'arwb-btn', onClick: () => openForm(r, 'sign') }, t('mark_signed')),
                  ['unpaid', 'due', 'overdue', 'partial'].includes(r.state) && h('button', { className: 'arwb-btn', onClick: () => openForm(r, 'log') }, t('log_call')),
                  r.state !== 'disputed' && r.state !== 'bad_debt' && r.state !== 'paid' && h('button', { className: 'arwb-btn', onClick: () => openForm(r, 'dispute') }, t('dispute')),
                  r.state === 'disputed' && h('button', { className: 'arwb-btn', onClick: () => openForm(r, 'dispute') }, t('change_reason')),
                  r.state === 'disputed' && h('button', { className: 'arwb-btn', onClick: () => act('clearDispute', { id: r.id }, t('toast_resolved')) }, t('resolve')),
                  ['overdue', 'partial', 'disputed'].includes(r.state) && h('button', { className: 'arwb-btn danger', onClick: () => openForm(r, 'baddebt') }, t('bad_debt')),
                  r.state === 'bad_debt' && h('button', { className: 'arwb-btn', onClick: () => act('reopen', { id: r.id }, t('toast_reopen')) }, t('reopen')),
                )),
              ),
              inlineRow(r),
            ])),
          )),
      );
    }

    function ImportTab({ state, t, run, callOp, reload, notify }) {
      const [bankFile, setBankFile] = useState(`流水_${todayStr()}.csv`);
      const [bankText, setBankText] = useState('');
      const [invFile, setInvFile] = useState(`发票_${todayStr()}.csv`);
      const [invText, setInvText] = useState('');
      const [busy, setBusy] = useState('');
      const [bankResult, setBankResult] = useState(null);
      const [invResult, setInvResult] = useState(null);
      const [bankOpen, setBankOpen] = useState(true);
      const [invOpen, setInvOpen] = useState(true);
      const [sug, setSug] = useState({});
      const [retryNonce, setRetryNonce] = useState(0);
      const [choice, setChoice] = useState({});
      const [amounts, setAmounts] = useState({});
      const [batch, setBatch] = useState(false);
      const [undoId, setUndoId] = useState(null);
      const [importErr, setImportErr] = useState('');
      const listRef = useRef(null);
      const unmatched = state.payments.filter((p) => p.unmatched);
      const openNodes = state.receivables.filter((r) => r.outstanding > 0 && r.state !== 'bad_debt');
      useEffect(() => {
        let alive = true;
        (async () => {
          const next = {};
          await Promise.all(unmatched.map(async (p) => {
            if (sug[p.id]) return;
            try { next[p.id] = { ok: true, list: await callOp('suggest', { paymentId: p.id }) }; }
            catch (e) { next[p.id] = { ok: false, error: e.message || String(e) }; }
          }));
          if (alive && Object.keys(next).length) setSug((s) => ({ ...s, ...next }));
        })();
        return () => { alive = false; };
      }, [state.payments, retryNonce]);
      const defaultPick = (p) => { const s = sug[p.id]; if (!s?.ok || !s.list.length) return ''; const top = s.list[0]; return top.score >= AUTO_ACCEPT ? top.receivable.id : ''; };
      const pickOf = (p) => (choice[p.id] !== undefined ? choice[p.id] : defaultPick(p));
      const amtOf = (p, pick) => {
        if (amounts[p.id] !== undefined) return amounts[p.id];
        const s = sug[p.id];
        const sa = s?.ok ? s.list.find((x) => x.receivable.id === pick)?.suggestedAmount : undefined;
        return Math.min(p.remaining, sa ?? openNodes.find((r) => r.id === pick)?.outstanding ?? p.remaining);
      };
      const autoPicks = unmatched.map((p) => ({ p, pick: defaultPick(p) })).filter((x) => x.pick);
      const forget = (id) => {
        setChoice((c) => { const n = { ...c }; delete n[id]; return n; });
        setAmounts((a) => { const n = { ...a }; delete n[id]; return n; });
        setSug((s) => { const n = { ...s }; delete n[id]; return n; });
      };
      const matchText = (m) => {
        const r = state.receivables.find((x) => x.id === m.receivableId);
        return `${t('match_prefix')}${money(m.amount)} → ${r ? `${customerName(state, r.customerId)} · ${r.label}` : m.receivableId}`;
      };
      const confirm = async (p) => {
        const pick = pickOf(p);
        if (!pick) return;
        setBusy(`match:${p.id}`);
        const res = await run('confirmMatch', { paymentId: p.id, receivableId: pick, amount: amtOf(p, pick) }, matchText);
        setBusy('');
        if (res.ok) forget(p.id);
      };
      const acceptAll = async () => {
        setBusy('batch');
        let ok = 0; const fails = [];
        for (const { p, pick } of autoPicks) {
          try { await callOp('confirmMatch', { paymentId: p.id, receivableId: pick, amount: amtOf(p, pick) }); ok++; forget(p.id); }
          catch (e) { fails.push(`${p.payer}: ${e.message || e}`); }
        }
        setBusy(''); setBatch(false);
        await reload();
        notify(`${t('match_prefix')}${ok} ${t('count_units')}${fails.length ? ` · ${fails.length} ${t('failed_suffix')}：${fails[0]}` : ''}`, fails.length ? 'err' : 'ok');
      };
      const doImport = async (op, args) => {
        setBusy(op); setImportErr('');
        try {
          const v = await callOp(op, args);
          await reload();
          if (op === 'importBank') { setBankResult(v); setBankText(''); setBankOpen(false); }
          else { setInvResult(v); setInvText(''); setInvOpen(false); }
          setTimeout(() => listRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
        } catch (e) { setImportErr(e.message || String(e)); }
        finally { setBusy(''); }
      };
      const undo = async (m) => { setUndoId(null); await run('deleteMatch', { id: m.id }, t('toast_undo')); };
      const summary = (kind, v, _reopen) => kind === 'bank'
        ? `${t('today_flow')}${v.added} ${t('count_units')}`
        : `${t('today_invoices')}${v.added} ${t('count_units')}`;
      const details = (v) => h('div', { className: 'arwb-muted', style: { marginTop: '6px' } },
        `${t('import_skipped')}${v.skipped}${t('import_skipped_hint')}`,
        v.problems?.length ? h('div', null, `${t('import_problems')}：`, h('ul', { style: { margin: '4px 0 0 16px', padding: 0 } }, v.problems.slice(0, 5).map((x, i) => h('li', { key: i }, x)))) : null,
        v.linked !== undefined ? ` · linked ${v.linked}` : '');
      return h('div', null,
        h('p', { className: 'arwb-muted' }, t('import_hint')),
        importErr && h('div', { className: 'arwb-error', role: 'alert' }, importErr),
        h('div', { className: 'arwb-imports' },
          h('div', { className: 'arwb-card' },
            h('h3', null, t('import_bank')),
            bankResult && !bankOpen ? h('div', { className: 'arwb-notice' }, summary('bank', bankResult), ' ', h('button', { className: 'arwb-btn link', onClick: () => setBankOpen(true) }, t('reimport')), details(bankResult)) : h('div', null,
              Field({ label: t('f_file_name') }, input({ value: bankFile, 'aria-label': t('f_file_name'), onChange: (e) => setBankFile(e.target.value) })),
              h('div', { style: { height: '8px' } }),
              Field({ label: t('f_csv'), wide: true }, h('textarea', { className: 'arwb-textarea', value: bankText, 'aria-label': t('f_csv'), onChange: (e) => setBankText(e.target.value) })),
              h('div', { style: { height: '8px' } }),
              h('button', { className: 'arwb-btn primary', disabled: busy !== '' || !bankText.trim(), onClick: () => doImport('importBank', { fileName: bankFile, text: bankText }) }, busy === 'importBank' ? t('importing') : t('import_bank')),
            ),
          ),
          h('div', { className: 'arwb-card' },
            h('h3', null, t('import_invoices')),
            invResult && !invOpen ? h('div', { className: 'arwb-notice' }, summary('invoice', invResult), ' ', h('button', { className: 'arwb-btn link', onClick: () => setInvOpen(true) }, t('reimport')), details(invResult)) : h('div', null,
              h('p', { className: 'arwb-muted' }, t('invoices_hint')),
              Field({ label: t('f_file_name') }, input({ value: invFile, 'aria-label': t('f_file_name'), onChange: (e) => setInvFile(e.target.value) })),
              h('div', { style: { height: '8px' } }),
              Field({ label: t('f_csv'), wide: true }, h('textarea', { className: 'arwb-textarea', value: invText, 'aria-label': t('f_csv'), onChange: (e) => setInvText(e.target.value) })),
              h('div', { style: { height: '8px' } }),
              h('button', { className: 'arwb-btn primary', disabled: busy !== '' || !invText.trim(), onClick: () => doImport('importInvoices', { fileName: invFile, text: invText }) }, busy === 'importInvoices' ? t('importing') : t('import_invoices')),
            ),
          ),
        ),
        h('div', { ref: listRef, className: 'arwb-group' }, `${t('unmatched_title')} · ${unmatched.length}`, unmatched.length ? h('span', { className: 'arwb-muted' }, ` · ${t('unmatched_below')}`) : null),
        !unmatched.length && h(Empty, { text: t('unmatched_empty') }),
        unmatched.length > 0 && h('div', { className: 'arwb-toolbar' },
          autoPicks.length ? h('button', { className: 'arwb-btn primary', disabled: busy !== '', onClick: () => setBatch(true) }, `${t('accept_all')}（${autoPicks.length}）`) : h('span', { className: 'arwb-muted' }, t('accept_all_none')),
        ),
        batch && h('div', { className: 'arwb-card' },
          h('h3', null, `${t('accept_all_confirm')}${autoPicks.length}${t('accept_all_unit')}`),
          h('ul', { style: { margin: '0 0 12px', paddingLeft: '20px' } }, autoPicks.map(({ p, pick }) => {
            const s = sug[p.id]; const x = s.list.find((y) => y.receivable.id === pick);
            return h('li', { key: p.id }, `${p.payer} · ${money(amtOf(p, pick))} → ${x.customer?.name || customerName(state, x.receivable.customerId)} · ${x.receivable.label}`);
          })),
          h('div', { className: 'arwb-actions' },
            h('button', { className: 'arwb-btn primary', disabled: busy !== '', onClick: acceptAll }, busy === 'batch' ? t('loading') : t('confirm_match')),
            h('button', { className: 'arwb-btn', onClick: () => setBatch(false) }, t('cancel'))),
        ),
        unmatched.map((p) => {
          const s = sug[p.id];
          const pick = pickOf(p);
          const opts = s?.ok ? s.list : [];
          const amt = amtOf(p, pick);
          return h('div', { key: p.id, className: 'arwb-card' },
            h('div', { className: 'arwb-toolbar' },
              h('strong', null, p.payer), h('span', { className: 'arwb-muted' }, p.date), h('span', { className: 'arwb-num' }, money(p.amount)),
              p.remaining !== p.amount && h('span', { className: 'arwb-muted' }, `${t('left_to_match')}${money(p.remaining)}${t('left_unit')}`),
              p.memo && h('span', { className: 'arwb-muted' }, p.memo),
            ),
            !s ? h('p', { className: 'arwb-muted' }, t('suggest_loading')) : h('div', null,
              !s.ok && h('div', { className: 'arwb-error' }, `${t('suggest_failed')}${s.error} `, h('button', { className: 'arwb-btn link', onClick: () => { setSug((x) => { const n = { ...x }; delete n[p.id]; return n; }); setRetryNonce((n) => n + 1); } }, t('retry'))),
              s.ok && !s.list.length && h('p', { className: 'arwb-muted' }, t('suggest_none')),
              s.ok && s.list.map((o) => h('label', { key: o.receivable.id, className: 'arwb-radio' },
                input({ type: 'radio', name: `arwb-${p.id}`, checked: pick === o.receivable.id, onChange: () => setChoice((c) => ({ ...c, [p.id]: o.receivable.id })) }),
                h('span', null, h('strong', null, o.customer?.name || customerName(state, o.receivable.customerId)), ' · ', o.receivable.label, ' · ', money(o.receivable.outstanding), h('span', { className: 'arwb-muted' }, `  ${t(scoreKey(o.score))}`)),
                h(StateBadge, { r: o.receivable, t }),
              )),
              h('div', { className: 'arwb-form' },
                Field({ label: t('pick_manual') }, select({ value: opts.some((o) => o.receivable.id === pick) ? '' : pick || '', 'aria-label': t('pick_manual'), onChange: (e) => setChoice((c) => ({ ...c, [p.id]: e.target.value })) },
                  h('option', { value: '' }, '—'), openNodes.map((r) => h('option', { key: r.id, value: r.id }, `${customerName(state, r.customerId)} · ${contractTitle(state, r)} · ${r.label} · ${money(r.outstanding)}`)))),
                Field({ label: t('match_amount') }, input({ type: 'number', min: '0', step: '0.01', max: p.remaining, value: amt, 'aria-label': t('match_amount'), onChange: (e) => setAmounts((a) => ({ ...a, [p.id]: e.target.value })) })),
                h('div', { className: 'arwb-field' }, h('span', null, '\u00a0'), h('button', { className: 'arwb-btn primary', disabled: !pick || busy !== '', onClick: () => confirm(p) }, busy === `match:${p.id}` ? t('loading') : t('confirm_match'))),
              ),
              h('p', { className: 'arwb-muted' }, t('confirm_hint')),
            ),
          );
        }),
        state.matches.length > 0 && h('div', { className: 'arwb-group' }, `${t('today_matched')}（${state.matches.length}）`),
        state.matches.length > 0 && h('div', { className: 'arwb-card arwb-card-flush arwb-table-wrap' },
          h('table', { className: 'arwb-table' },
            h('thead', null, h('tr', null, ['col_payer', 'col_date', 'col_amount', 'col_action'].map((k) => h('th', { key: k }, t(k))))),
            h('tbody', null, state.matches.flatMap((m) => [
              h('tr', { key: m.id },
                h('td', null, m.payment?.payer || m.paymentId, h('div', { className: 'arwb-muted' }, matchText(m).replace(t('match_prefix'), ''))),
                h('td', null, m.confirmedAt ? `${dayOf(m.confirmedAt)} ${String(m.confirmedAt).slice(11, 16)}` : '', h('div', { className: 'arwb-muted' }, m.confirmedBy || '')),
                h('td', { className: 'arwb-num' }, money(m.amount)),
                h('td', null, h('button', { className: 'arwb-btn link', onClick: () => setUndoId(m.id) }, t('undo'))),
              ),
              undoId === m.id && h(InlineFormRow, { key: `${m.id}-undo`, cols: 4 },
                h('div', { className: 'arwb-actions' }, h('span', { className: 'arwb-muted' }, `${t('undo_confirm')} ${t('undo_hint')}`),
                  h('button', { className: 'arwb-btn danger', onClick: () => undo(m) }, t('undo')), h('button', { className: 'arwb-btn', onClick: () => setUndoId(null) }, t('cancel')))),
            ])),
          )),
      );
    }

    function CustomersTab({ state, t, run }) {
      const [q, setQ] = useState('');
      const [sel, setSel] = useState(null);
      const [openLog, setOpenLog] = useState(null);
      const cols = 7;
      const rows = useMemo(() => {
        const n = q.trim().toLowerCase();
        return state.customers.map((c) => ({
          ...c,
          outstanding: state.receivables.filter((r) => r.customerId === c.id && r.state !== 'bad_debt').reduce((s, r) => s + r.outstanding, 0),
          open: state.receivables.filter((r) => r.customerId === c.id && r.outstanding > 0).length,
        })).filter((c) => !n || c.name.toLowerCase().includes(n) || c.aliases.some((a) => a.toLowerCase().includes(n))).sort((a, b) => b.outstanding - a.outstanding);
      }, [state, q]);
      const detail = sel ? state.customers.find((c) => c.id === sel) : null;
      const dRecv = detail ? state.receivables.filter((r) => r.customerId === detail.id) : [];
      const dLogs = detail ? state.logs.filter((l) => l.customerId === detail.id) : [];
      const dInv = detail ? state.invoices.filter((i) => i.customerId === detail.id) : [];
      return h('div', { className: 'arwb-2col' },
        h('div', { className: 'arwb-card' },
          h('p', { className: 'arwb-muted' }, t('customers_hint')),
          h('input', { className: 'arwb-input', placeholder: t('search_customer'), 'aria-label': t('search_customer'), value: q, onChange: (e) => setQ(e.target.value), style: { width: '100%', marginBottom: '10px' } }),
          !rows.length && h(Empty, { text: t('customers_empty') }),
          !!rows.length && h('table', { className: 'arwb-table' }, h('tbody', null, rows.map((c) => h('tr', {
            key: c.id, className: `clickable${sel === c.id ? ' selected' : ''}`, tabIndex: 0, role: 'button', 'aria-selected': sel === c.id,
            onClick: () => setSel(c.id), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(c.id); } },
          },
            h('td', null, h('strong', null, c.name), h('div', { className: 'arwb-muted' }, c.owner || t('unassigned'))),
            h('td', { className: 'arwb-num' }, c.open ? money(c.outstanding) : h('span', { className: 'arwb-muted' }, t('st_paid'))),
          )))),
        ),
        h('div', null,
          !detail ? h(Empty, { text: t('no_customer') }) : h('div', null,
            h('div', { className: 'arwb-card arwb-card-flush arwb-table-wrap' },
              h('div', { style: { padding: '16px 16px 0' } },
                h('h3', { style: { marginBottom: '8px' } }, detail.name, h('span', { className: 'arwb-sub' }, `  ${detail.owner || t('unassigned')}${detail.contact ? ` · ${detail.contact}` : ''}`)),
                h('div', { className: 'arwb-muted' }, `${t('total_outstanding')} ${money(dRecv.filter((r) => r.state !== 'bad_debt').reduce((s, r) => s + r.outstanding, 0))} · ${t('called_total')}${dLogs.length}${t('times')}${dLogs[0] ? ` · ${t('last_on')}${dayOf(dLogs[0].at)}` : ''}`),
              ),
              dRecv.length ? h('table', { className: 'arwb-table' },
                h('thead', null, h('tr', null, ['col_node', 'col_amount', 'col_outstanding', 'col_state', 'col_due', 'col_promised', 'col_action'].map((k) => h('th', { key: k }, t(k))))),
                h('tbody', null, dRecv.flatMap((r) => [
                  h('tr', { key: r.id },
                    h('td', null, r.label, h('div', { className: 'arwb-muted' }, contractTitle(state, r))),
                    h('td', { className: 'arwb-num' }, money(r.amount)),
                    h('td', { className: 'arwb-num' }, money(r.outstanding)),
                    h('td', null, h(StateBadge, { r, t })),
                    h('td', null, r.dueDate || t('no_due_date')),
                    h('td', null, r.promisedDate || '—'),
                    h('td', null, r.outstanding > 0 && r.state !== 'bad_debt' ? h('button', { className: 'arwb-btn', onClick: () => setOpenLog(openLog === r.id ? null : r.id) }, t('log_call')) : null),
                  ),
                  openLog === r.id && h(InlineFormRow, { key: `${r.id}-log`, cols }, h(LogCallForm, { r, t, run, bossLabel: state.settings.bossLabel, state, onDone: () => setOpenLog(null) })),
                ])),
              ) : h('p', { className: 'arwb-muted', style: { padding: '0 16px 16px' } }, t('detail_empty')),
            ),
            h('div', { className: 'arwb-card' },
              h('h3', null, t('detail_logs')),
              dLogs.length ? dLogs.map((l) => h('div', { key: l.id, className: 'arwb-log' },
                h('span', { className: 'arwb-muted' }, `${dayOf(l.at)} · ${l.who} · ${t(`ch_${l.channel}`)}`), h('div', null, l.note), l.promisedDate && h('div', { className: 'arwb-muted' }, `${t('col_promised')}: ${l.promisedDate}`),
              )) : h('p', { className: 'arwb-muted' }, t('detail_empty')),
            ),
            h('div', { className: 'arwb-card arwb-card-flush arwb-table-wrap' },
              h('h3', { style: { padding: '16px 16px 0' } }, t('detail_invoices')),
              dInv.length ? h('table', { className: 'arwb-table' },
                h('thead', null, h('tr', null, ['invoice_no', 'col_date', 'col_amount'].map((k) => h('th', { key: k }, t(k))))),
                h('tbody', null, dInv.map((i) => h('tr', { key: i.id }, h('td', null, i.invoiceNo), h('td', null, i.invoiceDate), h('td', { className: 'arwb-num' }, money(i.amount))))),
              ) : h('p', { className: 'arwb-muted', style: { padding: '0 16px 16px' } }, t('detail_empty')),
            ),
          ),
        ),
      );
    }

    function WorkbenchPage({ t }) {
      const [state, setState] = useState(null);
      const [err, setErr] = useState('');
      const [tab, setTab] = useState('chase');
      const [ledgerCmd, setLedgerCmd] = useState(null);
      const [toast, setToast] = useState(null);
      const reload = useCallback(async () => {
        try { setState(await fetchState()); setErr(''); return true; }
        catch (e) { setErr(e.message || String(e)); return false; }
      }, []);
      useEffect(() => { reload(); const id = setInterval(reload, 60000); return () => clearInterval(id); }, [reload]);
      useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(null), 4500); return () => clearTimeout(id); }, [toast]);
      const notify = useCallback((text, kind = 'ok') => setToast({ text, kind, at: Date.now() }), []);
      const run = useCallback(async (op, args, okText) => {
        try {
          const value = await callOp(op, args);
          await reload();
          if (okText) notify(typeof okText === 'function' ? okText(value) : okText);
          return { ok: true, value };
        } catch (e) {
          notify(e.message || String(e), 'err');
          return { ok: false, error: e.message || String(e) };
        }
      }, [reload, notify]);
      const goTab = useCallback((id, cmd) => { setTab(id); if (id === 'ledger' && cmd) setLedgerCmd({ ...cmd, nonce: Date.now() }); }, []);
      const tabs = [['chase', 'tab_chase'], ['overview', 'tab_overview'], ['ledger', 'tab_ledger'], ['import', 'tab_import'], ['customers', 'tab_customers']];
      const badgeFor = (id) => {
        const c = state?.overview?.counts; if (!c) return null;
        if (id === 'chase') return [c.overdue + c.promisedMissed, 'danger'];
        if (id === 'import') return [c.unmatched, 'warn'];
        return null;
      };
      const onKey = (e) => {
        const i = tabs.findIndex(([id]) => id === tab);
        if (e.key === 'ArrowRight') { e.preventDefault(); setTab(tabs[(i + 1) % tabs.length][0]); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(tabs[(i - 1 + tabs.length) % tabs.length][0]); }
      };
      return h('div', { className: 'arwb-root' }, h(Styles),
        h('div', { className: 'arwb-head' },
          h('h1', { className: 'arwb-title' }, t('panel')),
          h('div', { className: 'arwb-sub' }, state?.today, ' · ', h('button', { className: 'arwb-btn', onClick: reload }, t('reload'))),
        ),
        toast && h('div', { key: toast.at, className: `arwb-toast ${toast.kind}`, role: toast.kind === 'err' ? 'alert' : 'status', 'aria-live': 'polite' }, toast.text),
        err && h('div', { className: 'arwb-error', role: 'alert' }, t('error_prefix'), err),
        h('div', { className: 'arwb-tabs', role: 'tablist', onKeyDown: onKey }, tabs.map(([id, key]) => {
          const b = badgeFor(id);
          return h('button', {
            key: id, id: `arwb-tab-${id}`, role: 'tab', type: 'button', 'aria-selected': tab === id, 'aria-controls': `arwb-panel-${id}`, tabIndex: tab === id ? 0 : -1,
            className: 'arwb-tab', onClick: () => setTab(id),
          }, t(key), b?.[0] ? h('span', { className: `arwb-badge ${b[1]}` }, b[0]) : null);
        })),
        !state && !err && h('p', { className: 'arwb-muted' }, t('loading')),
        state && tabs.map(([id]) => h('div', {
          key: id, id: `arwb-panel-${id}`, role: 'tabpanel', 'aria-labelledby': `arwb-tab-${id}`, hidden: tab !== id,
        },
          id === 'chase' ? h(ChaseTab, { state, t, run, goTab })
            : id === 'overview' ? h(OverviewTab, { state, t, goTab })
            : id === 'ledger' ? h(LedgerTab, { state, t, run, cmd: ledgerCmd })
            : id === 'import' ? h(ImportTab, { state, t, run, callOp, reload, notify })
            : h(CustomersTab, { state, t, run }))),
      );
    }

    function PanelIcon({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M6 3h9l4 4v14H6z' }),
        h('path', { d: 'M15 3v4h4' }),
        h('path', { d: 'M9.5 13h5M9.5 17h3' }),
        h('path', { d: 'M9 9.5h2' }),
      );
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        for (const [locale, dict] of Object.entries(DICT)) {
          ctx.effect(() => ctx.locale.register(NS, locale, dict));
        }
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 10, label: () => t('panel'), locale: NS },
          PanelIcon,
        ));
        ctx.effect(() => ctx.slots.register(
          { name: 'main', key: PANEL_ID, locale: NS },
          () => h(WorkbenchPage, { t }),
        ));
      },
    };
  },
});
