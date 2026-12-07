# context-handoff 迭代路线图（Roadmap）

> **当前阶段**：**v2.1 本地打磨期**（源码托管于独立仓库 `context-handoff`，通过 `npm run install:local` 同步至本机 Antigravity 全局配置进行真实项目验证）。

---

## 已完成里程碑

### v1.0：单文件交接原型（已演进）
- 实现单文件 `HANDOFF.md` 生成与读取，验证跨会话无损传递决策与约束的基础价值。
- 识别出瓶颈：同一项目多需求/多 Bug 并行时会互相覆盖。

### v2.0：双层多话题架构（已完成）
- 重构为 **`HANDOFF.md` 总索引 + `.handoff/<type>-<slug>.md` 单话题活文档**双层架构。
- 建立交出 / 接手 / 归档三模式闭环、冷热分层防膨胀规则与企业级脱敏/Git 防污染红线。
- 同步至 OpenWork 个人私有空间并优化多行清单式描述。

### v2.1：交互增强、零 Token 生命周期 Hook 与独立仓基线（当前版本）
- **跨 Agent 交互式确认**：在 4 类决策卡点优先调用宿主交互式选择工具（如 `ask_question` / `AskUserQuestion`），无工具自动降级编号列表。
- **防臃肿与企业边界补强**：新增超长话题（600–800 字）折叠与正式文档晋升提示、Monorepo 模块前缀约定、细化脱敏清单与 Non-goals 定位声明。
- **Antigravity 零 Token 巡检 Hook**：落地 `SessionStart`（活跃话题 + 分支漂移 + >14 天僵尸提醒）与 `PreInvocation`（8 轮/12 轮自适应提醒 + 冷却 + `mtime` 自动重置），覆盖 6 组 `node:test` 自动化测试。
- **独立仓库工程化**：迁入独立仓库 `context-handoff`，配齐 `scripts/install-local.mjs`、`examples/sample-handoff.md`、`docs/ARCHITECTURE.md` 与 MIT License。

---

## 后续演进计划

### v3.0：团队推广版（本地实测 1–2 周后启动）
- [ ] 基于真实项目（如 `work-track`）跨工具实测（Antigravity ↔ Codex ↔ Claude Code），微调模型遵循度薄弱的提示词细节。
- [ ] 将验证定稿的 `SKILL.md` 同步更新至 OpenWork 并按需开放给团队同事。
- [ ] 打包标准 **Antigravity Plugin**（捆绑 `SKILL.md` + `hooks/hooks.json` + `hooks/handoff-guard.js`），实现团队内一键安装与启停。

### v4.0：社区开源版（团队稳定验证后启动）
- [ ] 正式统一 Skill 标识名为 `context-handoff`（避免与多 Agent 控制权移交 `handoff` 概念撞车）。
- [ ] 提供英文主版 `SKILL.md`（或中英双语版）与多宿主配置示例（含 Claude Code Hooks 适配）。
- [ ] 公开 GitHub 仓库（支持 `npx skills add` 直装）；视社区需求补充轻量 `bin/cli.js` 并发布 npm（`npx context-handoff init` 一键跨工具安装）。
