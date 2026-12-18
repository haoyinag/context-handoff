'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const STALE_DAYS = 14;
const ACTIVE_TURN_THRESHOLD = 8;
const IDLE_TURN_THRESHOLD = 12;
const STATE_DIR = path.join(os.tmpdir(), 'agy-handoff-guard');

function getHandoffHome(argv = process.argv.slice(2)) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--home' && argv[i + 1]) {
      return path.resolve(argv[i + 1]);
    }
    if (argv[i].startsWith('--home=')) {
      const val = argv[i].slice('--home='.length).trim();
      if (val) return path.resolve(val);
    }
  }
  const envHome = String(process.env.HANDOFF_HOME || '').trim();
  if (envHome) return path.resolve(envHome);
  return path.join(os.homedir(), '.handoff');
}

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function outputJson(obj) {
  process.stdout.write(JSON.stringify(obj));
}

function makeUserMarkdownResponse(markdown) {
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: '',
          metadata: {
            user_markdown: markdown,
          },
        },
      },
    ],
  };
}

function getWorkspaceRoot(payload) {
  const candidate =
    Array.isArray(payload.workspacePaths) && payload.workspacePaths.length > 0 && payload.workspacePaths[0]
      ? payload.workspacePaths[0]
      : payload.cwd || '';
  if (!candidate) return '';
  try {
    return fs.existsSync(candidate) ? candidate : '';
  } catch {
    return '';
  }
}

function normalizePathForCompare(p) {
  const resolved = path.resolve(String(p || '').trim());
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSameWorkspacePath(a, b) {
  if (!a || !b) return false;
  try {
    return normalizePathForCompare(a) === normalizePathForCompare(b);
  } catch {
    return false;
  }
}

function extractWorkspacePathFromIndex(indexPath) {
  try {
    if (!fs.existsSync(indexPath)) return '';
    const lines = fs.readFileSync(indexPath, 'utf8').split(/\r?\n/).slice(0, 20);
    for (const line of lines) {
      const m = line.match(/^>\s*(?:工作区路径|workspace)\s*[:：]\s*(.+)$/i);
      if (m && m[1]) {
        return m[1].trim().replace(/^`+|`+$/g, '').trim();
      }
    }
  } catch {
    // ignore
  }
  return '';
}

function resolveExternalProjectDir(workspace, handoffHome) {
  const resolvedWs = path.resolve(workspace);
  const projectName = path.basename(resolvedWs);
  const parentName = path.basename(path.dirname(resolvedWs));

  const primaryDir = path.join(handoffHome, projectName);
  const primaryIndex = path.join(primaryDir, 'HANDOFF.md');
  const fallbackDir = parentName ? path.join(handoffHome, `${projectName}-${parentName}`) : '';
  const fallbackIndex = fallbackDir ? path.join(fallbackDir, 'HANDOFF.md') : '';

  if (fs.existsSync(primaryIndex)) {
    const declared = extractWorkspacePathFromIndex(primaryIndex);
    if (!declared || isSameWorkspacePath(declared, resolvedWs)) {
      return { dir: primaryDir, indexPath: primaryIndex };
    }
    if (fallbackDir) {
      return { dir: fallbackDir, indexPath: fallbackIndex };
    }
  }

  if (fallbackIndex && fs.existsSync(fallbackIndex)) {
    const declared = extractWorkspacePathFromIndex(fallbackIndex);
    if (!declared || isSameWorkspacePath(declared, resolvedWs)) {
      return { dir: fallbackDir, indexPath: fallbackIndex };
    }
  }

  return { dir: primaryDir, indexPath: primaryIndex };
}

function resolveActiveIndexPath(workspace, handoffHome) {
  if (!workspace) return '';
  const ext = resolveExternalProjectDir(workspace, handoffHome);
  if (fs.existsSync(ext.indexPath)) return ext.indexPath;

  const localIndex = path.join(workspace, 'HANDOFF.md');
  if (fs.existsSync(localIndex)) return localIndex;

  return '';
}

function safeStatePath(conversationId) {
  const safeId = String(conversationId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(STATE_DIR, `${safeId}.json`);
}

function loadState(conversationId) {
  try {
    const p = safeStatePath(conversationId);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {
    // ignore
  }
  return null;
}

function saveState(conversationId, state) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(safeStatePath(conversationId), JSON.stringify(state), 'utf8');
  } catch {
    // ignore
  }
}

function cleanupOldStateFiles() {
  try {
    if (!fs.existsSync(STATE_DIR)) return;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(STATE_DIR)) {
      const full = path.join(STATE_DIR, name);
      try {
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) fs.unlinkSync(full);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

function getLatestMarkdownMtimeInDir(dirPath) {
  let latest = 0;
  try {
    if (fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory()) {
      for (const entry of fs.readdirSync(dirPath)) {
        if (!entry.endsWith('.md')) continue;
        try {
          const st = fs.statSync(path.join(dirPath, entry));
          if (st.isFile()) latest = Math.max(latest, st.mtimeMs);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
  return latest;
}

function getLatestHandoffMtime(workspace, handoffHome) {
  let latest = 0;
  if (!workspace) return latest;

  // 1. External centralized directory (<HANDOFF_HOME>/<project>/HANDOFF.md + *.md)
  const ext = resolveExternalProjectDir(workspace, handoffHome);
  latest = Math.max(latest, getLatestMarkdownMtimeInDir(ext.dir));

  // 2. Fallback: in-workspace legacy / explicit files (<workspace>/HANDOFF.md + <workspace>/.handoff/*.md)
  const localIndex = path.join(workspace, 'HANDOFF.md');
  try {
    if (fs.existsSync(localIndex)) {
      latest = Math.max(latest, fs.statSync(localIndex).mtimeMs);
    }
  } catch {
    // ignore
  }
  latest = Math.max(latest, getLatestMarkdownMtimeInDir(path.join(workspace, '.handoff')));

  return latest;
}

function runGit(workspace, args) {
  try {
    return execFileSync('git', args, {
      cwd: workspace,
      timeout: 1500,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    });
  } catch {
    return null;
  }
}

function getCurrentGitBranch(workspace) {
  // Handle both normal repos and empty repos (0 commits)
  const rev = runGit(workspace, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (rev) {
    const branch = rev.trim();
    if (branch && branch !== 'HEAD') return branch;
  }
  const sym = runGit(workspace, ['symbolic-ref', '--short', 'HEAD']);
  if (sym) {
    const branch = sym.trim();
    if (branch) return branch;
  }
  return null;
}

function hasGitChanges(workspace) {
  const out = runGit(workspace, ['status', '--porcelain']);
  if (!out) return false;
  const lines = out
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length >= 4)
    .filter((l) => {
      const filePart = l.slice(3).trim().replace(/^"|"$/g, '');
      return filePart !== 'HANDOFF.md' && !filePart.startsWith('.handoff/') && !filePart.startsWith('.handoff\\');
    });
  return lines.length > 0;
}

function parseHandoffIndexFile(indexPath) {
  if (!indexPath || !fs.existsSync(indexPath)) return [];

  let content = '';
  try {
    content = fs.readFileSync(indexPath, 'utf8');
  } catch {
    return [];
  }

  const topics = [];
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;

    // Tolerate hand-edited rows missing trailing pipe
    const stripped = line.replace(/^\|/, '').replace(/\|$/, '');
    const cells = stripped.split('|').map((c) => c.trim());

    if (cells.length < 5) continue;
    // Skip header and separator rows
    if (/^(topic|话题)$/i.test(cells[0]) || /^:?-{2,}:?$/.test(cells[0])) continue;
    if (!cells[0] || /^<.*>$/.test(cells[0])) continue;

    const status = (cells[2] || '').toLowerCase();
    if (['archived', 'closed', 'done', '已归档', '已关闭'].includes(status)) continue;

    const branch = (cells[3] || '').replace(/^`+|`+$/g, '').trim();
    topics.push({
      topic: cells[0].replace(/^`+|`+$/g, '').trim(),
      type: cells[1] || '',
      status: cells[2] || 'active',
      branch,
      updatedAt: cells[4] || '',
      summary: cells[5] || '',
    });
  }
  return topics;
}

function getStaleDays(updatedAtStr, nowMs) {
  // Support YYYY-MM-DD and YYYY/MM/DD
  const m = String(updatedAtStr || '').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!m) return null;
  const ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(ts)) return null;
  const diffDays = Math.floor((nowMs - ts) / (24 * 60 * 60 * 1000));
  return diffDays >= 0 ? diffDays : 0;
}

function handleSessionStart(payload, handoffHome) {
  cleanupOldStateFiles();
  const workspace = getWorkspaceRoot(payload);
  const latestMtime = getLatestHandoffMtime(workspace, handoffHome);

  saveState(payload.conversationId, {
    sessionStartMs: Date.now(),
    lastKnownHandoffMtime: latestMtime,
    turnsSinceHandoff: 0,
    lastRemindedTurn: 0,
    lastUserInput: '',
    lastInvocationNum: 0,
  });

  if (!workspace) return {};
  const indexPath = resolveActiveIndexPath(workspace, handoffHome);
  if (!indexPath) return {};

  const topics = parseHandoffIndexFile(indexPath);
  if (topics.length === 0) return {};

  const currentBranch = getCurrentGitBranch(workspace);
  const nowMs = Date.now();

  const bullets = topics.map((t) => {
    const tags = [];
    if (
      currentBranch &&
      t.branch &&
      !['n/a', '-', '无', 'none'].includes(t.branch.toLowerCase()) &&
      t.branch !== currentBranch
    ) {
      tags.push(`⚠️ 分支不一致（当前 \`${currentBranch}\`）`);
    }
    const staleDays = getStaleDays(t.updatedAt, nowMs);
    if (staleDays !== null && staleDays >= STALE_DAYS) {
      tags.push(`🕒 已 ${staleDays} 天未更新，可考虑归档`);
    }
    const meta = [t.branch ? `\`${t.branch}\`` : '', t.updatedAt].filter(Boolean).join(' · ');
    const tagStr = tags.length > 0 ? ` — ${tags.join('；')}` : '';
    const summaryStr = t.summary ? `：${t.summary}` : '';
    return `- **${t.topic}**${meta ? ` (${meta})` : ''}${summaryStr}${tagStr}`;
  });

  const md = [
    `📌 **检测到工作区有 ${topics.length} 个活跃 Handoff 话题：**`,
    ...bullets,
    `> 如需恢复上下文请发送 \`/handoff 接手\`；已完结话题可发送 \`/handoff 归档 <topic>\`。`,
  ].join('\n');

  return makeUserMarkdownResponse(md);
}

function isHandoffCommand(text) {
  return /(^|\s)\/handoff(?:-dev)?\b|handoff|交接|归档/i.test(String(text || ''));
}

function handlePreInvocation(payload, handoffHome) {
  const workspace = getWorkspaceRoot(payload);
  if (!workspace) return {};

  const convId = payload.conversationId;
  const invocationNum = Number(payload.invocationNum || 0);
  const lastUserInput = String(payload.lastUserInput || '');
  const currentMtime = getLatestHandoffMtime(workspace, handoffHome);

  let state = loadState(convId);
  if (!state) {
    state = {
      sessionStartMs: Date.now(),
      lastKnownHandoffMtime: currentMtime,
      turnsSinceHandoff: 0,
      lastRemindedTurn: 0,
      lastUserInput: '',
      lastInvocationNum: 0,
    };
  }

  // Detect whether this invocation starts a new user turn (avoid firing mid-turn tool loops)
  const isNewTurn =
    state.turnsSinceHandoff === 0 && state.lastInvocationNum === 0
      ? true
      : invocationNum <= 1 ||
        (invocationNum > 0 && invocationNum <= state.lastInvocationNum) ||
        (lastUserInput !== '' && lastUserInput !== state.lastUserInput);

  state.lastInvocationNum = invocationNum;
  if (lastUserInput !== '') state.lastUserInput = lastUserInput;

  if (!isNewTurn) {
    saveState(convId, state);
    return {};
  }

  // If handoff files were updated since last check, reset counter
  if (currentMtime > state.lastKnownHandoffMtime) {
    state.lastKnownHandoffMtime = currentMtime;
    state.turnsSinceHandoff = 0;
    state.lastRemindedTurn = 0;
    saveState(convId, state);
    return {};
  }

  // If user is already invoking handoff on this turn, stay silent
  if (isHandoffCommand(lastUserInput)) {
    saveState(convId, state);
    return {};
  }

  state.turnsSinceHandoff += 1;

  const hasContextWork = currentMtime > 0 || hasGitChanges(workspace);
  const threshold = hasContextWork ? ACTIVE_TURN_THRESHOLD : IDLE_TURN_THRESHOLD;

  if (
    state.turnsSinceHandoff >= threshold &&
    state.turnsSinceHandoff - state.lastRemindedTurn >= threshold
  ) {
    state.lastRemindedTurn = state.turnsSinceHandoff;
    saveState(convId, state);
    const md = `💡 当前会话已推进 **${state.turnsSinceHandoff} 轮**且尚未更新交接文档，如有阶段性结论或准备切换任务，可按需发送 \`/handoff\` 更新。`;
    return makeUserMarkdownResponse(md);
  }

  saveState(convId, state);
  return {};
}

function main() {
  const handoffHome = getHandoffHome();
  const payload = readStdinJson();
  const event = payload.hookEventName || '';

  if (event === 'SessionStart') {
    outputJson(handleSessionStart(payload, handoffHome));
  } else if (event === 'PreInvocation') {
    outputJson(handlePreInvocation(payload, handoffHome));
  } else {
    outputJson({});
  }
}

try {
  main();
} catch {
  outputJson({});
}
