# Milestone 1: Monorepo 脚手架 + Prisma 数据层 + 认证后端 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭好 pnpm monorepo（shared/api 双包 + docker Postgres），建成 Prisma 7 全量数据模型，并交付完整认证后端（注册/登录/refresh 轮换/登出），全部测试绿。

**Architecture:** pnpm + Turborepo 单仓；`packages/shared` 放 Zod schema/错误码/i18n 词条，`apps/api` 是 NestJS 12（ESM）应用。认证用 `@nestjs/authentication` 0.1.5 的 TokenService（JWT access + refresh 轮换家族），外面包一层 `AuthFacade` 防腐层；refresh token 落 Postgres（自实现 `RefreshTokenStore` 并过官方契约测试），access token 放响应体、refresh token 放 httpOnly cookie。校验走 Nest 12 原生 `StandardSchemaValidationPipe`（Zod 直接进 `@Body({ schema })`），错误统一 `{ code, message, details? }` 信封。

**Tech Stack:** Node.js 22 LTS、pnpm workspaces + Turborepo、TypeScript 5.9（ESM/NodeNext）、NestJS 12.4.x、@nestjs/authentication 0.1.5（锁定）、Prisma 7.x（`prisma-client` generator + `@prisma/adapter-pg`）、PostgreSQL 16（docker）、Zod 4、Vitest 2（全局，含 API 测试 + supertest）、ESLint 9 flat config + Prettier 3。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（本计划实现其里程碑 1；Web 前端与商品模块属里程碑 2 计划）

## Global Constraints

- Node.js 22 LTS（≥22.12，NestJS 12 要求 20.19+ 或 22.12+）；包管理只用 pnpm。
- 全部包 `"type": "module"`；TS `module`/`moduleResolution` = `NodeNext`；**相对 import 必须带 `.js` 后缀**（如 `./user.js`）。
- 依赖版本：`@nestjs/common|core|platform-express` `^12.4.0`；`@nestjs/authentication` **精确** `0.1.5`（防腐层兜底其 API 变动）；`prisma`/`@prisma/client`/`@prisma/adapter-pg` `^7`；`zod` `^4`；不引入 class-validator/class-transformer、Passport、Redis、消息队列。
- Prisma 7 约定：generator 用 `prisma-client`（必填 `output`，产物是 `.ts`）；datasource 块只写 `provider = "postgresql"`，连接串在 `prisma.config.ts`；客户端 `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`；`.gitignore` 含 `**/generated/prisma`。
- 认证约定：access token 只放响应体（前端存内存，本计划不含前端）；refresh token 只放 httpOnly cookie `gm_rt`（path=`/api/auth`），响应体绝不出现 refreshToken。密码哈希只用包内置 `PasswordHasher`（scrypt），不自调参、不引 bcrypt。
- 校验只用 Zod（Standard Schema）；错误响应统一信封 `{ code, message, details? }`，错误码常量在 `packages/shared`。
- i18n：`packages/shared/locales` 下 zh-CN/en-US 词条键必须同步（有测试守卫）；后端只发 code。
- 测试：Vitest（`globals: true`）；API 测试用真实 Postgres 测试库 `goodthings_test`（globalSetup 自动建库 + `prisma migrate deploy`），每用例前 TRUNCATE；LLM/外部服务不在本里程碑。
- 每个 task 以测试绿 + git commit 结束（conventional commits：`feat:`/`test:`/`chore:`）。
- 命令在仓库根执行，PowerShell 兼容（不用 heredoc / bash 语法）。

---

## File Structure

```
GoodthingsMarket/
├── package.json                  # 根：scripts + devDeps（turbo/eslint/prettier/typescript）
├── pnpm-workspace.yaml           # apps/* + packages/*
├── turbo.json                    # build/test/lint 任务图
├── tsconfig.base.json            # strict + NodeNext + ES2023
├── eslint.config.mjs             # ESLint 9 flat（typescript-eslint）
├── .prettierrc
├── .gitignore                    # node_modules/dist/generated/.env
├── .env.example                  # DATABASE_URL/TEST_DATABASE_URL/JWT_SECRET/JWT_ISSUER/JWT_AUDIENCE/PORT
├── docker-compose.yml            # postgres:16-alpine，库 goodthings，healthcheck
├── packages/shared/
│   ├── package.json              # @gm/shared
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   └── src/
│       ├── index.ts              # 汇总导出
│       ├── errors.ts             # ErrorCodes 常量 + ErrorEnvelope 类型
│       ├── schemas/auth.ts       # registerSchema/loginSchema/userSchema + 推导类型
│       ├── schemas/common.ts     # I18nTextSchema（{zh,en}）
│       └── locales/{zh-CN,en-US}.ts  # i18n 词条（骨架）
└── apps/api/
    ├── package.json              # @gm/api
    ├── tsconfig.json
    ├── vitest.config.ts
    ├── nest-cli.json
    ├── prisma.config.ts          # defineConfig + env('DATABASE_URL')
    ├── prisma/
    │   ├── schema.prisma         # 全量数据模型（见 Task 4）
    │   └── seed.ts               # 管理员 + 演示账号
    ├── test/
    │   ├── global-setup.ts       # 建测试库 + migrate deploy
    │   ├── setup-env.ts          # 测试环境变量
    │   ├── db.ts                 # createTestPrisma/resetDb
    │   ├── health.e2e-spec.ts
    │   ├── auth.e2e-spec.ts
    │   └── refresh-token.store.spec.ts
    └── src/
        ├── main.ts               # bootstrap + cookieParser + pipes/filters + CORS
        ├── app.module.ts
        ├── env.ts                # 读取并校验环境变量
        ├── prisma/{prisma.module.ts,prisma.service.ts}
        ├── common/{error-envelope.filter.ts,validation.ts}
        ├── users/{users.module.ts,users.repository.ts}
        └── auth/
            ├── auth.facade.ts        # 接口 + AUTH_FACADE token + DTO
            ├── auth.service.ts       # AuthFacade 实现
            ├── auth.module.ts
            ├── auth.controller.ts
            ├── credentials.service.ts
            ├── jwt-auth.provider.ts  # JwtBearerProvider
            ├── refresh-token.store.ts# PrismaRefreshTokenStore
            └── cookies.ts            # gm_rt cookie 读写
```

---

### Task 1: Monorepo 基础设施

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.gitignore`, `.env.example`, `docker-compose.yml`

**Interfaces:**
- Consumes: 无（全新仓库）
- Produces: workspace 结构 `apps/*` + `packages/*`；Postgres 16 容器（user/pass `gm`/`gm`，db `goodthings`，宿主 5432）；`.env` 键 `DATABASE_URL`/`TEST_DATABASE_URL`/`JWT_SECRET`/`JWT_ISSUER`/`JWT_AUDIENCE`/`PORT`（后续 task 直接 `process.env` 读取）

- [ ] **Step 1: 创建根配置文件**

`package.json`：

```json
{
  "name": "goodthings-market",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@9.15.0",
  "engines": { "node": ">=22.12" },
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "lint": "turbo run lint",
    "db:up": "docker compose up -d",
    "db:down": "docker compose down"
  },
  "devDependencies": {
    "typescript": "^5.9.0",
    "turbo": "^2.3.0",
    "eslint": "^9.18.0",
    "@eslint/js": "^9.18.0",
    "typescript-eslint": "^8.20.0",
    "prettier": "^3.4.0",
    "eslint-config-prettier": "^10.0.0"
  }
}
```

`pnpm-workspace.yaml`：

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

`turbo.json`：

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
    "test": { "dependsOn": ["^build"] },
    "lint": {}
  }
}
```

`tsconfig.base.json`：

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "sourceMap": true,
    "resolveJsonModule": true
  }
}
```

`eslint.config.mjs`：

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  { ignores: ['**/dist/**', '**/generated/**', 'node_modules/**'] },
);
```

`.prettierrc`：

```json
{ "singleQuote": true, "semi": true, "printWidth": 100, "trailingComma": "all" }
```

`.gitignore`（注意含 Prisma 7 生成物与 .env）：

```
node_modules/
dist/
coverage/
**/generated/prisma/
.env
*.log
```

`.env.example`：

```
DATABASE_URL=postgresql://gm:gm@localhost:5432/goodthings
TEST_DATABASE_URL=postgresql://gm:gm@localhost:5432/goodthings_test
JWT_SECRET=
JWT_ISSUER=goodthings-market
JWT_AUDIENCE=web
PORT=3000
```

`docker-compose.yml`：

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: gm
      POSTGRES_PASSWORD: gm
      POSTGRES_DB: goodthings
    ports:
      - '5432:5432'
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U gm']
      interval: 5s
      timeout: 3s
      retries: 10
volumes:
  pgdata:
```

- [ ] **Step 2: 安装依赖并启动数据库**

Run: `pnpm install; docker compose up -d`
Expected: 依赖装好；`docker compose ps` 显示 postgres healthy。

- [ ] **Step 3: 复制 .env 并验证连通**

Run: `Copy-Item .env.example .env; docker compose exec postgres psql -U gm -d goodthings -c "SELECT 1;"`
Expected: 返回 `1` 一行。

- [ ] **Step 4: Commit**

```bash
git add package.json pnpm-workspace.yaml turbo.json tsconfig.base.json eslint.config.mjs .prettierrc .gitignore .env.example docker-compose.yml pnpm-lock.yaml
git commit -m "chore: monorepo scaffold with pnpm/turbo and docker postgres"
```

---

### Task 2: packages/shared — 错误信封、Auth Zod schema、i18n 骨架

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`, `packages/shared/src/{index.ts,errors.ts,schemas/common.ts,schemas/auth.ts,locales/zh-CN.ts,locales/en-US.ts}`
- Test: `packages/shared/src/schemas/auth.spec.ts`, `packages/shared/src/locales/locales.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 workspace
- Produces（后续 task 依赖这些精确导出）:
  - `ErrorCodes`：`{ VALIDATION_FAILED, AUTH_EMAIL_TAKEN, AUTH_INVALID_CREDENTIALS, AUTH_REFRESH_INVALID, AUTH_UNAUTHENTICATED, AUTH_FORBIDDEN, INTERNAL_ERROR }`（`as const`）
  - `type ErrorEnvelope = { code: string; message: string; details?: unknown }`
  - `registerSchema`：`{ email, password(8~128), name(1~50) }`；`type RegisterInput`
  - `loginSchema`：`{ email, password }`；`type LoginInput`
  - `userSchema`/`type UserPublic`：`{ id, email, name, role: 'CUSTOMER'|'ADMIN', createdAt: string }`
  - `I18nTextSchema`：`{ zh: string, en: string }`
  - `zhCN` / `enUS` 词条对象（键同步）

- [ ] **Step 1: 写失败测试**

`packages/shared/src/schemas/auth.spec.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema, userSchema } from './auth.js';

describe('registerSchema', () => {
  it('接受合法输入并去掉多余字段', () => {
    const parsed = registerSchema.parse({
      email: 'a@b.com',
      password: 'longenough1',
      name: 'Alice',
      extra: 'x',
    });
    expect(parsed).toEqual({ email: 'a@b.com', password: 'longenough1', name: 'Alice' });
  });

  it.each([
    [{ email: 'bad', password: 'longenough1', name: 'A' }],
    [{ email: 'a@b.com', password: 'short', name: 'A' }],
    [{ email: 'a@b.com', password: 'longenough1', name: '' }],
  ])('拒绝非法输入 %#', (input) => {
    expect(() => registerSchema.parse(input)).toThrow();
  });
});

describe('loginSchema', () => {
  it('接受 email+password', () => {
    expect(loginSchema.parse({ email: 'a@b.com', password: 'x' })).toEqual({
      email: 'a@b.com',
      password: 'x',
    });
  });
});

describe('userSchema', () => {
  it('接受 UserPublic 形状', () => {
    expect(() =>
      userSchema.parse({
        id: 'c1',
        email: 'a@b.com',
        name: 'A',
        role: 'CUSTOMER',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).not.toThrow();
  });
});
```

`packages/shared/src/locales/locales.spec.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { enUS } from './en-US.js';
import { zhCN } from './zh-CN.js';

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('i18n locales', () => {
  it('zh-CN 与 en-US 键集合一致', () => {
    expect(new Set(keys(zhCN))).toEqual(new Set(keys(enUS)));
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/shared exec vitest run`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 shared 包**

`packages/shared/package.json`：

```json
{
  "name": "@gm/shared",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "lint": "eslint src"
  },
  "dependencies": { "zod": "^4.0.0" },
  "devDependencies": { "vitest": "^2.1.0", "typescript": "^5.9.0", "eslint": "^9.18.0", "typescript-eslint": "^8.20.0" }
}
```

`packages/shared/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src/**/*.ts"]
}
```

`packages/shared/vitest.config.ts`：

```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { globals: true, environment: 'node', include: ['src/**/*.spec.ts'] } });
```

`packages/shared/src/errors.ts`：

```ts
export const ErrorCodes = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  AUTH_EMAIL_TAKEN: 'AUTH_EMAIL_TAKEN',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  AUTH_UNAUTHENTICATED: 'AUTH_UNAUTHENTICATED',
  AUTH_FORBIDDEN: 'AUTH_FORBIDDEN',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export interface ErrorEnvelope {
  code: ErrorCode | string;
  message: string;
  details?: unknown;
}
```

`packages/shared/src/schemas/common.ts`：

```ts
import { z } from 'zod';

export const I18nTextSchema = z.object({ zh: z.string(), en: z.string() });
export type I18nText = z.infer<typeof I18nTextSchema>;
```

`packages/shared/src/schemas/auth.ts`：

```ts
import { z } from 'zod';

export const registerSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(50),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({ email: z.email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginSchema>;

export const userSchema = z.object({
  id: z.string(),
  email: z.email(),
  name: z.string(),
  role: z.enum(['CUSTOMER', 'ADMIN']),
  createdAt: z.string(),
});
export type UserPublic = z.infer<typeof userSchema>;
```

`packages/shared/src/locales/zh-CN.ts`：

```ts
export const zhCN = {
  common: { appName: '好物集市', loading: '加载中…', submit: '提交', cancel: '取消' },
  auth: {
    login: '登录', register: '注册', logout: '退出登录', email: '邮箱', password: '密码',
    name: '昵称', loginTitle: '登录账号', registerTitle: '创建账号',
    invalidCredentials: '邮箱或密码错误', emailTaken: '该邮箱已注册', refreshInvalid: '登录已过期，请重新登录',
  },
  errors: {
    VALIDATION_FAILED: '输入有误', AUTH_EMAIL_TAKEN: '该邮箱已注册',
    AUTH_INVALID_CREDENTIALS: '邮箱或密码错误', AUTH_REFRESH_INVALID: '登录已过期，请重新登录',
    AUTH_UNAUTHENTICATED: '请先登录', AUTH_FORBIDDEN: '没有权限', INTERNAL_ERROR: '服务器开小差了',
  },
} as const;
```

`packages/shared/src/locales/en-US.ts`（键必须与 zh-CN 完全一致）：

```ts
export const enUS = {
  common: { appName: 'Goodthings Market', loading: 'Loading…', submit: 'Submit', cancel: 'Cancel' },
  auth: {
    login: 'Log in', register: 'Sign up', logout: 'Log out', email: 'Email', password: 'Password',
    name: 'Name', loginTitle: 'Log in to your account', registerTitle: 'Create an account',
    invalidCredentials: 'Invalid email or password', emailTaken: 'Email already registered', refreshInvalid: 'Session expired, please log in again',
  },
  errors: {
    VALIDATION_FAILED: 'Invalid input', AUTH_EMAIL_TAKEN: 'Email already registered',
    AUTH_INVALID_CREDENTIALS: 'Invalid email or password', AUTH_REFRESH_INVALID: 'Session expired, please log in again',
    AUTH_UNAUTHENTICATED: 'Please log in', AUTH_FORBIDDEN: 'No permission', INTERNAL_ERROR: 'Something went wrong',
  },
} as const;
```

`packages/shared/src/index.ts`：

```ts
export * from './errors.js';
export * from './schemas/common.js';
export * from './schemas/auth.js';
export { zhCN } from './locales/zh-CN.js';
export { enUS } from './locales/en-US.js';
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared exec vitest run`
Expected: PASS（schema 5 用例 + locale 1 用例）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared
git commit -m "feat(shared): error envelope, auth zod schemas, bilingual locale skeleton"
```

---

### Task 3: apps/api 骨架 — Nest 12 ESM + 错误信封 + /health

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/nest-cli.json`, `apps/api/vitest.config.ts`, `apps/api/src/{main.ts,app.module.ts,env.ts}`, `apps/api/src/common/{error-envelope.filter.ts,validation.ts}`, `apps/api/src/health.controller.ts`
- Test: `apps/api/test/setup-env.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Consumes: `@gm/shared` 的 `ErrorCodes`/`ErrorEnvelope`
- Produces:
  - HTTP `GET /api/health` → `200 { status: 'ok' }`
  - `validationExceptionFactory(issues)`（common/validation.ts）：Zod issues → `BadRequestException({ code: VALIDATION_FAILED, message, details })`
  - `ErrorEnvelopeFilter`（全局）：任何异常 → `{ code, message, details? }`
  - main.ts 已挂：`cookieParser()`、`StandardSchemaValidationPipe`、`ErrorEnvelopeFilter`、CORS(`http://localhost:5173`, credentials)、前缀 `api`

- [ ] **Step 1: 写失败测试**

`apps/api/test/setup-env.ts`（所有 api 测试共享）：

```ts
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long-0000';
process.env.JWT_ISSUER ??= 'goodthings-market';
process.env.JWT_AUDIENCE ??= 'web';
process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgresql://gm:gm@localhost:5432/goodthings_test';
```

`apps/api/test/health.e2e-spec.ts`：

```ts
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { StandardSchemaValidationPipe } from '@nestjs/common';

describe('health', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });
  afterAll(() => app.close());

  it('GET /api/health → { status: "ok" }', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/health.e2e-spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现骨架**

`apps/api/package.json`：

```json
{
  "name": "@gm/api",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "lint": "eslint src test",
    "prisma:generate": "prisma generate",
    "prisma:migrate": "prisma migrate dev",
    "seed": "tsx prisma/seed.ts"
  },
  "dependencies": {
    "@gm/shared": "workspace:*",
    "@nestjs/common": "^12.4.0",
    "@nestjs/core": "^12.4.0",
    "@nestjs/platform-express": "^12.4.0",
    "@nestjs/authentication": "0.1.5",
    "@prisma/client": "^7.0.0",
    "@prisma/adapter-pg": "^7.0.0",
    "pg": "^8.13.0",
    "cookie-parser": "^1.4.7",
    "dotenv": "^16.4.0",
    "reflect-metadata": "^0.2.2",
    "rxjs": "^7.8.0",
    "zod": "^4.0.0"
  },
  "devDependencies": {
    "@types/cookie-parser": "^1.4.8",
    "@types/express": "^5.0.0",
    "@types/node": "^22.10.0",
    "@types/supertest": "^6.0.2",
    "prisma": "^7.0.0",
    "supertest": "^7.0.0",
    "tsx": "^4.19.0",
    "typescript": "^5.9.0",
    "vitest": "^2.1.0",
    "eslint": "^9.18.0",
    "typescript-eslint": "^8.20.0"
  }
}
```

`apps/api/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": ".",
    "emitDecoratorMetadata": true,
    "experimentalDecorators": true,
    "types": ["node"]
  },
  "include": ["src/**/*.ts", "prisma/**/*.ts"]
}
```

`apps/api/nest-cli.json`：

```json
{ "$schema": "https://json.schemastore.org/nest-cli", "collection": "@nestjs/schematics", "sourceRoot": "src" }
```

`apps/api/vitest.config.ts`：

```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
```

`apps/api/src/env.ts`：

```ts
export function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env ${name}`);
  return v;
}
```

`apps/api/src/common/validation.ts`：

```ts
import { BadRequestException } from '@nestjs/common';
import { ErrorCodes, type ErrorEnvelope } from '@gm/shared';

export function validationExceptionFactory(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const details = issues.map((i) => ({ path: i.path.map(String), message: i.message }));
  const body: ErrorEnvelope = {
    code: ErrorCodes.VALIDATION_FAILED,
    message: details.map((d) => `${d.path.join('.') || '(root)'}: ${d.message}`).join('; '),
    details,
  };
  return new BadRequestException(body);
}
```

`apps/api/src/common/error-envelope.filter.ts`：

```ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorCodes, type ErrorEnvelope } from '@gm/shared';

@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorEnvelopeFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const body: ErrorEnvelope =
        typeof raw === 'object' && raw !== null && 'code' in raw
          ? (raw as ErrorEnvelope)
          : {
              code: status === HttpStatus.UNAUTHORIZED ? ErrorCodes.AUTH_UNAUTHENTICATED : ErrorCodes.VALIDATION_FAILED,
              message: exception.message,
            };
      res.status(status).json(body);
      return;
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: ErrorCodes.INTERNAL_ERROR,
      message: 'Internal server error',
    } satisfies ErrorEnvelope);
  }
}
```

`apps/api/src/health.controller.ts`：

```ts
import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok' };
  }
}
```

`apps/api/src/app.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';

@Module({ controllers: [HealthController] })
export class AppModule {}
```

`apps/api/src/main.ts`：

```ts
import 'dotenv/config';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { ErrorEnvelopeFilter } from './common/error-envelope.filter.js';
import { validationExceptionFactory } from './common/validation.js';
import { env } from './env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableCors({ origin: 'http://localhost:5173', credentials: true });
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
  app.useGlobalFilters(new ErrorEnvelopeFilter());
  await app.listen(Number(env('PORT', '3000')));
}
bootstrap();
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run test/health.e2e-spec.ts`
Expected: PASS 1 用例。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): nest 12 esm skeleton with error envelope and health endpoint"
```

---

### Task 4: Prisma 7 数据层 — 全量 schema + PrismaService

**Files:**
- Create: `apps/api/prisma.config.ts`, `apps/api/prisma/schema.prisma`, `apps/api/src/prisma/{prisma.module.ts,prisma.service.ts}`, `apps/api/test/{global-setup.ts,db.ts}`
- Test: `apps/api/test/db.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `DATABASE_URL`/`TEST_DATABASE_URL`
- Produces（后续 task 依赖）:
  - `PrismaService extends PrismaClient`（injectable，`PrismaModule` 全局导出）——模型：`User/Address/Category/Product/ProductImage/ProductSku/Cart/CartItem/Order/OrderItem/OrderStatusHistory/Payment/AnalyticsEvent/RefreshToken/RevokedTokenFamily`，枚举 `Role/ProductStatus/OrderStatus/PaymentProvider/PaymentStatus/OrderOperator/AnalyticsEventType/AnalyticsSource`
  - `createTestPrisma(): PrismaClient`（连 TEST_DATABASE_URL）、`resetDb(prisma)`（TRUNCATE 全表 CASCADE）
  - vitest `globalSetup`：自动建 `goodthings_test` 库 + `prisma migrate deploy`

- [ ] **Step 1: 写 schema 与配置**

`apps/api/prisma/schema.prisma`：

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

enum Role { CUSTOMER ADMIN }
enum ProductStatus { DRAFT ON_SALE OFF_SALE }
enum OrderStatus { PENDING_PAYMENT PAID SHIPPED COMPLETED CANCELLED REFUNDING REFUNDED }
enum PaymentProvider { ALIPAY STRIPE }
enum PaymentStatus { PENDING SUCCESS FAILED REFUNDED }
enum OrderOperator { USER ADMIN SYSTEM }
enum AnalyticsEventType { SEARCH AI_QUERY PRODUCT_CLICK PRODUCT_VIEW ADD_TO_CART }
enum AnalyticsSource { STANDARD AI_ASSISTANT DIRECT }

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  passwordHash String
  name         String
  role         Role     @default(CUSTOMER)
  createdAt    DateTime @default(now())
  addresses    Address[]
  orders       Order[]
  carts        Cart[]
  refreshTokens RefreshToken[]
}

model Address {
  id           String  @id @default(cuid())
  userId       String
  user         User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  receiverName String
  phone        String
  province     String
  city         String
  district     String
  detail       String
  isDefault    Boolean @default(false)
}

model Category {
  id       String     @id @default(cuid())
  nameI18n Json
  slug     String     @unique
  parentId String?
  parent   Category?  @relation('CategoryTree', fields: [parentId], references: [id])
  children Category[] @relation('CategoryTree')
  sort     Int        @default(0)
  products Product[]
}

model Product {
  id               String        @id @default(cuid())
  categoryId       String
  category         Category      @relation(fields: [categoryId], references: [id])
  nameI18n         Json
  descriptionI18n  Json
  status           ProductStatus @default(DRAFT)
  createdAt        DateTime      @default(now())
  images           ProductImage[]
  skus             ProductSku[]
}

model ProductImage {
  id        String  @id @default(cuid())
  productId String
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)
  url       String
  sort      Int     @default(0)
}

model ProductSku {
  id        String      @id @default(cuid())
  productId String
  product   Product     @relation(fields: [productId], references: [id], onDelete: Cascade)
  specName  String
  price     Decimal     @db.Decimal(10, 2)
  stock     Int         @default(0)
  skuCode   String      @unique
  cartItems CartItem[]
}

model Cart {
  id     String     @id @default(cuid())
  userId String     @unique
  user   User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  items  CartItem[]
}

model CartItem {
  id       String     @id @default(cuid())
  cartId   String
  cart     Cart       @relation(fields: [cartId], references: [id], onDelete: Cascade)
  skuId    String
  sku      ProductSku @relation(fields: [skuId], references: [id])
  quantity Int
  @@unique([cartId, skuId])
}

model Order {
  id              String           @id @default(cuid())
  orderNo         String           @unique
  userId          String
  user            User             @relation(fields: [userId], references: [id])
  addressSnapshot Json
  totalAmount     Decimal          @db.Decimal(10, 2)
  status          OrderStatus      @default(PENDING_PAYMENT)
  cancelDeadline  DateTime?
  createdAt       DateTime         @default(now())
  paidAt          DateTime?
  shippedAt       DateTime?
  completedAt     DateTime?
  items           OrderItem[]
  history         OrderStatusHistory[]
  payments        Payment[]
}

model OrderItem {
  id                  String  @id @default(cuid())
  orderId             String
  order               Order   @relation(fields: [orderId], references: [id], onDelete: Cascade)
  skuId               String
  productId           String
  productNameSnapshot String
  skuSpecSnapshot     String
  priceSnapshot       Decimal @db.Decimal(10, 2)
  quantity            Int
  imageUrlSnapshot    String?
}

model OrderStatusHistory {
  id         String        @id @default(cuid())
  orderId    String
  order      Order         @relation(fields: [orderId], references: [id], onDelete: Cascade)
  fromStatus OrderStatus?
  toStatus   OrderStatus
  operator   OrderOperator
  note       String?
  createdAt  DateTime      @default(now())
}

model Payment {
  id              String          @id @default(cuid())
  orderId         String
  order           Order           @relation(fields: [orderId], references: [id])
  provider        PaymentProvider
  amount          Decimal         @db.Decimal(10, 2)
  status          PaymentStatus   @default(PENDING)
  externalTradeNo String?         @unique
  callbackRaw     Json?
  createdAt       DateTime        @default(now())
  paidAt          DateTime?
}

model AnalyticsEvent {
  id        String              @id @default(cuid())
  type      AnalyticsEventType
  source    AnalyticsSource
  query     String?
  productId String?
  userId    String?
  metadata  Json?
  createdAt DateTime            @default(now())
  @@index([type, createdAt])
  @@index([source, createdAt])
}

model RefreshToken {
  id              String    @id
  familyId        String
  userId          String
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt       DateTime
  expiresAt       DateTime
  familyExpiresAt DateTime
  usedAt          DateTime?
  claims          Json?
  @@index([familyId])
  @@index([userId])
  @@index([familyExpiresAt])
}

model RevokedTokenFamily {
  familyId  String   @id
  revokedAt DateTime
}
```

`apps/api/prisma.config.ts`：

```ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
```

`apps/api/src/prisma/prisma.service.ts`：

```ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { env } from '../env.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: env('DATABASE_URL') }) });
  }
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
```

`apps/api/src/prisma/prisma.module.ts`：

```ts
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
```

`apps/api/test/global-setup.ts`：

```ts
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

export default async function globalSetup(): Promise<void> {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://gm:gm@localhost:5432/goodthings_test');
  const dbName = url.pathname.slice(1);
  const admin = new Client({
    host: url.hostname,
    port: Number(url.port || 5432),
    user: url.username,
    password: url.password,
    database: 'postgres',
  });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${dbName}"`).catch((e: { code?: string }) => {
    if (e.code !== '42P04') throw e; // duplicate_database 已存在则跳过
  });
  await admin.end();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
    stdio: 'inherit',
  });
}
```

> Windows 路径注意：`cwd` 用 `fileURLToPath(new URL('.', import.meta.url))`（如上所示），不要用 `pathname` 直接当 Windows 路径。

`apps/api/test/db.ts`：

```ts
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
}

const TABLES = [
  'User', 'Address', 'Category', 'Product', 'ProductImage', 'ProductSku', 'Cart', 'CartItem',
  'Order', 'OrderItem', 'OrderStatusHistory', 'Payment', 'AnalyticsEvent', 'RefreshToken', 'RevokedTokenFamily',
];

export async function resetDb(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(',')} CASCADE`);
}
```

- [ ] **Step 2: 写失败测试**

`apps/api/test/db.e2e-spec.ts`：

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('prisma data layer', () => {
  let prisma: PrismaClient;
  beforeAll(() => { prisma = createTestPrisma(); });
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('User 唯一邮箱约束生效', async () => {
    await prisma.user.create({ data: { email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    await expect(
      prisma.user.create({ data: { email: 'a@b.com', passwordHash: 'h', name: 'B' } }),
    ).rejects.toThrow();
  });

  it('RefreshToken/RevokedTokenFamily 可写可读', async () => {
    await prisma.user.create({ data: { id: 'u1', email: 'c@d.com', passwordHash: 'h', name: 'C' } });
    await prisma.refreshToken.create({
      data: { id: 'tok1', familyId: 'f1', userId: 'u1', createdAt: new Date(), expiresAt: new Date(Date.now() + 1000), familyExpiresAt: new Date(Date.now() + 2000) },
    });
    await prisma.revokedTokenFamily.create({ data: { familyId: 'f0', revokedAt: new Date() } });
    expect(await prisma.refreshToken.findUnique({ where: { id: 'tok1' } })).not.toBeNull();
    expect(await prisma.revokedTokenFamily.findUnique({ where: { familyId: 'f0' } })).not.toBeNull();
  });
});
```

- [ ] **Step 3: 生成客户端、迁移、运行测试**

Run:
```powershell
pnpm --filter @gm/api exec prisma generate
pnpm --filter @gm/api exec prisma migrate dev --name init
pnpm --filter @gm/api exec vitest run test/db.e2e-spec.ts
```
Expected: 生成 `src/generated/prisma/`；迁移文件落 `prisma/migrations/`；2 用例 PASS。

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma.config.ts apps/api/prisma apps/api/src/prisma apps/api/test/global-setup.ts apps/api/test/db.ts apps/api/test/db.e2e-spec.ts
git commit -m "feat(api): prisma 7 full data model with test db harness"
```

---

### Task 5: users 模块 — UsersRepository

**Files:**
- Create: `apps/api/src/users/{users.repository.ts,users.module.ts}`
- Test: `apps/api/test/users.repository.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`
- Produces（后续 task 依赖这些精确方法）:
  - `UsersRepository.create(data: { email: string; passwordHash: string; name: string; role?: Role }): Promise<User>`
  - `UsersRepository.findByEmail(email: string): Promise<User | null>`
  - `UsersRepository.findById(id: string): Promise<User | null>`
  - `UsersRepository.setRole(id: string, role: Role): Promise<void>`

- [ ] **Step 1: 写失败测试**

`apps/api/test/users.repository.spec.ts`：

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { UsersRepository } from '../src/users/users.repository.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('UsersRepository', () => {
  const prisma: PrismaClient = createTestPrisma();
  const repo = new UsersRepository(prisma);
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('create + findByEmail/findById', async () => {
    const u = await repo.create({ email: 'a@b.com', passwordHash: 'h', name: 'A' });
    expect((await repo.findByEmail('a@b.com'))?.id).toBe(u.id);
    expect((await repo.findById(u.id))?.email).toBe('a@b.com');
    expect(await repo.findByEmail('nope@b.com')).toBeNull();
  });

  it('setRole 切换角色', async () => {
    const u = await repo.create({ email: 'a@b.com', passwordHash: 'h', name: 'A' });
    await repo.setRole(u.id, 'ADMIN');
    expect((await repo.findById(u.id))?.role).toBe('ADMIN');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/users.repository.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`apps/api/src/users/users.repository.ts`：

```ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Role, User } from '../generated/prisma/client.js';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: { email: string; passwordHash: string; name: string; role?: Role }): Promise<User> {
    return this.prisma.user.create({ data });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async setRole(id: string, role: Role): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { role } });
  }
}
```

`apps/api/src/users/users.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { UsersRepository } from './users.repository.js';

@Module({ providers: [UsersRepository], exports: [UsersRepository] })
export class UsersModule {}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/users.repository.spec.ts`
Expected: PASS 2 用例。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/users apps/api/test/users.repository.spec.ts
git commit -m "feat(api): users repository"
```

---

### Task 6: CredentialsService — 注册/登录校验（PasswordHasher）

**Files:**
- Create: `apps/api/src/auth/credentials.service.ts`
- Test: `apps/api/test/credentials.service.spec.ts`

**Interfaces:**
- Consumes: `UsersRepository`（Task 5）、`PasswordHasher`（`@nestjs/authentication`，scrypt 内置）、`@gm/shared` 的 `RegisterInput`/`ErrorCodes`
- Produces:
  - `CredentialsService.register(input: RegisterInput): Promise<User>`（邮箱冲突 → `ConflictException({ code: AUTH_EMAIL_TAKEN, ... })`）
  - `CredentialsService.verify(email: string, password: string): Promise<User | null>`（失败返回 `null`，不泄露账号是否存在；命中 `needsRehash` 时静默升级哈希）

- [ ] **Step 1: 写失败测试**

`apps/api/test/credentials.service.spec.ts`：

```ts
import { ConflictException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('CredentialsService', () => {
  const prisma: PrismaClient = createTestPrisma();
  const users = new UsersRepository(prisma);
  const service = new CredentialsService(users, new PasswordHasher());
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('register 存的是哈希不是明文', async () => {
    const u = await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    expect(u.passwordHash).not.toBe('longenough1');
    expect(u.passwordHash).toContain('$'); // scrypt 编码格式
  });

  it('重复邮箱 → AUTH_EMAIL_TAKEN', async () => {
    await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    try {
      await service.register({ email: 'a@b.com', password: 'longenough1', name: 'B' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toMatchObject({ code: ErrorCodes.AUTH_EMAIL_TAKEN });
    }
  });

  it('verify：错密码 null，对密码返回用户', async () => {
    const u = await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    expect(await service.verify('a@b.com', 'wrongpass1')).toBeNull();
    expect(await service.verify('nope@b.com', 'longenough1')).toBeNull();
    expect((await service.verify('a@b.com', 'longenough1'))?.id).toBe(u.id);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/credentials.service.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`apps/api/src/auth/credentials.service.ts`：

```ts
import { ConflictException, Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { ErrorCodes, type RegisterInput } from '@gm/shared';
import type { User } from '../generated/prisma/client.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<User> {
    if (await this.users.findByEmail(input.email)) {
      throw new ConflictException({
        code: ErrorCodes.AUTH_EMAIL_TAKEN,
        message: 'Email already registered',
      });
    }
    return this.users.create({
      email: input.email,
      name: input.name,
      passwordHash: await this.passwordHasher.hash(input.password),
    });
  }

  async verify(email: string, password: string): Promise<User | null> {
    const found = await this.users.findByEmail(email);
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) return null;
    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.prismaUpdateHash(found.id, await this.passwordHasher.hash(password));
    }
    return found;
  }

  private async prismaUpdateHash(id: string, passwordHash: string): Promise<void> {
    // 复用 UsersRepository 的更新能力（setRole 同款路径省一个方法，直接建一个 updatePasswordHash）
    await this.users.updatePasswordHash(id, passwordHash);
  }
}
```

> 实现时在 `UsersRepository` 追加一个方法（Task 5 的文件加 4 行，属本 task 允许的最小修改）：
>
> ```ts
> async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
>   await this.prisma.user.update({ where: { id }, data: { passwordHash } });
> }
> ```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/credentials.service.spec.ts`
Expected: PASS 3 用例。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auth/credentials.service.ts apps/api/src/users/users.repository.ts apps/api/test/credentials.service.spec.ts
git commit -m "feat(api): credentials service with package password hasher"
```

---

### Task 7: PrismaRefreshTokenStore — refresh 轮换存储（官方契约测试）

**Files:**
- Create: `apps/api/src/auth/refresh-token.store.ts`
- Test: `apps/api/test/refresh-token.store.spec.ts`

**Interfaces:**
- Consumes: `RefreshTokenStore`/`RefreshTokenRecord` 接口（`@nestjs/authentication` 0.1.5 导出，方法签名见下）、`authenticationStoreContract(create, options)`（`@nestjs/authentication/testing`）、`PrismaService`
- Produces:
  - `PrismaRefreshTokenStore implements RefreshTokenStore`（`getRefreshToken/saveRefreshToken/markRefreshTokenUsed/revokeRefreshTokenFamily/isRefreshTokenFamilyRevoked/revokeUserRefreshTokens`），构造函数 `constructor(prisma: PrismaService, storage: AuthenticationStorage)` 内调用 `storage.registerSource({ refreshTokens: this })` 自注册

- [ ] **Step 1: 写失败测试（含官方契约套件）**

`apps/api/test/refresh-token.store.spec.ts`：

```ts
import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { createTestPrisma, resetDb } from './db.js';
import type { RefreshTokenRecord } from '@nestjs/authentication';
import type { PrismaClient } from '../src/generated/prisma/client.js';

function record(id: string, over: Partial<RefreshTokenRecord> = {}): RefreshTokenRecord {
  const now = new Date();
  return {
    id,
    familyId: 'fam-1',
    userId: 'user-1',
    createdAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    familyExpiresAt: new Date(now.getTime() + 3_600_000),
    ...over,
  };
}

describe('PrismaRefreshTokenStore', () => {
  const prisma: PrismaClient = createTestPrisma();

  beforeAll(async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
  });
  afterAll(() => prisma.$disconnect());

  const store = () => new PrismaRefreshTokenStore(prisma);

  it('markRefreshTokenUsed 并发只有一个 true（条件写）', async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    const s = store();
    await s.saveRefreshToken(record('tok-c'));
    const results = await Promise.all([
      s.markRefreshTokenUsed('tok-c', new Date()),
      s.markRefreshTokenUsed('tok-c', new Date()),
      s.markRefreshTokenUsed('tok-c', new Date()),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('revokeRefreshTokenFamily 覆盖之后写入的同族 token', async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    const s = store();
    await s.revokeRefreshTokenFamily('fam-late');
    await s.saveRefreshToken(record('tok-late', { familyId: 'fam-late' }));
    expect(await s.isRefreshTokenFamilyRevoked('fam-late')).toBe(true);
    expect(await s.getRefreshToken('tok-late')).toBeDefined(); // 记录还在，判定交给 TokenService
  });
});

// 官方契约套件：每个 case 需要全新状态的 store
describe('refreshTokens 契约（官方套件）', () => {
  const prisma: PrismaClient = createTestPrisma();
  afterAll(() => prisma.$disconnect());

  const cases = authenticationStoreContract(
    async () => {
      await resetDb(prisma);
      await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
      return { refreshTokens: new PrismaRefreshTokenStore(prisma) };
    },
    { contracts: ['refreshTokens'], concurrent: true },
  );

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    await c.run();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/refresh-token.store.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`apps/api/src/auth/refresh-token.store.ts`：

```ts
import { Injectable } from '@nestjs/common';
import type { RefreshTokenRecord, RefreshTokenStore } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(row: {
    id: string; familyId: string; userId: string; createdAt: Date; expiresAt: Date;
    familyExpiresAt: Date; usedAt: Date | null; claims: unknown;
  }): RefreshTokenRecord {
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims as Record<string, unknown> } : {}),
    };
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    return row ? this.toRecord(row) : undefined;
  }

  async saveRefreshToken(r: RefreshTokenRecord): Promise<void> {
    await this.prisma.$transaction([
      // 顺手清理整个家族都过期的记录（含其吊销标记的保留由家族吊销语义决定：过期家族的吊销不再重要）
      this.prisma.refreshToken.deleteMany({ where: { familyExpiresAt: { lt: new Date() } } }),
      this.prisma.refreshToken.create({
        data: {
          id: r.id,
          familyId: r.familyId,
          userId: r.userId,
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
          familyExpiresAt: r.familyExpiresAt,
          usedAt: r.usedAt ?? null,
          claims: (r.claims ?? undefined) as object | undefined,
        },
      }),
    ]);
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // 契约要求：单条条件写，绝不能先读后写
    const res = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return res.count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.prisma.revokedTokenFamily.upsert({
      where: { familyId },
      update: {},
      create: { familyId, revokedAt: new Date() },
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.prisma.revokedTokenFamily.findUnique({ where: { familyId } })) !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.findMany({
      where: { userId },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    if (families.length === 0) return;
    await this.prisma.revokedTokenFamily.createMany({
      data: families.map((f) => ({ familyId: f.familyId, revokedAt: new Date() })),
      skipDuplicates: true,
    });
  }
}
```

> 注：注册到 `AuthenticationStorage` 的动作放在 `AuthModule` provider 工厂里（Task 8 一起做），避免 store 与模块初始化顺序耦合。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/refresh-token.store.spec.ts`
Expected: 全部 PASS（官方契约用例 + 2 个自有用例）。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auth/refresh-token.store.ts apps/api/test/refresh-token.store.spec.ts
git commit -m "feat(api): prisma refresh token store passing official contract suite"
```

---

### Task 8: AuthFacade + TokenService 集成（issue/refresh/logout）

**Files:**
- Create: `apps/api/src/auth/auth.facade.ts`, `apps/api/src/auth/auth.service.ts`, `apps/api/src/auth/jwt-auth.provider.ts`
- Test: `apps/api/test/auth.service.spec.ts`

**Interfaces:**
- Consumes: `TokenService`/`JwtBearerProvider`/`JwtClaims`/`AuthenticationRegistry`/`AuthenticationStorage`（`@nestjs/authentication`）、`CredentialsService`、`UsersRepository`、`PrismaRefreshTokenStore`
- Produces（Task 9 的 controller 依赖这些精确签名）:
  - `AUTH_FACADE` 注入 token（`Symbol`）
  - `interface AuthFacade`：
    - `register(input: RegisterInput): Promise<AuthResult>`
    - `login(input: LoginInput): Promise<AuthResult>`
    - `refresh(refreshToken: string | null): Promise<AuthTokens>`（失效 → `UnauthorizedException({ code: AUTH_REFRESH_INVALID })`）
    - `logout(refreshToken: string | null): Promise<void>`
    - `getUser(userId: string): Promise<UserPublic>`
  - `type AuthTokens = { accessToken: string; refreshToken: string; expiresIn: number }`
  - `type AuthResult = { user: UserPublic; tokens: AuthTokens }`
  - `JwtAuth extends JwtBearerProvider<User>`（`validate({ sub })` → `users.findById(sub)`）

- [ ] **Step 1: 写失败测试**

`apps/api/test/auth.service.spec.ts`：

```ts
import { UnauthorizedException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/auth/auth.service.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { PrismaRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';

// TokenService 由 @nestjs/authentication 提供；测试里用最小工厂创建（与生产同源实现）
import { AuthenticationModule, TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';

async function makeService() {
  const prisma = createTestPrisma();
  const modRef = await Test.createTestingModule({
    imports: [
      AuthenticationModule.forRoot({
        accessToken: {
          key: 'test-secret-at-least-32-bytes-long-0000',
          issuer: 'goodthings-market',
          audience: 'web',
          ttl: '15m',
        },
      }),
    ],
    providers: [
      { provide: PrismaService, useValue: prisma },
      PrismaRefreshTokenStore,
      UsersRepository,
      CredentialsService,
      PasswordHasher,
      AuthService,
    ],
  }).compile();
  const tokens = modRef.get(TokenService);
  const store = modRef.get(PrismaRefreshTokenStore);
  const auth = new AuthService(modRef.get(CredentialsService), tokens, modRef.get(UsersRepository), store);
  return { auth, store, prisma };
}

describe('AuthService', () => {
  let ctx: Awaited<ReturnType<typeof makeService>>;
  beforeEach(async () => {
    ctx = await makeService();
    await resetDb(ctx.prisma);
  });
  afterAll(async () => { await ctx.prisma.$disconnect(); });

  it('login 返回 access/refresh 且 refresh 可轮换', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    expect(tokens.accessToken).toBeTruthy();
    expect(tokens.refreshToken).toBeTruthy();
    expect(tokens.expiresIn).toBeGreaterThan(0);

    const rotated = await ctx.auth.refresh(tokens.refreshToken);
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(tokens.refreshToken);
  });

  it('refresh 复用旧 token → AUTH_REFRESH_INVALID 且整族吊销', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    await ctx.auth.refresh(tokens.refreshToken); // 轮换一次
    await expect(ctx.auth.refresh(tokens.refreshToken)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
    // 轮换出的新 token 也随家族吊销失效
    await expect(ctx.auth.refresh(tokens.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('logout 后 refresh 失效', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    await ctx.auth.logout(tokens.refreshToken);
    await expect(ctx.auth.refresh(tokens.refreshToken)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
  });

  it('refresh(null) → AUTH_REFRESH_INVALID', async () => {
    await expect(ctx.auth.refresh(null)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/auth.service.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`apps/api/src/auth/auth.facade.ts`：

```ts
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import type { User } from '../generated/prisma/client.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResult {
  user: UserPublic;
  tokens: AuthTokens;
}

export interface AuthFacade {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  refresh(refreshToken: string | null): Promise<AuthTokens>;
  logout(refreshToken: string | null): Promise<void>;
  getUser(userId: string): Promise<UserPublic>;
}

export const AUTH_FACADE = Symbol('AUTH_FACADE');

export function toUserPublic(user: User): UserPublic {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}
```

`apps/api/src/auth/auth.service.ts`：

```ts
import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import { ErrorCodes, type LoginInput, type RegisterInput, type UserPublic } from '@gm/shared';
import type { AuthFacade, AuthResult, AuthTokens } from './auth.facade.js';
import { toUserPublic } from './auth.facade.js';
import { CredentialsService } from './credentials.service.js';
import { PrismaRefreshTokenStore } from './refresh-token.store.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class AuthService implements AuthFacade {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly users: UsersRepository,
    private readonly store: PrismaRefreshTokenStore,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const user = await this.credentials.register(input);
    return { user: toUserPublic(user), tokens: await this.issue(user.id) };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.credentials.verify(input.email, input.password);
    if (!user) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }
    return { user: toUserPublic(user), tokens: await this.issue(user.id) };
  }

  async refresh(refreshToken: string | null): Promise<AuthTokens> {
    if (!refreshToken) throw this.refreshInvalid();
    try {
      const t = await this.tokens.refresh(refreshToken);
      return { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresIn: t.expiresIn };
    } catch {
      throw this.refreshInvalid();
    }
  }

  async logout(refreshToken: string | null): Promise<void> {
    if (!refreshToken) return;
    try {
      await this.tokens.revoke(refreshToken);
    } catch {
      // 已失效的 token 登出是幂等成功
    }
  }

  async getUser(userId: string): Promise<UserPublic> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException({ code: ErrorCodes.AUTH_UNAUTHENTICATED, message: 'User not found' });
    return toUserPublic(user);
  }

  private async issue(userId: string): Promise<AuthTokens> {
    const t = await this.tokens.issue(userId, { method: 'password', claims: { amr: ['pwd'] } });
    return { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresIn: t.expiresIn };
  }

  private refreshInvalid(): UnauthorizedException {
    return new UnauthorizedException({
      code: ErrorCodes.AUTH_REFRESH_INVALID,
      message: 'Invalid refresh token',
    });
  }
}
```

`apps/api/src/auth/jwt-auth.provider.ts`：

```ts
import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import type { User } from '../generated/prisma/client.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  async validate({ sub }: JwtClaims): Promise<User | null> {
    return sub ? this.users.findById(sub) : null;
  }
}
```

> `issue()` 返回值形状以包内 `IssuedTokens` 为准（`{ accessToken, refreshToken?, expiresIn }`）。若 `refreshToken` 为可选，`issue` 里对缺失值抛 `INTERNAL_ERROR`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/auth.service.spec.ts`
Expected: PASS 4 用例（注意第 2 例依赖 TokenService 的重用检测 → 整族吊销行为）。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auth/auth.facade.ts apps/api/src/auth/auth.service.ts apps/api/src/auth/jwt-auth.provider.ts apps/api/test/auth.service.spec.ts
git commit -m "feat(api): auth facade over token service with refresh rotation"
```

---

### Task 9: AuthController — HTTP 层（cookie gm_rt）+ 全局接线

**Files:**
- Create: `apps/api/src/auth/cookies.ts`, `apps/api/src/auth/auth.controller.ts`, `apps/api/src/auth/auth.module.ts`
- Modify: `apps/api/src/app.module.ts`（挂 `PrismaModule`/`UsersModule`/`AuthModule`）、`apps/api/src/main.ts`（无需改，Task 3 已挂 filter/pipe）
- Test: `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 8 的 `AUTH_FACADE`；Task 2 的 `registerSchema`/`loginSchema`
- Produces（HTTP 契约，前端按此对接）:
  - `POST /api/auth/sign-up`（`@Body({ schema: registerSchema })`）→ `201 { user, accessToken, expiresIn }` + Set-Cookie `gm_rt`
  - `POST /api/auth/sign-in`（`@Body({ schema: loginSchema })`）→ `200 { user, accessToken, expiresIn }` + Set-Cookie `gm_rt`
  - `POST /api/auth/refresh`（读 cookie）→ `200 { accessToken, expiresIn }` + 轮换 Set-Cookie；无/坏 cookie → `401 { code: AUTH_REFRESH_INVALID }`
  - `POST /api/auth/sign-out` → `204` + 清 cookie
  - `GET /api/auth/me`（Bearer）→ `200 UserPublic`；无 token → `401 { code: AUTH_UNAUTHENTICATED }`
  - cookie：`gm_rt`，`httpOnly, sameSite=lax, path=/api/auth`，`secure` 仅生产

- [ ] **Step 1: 写失败测试**

`apps/api/test/auth.e2e-spec.ts`：

```ts
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('auth endpoints', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });
  beforeEach(() => resetDb(prisma));
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  const agent = () => request.agent(app.getHttpServer());
  const register = (a: ReturnType<typeof agent>) =>
    a.post('/api/auth/sign-up').send({ email: 'a@b.com', password: 'longenough1', name: 'A' });

  it('sign-up → 201 + Set-Cookie gm_rt，响应体不含 refreshToken', async () => {
    const a = agent();
    const res = await register(a);
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('a@b.com');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.headers['set-cookie'].join(';')).toContain('gm_rt=');
  });

  it('sign-up 校验失败 → 400 VALIDATION_FAILED 信封', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'bad', password: 'x', name: '' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('me：无 token 401；带 Bearer 200', async () => {
    const a = agent();
    const { body } = await register(a);
    const denied = await request(app.getHttpServer()).get('/api/auth/me');
    expect(denied.status).toBe(401);
    expect(denied.body.code).toBe(ErrorCodes.AUTH_UNAUTHENTICATED);
    const ok = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${body.accessToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.id).toBe(body.user.id);
  });

  it('sign-in 错密码 → 401 AUTH_INVALID_CREDENTIALS', async () => {
    const a = agent();
    await register(a);
    const res = await a.post('/api/auth/sign-in').send({ email: 'a@b.com', password: 'wrongpass1' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(ErrorCodes.AUTH_INVALID_CREDENTIALS);
  });

  it('cookie 自动续期：refresh 轮换 gm_rt', async () => {
    const a = agent();
    await register(a);
    const res = await a.post('/api/auth/refresh');
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.headers['set-cookie'].join(';')).toContain('gm_rt=');
  });

  it('sign-out 清 cookie，再 refresh → 401', async () => {
    const a = agent();
    await register(a);
    const out = await a.post('/api/auth/sign-out');
    expect(out.status).toBe(204);
    const res = await a.post('/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(ErrorCodes.AUTH_REFRESH_INVALID);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/auth.e2e-spec.ts`
Expected: FAIL（controller 不存在，404）。

- [ ] **Step 3: 实现**

`apps/api/src/auth/cookies.ts`：

```ts
import type { Request, Response } from 'express';

export const REFRESH_COOKIE = 'gm_rt';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth',
    maxAge: THIRTY_DAYS_MS,
  };
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, cookieOptions());
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

export function readRefreshCookie(req: Request): string | null {
  return req.cookies?.[REFRESH_COOKIE] ?? null;
}
```

`apps/api/src/auth/auth.controller.ts`：

```ts
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { loginSchema, registerSchema } from '@gm/shared';
import type { Request, Response } from 'express';
import { AUTH_FACADE, type AuthFacade } from './auth.facade.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './cookies.js';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AUTH_FACADE) private readonly auth: AuthFacade) {}

  @Public()
  @Post('sign-up')
  async signUp(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.auth.register(body);
    setRefreshCookie(res, tokens.refreshToken);
    return { user, accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  async signIn(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.auth.login(body);
    setRefreshCookie(res, tokens.refreshToken);
    return { user, accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.refresh(readRefreshCookie(req));
    setRefreshCookie(res, tokens.refreshToken);
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Public()
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
  }

  @Get('me')
  me(@CurrentUser('id') userId: string): Promise<UserPublic> {
    return this.auth.getUser(userId);
  }
}
```

`apps/api/src/auth/auth.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { AuthenticationModule, AuthenticationStorage, PasswordHasher } from '@nestjs/authentication';
import { env } from '../env.js';
import { UsersModule } from '../users/users.module.js';
import { AUTH_FACADE } from './auth.facade.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PrismaRefreshTokenStore } from './refresh-token.store.js';

@Module({
  imports: [
    UsersModule,
    AuthenticationModule.forRoot({
      accessToken: {
        key: env('JWT_SECRET'),
        issuer: env('JWT_ISSUER'),
        audience: env('JWT_AUDIENCE'),
        ttl: '15m',
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    PasswordHasher,
    CredentialsService,
    PrismaRefreshTokenStore,
    JwtAuth,
    AuthService,
    {
      provide: AUTH_FACADE,
      useFactory: (storage: AuthenticationStorage, store: PrismaRefreshTokenStore, auth: AuthService) => {
        storage.registerSource({ refreshTokens: store });
        return auth;
      },
      inject: [AuthenticationStorage, PrismaRefreshTokenStore, AuthService],
    },
  ],
  exports: [AUTH_FACADE, UsersModule],
})
export class AuthModule {}
```

`apps/api/src/app.module.ts`（整文件替换）：

```ts
import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [PrismaModule, AuthModule], controllers: [HealthController] })
export class AppModule {}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run`
Expected: 全部测试 PASS（health/auth/users/credentials/store/db）。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auth apps/api/src/app.module.ts apps/api/test/auth.e2e-spec.ts
git commit -m "feat(api): auth http endpoints with httpOnly refresh cookie"
```

---

### Task 10: Seed 脚本 + README + 全量回归

**Files:**
- Create: `apps/api/prisma/seed.ts`, `README.md`
- Modify: 无

**Interfaces:**
- Consumes: `CredentialsService`/`UsersRepository`（经 Nest application context）
- Produces:
  - `pnpm --filter @gm/api seed` 幂等地创建：`admin@goodthings.market`（ADMIN）、`demo@goodthings.market`（CUSTOMER）——密码写在 README 并标注「仅开发用」
  - README：架构图（文字版）、启动步骤（docker + migrate + seed + test）、认证 HTTP 契约表、测试库说明

- [ ] **Step 1: 写 seed**

`apps/api/prisma/seed.ts`：

```ts
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';

const SEEDS = [
  { email: 'admin@goodthings.market', password: '<见 .env 的 SEED_ADMIN_PASSWORD>', name: 'Admin', role: 'ADMIN' as const },
  { email: 'demo@goodthings.market', password: '<见 .env 的 SEED_DEMO_PASSWORD>', name: 'Demo User', role: 'CUSTOMER' as const },
];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const credentials = app.get(CredentialsService);
  const users = app.get(UsersRepository);
  for (const s of SEEDS) {
    const existing = await users.findByEmail(s.email);
    if (existing) {
      await users.setRole(existing.id, s.role);
      console.log(`[seed] ${s.email} 已存在，已同步角色 ${s.role}`);
      continue;
    }
    const u = await credentials.register({ email: s.email, password: s.password, name: s.name });
    await users.setRole(u.id, s.role);
    console.log(`[seed] 创建 ${s.email} (${s.role})`);
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 2: 写 README**

`README.md`：

```markdown
# GoodthingsMarket

自营单店铺电商（TypeScript 全栈）。当前进度：里程碑 1 —— Monorepo + Prisma 数据层 + 认证后端。
设计文档：`docs/superpowers/specs/2026-11-12-goodthings-market-design.md`。

## 架构

- `packages/shared`：Zod schema、错误码、i18n 词条（zh-CN / en-US）
- `apps/api`：NestJS 12（ESM）+ Prisma 7 + PostgreSQL 16；认证基于 `@nestjs/authentication`（access JWT + refresh 轮换），外层 `AuthFacade` 防腐
- refresh token 存 Postgres（`RefreshToken`/`RevokedTokenFamily`），过官方 store 契约测试；access token 放响应体，refresh token 放 httpOnly cookie `gm_rt`

## 启动

    docker compose up -d
    Copy-Item .env.example .env
    pnpm install
    pnpm --filter @gm/shared build
    pnpm --filter @gm/api exec prisma migrate dev
    pnpm --filter @gm/api seed
    pnpm --filter @gm/api exec vitest run     # 需 docker postgres 在跑（测试库自动创建）

演示账号（仅开发用，上线必须改）：
- admin@goodthings.market / <见 .env 的 SEED_ADMIN_PASSWORD> （ADMIN）
- demo@goodthings.market / <见 .env 的 SEED_DEMO_PASSWORD> （CUSTOMER）

## 认证 HTTP 契约

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| POST | /api/auth/sign-up | 注册并登录 | 201 `{ user, accessToken, expiresIn }` + cookie `gm_rt` |
| POST | /api/auth/sign-in | 登录 | 200 同上 |
| POST | /api/auth/refresh | 用 cookie 续期（轮换） | 200 `{ accessToken, expiresIn }` + 新 cookie |
| POST | /api/auth/sign-out | 登出（吊销该 refresh 家族） | 204 |
| GET | /api/auth/me | 当前用户（Bearer） | 200 `UserPublic` |

错误统一信封：`{ code, message, details? }`（code 见 `@gm/shared` 的 `ErrorCodes`）。

## 测试

- `pnpm test`（turbo 跑 shared + api 全部用例）
- API 测试用 `TEST_DATABASE_URL` 指向的 `goodthings_test` 库，vitest globalSetup 自动建库并 `prisma migrate deploy`；用例间 TRUNCATE。
```

- [ ] **Step 3: 运行 seed 并全量回归**

Run:
```powershell
pnpm --filter @gm/api seed
pnpm --filter @gm/shared exec vitest run
pnpm --filter @gm/api exec vitest run
```
Expected: seed 输出两条创建记录；两个包全部测试 PASS。

- [ ] **Step 4: 幂等验证**

Run: `pnpm --filter @gm/api seed`
Expected: 输出「已存在，已同步角色」，不报错。

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/seed.ts README.md
git commit -m "feat: seed script and project readme"
```

---

## Self-Review 记录

- **Spec 覆盖**（里程碑 1）：脚手架 T1；Prisma 全量数据模型（spec §4 全部表 + `cancelDeadline`）T4；Auth 注册/登录/刷新 T5–T9；refresh token httpOnly cookie + access 内存（spec §5，本计划至 HTTP 契约止）T9；`@nestjs/authentication` 0.1.5 锁定 + AuthFacade 防腐 T8–T9；PasswordHasher 内置 scrypt T6；seed 管理员 T10；错误信封/错误码（spec §12）T2–T3。Web 端、商品/购物车/订单/支付/AI/看板明确不在本计划（里程碑 2–6）。
- **占位符扫描**：无 TBD/TODO；`IssuedTokens` 返回形状有一处「以包内类型为准」的容错说明（Task 8），带具体兜底行为而非空白。
- **类型一致性**：`AuthFacade` 方法签名（T8）与 controller 调用（T9）一致；`UsersRepository` 方法（T5）与 `CredentialsService`/`JwtAuth`/seed（T6/T8/T10）一致；`createTestPrisma/resetDb`（T4）被 T5–T9 复用；`validationExceptionFactory`/`ErrorEnvelopeFilter`（T3）在 T3/T9 测试中同款挂载。
