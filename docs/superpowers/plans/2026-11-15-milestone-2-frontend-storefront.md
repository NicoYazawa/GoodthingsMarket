# Milestone 2 (Frontend): 买家端商城（脚手架 + 设计系统 + 认证 + 首页/PLP/PDP）实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付可运行的买家端商城前端：设计系统与双语外壳、登录/注册（内存 access token + 静默续期）、首页、商品列表（筛选/排序/搜索）、商品详情（SKU 选择器 + 加购），逐屏对接里程碑 1–3 已合并的后端 API。

**Architecture:** `apps/web`（Vite + React 19 + TS strict + Tailwind 4）接入 pnpm/Turborepo monorepo。API 层用 fetch 封装（统一错误信封 → `ApiError`，401 自动 refresh 重试一次）；服务端状态用 TanStack Query；i18n 用 react-i18next（zh-CN/en-US，键同步测试守卫）；页面状态尽量走 URL searchParams（PLP 可分享/可回退）。设计 token 从 `prototype/index.html` 的 `:root` 逐值提取（本计划已内嵌）。

**Tech Stack:** React 19.3 / Vite 8 / React Router 8 / TanStack Query 5 / Tailwind CSS 4 / react-i18next / react-hook-form + zod（复用 `@gm/shared` schema）/ Vitest + RTL（jsdom）。测试端口 5173（API 的 CORS 已放行 `http://localhost:5173` + credentials）。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§2 版本基线、§10 i18n、§11 页面结构、§13 工程质量）。视觉与交互蓝本：`prototype/index.html`（OpenDesign 导出，12 视图全量对照过）。

## Global Constraints

- 版本基线沿用 spec §2：Node 22 LTS、TS 5.9 strict、React 19.3、Vite 8、React Router 8、TanStack Query 5、Tailwind 4。新增依赖即此清单 + `react-i18next`/`i18next`/`react-hook-form`/`@hookform/resolvers`/`zod`(workspace 已有) + 测试用 `vitest`/`jsdom`/`@testing-library/react`/`@testing-library/user-event`/`@testing-library/jest-dom`。
- **设计 token 逐值锁定**（来自 prototype `:root`，见 Task 2 代码块）：bg `#FAF8F5` / card `#FFFFFF` / brand(green) `#1E4D3B` / brand-deep `#16382b` / brand-soft `#EAF0EC` / accent(amber) `#E08A2E` / accent-strong `#A85C10` / accent-soft `#FBF0E0` / ink `#1C1C1C` / ink-2 `#6B6B6B` / ink-3 `#9A9A9A` / line `#E8E4DE` / line-soft `#F1EDE7` / success `#2F9E44` / danger `#D64545` / blue `#2F6FBF` / blue-soft `#EAF1FA`；圆角 8/12/16/pill；阴影 sm/md/lg；字体 display=Plus Jakarta Sans+Noto Sans SC、body=Inter+Noto Sans SC；容器 1240px、顶栏 72px。
- **API 约定**：base `http://localhost:3000/api`（`VITE_API_URL` 可覆盖）；所有 fetch 带 `credentials: 'include'`（gm_rt 刷新 cookie）；access token 只存内存（模块级变量），刷新走 `POST /api/auth/refresh`；**401 → 静默 refresh → 重试一次**（refresh 自身 401 则登出为 guest）；错误信封 `{ code, message, details? }` → `ApiError{status, code, message}`；错误提示文案复用 `@gm/shared` 的 `zhCN.errors` / `enUS.errors`（不重复造词典）。
- **i18n**：zh-CN 默认、en-US 齐全，扁平键 parity 测试守卫；语言持久化 `localStorage.gm_lang`；中文主文案 + 英文小字为辅（标题双语样式按原型）。
- **二期元素约定**（原型超前出镜，首版按下处理）：收藏 ♡ 入口**隐藏**（M7）；PDP「用户评价」tab 渲染占位（「评价功能开发中」）；结算/订单的「优惠」行**不渲染**（M7 优惠券）；AI 导购入口保留但点击 toast「AI 导购将在里程碑 6 开放」。
- 价格展示：`¥` 前缀 + `font-variant-numeric: tabular-nums` + 2 位小数（`price.toFixed(2)`）。
- 测试：Vitest + RTL（jsdom），mock `global.fetch`（不起 MSW、不连真库）；Playwright e2e 后补（spec §13）。
- ESM（Vite 原生）；conventional commits `feat(web): ...` / `fix(web): ...` / `test(web): ...`。
- 本计划只做买家端目录体验；购物车页/下单/订单/个人中心归 M3 前端计划，支付页归 M4，管理后台归 M5/M6（后端 API 均已就绪）。

---

## File Structure

```
apps/web/
├── package.json / vite.config.ts / tsconfig.json / vitest.config.ts / index.html / vite-env.d.ts
├── src/
│   ├── main.tsx / App.tsx / router.tsx
│   ├── styles/{tokens.css, index.css}
│   ├── api/{client.ts, auth.ts, catalog.ts}
│   ├── i18n/{index.ts, zh-CN.ts, en-US.ts}
│   ├── auth/{AuthProvider.tsx, useAuth.ts}
│   ├── components/
│   │   ├── ui/{Button,Badge,Input,Select,QuantityStepper,Spinner,EmptyState,Toast,Price}.tsx
│   │   ├── layout/{Header,Footer,Layout}.tsx
│   │   └── catalog/ProductCard.tsx
│   └── features/
│       ├── home/HomePage.tsx
│       ├── plp/{PlpPage,FilterSidebar,SortBar,SearchTabs,Pagination}.tsx
│       ├── pdp/{PdpPage,ImageGallery,SkuSelector,ProductTabs}.tsx
│       ├── auth/{LoginPage,RegisterPage}.tsx
│       └── stubs/CartStubPage.tsx
└── test/
    ├── setup.ts / client.spec.ts / i18n-parity.spec.ts
    ├── quantity-stepper.spec.tsx / sku-selector.spec.tsx
    ├── header.spec.tsx / plp-page.spec.tsx / pdp-page.spec.tsx / auth-pages.spec.tsx
```

**Produces（M3 前端计划按此对接）：** `apiFetch<T>`/`apiFetchAuthed<T>`/`ApiError`；`AuthProvider`+`useAuth()`（`user`/`status`/`signIn`/`signUp`/`signOut`）；UI 组件库（Button/Badge/Input/Select/QuantityStepper/Spinner/EmptyState/Toast/Price）；`ProductCard`；布局（Header/Footer/Layout）；i18n 实例与词典结构；设计 token。

---

### Task 1: apps/web 脚手架 + API client + i18n 底座

**Files:**
- Create: `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/tsconfig.json`, `apps/web/vitest.config.ts`, `apps/web/vite-env.d.ts`, `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/api/client.ts`, `apps/web/src/i18n/index.ts`, `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`, `apps/web/test/setup.ts`, `apps/web/test/client.spec.ts`, `apps/web/test/i18n-parity.spec.ts`
- Modify: `pnpm-workspace.yaml`（若未含 `apps/*` 则补）

**Interfaces:**
- Consumes: `@gm/shared` 的 `ErrorCodes`/`zhCN`/`enUS`/`ProductListItem`/`ProductPublic`/`CategoryNode`/`UserPublic`/`AuthTokens`（dist 构建产物）
- Produces（全部后续任务依赖）:
  - `apiFetch<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T>`——204 → `undefined as T`；错误 → 抛 `ApiError`；自动带 `Authorization` 与 `credentials: 'include'`
  - `apiFetchAuthed<T>(...)`——同上，401 时先 `tryRefresh()` 再重试一次
  - `setAccessToken(token: string | null)` / `getAccessToken(): string | null`
  - `class ApiError extends Error { status: number; code: string; details?: unknown }`
  - i18n 实例 `src/i18n/index.ts`（`useTranslation()` 可用；`changeLanguage` 持久化 `gm_lang`）

- [ ] **Step 1: 写失败测试**

`apps/web/test/client.spec.ts`：

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, apiFetchAuthed, setAccessToken } from '../src/api/client.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('apiFetch', () => {
  it('成功返回 JSON；204 返回 undefined；携带 Bearer 与 credentials', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ ok: 1 }));
    setAccessToken('t-123');
    const data = await apiFetch<{ ok: number }>('/products');
    expect(data).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/products');
    expect(init.credentials).toBe('include');
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer t-123');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await apiFetch('/auth/sign-out', { method: 'POST' })).toBeUndefined();
  });

  it('错误信封 → ApiError{status, code}；无信封兜底 INTERNAL_ERROR', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ code: 'PRODUCT_NOT_FOUND', message: 'gone' }, 404),
    );
    const err = await apiFetch('/products/x').catch((e) => e as ApiError);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.code).toBe('PRODUCT_NOT_FOUND');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse('oops', 500));
    const err2 = await apiFetch('/x').catch((e) => e as ApiError);
    expect(err2.code).toBe('INTERNAL_ERROR');
  });

  it('apiFetchAuthed：401 → refresh → 重试一次成功', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ code: 'AUTH_UNAUTHENTICATED' }, 401)) // 原请求
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'fresh', expiresIn: 900 })) // refresh
      .mockResolvedValueOnce(jsonResponse({ items: [] })); // 重试
    const data = await apiFetchAuthed<{ items: unknown[] }>('/cart');
    expect(data.items).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // refresh 之后的重试带上了新 token
    const retryInit = fetchMock.mock.calls[2][1] as RequestInit;
    expect((retryInit.headers as Headers).get('Authorization')).toBe('Bearer fresh');
  });
});
```

`apps/web/test/i18n-parity.spec.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { zhCN } from '../src/i18n/zh-CN.js';
import { enUS } from '../src/i18n/en-US.js';

function flatten(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null
      ? flatten(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe('i18n key parity', () => {
  it('zh-CN 与 en-US 键集一致', () => {
    expect(flatten(enUS).sort()).toEqual(flatten(zhCN).sort());
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: FAIL（包不存在 / 模块缺失）。

- [ ] **Step 3: 实现**

`apps/web/package.json`：

```json
{
  "name": "@gm/web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "lint": "eslint src test"
  },
  "dependencies": {
    "@gm/shared": "workspace:*",
    "react": "^19.3.0",
    "react-dom": "^19.3.0",
    "react-router": "^8.0.0",
    "@tanstack/react-query": "^5.0.0",
    "react-i18next": "^16.0.0",
    "i18next": "^26.0.0",
    "react-hook-form": "^7.60.0",
    "@hookform/resolvers": "^6.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^5.0.0",
    "vite": "^8.0.0",
    "typescript": "^5.9.0",
    "vitest": "^4.0.0",
    "jsdom": "^28.0.0",
    "@testing-library/react": "^17.0.0",
    "@testing-library/user-event": "^15.0.0",
    "@testing-library/jest-dom": "^7.0.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/vite": "^4.0.0"
  }
}
```

> 版本号为写计划时的稳定基线（spec §2）；安装时若小版本有出入以 `pnpm add` 解析结果为准，主版本不得偏离。`@gm/shared` 为 workspace 依赖，跑 web 前先 `pnpm --filter @gm/shared build`（turbo `build` 的 `dependsOn: ["^build"]` 已保证）。

`apps/web/vite.config.ts`：

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
});
```

`apps/web/vitest.config.ts`：

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.spec.{ts,tsx}'],
    globals: false,
  },
});
```

`apps/web/test/setup.ts`：

```ts
import '@testing-library/jest-dom/vitest';
```

`apps/web/tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["vite/client", "vitest/globals"]
  },
  "include": ["src", "test"]
}
```

`apps/web/vite-env.d.ts`：

```ts
/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

`apps/web/index.html`（字体与 prototype 一致）：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>好物集市 GoodthingsMarket</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Inter:wght@400;500;600&family=Noto+Sans+SC:wght@400;500;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`apps/web/src/api/client.ts`：

```ts
import { ErrorCodes } from '@gm/shared';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let accessToken: string | null = null;
export function setAccessToken(token: string | null): void {
  accessToken = token;
}
export function getAccessToken(): string | null {
  return accessToken;
}

export interface ApiFetchInit extends RequestInit {
  json?: unknown;
}

async function doFetch<T>(path: string, init: ApiFetchInit, retry: boolean): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return body as T;

  const envelope = (body ?? {}) as { code?: string; message?: string; details?: unknown };
  if (res.status === 401 && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) return doFetch<T>(path, init, false);
  }
  throw new ApiError(
    res.status,
    envelope.code ?? (res.status === 401 ? ErrorCodes.AUTH_UNAUTHENTICATED : ErrorCodes.INTERNAL_ERROR),
    envelope.message ?? res.statusText,
    envelope.details,
  );
}

/** 静默续期：gm_rt cookie 换新 access token。失败即游客态。 */
export async function tryRefresh(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (!res.ok) return false;
    const body = (await res.json()) as { accessToken: string };
    setAccessToken(body.accessToken);
    return true;
  } catch {
    return false;
  }
}

export function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  return doFetch<T>(path, init, false);
}

export function apiFetchAuthed<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  return doFetch<T>(path, init, true);
}
```

`apps/web/src/i18n/index.ts`：

```ts
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { zhCN } from './zh-CN.js';
import { enUS } from './en-US.js';

const saved = localStorage.getItem('gm_lang');

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },
    'en-US': { translation: enUS },
  },
  lng: saved ?? 'zh-CN',
  fallbackLng: 'zh-CN',
  interpolation: { escapeValue: false },
});

export function switchLanguage(lang: 'zh-CN' | 'en-US'): void {
  localStorage.setItem('gm_lang', lang);
  void i18n.changeLanguage(lang);
}

export { i18n };
```

`apps/web/src/i18n/zh-CN.ts` / `en-US.ts`（本任务先落 `common`/`nav`/`auth` 段，后续任务各自追加并同步双语；结构示例）：

```ts
// zh-CN.ts
export const zhCN = {
  common: {
    appName: '好物集市', appTagline: 'Discover good things in life',
    loading: '加载中…', empty: '暂无内容', retry: '重试',
    priceUnit: '¥', search: '搜索', all: '全部',
  },
  nav: {
    home: '首页', shop: '全部好物', aiGuide: 'AI 导购', login: '登录', register: '注册',
    logout: '退出登录', cart: '购物车', language: '语言', aiSoon: 'AI 导购将在里程碑 6 开放',
  },
  auth: {
    loginTitle: '登录账号', registerTitle: '创建账号',
    email: '邮箱', password: '密码', name: '昵称',
    submitLogin: '登录', submitRegister: '创建账号',
    toRegister: '还没有账号？立即注册', toLogin: '已有账号？去登录',
  },
} as const;

// en-US.ts — 同结构英文值（键必须与 zh-CN 完全一致，parity 测试守卫）
export const enUS = {
  common: {
    appName: 'GoodthingsMarket', appTagline: '发现生活中的好物',
    loading: 'Loading…', empty: 'Nothing here yet', retry: 'Retry',
    priceUnit: '¥', search: 'Search', all: 'All',
  },
  nav: {
    home: 'Home', shop: 'Shop', aiGuide: 'AI Guide', login: 'Sign in', register: 'Sign up',
    logout: 'Sign out', cart: 'Cart', language: 'Language', aiSoon: 'AI Guide arrives in milestone 6',
  },
  auth: {
    loginTitle: 'Sign in', registerTitle: 'Create account',
    email: 'Email', password: 'Password', name: 'Nickname',
    submitLogin: 'Sign in', submitRegister: 'Create account',
    toRegister: 'No account? Sign up', toLogin: 'Have an account? Sign in',
  },
} as const;
```

`apps/web/src/App.tsx` / `main.tsx`（本任务先渲染最小占位，Task 3 换成路由）：

```tsx
// main.tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n/index.js';
import { App } from './App.js';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

```tsx
// App.tsx
export function App() {
  return <div className="p-8 text-ink">好物集市 · scaffold ok</div>;
}
```

`apps/web/src/styles/index.css`（Task 2 扩展 tokens；本任务先保证可编译）：

```css
@import 'tailwindcss';
```

安装依赖并接进 turbo：`pnpm --filter @gm/web add react react-dom react-router @tanstack/react-query react-i18next i18next react-hook-form @hookform/resolvers && pnpm --filter @gm/web add -D vite @vitejs/plugin-react typescript vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom @types/react @types/react-dom tailwindcss @tailwindcss/vite`。`pnpm-workspace.yaml` 确认含 `apps/*`（M1 已有则不动）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 2 文件 4 用例 PASS（client 3 + parity 1）。

- [ ] **Step 5: Commit**

```bash
git add apps/web pnpm-workspace.yaml pnpm-lock.yaml
git commit -m "feat(web): vite react scaffold with api client and i18n base"
```

---

### Task 2: 设计系统 tokens + 基础组件

**Files:**
- Create: `apps/web/src/styles/tokens.css`, `apps/web/src/components/ui/Button.tsx`, `.../Badge.tsx`, `.../Input.tsx`, `.../Select.tsx`, `.../QuantityStepper.tsx`, `.../Spinner.tsx`, `.../EmptyState.tsx`, `.../Toast.tsx`, `.../Price.tsx`, `apps/web/test/quantity-stepper.spec.tsx`, `apps/web/test/button.spec.tsx`
- Modify: `apps/web/src/styles/index.css`, `apps/web/test/setup.ts`

**Interfaces:**
- Produces（后续任务依赖的组件 API）:
  - `<Button variant="primary|secondary|ghost" size="sm|md" loading? disabled?>`
  - `<Badge tone="amber|blue|green|gray|danger">`
  - `<Input label? error? ...rest>` / `<Select label? options={{value,label}[]} ...>`
  - `<QuantityStepper value min max onChange>`（越界钳制；减到 min、加到 max 后按钮 disabled）
  - `<Spinner size?>` / `<EmptyState title description action?>`
  - `<ToastProvider>` + `useToast().show(msg, tone?)`（顶部滑入，2.8s 自动消失）
  - `<Price value number>`（`¥` + `toFixed(2)` + tabular-nums）

- [ ] **Step 1: 写失败测试**

`apps/web/test/quantity-stepper.spec.tsx`：

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QuantityStepper } from '../src/components/ui/QuantityStepper.js';

describe('QuantityStepper', () => {
  it('加减受 min/max 钳制并回调', async () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={1} min={1} max={3} onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('decrease'));
    expect(onChange).not.toHaveBeenCalled(); // 已在 min

    await user.click(screen.getByLabelText('increase'));
    expect(onChange).toHaveBeenCalledWith(2);

    render(<QuantityStepper value={3} min={1} max={3} onChange={onChange} />);
    await user.click(screen.getAllByLabelText('increase')[1]);
    expect(onChange).toHaveBeenCalledTimes(1); // 已在 max，不再回调
  });
});
```

`apps/web/test/button.spec.tsx`：

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../src/components/ui/Button.js';

describe('Button', () => {
  it('primary 默认；loading 时 disabled', () => {
    render(<Button>Buy</Button>);
    expect(screen.getByRole('button')).toBeEnabled();
    render(<Button loading>Buy</Button>);
    expect(screen.getByRole('button', { name: /buy/i })).toBeDisabled();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: FAIL（模块缺失）。

- [ ] **Step 3: 实现**

`apps/web/src/styles/tokens.css`（逐值来自 prototype，禁止换算/调色）：

```css
:root {
  --bg: #faf8f5;
  --card: #ffffff;
  --brand: #1e4d3b;
  --brand-deep: #16382b;
  --brand-soft: #eaf0ec;
  --accent: #e08a2e;
  --accent-strong: #a85c10;
  --accent-soft: #fbf0e0;
  --ink: #1c1c1c;
  --ink-2: #6b6b6b;
  --ink-3: #9a9a9a;
  --line: #e8e4de;
  --line-soft: #f1ede7;
  --success: #2f9e44;
  --danger: #d64545;
  --blue: #2f6fbf;
  --blue-soft: #eaf1fa;

  --r-sm: 8px;
  --r-md: 12px;
  --r-lg: 16px;
  --r-pill: 999px;

  --shadow-sm: 0 1px 2px rgba(28, 28, 28, 0.05), 0 1px 3px rgba(28, 28, 28, 0.06);
  --shadow-md: 0 6px 20px rgba(28, 28, 28, 0.1);
  --shadow-lg: 0 16px 48px rgba(28, 28, 28, 0.16);

  --font-display: 'Plus Jakarta Sans', 'Noto Sans SC', -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --font-body: 'Inter', 'Noto Sans SC', -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;

  --container: 1240px;
  --topbar-h: 72px;
}

@theme {
  --color-bg: var(--bg);
  --color-card: var(--card);
  --color-brand: var(--brand);
  --color-brand-deep: var(--brand-deep);
  --color-brand-soft: var(--brand-soft);
  --color-accent: var(--accent);
  --color-accent-strong: var(--accent-strong);
  --color-accent-soft: var(--accent-soft);
  --color-ink: var(--ink);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);
  --color-line: var(--line);
  --color-line-soft: var(--line-soft);
  --color-success: var(--success);
  --color-danger: var(--danger);
  --color-blue: var(--blue);
  --color-blue-soft: var(--blue-soft);
  --radius-card: var(--r-md);
  --radius-box: var(--r-lg);
  --radius-pill: var(--r-pill);
}
```

`apps/web/src/styles/index.css`：

```css
@import 'tailwindcss';
@import './tokens.css';

body {
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 15px;
  line-height: 1.6;
}
h1, h2, h3, h4 { font-family: var(--font-display); margin: 0; }
.num { font-variant-numeric: tabular-nums; }
```

组件实现（要点；全部为受控/展示组件，样式用 Tailwind 工具类 + 上面的 token）：

```tsx
// Price.tsx
export function Price({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={`num font-semibold text-accent ${className}`}>
      <span className="text-[0.75em] mr-0.5">¥</span>
      {value.toFixed(2)}
    </span>
  );
}
```

```tsx
// QuantityStepper.tsx —— 与测试契约一致：clamp 后不越界回调；aria-label 为 increase/decrease
export function QuantityStepper({
  value, min = 1, max = 99, onChange,
}: { value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <div className="inline-flex items-center rounded-pill border border-line">
      <button type="button" aria-label="decrease" className="px-3 py-1 disabled:text-ink-3"
        disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span className="num w-10 text-center">{value}</span>
      <button type="button" aria-label="increase" className="px-3 py-1 disabled:text-ink-3"
        disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}
```

```tsx
// Button.tsx —— primary=琥珀橙实心 pill，secondary=描边 pill，ghost=文本按钮
export function Button({
  variant = 'primary', size = 'md', loading, disabled, children, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost'; size?: 'sm' | 'md'; loading?: boolean;
}) {
  const base = 'inline-flex items-center justify-center rounded-pill font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = { sm: 'px-4 py-1.5 text-sm', md: 'px-6 py-2.5 text-[15px]' }[size];
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent-strong',
    secondary: 'border border-line text-ink hover:border-brand hover:text-brand',
    ghost: 'text-ink-2 hover:text-ink',
  }[variant];
  return (
    <button className={`${base} ${sizes} ${variants}`} disabled={disabled || loading} {...rest}>
      {loading ? <Spinner size={16} /> : children}
    </button>
  );
}
```

Badge（tone→色映射：amber=`bg-accent-soft text-accent-strong`、blue=`bg-blue-soft text-blue`、green=`bg-brand-soft text-brand`、gray=`bg-line-soft text-ink-2`、danger=`bg-danger/10 text-danger`）、Input/Select（label + 底部 error 红字 + `border-line focus-visible:outline-accent`）、Spinner（`animate-spin` 圆环）、EmptyState（居中图标位 + 标题 + 描述 + 可选 action 按钮）、Toast（`ToastProvider` 持有一个 `msg` 状态 + `fixed top-4 left-1/2 -translate-x-1/2 z-50` 条；`useToast()` 导出 `show`）——按上述契约实现即可，样式细节对照 prototype 的 `.btn`/`.badge` 段。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 4 文件全 PASS（client/parity/stepper/button）。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): design tokens and base ui components"
```

---

### Task 3: 应用外壳（Header/Footer/Layout + 路由 + 404）

**Files:**
- Create: `apps/web/src/components/layout/Header.tsx`, `.../Footer.tsx`, `.../Layout.tsx`, `apps/web/src/router.tsx`, `apps/web/src/auth/AuthProvider.tsx`, `apps/web/src/auth/useAuth.ts`, `apps/web/src/features/stubs/CartStubPage.tsx`, `apps/web/src/features/NotFoundPage.tsx`, `apps/web/test/header.spec.tsx`
- Modify: `apps/web/src/App.tsx`, `apps/web/src/main.tsx`, `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（追加 home/plp/pdp/footer 段键）

**Interfaces:**
- Consumes: Task 1 的 i18n/apiFetch；`@gm/shared` 的 `UserPublic`
- Produces:
  - `AuthProvider`/`useAuth()`：`{ user: UserPublic | null, status: 'loading'|'authed'|'guest', signIn, signUp, signOut }`（Task 4 补齐表单调用；本任务先立骨架 + `signOut`）
  - `Layout`（Header + `<Outlet/>` + Footer + 路由切换回顶）
  - 路由表：`/` `*` 占位、`/products`、`/products/:id`、`/login`、`/register`、`/cart`（stub）、`*`→404
  - Header 契约：logo 回 `/`、搜索框（回车 → `/products?q=`）、AI 导购按钮（toast「即将开放」）、语言切换（中/EN 循环）、用户区（guest→登录/注册链接；authed→名字 + 下拉「退出登录」）、购物车图标（`/cart`，角标数先固定 0，M3 接真数据）

- [ ] **Step 1: 写失败测试**

`apps/web/test/header.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Header } from '../src/components/layout/Header.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { i18n } from '../src/i18n/index.js';

function renderHeader() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AuthProvider>
          <Header />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Header', () => {
  it('游客看到登录链接；语言切换改 i18n 语言', async () => {
    renderHeader();
    expect(screen.getByText('登录')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /语言|language/i }));
    await waitFor(() => expect(i18n.language).toBe('en-US'));
    await user.click(screen.getByRole('button', { name: /language/i }));
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/header.spec.tsx`
Expected: FAIL（模块缺失）。

- [ ] **Step 3: 实现**

`apps/web/src/auth/AuthProvider.tsx`（骨架；Task 4 加 signIn/signUp）：

```tsx
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { UserPublic } from '@gm/shared';
import { apiFetch, setAccessToken, tryRefresh } from '../api/client.js';

type Status = 'loading' | 'authed' | 'guest';

interface AuthContextValue {
  user: UserPublic | null;
  status: Status;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  // 启动静默续期：gm_rt cookie → access token → /me（spec：token 只存内存）
  useEffect(() => {
    void (async () => {
      const ok = await tryRefresh();
      if (!ok) {
        setStatus('guest');
        return;
      }
      try {
        setUser(await apiFetch<UserPublic>('/auth/me'));
        setStatus('authed');
      } catch {
        setAccessToken(null);
        setStatus('guest');
      }
    })();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      async signOut() {
        await apiFetch('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        setStatus('guest');
      },
    }),
    [user, status],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
```

`apps/web/src/components/layout/Header.tsx`（结构对照 prototype 顶栏：左 logo、中搜索框 + AI 入口、右 语言/用户/购物车）：

```tsx
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/useAuth.js';
import { useToast } from '../ui/Toast.js';
import { switchLanguage } from '../../i18n/index.js';

export function Header() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, status, signOut } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');

  return (
    <header className="sticky top-0 z-40 h-[72px] border-b border-line bg-card">
      <div className="mx-auto flex h-full max-w-[1240px] items-center gap-6 px-8">
        <Link to="/" className="shrink-0">
          <span className="font-[family-name:var(--font-display)] text-lg font-extrabold text-brand">
            {t('common.appName')}
          </span>
        </Link>
        <form
          className="flex flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(`/products?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            className="h-10 w-full rounded-pill border border-line bg-bg px-4 text-sm focus-visible:outline-2 focus-visible:outline-accent"
          />
          <button
            type="button"
            onClick={() => toast.show(t('nav.aiSoon'))}
            className="h-10 shrink-0 rounded-pill border border-accent px-4 text-sm font-semibold text-accent"
          >
            ✦ {t('nav.aiGuide')}
          </button>
        </form>
        <button
          type="button"
          aria-label={t('nav.language')}
          onClick={() => switchLanguage(i18n.language === 'zh-CN' ? 'en-US' : 'zh-CN')}
          className="text-sm text-ink-2 hover:text-ink"
        >
          {i18n.language === 'zh-CN' ? 'EN' : '中'}
        </button>
        {status === 'authed' && user ? (
          <div className="flex items-center gap-3">
            <span className="text-sm text-ink-2">{user.name}</span>
            <button type="button" className="text-sm text-ink-2 hover:text-ink" onClick={() => void signOut()}>
              {t('nav.logout')}
            </button>
          </div>
        ) : (
          <Link to="/login" className="text-sm font-semibold text-brand">
            {t('nav.login')}
          </Link>
        )}
        <Link to="/cart" aria-label={t('nav.cart')} className="relative text-ink-2 hover:text-ink">
          🛒
        </Link>
      </div>
    </header>
  );
}
```

Footer：深 brand-deep 底、多栏链接（购物指南/配送说明/售后服务/关于好物——静态 i18n 文案）+ 品牌语 `common.appTagline` + 备案占位。Layout：`<Header/><main className="mx-auto max-w-[1240px] px-8 py-8"><Outlet/></main><Footer/>` + 路由变化时 `window.scrollTo(0,0)`（useLocation effect）。

`apps/web/src/router.tsx`：

```tsx
import { Route, Routes } from 'react-router';
import { Layout } from './components/layout/Layout.js';
import { HomePage } from './features/home/HomePage.js';
import { PlpPage } from './features/plp/PlpPage.js';
import { PdpPage } from './features/pdp/PdpPage.js';
import { LoginPage } from './features/auth/LoginPage.js';
import { RegisterPage } from './features/auth/RegisterPage.js';
import { CartStubPage } from './features/stubs/CartStubPage.js';
import { NotFoundPage } from './features/NotFoundPage.js';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/products" element={<PlpPage />} />
        <Route path="/products/:id" element={<PdpPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/cart" element={<CartStubPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
```

> Task 3 落地时 HomePage/PlpPage/PdpPage/LoginPage/RegisterPage 尚不存在——本任务先建**最小占位组件**（各文件 `export function XxxPage(){ return <EmptyState title="…" /> }`），Task 5–7 逐个替换为真实实现。`main.tsx` 包 `<BrowserRouter><QueryClientProvider><AuthProvider><ToastProvider><AppRoutes/></ToastProvider></AuthProvider></QueryClientProvider></BrowserRouter>`（QueryClient 默认配置 `staleTime: 60_000`）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: header 用例 PASS，其余不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): app shell header footer router and auth provider"
```

---

### Task 4: 认证页（登录/注册表单）

**Files:**
- Create: `apps/web/src/api/auth.ts`, `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/RegisterPage.tsx`, `apps/web/test/auth-pages.spec.tsx`
- Modify: `apps/web/src/auth/AuthProvider.tsx`（+signIn/signUp）、`apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（如缺 auth 键则补）

**Interfaces:**
- Consumes: `@gm/shared` 的 `registerSchema`/`loginSchema`/`RegisterInput`/`LoginInput`/`zhCN.errors`/`enUS.errors`
- Produces:
  - `api/auth.ts`：`signUp(input): Promise<{ user: UserPublic; accessToken: string }>`、`signIn(input)`、`signOutReq()`——成功后 `setAccessToken`（refreshToken 永不取用，只走 cookie）
  - `useAuth().signIn(input)` / `signUp(input)`（写回 user + status）
  - 页面：react-hook-form + `zodResolver(loginSchema/registerSchema)`；错误信封码 → `zhCN.errors[code]`/`enUS.errors[code]`（按当前语言）红字展示；成功后回跳 `?redirect=` 或 `/`

- [ ] **Step 1: 写失败测试**

`apps/web/test/auth-pages.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/features/auth/LoginPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { setAccessToken } from '../src/api/client.js';

beforeEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('LoginPage', () => {
  it('校验错误展示；登录成功收尾', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'AUTH_UNAUTHENTICATED' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ) // 启动静默 refresh → 401 → guest 态
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accessToken: 't1', user: { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
    // 空表单 → 字段级 zod 校验错误（aria-invalid）
    await waitFor(() =>
      expect(screen.getByLabelText(/邮箱|email/i)).toHaveAttribute('aria-invalid', 'true'),
    );

    await user.type(screen.getByLabelText(/邮箱|email/i), 'a@b.com');
    await user.type(screen.getByLabelText(/密码|password/i), 'longenough1');
    await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/邮箱|email/i)).not.toHaveAttribute('aria-invalid', 'true'),
    );
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/auth-pages.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`apps/web/src/api/auth.ts`：

```ts
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { apiFetch, setAccessToken } from './client.js';

interface AuthResponse {
  user: UserPublic;
  accessToken: string;
  expiresIn: number;
}

async function handleAuth(path: string, body: RegisterInput | LoginInput): Promise<UserPublic> {
  const res = await apiFetch<AuthResponse>(path, { method: 'POST', json: body });
  setAccessToken(res.accessToken); // refreshToken 只走 gm_rt cookie，不进内存/JS
  return res.user;
}

export const signUp = (input: RegisterInput) => handleAuth('/auth/sign-up', input);
export const signIn = (input: LoginInput) => handleAuth('/auth/sign-in', input);
```

LoginPage（RegisterPage 同构，字段 name/email/password + `registerSchema`）：

```tsx
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { loginSchema, type LoginInput, zhCN, enUS } from '@gm/shared';
import { signIn } from '../../api/auth.js';
import { useAuth } from '../../auth/useAuth.js';
import { ApiError } from '../../api/client.js';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { setUser } = useAuth();
  const { register, handleSubmit, formState, setError } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });
  const dict = i18n.language === 'zh-CN' ? zhCN : enUS;

  return (
    <div className="mx-auto max-w-[400px] py-12">
      <h1 className="mb-6 text-2xl font-bold">{t('auth.loginTitle')}</h1>
      <form
        className="space-y-4"
        onSubmit={handleSubmit(async (input) => {
          try {
            setUser(await signIn(input));
            navigate(params.get('redirect') ?? '/', { replace: true });
          } catch (e) {
            const code = e instanceof ApiError ? e.code : 'INTERNAL_ERROR';
            setError('root', { message: dict.errors[code as keyof typeof dict.errors] ?? dict.errors.INTERNAL_ERROR });
          }
        })}
      >
        <Input label={t('auth.email')} type="email" error={formState.errors.email?.message} {...register('email')} />
        <Input label={t('auth.password')} type="password" error={formState.errors.password?.message} {...register('password')} />
        {formState.errors.root && <p className="text-sm text-danger">{formState.errors.root.message}</p>}
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          {t('auth.submitLogin')}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-ink-2">
        <Link to="/register" className="text-brand">{t('auth.toRegister')}</Link>
      </p>
    </div>
  );
}
```

AuthProvider 补 `setUser` 暴露与 `signIn`/`signUp` 包装（调 `api/auth.ts` 后写状态）。`useAuth()` 契约相应扩展：`{ user, status, setUser, signIn, signUp, signOut }`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: auth 用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): login and register pages with envelope error display"
```

---

### Task 5: 首页（Banner + 分类行 + 商品区块 + AI 横幅）

**Files:**
- Create: `apps/web/src/api/catalog.ts`, `apps/web/src/components/catalog/ProductCard.tsx`, `apps/web/src/features/home/HomePage.tsx`, `apps/web/test/home.spec.tsx`
- Modify: `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（home 段：heroTitle/heroSub/heroCta/sectionNew/sectionHot/bannerAiTitle/bannerAiSub/bannerAiCta 等）

**Interfaces:**
- Consumes: `GET /api/categories`（`CategoryNode[]`）、`GET /api/products`（`{items,total,page,limit}`）
- Produces（Task 6/7 复用）:
  - `api/catalog.ts`：`useCategories(): UseQueryResult<CategoryNode[]>`、`useProducts(params: ProductListQuery): UseQueryResult<{items: ProductListItem[]; total: number; page: number; limit: number}>`、`useProduct(id)`（TanStack Query hooks，`queryKey` 含参数）
  - `<ProductCard product={ProductListItem} />`（图 4:5、标题 clamp-2、规格副文案（首个 sku.specName）、`<Price value={minPrice}/>`、销量占位灰字；图右上悬浮 ♡ **不渲染**（M7））

- [ ] **Step 1: 写失败测试**

`apps/web/test/home.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomePage } from '../src/features/home/HomePage.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const sample = {
  id: 'p1', categoryId: 'c1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤', en: 'soft' },
  images: [{ id: 'i1', url: 'https://img/x.jpg', sort: 0 }],
  skus: [{ id: 's1', specName: '奶油白/1.8m', price: 399, stock: 10, skuCode: 'BD-1' }],
  minPrice: 399, maxPrice: 399, createdAt: '2026-11-01T00:00:00.000Z',
};

beforeEach(() => vi.restoreAllMocks());

describe('HomePage', () => {
  it('渲染 hero、分类行与商品卡', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/categories')) {
        return Response.json([{ id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] }]);
      }
      return Response.json({ items: [sample], total: 1, page: 1, limit: 8 });
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ToastProvider>
            <HomePage />
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/秋冬生活节|Autumn/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(screen.getByText('家居')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/home.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`apps/web/src/api/catalog.ts`：

```ts
import { useQuery } from '@tanstack/react-query';
import type { CategoryNode, ProductListItem, ProductListQuery, ProductPublic } from '@gm/shared';
import { apiFetch } from './client.js';

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<CategoryNode[]>('/categories'),
    staleTime: 5 * 60_000,
  });
}

export function useProducts(params: ProductListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.minPrice !== undefined) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) qs.set('maxPrice', String(params.maxPrice));
  qs.set('sort', params.sort);
  return useQuery({
    queryKey: ['products', params],
    queryFn: () => apiFetch<{ items: ProductListItem[]; total: number; page: number; limit: number }>(`/products?${qs}`),
    staleTime: 60_000,
  });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: ['product', id],
    queryFn: () => apiFetch<ProductPublic>(`/products/${id}`),
    enabled: id.length > 0,
  });
}
```

HomePage 从上到下（文案全部走 i18n）：
1. **Hero**：brand-soft/暖色大横幅 + `heroTitle`（如「秋冬生活节」）+ `heroSub` + CTA `<Button>` → `/products`
2. **分类导航行**：`useCategories()` → 6 个圆形图标 + 中英名（`nameI18n.zh` 主 + `en` 小字），点击 → `/products?categoryId=`
3. **「今日热销」**：`useProducts({ page:1, limit:8, sort:'newest' })` → 4 列 `ProductCard` 网格（数据不足时以 `EmptyState`/骨架占位，不硬造商品）
4. **AI 导购横幅**：brand 底通栏 + 文案 + 示例 chips + CTA 按钮（`toast.show(t('nav.aiSoon'))`）
5. 加载态用 `<Spinner/>`，错误态 `<EmptyState title={t('common.retry')} action={<Button onClick={refetch}/>} />`

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: home 用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): home page with categories and product sections"
```

---

### Task 6: 商品列表页 PLP（筛选/排序/搜索双 tab/分页）

**Files:**
- Create: `apps/web/src/features/plp/PlpPage.tsx`, `.../FilterSidebar.tsx`, `.../SortBar.tsx`, `.../SearchTabs.tsx`, `.../Pagination.tsx`, `apps/web/test/plp-page.spec.tsx`
- Modify: `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（plp 段）

**Interfaces:**
- Consumes: `useProducts`/`useCategories`；URL searchParams 作为唯一状态源：`q`/`categoryId`/`minPrice`/`maxPrice`/`sort`/`page`
- Produces: PLP 页（M3 前端不复用其组件，但 ProductCard/查询 hooks 复用）；`sort ∈ newest|price_asc|price_desc`（后端枚举）
- 行为：筛选变更 → 更新 searchParams 并重置 `page=1`；搜索框回车 → `q`；**双 tab**：「传统搜索」激活展示结果、「AI 导购」tab 展示占位面板（「AI 导购将在里程碑 6 开放」+ 示例 chips，不可提交）；价格快捷段 `¥0-100/100-300/300+` + 自定义 min/max 输入（提交才生效，且 `minPrice<=maxPrice`）；空结果 → `EmptyState`

- [ ] **Step 1: 写失败测试**

`apps/web/test/plp-page.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlpPage } from '../src/features/plp/PlpPage.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const sample = {
  id: 'p1', categoryId: 'c1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤', en: 'soft' },
  images: [{ id: 'i1', url: 'https://img/x.jpg', sort: 0 }],
  skus: [{ id: 's1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }],
  minPrice: 399, maxPrice: 399, createdAt: '2026-11-01T00:00:00.000Z',
};

beforeEach(() => vi.restoreAllMocks());

function renderPlp(initial = '/products') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <Routes>
            <Route path="/products" element={<PlpPage />} />
          </Routes>
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('PlpPage', () => {
  it('渲染商品与总数；AI tab 为占位', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/categories')) {
        return Response.json([{ id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] }]);
      }
      return Response.json({ items: [sample], total: 128, page: 1, limit: 12 });
    });
    renderPlp();
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(screen.getByText(/128/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: /AI/i }));
    expect(screen.getByText(/里程碑 6|milestone 6/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/plp-page.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`PlpPage`：`useSearchParams()` 解析参数 → `useProducts({...})`；布局 = 面包屑（首页 / 全部好物或分类名）+ 左 `FilterSidebar`（240px）+ 右（标题 + `共 N 件` + `SortBar` + `SearchTabs` + 网格 + `Pagination`）。
- `FilterSidebar`：`useCategories()` 渲染分类树（两级、点选写 `categoryId`）；价格快捷段三档 + 自定义区间表单（本地 state，「确定」写 URL）；「仅看有货」开关**不渲染**（后端无该参数，防假功能）。
- `SortBar`：`<Select>`（综合/价格↑/价格↓ → `newest|price_asc|price_desc`）。
- `SearchTabs`：tablist 两 tab（role="tab"），AI 面板占位。
- `Pagination`：`ceil(total/limit)` 页码 + 上/下页，写 `page`。
- 网格 3 列 `ProductCard`；`isPending` → Spinner；`isError` → EmptyState + 重试。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: plp 用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): product list page with filters sort and search tabs"
```

---

### Task 7: 商品详情页 PDP（图廊 + SKU 选择器 + 加购）

**Files:**
- Create: `apps/web/src/features/pdp/PdpPage.tsx`, `.../ImageGallery.tsx`, `.../SkuSelector.tsx`, `.../ProductTabs.tsx`, `apps/web/test/sku-selector.spec.tsx`, `apps/web/test/pdp-page.spec.tsx`
- Modify: `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（pdp 段：inStock/stockUnit/lowStock/oot/addToCart/buyNow/tabDesc/tabSpec/tabReviews/color/size 等，对照 prototype 文案）

**Interfaces:**
- Consumes: `useProduct`；`apiFetchAuthed`（`POST /api/cart/items`，M3 后端已就绪）；`useAuth`
- Produces: `<SkuSelector skus={SkuPublic[]} value={skuId|null} onChange/>`（详见行为规则）
- **SKU 选择器规则（后端 `specName` 是单字符串，本页把它解释为维度）**：按 `/` 切分 `specName`（如 `奶油白/1.8m` → 维度 0「奶油白」、维度 1「1.8m」；单段如 `标准套装` → 单维度）。每维度渲染一排 chip；已选维度组合能唯一映射到某个 sku 则选中该 sku；组合不存在的 chip 置灰 disabled。维度标签：段数≥2 时依次为 `color`/`size`（i18n），其余用 `specName`。**全选完**才显示价格/库存（选中 sku 的 `price`/`stock`）。
- 库存行：`stock>10` → `inStock · stockUnit(N)`（绿）；`1..10` → `lowStock(N)`（danger）；`0` → `oot` 补货中（灰），加购按钮 disabled。
- 加购：数量（`QuantityStepper`，max=min(99,stock)）+ `<Button>`「加入购物车」→ `POST /api/cart/items { skuId, quantity }` 成功 `toast`；guest → `navigate('/login?redirect=/products/:id')`；「立即购买」按钮**不渲染**（结算页 M3）。
- `ProductTabs`：商品详情（`descriptionI18n` 当前语言文本）/ 规格参数（表格：规格名/价格/库存/编码）/ 用户评价（占位「评价功能开发中」）。

- [ ] **Step 1: 写失败测试**

`apps/web/test/sku-selector.spec.tsx`：

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SkuSelector } from '../src/features/pdp/SkuSelector.js';

const skus = [
  { id: 's1', specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'A' },
  { id: 's2', specName: '奶油白/2.0m', price: 459, stock: 0, skuCode: 'B' },
  { id: 's3', specName: '雾霾蓝/1.8m', price: 399, stock: 3, skuCode: 'C' },
];

describe('SkuSelector', () => {
  it('维度选择解析 sku；无货组合 disabled', async () => {
    const onChange = vi.fn();
    render(<SkuSelector skus={skus} value={null} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(onChange).toHaveBeenLastCalledWith('s1');

    // 奶油白 + 2.0m 有 sku 但 stock=0：可选中后展示「补货中」；雾霾蓝+2.0m 无 sku → disabled
    expect(screen.getByRole('radio', { name: '2.0m' })).toBeEnabled();
    expect(screen.queryByRole('radio', { name: '雾霾蓝/2.0m' })).not.toBeInTheDocument();
  });
});
```

> 语义核对：chip 为「维度值」radio；`onChange` 回传唯一命中 sku 的 id；组合不存在的**维度值**在当前选择下 disabled。实现时按此细化（如先选「奶油白」后「雾霾蓝」仍可换选；先选「2.0m」则只有 s2 命中）。测试断言以实现的精确角色/名称为准，意图锁定：选择解析、无 sku 组合不可选。

`apps/web/test/pdp-page.spec.tsx`：mock `/api/products/p1` 返回三 sku 商品；断言标题/价格渲染、选完 sku 后库存行出现、guest 点「加入购物车」跳转 `/login`（MemoryRouter 内渲染 login 路由断言文本）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/sku-selector.spec.tsx test/pdp-page.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`SkuSelector` 核心算法：

```ts
export function resolveSku(skus: SkuPublic[], selection: (string | null)[]): SkuPublic | null {
  const dims = selection.filter((s): s is string => s !== null);
  if (dims.length !== (skus[0]?.specName.split('/').length ?? 0)) return null;
  const joined = dims.join('/');
  return skus.find((s) => s.specName === joined) ?? null;
}
```

（组件渲染各维度 chip 行：`available(value, dimIndex)` = 存在某 sku 以该值在该维度且其余已选维度匹配；`aria-checked` 表达选中。）`PdpPage`：面包屑 + 两栏（左 `ImageGallery`（主图 + 缩略竖列，点选切换）+ 右购买区（标题 + 英文副标 + `<Price>` + `SkuSelector` + 库存行 + 数量 + 加购按钮 + 配送信息条「包邮 · 48 小时发货 · 7 天无理由」））+ `ProductTabs` 通栏。加载/错误态同 PLP。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): product detail page with sku selector and add-to-cart"
```

---

### Task 8: README + 全量回归

**Files:**
- Modify: `README.md`（新增「前端（apps/web）」启动段）, `turbo.json`（确认 web 的 build/test/lint 任务已纳入 pipeline）
- Test: 回归即验收（lint + typecheck + test + build 四绿）

**Interfaces:**
- Produces: 文档化的启动流程；`pnpm test`（turbo）覆盖 shared + api + web 三包

- [ ] **Step 1: README 增补**

在现有 README 的启动步骤后追加：

```markdown
## 前端（apps/web）

```powershell
pnpm --filter @gm/shared build
pnpm --filter @gm/web dev     # http://localhost:5173（API 已放行该源）
```

- 演示：首页浏览 → 分类/搜索进 PLP → PDP 选规格加购（需登录；登录页用 seed 账号 `demo@goodthings.market` / `<见 .env 的 SEED_DEMO_PASSWORD>`）。
- 语言切换在顶栏（中/EN），偏好存 localStorage。
- AI 导购入口为占位（里程碑 6 开放）；收藏、评价、优惠为二期元素，首版隐藏/占位。
```

- [ ] **Step 2: 全量回归**

Run:
```powershell
pnpm --filter @gm/shared build
pnpm --filter @gm/web exec tsc --noEmit
node "C:\Users\11611\AppData\Local\npm-global\node_modules\pnpm\bin\pnpm.mjs" test
node "C:\Users\11611\AppData\Local\npm-global\node_modules\pnpm\bin\pnpm.mjs" lint
node "C:\Users\11611\AppData\Local\npm-global\node_modules\pnpm\bin\pnpm.mjs" build
```
Expected: shared 7、api 82、web 全部 PASS；tsc 无错；lint 无错；build 产物生成（`apps/web/dist`）。

- [ ] **Step 3: Commit**

```bash
git add README.md turbo.json
git commit -m "feat: web startup docs and monorepo regression wiring"
```

---

## Self-Review 记录

- **Spec 覆盖**：§2 版本基线（Global Constraints 首条）✓；§10 i18n（双语 + 键同步 + 持久化）✓；§11 买家端页面（首页/列表/详情 + 登录注册）✓；§13 测试（Vitest+RTL、Playwright 后补）✓。M2 里程碑范围「商品/分类/SKU + 买家端列表/详情（i18n 同步搭好）」由 Task 5–7 交付，地基（T1–T4）是其前置。购物车/订单/支付/后台按计划头注明归后续里程碑计划。
- **占位符扫描**：无 TBD/TODO。Task 3 的路由骨架引用了 Task 5–7 的页面组件——已写明「本任务先建最小占位组件」，是显式指令；Task 4 的测试注释注明启动 refresh mock 需 401，是显式测试指引。
- **类型一致性**：`apiFetch/apiFetchAuthed/ApiError/setAccessToken/tryRefresh`（T1）被 T3/T4/T7 调用签名一致；`useCategories/useProducts/useProduct`（T5 定义）被 T6/T7 复用；`useAuth()` 契约在 T3 定义、T4 扩展（`setUser/signIn/signUp`）并在 T4 的 Produces 中显式声明；`SkuPublic` 来自 `@gm/shared`（T7 用其 `specName/price/stock/id/skuCode` 字段）；`QuantityStepper` 的 `aria-label="increase|decrease"` 与 T2 测试一致。
- **已知取舍**（记录不实现）：PLP「仅看有货」开关不渲染（后端无参数）；PDP 维度标签只区分两段（color/size），三段以上商品用 `规格 N` 兜底（seed 均为 1–2 段）；购物车角标固定 0（M3 接真数据）；`sentry/埋点` 不在本计划（M6 AnalyticsEvent 统一处理）。
