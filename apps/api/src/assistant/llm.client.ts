import { Injectable, Logger } from '@nestjs/common';

export const LLM_CLIENT = Symbol('LLM_CLIENT');

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmToolCall {
  name: string;
  arguments: string;
}

export interface LlmCompletionResult {
  content: string | null;
  toolCalls: LlmToolCall[];
}

export interface LlmClient {
  complete(messages: LlmMessage[], options?: { json?: boolean }): Promise<LlmCompletionResult>;
}

/** 仅暴露商品搜索一个工具（防 prompt 注入越权）。 */
export const SEARCH_PRODUCTS_TOOL = {
  type: 'function',
  function: {
    name: 'searchProducts',
    description: '按关键词/价格区间/分类搜索在售商品，返回最多 8 个商品。',
    parameters: {
      type: 'object',
      properties: {
        keywords: { type: 'string', description: '商品关键词，如「蓝牙耳机」' },
        minPrice: { type: 'number', description: '最低价（元），可选' },
        maxPrice: { type: 'number', description: '最高价（元），可选' },
        categoryId: { type: 'string', description: '分类 id，可选' },
      },
      required: ['keywords'],
    },
  },
} as const;

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ function?: { name?: string; arguments?: string } }> } }>;
}

/** OpenAI 兼容 /chat/completions 客户端（DeepSeek 等）；8s 超时，失败抛错由上层降级。 */
@Injectable()
export class OpenAiCompatibleClient implements LlmClient {
  private readonly logger = new Logger(OpenAiCompatibleClient.name);

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async complete(messages: LlmMessage[], options?: { json?: boolean }): Promise<LlmCompletionResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          messages,
          ...(options?.json ? { response_format: { type: 'json_object' } } : { tools: [SEARCH_PRODUCTS_TOOL], tool_choice: 'auto' }),
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
      const body = (await res.json()) as ChatCompletionResponse;
      const message = body.choices?.[0]?.message;
      const toolCalls = (message?.tool_calls ?? [])
        .map((call) => call.function)
        .filter((fn): fn is { name: string; arguments: string } => Boolean(fn?.name))
        .map((fn) => ({ name: fn.name, arguments: fn.arguments ?? '{}' }));
      return { content: message?.content ?? null, toolCalls };
    } catch (error) {
      this.logger.warn(`LLM call failed: ${String(error)}`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** 未配置 LLM（无 base/key）时的客户端：调用即失败，触发服务端降级。 */
export class UnconfiguredLlmClient implements LlmClient {
  async complete(): Promise<LlmCompletionResult> {
    throw new Error('LLM not configured');
  }
}
