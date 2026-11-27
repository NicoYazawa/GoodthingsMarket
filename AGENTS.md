# AGENTS.md

GoodthingsMarket 协作约定（AI/人类）。只保留当前有效信息；历史细节见 `docs/handoff/`，质量数据见 `docs/engineering/`。

## 项目现状

- pnpm + Turborepo monorepo；Node ≥22、pnpm 9.15。
- `apps/api`：NestJS 12 + Prisma 7 + PostgreSQL（本地 docker，端口 **5433**，测试库 `goodthings_test`）。
- `apps/web`：Vite 8 + React 19 + TS strict + Tailwind 4 + TanStack Query + react-i18next + recharts。
- `packages/shared`：Zod schema / DTO / 错误码 / zh-en 文案（前后端共享）。
- 已完成 M1–M6：浏览/购物车/订单、双支付（支付宝沙箱 + Stripe 测试）、管理后台+发货、AI 导购+搜索+数据看板。二期（优惠券/评价/退款售后/收藏/AI 多轮）未开始。

## 常用命令

```powershell
pnpm db:up                                # 启动 Postgres（本机已用 5433 容器）
pnpm --filter @gm/shared build            # 改 shared 后必须（web/api 测试依赖产物）
pnpm --filter @gm/web dev                 # 前端 http://localhost:5173
pnpm --filter @gm/api build               # 然后 node apps/api/dist/src/main.js（:3000）
pnpm test                                 # 全量测试（shared/api/web）
pnpm lint                                 # ESLint
pnpm test:coverage                        # 覆盖率（阈值强制）
pnpm mutation                             # Stryker 变异测试（shared 契约 + 订单状态机）
pnpm e2e:sim                              # 端到端业务仿真（真实测试库 + fake 支付渠道）
pnpm check:encoding                       # 编码守卫（CI 在 lint 前执行）
```

## 开发约定

- 测试不得访问真实网络：支付用 fake adapter / 本地测试签名；LLM 用 fake `LLM_CLIENT` 注入；测试库固定用 `TEST_DATABASE_URL`（5433），跑测试前确认 DB 已启动。
- 订单状态迁移只走 `OrderStateMachine`；GMV/订单类指标以 Order/Payment 表为准（事件表只记行为）。
- 管理端接口必须 `AuthenticationGuard + AdminGuard`；seed 管理员：`admin@goodthings.market / <见 .env 的 SEED_ADMIN_PASSWORD>`。
- AI 导购未配置 `LLM_BASE_URL/LLM_API_KEY` 时自动降级为关键词搜索（不报错）；支付/AI 环境变量见 `.env.example`。
- `prototype/` 不纳入版本控制；接口契约变更要同步 `packages/shared`。
- 提交前至少：`shared build` → `web tsc --noEmit` → `pnpm test` → `pnpm lint`；新增行为补测试。

## 编码（重要）

Windows 下禁止用 PowerShell `Get-Content/Set-Content` 读改写含中文的文件（曾因 ANSI 解码把中文/图标写成乱码）；一律用编辑工具或 .NET UTF-8（无 BOM）读写，改完跑 `pnpm check:encoding` 并检查 `git diff` 只含预期改动。
