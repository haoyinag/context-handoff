# context-handoff

**English** | [简体中文](./README.zh-CN.md)

> **Vendor-neutral working memory for cross-session, cross-agent, and cross-member context handoff.**  
> A lightweight, zero-dependency skill for carrying decisions, constraints, and live working state across AI coding sessions, tools (Antigravity / Claude Code / Codex / Cursor), and teammates — powered by an out-of-tree two-layer Markdown protocol (`<HANDOFF_HOME>/<project>/HANDOFF.md` + `<topic>.md`, zero repo pollution) and optional zero-token lifecycle hooks.

> **Note**: [SKILL.md](./SKILL.md) and hook notification copy are currently authored in Chinese as the primary canonical source (LLMs across major coding agents understand and follow it directly regardless of prompt language).

---

## What Problem It Solves (and Non-Goals)

| Dimension | `README` / `CLAUDE.md` | Jira / Linear / Issues | Vendor Built-in Memory | **context-handoff** |
| :--- | :--- | :--- | :--- | :--- |
| **Role** | Long-lived project rules & architecture | Team backlog & ticket tracking | Single-vendor personal preferences | **Ephemeral WIP checkpoint & resume** |
| **Cross-Agent** | Static read | Requires API integration | No (vendor lock-in) | **Yes (plain Markdown, universal)** |
| **Core Content** | Stable conventions | Task assignments & status | Scattered chat history | **Decisions, guardrails, live state & next step** |
| **Lifecycle** | Committed long-term | Retained long-term | Grows indefinitely | **Archived & cleaned once merged; never pollutes main** |

---

## Key Features

- **Out-of-Tree Central Store (Zero Repo Pollution)**: Stores handoff files under `<HANDOFF_HOME>/<project-name>/` by default (`~/.handoff` cross-platform, overridable via `HANDOFF_HOME` env var such as `D:\work\.handoff` on Windows), keeping business repos completely clean unless explicitly asked to write in-repo.
- **Topic-Scoped (Not Chat-Scoped)**: Multiple sessions or agents working on the same feature/bug merge into the same `<type>-<slug>.md` file. Renaming chats or switching tools never breaks continuity.
- **Hot/Cold Layering Against Bloat**: `Persistent Consensus` accumulates incrementally (with automatic folding & promotion hints when oversized), `Current State` overwrites with the latest snapshot, and `Relay Log` keeps only the latest 3–5 entries. Each topic stays within ~1 screen (300–600 chars).
- **Progressive Loading & Interactive Confirmation**: Resuming reads only the thin `HANDOFF.md` index first and loads only the target topic on demand. Ambiguities (multiple topics, branch/staleness drift, archive prompts) prefer native interactive pickers (`ask_question` / `AskUserQuestion`) and gracefully fall back to numbered lists.
- **Security & Repo Hygiene Guardrails**: Strict redaction rules (no API keys, tokens, credentials, PII, internal IPs/domains, or sensitive stacks); never edits business code or runs `git commit/push` automatically; uses copy-paste blocks for PR/Issue/IM handoffs.
- **Optional Zero-Token Lifecycle Hook (Antigravity)**: [handoff-guard.js](./hooks/handoff-guard.js) reminds you of active/stale/branch-mismatched topics on `SessionStart`, and nudges you after 8 turns (12 turns for pure chat) without updating handoff on `PreInvocation` — using `systemMessage: ""` with **0 model tokens** consumed. Supports `HANDOFF_HOME` central store with legacy in-repo fallback.

---

## Repository Structure

```text
context-handoff/
├── SKILL.md                       # Canonical Skill definition (cross-agent plain Markdown)
├── examples/
│   └── sample-handoff.md          # Ready-to-read two-layer handoff example
├── hooks/
│   ├── hooks.json                 # Antigravity lifecycle hook config template
│   └── handoff-guard.js           # Zero-dependency Node.js guard script (Node >= 18)
├── scripts/
│   └── install-local.mjs          # Install / uninstall script for Antigravity (~/.gemini/config)
├── tests/
│   ├── handoff-guard.test.mjs     # node:test suite for lifecycle hooks
│   └── install-local.test.mjs     # node:test suite for installer & uninstaller
└── docs/
    ├── ARCHITECTURE.md            # Architecture & Mermaid flow diagrams
    └── ROADMAP.md                 # Evolution roadmap
```

---

## Installation

### 1. Antigravity (Skill + Optional Zero-Token Hook)

```bash
# Preview installation without writing files
npm run install:local:dry

# Install Skill + Hook into ~/.gemini/config/ (merges hooks.json safely, preserves other hooks & local enabled flag)
npm run install:local

# Install Skill only (skip hooks)
node scripts/install-local.mjs --no-hooks

# Uninstall Skill + handoff-guard hook (preserves all other hooks)
npm run uninstall:local
```

<details>
<summary>Advanced: Remote Proxy + Local Dev Dual-Track Mode</summary>

If your team hosts a remote MCP capability for production `/handoff` while you develop locally:

```bash
# Install /handoff (remote proxy) + /handoff-dev (local repo source)
OPENWORK_HANDOFF_CAPABILITY="<your-capability-id>" npm run install:dual
# Or pass via CLI flag:
node scripts/install-local.mjs --proxy --dev --capability "<your-capability-id>"

# Refresh only local /handoff-dev after editing SKILL.md
npm run install:dev
```

</details>

### 2. Claude Code / Cursor / Codex / Other Agents

Because `SKILL.md` is pure Markdown with zero runtime dependencies, copy it into your agent's skills/rules directory:

- **Claude Code**: Copy `SKILL.md` to `~/.claude/skills/handoff/SKILL.md` (or `.claude/skills/handoff/SKILL.md` in a repo).
- **Cursor**: Copy `SKILL.md` into `.cursor/rules/` (or reference it in your Cursor skills/rules folder).
- **Codex / Generic Agents**: Copy `SKILL.md` into `~/.agents/skills/handoff/SKILL.md` or load it directly into your skill registry.

---

## Daily Usage

- **List active topics (read-only)**: `/handoff ls` (or `/handoff list`)
- **Export / Update**: `/handoff` (smart default), `/handoff save`, or `/handoff new <topic>`
- **Resume**: `/handoff 接手` or `/handoff resume [topic]`
- **Archive**: `/handoff 归档 [topic]` or `/handoff archive [topic]`
- **Help**: `/handoff -h` (or `/handoff help`)

---

## Host Compatibility Matrix

| Host / Platform | Plain `SKILL.md` | Interactive Picker | Zero-Token Lifecycle Hook |
| :--- | :---: | :---: | :---: |
| **Antigravity** | Native | Auto (`ask_question`) | Native (`hooks.json`) |
| **Claude Code** | Native | Auto (`AskUserQuestion`) | Planned (Claude Hooks adapter) |
| **Codex / Cursor** | Native | Auto if supported, else numbered list | Not required; pure Skill works standalone |

---

## Testing

```bash
npm test
```

---

## Further Reading

- **Architecture & Mermaid Diagrams**: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Sample Handoff**: [examples/sample-handoff.md](./examples/sample-handoff.md)
- **Roadmap**: [docs/ROADMAP.md](./docs/ROADMAP.md)
- **License**: [MIT](./LICENSE)
