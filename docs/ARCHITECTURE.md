# context-handoff 架构设计与完整流程图

本文档详细说明 `context-handoff` 的双层数据架构、三模式闭环流程、Antigravity 零 Token 生命周期 Hook 机制以及跨人/多端协同模型。

---

## 1. 外部集中双层目录与命名规范

`context-handoff` **按任务/话题（Topic）而非按会话（Chat）组织**，默认采用**外部集中存储（Out-of-Tree）**，彻底避免污染任何业务 Git 仓库（仅在用户明确指定时才写回项目根目录）：

```text
<HANDOFF_HOME>/                      # 优先读取环境变量 HANDOFF_HOME（如 D:\work\.handoff），全平台默认 ~/.handoff
└── <项目目录名称>/                   # 同名冲突时校验工作区路径并回退为 <项目目录名称>-<父目录名>
    ├── HANDOFF.md                   # 第一层：项目总索引（顶部记录工作区路径 + 活跃话题表）
    ├── feat-login.md                # 第二层：单话题活文档平铺（<type>-<slug>.md）
    ├── bug-pay-timeout.md           # 缺陷话题
    ├── billing-feat-invoice.md      # Monorepo 场景：<module>-<type>-<slug>.md
    └── archive/                     # 可选：仅当用户明确要求“归档并留档”时创建
        └── feat-old-task.md
```

### 冷热分层防臃肿结构（单话题 300–600 字）

| 区块 | 更新策略 | 目的 |
| :--- | :--- | :--- |
| **持久共识**（目标、已定决策、硬约束与避坑） | 增量累计；超 600–800 字原地折叠已固化进代码的早期细节，并提示晋升至 `README` / `docs/adr/` | 防止后续会话重复讨论或推翻已拍板方案 |
| **当前现场**（进度、验证状态、下一步与未决卡点） | 每次交出整块覆写最新快照；严格区分已验证事实与未验证假设 | 杜绝过时日志堆积，接手直奔下一步 |
| **接力记录** | 滚动窗口，仅保留最近 **3–5 条** | 一眼看清跨会话 / 跨 Agent / 跨人交接轨迹 |

---

## 2. 三模式闭环流程图（交出 / 接手 / 归档）

```mermaid
flowchart TD
    Start["用户触发 /handoff 或交接指令"] --> Mode{"判定模式"}

    Mode -- "交出 (Export/Update)" --> E1["读取根目录 HANDOFF.md"]
    E1 --> E2{"匹配已有活跃 Topic?"}
    E2 -- "是 (点名/分支/主题)" --> E3["原地合并更新 .handoff/<type>-<slug>.md"]
    E2 -- "否 (新任务)" --> E4["新建 .handoff/<type>-<slug>.md"]
    E2 -- "存在归属歧义" --> E5["优先调用宿主交互选择工具\n(无工具时退回编号列表)"]
    E5 --> E3
    E5 --> E4
    E3 --> E6["持久共识增量(超长折叠) / 当前现场覆写 / 接力留3-5条"]
    E4 --> E6
    E6 --> E7["刷新 HANDOFF.md 索引行 + 输出摘要\n(跨人/多端附带可直粘 Markdown 块)"]

    Mode -- "接手 (Resume)" --> R1["优先读 HANDOFF.md 索引\n(或直接读取用户粘贴内容)"]
    R1 --> R2{"活跃 Topic 数量?"}
    R2 -- "1个 或 已点名" --> R3["仅加载目标 .handoff/<topic>.md"]
    R2 -- "多个且未点名" --> R4["交互选择卡片展示索引供点选\n不加载无关话题"]
    R4 --> R3
    R3 --> R5["校验时效、Git 分支漂移与 >14 天僵尸话题"]
    R5 --> R6["3-5 行复述共识与卡点\n严禁一次性全量读码，仅按需读下一步最小文件集"]

    Mode -- "归档 (Archive)" --> A1["从 HANDOFF.md 活跃表移除该行"]
    A1 --> A2{"用户要求留档?"}
    A2 -- "否 (默认)" --> A3["删除 .handoff/<topic>.md"]
    A2 -- "是" --> A4["移至 .handoff/archive/"]
```

---

## 3. Antigravity 零 Token 生命周期 Hook 架构

对应文件：[hooks/hooks.json](../hooks/hooks.json) 与 [hooks/handoff-guard.js](../hooks/handoff-guard.js)。  
所有提示均通过 `systemMessage: ""` + `metadata.user_markdown` 内联渲染给用户，**不注入模型上下文、零额外 Token 消耗**，且按底层不可变的 `conversationId` 追踪状态（会话重命名零影响）。

```mermaid
sequenceDiagram
    autonumber
    participant UI as Antigravity UI
    participant Hook as handoff-guard.js (Node >= 18)
    participant Tmp as os.tmpdir() 会话状态
    participant WS as 工作区 (HANDOFF.md & Git)

    rect rgb(240, 248, 255)
        Note over UI,WS: 阶段 A：新开会话启动 (SessionStart)
        UI->>Hook: stdin JSON (conversationId, workspacePaths)
        Hook->>Tmp: 清理 >7 天过期状态并初始化会话基线 mtime
        Hook->>WS: 解析 HANDOFF.md 活跃表 + 检测当前 Git 分支
        alt 无 HANDOFF.md 或无活跃话题
            Hook-->>UI: 返回 {} (完全静默)
        else 存在活跃话题
            Hook-->>UI: 内联 user_markdown 卡片 (列活跃话题 / 分支不一致 / >14 天僵尸提示)
        end
    end

    rect rgb(245, 255, 245)
        Note over UI,WS: 阶段 B：每轮对话推进 (PreInvocation)
        UI->>Hook: stdin JSON (conversationId, invocationNum, lastUserInput)
        Hook->>Tmp: 读取会话状态并判定是否为用户新轮次 (屏蔽同轮工具循环)
        alt 检测到 HANDOFF.md 或 .handoff/ mtime 刷新
            Hook->>Tmp: 轮次计数归零并更新 lastKnownHandoffMtime
            Hook-->>UI: 返回 {}
        else 用户本轮未执行 /handoff
            Hook->>WS: 判断是否有 HANDOFF.md 或 Git 未提交改动
            Note over Hook: 有实质工作阈值 = 8 轮；纯讨论放宽至 12 轮；之后按相同间隔冷却复提
            alt 达到阈值且冷却期已过
                Hook->>Tmp: 记录 lastRemindedTurn
                Hook-->>UI: 内联 user_markdown 轻提示按需 /handoff 更新
            else 未达阈值或冷却中
                Hook-->>UI: 返回 {}
            end
        end
    end
```

---

## 4. 仓库卫生与多端 / 跨人协同模型

```mermaid
flowchart LR
    Local["单人本机多会话 / 多 Agent\n(Antigravity / Codex / Claude / Cursor)"] --> Central["统一写入 <HANDOFF_HOME>/<项目名>/\n(全平台默认 ~/.handoff，可用 HANDOFF_HOME 覆写)\n天然零污染业务仓库"]

    CrossPerson["跨同事移交 / QA 接手"] --> Paste["直接复制 300-600 字单话题 Markdown\n贴入 PR / Issue 评论或 IM"]
    Paste --> ResumePaste["接手方直接粘贴给任意 Agent\n即可无损恢复上下文"]

    MultiDevice["个人多设备协同\n(公司电脑 <-> 家里电脑)"] --> Paste
    SameBranch["两人共用同一特性分支接力"] --> TempGit["git add -f 暂存单话题文件\nPR 合入主干前删除清理"]
```

---

## 5. 工程兜底与边界处理

- **超时与静默降级**：Hook 脚本超时设为 5 秒，任何文件读写、JSON 解析或 Git 子进程异常均被捕获并返回 `{}`，确保绝不阻塞正常对话。
- **空仓库与特殊路径兼容**：支持非 Git 目录、0 commit 空仓库（`git rev-parse` 失败自动回退 `git symbolic-ref --short HEAD`）、中文路径、以及用户手改后缺少末尾 `|` 或使用 `YYYY/MM/DD` 日期格式的表格行。
- **跨 Agent 工具自适应**：`SKILL.md` 采用能力导向描述（而非硬编码单一工具名），在 Antigravity / Claude Code 等具备交互提问工具的宿主中自动弹出可点击卡片，在纯 CLI / 无交互工具宿主中平滑降级为文本编号列表。
