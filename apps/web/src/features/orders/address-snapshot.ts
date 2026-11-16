/**
 * 订单 `addressSnapshot` 是后端 Address 实体序列化后的 JSON（含 userId/id 等）：
 * 前端只按需取展示字段，并对未知/畸形值安全降级。
 */
export interface AddressSnapshotView {
  receiverName?: string;
  phone?: string;
  province?: string;
  city?: string;
  district?: string;
  detail?: string;
}

export function parseAddressSnapshot(value: unknown): AddressSnapshotView | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const read = (key: string): string | undefined =>
    typeof record[key] === 'string' ? (record[key] as string) : undefined;
  return {
    receiverName: read('receiverName'),
    phone: read('phone'),
    province: read('province'),
    city: read('city'),
    district: read('district'),
    detail: read('detail'),
  };
}
