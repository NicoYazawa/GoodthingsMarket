# 交接文档 — GoodthingsMarket M2 前端 Storefront（已完成）

**更新时间**：2026-11-15（接续会话完成）
**当前分支**：`feature/m2-frontend-storefront`（基于 `master` @ `882c245`，领先 15 个提交，0 落后）
**执行方式**：Subagent-Driven Development（SDD）
**实现计划**：`docs/superpowers/plans/2026-11-15-milestone-2-frontend-storefront.md`（1492 行，8 个任务）
**SDD 台账**：`.superpowers/sdd/2026-11-15-milestone-2-frontend-storefront/progress.md`

---

## 1. 一句话摘要

M2 前端 storefront 的 8 个任务全部完成：Vite 脚手架 / API client / i18n 底座、设计系统与基础组件、应用外壳与认证 Provider、登录注册页、首页、商品列表页（PLP）、商品详情页（PDP）、README 与全量回归。T3、T4、T5–T7 的独立评审发现已全部修复（4 轮评审，均 1 轮内收敛）。全仓 `test / lint / build / web tsc` 四绿。**工作区无未提交的源码改动**。

---

## 2. 仓库状态快照

```
分支:   feature/m2-frontend-storefront
相对 master: 0 behind / 15 ahead
工作区: ?? docs/handoff/   ← 本交接文档（未跟踪）
        ?? prototype/      ← 用户放入的 OpenDesign 原型（未跟踪，建议保留作视觉对照）
```

15 个提交（由旧到新，全部为本分支独有）：

| 提交 | 说明 | 归属 |
|---|---|---|
| `8149c42` | feat(web): vite react scaffold with api client and i18n base | Task 1 |
| `9136481` | test(web): satisfy strict ts in client spec | Task 1 |
| `23a4dfd` | fix(web): guard i18n storage access and validate saved language | Task 1 fix |
| `e40a378` | feat(web): design tokens and base ui components | Task 2 |
| `fb52279` | fix(web): merge caller className, register rtl cleanup | Task 2 fix |
| `16c700b` | feat(web): app shell header footer router and auth provider | Task 3 |
| `ea1c474` | fix(web): harden auth boot and complete header/footer contract | Task 3 R1 |
| `b0b02a0` | feat(web): login and register pages with envelope error display | Task 4 |
| `4297e3a` | feat(web): home page with categories and product sections | Task 5 |
| `95fe222` | feat(web): product list page with filters sort and search tabs | Task 6 |
| `5f10c14` | fix(web): guard auth epochs, sanitize redirect, harden form a11y | Task 4 R1 |
| `57c9ea3` | feat(web): product detail page with sku selector and add-to-cart | Task 7 |
| `bfc6a35` | fix(web): use safe redirect target on auth pages | Task 4 R1 |
| `8796bb4` | feat: web startup docs and monorepo regression wiring | Task 8 |
| `0155c31` | fix(web): harden catalog and sku edge cases from review | Task 5–7 R1 |

`master` 上 M1–M3 后端相关提交（节选）：`882c245`（M2 计划文档）、`07284e0`、`82ce502`、`4748dbd`、`94f1870`、`f93e3da`。

---

## 3. 测试基线（本会话实测）

```powershell
pnpm --filter @gm/shared build            # exit 0
pnpm --filter @gm/web exec tsc --noEmit   # exit 0
pnpm test                                 # exit 0：shared 2 files/7 tests，api 18 files/82 tests，web 11 files/28 tests（共 117 例）
pnpm lint                                 # exit 0：3/3 packages
pnpm build                                # exit 0：shared + api + web，apps/web/dist 产物生成
```

- Web 测试：Vitest 5 + RTL（jsdom），mock `globalThis.fetch`，不连真库。11 个文件：`client`、`i18n-parity`、`i18n-storage`、`button`、`quantity-stepper`、`header`、`auth-pages`、`home`、`plp-page`、`sku-selector`、`pdp-page`。
- API 测试：需 docker postgres 在跑（本会话 `goodthingsmarket-postgres-1` healthy），vitest globalSetup 自动建测试库。
- `pnpm --filter @gm/web dev` → http://localhost:5173（API CORS 已放行该源 + credentials）。

---

## 4. 已完成工作明细

### Task 1 — 脚手架 + API client + i18n 底座 ✅
- `@gm/web`：Vite 8 / React 19 / TS strict / Tailwind 4 / Vitest 5 + jsdom + RTL。
- `api/client.ts`：统一错误信封 → `ApiError`；access token 只存内存；`apiFetchAuthed` 401 → `tryRefresh()` → 重试一次；204 → `undefined`；refresh 畸形响应有形状守卫。
- `i18n/`：zh-CN / en-US 双语 + `gm_lang` localStorage 持久化（读写 try/catch + 白名单），键 parity 测试守卫。

### Task 2 — 设计系统 tokens + 基础组件 ✅
- `styles/tokens.css`：从 prototype `:root` 逐值提取 17 色 / 圆角 / 阴影 / 字体 / 1240 容器 / 72 顶栏，映射 Tailwind 4 `@theme`。
- 9 个基础组件：`Button` `Badge` `Input` `Select` `QuantityStepper` `Spinner` `EmptyState` `Toast` `Price`。
- `Button` loading 时保留 children 作为可访问名 + `aria-busy`；`Input` 渲染 `aria-invalid` + 字段错误 `role="alert"`/`aria-describedby`（T4 承重）。

### Task 3 — 应用外壳 + 路由 + 认证 Provider ✅（R1 修复后）
- `router.tsx` 7 条路由 + `Layout`（Header/Footer/Outlet + 路由回顶）、404、购物车 stub。
- `Header`：logo、搜索回车 → `/products?q=`、AI 导购 toast、语言切换、guest（登录 + 注册）、authed（用户名 + 披露式下拉菜单退出）、购物车（角标固定 0，M3 接真数据）。
- `Footer`：4 栏 16 个独立静态文案键 + 版权/备案（对照 prototype；栏目页不在 M2 范围，不做假链接）。
- `AuthProvider`/`useAuth`：启动单飞静默续期（防 StrictMode 双 refresh 触发 token family 复用吊销）、epoch 守卫、`signOut`。

### Task 4 — 认证页 ✅（R1 修复后）
- `api/auth.ts`：`signIn`/`signUp`/`signOutReq`，access token 只进内存（畸形响应抛错）。
- `useAuth` 契约：`{ user, status, setUser, signIn, signUp, signOut }`。
- `LoginPage`/`RegisterPage`：react-hook-form + zodResolver（复用 `@gm/shared` schema）、错误信封码 → shared `zhCN.errors`/`enUS.errors`、`?redirect=` 经 `safeRedirect()` 净化后回跳。

### Task 5 — 首页 ✅
- `api/catalog.ts`：`useCategories`/`useProducts`/`useProduct`（T6/T7 复用）。
- `ProductCard`（图 4:5、标题 2 行、首个 SKU 规格、`Price`；收藏 ♡ 属二期不渲染）。
- 首页：Hero、分类行、今日热销 4 列网格（`sort:'newest'`，后端无销量排序）、AI 导购横幅（toast 占位）、加载/错误/空态。

### Task 6 — 商品列表 PLP ✅
- URL searchParams 为唯一状态源（`q/categoryId/minPrice/maxPrice/sort/page`）；筛选变更重置 `page=1`。
- `FilterSidebar`（两级分类、三档快捷价 + 自定义区间「确定」生效且校验 min≤max；**不渲染「仅看有货」**——后端无该参数）、`SortBar`、`SearchTabs`（传统搜索 / AI 占位双 tab）、`Pagination`、3 列网格、加载/错误/空态。

### Task 7 — 商品详情 PDP ✅
- `SkuSelector`：`specName` 按 `/` 拆维度，chip 为 `role=radio`，不存在组合 disabled，全选后回传唯一 sku id，外部 value 反向同步。
- `ImageGallery`（主图 + 竖排缩略图）、`ProductTabs`（详情 / 规格表 / 评价占位）。
- `PdpPage`：价格取选中 SKU 价否则 minPrice、库存三态（>10 / 1..10 / 0）、数量步进 max=min(99,stock)、guest 加购跳登录、authed 加购 `POST /api/cart/items` + toast、配送信息条；**不渲染「立即购买」**（结算归 M3）。

### Task 8 — README + 全量回归 ✅
- README 增「前端（apps/web）」启动/演示/范围说明，更新进度与测试段。
- `turbo.json` 无需改动（build/test/lint 任务已在 pipeline，web 三脚本齐备）。
- 全量回归四绿（见 §3）；顺带修复 master 上既有的 lint 基线错误（eslint `no-unused-vars` 对下划线占位绑定的忽略约定，见 §6）。

---

## 5. Review / fix 记录

| Task | 轮次 | 发现 | 处理 |
|---|---|---|---|
| T1 | R1 Important | localStorage 无防护、脏 `gm_lang` 未校验可致启动崩溃 | 读写 try/catch + 白名单（`23a4dfd`） |
| T1 | R1 Minor | `tryRefresh` 信任响应形状 | 形状守卫 |
| T2 | R1 Important | 调用方 `className` 覆盖组件样式（T4 `w-full` 承重） | 解构合并（`fb52279`） |
| T2 | R1 Important | `test/setup.ts` 缺 RTL cleanup | 补 `afterEach(cleanup)` |
| T3 | R1 Important | StrictMode 下 boot effect 双跑 → 并发 refresh 触发 token family 吊销 | 单飞 `bootInFlight` + cancelled + epoch 守卫 + StrictMode 回归用例（`ea1c474`） |
| T3 | R1 Important | Header 契约不完整（缺注册入口/下拉结构/角标） | guest 登录+注册、authed 披露式下拉、角标 0 |
| T3 | R1 Minor | App.tsx 死代码、Footer 四栏同文案、appTagline 中英互换、header 测试 provider 顺序/缺用例 | 全部修复 |
| T4 | R1 Important | `initImmediate` 不是 i18next 27 选项（tsc 红） | 改 `initAsync: false`（`4297e3a` 引入，已确认） |
| T4 | R1 Important | `?redirect=` 未净化：外部 URL 让 `navigate` 抛错落进 catch → 显示 INTERNAL_ERROR | `safeRedirect()` 只接受站内路径（`5f10c14` + `bfc6a35`） |
| T4 | R1 Important | 慢 boot 可覆盖登录/登出后的新会话；/me 失败会清新 token | epoch 守卫 + boot 不再清 token（`5f10c14`） |
| T4 | R1 Important | auth 成功用例断言真空 | 补请求体 / 内存 token / 回跳 / token 不落 localStorage / 失败信封用例 |
| T4 | R1 Minor | 畸形 auth 响应、缺 `signOutReq`、Input 错误无 aria 关联、Button loading 丢可访问名、menu 语义、Footer `href="#"` | 全部修复 |
| T5–T7 | R1 Important | `sku-selector.spec` 的「无 sku 组合不可选」断言真空；库存三态无测试 | sku-selector.spec 重写（组合 disabled + 取消单维不清空 + `resolveSku` 单测）；pdp-page.spec 补库存三态与选中价变化（`0155c31`） |
| T5–T7 | R1 Important | PDP 未选完 SKU 就显示价格，与计划 T7 条款冲突 | 记录 Ruling（见 §6）：未选完显示 minPrice 起价，全选后切换所选 SKU 价，库存行仍只在全选后显示 |
| T5–T7 | R1 Minor | SkuSelector 取消单维误清其他维度；loading 误判游客；PLP 非法价格区间/越界 page；图廊索引；hero 嵌套交互元素；死 i18n 键；radiogroup 语义 | 全部修复（`0155c31`） |

---

## 6. 已记录裁定与约束（仍生效）

- `code-explorer` 子代理硬只读 → controller 按 brief 自做（TDD），每任务另派只读子代理做独立评审（review gate 保留）。
- 隔离用**特性分支**（M1–M3 先例，用户认可）；本轮未创建 worktree。
- 依赖版本按 **npm registry 实况**：react-i18next ^18、i18next ^27、@hookform/resolvers ^7、@vitejs/plugin-react ^6、vitest ^5、jsdom ^31、@testing-library/react ^16、user-event ^14。主栈 React 19 / Vite 8 / Router 8 / TQ 5 / Tailwind 4 / TS 5.9 未变。
- **i18n 段键所有权**：T3 只加 `footer` + stub/404 键；`home/plp/pdp` 分别归 T5/T6/T7（本轮按裁定落地，无双写）。
- **i18n 同步初始化**：i18next 27 用 `initAsync: false`（资源内联）让组件首帧有译文、测试不必等 ready。
- `Input` **必须**渲染 `aria-invalid={!!error}`（T4 表单测试承重）；React 19 下 `Input` 接收 `ref` prop 以承载 RHF register 的 ref。
- **Footer 链接为静态文案**（prototype 亦然，栏目页不在 M2 范围）：不渲染 `href="#"` 假链接。
- **登录后回跳只允许站内路径**：`lib/navigation.ts#safeRedirect`（拒绝 `//host`、反斜杠、绝对 URL）。
- **AuthProvider 启动单飞 + epoch 守卫**：refresh token 轮换复用会吊销 token family，StrictMode/慢 boot 都必须幂等。
- **T5 取舍**：首页 hero 只渲染当前语言标题（计划测试要求 `/秋冬生活节|Autumn/` 唯一匹配）；「今日热销」用 `sort:'newest'`（后端无销量排序），不硬造销量数字。
- **T7 取舍**：**未选完 SKU 时显示 minPrice 起价，全选后切换为所选 SKU 价；库存行只在全选后显示**（计划 T7 文本「全选完才显示价格/库存」与其自身 pdp 测试「标题/价格渲染、选完 sku 后库存行出现」矛盾；prototype 详情页价格始终可见，取 UX 更合理且可测试的一侧，已记录 Ruling）。维度标签只区分两段（color/size），三段以上统一 `specName`（seed 均 1–2 段）；「立即购买」不渲染。
- **PLP URL 容错**：`minPrice>maxPrice` 的非法区间不进入请求（防后端 400 重试循环）；分页独立于结果渲染，越界 `page` 仍可返回。
- **SkuSelector 交互约束**：组件内取消单个维度不清空其他已选维度；产品切换由父级 `<SkuSelector key={id}>` 重挂载复位。
- **shared 包必须先 build 再跑 web 测试**（web 通过 workspace link 导入 dist）。
- **环境风险（本会话已处理）**：Windows 上 DSH 沙箱无法写入工作区（ACL 授予失败 → 用户对工作区根缺 WRITE_OWNER；修复后又发现既有子对象缺低完整性标签，受限 shell 只能写工作区根）。构建/测试/提交命令在本会话以完全访问权限运行；源码与仓库内容未受影响。若后续会话再次出现 `SetNamedSecurityInfoW Win32 5`，先用 ACL 诊断脚本修复工作区根权限，再视情况对构建命令提权。
- **lint 基线**：`apps/api/src/auth/cookies.ts` 的下划线占位绑定在 master 上就会让 `pnpm lint` 失败；`eslint.config.mjs` 增加 `varsIgnorePattern/argsIgnorePattern: '^_'` 约定（比 `void _x` 更通用），未改业务代码。

---

## 7. 已知遗留 Minor（已记录、不阻塞）

- 通用：Footer 静态文案无真实页面；AI 导购入口为占位（M6）；购物车页/结算/订单/个人中心归 M3 前端。
- T1：`switchLanguage` setItem 抛错路径无直接测试；plain `apiFetch` 401 不重试的负向用例缺失。
- T2：className 纯追加不去重（tailwind-merge 属范围外）；Toast 滑入动画/卸载清理。
- T3：StrictMode refresh 用例依赖模块级 `bootInFlight`（测试顺序耦合）；用户菜单无 Arrow/outside-click 完整 menu 键盘契约（已用 disclosure 语义）。
- T4：`signOut` 未清 TanStack Query 缓存（目前无 user-scoped query；M3 购物车接入前处理）；field 级错误无 `aria-live` 播报。
- T5：分类图标用名称首字；首页只做「今日热销」一个商品区块（prototype 另有新品 rail）。
- T6：分页页码窗口固定 5 个；PLP 价格快捷档的 URL 写入无测试；分类面包屑不展示祖先链。
- T7：三段以上维度标签兜底为 `specName`；库存 0 时步进器 max 被钳到 1 但按钮整体 disabled；`ImageGallery` 无 lightbox；tabs 缺 `aria-controls`/tabpanel 联动；PDP 面包屑未带当前商品 crumb。
- 构建：web bundle 517 kB（>500 kB 提示），后续可按路由 code-split。

---

## 8. 开发环境命令

```powershell
docker compose up -d                       # 本地 Postgres（测试/演示）
pnpm install                               # 若被 CodeBuddy shim 拦截：重试一次，再 --config.hoist=false
pnpm --filter @gm/shared build             # web 测试前必须先 build shared
pnpm --filter @gm/web dev                  # http://localhost:5173
pnpm --filter @gm/web exec vitest run      # web 测试
pnpm --filter @gm/web exec tsc --noEmit    # web 类型检查
pnpm test                                  # turbo：shared + api + web（api 需 Postgres）
pnpm lint
pnpm build
```

- API base：`http://localhost:3000/api`（`VITE_API_URL` 可覆盖）；`globalPrefix='api'`，CORS 放行 `http://localhost:5173` + credentials。
- 认证模型：refresh token 走 httpOnly cookie `gm_rt`（path=/api/auth），access token 只存内存，靠 `/auth/refresh` 静默续期。
- 演示账号（seed）：`demo@goodthings.market / <见 .env 的 SEED_DEMO_PASSWORD>`（CUSTOMER）、`admin@goodthings.market / <见 .env 的 SEED_ADMIN_PASSWORD>`（ADMIN）。

---

## 9. 后续路线图

1. **分支收尾**：本分支 14 提交已四绿，待用户决定合并 `master` 还是先开 PR 评审（`finishing-a-development-branch` 流程）。
2. M3 前端（垂直切片）：购物车页 / 结算 / 订单列表详情 / 个人中心 + 地址管理（后端 API 已就绪）。
3. M4 支付全栈（支付宝沙箱 + Stripe 测试、回调验签幂等）。
4. M5 管理后台全栈；M6 AI 导购 + 数据分析看板。
