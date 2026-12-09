#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    skipHooks: false,
    installProxy: false,
    installDev: false,
    uninstall: false,
    help: false,
    capability: process.env.OPENWORK_HANDOFF_CAPABILITY || '',
    targetDir: process.env.AGY_CONFIG_DIR || '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--no-hooks') opts.skipHooks = true;
    else if (arg === '--proxy') opts.installProxy = true;
    else if (arg === '--dev') opts.installDev = true;
    else if (arg === '--uninstall') opts.uninstall = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--capability' && i + 1 < argv.length) {
      opts.capability = argv[++i];
    } else if (arg.startsWith('--capability=')) {
      opts.capability = arg.slice('--capability='.length);
    } else if (arg === '--target-dir' && i + 1 < argv.length) {
      opts.targetDir = argv[++i];
    } else if (arg.startsWith('--target-dir=')) {
      opts.targetDir = arg.slice('--target-dir='.length);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node scripts/install-local.mjs [options]

Options:
  --dry-run                Preview file operations without writing
  --no-hooks               Install skill only, skip hooks/handoff-guard.js and hooks.json
  --dev                    Install local source as /handoff-dev (explicit trigger only)
  --proxy                  Install remote proxy thin-shell as /handoff (requires --capability or OPENWORK_HANDOFF_CAPABILITY)
  --capability <id>        Remote capability ID used with --proxy
  --uninstall              Remove installed handoff skills and handoff-guard hook (preserves other hooks)
  --target-dir <path>      Override target config directory (default: ~/.gemini/config)
  -h, --help               Show this help message
`);
}

function copyFileSafe(src, dest, dryRun) {
  if (dryRun) {
    console.log(`[dry-run] copy ${src} -> ${dest}`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`[ok] copied -> ${dest}`);
}

function writeTextSafe(dest, content, dryRun) {
  if (dryRun) {
    console.log(`[dry-run] write -> ${dest} (${content.length} chars)`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, 'utf8');
  console.log(`[ok] written -> ${dest}`);
}

function removePathSafe(targetPath, dryRun) {
  if (!fs.existsSync(targetPath)) return;
  if (dryRun) {
    console.log(`[dry-run] remove -> ${targetPath}`);
    return;
  }
  fs.rmSync(targetPath, { recursive: true, force: true });
  console.log(`[ok] removed -> ${targetPath}`);
}

function buildRemoteProxySkill(capabilityId) {
  return `---
name: handoff
description: |
  跨会话、跨 Agent、跨成员的项目上下文交接技能（远端薄壳代理）——保留 /handoff 与自然语言极简触发，实际规则实时拉取自远端生产版。

  触发词：/handoff、交接、上下文交接、更新 HANDOFF、接手上下文、断点续传、切新会话、移交任务、session handoff、context handoff。
---

# Handoff（远端薄壳代理）

本文件仅为本地入口薄壳，**严禁凭记忆或本地旧规则直接执行**。当本技能被触发时，必须按以下顺序执行：

1. **拉取远端生产版规则**：
   - 优先调用 \`openwork\` MCP 的 \`execute_capability\`，传入 \`name: "${capabilityId}"\` 获取最新的 \`SKILL.md\` 正文。
   - 若返回 \`unknown_capability\`，则调用 \`openwork\` MCP 的 \`search_capabilities\`（\`query: "handoff"\`, \`type: "skills"\`）重新定位能力名，再用 \`execute_capability\` 获取正文。
2. **严格按远端正文执行**：获取远端 \`SKILL.md\` 后，完全遵循其规范执行用户的交出、接手或归档请求。
3. **不可用时的明确提示（绝不静默降级）**：若远端 MCP 不可用、未登录或网络失败，明确向用户报错并停止执行，提示用户检查连接或临时使用 \`/handoff-dev\`（本地开发版）。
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

function readJsonFileOrEmpty(targetPath) {
  if (!fs.existsSync(targetPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(targetPath, 'utf8'));
  } catch (err) {
    throw new Error(`Existing ${targetPath} is not valid JSON: ${err.message}`);
  }
}

function mergeHooksJson(templatePath, targetPath, dryRun) {
  const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  const existing = readJsonFileOrEmpty(targetPath);

  const merged = { ...existing };
  for (const [hookName, hookConfig] of Object.entries(template)) {
    const prev = existing[hookName];
    if (prev && typeof prev === 'object' && typeof prev.enabled === 'boolean') {
      merged[hookName] = { ...hookConfig, enabled: prev.enabled };
    } else {
      merged[hookName] = hookConfig;
    }
  }

  if (dryRun) {
    console.log(`[dry-run] merge hooks.json -> ${targetPath}`);
    return;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(`[ok] merged -> ${targetPath}`);
}

function uninstallHooksJson(templatePath, targetPath, dryRun) {
  if (!fs.existsSync(targetPath)) return;
  const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  const existing = readJsonFileOrEmpty(targetPath);

  let changed = false;
  const updated = { ...existing };
  for (const hookName of Object.keys(template)) {
    if (Object.prototype.hasOwnProperty.call(updated, hookName)) {
      delete updated[hookName];
      changed = true;
    }
  }
  if (!changed) return;

  if (dryRun) {
    console.log(`[dry-run] remove handoff-guard entry from ${targetPath}`);
    return;
  }
  fs.writeFileSync(targetPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  console.log(`[ok] cleaned -> ${targetPath}`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const agyConfigDir = opts.targetDir
    ? path.resolve(opts.targetDir)
    : path.join(os.homedir(), '.gemini', 'config');
  const targetSkillDir = path.join(agyConfigDir, 'skills', 'handoff');
  const targetDevSkillDir = path.join(agyConfigDir, 'skills', 'handoff-dev');
  const targetHooksDir = path.join(agyConfigDir, 'hooks');
  const targetHooksJson = path.join(agyConfigDir, 'hooks.json');
  const hooksTemplatePath = path.join(repoRoot, 'hooks', 'hooks.json');

  if (opts.uninstall) {
    console.log(
      `Uninstalling context-handoff from ${agyConfigDir}${opts.dryRun ? ' (dry-run)' : ''}...`,
    );
    removePathSafe(targetSkillDir, opts.dryRun);
    removePathSafe(targetDevSkillDir, opts.dryRun);
    removePathSafe(path.join(targetHooksDir, 'handoff-guard.js'), opts.dryRun);
    uninstallHooksJson(hooksTemplatePath, targetHooksJson, opts.dryRun);
    console.log('Done. Restart or open a new Antigravity session for changes to take effect.');
    return;
  }

  const installLocalFull = !opts.installProxy && !opts.installDev;

  if (opts.installProxy && !opts.capability.trim()) {
    console.error(
      '[error] --proxy requires a remote capability ID via --capability <id> or OPENWORK_HANDOFF_CAPABILITY env var.',
    );
    process.exitCode = 1;
    return;
  }

  const modes = [
    installLocalFull ? 'local' : null,
    opts.installProxy ? 'proxy' : null,
    opts.installDev ? 'dev' : null,
  ]
    .filter(Boolean)
    .join('+');

  console.log(
    `Installing context-handoff (${modes}) to ${agyConfigDir}${opts.dryRun ? ' (dry-run)' : ''}...`,
  );

  const skillSourcePath = path.join(repoRoot, 'SKILL.md');
  const exampleSourcePath = path.join(repoRoot, 'examples', 'sample-handoff.md');

  if (installLocalFull) {
    copyFileSafe(skillSourcePath, path.join(targetSkillDir, 'SKILL.md'), opts.dryRun);
    copyFileSafe(
      exampleSourcePath,
      path.join(targetSkillDir, 'examples', 'sample-handoff.md'),
      opts.dryRun,
    );
  }

  if (opts.installProxy) {
    writeTextSafe(
      path.join(targetSkillDir, 'SKILL.md'),
      buildRemoteProxySkill(opts.capability.trim()),
      opts.dryRun,
    );
  }

  if (opts.installDev) {
    const rawSkill = fs.readFileSync(skillSourcePath, 'utf8');
    writeTextSafe(
      path.join(targetDevSkillDir, 'SKILL.md'),
      buildDevSkillContent(rawSkill),
      opts.dryRun,
    );
    copyFileSafe(
      exampleSourcePath,
      path.join(targetDevSkillDir, 'examples', 'sample-handoff.md'),
      opts.dryRun,
    );
  }

  if (!opts.skipHooks) {
    copyFileSafe(
      path.join(repoRoot, 'hooks', 'handoff-guard.js'),
      path.join(targetHooksDir, 'handoff-guard.js'),
      opts.dryRun,
    );
    mergeHooksJson(hooksTemplatePath, targetHooksJson, opts.dryRun);
  } else {
    console.log('[skip] hooks installation skipped (--no-hooks)');
  }

  console.log('Done. Restart or open a new Antigravity session for changes to take effect.');
}

main();
