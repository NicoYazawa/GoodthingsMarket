import { z } from 'zod';

export const createAddressSchema = z.object({
  receiverName: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  province: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  district: z.string().min(1).max(100),
  detail: z.string().min(1).max(200),
  isDefault: z.boolean().default(false),
});
export type CreateAddressInput = z.infer<typeof createAddressSchema>;

// 无默认值变体重建再 partial（default 在 partial 后仍填充——M2 教训）
export const updateAddressSchema = z
  .object({
    receiverName: z.string().min(1).max(100),
    phone: z.string().min(6).max(20),
    province: z.string().min(1).max(100),
    city: z.string().min(1).max(100),
    district: z.string().min(1).max(100),
    detail: z.string().min(1).max(200),
    isDefault: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;

export interface AddressPublic {
  id: string;
  receiverName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
}
