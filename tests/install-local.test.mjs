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
  delete env.SHARED_AGENTS_SKILLS_DIR;
  delete env.CODEX_SKILLS_DIR;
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

test('all-agents dual install syncs Antigravity + shared skills, cleans proxy examples, and deduplicates Codex copies', () => {
  const tmpAgy = makeTempConfigDir();
  const tmpShared = makeTempConfigDir();
  const tmpCodex = makeTempConfigDir();
  try {
    // Seed stale examples/agents metadata in Antigravity/shared and stale duplicates in Codex
    fs.mkdirSync(path.join(tmpAgy, 'skills', 'handoff', 'examples'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpAgy, 'skills', 'handoff', 'examples', 'sample-handoff.md'),
      'stale',
      'utf8',
    );
    fs.mkdirSync(path.join(tmpShared, 'handoff', 'agents'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpShared, 'handoff', 'agents', 'openai.yaml'),
      'policy:\n  allow_implicit_invocation: false\n',
      'utf8',
    );
    fs.mkdirSync(path.join(tmpCodex, 'handoff'), { recursive: true });
    fs.writeFileSync(path.join(tmpCodex, 'handoff', 'SKILL.md'), 'old-codex-handoff', 'utf8');
    fs.mkdirSync(path.join(tmpCodex, 'handoff-dev'), { recursive: true });
    fs.writeFileSync(path.join(tmpCodex, 'handoff-dev', 'SKILL.md'), 'old-codex-dev', 'utf8');
    fs.mkdirSync(path.join(tmpCodex, 'other-skill'), { recursive: true });
    fs.writeFileSync(path.join(tmpCodex, 'other-skill', 'SKILL.md'), 'keep', 'utf8');

    const res = runInstaller([
      '--proxy',
      '--dev',
      '--all-agents',
      '--capability',
      'plugin:test:cap_dual',
      '--target-dir',
      tmpAgy,
      '--shared-skills-dir',
      tmpShared,
      '--codex-skills-dir',
      tmpCodex,
    ]);
    assert.equal(res.status, 0, res.stderr);

    // Antigravity & shared both have proxy handoff and local handoff-dev
    for (const root of [path.join(tmpAgy, 'skills'), tmpShared]) {
      const proxy = fs.readFileSync(path.join(root, 'handoff', 'SKILL.md'), 'utf8');
      assert.match(proxy, /plugin:test:cap_dual/);
      assert.match(proxy, /search_capabilities/);
      assert.match(proxy, /\$handoff/);
      assert.match(proxy, /handoff-dev/);
      assert.equal(fs.existsSync(path.join(root, 'handoff', 'examples')), false);
      assert.equal(fs.existsSync(path.join(root, 'handoff', 'agents')), false);

      const dev = fs.readFileSync(path.join(root, 'handoff-dev', 'SKILL.md'), 'utf8');
      assert.match(dev, /name:\s*handoff-dev/);
      assert.match(dev, /\$handoff-dev/);
      assert.doesNotMatch(dev, /触发词：/);
    }

    // Antigravity hooks installed
    assert.equal(fs.existsSync(path.join(tmpAgy, 'hooks', 'handoff-guard.js')), true);
    assert.equal(fs.existsSync(path.join(tmpAgy, 'hooks.json')), true);

    // Codex duplicates removed, unrelated Codex skill preserved
    assert.equal(fs.existsSync(path.join(tmpCodex, 'handoff')), false);
    assert.equal(fs.existsSync(path.join(tmpCodex, 'handoff-dev')), false);
    assert.equal(fs.existsSync(path.join(tmpCodex, 'other-skill', 'SKILL.md')), true);
  } finally {
    fs.rmSync(tmpAgy, { recursive: true, force: true });
    fs.rmSync(tmpShared, { recursive: true, force: true });
    fs.rmSync(tmpCodex, { recursive: true, force: true });
  }
});
