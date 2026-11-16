import { describe, expect, it } from 'vitest';
import { I18nTextSchema } from './common.js';
import {
  createProductSchema,
  productListQuerySchema,
  skuInputSchema,
  updateProductSchema,
} from './product.js';
import { createCategorySchema, updateCategorySchema } from './category.js';
import { createAddressSchema, updateAddressSchema } from './address.js';
import { addItemSchema, updateItemSchema } from './cart.js';
import { ErrorCodes } from '../errors.js';

describe('common schemas', () => {
  it('I18nTextSchema 要求 zh/en 双语', () => {
    expect(I18nTextSchema.parse({ zh: '中文', en: 'English' })).toEqual({ zh: '中文', en: 'English' });
    expect(() => I18nTextSchema.parse({ zh: '只有中文' })).toThrow();
    expect(() => I18nTextSchema.parse({ en: 'only en' })).toThrow();
  });
});

describe('product schemas', () => {
  it('列表查询：coerce 数字、默认值、minPrice<=maxPrice 校验', () => {
    expect(productListQuerySchema.parse({})).toMatchObject({ page: 1, limit: 12, sort: 'newest' });
    expect(productListQuerySchema.parse({ page: '2', limit: '6' })).toMatchObject({ page: 2, limit: 6 });
    expect(productListQuerySchema.parse({ minPrice: '10', maxPrice: '20' })).toMatchObject({ minPrice: 10, maxPrice: 20 });
    expect(() => productListQuerySchema.parse({ minPrice: 30, maxPrice: 10 })).toThrow();
    expect(() => productListQuerySchema.parse({ limit: 51 })).toThrow();
    expect(() => productListQuerySchema.parse({ sort: 'unknown' })).toThrow();
  });

  it('SKU 输入：价格正数、库存非负整数、字段长度', () => {
    expect(skuInputSchema.parse({ specName: '白色', price: 1, stock: 0, skuCode: 'S1' })).toBeTruthy();
    expect(() => skuInputSchema.parse({ specName: '', price: 1, stock: 0, skuCode: 'S1' })).toThrow();
    expect(() => skuInputSchema.parse({ specName: 'x', price: 0, stock: 0, skuCode: 'S1' })).toThrow();
    expect(() => skuInputSchema.parse({ specName: 'x', price: 1, stock: -1, skuCode: 'S1' })).toThrow();
    expect(() => skuInputSchema.parse({ specName: 'x', price: 1, stock: 1.5, skuCode: 'S1' })).toThrow();
  });

  it('创建商品：默认 DRAFT/空图片、至少一个 SKU', () => {
    const parsed = createProductSchema.parse({
      categoryId: 'c1',
      nameI18n: { zh: '商品', en: 'Product' },
      descriptionI18n: { zh: '描述', en: 'desc' },
      skus: [{ specName: '默认', price: 10, stock: 1, skuCode: 'A' }],
    });
    expect(parsed).toMatchObject({ status: 'DRAFT', images: [] });
    expect(() =>
      createProductSchema.parse({
        categoryId: 'c1',
        nameI18n: { zh: '商品', en: 'Product' },
        descriptionI18n: { zh: '描述', en: 'desc' },
        skus: [],
      }),
    ).toThrow();
  });

  it('更新商品：空对象拒绝；SKU 可带 id（更新既有行）', () => {
    expect(() => updateProductSchema.parse({})).toThrow();
    const parsed = updateProductSchema.parse({
      skus: [{ id: 'sku-1', specName: '白色', price: 10, stock: 3, skuCode: 'A' }],
    });
    expect(parsed.skus?.[0]?.id).toBe('sku-1');
  });
});

describe('category schemas', () => {
  it('slug 仅小写字母/数字/连字符；sort 默认 0', () => {
    expect(createCategorySchema.parse({ slug: 'home-decor', nameI18n: { zh: '家居', en: 'Home' } })).toMatchObject({ sort: 0 });
    expect(() => createCategorySchema.parse({ slug: 'Home Decor', nameI18n: { zh: '家居', en: 'Home' } })).toThrow();
    expect(() => createCategorySchema.parse({ slug: '', nameI18n: { zh: '家居', en: 'Home' } })).toThrow();
  });

  it('更新分类：parentId 可显式置 null（移回根级）；空更新拒绝', () => {
    expect(updateCategorySchema.parse({ parentId: null })).toEqual({ parentId: null });
    expect(() => updateCategorySchema.parse({})).toThrow();
  });
});

describe('address schemas', () => {
  const base = { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' };

  it('创建地址：isDefault 默认 false；手机号长度校验', () => {
    expect(createAddressSchema.parse(base)).toMatchObject({ isDefault: false });
    expect(() => createAddressSchema.parse({ ...base, phone: '123' })).toThrow();
    expect(() => createAddressSchema.parse({ ...base, receiverName: '' })).toThrow();
  });

  it('更新地址：部分字段合法；空更新拒绝', () => {
    expect(updateAddressSchema.parse({ isDefault: true })).toEqual({ isDefault: true });
    expect(() => updateAddressSchema.parse({})).toThrow();
  });
});

describe('cart schemas', () => {
  it('加购/改数量：1..99 整数', () => {
    expect(addItemSchema.parse({ skuId: 'sku-1', quantity: 2 })).toBeTruthy();
    expect(updateItemSchema.parse({ quantity: 99 })).toBeTruthy();
    expect(() => addItemSchema.parse({ skuId: '', quantity: 1 })).toThrow();
    expect(() => addItemSchema.parse({ skuId: 'sku-1', quantity: 0 })).toThrow();
    expect(() => updateItemSchema.parse({ quantity: 100 })).toThrow();
    expect(() => updateItemSchema.parse({ quantity: 1.5 })).toThrow();
  });
});

describe('error codes', () => {
  it('错误码键值一致且不重复', () => {
    const entries = Object.entries(ErrorCodes);
    expect(entries.length).toBeGreaterThan(20);
    for (const [key, value] of entries) expect(value).toBe(key);
    expect(new Set(Object.values(ErrorCodes)).size).toBe(entries.length);
    expect(ErrorCodes.PAYMENT_AMOUNT_MISMATCH).toBe('PAYMENT_AMOUNT_MISMATCH');
  });
});
