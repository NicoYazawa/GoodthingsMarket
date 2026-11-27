# 交接文档 — GoodthingsMarket M6：AI 导购 + 搜索完善 + 数据分析看板（已完成）

**更新时间**：2026-11-16
**当前分支**：`feature/m6-ai-analytics`（基于 `master` @ `a439c94`，领先 9 个提交）
**实现计划**：`docs/superpowers/plans/2026-11-16-milestone-6-ai-analytics.md`（9 个任务）
**SDD 台账**：`.superpowers/sdd/2026-11-16-milestone-6-ai-analytics/progress.md`
**前置**：M1–M5 已合并 master（M5 收尾 `e89afa5`；见 `docs/handoff/2026-11-16-m5-admin.md`）。

---

## 1. 一句话摘要

M6 完成：AI 导购（登录用户自然语言 → LLM function calling 调 `searchProducts` → 结构化推荐卡片，LLM 未配置/失败自动降级为关键词搜索并明示）、搜索完善（pg_trgm 相似度排序 + 结果数埋点）、数据分析看板 `/admin/analytics`（六区块：KPI/销售趋势/分类与渠道/搜索 vs AI/商品/转化漏斗/用户，recharts），以及统一 `trackEvent()` 埋点（`AnalyticsEvent` 落库 + 鉴权/公开双端点）。全仓 226 例测试、lint/build/tsc 全绿。

---

## 2. 仓库状态快照

```
分支:   feature/m6-ai-analytics
相对 master: 0 behind / 9 ahead（+ 本文档提交）
工作区: ?? prototype/   ← 用户原型，明确不纳入版本控制
```

| 提交 | 说明 | 归属 |
|---|---|---|
| `3f8fcde` | feat(shared): analytics events assistant contracts and error codes | Task 1 |
| `0efa97b` | feat(api): analytics event tracking endpoints | Task 2 |
| `c5c0e95` | feat(api): admin analytics dashboard aggregation | Task 3 |
| `fe1ebfc` | feat(api): ai assistant with llm tool calling fallback and rate limit | Task 4 |
| `f6841b9` | feat(api): trgm search ranking and search tool | Task 5 |
| `d29dea7` | feat(web): analytics tracking instrumentation and ai entry | Task 6 |
| `ec82ba2` | feat(web): ai assistant page with fallback and product cards | Task 7 |
| `c0f89a1` | feat(web): analytics dashboard with recharts | Task 8 |
| `53f48bc` | docs: ai guide and analytics configuration | Task 9 |
| `fc6b13b` | fix(api): restore kpi user count in analytics | Task 9 修复 |
| d65951 | fix: address m6 review findings across analytics assistant and web | R1 修复 |
| （本提交） | docs: m6 handoff and review records | 文档 |

---

## 3. 测试基线（本会话实测）

```powershell
pnpm --filter @gm/shared build            # exit 0
pnpm --filter @gm/web exec tsc --noEmit   # exit 0
pnpm test                                 # exit 0：shared 5 files/14 tests，api 25 files/121 tests，web 26 files/97 tests（共 232 例）
pnpm lint                                 # exit 0
pnpm build                                # exit 0
```

M6 新增测试：events e2e 4、analytics e2e 2、assistant e2e 4、search-ranking e2e 2、shared schema 3、track 3、assistant-page 2、admin-analytics 2。

---

## 4. 已完成工作明细

### 后端
- **事件采集**：`POST /api/events/track`（鉴权，userId 从 token）与 `/api/events/track-public`（游客，userId=null）；语义校验（SEARCH/AI_QUERY 需 query；PRODUCT_* / ADD_TO_CART 需 productId）；body 中 userId 忽略。
- **看板聚合**：`GET /api/admin/analytics?days=7|30`（ADMIN，单端点返回六区块）：KPI（今日 GMV/订单/转化率/用户数/AI 调用 + 昨日同口径）、销售趋势（按天 GMV/订单/AOV，补零）、分类销售额、支付渠道、搜索 vs AI（次数/点击/Top 查询/AI 点击 Top/无结果 query）、商品（热销/浏览/低库存/零动销）、漏斗（浏览→加购→下单一→支付）、用户（注册趋势/新老客/复购率/平均频次）。金额/订单仅从 Order/Payment 聚合。
- **AI 导购**：`POST /api/assistant/chat`（登录）。`LlmClient` 接口 + OpenAI 兼容 HTTP 客户端（`fetch`，8s 超时，不引 SDK）；工具仅 `searchProducts`（只读、关键词/价格/分类、有库存、最多 8 个）；LLM 先 tool call 再强制 JSON 推荐；输出校验 productId 必须在工具结果内；未配置/超时/坏 JSON/空结果 → 降级关键词搜索（正则剥价格与口语词）并 `fallback:true`；成功/降级都记 `AI_QUERY` 事件；每用户 10 次/分钟（429 `ASSISTANT_RATE_LIMITED`）；消息 ≤500。
- **搜索完善**：有 search 时按 `GREATEST(similarity(zh), similarity(en))` 降序（pg_trgm），价格排序不受影响。

### 前端
- `lib/track.ts`：登录态走鉴权端点、游客走公开端点；fire-and-forget 失败静默；PLP 搜索（含 resultCount）/商品点击、PDP 浏览/加购、AI 推荐卡点击均打点。
- AI 导购页 `/assistant`（受保护）：消息流 + 商品卡（图/名/价/理由/直达 PDP）+ 降级提示 + Enter 发送 + 429/错误 toast；PLP 搜索框旁与 AI tab 均有入口。
- 看板 `/admin/analytics`（ADMIN）：七/三十天切换（URL `days`）、KPI 卡片（环比）、趋势折线、分类环形、渠道柱状、搜索 vs AI 明细、商品/低库存表、漏斗条形、用户注册趋势；recharts 组件化（`KpiCard/TrendChart/CategoryDonut/ChannelBars/FunnelBars/RegistrationLine`），空数据安全渲染。
- 后台侧栏「数据分析」入口启用；i18n assistant/analytics/plp 文案（zh/en parity 通过）。

---

## 5. Review / fix 记录（R1 独立只读评审）

| 范围 | 结果 | 处理 |
|---|---|---|
| 后端（reviewer-m6-api） | CHANGES REQUIRED（7 项 Important） | 统一销售指标口径（paidAt/cohort）、北京时间日界、days 仅 7\|30、漏斗改去重用户嵌套口径、降级预算解析 + 工具查询下沉 SQL（库存/价格/分类 + trgm 排序）、公开事件限流/元数据上限/8kb body、LLM 二次调用 json_object。提交 `fd65951` |
| 前端（reviewer-m6-web） | CHANGES REQUIRED（7 项 Important） | 补 `plp.aiEntry`、清理里程碑占位并接通 Home CTA、删除重复看板入口、看板补双轴+AOV+AI Top+浏览 Top+漏斗转化率、提交 lockfile、IME 守卫、埋点队列（鉴权恢复后 flush）、补 PLP/PDP 埋点与 429 集成测试。提交 `fd65951` |

实现期自行发现并修复：AnalyticsEvent 已由 M1 init 创建（移除重复模型、无新迁移）；Product 无 `orderItems` 关系 → 零动销改 `NOT EXISTS` raw SQL；KPI 聚合 Promise 漏 `user.count()`（tsc 捕获后修复）。

---

## 6. 已记录裁定与约束

- 不使用 LLM SDK；OpenAI 兼容接口（`LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`，默认 `deepseek-chat`），无 key 降级而非报错。
- 工具白名单 + 强制 JSON + productId 校验（防 prompt 注入越权/编造商品）。
- 限流为进程内滑动窗口（单实例；多实例需外置，记录取舍）。
- 事件双端点，服务端忽略 body userId；事件表只记行为，金额/订单指标从 Order/Payment 聚合。
- 看板单端点一次返回六区块；漏斗 source 过滤未实现（订单无 source 归属；列为已知限制）。
- 搜索相似度排序依赖 pg_trgm（M1 已建索引）。
- 测试永不请求真实 LLM/网络（fake `LLM_CLIENT`）。

---

## 7. 已知遗留 Minor（不阻塞）

- 漏斗无法按 source（AI/传统搜索）对比转化：订单未记录来源，需在订单创建时落 source 打点（M7/后续）。
- AI 单轮对话（spec 只要求单轮）；无多轮上下文/会话历史持久化。
- LLM 限流内存实现，多实例部署需替换（如 Redis）。
- 看板无导出/邮件/告警；无每日聚合表（万级事件实时聚合够用，spec 预留 `DailyStats`）。
- 图表在 jsdom 中依赖 ResizeObserver mock（测试）；真实浏览器尺寸自适应。
- 事件表无 TTL/归档策略（量大再评估）。
- AI 推荐仅基于工具返回商品，无向量检索/推荐算法（spec 明确不引入推荐系统）。

---

## 8. 开发环境命令

```powershell
docker compose up -d
pnpm --filter @gm/shared build
pnpm --filter @gm/web dev     # http://localhost:5173
# AI 导购：/assistant（需登录）；未配置 LLM 会降级并提示
# 看板：/admin/analytics（ADMIN：admin@goodthings.market / <见 .env 的 SEED_ADMIN_PASSWORD>）
```

- 配置 LLM：`.env` 填 `LLM_BASE_URL=https://api.deepseek.com/v1`、`LLM_API_KEY=...`、`LLM_MODEL=deepseek-chat`；重启 API。
- 事件：登录用户 `POST /api/events/track`、游客 `/track-public`；看板低库存阈值 `LOW_STOCK_THRESHOLD`（默认 10）。

---

## 9. 后续路线图

1. **分支收尾**：本分支 9 提交四绿，待用户决定合并 master / PR / 保留。
2. **M7（二期）**：优惠券、评价、退款售后（复用 M4 Payment 数据）、收藏夹、漏斗 source 归属、AI 多轮/会话持久化。
3. 运维项：事件归档/聚合表、LLM 限流外置、看板导出。
