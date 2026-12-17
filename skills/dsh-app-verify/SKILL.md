---
name: dsh-app-verify
description: 在真浏览器里验收一个 DeepSeek Harness（DSH）插件应用：另起一个独立的 DSH 网页测试服务（不碰日常用的 DSH），用 ego-lite 从「插件 → 添加插件」装上，照需求文档的验收步骤一步步点，深浅色、中英文都看，重启验数据，最后全部清理。开发完一个 DSH 插件、改了页面或业务逻辑、准备合并或交给别人用之前，都要用这个；用户说「验收」「在浏览器里点一遍」「看看页面能不能用」「测一下插件」「上线前检查」时也用。测试全过不等于页面能用，这一步不能用跑测试代替。
---

# DSH 应用验收（真浏览器）

## 为什么要这一步

应收工作台 v0.1：13 个测试全过，AI 也说「已安装并验证」，结果页面上所有表单只有标签、没有输入框，一个字都填不进去。测试只查了「有没有报错」，没人真的打开页面点过。这个 Skill 就是「真的打开页面点一遍」，并且做到：

- **不碰日常环境**：测试服务用单独的 `DSH_HOME`，放在系统临时目录，验完整个删掉。
- **照需求点**：步骤来自 `docs/requirements.md` 第 9 节「验收步骤」，不是随手点点。
- **能复现**：每一步写成 ego-browser 脚本，结果和截图存下来。

## 先确认

1. 已经跑过自检并通过：`node scripts/check.mjs`（语法、lint、全部测试）。自检不过先修，不要带着红灯来验收。
2. 本机装了 DeepSeek Harness 桌面版、ego lite（有 `ego-browser` 命令）、Node。第一次用 ego-browser 先运行 `ego-browser skill` 读它的用法。
3. 需求文档第 9 节写了验收步骤。没有就先补：每一步写成「点哪里、填什么、应该看到什么」，全部用假数据（「测试甲公司」「测试员小王」这类名字）。

## 流程

下面的命令都在仓库根目录运行。

### 1. 起测试服务

```bash
node skills/dsh-app-verify/scripts/serve.mjs start
```

会自动找 dsh 命令和插件目录（仓库根下带 `cordis.patch.yml` 的子目录）。找不到时用 `--dsh <路径>`、`--plugin <目录>` 指定。
`.verify/state.json` 里有带登录令牌的地址，**不要贴到聊天里**。

### 2. 装插件

```bash
ego-browser nodejs < .verify/ego-open-and-install.js
```

它会打开测试服务、关掉欢迎对话框、走「插件 → 添加插件 → 安装第三方插件」、填本地目录、安装、启用、刷新，最后打印侧栏入口的名字。侧栏入口里没有你的插件，就是没装上，先查安装对话框里的报错。

### 3. 照验收步骤点

自己写 ego-browser 脚本，开头导入工具（地址在 `.verify/helpers-url.txt`）：

```js
const V = await import("<helpers-url.txt 里的地址>");
const { page, h } = await V.session(globalThis);   // 接着用上一步的标签页
await h.openEntry("报销申请（示例）");               // 侧栏入口名，跟着界面语言变
await page.click('loc=role:tab[name="新建"]');
await page.fill('css=.example-app-root form input[aria-label="标题"]', "测试打车");
// …每一步做完，等一个看得见的结果再走下一步：
await page.waitForFunction(() => /测试打车/.test(document.querySelector(".example-app-root").innerText), undefined, { timeout: 10000 });
console.log(await h.shot("/绝对路径/2-新建.png"));
```

`h` 里有这些（为什么要它们，见文件开头的说明）：

| 方法 | 干什么 |
|---|---|
| `h.ready()` / `h.reload()` | 等页面好、固定视口宽度、关掉挡路的对话框 |
| `h.openEntry(名字)` | 点开侧栏入口 |
| `h.shot(路径)` | 截图，等不到渲染帧会重试一次 |
| `h.setValue(选择器, 值)` | 直接设值。**日期框用 `page.fill` 常常填不进去**，用这个，并检查返回的值 |
| `h.settings({ theme, lang })` | 切外观、语言（theme 用当前界面语言写：Light / 浅色；lang 写目标语言：中文 / English） |
| `h.text(选择器)` | 取文字，用来判断结果 |

写脚本的几条经验：

- 一轮脚本做一小段（三五步），每步后面等一个**看得见的结果**，再往下走。哪一步没等到，就在那一步停下看截图，不要硬点下去。
- 优先用 `aria-label`、角色（`loc=role:button[name="保存"]`）找元素，不要用坐标。
- 判断「按钮该不该能点」直接读 `disabled`；判断「有没有报错」读页面文字。
- 每发现一个问题，记下：哪一步、看到什么、应该是什么、截图路径。

### 4. 两种外观、两种语言

用 `h.settings({ theme: "Light", lang: "中文" })` 切过去，把主要页面再看一遍、截图；再切深色、英文看一遍。看：文字有没有看不清、有没有没翻译的字、布局有没有挤坏。

### 5. 重启后数据还在

```bash
node skills/dsh-app-verify/scripts/serve.mjs restart
ego-browser nodejs < .verify/ego-reopen.js
```

然后打开插件，确认刚才建的数据都在。

### 5b. 改了存储结构时：验升级

加了表、改了字段时，正在用的人手上有旧数据。在清理之前多做一轮：

```bash
git worktree add <临时目录> <旧版本的提交号>          # 拿一份旧代码
node skills/dsh-app-verify/scripts/serve.mjs start --plugin <临时目录>/<插件目录>
ego-browser nodejs < .verify/ego-open-and-install.js
# 用旧版本写几条数据（可以用 page.fetch 调页面接口，和点按钮走的是同一条路）
cp <插件目录>/*.js <临时目录>/<插件目录>/              # 换成新代码，相当于对方 git pull
node skills/dsh-app-verify/scripts/serve.mjs restart
ego-browser nodejs < .verify/ego-reopen.js
# 确认旧数据都在、新功能能用
```

最后 `git worktree remove --force <临时目录>`。应收工作台 v0.2 加变更记录表时就是这样验的。

### 6. 清理（一定要做，验收失败也要做）

```bash
ego-browser nodejs < .verify/ego-finish.js
node skills/dsh-app-verify/scripts/serve.mjs stop
```

`stop` 会停掉进程、删掉测试目录和 `.verify/`。截图要留的话，清理之前先复制到别处（比如 `docs/verify/<日期>/`）。

## 验收记录

验收做完，写一份记录（放 `docs/verify/<日期>.md`，或者按项目约定的位置），照这个结构：

```markdown
# <应用名> 验收 · <日期>
- 版本：<git 提交号>；DSH 版本：<dsh --version>
- 结论：通过 / 不通过（一句话）

| 验收步骤 | 结果 | 截图 |
|---|---|---|
| 1. … | 通过 / 不通过：看到…，应该… | 1-xxx.png |

## 发现的问题
1. <哪一步>：<看到什么>，<应该是什么>。原因（查到的话）。改了没有。

## 没验的
- <什么>：<为什么没验>
```

「没验的」一定要写。常见的：

- **AI 调工具时的表现**：测试服务没配模型，AI 对话跑不了。要验「AI 做不了只能人做的操作」，得在配好模型的 DSH 里试；单元测试 `test/gates.test.mjs` 已经从代码层面挡住了。
- **Windows 版 DSH**：在 Mac 上验的就写没验 Windows。`serve.mjs` 在 Windows 上找 dsh 的位置是按常见安装路径猜的，找不到就用 `--dsh` 指定。

## 出问题时

| 现象 | 怎么办 |
|---|---|
| `start` 等了两分钟没地址 | 看测试目录里的 `server.log`；dsh 版本太老或者路径不对 |
| 装插件失败 | 看安装对话框的报错；常见是 `package.json` 写错、`engines.dsh` 版本不匹配 |
| 点不到按钮，说被别的元素挡住 | 有对话框，先 `h.closeDialogs()`；或者视口太窄，先 `h.viewport()` |
| 截图一直失败 | 页面在后台没渲染；`h.shot` 已经重试过一次，还不行就用 `h.text()` 判断结果，截图记成「没截到」 |
| 改了 `client.js` 看不到变化 | `h.reload()` 刷新页面 |
| 改了 Host 代码（service、api 等）看不到变化 | 测试服务里插件是链接的本地目录；`restart` 一次 |
