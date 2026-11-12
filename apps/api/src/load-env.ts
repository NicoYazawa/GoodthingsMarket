import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

// 兼容不同运行布局（cwd=root / cwd=apps/api / src 源码 / dist 产物），逐个候选尝试
const here = fileURLToPath(new URL('.', import.meta.url));
const candidates = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../.env'),
  resolve(here, '../../../.env'),
  resolve(here, '../../../../.env'),
];
for (const p of candidates) {
  if (existsSync(p)) config({ path: p });
}
