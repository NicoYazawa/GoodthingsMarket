const DEV_DEFAULT = ['http://localhost:5173'];

/** CORS 允许源白名单；生产必须显式配置，禁止通配符。 */
export function resolveCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('CORS_ORIGINS must be set in production');
    }
    return [...DEV_DEFAULT];
  }
  const origins = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (origins.includes('*')) {
    throw new Error('CORS_ORIGINS cannot contain * when credentials are enabled');
  }
  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one origin');
  }
  return origins;
}
