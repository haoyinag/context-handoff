# context-handoff

[English](./README.md) | **简体中文**

> **Vendor-neutral working memory for cross-session, cross-agent, and cross-member context handoff.**  
> 跨会话、跨 Agent（Antigravity / Claude Code / Codex / Cursor）与跨成员的轻量项目上下文交接技能，采用 **「外部集中存储 `<HANDOFF_HOME>/<项目名>/` 下的 `HANDOFF.md` 总索引 + `<topic>.md` 分话题活文档」** 双层架构（零仓库污染），并可选叠加零 Token 消耗的 Antigravity 生命周期巡检 Hook。

---

## 它解决什么问题（以及它不是什么）

| 维度 | `README` / `CLAUDE.md` | Jira / Linear / 飞书项目 | 单厂商内置 Memory | **context-handoff** |
| :--- | :--- | :--- | :--- | :--- |
| **定位** | 长期静态项目规范与架构 | 团队任务排期与流转 | 绑定单一 Agent 的个人偏好 | **临时工作态（WIP）断点续传** |
| **跨 Agent 互通** | 静态可读 | 需接入 API | 否（厂商隔离） | **是（纯 Markdown，全工具通用）** |
| **核心内容** | 长期不变的规则 | 需求单与状态 | 零散历史记忆 | **已定决策、避坑边界、当前现场与下一步** |
| **生命周期** | 长期提交主干 | 长期留存 | 持续累积 | **任务结束即归档清理，不污染主干** |

---

## 核心特性

- **外部集中存储、零仓库污染**：默认将交接文件统一落在 `<HANDOFF_HOME>/<项目目录名称>/`（全平台默认 `~/.handoff`，可通过环境变量 `HANDOFF_HOME` 覆写，例如 Windows 数据盘 `D:\work\.handoff`），彻底免去 `.git/info/exclude` 配置；仅在用户明确要求时写入项目根目录。
- **按 Topic（而非按 Chat）隔离**：同一需求/Bug 横跨多天、多会话、多 Agent 时，原地合并更新同一个 `<type>-<slug>.md`，与会话标题彻底解耦（随时 rename 会话零影响）。
- **冷热分层防膨胀**：`持久共识` 增量累计（超长自动折叠并提示晋升至正式文档）、`当前现场` 覆写最新、`接力记录` 仅留最近 3–5 条，单话题严控在 1 屏（300–600 字）。
- **渐进加载与交互确认**：接手时先读极薄 `HANDOFF.md` 索引，按需仅加载目标话题；遇到多话题/漂移/归档决策时，优先调用宿主交互式点击选择工具（如 `ask_question` / `AskUserQuestion`），无工具环境自动降级为编号列表。
- **企业级安全与多端流转**：严格脱敏红线（密钥、凭据、PII、未公开客户名、内网 IP/域名、商业报价与敏感堆栈）；不自动修改业务代码、不执行 Git 提交；跨人/多端通过 PR / Issue / IM 直接粘贴单话题块流转。
- **可选零 Token 生命周期 Hook（Antigravity）**：通过 [handoff-guard.js](./hooks/handoff-guard.js) 在新开 Chat 时自动提醒活跃话题/分支漂移/超 14 天僵尸话题，并在单会话推进 8 轮（纯讨论 12 轮）未更新交接时给出内联轻提醒（`systemMessage: ""`，零模型 Token 消耗）。支持 `HANDOFF_HOME` 外部集中目录并兼容项目内旧文件。

---

## 仓库目录结构

```text
context-handoff/
├── SKILL.md                       # 核心 Skill 定义（跨 Agent 通用纯 Markdown）
├── examples/
│   └── sample-handoff.md          # 10 秒看懂双层结构的成品示例
├── hooks/
│   ├── hooks.json                 # Antigravity 生命周期 Hook 配置模板
│   └── handoff-guard.js           # 零依赖 Node.js 巡检脚本（Node >= 18）
├── scripts/
│   └── install-local.mjs          # 一键安装 / 卸载到 ~/.gemini/config/（保留其他已有 Hook）
├── tests/
│   ├── handoff-guard.test.mjs     # 生命周期 Hook 自动化测试（node:test）
│   └── install-local.test.mjs     # 安装与卸载脚本自动化测试（node:test）
└── docs/
    ├── ARCHITECTURE.md            # 完整架构设计与 Mermaid 流程图谱
    └── ROADMAP.md                 # 版本演进路线图（本地 -> 团队 -> 社区开源）
```

---

## 安装方式

### 1. Antigravity（Skill + 可选零 Token Hook）

```bash
# 预演安装路径（不写入文件）
npm run install:local:dry

# 同步到 ~/.gemini/config/（自动合并 hooks.json，保留其他已有 Hook 与本地 enabled 开关）
npm run install:local

# 如只需安装纯 Skill（不装 Hook）
node scripts/install-local.mjs --no-hooks

# 卸载 Skill 与 handoff-guard Hook（不影响其他已有 Hook）
npm run uninstall:local
```

<details>
<summary>进阶：远端薄壳代理 + 本地源码调试双轨模式</summary>

若团队通过远端 MCP 托管生产版 `/handoff`，同时希望本地修改源码调试 `/handoff-dev`：

```bash
# 安装 /handoff（远端薄壳）+ /handoff-dev（本地源码）
OPENWORK_HANDOFF_CAPABILITY="<your-capability-id>" npm run install:dual
# 或通过 CLI 参数传入：
node scripts/install-local.mjs --proxy --dev --capability "<your-capability-id>"

# 后续修改仓库 SKILL.md 后，仅刷新本地调试版：
npm run install:dev
```

</details>

### 2. Claude Code / Cursor / Codex / 其他 Agent

`SKILL.md` 为零依赖纯 Markdown，直接复制到对应宿主的 Skills / Rules 目录即可：

- **Claude Code**：复制 `SKILL.md` 至 `~/.claude/skills/handoff/SKILL.md`（或项目内 `.claude/skills/handoff/SKILL.md`）。
- **Cursor**：复制 `SKILL.md` 至 `.cursor/rules/` 或你的 Cursor 规则目录。
- **Codex / 通用 Agent**：复制 `SKILL.md` 至 `~/.agents/skills/handoff/SKILL.md` 或导入对应技能目录。

---

## 日常触发口令

- **只读查看活跃列表**：`/handoff ls`（或 `/handoff list`）
- **交出 / 更新**：`/handoff`（智能默认）、`/handoff save` 或 `/handoff new <topic>`
- **接手恢复**：`/handoff 接手` 或 `/handoff resume [topic]`
- **收尾归档**：`/handoff 归档 [topic]` 或 `/handoff archive [topic]`
- **速查帮助**：`/handoff -h`（或 `/handoff help`）

---

## 宿主兼容性矩阵

| 宿主 / 平台 | 纯 `SKILL.md` | 交互式点击选择 | 零 Token 生命周期 Hook |
| :--- | :---: | :---: | :---: |
| **Antigravity** | 原生支持 | 自动调用 `ask_question` | 原生支持（`hooks.json`） |
| **Claude Code** | 原生支持 | 自动调用 `AskUserQuestion` | 需适配 Claude Hooks 格式（规划中） |
| **Codex / Cursor** | 原生支持 | 宿主支持时自动匹配，否则降级编号列表 | 不依赖 Hook，纯 Skill 完整可用 |

---

## 运行自动化测试

```bash
npm test
```

---

## 延伸阅读

- **架构与完整 Mermaid 流程图**：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **成品样例（10 秒看懂）**：[examples/sample-handoff.md](./examples/sample-handoff.md)
- **迭代路线图**：[docs/ROADMAP.md](./docs/ROADMAP.md)
- **开源协议**：[MIT](./LICENSE)
