import { randomBytes } from 'node:crypto';

export interface SeedCredential {
  email: string;
  password: string;
  name: string;
  role: 'ADMIN' | 'CUSTOMER';
}

const DEFAULTS = {
  ADMIN: { email: 'admin@goodthings.market', name: 'Admin' },
  CUSTOMER: { email: 'demo@goodthings.market', name: 'Demo User' },
} as const;

type SeedRole = keyof typeof DEFAULTS;

const ENV_PREFIX: Record<SeedRole, string> = { ADMIN: 'ADMIN', CUSTOMER: 'DEMO' };

function resolvePassword(role: SeedRole, email: string): string {
  const prefix = ENV_PREFIX[role];
  const configured = process.env[`SEED_${prefix}_PASSWORD`];
  if (configured) {
    if (process.env.NODE_ENV === 'production' && configured.length < 12) {
      throw new Error(`SEED_${prefix}_PASSWORD must be at least 12 chars in production`);
    }
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Missing env SEED_${prefix}_PASSWORD in production`);
  }
  // 开发态未配置时生成一次性随机口令，避免把固定口令写进源码或文档
  const generated = randomBytes(18).toString('base64url');
  console.log(`[seed] ${email} 一次性密码: ${generated}`);
  return generated;
}

/** 演示账号口令只从环境变量读取；生产环境必须显式配置。 */
export function resolveSeedCredentials(): SeedCredential[] {
  return (Object.keys(DEFAULTS) as SeedRole[]).map((role) => {
    const email = process.env[`SEED_${ENV_PREFIX[role]}_EMAIL`]?.trim() || DEFAULTS[role].email;
    return {
      email,
      password: resolvePassword(role, email),
      name: DEFAULTS[role].name,
      role,
    };
  });
}
