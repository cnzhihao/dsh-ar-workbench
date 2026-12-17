/**
 * 给 ego-lite 验收脚本用的小工具。在 ego-browser nodejs 的脚本里这样用：
 *
 *   const V = await import("file:///…/skills/dsh-app-verify/scripts/ego-helpers.mjs");
 *   const { page, h } = await V.session(globalThis);   // 接着用上一轮的标签页
 *   await h.openEntry("报销申请（示例）");
 *
 * 为什么要这些：DSH 页面会时不时弹对话框挡住点击；ego-lite 窗口太窄时 DSH 会换成窄屏布局；
 * 截图偶尔等不到渲染帧；日期输入框用自动化填不进去。这些在应收工作台验收时都遇到过。
 */
import { readFile } from 'node:fs/promises';

export const TASK_SPACE = 'dsh-app-verify';
export const VIEWPORT = { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false };

/** 拿到验收用的任务空间和标签页；没有就新建。g 传 globalThis（里面有 ego 的 listTaskSpaces 等函数）。 */
export async function session(g, { name = TASK_SPACE } = {}) {
  const spaces = await g.listTaskSpaces();
  const entry = spaces.find((s) => s.name === name);
  const task = !entry ? await g.createTaskSpace(name)
    : entry.ownership === 'user' ? await g.claimTaskSpace(name)
    : entry.ownership === 'agentDelegatedToUser' ? await g.takeOverTaskSpace(name)
    : await g.useTaskSpace(name);
  const page = task.page('p1');
  const h = helpers(page);
  await h.viewport();
  return { task, page, h };
}

export function helpers(page) {
  const h = {
    /** 固定视口宽度，免得窗口窄时 DSH 换成窄屏布局（侧栏收起、按钮点不到）。每轮开头、每次刷新后都要调。 */
    async viewport() { await page.cdp('Emulation.setDeviceMetricsOverride', VIEWPORT); },

    /** 关掉挡在前面的对话框（预览说明点「继续」，其余点「关闭」）。 */
    async closeDialogs() {
      for (let i = 0; i < 5; i++) {
        const kind = await page.evaluate(() => {
          const d = document.querySelector('[role=dialog]');
          if (!d) return null;
          const btns = [...d.querySelectorAll('button')];
          const cont = btns.find((b) => /^(Continue|继续)$/.test(b.innerText.trim()));
          if (cont) { cont.click(); return 'continue'; }
          const close = d.querySelector('button[aria-label=Close], button[aria-label=关闭]');
          if (close) { close.click(); return 'close'; }
          return 'unknown';
        });
        if (!kind) return;
        if (kind === 'unknown') throw new Error('有一个对话框关不掉，先截图看看');
        await new Promise((r) => setTimeout(r, 600));
      }
    },

    /** 等 DSH 页面框架加载好（侧栏出来），再关对话框。 */
    async ready() {
      await page.waitForFunction(() => document.querySelector('button[aria-label=Plugins], button[aria-label=插件]'), undefined, { timeout: 60000 });
      await h.viewport();
      await h.closeDialogs();
    },

    /** 刷新页面并等好。改了 client.js 以后用它看新版本。 */
    async reload() { await page.reload(); await h.ready(); },

    /** 依次试几个选择器，点到第一个能点的。 */
    async clickFirst(selectors, what = selectors[0]) {
      for (const sel of selectors) {
        if (await page.click(sel, { timeout: 3000 }).then(() => true, () => false)) return;
      }
      throw new Error(`没点到：${what}`);
    },

    /** 点开侧栏里插件的入口（label 是侧栏上显示的名字，跟着界面语言变）。 */
    async openEntry(label) {
      await h.closeDialogs();
      await page.click(`css=button[aria-label="${label}"]`);
    },

    /** 截图；等不到渲染帧时等一下再试一次，还不行就返回失败原因，不让整轮脚本挂掉。 */
    async shot(path) {
      try { return await page.screenshot({ path }); } catch (e) {
        await page.waitForLoadState('load').catch(() => {});
        try { return await page.screenshot({ path }); } catch { return `截图失败：${String(e.message).slice(0, 80)}`; }
      }
    },

    /**
     * 直接给输入框设值并触发 React 的 input/change 事件。
     * 日期框（type=date）用 page.fill 或键盘输入常常填不进去，用这个。设完会返回实际的值，看一眼对不对。
     */
    async setValue(selector, value) {
      return page.evaluate(({ selector, value }) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`没找到：${selector}`);
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return el.value;
      }, { selector, value });
    },

    /** 取某块区域的文字（默认整页）。 */
    async text(selector = 'body') { return page.evaluate((s) => document.querySelector(s)?.innerText || '', selector); },

    /**
     * 打开设置切外观和语言。theme 用当前界面语言写（Light / Dark / 浅色 / 深色），lang 写目标语言（中文 / English）。
     * 切完会刷新页面。
     */
    async settings({ theme, lang } = {}) {
      await h.closeDialogs();
      await h.clickFirst(['css=button[aria-label="Account menu"]', 'css=button[aria-label="账户菜单"]'], '账户菜单');
      await page.click('loc=role:menuitem >> nth=0');
      await page.waitForFunction(() => /Appearance|外观/.test(document.body.innerText), undefined, { timeout: 10000 });
      if (theme) await page.click(`loc=role:button[name="${theme}"]`);
      if (lang) {
        const cur = await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^(English|中文|日本語|Español|Français|Deutsch|Русский|Português)$/.test(b.innerText.trim()))?.innerText.trim());
        if (cur && cur !== lang) {
          await page.click(`loc=role:button[name="${cur}"]`);
          await page.click(`text="${lang}"`);
        }
      }
      await page.keyboard.press('Escape');
      await h.reload();
    },
  };
  return h;
}

/** 打开测试服务并从「插件 → 添加插件」装上插件。serve.mjs 生成的脚本调它。 */
export async function install(g, statePath) {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  const { page, h } = await session(g);
  await page.goto(state.url);
  await h.ready();
  await h.clickFirst(['css=button[aria-label="Plugins"]', 'css=button[aria-label="插件"]'], '插件');
  await h.clickFirst(['css=button[aria-label="Choose how to add a plugin"]', 'css=button[aria-label="选择添加插件的方式"]'], '添加插件的方式');
  await page.waitForSelector('loc=role:menu', { timeout: 10000 });
  await page.click('loc=role:menuitem >> nth=0'); // 第一项是「安装第三方插件（npm 包、Git 仓库、本地目录）」
  await page.waitForSelector('loc=role:dialog', { timeout: 10000 });
  await page.fill('css=[role=dialog] input', state.plugin);
  await h.clickFirst(['loc=role:button[name="Install"]', 'loc=role:button[name="安装"]'], '安装');
  await page.waitForFunction(() => /Enable now|立即启用|failed|失败/i.test(document.querySelector('[role=dialog]')?.innerText || ''), undefined, { timeout: 180000 });
  const result = await page.evaluate(() => document.querySelector('[role=dialog]')?.innerText || '');
  if (!/Enable now|立即启用/.test(result)) throw new Error(`安装没成功：\n${result}`);
  await h.clickFirst(['loc=role:button[name="Enable now"]', 'loc=role:button[name="立即启用"]'], '立即启用');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), undefined, { timeout: 60000 }).catch(() => {});
  await h.reload();
  const entries = await page.evaluate(() => [...document.querySelectorAll('button[aria-label]')]
    .filter((b) => b.offsetParent && b.closest('[aria-label="Global panels"], [aria-label="全局面板"]'))
    .map((b) => b.getAttribute('aria-label'))
    .filter((x) => !/^(Plugins|插件|More|更多|Automation tasks|自动化任务)$/.test(x) && !/^Unpin|取消固定/.test(x)));
  return { entries, plugin: state.plugin };
}

/** 重启以后重新打开测试服务（地址里的令牌会变）。 */
export async function reopen(g, statePath) {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  const { page, h } = await session(g);
  await page.goto(state.url);
  await h.ready();
  return { page, h };
}
