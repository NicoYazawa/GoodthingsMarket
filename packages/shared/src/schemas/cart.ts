import { z } from 'zod';

export const addItemSchema = z.object({
  skuId: z.string().min(1),
  quantity: z.number().int().min(1).max(99),
});
export type AddItemInput = z.infer<typeof addItemSchema>;

export const updateItemSchema = z.object({
  quantity: z.number().int().min(1).max(99),
});
export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export interface CartItemPublic {
  id: string;
  skuId: string;
  quantity: number;
  specName: string;
  price: number;
  stock: number;
  productId: string;
  nameI18n: { zh: string; en: string };
  imageUrl: string | null;
}

export interface CartPublic {
  items: CartItemPublic[];
  totalAmount: number;
}
