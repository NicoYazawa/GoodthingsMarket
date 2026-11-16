import { describe, expect, it } from 'vitest';
import {
  adminListQuerySchema,
  createProductSchema,
  productListItemSchema,
  productListQuerySchema,
  skuInputSchema,
  skuPublicSchema,
  updateProductSchema,
} from './product.js';
import { createCategorySchema, updateCategorySchema } from './category.js';
import { adminOrderListQuerySchema, createOrderSchema, orderListQuerySchema, shipOrderSchema } from './order.js';
import { analyticsDaysSchema, trackEventSchema } from './analytics.js';
import { assistantChatSchema } from './assistant.js';
import { createAddressSchema, updateAddressSchema } from './address.js';
import { addItemSchema, updateItemSchema } from './cart.js';

const sku = { specName: 's', price: 1, stock: 0, skuCode: 'c' };
const productBase = {
  categoryId: 'c1',
  nameI18n: { zh: '商品', en: 'P' },
  descriptionI18n: { zh: '描述', en: 'd' },
  skus: [sku],
};

describe('product 边界（变异测试用）', () => {
  it.each([
    [{ page: 1 }, true],
    [{ page: 0 }, false],
    [{ page: -1 }, false],
    [{ page: 1.5 }, false],
    [{ limit: 1 }, true],
    [{ limit: 50 }, true],
    [{ limit: 0 }, false],
    [{ limit: 51 }, false],
    [{ search: 'a'.repeat(100) }, true],
    [{ search: 'a'.repeat(101) }, false],
    [{ minPrice: 0 }, true],
    [{ minPrice: -1 }, false],
    [{ maxPrice: 0 }, true],
    [{ maxPrice: -1 }, false],
    [{ minPrice: 10, maxPrice: 10 }, true],
    [{ minPrice: 11, maxPrice: 10 }, false],
    [{ minPrice: 10 }, true],
    [{ maxPrice: 10 }, true],
    [{ categoryId: '' }, true],
    [{ sort: 'newest' }, true],
    [{ sort: 'price_asc' }, true],
    [{ sort: 'price_desc' }, true],
    [{ sort: 'unknown' }, false],
  ] as const)('productListQuery %j → %s', (input, ok) => {
    if (ok) expect(productListQuerySchema.safeParse(input).success).toBe(true);
    else expect(productListQuerySchema.safeParse(input).success).toBe(false);
  });

  it('skuInput 边界与消息', () => {
    expect(skuInputSchema.safeParse({ ...sku, specName: 'a'.repeat(100) }).success).toBe(true);
    expect(skuInputSchema.safeParse({ ...sku, specName: 'a'.repeat(101) }).success).toBe(false);
    expect(skuInputSchema.safeParse({ ...sku, skuCode: 'a'.repeat(50) }).success).toBe(true);
    expect(skuInputSchema.safeParse({ ...sku, skuCode: 'a'.repeat(51) }).success).toBe(false);
    expect(skuInputSchema.safeParse({ ...sku, price: 0.01 }).success).toBe(true);
    expect(skuInputSchema.safeParse({ ...sku, price: 0 }).success).toBe(false);
    expect(skuInputSchema.safeParse({ ...sku, stock: 0 }).success).toBe(true);
    expect(skuInputSchema.safeParse({ ...sku, stock: -1 }).success).toBe(false);
    expect(skuInputSchema.safeParse({ ...sku, stock: 1.5 }).success).toBe(false);
  });

  it('createProduct 状态枚举/默认值/图片校验', () => {
    for (const status of ['DRAFT', 'ON_SALE', 'OFF_SALE'] as const) {
      expect(createProductSchema.safeParse({ ...productBase, status }).data?.status).toBe(status);
    }
    expect(createProductSchema.safeParse({ ...productBase, status: 'HIDDEN' }).success).toBe(false);
    expect(createProductSchema.parse(productBase)).toMatchObject({ status: 'DRAFT', images: [] });
    expect(createProductSchema.safeParse({ ...productBase, images: [{ url: 'https://x.test/a.jpg', sort: 0 }] }).success).toBe(true);
    expect(createProductSchema.safeParse({ ...productBase, images: [{ url: 'not-a-url', sort: 0 }] }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...productBase, images: [{ url: 'https://x.test/a.jpg', sort: -1 }] }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...productBase, skus: [] }).success).toBe(false);
  });

  it('updateProduct 空更新/部分字段/SKU id', () => {
    expect(updateProductSchema.safeParse({}).success).toBe(false);
    expect(updateProductSchema.safeParse({ nameI18n: { zh: 'a', en: 'b' } }).success).toBe(true);
    expect(updateProductSchema.safeParse({ skus: [{ ...sku, id: 'sku-1' }] }).success).toBe(true);
    expect(updateProductSchema.safeParse({ skus: [] }).success).toBe(false);
    expect(updateProductSchema.safeParse({ status: 'ON_SALE' }).success).toBe(true);
    expect(updateProductSchema.safeParse({ status: 'BAD' }).success).toBe(false);
  });
});

  it('productList refine 消息与 path', () => {
    const bad = productListQuerySchema.safeParse({ minPrice: 20, maxPrice: 10 });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('minPrice must be <= maxPrice');
    expect(bad.error?.issues[0]?.path).toEqual(['minPrice']);
    const empty = updateProductSchema.safeParse({});
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe('empty update');
  });
describe('category 边界', () => {
  it.each([
    ['home', true],
    ['home-decor', true],
    ['home_decor', false],
    ['Home', false],
    ['', false],
    ['a'.repeat(50), true],
    ['a'.repeat(51), false],
  ] as const)('slug %j → %s', (slug, ok) => {
    const input = { slug, nameI18n: { zh: '名', en: 'n' } };
    expect(createCategorySchema.safeParse(input).success).toBe(ok);
  });

  it('sort 非负整数默认 0；parentId 空串拒绝；update 支持 null/空更新拒绝', () => {
    expect(createCategorySchema.parse({ slug: 'a', nameI18n: { zh: 'a', en: 'a' } }).sort).toBe(0);
    expect(createCategorySchema.safeParse({ slug: 'a', nameI18n: { zh: 'a', en: 'a' }, sort: -1 }).success).toBe(false);
    expect(createCategorySchema.safeParse({ slug: 'a', nameI18n: { zh: 'a', en: 'a' }, sort: 1.5 }).success).toBe(false);
    expect(createCategorySchema.safeParse({ slug: 'a', nameI18n: { zh: 'a', en: 'a' }, parentId: '' }).success).toBe(false);
    expect(updateCategorySchema.safeParse({ parentId: null }).success).toBe(true);
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
  });
});

  it('slug 正则细节：连字符/数字允许，空格/点/斜杠/下划线/大写拒绝', () => {
    const names = { zh: '名', en: 'n' };
    for (const slug of ['a-b', 'a--b', '123', 'a1-b2']) {
      expect(createCategorySchema.safeParse({ slug, nameI18n: names }).success).toBe(true);
    }
    for (const slug of ['a', 'a-b-c', '0', 'z9']) {
      expect(createCategorySchema.safeParse({ slug, nameI18n: { zh: '名', en: 'n' } }).success).toBe(true);
    }
    for (const slug of [' home', 'home ', 'home!', '家居', 'home\\decor']) {
      expect(createCategorySchema.safeParse({ slug, nameI18n: { zh: '名', en: 'n' } }).success).toBe(false);
    }    for (const slug of ['a b', 'a.b', 'a/b', 'a_b', 'A', 'aB']) {
      expect(createCategorySchema.safeParse({ slug, nameI18n: names }).success).toBe(false);
    }
    const empty = updateCategorySchema.safeParse({});
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe('empty update');
  });
describe('order 边界', () => {
  it.each([
    [{}, true],
    [{ page: 0 }, false],
    [{ limit: 0 }, false],
    [{ limit: 50 }, true],
    [{ limit: 51 }, false],
    [{ status: 'PAID' }, true],
    [{ status: 'BAD' }, false],
  ] as const)('orderListQuery %j → %s', (input, ok) => {
    expect(orderListQuerySchema.safeParse(input).success).toBe(ok);
  });

  it('adminOrderList：orderNo ≤50、status 枚举', () => {
    expect(adminOrderListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(adminOrderListQuerySchema.safeParse({ orderNo: 'a'.repeat(50) }).success).toBe(true);
    expect(adminOrderListQuerySchema.safeParse({ orderNo: 'a'.repeat(51) }).success).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ limit: 50 }).success).toBe(true);
    expect(adminOrderListQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
  });

  it('shipOrder：单号 trim/长度、carrier 可选/空串归一', () => {
    expect(shipOrderSchema.safeParse({ trackingNo: 'SF1' }).success).toBe(true);
    expect(shipOrderSchema.safeParse({ trackingNo: '  ' }).success).toBe(false);
    expect(shipOrderSchema.safeParse({ trackingNo: 'a'.repeat(64) }).success).toBe(true);
    expect(shipOrderSchema.safeParse({ trackingNo: 'a'.repeat(65) }).success).toBe(false);
    expect(shipOrderSchema.parse({ trackingNo: 'SF1', carrier: '' }).carrier).toBeUndefined();
    expect(shipOrderSchema.parse({ trackingNo: 'SF1', carrier: '  ' }).carrier).toBeUndefined();
    expect(shipOrderSchema.parse({ trackingNo: 'SF1', carrier: '顺丰' }).carrier).toBe('顺丰');
    expect(shipOrderSchema.safeParse({ trackingNo: 'SF1', carrier: 'a'.repeat(50) }).success).toBe(true);
    expect(shipOrderSchema.safeParse({ trackingNo: 'SF1', carrier: 'a'.repeat(51) }).success).toBe(false);
  });
});

describe('analytics 边界', () => {
  it.each([
    [{}, 7],
    [{ days: 7 }, 7],
    [{ days: 30 }, 30],
    [{ days: '30' }, 30],
  ] as const)('days %j → %s', (input, expected) => {
    expect(analyticsDaysSchema.parse(input).days).toBe(expected);
  });
  it.each([[6], [31], [0], [-7], [1.5], ['abc']] as const)('非法 days %j 拒绝', (days) => {
    expect(analyticsDaysSchema.safeParse({ days }).success).toBe(false);
  });

  it('事件 schema：全部枚举值合法，query/productId 长度边界', () => {
    for (const type of ['SEARCH', 'AI_QUERY', 'PRODUCT_CLICK', 'PRODUCT_VIEW', 'ADD_TO_CART'] as const) {
      expect(trackEventSchema.safeParse({ type, source: 'DIRECT' }).success).toBe(true);
    }
    for (const source of ['STANDARD', 'AI_ASSISTANT', 'DIRECT'] as const) {
      expect(trackEventSchema.safeParse({ type: 'SEARCH', source }).success).toBe(true);
    }
    expect(trackEventSchema.safeParse({ type: 'SEARCH', source: 'STANDARD', query: 'a'.repeat(200) }).success).toBe(true);
    expect(trackEventSchema.safeParse({ type: 'SEARCH', source: 'STANDARD', query: 'a'.repeat(201) }).success).toBe(false);
    expect(trackEventSchema.safeParse({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'a'.repeat(64) }).success).toBe(true);
    expect(trackEventSchema.safeParse({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'a'.repeat(65) }).success).toBe(false);
  });
});

  it('days refine 消息与 trackEvent query trim', () => {
    const bad = analyticsDaysSchema.safeParse({ days: 14 });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('days must be 7 or 30');
    expect(trackEventSchema.parse({ type: 'SEARCH', source: 'STANDARD', query: '  耳机  ' }).query).toBe('耳机');
    const tooLong = trackEventSchema.safeParse({ type: 'SEARCH', source: 'STANDARD', query: 'a'.repeat(201) });
    expect(tooLong.success).toBe(false);
  });
describe('assistant 边界', () => {
  it('message trim/长度、locale 枚举/默认', () => {
    expect(assistantChatSchema.parse({ message: '  hi  ' })).toEqual({ message: 'hi', locale: 'zh' });
    expect(assistantChatSchema.parse({ message: 'hi', locale: 'en' }).locale).toBe('en');
    expect(assistantChatSchema.safeParse({ message: 'a'.repeat(500) }).success).toBe(true);
    expect(assistantChatSchema.safeParse({ message: 'a'.repeat(501) }).success).toBe(false);
    expect(assistantChatSchema.safeParse({ message: '   ' }).success).toBe(false);
    expect(assistantChatSchema.safeParse({ message: 'hi', locale: 'fr' }).success).toBe(false);
  });
});

  it('updateAddress 空更新消息', () => {
    const empty = updateAddressSchema.safeParse({});
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe('empty update');
  });
describe('address/cart 边界', () => {
  const base = { receiverName: '张三', phone: '13800138000', province: 'p', city: 'c', district: 'd', detail: 'x' };
  it('address 字段边界与默认', () => {
    expect(createAddressSchema.parse(base).isDefault).toBe(false);
    expect(createAddressSchema.safeParse({ ...base, phone: '12345' }).success).toBe(false);
    expect(createAddressSchema.safeParse({ ...base, phone: '1'.repeat(20) }).success).toBe(true);
    expect(createAddressSchema.safeParse({ ...base, phone: '1'.repeat(21) }).success).toBe(false);
    expect(createAddressSchema.safeParse({ ...base, detail: 'x'.repeat(201) }).success).toBe(false);
    expect(updateAddressSchema.safeParse({}).success).toBe(false);
    expect(updateAddressSchema.safeParse({ phone: '123456' }).success).toBe(true);
  });

  it('cart 数量 1..99', () => {
    expect(addItemSchema.safeParse({ skuId: 's', quantity: 1 }).success).toBe(true);
    expect(addItemSchema.safeParse({ skuId: 's', quantity: 99 }).success).toBe(true);
    expect(addItemSchema.safeParse({ skuId: 's', quantity: 0 }).success).toBe(false);
    expect(addItemSchema.safeParse({ skuId: 's', quantity: 100 }).success).toBe(false);
    expect(updateItemSchema.safeParse({ quantity: 1.5 }).success).toBe(false);
    expect(updateItemSchema.safeParse({ quantity: 0 }).success).toBe(false);
  });
});

describe('admin list / createOrder / 公开 schema', () => {
  it('adminListQuery：默认值/status/价格 refine 消息与 path', () => {
    expect(adminListQuerySchema.parse({})).toMatchObject({ page: 1, limit: 12, sort: 'newest' });
    expect(adminListQuerySchema.parse({ status: 'ON_SALE' }).status).toBe('ON_SALE');
    expect(adminListQuerySchema.safeParse({ status: 'BAD' }).success).toBe(false);
    expect(adminListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(adminListQuerySchema.safeParse({ page: 1.5 }).success).toBe(false);
    expect(adminListQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(adminListQuerySchema.safeParse({ search: 'a'.repeat(101) }).success).toBe(false);
    const bad = adminListQuerySchema.safeParse({ minPrice: 5, maxPrice: 1 });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('minPrice must be <= maxPrice');
    expect(bad.error?.issues[0]?.path).toEqual(['minPrice']);
  });

  it('createOrder：地址/条目/SKU/数量边界与条目上限', () => {
    const item = { skuId: 'sku-1', quantity: 1 };
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [item] }).success).toBe(true);
    expect(createOrderSchema.safeParse({ addressId: '', items: [item] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [{ skuId: '', quantity: 1 }] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [{ skuId: 's', quantity: 0 }] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [{ skuId: 's', quantity: 99 }] }).success).toBe(true);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [{ skuId: 's', quantity: 100 }] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: Array.from({ length: 50 }, () => item) }).success).toBe(true);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: Array.from({ length: 51 }, () => item) }).success).toBe(false);
    expect(createOrderSchema.safeParse({ addressId: 'a1', items: [{ skuId: 's', quantity: 1.5 }] }).success).toBe(false);
  });

  it('skuPublic/productListItem：字段类型与整数库存', () => {
    expect(skuPublicSchema.safeParse({ id: 's', specName: 'x', price: 1, stock: 0, skuCode: 'c' }).success).toBe(true);
    expect(skuPublicSchema.safeParse({ id: 's', specName: 'x', price: 1, stock: 1.5, skuCode: 'c' }).success).toBe(false);
    expect(skuPublicSchema.safeParse({ id: 's', specName: 'x', price: '1', stock: 1, skuCode: 'c' }).success).toBe(false);
    const item = {
      id: 'p1',
      categoryId: 'c1',
      nameI18n: { zh: 'a', en: 'b' },
      descriptionI18n: { zh: 'a', en: 'b' },
      images: [{ id: 'i', url: 'https://x', sort: 0 }],
      skus: [{ id: 's', specName: 'x', price: 1, stock: 0, skuCode: 'c' }],
      minPrice: 1,
      maxPrice: 1,
      createdAt: new Date().toISOString(),
    };
    expect(productListItemSchema.safeParse(item).success).toBe(true);
    expect(productListItemSchema.safeParse({ ...item, images: [{ id: 'i', sort: 0 }] }).success).toBe(false);
    expect(productListItemSchema.safeParse({ ...item, skus: [{ id: 's', specName: 'x', price: 1, stock: 1.2, skuCode: 'c' }] }).success).toBe(false);
  });
});