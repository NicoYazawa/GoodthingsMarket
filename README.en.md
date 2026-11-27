# GoodthingsMarket

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript) ![NestJS](https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs) ![React](https://img.shields.io/badge/React-19-61dafb?logo=react) ![Prisma](https://img.shields.io/badge/Prisma-7-5a67d8?logo=prisma)

**中文:** [README.md](./README.md)

A runnable TypeScript full-stack single-store e-commerce demo covering browsing, search, cart, checkout, payments, order fulfillment, an admin console, and an AI shopping assistant. Payments support Stripe and Alipay. The frontend and backend share Zod schemas, error codes, and bilingual copy through `packages/shared`.

## Screenshots

### Storefront

| Home | Product detail |
| --- | --- |
| ![English home](./docs/screenshots/en/01-home.jpg) | ![English product detail](./docs/screenshots/en/02-product.jpg) |

| Checkout | Cashier |
| --- | --- |
| ![English checkout](./docs/screenshots/en/03-checkout.jpg) | ![English cashier](./docs/screenshots/en/04-payment.jpg) |

### AI assistant and admin console

| AI assistant | Analytics dashboard |
| --- | --- |
| ![English AI assistant](./docs/screenshots/en/05-assistant.jpg) | ![English analytics dashboard](./docs/screenshots/en/06-admin-analytics.jpg) |

## Features

- **Storefront**: home, categories/search, product detail, SKU selection, cart, address book, order placement, status timeline, cancellation, and receipt confirmation.
- **Payments**: Stripe Checkout and Alipay payment, with signature verification, amount checks, and idempotent callbacks.
- **Admin console**: product/category/order management, publish controls, shipping, and business analytics (GMV, trends, channels, search, funnel, users).
- **AI shopping assistant**: LLM function calling with a read-only product search tool and structured recommendation cards; falls back to keyword search when the LLM is unavailable.
- **Quality**: shared Zod contracts, error envelopes, unit tests, API e2e, coverage thresholds, Stryker mutation testing, and an encoding guard.
- **Bilingual UI**: Chinese and English copy, error messages, and API contracts.

## Quick start

Requirements: Node ≥ 22.12, pnpm 9.15, Docker (PostgreSQL 16 on local port `5433`).

```bash
docker compose up -d
cp .env.example .env          # Windows: Copy-Item .env.example .env
pnpm install
pnpm --filter @gm/shared build
pnpm --filter @gm/api exec prisma generate
pnpm --filter @gm/api exec prisma migrate dev
pnpm --filter @gm/api seed
```

Start the services:

```bash
# API at http://localhost:3000
pnpm --filter @gm/api build && node apps/api/dist/src/main.js

# Web at http://localhost:5173
pnpm --filter @gm/web dev
```

> Run `prisma generate` after a fresh checkout: the generated Prisma client lives in `apps/api/src/generated/prisma/` and is intentionally not committed.
> Replace `JWT_SECRET` with a random value of at least 32 characters; empty or placeholder values are rejected at startup.
> Demo credentials come from `SEED_ADMIN_PASSWORD` / `SEED_DEMO_PASSWORD` in `.env`. If unset, development mode prints a one-time random password; production requires explicit values.
> The browser language preference is stored in `localStorage.gm_lang` and can also be switched from the header.

## Environment variables

| Variable                                                     | Purpose                                                                     |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `DATABASE_URL` / `TEST_DATABASE_URL`                         | Development and test database URLs; local port `5433`                       |
| `JWT_SECRET` / `JWT_ISSUER` / `JWT_AUDIENCE`                 | Access token signing and validation                                         |
| `CORS_ORIGINS`                                               | Allowed frontend origins; required in production and never `*`              |
| `COOKIE_SECURE`                                              | Can be enabled explicitly outside production; always enforced in production |
| `APP_PUBLIC_URL` / `API_PUBLIC_URL`                          | Payment return URL and default notify base URL                              |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`                | Stripe payment channel                                                      |
| `ALIPAY_APP_ID` / `ALIPAY_PRIVATE_KEY` / `ALIPAY_PUBLIC_KEY` | Alipay keys (public-key mode)                                               |
| `ALIPAY_GATEWAY` / `ALIPAY_NOTIFY_URL`                       | Alipay gateway and public asynchronous notification URL                     |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`                 | OpenAI-compatible LLM; falls back to keyword search when unset              |
| `LOW_STOCK_THRESHOLD`                                        | Low-stock threshold on the dashboard                                        |
| `SEED_ADMIN_*` / `SEED_DEMO_*`                               | Demo account seed credentials                                               |

See [.env.example](./.env.example) for the full template.

## Project structure

```text
apps/api/           NestJS 12 + Prisma 7 + PostgreSQL
apps/web/           Vite 8 + React 19 + Tailwind 4 + TanStack Query
packages/shared/    Zod schemas / DTOs / error codes / zh-en copy
apps/api/test/      API unit and e2e tests
apps/web/test/      React component and integration tests
docs/screenshots/   Bilingual README screenshots
deploy/             nginx configuration
```

## Main API groups

| Group        | Endpoints                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------- |
| Auth         | `/api/auth/sign-up`, `sign-in`, `refresh`, `sign-out`, `me`                               |
| Catalog      | `/api/categories`, `/api/products[/:id]`                                                  |
| Cart         | `/api/cart`, `/api/cart/items[/:id]`                                                      |
| Addresses    | `/api/addresses[/:id]`                                                                    |
| Orders       | `/api/orders[/:id]`, `cancel`, `confirm-receipt`                                          |
| Payments     | `/api/orders/:id/payments`, `/api/payments/stripe/webhook`, `/api/payments/alipay/notify` |
| AI assistant | `/api/assistant/chat`                                                                     |
| Admin        | `/api/admin/*`, `/api/admin/analytics`                                                    |
| Events       | `/api/events/track`, `/api/events/track-public`                                           |

Errors use a consistent envelope: `{ code, message, details? }`. Codes are defined in `packages/shared/src/errors.ts`.

## Deployment notes

- Dockerfiles: `apps/api/Dockerfile` and `apps/web/Dockerfile`.
- Production requires HTTPS/HSTS, same-origin `/api` reverse proxy, real payment credentials, a CORS allowlist, and safe seed credentials.

## License

[MIT](./LICENSE) © 2026 GoodthingsMarket contributors
