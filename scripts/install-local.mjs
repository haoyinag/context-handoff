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

const agyConfigDir = path.join(os.homedir(), '.gemini', 'config');
const targetSkillDir = path.join(agyConfigDir, 'skills', 'handoff');
const targetExamplesDir = path.join(targetSkillDir, 'examples');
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
  console.log(`Installing context-handoff to ${agyConfigDir}${dryRun ? ' (dry-run)' : ''}...`);

  copyFileSafe(path.join(repoRoot, 'SKILL.md'), path.join(targetSkillDir, 'SKILL.md'));
  copyFileSafe(
    path.join(repoRoot, 'examples', 'sample-handoff.md'),
    path.join(targetExamplesDir, 'sample-handoff.md'),
  );

  if (!skipHooks) {
    copyFileSafe(
      path.join(repoRoot, 'hooks', 'handoff-guard.js'),
      path.join(targetHooksDir, 'handoff-guard.js'),
    );
    mergeHooksJson(path.join(repoRoot, 'hooks', 'hooks.json'), targetHooksJson);
  } else {
    console.log('[skip] hooks installation skipped (--no-hooks)');
  }

  console.log('Done. Restart or open a new Antigravity session for hooks to take effect.');
}

main();
