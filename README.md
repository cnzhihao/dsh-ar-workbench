# 应收工作台 · DeepSeek Harness 插件

给做**企业培训**的老板用的应收（AR）工作台：每个客户一份合同，合同下是**定金**和**尾款**两个收款节点；签了合同就记，做完项目客户签字后尾款起算到期。把"谁欠多少、欠多久、该谁催、催到哪了、款到了配没配单"汇到一处，装进你现在用的 DeepSeek Harness（DSH）——左侧边栏多一个入口，点开是整页；AI 也能用它记催收、查欠款。

**English TL;DR** — A receivables workbench for corporate-training businesses, shipped as a DeepSeek Harness plugin (sidebar panel + agent tool). Contracts split into deposit / final-payment nodes; daily bank-statement CSV import with rule-based match suggestions that a human confirms; a to-chase list with promised-date reminders; one page per customer. Data stays on your machine. See [AGENTS.md](AGENTS.md) for architecture and the [development guide](#开发).

## 为什么做

调研时老板说的现状：应收没有固定工具，靠微信、邮件、口头、脑子记；到期没人催、拖成逾期才发现；谁欠多少没地方看；款到了配不上单。第一版只盯两条验收标准：

1. **没有漏催**——到期、逾期、客户答应的付款日到了没付，都自动浮上来。
2. **每天配单 10 分钟**——出纳每天导一次网银流水，系统给建议，老板确认后核销。

完整调研记录（七问对焦、状态表、数据来源、验收）见 [docs/requirements-ar-workbench.md](docs/requirements-ar-workbench.md)。

## 功能

| 页签 | 做什么 |
|---|---|
| **该催清单** | 到期 / 逾期 / 承诺日到了没付的节点，按负责人分组，各组内承诺日已过的排最前；每行显示"上次催收"。行下直接"记催收"：谁催、渠道、客户怎么说、答应哪天付；客户反悔可清除承诺日 |
| **总览** | 应收总额、逾期总额、本周（周一起）预计 vs 实际回款、账龄分布（未到期 / 1–30 / 31–60 / 61–90 / 90+ / 待签字 / 争议） |
| **应收台账** | 新建合同（客户候选、总额、定金和到期日、尾款"签字后 N 天到期"，尾款自动 = 总额 − 定金）；到期 / 逾期 / 部分回款按日期自动算；客户已签字、标争议（必填原因）、争议已解决、标坏账、恢复 |
| **导入与配单** | 粘贴网银流水 CSV，按**付款方名称 + 金额 + 日期**打分给建议；付款方全称和金额都匹配的默认选中，可"接受全部高置信建议"（先列清单再确认）；每笔**确认后才核销**，支持一笔款分几次配；"今日已核销"每一笔可**撤销**。也能导入柠檬云发票明细，自动挂到同客户同金额的节点 |
| **客户** | 每个客户欠多少、哪几笔、承诺哪天、共催几次、开过哪些票；欠款行直接记催收 |

**AI 工具** `ar_workbench`：在 DSH 对话里说"今天该催谁""XX 客户欠多少""记一条催收：XX 答应 25 号付""新建合同：…""这是今天的流水"——AI 读同一个数据、写同一套方法。**回款入账（确认配单）和撤销入账只能你在页面「导入与配单」里点**：AI 能导流水、给配单建议，但确认不了，会提醒你去页面上点。

配单是**规则引擎**（名称归一化 + 金额 + 日期窗口），不是 AI——老板原话："能代码实现的地方由代码实现"。

## 安装

要求：DeepSeek Harness ≥ `0.3.0-rc.2`（已在 0.3.0-rc.2 / rc.3 上验证）。插件零依赖，不需要构建。

**方式一（GUI）**：DSH → **插件** → **添加插件** → 选择本仓库的 `ar-workbench/` 目录。

**方式二（让 AI 装）**：在 DSH 对话里说"把这个目录装成插件：`/path/to/dsh-ar-workbench/ar-workbench`"，AI 会调用 `plugin_manager install_bundle`。

装好后刷新页面，左侧边栏出现"应收工作台"图标。

## 三步上手

1. **应收台账 → 新建合同**：客户、总额、定金和到期日、尾款签字后几天到期。尾款先进"待签字"。
2. **客户打款后 → 导入与配单**：出纳从网银导出 CSV，粘贴、导入；每笔到账给建议，确认配单。项目做完客户签字，回台账点"客户已签字"，尾款开始计到期。
3. **每天看该催清单**：到期、逾期、承诺日到了没付的都在；点"记催收"留痕。

## 数据与边界

- 数据存在本机 DSH 存储里（单元 `ar_workbench`），不上云；卸载插件会关闭存储，数据文件保留。
- 发票、做账仍在柠檬云；本插件只读它导出的明细，不回写。
- **不会自动给客户发任何消息。**
- 配单核销必须人工在页面上确认；确认错了可撤销。
- 改节点金额或到期日必须写原因；改金额、确认核销、撤销核销都记变更（谁、从页面还是 AI、旧值 → 新值、原因），AI 用 `view` 能查到最近 100 条。金额不能改到比已核销的还少。

## 开发

```
ar-workbench/
├── index.js          Host 入口：开存储、注册 HTTP 路由、注册 AI 工具
├── ar-domain.js      存储层（ctx.storage KV 单元，8 张表 + 设置）
├── ar-service.js     全部业务逻辑（状态计算、清单、配单建议、导入解析）
├── ar-api.js         /api/ar-workbench  (GET /state, POST /ops)
├── ar-tools.js       AI 工具定义（与服务共用方法）
├── client.js         前端：侧栏入口 + 整页五页签（纯 React.createElement，只用主题 token）
├── cordis.patch.yml  bundle 补丁
├── locale/ icon.svg  插件管理器显示的标题 / 描述 / 图标
├── docs/DETAIL.md    插件详情页文档
└── test/             业务逻辑、门禁和接口、页面结构、需求 todo 四类测试
```

```bash
node scripts/check.mjs        # 在仓库根目录：语法检查 → lint → 全部测试
```

自检过了以后，在真浏览器里验收：照 `skills/dsh-app-verify/SKILL.md` 另起一个独立的 DSH 测试服务、装上、点一遍、删掉。验收记录在 `docs/verify/`。


改了文件后在 DSH 里对该插件条目执行一次 `set_plugin enabled: true`（重新组合），本地链接的目录会热加载，不用重启。架构、踩过的坑和协作约定都在 [AGENTS.md](AGENTS.md)；DSH 插件规范的离线副本在 [skills/dsh-doc/](skills/dsh-doc/SKILL.md)。

### 外部开发者需要知道的

**要准备什么**

| 用途 | 需要 | 说明 |
|---|---|---|
| 装上用 | [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) ≥ `0.3.0-rc.2` | 目前是预发布版；已在 Mac 上的 rc.2 / rc.3 验证，Windows 版还没验 |
| 跑自检 | Node.js（已在 v24 上验证）、能访问 npm 源 | 插件本身零依赖；`scripts/check.mjs` 的 lint 一步会用 `npx` 临时拉 `@biomejs/biome@2.6.11`，第一次要联网 |
| 真浏览器验收 | DeepSeek Harness 桌面版、ego lite（提供 `ego-browser` 命令） | 见 `skills/dsh-app-verify/SKILL.md`；它是从脚手架同步来的通用流程，文中的 `docs/requirements.md` 第 9 节在本仓库对应 [docs/requirements-ar-workbench.md](docs/requirements-ar-workbench.md) 第 11 节「怎么算好」。没有 ego lite 也可以手动在浏览器里照着点 |

**暂时没开源 / 没做的**

- **DSH 应用脚手架**（`dsh-app-scaffold`）：本仓库的门禁、变更记录、自检脚本和验收 Skill 都出自它。脚手架还没公开，后续单独开源；在那之前，照本仓库的结构改就行。
- **应付工作台**：需求还在对焦，做好后另开仓库发布。
- 没有发布到 npm：`ar-workbench/package.json` 里的包名是 `@local/ar-workbench`，并标了 `private`，请直接用本仓库目录安装。
- 还没有 CI、贡献指南（CONTRIBUTING）和 issue 模板；欢迎直接提 issue 或 PR，提交前跑一遍 `node scripts/check.mjs`。
- `docs/requirements-ar-workbench.md` 是立项时的需求对焦记录，保留了原话和决策过程；其中第 12 节是改成 DSH 插件之前的旧提示，以第 13 节和 [AGENTS.md](AGENTS.md) 为准。

## 已知限制 · 路线图

- 流水和发票只认 CSV（Excel 先另存为 CSV）；表头要能认出对应列。
- 第二版：每周 AI 回款周报、发票寄送状态、对账单生成、多人登录、xlsx 导入。
- 下一个模块：**应付工作台**（员工报销 / 供应商付款，第一读者是 agent 日报）——需求对焦中，做好后另开仓库发布。

## 许可证 · 致谢

插件代码以 [MIT](LICENSE) 开源。`skills/dsh-doc/` 是 DeepSeek Harness 的 dsh-doc 技能副本（MIT，Copyright © 2026 DeepSeek），放进来是为了任何 AI 协作者（包括 Claude）离线也能按同一套规范继续开发；详见 [NOTICE](NOTICE)。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
