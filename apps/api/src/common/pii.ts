/** 入库前的最小化/脱敏工具：避免把 PII 与第三方回调原文整份留存。 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstString(source: Record<string, unknown> | null, keys: string[]): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.length <= 200) return value;
    if (typeof value === 'number') return String(value);
  }
  return null;
}

const ADDRESS_FIELDS = ['receiverName', 'phone', 'province', 'city', 'district', 'detail', 'isDefault'] as const;

/** 订单只保留展示所需字段，剔除 id / userId / createdAt 等内部信息。 */
export function toSafeAddressSnapshot(value: unknown): Record<string, unknown> {
  const address = isRecord(value) ? value : {};
  const snapshot: Record<string, unknown> = {};
  for (const key of ADDRESS_FIELDS) {
    if (address[key] !== undefined) snapshot[key] = address[key];
  }
  return snapshot;
}

/** 搜索词/AI 提问可能含手机号、邮箱或身份证，入库前打码。 */
export function sanitizeAnalyticsQuery(query: string | null | undefined): string | null {
  if (!query) return null;
  return query
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b\d{17}[\dXx]\b/g, '[id]')
    .replace(/1[3-9]\d{9}/g, '[phone]')
    .replace(/\b\d{12,}\b/g, '[number]')
    .slice(0, 200);
}

/** 支付回调只保留对账字段，不保存 email/address/customer 等第三方 PII。 */
export function sanitizePaymentCallback(raw: unknown): Record<string, unknown> {
  const event = isRecord(raw) ? raw : {};
  const nested = isRecord(event.data) && isRecord(event.data.object) ? event.data.object : null;
  const result: Record<string, unknown> = {
    eventId: firstString(event, ['id', 'event_id']),
    eventType: firstString(event, ['type', 'event_type', 'trade_status']),
    tradeNo: firstString(nested, ['id']) ?? firstString(event, ['trade_no', 'transaction_id']),
    outTradeNo: firstString(event, ['out_trade_no']),
    amount: firstString(nested, ['amount_total']) ?? firstString(event, ['total_amount', 'amount_total']),
    currency: firstString(nested, ['currency']) ?? firstString(event, ['currency']),
    status: firstString(nested, ['payment_status', 'status']) ?? firstString(event, ['payment_status', 'status']),
    created: firstString(event, ['created', 'notify_time']),
  };
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== null));
}

/** 管理端列表/详情的买家邮箱做部分掩码。 */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  return `${email[0]}***@${email.slice(at + 1)}`;
}
