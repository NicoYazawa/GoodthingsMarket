import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { AssistantChatInput, AssistantChatResult, AssistantProductCard } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { sanitizeAnalyticsQuery } from '../common/pii.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { LLM_CLIENT, type LlmClient, type LlmMessage } from './llm.client.js';

const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;

interface ToolArgs {
  keywords?: string;
  minPrice?: number;
  maxPrice?: number;
  categoryId?: string;
}

interface Recommendation {
  productId: string;
  reason?: string;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductRepository,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
  ) {}

  async chat(userId: string, input: AssistantChatInput): Promise<AssistantChatResult> {
    this.checkRate(userId);
    const locale = input.locale ?? 'zh';
    const fallback = locale === 'zh' ? 'AI 暂不可用，以下为普通搜索结果' : 'AI is temporarily unavailable, showing keyword search results';

    try {
      const result = await this.chatViaLlm(input.message, locale);
      if (result) {
        await this.recordEvent(userId, { ...result, fallback: false, query: result.query ?? null });
        return { ...result, fallback: false };
      }
    } catch (error) {
      this.logger.warn(`assistant fallback: ${String(error)}`);
    }

    const { keywords, minPrice, maxPrice } = extractFallbackQuery(input.message);
    const hits = await this.products.searchForAssistant({ keywords, minPrice, maxPrice });
    const products = hits.map((hit) => ({
      ...hit,
      link: '/products/' + hit.productId,
      reason: locale === 'zh' ? '符合你的需求' : 'Fits your needs',
    }));
    const reply = fallback;
    await this.recordEvent(userId, { reply, products, fallback: true, query: keywords });
    return { reply, products, fallback: true, query: keywords };
  }

  private async chatViaLlm(message: string, locale: 'zh' | 'en'): Promise<AssistantChatResult | null> {
    const system: LlmMessage = {
      role: 'system',
      content:
        '你是电商导购助手。先调用 searchProducts 工具检索候选商品，再基于工具结果做推荐。' +
        '最终只输出 JSON：{"reply":"一句中文/英文答复","recommendations":[{"productId":"工具返回的 productId","reason":"推荐理由"}]}。' +
        '只能推荐工具返回过的 productId；不要编造商品或价格。',
    };
    const first = await this.llm.complete([system, { role: 'user', content: message }]);
    const toolCall = first.toolCalls.find((call) => call.name === 'searchProducts');
    if (!toolCall) return null;
    const args = safeJson<ToolArgs>(toolCall.arguments) ?? {};
    if (!args.keywords) return null;
    const hits = await this.products.searchForAssistant({
      keywords: args.keywords,
      minPrice: typeof args.minPrice === 'number' ? args.minPrice : undefined,
      maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
      categoryId: typeof args.categoryId === 'string' ? args.categoryId : undefined,
    });
    const products = hits.map((hit) => ({
      ...hit,
      link: '/products/' + hit.productId,
      reason: locale === 'zh' ? '符合你的需求' : 'Fits your needs',
    }));
    if (products.length === 0) {
      return {
        reply: locale === 'zh' ? '暂时没有找到匹配的商品，换个关键词试试？' : 'No matching products, try another keyword?',
        products: [],
        fallback: false,
        query: args.keywords,
      };
    }
    const toolResult = products.map((product) => ({ productId: product.productId, name: product.name, price: product.price }));
    const second = await this.llm.complete([
      system,
      { role: 'user', content: message },
      { role: 'assistant', content: JSON.stringify({ tool: 'searchProducts', args }) },
      { role: 'user', content: `工具返回：${JSON.stringify(toolResult)}。请只输出 JSON 推荐。` },
    ], { json: true });
    const parsed = parseRecommendation(second.content);
    if (!parsed) return null;
    const byId = new Map(products.map((product) => [product.productId, product]));
    const cards: AssistantProductCard[] = parsed.recommendations
      .map((item) => {
        const product = byId.get(item.productId);
        if (!product) return null;
        return { ...product, reason: item.reason?.slice(0, 200) ?? (locale === 'zh' ? '符合你的需求' : 'Fits your needs') };
      })
      .filter((card): card is AssistantProductCard => card !== null);
    if (cards.length === 0) return null;
    return { reply: parsed.reply.slice(0, 500), products: cards, fallback: false, query: args.keywords };
  }

  private async recordEvent(
    userId: string,
    result: { reply?: string; products: AssistantProductCard[]; fallback: boolean; query: string | null },
  ): Promise<void> {
    await this.prisma.analyticsEvent.create({
      data: {
        type: 'AI_QUERY',
        source: 'AI_ASSISTANT',
        query: sanitizeAnalyticsQuery(result.query),
        userId,
        metadata: { resultCount: result.products.length, fallback: result.fallback },
      },
    });
  }

  private checkRate(userId: string): void {
    const now = Date.now();
    const bucket = (this.rateBuckets.get(userId) ?? []).filter((timestamp) => now - timestamp < RATE_WINDOW_MS);
    if (bucket.length >= RATE_LIMIT) {
      throw new HttpException({ code: ErrorCodes.ASSISTANT_RATE_LIMITED, message: 'Too many AI requests' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    bucket.push(now);
    this.rateBuckets.set(userId, bucket);
  }
}

function safeJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function parseRecommendation(content: string | null): { reply: string; recommendations: Recommendation[] } | null {
  if (!content) return null;
  const cleaned = content.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const parsed = safeJson<{ reply?: unknown; recommendations?: unknown }>(cleaned);
  if (!parsed || typeof parsed.reply !== 'string' || !Array.isArray(parsed.recommendations)) return null;
  const recommendations = parsed.recommendations
    .filter((item): item is Recommendation => Boolean(item) && typeof (item as Recommendation).productId === 'string')
    .map((item) => ({ productId: item.productId, reason: typeof item.reason === 'string' ? item.reason : undefined }));
  if (recommendations.length === 0) return null;
  return { reply: parsed.reply, recommendations };
}

/** 降级关键词：剥离价格表达与常见口语词，剩余词做 ILIKE 搜索。 */
export function extractFallbackQuery(message: string): { keywords: string; minPrice?: number; maxPrice?: number } {
  let maxPrice: number | undefined;
  const budget = /(?:预算|不超过|低于|少于)\s*(\d+(?:\.\d+)?)\s*(?:元|块|块钱)?/.exec(message);
  if (budget) maxPrice = Number(budget[1]);
  if (maxPrice === undefined) {
    const under = /(\d+(?:\.\d+)?)\s*(?:元|块|块钱)\s*(?:以内|以下|之内|左右|上下)?/.exec(message);
    if (under && /以内|以下|之内|左右|上下/.test(under[0])) maxPrice = Number(under[1]);
  }
  const minMatch = /(\d+(?:\.\d+)?)\s*(?:元|块|块钱)\s*(?:以上|起)/.exec(message);
  const minPrice = minMatch ? Number(minMatch[1]) : undefined;
  const cleaned = message
    .replace(/预算\s*\d+(?:\.\d+)?\s*(?:元|块|块钱)?/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:元|块|块钱)?\s*(?:以内|以下|之内|以上|起|左右|上下)?/g, ' ')
    .replace(/推荐|适合|帮我|帮忙|找|想要|想买|有没有|一款|一些|商品|东西|通勤|的|吗|呢|需要|请|一个|一双|件/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { keywords: cleaned === '' ? message.replace(/\d+(?:\.\d+)?/g, ' ').trim() : cleaned, minPrice, maxPrice };
}