# Handoff 成品示例（10 秒看懂外部集中双层结构）

默认落盘在 `<HANDOFF_HOME>/<项目目录名称>/`（全平台默认 `~/.handoff/my-app/`，Windows 可通过 `HANDOFF_HOME=D:\work\.handoff` 指向数据盘），天然不污染业务仓库。

## 1. 索引文件 `<HANDOFF_HOME>/my-app/HANDOFF.md`（极薄）

```markdown
# Project Handoff Index

> 工作区路径：D:\work\my-app
> 项目公共约束：所有外部接口必须走统一网关 `apiClient`，禁止在组件层直接 `fetch`；提交前必须通过 `pnpm test:unit`。

| Topic | 类型 | 状态 | 分支 | 更新时间 | 一句话现状 | 详情 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| feat-login | feat | active | `feat/login` | 2026-12-06 18:30 | 方案已定，前端表单完成，待接后端刷新 Token 接口 | `feat-login.md` |
| bug-pay-timeout | bug | active | `fix/pay-timeout` | 2026-12-05 14:20 | 已定位为重试幂等键缺失，待补单测后提 PR | `bug-pay-timeout.md` |
```

---

## 2. 单话题活文档 `<HANDOFF_HOME>/my-app/feat-login.md`（1 屏内，300–600 字）

```markdown
# feat-login：统一 SSO 登录与静默续期

> 更新时间：2026-12-06 18:30 | 交接类型：自用 | 分支：`feat/login`

## 持久共识（跨会话保留）
- **目标与验收**：接入公司 OIDC SSO 登录并实现无感 Token 刷新；通过登录/过期重试单测且不破坏现有本地调试模式。
- **已定决策**：采用 BFF HttpOnly Cookie 存 Refresh Token（前端不落地明文），避免 XSS 泄露；401 并发请求通过单飞队列合并刷新。
- **硬约束与避坑**：不得修改老版 `legacyAuth.ts`（仍有旧模块依赖）；已验证 axios interceptor 内直接重试会导致死循环，必须排除 `/auth/refresh` 路径。

## 当前现场（每次交出覆写）
- **进度与关键位置**：已完成 `src/auth/ssoClient.ts` 与登录页 UI；未完成 401 单飞刷新队列（`src/api/client.ts`）。
- **验证与环境状态**：[已验证] `pnpm test:unit src/auth` 12/12 通过；[未验证] 真实 OIDC 回调尚未联调（需本地配置 `ENV: OIDC_CLIENT_ID`）。
- **下一步与未决卡点**：实现 `src/api/client.ts` 的单飞刷新逻辑并补并发 401 单测；待确认刷新失败后的默认跳转路由（`/login` 还是保留原地址 `redirect`）。

## 接力记录（仅留最近 3–5 条）
- `12-05` | `Antigravity` | 对齐 BFF + HttpOnly Cookie 方案，排除前端存 Refresh Token
- `12-06` | `Codex` | 完成 `ssoClient.ts` 与 12 条登录单测
```
