# AGENTS.md — 给继续开发这个仓库的 AI 协作者

你是接手这个项目的 AI（Claude、Codex 或 DSH 里的 agent 都行）。读完这份再动手；DSH 插件规范的权威副本在 `skills/dsh-doc/SKILL.md`（及其 `references/`），**先读它**，本文只写这个项目特有的事实。

## 项目一句话

`ar-workbench/` 是一个 **DeepSeek Harness（DSH）插件**（不是独立网页，不是 Codex 插件）：侧栏入口"应收工作台" + 整页面板 + Host 存储 + HTTP API + 一个 AI 工具。业务是企业培训的应收：合同 → 定金 / 尾款两个收款节点，尾款在客户签字后 N 天到期。

**状态（2026-12-17）**：v0.2。37 个测试（34 过、3 个 todo 是需求里还没做的：提醒、Excel 合同导入、该催清单导出）。12-17 两轮真浏览器验收（`docs/verify/2026-12-17.md`）：修了表单输入框不渲染；按 dsh-app-scaffold 的规矩改了门禁（回款入账、撤销入账只能人在页面上点）、加了变更记录、修了流水导入三处问题；验证了从 v0.1 升级时旧数据完好。AI 在对话里调工具的表现（测试服务没配模型）、Windows 版 DSH 尚未验证。

## 目录

```
ar-workbench/            插件 bundle（包名 @local/ar-workbench，见下）
docs/requirements-ar-workbench.md   需求文档（七问对焦原话、状态表、数据来源、验收标准）——改功能前先读
docs/verify/                       真浏览器验收记录
skills/dsh-doc/          DSH 官方 dsh-doc 技能的离线副本（MIT, DeepSeek），插件规范权威来源
README.md / LICENSE / NOTICE
```

## 架构速览

| 层 | 位置 | 要点 |
|---|---|---|
| 存储 | `ar-domain.js` → `ctx.storage` | KV 单元 `ar_workbench`（json 后端），表：customers / contracts / receivables / payments / matches / invoices / logs / imports，global = settings `{weeklyDay, unmatchedHours, bossLabel}`。内存 Map + 每次写 `putRecord` 持久化 |
| 业务 | `ar-service.js` `ArService` | 纯逻辑、无外部依赖。`view()` 返回整页所需全部数据（含 computed 状态、chase 清单、overview、logByReceivable、matches）。**UI 和 AI 工具共用这一套方法**（"一个操作，两个调用方"） |
| HTTP | `ar-api.js` | `webServer.register({kind:'prefix', path:'/api/ar-workbench', auth:'required'})`：`GET /state`、`POST /ops {op,args}` → `{ok,value}`/`{ok:false,error}`；`OPS` 白名单 |
| AI 工具 | `ar-tools.js` | 单工具 `ar_workbench`，`action` 枚举 + 平铺参数。`USER_ONLY`（`confirmMatch`、`deleteMatch`）不在枚举里，硬传也拒绝；服务层看到 `actor.via === 'agent'` 再挡一次 |
| 变更记录 | `ar-service.js` `audit()` | 表 `audit`：`op / targetId / before / after / reason / by / via`。改金额或到期日必须写原因；确认、撤销核销，签字、标争议、解决争议、标坏账、恢复都记。写操作的第二个参数是 `actor`（页面 `{via:'page'}`，AI `{via:'agent'}`） |
| Host 入口 | `index.js` | `inject = ['storage','webServer','tools']`；`apply` 异步：openStore → `ctx.effect(() => () => store.close())`；路由和工具都包在 `ctx.effect(() => register(...))` |
| Client | `client.js` | `window.__ModuleLoader__.load({ id:'@local/ar-workbench', factory(require) })`；`sidebar.panellist` 用 `ctx.slots.inject(key, () => ctx.slots.register({id:'ar-workbench', order:10, label, locale}, PanelIcon))`；`main` 用 `ctx.effect(() => ctx.slots.register({name:'main', key:'ar-workbench', locale}, () => h(WorkbenchPage,{t})))`；五页签**常驻挂载、`hidden` 切换**（切页签不丢输入） |

### 状态计算（`computeReceivable`）

存储里只存手工状态 `status ∈ {open, pending_sign, disputed, bad_debt}`；展示状态由日期和核销推导：`paid / partial / due / overdue(1-30,31-60,61-90,90+) / unpaid`，外加 `promisedMissed`（承诺日 < 今天且未付）。`chaseList` = 未付且（承诺日已过 ∨ 承诺今天 ∨ 逾期 ∨ 今天到期），排序：承诺已过 > 逾期天数 > 金额。

### 配单建议（`suggest`，规则不用 AI）

付款方名归一化（NFKC、小写、去空格/括号内容/标点，`coreName` 再剥公司后缀）→ 与客户名 / 别名比对打分（精确 100，包含 50–80）；金额等于节点剩余 +60；承诺日 ±7 天 +20；已到期或 7 天内到期 +10；争议 −40。**分数 ≥ 160 视为高置信**（付款方全称 + 金额都对）：页面默认选中、可"接受全部高置信建议"。

## 必读：踩过的坑

1. **链接进 profile 的包不能 bare-import `@deepseek-ai/*`**（`ERR_MODULE_NOT_FOUND`）。文档说"随 dsh 发布的包从安装目录解析"，对 `install_bundle` 链接的外部目录不成立。→ 只用服务契约（`ctx.storage` 中枢的 `backend.names()/get().kv.open()`），插件保持**零依赖**。
2. **存储单元名正则 `^[a-z][a-z0-9_]*$`**：不能有连字符，所以是 `ar_workbench` 不是 `ar-workbench`（面板 key 可以带连字符）。
3. **改了文件要重新组合**：本地目录链接的包不会自动重载 Host 代码，对条目调 `plugin_manager set_plugin`，`target` 是 **entry id `include:ar-workbench`**（不是包名），`enabled: true`；返回 `application: "applied"` 才算生效。
4. `updateSettings` 曾把整个参数对象合并进设置 → 现在白名单、从零构造；通过 AI 工具传 `{patch:{…}}` 会自动解包。
5. 时间戳必须带毫秒且"最近一条"按写入顺序取：同一秒多条日志时按字符串排序分不出先后。
6. **亮色主题下 `bg-base / bg-layer-1 / bg-layer-2` 全是 `#FFFFFF`**：淡底（表头、行内表单、账龄条轨道、徽章）用 `background: var(--dsw-alias-border-l1)`，卡片描边用 `border-l2`，hover 叠 `box-shadow: inset 0 0 0 1px border-l2`。品牌色按钮上的文字用 `color: var(--dsw-alias-bg-base)`（与宿主一致，深浅都成立）。
7. 导出的 `locale/*.json` **只放 `meta`**（插件管理器用）；界面文字在 `client.js` 的 `DICT` 里，`ctx.locale.register(NS, locale, dict)` 三参数形式，`t = ctx.locale.bind(NS)`，不支持插值，自己拼字符串。
8. `confirm()` / `alert()` 已全部换成页内 toast（`role=status/alert`）和行内错误；不要再用原生对话框。
9. 用 `cordis_inspect` 验证（免审批）：`Slots.listSubTree {root:'main'}` 看 `ar-workbench` 是否 active；`{root:'sidebar.panellist'}` 看入口；`Tool.listTools` 搜 `ar_workbench`；直接调 `ar_workbench` 工具 `action: view` 跑通读写。无 cookie 访问 `/api/ar-workbench/health` 返回 401 即路由在且鉴权生效。

## 开发流程

```bash
cd ar-workbench
node --check index.js ar-domain.js ar-service.js ar-api.js ar-tools.js client.js
node scripts/check.mjs      # 在仓库根目录：语法检查 → lint（Biome）→ 全部测试
```

改 → 测试 → `set_plugin` 重新组合 → `cordis_inspect` 验证 → 更新 `ar-workbench/docs/DETAIL.md`（插件详情页）和 README。`engines.dsh` 以运行版本为下界（当前 `^0.3.0-rc.2`，rc.3 也匹配）。

**测试怎么写**：业务逻辑用 `test/fake-domain.mjs` 的内存域直接测 `ArService`；门禁和接口写在 `test/gates.test.mjs`；前端 `test/client.render.test.mjs` 用假 React 渲染五个页签，并**检查每个字段真有输入控件、每个下拉框真有选项**（v0.1 的 bug 就是这里漏的）；需求里写了、还没做的登记在 `test/requirements.test.mjs` 当 todo。假 React 抓不到视觉问题，所以还要真浏览器验收。

**真浏览器验收**：照 `skills/dsh-app-verify/SKILL.md`。另起一个独立的 DSH 网页测试服务（不碰日常用的 DSH），ego-lite 装上插件，走「新建合同 → 记催收 → 导入流水 → 配单 → 撤销」，深浅色、中英文都看，重启验数据，最后清理。改了存储（加表、改字段）时，先装旧版本写数据，再换新代码重启，确认旧数据完好。

## 约定

- 金额单位元、保留两位；日期 `YYYY-MM-DD` 本地时区；时间戳本地 `YYYY-MM-DD HH:mm:ss.mmm`。
- **不自动给客户发任何消息**；核销必须人工确认；标争议必须写原因。
- 文案：zh 字典是源，en 跟随；用老板的词（"收款节点""定金""尾款""承诺日""该催"），首次出现的术语配一句 12px 说明。
- 样式只用 `--dsw-alias-*` token；不 import 任何 `@deepseek-ai/dsh-client-*` 包；样式以 React `<style>` 元素渲染，不碰 `document.body`。
- 新增写操作：先加到 `ArService` → 加进 `OPS` 白名单 → 在 `ar-tools.js` 的 `parameters` 里补字段 → 页面用 `run(op, args, okText)` 调（自动 reload + toast）。需要老板点头的操作在工具里强制确认参数。
- 提交信息中文或英文均可，一行说清"改了什么 + 为什么"。

## 路线图 / 下一步

1. **补完验证**：AI 在对话里调工具的表现（需配好模型的 DSH，确认「叫 AI 核销」时它会提醒去页面点）、Windows 版 DSH、客户页 / 争议 / 坏账 / 发票导入的真实页面。
2. **需求里还没做的**（`test/requirements.test.mjs` 的 3 个 todo）：提醒、Excel 合同导入、该催清单导出。
3. 变更记录现在只有 AI 能查（`view`），页面上还没有地方看。
4. **应付工作台**（员工报销 / 供应商付款）：还在需求对焦，对焦记录不在公开仓库里。会用作者的 DSH 应用脚手架 `dsh-app-scaffold` 新建（门禁、变更记录、自检、验收 Skill 都是现成的）；脚手架暂未开源，见 README「外部开发者需要知道的」。
5. 第二版应收：每周 AI 回款周报、发票寄送状态、对账单生成、多人登录、xlsx 导入（可用 `officeKit` 服务？未验证）。
6. 可能的改进：该催清单"等待承诺中"折叠区；客户详情"合计未收"；总览"实际/预计"比例卡。

## 来源

- 需求：`docs/requirements-ar-workbench.md`（2026-12-16 七问对焦，老板确认）
- 规范：`skills/dsh-doc/`（来自 `@deepseek-ai/dsh-agent-preset@0.3.0-rc.3`，MIT © 2026 DeepSeek，上游 https://github.com/deepseek-ai/deepseek-harness）
