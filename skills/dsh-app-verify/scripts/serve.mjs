#!/usr/bin/env node
/**
 * 起停一个独立的 DSH 网页测试服务，用来在真浏览器里验收插件。不碰日常用的 DSH（单独的 DSH_HOME）。
 *
 *   node skills/dsh-app-verify/scripts/serve.mjs start [--plugin <插件目录>] [--dsh <dsh 命令路径>]
 *   node skills/dsh-app-verify/scripts/serve.mjs restart     停掉再起（保留数据，验「重启后数据还在」）
 *   node skills/dsh-app-verify/scripts/serve.mjs stop        停掉并删除整个测试目录
 *   node skills/dsh-app-verify/scripts/serve.mjs status
 *
 * start 之后在仓库根目录的 .verify/ 里生成：
 *   state.json                 测试目录、进程号、端口、带登录令牌的地址（不要贴到聊天里）
 *   ego-open-and-install.js    用 ego-lite 打开测试服务并从「插件 → 添加插件」装上插件
 *   ego-reopen.js              restart 之后重新打开测试服务
 *   ego-finish.js              结束 ego-lite 的任务空间
 *   helpers-url.txt            ego-helpers.mjs 的 file:// 地址，自己写验收脚本时 import 它
 * 运行方式：ego-browser nodejs < .verify/ego-open-and-install.js
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const isWin = process.platform === 'win32';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const vdir = join(repo, '.verify');
const stateFile = join(vdir, 'state.json');
const PROFILE = 'verify';
const TASK_SPACE = 'dsh-app-verify';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}
function readState() { return existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null; }
function writeState(s) { mkdirSync(vdir, { recursive: true }); writeFileSync(stateFile, JSON.stringify(s, null, 2)); }
function die(msg) { console.error(`✖ ${msg}`); process.exit(1); }

/** 找 dsh 命令：--dsh 参数 → 环境变量 DSH_CLI → PATH 里的 dsh → 常见安装位置。 */
function findDsh() {
  const given = arg('--dsh') || process.env.DSH_CLI;
  if (given) { if (!existsSync(given)) die(`找不到 dsh：${given}`); return given; }
  const which = spawnSync(isWin ? 'where' : 'which', ['dsh'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim().split(/\r?\n/)[0];
  const candidates = isWin
    ? [
        join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd'),
        join(process.env.ProgramFiles || 'C:\\Program Files', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd'),
      ]
    : ['/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'];
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) die(`没找到 dsh 命令。用 --dsh <路径> 指定（已找过：${candidates.join('；')}）`);
  return hit;
}

/** 插件目录：--plugin 参数，否则取仓库根下第一个带 cordis.patch.yml 的子目录。 */
function findPlugin() {
  const given = arg('--plugin');
  if (given) return resolve(given);
  const dir = readdirSync(repo).find((d) => { try { return statSync(join(repo, d, 'cordis.patch.yml')).isFile(); } catch { return false; } });
  if (!dir) die('仓库根下没找到插件目录（带 cordis.patch.yml 的子目录），用 --plugin 指定');
  return join(repo, dir);
}

function isAlive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

function killTree(pid) {
  if (!pid || !isAlive(pid)) return;
  if (isWin) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
  else { try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch { /* 已经退出 */ } } }
}

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 500));
  }
  die(`等了 ${Math.round(ms / 1000)} 秒还没${what}`);
}

async function boot({ home, dsh, port, fresh }) {
  const log = join(home, 'server.log');
  writeFileSync(log, '');
  const args = [PROFILE, ...(fresh ? ['--from-default-profile', 'web'] : []), '--no-open', '--host', '127.0.0.1', '--port', String(port ?? 0)];
  const out = openSync(log, 'a');
  const child = spawn(dsh, args, { env: { ...process.env, DSH_HOME: home }, detached: !isWin, stdio: ['ignore', out, out], shell: isWin, windowsHide: true });
  child.unref();
  const url = await waitFor(() => {
    const m = readFileSync(log, 'utf8').match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=\S+/);
    return m ? m[0] : null;
  }, 120000, '等到测试服务的地址（看 server.log）');
  return { pid: child.pid, url, port: Number(new URL(url).port), log };
}

function writeEgoScripts() {
  const helpers = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'ego-helpers.mjs')).href;
  const head = `// 由 serve.mjs 生成，路径都已写好。\nconst V = await import(${JSON.stringify(helpers)});\n`;
  writeFileSync(join(vdir, 'ego-open-and-install.js'), `${head}const r = await V.install(globalThis, ${JSON.stringify(stateFile)});
console.log("已装好：" + r.plugin);
console.log("侧栏入口：" + JSON.stringify(r.entries));
console.log("下一步：点开插件的侧栏入口，照 docs/requirements.md 第 9 节验收。");
`);
  writeFileSync(join(vdir, 'ego-reopen.js'), `${head}await V.reopen(globalThis, ${JSON.stringify(stateFile)});
console.log("已重新打开测试服务。");
`);
  writeFileSync(join(vdir, 'ego-finish.js'), `${head}const spaces = await listTaskSpaces();
if (spaces.some((x) => x.name === V.TASK_SPACE)) { const task = await useTaskSpace(V.TASK_SPACE); await task.finish({ keep: [] }); }
console.log("ego-lite 任务空间已结束");
`);
  writeFileSync(join(vdir, 'helpers-url.txt'), helpers);
}

const cmd = process.argv[2];
if (cmd === 'start') {
  const old = readState();
  if (old && isAlive(old.pid)) die('已经有一个测试服务在跑，先 stop 或 restart');
  const dsh = findDsh();
  const plugin = findPlugin();
  if (!existsSync(join(plugin, 'package.json'))) die(`插件目录里没有 package.json：${plugin}`);
  const home = join(tmpdir(), `dsh-app-verify-${Date.now().toString(36)}`);
  mkdirSync(home, { recursive: true });
  const s = await boot({ home, dsh, fresh: true });
  writeState({ home, dsh, plugin, ...s, startedAt: new Date().toISOString() });
  writeEgoScripts();
  console.log(`✔ 测试服务已起：127.0.0.1:${s.port}（进程 ${s.pid}）`);
  console.log(`  测试目录：${home}`);
  console.log('  带令牌的地址在 .verify/state.json（不要贴到聊天里）');
  console.log('  下一步：ego-browser nodejs < .verify/ego-open-and-install.js');
} else if (cmd === 'restart') {
  const s = readState();
  if (!s) die('还没 start 过');
  killTree(s.pid);
  await waitFor(() => !isAlive(s.pid), 30000, '停掉旧进程');
  const next = await boot({ home: s.home, dsh: s.dsh, port: s.port, fresh: false });
  writeState({ ...s, ...next });
  writeEgoScripts();
  console.log(`✔ 已重启：127.0.0.1:${next.port}（数据保留）。下一步：ego-browser nodejs < .verify/ego-reopen.js`);
} else if (cmd === 'stop') {
  const s = readState();
  if (!s) { console.log('没有在跑的测试服务'); process.exit(0); }
  killTree(s.pid);
  await waitFor(() => !isAlive(s.pid), 30000, '停掉进程');
  if (s.home && s.home.startsWith(tmpdir()) && s.home.includes('dsh-app-verify-')) rmSync(s.home, { recursive: true, force: true });
  rmSync(vdir, { recursive: true, force: true });
  console.log('✔ 测试服务已停，测试目录已删');
} else if (cmd === 'status') {
  const s = readState();
  console.log(s ? `端口 ${s.port}，进程 ${s.pid}（${isAlive(s.pid) ? '在跑' : '已停'}），测试目录 ${s.home}` : '没有测试服务');
} else {
  console.log('用法：node skills/dsh-app-verify/scripts/serve.mjs start|restart|stop|status [--plugin <插件目录>] [--dsh <dsh 命令路径>]');
  process.exit(cmd ? 1 : 0);
}
