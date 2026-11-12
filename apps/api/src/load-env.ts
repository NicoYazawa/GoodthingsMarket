import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

// CWD 的 .env 优先；仓库根 .env 兜底（pnpm --filter 运行时 CWD 是 apps/api）
config();
config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
