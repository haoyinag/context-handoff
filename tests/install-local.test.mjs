import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const installScript = path.join(repoRoot, 'scripts', 'install-local.mjs');

function makeTempConfigDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'context-handoff-install-test-'));
}

function runInstaller(args, envOverrides = {}) {
  const env = { ...process.env, ...envOverrides };
  delete env.OPENWORK_HANDOFF_CAPABILITY;
  delete env.AGY_CONFIG_DIR;
  Object.assign(env, envOverrides);
  return spawnSync(process.execPath, [installScript, ...args], {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
  });
}

test('dry-run previews without creating files', () => {
  const tmpDir = makeTempConfigDir();
  try {
    const res = runInstaller(['--dry-run', '--target-dir', tmpDir]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /\[dry-run\]/);
    assert.equal(fs.existsSync(path.join(tmpDir, 'skills', 'handoff', 'SKILL.md')), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'hooks.json')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('local install writes skill/hook and preserves other hooks and local enabled=false', () => {
  const tmpDir = makeTempConfigDir();
  try {
    const hooksJsonPath = path.join(tmpDir, 'hooks.json');
    fs.writeFileSync(
      hooksJsonPath,
      JSON.stringify(
        {
          'other-hook': { enabled: true, SessionStart: [] },
          'handoff-guard': { enabled: false },
        },
        null,
        2,
      ),
      'utf8',
    );

    const res = runInstaller(['--target-dir', tmpDir]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(fs.existsSync(path.join(tmpDir, 'skills', 'handoff', 'SKILL.md')), true);
    assert.equal(
      fs.existsSync(path.join(tmpDir, 'skills', 'handoff', 'examples', 'sample-handoff.md')),
      true,
    );
    assert.equal(fs.existsSync(path.join(tmpDir, 'hooks', 'handoff-guard.js')), true);

    const merged = JSON.parse(fs.readFileSync(hooksJsonPath, 'utf8'));
    assert.deepEqual(merged['other-hook'], { enabled: true, SessionStart: [] });
    assert.equal(merged['handoff-guard'].enabled, false);
    assert.equal(Array.isArray(merged['handoff-guard'].SessionStart), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('proxy mode fails without capability ID and succeeds with --capability + --dev', () => {
  const tmpDir = makeTempConfigDir();
  try {
    const failRes = runInstaller(['--proxy', '--target-dir', tmpDir]);
    assert.equal(failRes.status, 1);
    assert.match(failRes.stderr, /--capability/);

    const okRes = runInstaller([
      '--proxy',
      '--dev',
      '--no-hooks',
      '--capability',
      'plugin:test:cap_123',
      '--target-dir',
      tmpDir,
    ]);
    assert.equal(okRes.status, 0, okRes.stderr);

    const proxyContent = fs.readFileSync(
      path.join(tmpDir, 'skills', 'handoff', 'SKILL.md'),
      'utf8',
    );
    assert.match(proxyContent, /plugin:test:cap_123/);

    const devContent = fs.readFileSync(
      path.join(tmpDir, 'skills', 'handoff-dev', 'SKILL.md'),
      'utf8',
    );
    assert.match(devContent, /name:\s*handoff-dev/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('uninstall removes handoff skills and handoff-guard hook while keeping other hooks', () => {
  const tmpDir = makeTempConfigDir();
  try {
    const hooksJsonPath = path.join(tmpDir, 'hooks.json');
    fs.writeFileSync(
      hooksJsonPath,
      JSON.stringify({ 'keep-me': { enabled: true } }, null, 2),
      'utf8',
    );

    execFileSync(
      process.execPath,
      [installScript, '--proxy', '--dev', '--capability', 'plugin:test:cap', '--target-dir', tmpDir],
      { cwd: repoRoot },
    );

    const uninstallRes = runInstaller(['--uninstall', '--target-dir', tmpDir]);
    assert.equal(uninstallRes.status, 0, uninstallRes.stderr);

    assert.equal(fs.existsSync(path.join(tmpDir, 'skills', 'handoff')), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'skills', 'handoff-dev')), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'hooks', 'handoff-guard.js')), false);

    const after = JSON.parse(fs.readFileSync(hooksJsonPath, 'utf8'));
    assert.deepEqual(after, { 'keep-me': { enabled: true } });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
