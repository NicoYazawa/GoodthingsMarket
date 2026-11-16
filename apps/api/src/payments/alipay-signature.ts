import { createSign, createVerify } from 'node:crypto';

/**
 * 支付宝 RSA2 规则：剔除 sign/sign_type 与空值，key 按字典序，`k=v` 用 `&` 连接（值不 URL 编码）。
 * 与支付宝开放平台「普通公钥模式」的签名/验签算法一致。
 */
export function alipaySignContent(params: Record<string, unknown>): string {
  return Object.keys(params)
    .filter((key) => key !== 'sign' && key !== 'sign_type' && params[key] !== undefined && params[key] !== '')
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
}

export function signRsa2(content: string, privateKeyPem: string): string {
  const signer = createSign('RSA-SHA256');
  signer.update(content, 'utf8');
  return signer.sign(privateKeyPem, 'base64');
}

export function verifyRsa2(content: string, signature: string, publicKeyPem: string): boolean {
  const verifier = createVerify('RSA-SHA256');
  verifier.update(content, 'utf8');
  try {
    return verifier.verify(publicKeyPem, signature, 'base64');
  } catch {
    return false;
  }
}

/**
 * 支付宝公共参数 `timestamp` 必须使用北京时间（UTC+8）的 `yyyy-MM-dd HH:mm:ss`；
 * 沙箱/网关按此时区校验，UTC 时间会触发 isv.invalid-timestamp。
 */
export function formatAlipayTimestamp(date: Date = new Date()): string {
  const beijing = new Date(date.getTime() + 8 * 3600_000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${beijing.getUTCFullYear()}-${pad(beijing.getUTCMonth() + 1)}-${pad(beijing.getUTCDate())} ${pad(
    beijing.getUTCHours(),
  )}:${pad(beijing.getUTCMinutes())}:${pad(beijing.getUTCSeconds())}`;
}
