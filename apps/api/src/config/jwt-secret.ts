import { env } from '../env.js';

const KNOWN_PLACEHOLDER = 'change-me-min-32-bytes-secret-value-000000';
const MIN_LENGTH = 32;

/** JWT 签名密钥必须显式配置且不能是示例值，避免复制 .env.example 后带着可预测密钥上线。 */
export function requireJwtSecret(): string {
  const secret = env('JWT_SECRET', '');
  if (!secret || secret.length < MIN_LENGTH || secret === KNOWN_PLACEHOLDER || /^(change-me|placeholder|example)/i.test(secret)) {
    throw new Error(`JWT_SECRET must be at least ${MIN_LENGTH} chars and not a placeholder value`);
  }
  return secret;
}
