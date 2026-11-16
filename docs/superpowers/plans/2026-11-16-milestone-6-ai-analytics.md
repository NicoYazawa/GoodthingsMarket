# Milestone 6 (AI + Analytics): AI 导购 + 搜索完善 + 数据分析看板 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付 M6 三块：①AI 导购（登录用户自然语言 → LLM function calling → `searchProducts` 工具 → 结构化推荐卡片；LLM 不可用/未配置自动降级为关键词搜索并明示）；②搜索完善（pg_trgm 相似度排序、无结果/低结果可观测）；③数据分析看板 `/admin/analytics`（六区块：KPI/销售趋势/搜索与 AI/商品/漏斗/用户，recharts）+ 统一 `trackEvent()` 埋点（含 `AnalyticsEvent` 表与采集 API）。

**Architecture:** 新增 `assistant` 模块（`LlmClient` 接口 + OpenAI 兼容 HTTP client + 规则降级 + 内存限流；工具仅 `searchProducts`，不暴露其它能力）；新增 `analytics` 模块（`AnalyticsEvent` 落库 + 管理端聚合 `GET /api/admin/analytics?days=7|30`，纯 Prisma 聚合，订单/金额以 Order 表为权威）；前端 `lib/track.ts` 统一打点（登录用户走鉴权端点、游客走公开端点），AI 页面 `/assistant`（需登录），后台 `/admin/analytics` 用 recharts 组件化渲染。**M6 不引入 LLM SDK**（`fetch` 调 OpenAI 兼容 `/chat/completions`），测试永不请求真实 LLM。

**Tech Stack:** NestJS 12 / Prisma 7（新增 `AnalyticsEvent` 迁移）/ React 19 + Router 8 + TanStack Query 5 / recharts（唯一新增依赖）/ Vitest + RTL + supertest。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§4 AnalyticsEvent、§8 AI 导购、§9 看板、§11 页面结构、§13 质量）。前置：M1–M5 已合并 master（`e89afa5`）。

## Global Constraints

- **不新增后端依赖**；前端仅新增 `recharts`（spec 指定图表库）。LLM 通过 OpenAI 兼容 HTTP 接口（`LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`，默认模型 `deepseek-chat`），无 key 时 **AI 功能降级而非报错**。
- **数据库唯一变更**：新增 `AnalyticsEvent`（id、type、source、query、productId?、userId?、metadata JSON、createdAt）+ 索引（type/createdAt、productId、userId）；一次 migration `m6_analytics_events`。金额/订单指标**只从 Order/Payment 聚合**，事件表只记行为。
- **安全**：AI 工具只暴露 `searchProducts`（关键词/价格区间/分类，只读商品）；消息长度 ≤500；每用户每分钟限 10 次（内存滑动窗口）→ 429 `ASSISTANT_RATE_LIMITED`；输出强制结构化 JSON（解析失败→降级）；LLM 超时 8s。
- **事件采集**：`POST /api/events/track`（登录，带 userId）与 `POST /api/events/track-public`（`@Public`，userId=null）双端点，校验 `type/source` 枚举；服务端忽略请求里的 userId（防伪造），按事件类型接受字段白名单；前端 `trackEvent()` fire-and-forget（失败静默，不阻塞 UI）。
- **看板**：`GET /api/admin/analytics?days=7|30`（ADMIN），一次返回六区块（KPI、趋势、搜索/AI、商品、漏斗、用户），全部真实聚合，空数据返回零值而非 500；低库存阈值 env `LOW_STOCK_THRESHOLD`（默认 10）。
- **搜索**：保留 ILIKE 匹配，额外按 `similarity(name, q)` 排序（pg_trgm 索引已存在）；无结果/低结果由前端打点 `metadata.resultCount`，供看板「需求缺口」。
- **前端**：`/assistant` 与 `/admin/analytics` 均需登录/ADMIN；AI 降级时展示明确提示「AI 暂不可用，以下为普通搜索结果」；图表组件拆分为 `KpiCard/TrendChart/FunnelChart/...`；测试 mock fetch，不触真实 LLM/网络；recharts 在 jsdom 中需 `ResizeObserver` mock（测试 setup）。
- **测试基线**：当前 204 例（shared 11 / api 107 / web 86）。每任务先写失败测试；分支 `feature/m6-ai-analytics`（基于 master `e89afa5`）；四绿回归后合并。
- 提交规范：`feat(shared):`/`feat(api):`/`feat(web):`/`fix(...)`/`docs:`。

### File Structure

```
packages/shared/src/schemas/analytics.ts      # event/track schema + AnalyticsDashboard 类型      (T1)
packages/shared/src/schemas/assistant.ts      # chat req/res + AssistantProductCard              (T1)
packages/shared/src/schemas/assistant.spec.ts # schema 测试                                       (T1)
packages/shared/src/errors.ts                 # + ASSISTANT_RATE_LIMITED / ASSISTANT_FAILED     (T1)
packages/shared/locales/{zh-CN,en-US}.ts      # + analytics/AI 文案键                            (T1)

apps/api/prisma/schema.prisma                 # AnalyticsEvent + 索引                             (T2)
apps/api/prisma/migrations/<ts>_m6_analytics_events/                                            (T2)
apps/api/src/events/{events.module,events.controller,events.service}.ts                          (T2)
apps/api/src/assistant/{assistant.module,assistant.controller,assistant.service,llm.client,rate-limit}.ts (T4)
apps/api/src/analytics/{analytics.module,analytics.controller,analytics.service}.ts              (T3)
apps/api/src/catalog/product.repository.ts    # 搜索相似度排序 + searchProducts 工具查询        (T5/T4)
apps/api/src/app.module.ts                    # + Events/Assistant/Analytics 模块                (T2/T3/T4)

apps/web/src/lib/track.ts                     # trackEvent()                                     (T6)
apps/web/src/api/{assistant,analytics}.ts     # hooks                                            (T7/T8)
apps/web/src/features/assistant/AssistantPage.tsx                                               (T7)
apps/web/src/features/admin/AdminAnalyticsPage.tsx + components/analytics/*                     (T8)
apps/web/src/features/plp/PlpPage.tsx         # 搜索打点 + AI 导购入口 + 相似度结果               (T6)
apps/web/src/features/pdp/PdpPage.tsx         # PRODUCT_VIEW / ADD_TO_CART 打点                  (T6)
apps/web/src/router.tsx / AdminLayout.tsx     # /assistant、/admin/analytics 导航                 (T7/T8)
apps/web/src/i18n/{zh-CN,en-US}.ts            # assistant/analytics 文案                          (T1/T7/T8)
apps/web/test/{assistant-page,track,admin-analytics}.spec.tsx                                   (T6–T8)
```

**Produces（后续复用）：** `AnalyticsEvent` + 采集 API + `GET /api/admin/analytics`；`LlmClient` 接口（可换供应商）与 `searchProducts` 工具查询；前端 `trackEvent()` 与 analytics 图表组件。

---

### Task 1: shared — 事件/看板/AI 契约 + 错误码 + 文案

**Files:** Create `packages/shared/src/schemas/analytics.ts`, `assistant.ts`, `assistant.spec.ts`（或 analytics.spec）；Modify `errors.ts`、`locales/*.ts`、`index.ts`。

**Interfaces:**
- `ANALYTICS_EVENT_TYPES = ['SEARCH','AI_QUERY','PRODUCT_CLICK','PRODUCT_VIEW','ADD_TO_CART'] as const`；`ANALYTICS_EVENT_SOURCES = ['STANDARD','AI_ASSISTANT','DIRECT'] as const`
- `trackEventSchema`：`type`、`source`、`query?`(≤200)、`productId?`、`metadata?: Record<string, unknown>`（服务端裁剪）
- `assistantChatSchema`：`message: z.string().trim().min(1).max(500)`，`locale: z.enum(['zh','en']).optional()`
- `AssistantProductCard { productId; name; price: number; imageUrl: string | null; reason: string; link: string }`
- `AssistantChatResult { reply: string; products: AssistantProductCard[]; fallback: boolean; query: string | null }`
- `AnalyticsDashboard`（六区块：`kpis`、`trend: {date,gmv,orders}[]`、`categorySales: {name,value}[]`、`paymentChannels: {channel,count,amount}[]`、`search: {standardCount,aiCount,standardClicks,aiClicks,topQueries:{query,count}[]; aiTopProducts; zeroResultQueries}`、`products: {topSold; topViewed; lowStock; zeroSalesCount}`、`funnel: {stage,count}[]`、`users: {registrations:{date,count}[]; newVsReturning:{new,returning}; repeatRate; avgOrdersPerUser}`）
- 错误码 `ASSISTANT_RATE_LIMITED`、`ASSISTANT_FAILED`（zh/en 文案）

---

### Task 2: AnalyticsEvent 模型 + 事件采集 API

**Files:** Modify `prisma/schema.prisma`（新增 model）、migration；Create `apps/api/src/events/*`；`app.module.ts`；Create `apps/api/test/events.e2e-spec.ts`。

**Schema:**

```prisma
model AnalyticsEvent {
  id        String   @id @default(cuid())
  type      String
  source    String
  query     String?
  productId String?
  userId    String?
  metadata  Json?
  createdAt DateTime @default(now())

  @@index([type, createdAt])
  @@index([productId])
  @@index([userId])
}
```

**Endpoints:**
- `POST /api/events/track`（登录，`@UseGuards(AuthenticationGuard)`，userId 取当前用户）
- `POST /api/events/track-public`（`@Public`，userId=null）
- 均 201 `{ id }`；字段白名单（SEARCH 需 query、PRODUCT_* 需 productId；不合法 400）；超过 8KB 请求体由 Nest 默认限制。

**Tests:** 登录打点落库带 userId；公开打点 userId null；非法 type 400；PRODUCT_VIEW 缺 productId 400；userId 伪造字段被忽略。

---

### Task 3: 管理端看板聚合 API

**Files:** Create `apps/api/src/analytics/*`；`app.module.ts`；Create `apps/api/test/analytics.e2e-spec.ts`。

**Endpoint:** `GET /api/admin/analytics?days=7|30`（ADMIN）→ `AnalyticsDashboard`（一次返回六区块）。空数据返回 0/空数组；非法 days 400。

聚合要点（全部 Prisma，必要时 `$queryRaw` 做日期聚合）：
- kpis：今日 GMV/订单数（PAID+SHIPPED+COMPLETED 的 `paidAt` 今日）、支付转化率（今日 PAID 订单数 / 今日创建订单数）、注册用户总数、AI_QUERY 次数；各值附昨日同口径 `*Yesterday`（前端算箭头）。
- trend：按天 GMV/订单量（range 内）。
- categorySales：OrderItem 快照无分类 → 用 productId join Product.categoryId，按分类名映射（SQL group by）。
- paymentChannels：Payment SUCCESS 按 provider 聚合（笔数/金额）。
- search：事件表 type/source 聚合；`topQueries`（SEARCH query groupBy desc）；`aiTopProducts`（PRODUCT_CLICK source=AI_ASSISTANT productId groupBy）；`zeroResultQueries`（SEARCH metadata.resultCount=0 → Prisma JSON filter 或读事件内存过滤，数据量小）。
- products：topSold（OrderItem groupBy productId sum quantity/amount）、topViewed（PRODUCT_VIEW events groupBy productId）、lowStock（ProductSku stock < env LOW_STOCK_THRESHOLD，含商品名）、zeroSalesCount（ON_SALE 商品无 OrderItem）。
- funnel：PRODUCT_VIEW 去重产品用户数/事件数 → ADD_TO_CART → 订单创建数 → PAID 数（阶段计数）；支持 `source` 过滤参数（STANDARD/AI_ASSISTANT，对事件阶段生效）。
- users：注册趋势（User createdAt groupBy day）、新老客下单占比（当日首单是否历史首单）、复购率（下单≥2 用户/下单用户）、平均下单频次。

**Tests:** seed 两用户/多订单/事件（不同日期）→ 断言 KPI 数值、trend 点数、paymentChannels、funnel 递减、topQueries；CUSTOMER 403；days=0 400。

---

### Task 4: AI 导购后端（LLM function calling + 降级 + 限流）

**Files:** Create `apps/api/src/assistant/*`；Modify `product.repository.ts`（`searchForAssistant`）、`app.module.ts`；Create `apps/api/test/assistant.e2e-spec.ts`。

**Interfaces:**
- `LlmClient` token `LLM_CLIENT`：`complete(messages, tools): Promise<LlmCompletionResult>`；生产 `OpenAiCompatibleClient`（fetch `${LLM_BASE_URL}/chat/completions`，8s AbortController；无 key/无 base 时直接抛 `Unavailable`）。
- `AssistantService.chat(userId, input)`：
  1. 限流（内存 Map<userId, timestamps>，10 次/60s）→ 429。
  2. 调 LLM（system prompt + 工具 `searchProducts` schema）。
  3. 若返回 tool_calls → 执行 `searchProducts(keywords, minPrice?, maxPrice?, categoryId?)`（仅 ON_SALE，limit 8）→ 二次调用 LLM 产出 JSON `{reply, recommendations:[{productId,reason}]}`（`response_format` json_object）；解析后 join 商品数据成卡片；写 `AI_QUERY` 事件（metadata.resultCount）。
  4. LLM 抛错/超时/JSON 解析失败/未配置 → **降级**：`fallbackQuery` 规则解析（剥离「以内/元/预算/适合/通勤」等词 + 价格正则）→ 同工具搜索 → 卡片 reason 用通用文案，`fallback: true`，reply 提示 AI 暂不可用；仍写 AI_QUERY 事件。
- `AssistantController`：`POST /api/assistant/chat`（auth），body `assistantChatSchema`。
- 测试通过 `overrideProvider(LLM_CLIENT)` 注入 fake client：
  - tool-call 路径：fake 第一次返回 tool_calls（keywords=蓝牙耳机,maxPrice=200），第二次返回 JSON 推荐 → 响应含 products/reason、fallback=false、DB 有 AI_QUERY 事件；
  - 降级：fake 抛错 → fallback=true、products 来自关键词搜索（先 seed 商品「蓝牙耳机」）、reply 含「AI 暂不可用」、事件仍记录；
  - 未登录 401；消息超长 400；连续 11 次 → 最后一次 429（fake 正常返回，便于隔离限流；测试内 `vi.useFakeTimers` 或重置服务单例？直接串行 11 次请求断言 429）。

---

### Task 5: 搜索完善（相似度排序 + 结果计数）

**Files:** Modify `product.repository.ts`（LIKE 查询 ORDER BY `similarity(...)` desc）、`apps/api/test/products.e2e-spec.ts`（追加排序/模糊命中）。

- `buildWhere` 已含 ILIKE；`list` 的 `orderBy` 在 `q.search` 时改为 `similarity 降序, createdAt desc`（`Prisma.sql`）；保留价格排序优先。
- 测试：seed「云感四件套」「云感枕套」+ 搜索「云感」→ 两结果且名称更接近者（trgm 相似度）优先（断言顺序）；搜索不存在的词 → total 0。

---

### Task 6: 前端 trackEvent + 搜索/AI 入口 + 商品行为打点

**Files:** Create `apps/web/src/lib/track.ts`、`apps/web/test/track.spec.ts`；Modify `PlpPage.tsx`、`PdpPage.tsx`、`CartPage`/PDP 加购、`Header`?（PLP 搜索框旁 AI 入口）、i18n。

- `trackEvent(input: TrackEventInput)`：读取 auth 状态（通过 `useAuth` 不适用——lib 不能 hook：使用模块级 token 提供者？简化：`trackEvent` 接受 `userId` 是否登录由 `apiFetch` 逻辑决定：若内存 access token 存在则带 Authorization → 调 `/events/track`；否则调 `/events/track-public`。`client.ts` 暴露 `hasAccessToken()`/`getAccessToken()`）。
- 打点位置：PLP 搜索提交（SEARCH, metadata.resultCount 由列表 total 提供——先发后补？在查询成功后发）、PLP 商品卡点击（PRODUCT_CLICK/STANDARD）、PDP 浏览（PRODUCT_VIEW）、加购成功（ADD_TO_CART）、AI 推荐卡点击（PRODUCT_CLICK/AI_ASSISTANT）。
- PLP 搜索框旁「AI 导购」按钮 → `/assistant`。
- 测试：track 工具按登录态选端点、失败静默；PLP 搜索触发事件（mock fetch 断言 URL/body）。

---

### Task 7: AI 导购页面

**Files:** Create `features/assistant/AssistantPage.tsx`、`api/assistant.ts`、`test/assistant-page.spec.tsx`；Modify router（`/assistant` 受保护）、PLP 入口、i18n `assistant` 段。

- UI：消息列表（用户气泡 + 助手回复 + 商品卡：图/名/价/理由/点击直达 PDP），输入框 + 发送（loading 禁用、Enter 发送）、降级提示（`fallback` 时黄色提示「AI 暂不可用，以下为普通搜索结果」）、错误 toast（429 限流文案）、空态说明。
- `useAssistantChat()` mutation；成功后把用户消息与 `AssistantChatResult` 追加到本地列表；AI 卡点击打 PRODUCT_CLICK。
- 测试：发送 → POST `/api/assistant/chat` body message；渲染 products（名称/理由）；fallback=true 显示提示；429 → 共享词典 toast。

---

### Task 8: 数据分析看板（recharts + 六区块）

**Files:** `pnpm --filter @gm/web add recharts`；Create `api/analytics.ts`、`features/admin/AdminAnalyticsPage.tsx`、`components/analytics/{KpiCard,TrendChart,FunnelChart,BarMini,DonutMini}.tsx`、`test/admin-analytics.spec.tsx`；Modify router（`/admin/analytics`）、AdminLayout（看板导航启用）、i18n `analytics` 段；测试 setup 加 `ResizeObserver` mock。

- 页面：range 切换（7/30 天，URL `?days=`）；KPI 卡片（值 + 昨日环比箭头）；销售趋势（GMV/订单双轴 LineChart + AOV）、分类环形、支付渠道柱状；搜索/AI 对比卡 + Top 搜索词表 + AI 点击 Top + 无结果 query；商品（热销 Top10 切换销量/销售额、浏览 Top、低库存表、零动销数）；漏斗（四阶段 FunnelChart + 转化率）；用户（注册趋势线、新老客占比、复购率、平均频次）。
- 空数据展示「暂无数据」；ADMIN 守卫沿用。
- 测试：mock `GET /api/admin/analytics?days=7` → 渲染 KPI 数值、区块标题、漏斗阶段、低库存行；切换 30 天 → 请求 days=30；recharts 渲染降级（mock ResizeObserver，断言文本而非 SVG 路径）。

---

### Task 9: README + env + 全量回归

- `.env.example`：`LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`/`LOW_STOCK_THRESHOLD`。
- README：AI 导购配置（OpenAI 兼容，无 key 自动降级）、看板说明、事件采集 API 表、搜索相似度说明；里程碑进度更新（M6 完成）。
- 全量回归：shared build、web tsc、`pnpm test`、`pnpm lint`、`pnpm build`；随后独立只读评审（API + Web 各一）、修复、交接文档、合并。

---

## Self-Review 记录

- **Spec 覆盖**：§8 AI 导购（登录入口、OpenAI 兼容 env、function calling 单轮、强制 JSON、降级、限流、工具白名单、AI_QUERY 事件）✓；§9 六区块与组件化、recharts、事件采集、订单/金额以 Order 为权威、性能用 groupBy ✓；§4 AnalyticsEvent 模型字段 ✓；搜索完善（trgm 相似度排序）✓；§13 测试/降级 ✓。
- **占位符**：无 TBD；空数据/无 LLM key 都有明确降级与测试。
- **类型一致性**：`AssistantChatResult`/`AnalyticsDashboard` 由 T1 定义，T4/T3 逐字段返回、T7/T8 消费；`trackEventSchema` T1 定义、T2 服务端、T6 前端；`AnalyticsEvent` 枚举常量两端共用。
- **风险**：recharts 在 jsdom 的 `ResizeObserver`（T8 setup mock）；Prisma JSON 过滤 zeroResultQueries（数据量小，读事件内存过滤，避免 JSON path 复杂度）；AI 限流为内存实现（单实例，够用）；LLM 测试全部 fake（永不真实网络）。
- **已知取舍**：不做推荐算法（spec 明确不引入）；不做每日聚合表 `DailyStats`（万级事件实时聚合够用，预留迁移路径）；AI 对话单轮（spec §8 单轮）；看板不导出/不告警（YAGNI）。
