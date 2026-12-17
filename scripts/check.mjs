#!/usr/bin/env node
/**
 * 一条命令跑完自检：语法检查 → lint（Biome）→ 全部测试。Windows、Mac 都能跑：
 *   node scripts/check.mjs
 * 任何一步失败就停下，退出码非 0。todo 测试不算失败，但会列出来。
 * 真浏览器里的验收不在这里，见 skills/dsh-app-verify/SKILL.md。
 */
import { readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BIOME = '@biomejs/biome@2.6.11';
const isWin = process.platform === 'win32';

/** 插件目录：根目录下带 cordis.patch.yml 的子目录。 */
const pluginDirs = readdirSync(root).filter((d) => {
  try { return statSync(join(root, d, 'cordis.patch.yml')).isFile(); } catch { return false; }
});
if (!pluginDirs.length) { console.error('没找到插件目录（带 cordis.patch.yml 的子目录）'); process.exit(1); }

function run(title, cmd, args, opts = {}) {
  console.log(`\n== ${title}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: isWin, ...opts });
  if (r.status !== 0) { console.error(`\n✖ ${title} 没通过`); process.exit(r.status || 1); }
}

for (const dir of pluginDirs) {
  const files = readdirSync(join(root, dir)).filter((f) => f.endsWith('.js'));
  for (const f of files) run(`语法检查 ${dir}/${f}`, process.execPath, ['--check', join(dir, f)]);
}
run('lint（Biome）', isWin ? 'npx.cmd' : 'npx', ['--yes', BIOME, 'lint', ...pluginDirs]);
for (const dir of pluginDirs) {
  const tests = readdirSync(join(root, dir, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => join(dir, 'test', f));
  run(`测试 ${dir}`, process.execPath, ['--test', ...tests]);
  console.log('（上面如果列出「failing tests」但 fail 是 0，列的是 todo：需求里写了、还没做到的条目，不算失败。）');
}
console.log('\n✔ 自检全部通过。下一步：在真浏览器里验收，见 skills/dsh-app-verify/SKILL.md');
