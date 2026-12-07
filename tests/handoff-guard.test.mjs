import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const guardScript = path.join(repoRoot, 'hooks', 'handoff-guard.js');

function runHook(payload) {
  const out = execFileSync(process.execPath, [guardScript], {
    cwd: repoRoot,
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

function makeConvId(tag) {
  return `test-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function cleanupState(convId) {
  const stFile = path.join(os.tmpdir(), 'agy-handoff-guard', `${convId}.json`);
  if (fs.existsSync(stFile)) fs.unlinkSync(stFile);
}

test('hooks.json template is valid JSON and enables handoff-guard', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'hooks', 'hooks.json'), 'utf8'));
  assert.equal(cfg['handoff-guard']?.enabled, true);
  assert.ok(Array.isArray(cfg['handoff-guard']?.SessionStart));
  assert.ok(Array.isArray(cfg['handoff-guard']?.PreInvocation));
});

test('SessionStart stays silent for missing workspace or workspace without HANDOFF.md', () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-empty-'));
  const conv1 = makeConvId('missing');
  const conv2 = makeConvId('nofile');
  try {
    assert.deepEqual(
      runHook({ hookEventName: 'SessionStart', conversationId: conv1, workspacePaths: [path.join(tmpWs, 'nope')] }),
      {},
    );
    assert.deepEqual(
      runHook({ hookEventName: 'SessionStart', conversationId: conv2, workspacePaths: [tmpWs] }),
      {},
    );
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    cleanupState(conv1);
    cleanupState(conv2);
  }
});

test('SessionStart parses Chinese path, hand-edited table, filters archived, and flags stale topics with 0 model tokens', () => {
  const baseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-zh-'));
  const zhDir = path.join(baseTmp, '中文工作区');
  fs.mkdirSync(zhDir, { recursive: true });
  const convId = makeConvId('zh');
  try {
    fs.writeFileSync(
      path.join(zhDir, 'HANDOFF.md'),
      [
        '# Project Handoff Index',
        '| 话题 | 类型 | 状态 | 分支 | 更新时间 | 一句话现状 |',
        '| :--- | :--- | :--- | :--- | :--- | :--- |',
        '| `billing-feat-invoice` | feat | active | `feat/invoice` | 2026/11/01 | 缺少末尾竖线测试',
        '| feat-done | feat | archived | `main` | 2026-10-01 | 已归档应忽略 |',
      ].join('\n'),
      'utf8',
    );
    const res = runHook({ hookEventName: 'SessionStart', conversationId: convId, workspacePaths: [zhDir] });
    const step = res.injectSteps?.[0]?.systemMessage;
    assert.equal(step?.systemMessage, '');
    assert.match(step?.metadata?.user_markdown ?? '', /1 个活跃/);
    assert.match(step?.metadata?.user_markdown ?? '', /billing-feat-invoice/);
    assert.match(step?.metadata?.user_markdown ?? '', /未更新/);
    assert.doesNotMatch(step?.metadata?.user_markdown ?? '', /feat-done/);
  } finally {
    fs.rmSync(baseTmp, { recursive: true, force: true });
    cleanupState(convId);
  }
});

test('SessionStart detects branch mismatch even on empty git repo (0 commits)', () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-emptygit-'));
  const convId = makeConvId('emptygit');
  try {
    execFileSync('git', ['init', '-b', 'main'], { cwd: tmpWs, stdio: 'ignore' });
    fs.writeFileSync(
      path.join(tmpWs, 'HANDOFF.md'),
      [
        '| Topic | 类型 | 状态 | 分支 | 更新时间 | 一句话现状 | 详情 |',
        '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
        '| feat-login | feat | active | `feat/login` | 2026-12-06 | 待联调 | `.handoff/feat-login.md` |',
      ].join('\n'),
      'utf8',
    );
    const res = runHook({ hookEventName: 'SessionStart', conversationId: convId, workspacePaths: [tmpWs] });
    const md = res.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown ?? '';
    assert.match(md, /分支不一致/);
    assert.match(md, /`main`/);
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    cleanupState(convId);
  }
});

test('PreInvocation reminds at turn 8 for dirty repo, ignores mid-turn tool loops, cools down, and resets on mtime update', () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-turns-'));
  const convId = makeConvId('turns');
  try {
    fs.writeFileSync(path.join(tmpWs, 'HANDOFF.md'), '# empty\n', 'utf8');
    runHook({ hookEventName: 'SessionStart', conversationId: convId, workspacePaths: [tmpWs] });

    for (let i = 1; i <= 7; i++) {
      assert.deepEqual(
        runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: `m${i}` }),
        {},
      );
      assert.deepEqual(
        runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 2, lastUserInput: `m${i}` }),
        {},
      );
    }

    const r8 = runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: 'm8' });
    assert.match(r8.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown ?? '', /8 轮/);

    // Turn 9 cooldown
    assert.deepEqual(
      runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: 'm9' }),
      {},
    );

    // Updating HANDOFF.md resets counter
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(tmpWs, 'HANDOFF.md'), future, future);
    assert.deepEqual(
      runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: 'm10' }),
      {},
    );
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    cleanupState(convId);
  }
});

test('PreInvocation relaxes threshold to turn 12 for pure chat with no HANDOFF.md and no git changes', () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-pure-'));
  const convId = makeConvId('pure');
  try {
    runHook({ hookEventName: 'SessionStart', conversationId: convId, workspacePaths: [tmpWs] });
    for (let i = 1; i <= 11; i++) {
      assert.deepEqual(
        runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: `q${i}` }),
        {},
      );
    }
    const r12 = runHook({ hookEventName: 'PreInvocation', conversationId: convId, workspacePaths: [tmpWs], invocationNum: 1, lastUserInput: 'q12' });
    assert.match(r12.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown ?? '', /12 轮/);
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    cleanupState(convId);
  }
});
