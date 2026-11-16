import { describe, expect, it } from 'vitest';
import { analyticsDaysSchema, trackEventSchema } from './analytics.js';
import { assistantChatSchema } from './assistant.js';

describe('analytics schemas', () => {
  it('事件采集：合法 type/source，可选 query/productId/metadata', () => {
    const parsed = trackEventSchema.parse({
      type: 'SEARCH',
      source: 'STANDARD',
      query: '蓝牙耳机',
      metadata: { resultCount: 3 },
    });
    expect(parsed.query).toBe('蓝牙耳机');
    expect(parsed.metadata?.resultCount).toBe(3);
    expect(() => trackEventSchema.parse({ type: 'UNKNOWN', source: 'STANDARD' })).toThrow();
    expect(() => trackEventSchema.parse({ type: 'SEARCH', source: 'OTHER' })).toThrow();
    expect(() => trackEventSchema.parse({ type: 'SEARCH', source: 'STANDARD', query: 'x'.repeat(201) })).toThrow();
  });

  it('看板 days：默认 7，允许 1..90，越界/非整数拒绝', () => {
    expect(analyticsDaysSchema.parse({})).toEqual({ days: 7 });
    expect(analyticsDaysSchema.parse({ days: '30' })).toEqual({ days: 30 });
    expect(() => analyticsDaysSchema.parse({ days: 0 })).toThrow();
    expect(() => analyticsDaysSchema.parse({ days: 91 })).toThrow();
    expect(() => analyticsDaysSchema.parse({ days: 2.5 })).toThrow();
  });
});

describe('assistant chat schema', () => {
  it('message trim 且 1..500，locale 默认 zh', () => {
    expect(assistantChatSchema.parse({ message: '  推荐蓝牙耳机  ' })).toEqual({ message: '推荐蓝牙耳机', locale: 'zh' });
    expect(() => assistantChatSchema.parse({ message: '   ' })).toThrow();
    expect(() => assistantChatSchema.parse({ message: 'x'.repeat(501) })).toThrow();
    expect(() => assistantChatSchema.parse({ message: 'hi', locale: 'fr' })).toThrow();
  });
});
