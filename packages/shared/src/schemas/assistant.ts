import { z } from 'zod';

export const assistantChatSchema = z.object({
  message: z.string().trim().min(1).max(500),
  locale: z.enum(['zh', 'en']).default('zh'),
});
export type AssistantChatInput = z.infer<typeof assistantChatSchema>;

export interface AssistantProductCard {
  productId: string;
  name: string;
  price: number;
  imageUrl: string | null;
  reason: string;
  link: string;
}

export interface AssistantChatResult {
  reply: string;
  products: AssistantProductCard[];
  /** true = LLM 不可用/失败，已降级为关键词搜索 */
  fallback: boolean;
  /** 降级或工具调用使用的关键词（便于前端展示与埋点） */
  query: string | null;
}
