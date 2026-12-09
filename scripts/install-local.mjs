#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const skipHooks = args.has('--no-hooks');
const installProxy = args.has('--proxy');
const installDev = args.has('--dev');
const installLocalFull = !installProxy && !installDev;

const OPENWORK_HANDOFF_CAPABILITY =
  'plugin:plg_01m8zm8cb9fzvasewfq6d6ef6w:cob_01m8zm8cbhfzvasewxrpv3y7az';

const agyConfigDir = path.join(os.homedir(), '.gemini', 'config');
const targetSkillDir = path.join(agyConfigDir, 'skills', 'handoff');
const targetDevSkillDir = path.join(agyConfigDir, 'skills', 'handoff-dev');
const targetHooksDir = path.join(agyConfigDir, 'hooks');
const targetHooksJson = path.join(agyConfigDir, 'hooks.json');

function copyFileSafe(src, dest) {
  if (dryRun) {
    console.log(`[dry-run] copy ${src} -> ${dest}`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`[ok] copied -> ${dest}`);
}

function writeTextSafe(dest, content) {
  if (dryRun) {
    console.log(`[dry-run] write -> ${dest} (${content.length} chars)`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, 'utf8');
  console.log(`[ok] written -> ${dest}`);
}

function buildOpenWorkProxySkill() {
  return `---
name: handoff
description: |
  跨会话、跨 Agent、跨成员的项目上下文交接技能（OpenWork 远端薄壳代理）——保留 /handoff 与自然语言极简触发，实际规则实时拉取自 OpenWork 生产版。

  触发词：/handoff、交接、上下文交接、更新 HANDOFF、接手上下文、断点续传、切新会话、移交任务、session handoff、context handoff。
---

# Handoff（OpenWork 薄壳代理）

本文件仅为本地入口薄壳，**严禁凭记忆或本地旧规则直接执行**。当本技能被触发时，必须按以下顺序执行：

1. **拉取 OpenWork 生产版规则**：
   - 优先调用 \`openwork\` MCP 的 \`execute_capability\`，传入 \`name: "${OPENWORK_HANDOFF_CAPABILITY}"\` 获取最新的 \`SKILL.md\` 正文。
   - 若返回 \`unknown_capability\`，则调用 \`openwork\` MCP 的 \`search_capabilities\`（\`query: "handoff"\`, \`type: "skills"\`）重新定位能力名，再用 \`execute_capability\` 获取正文。
2. **严格按远端正文执行**：获取远端 \`SKILL.md\` 后，完全遵循其规范执行用户的交出、接手或归档请求。
3. **不可用时的明确提示（绝不静默降级）**：若 \`openwork\` MCP 不可用、未登录或网络失败，明确向用户报错并停止执行，提示用户可检查 OpenWork 连接或临时使用 \`/handoff-dev\`（本地开发版）。
`;
}

function buildDevSkillContent(sourceMarkdown) {
  const fmMatch = sourceMarkdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  const body = fmMatch ? sourceMarkdown.slice(fmMatch[0].length) : sourceMarkdown;
  const devFrontmatter = `---
name: handoff-dev
description: |
  [本地开发调试版] context-handoff 仓库源码直出版本，仅用于显式触发调试（与生产态 /handoff 隔离，不抢占泛自然语言触发词）。

  仅当用户显式输入 /handoff-dev 时激活。
---

`;
  return `${devFrontmatter}${body}`;
}

function mergeHooksJson(templatePath, targetPath) {
  const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  let existing = {};
  if (fs.existsSync(targetPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    } catch (err) {
      throw new Error(`Existing ${targetPath} is not valid JSON: ${err.message}`);
    }
  }
  const merged = { ...existing, ...template };
  if (dryRun) {
    console.log(`[dry-run] merge hooks.json -> ${targetPath}`);
    return;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(`[ok] merged -> ${targetPath}`);
}

function main() {
  const modes = [
    installLocalFull ? 'local' : null,
    installProxy ? 'proxy' : null,
    installDev ? 'dev' : null,
  ]
    .filter(Boolean)
    .join('+');

  console.log(
    `Installing context-handoff (${modes}) to ${agyConfigDir}${dryRun ? ' (dry-run)' : ''}...`,
  );

  const skillSourcePath = path.join(repoRoot, 'SKILL.md');
  const exampleSourcePath = path.join(repoRoot, 'examples', 'sample-handoff.md');

  if (installLocalFull) {
    copyFileSafe(skillSourcePath, path.join(targetSkillDir, 'SKILL.md'));
    copyFileSafe(exampleSourcePath, path.join(targetSkillDir, 'examples', 'sample-handoff.md'));
  }

  if (installProxy) {
    writeTextSafe(path.join(targetSkillDir, 'SKILL.md'), buildOpenWorkProxySkill());
  }

  if (installDev) {
    const rawSkill = fs.readFileSync(skillSourcePath, 'utf8');
    writeTextSafe(path.join(targetDevSkillDir, 'SKILL.md'), buildDevSkillContent(rawSkill));
    copyFileSafe(exampleSourcePath, path.join(targetDevSkillDir, 'examples', 'sample-handoff.md'));
  }

  if (!skipHooks) {
    copyFileSafe(
      path.join(repoRoot, 'hooks', 'handoff-guard.js'),
      path.join(targetHooksDir, 'handoff-guard.js'),
    );
    mergeHooksJson(path.join(repoRoot, 'hooks', 'hooks.json'), targetHooksJson);
  } else {
    console.log('[skip] hooks installation skipped (--no-hooks)');
  }

  console.log('Done. Restart or open a new Antigravity session for changes to take effect.');
}

main();
