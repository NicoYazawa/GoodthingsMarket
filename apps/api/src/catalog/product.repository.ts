import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { AdminListQuery, AdminProductListItem, ProductListQuery, ProductListItem, ProductPublic } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { toProductListItem } from './mappers.js';

type ListQuery = ProductListQuery & { status?: string };

@Injectable()
export class ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listBuyer(q: ProductListQuery): Promise<{ items: ProductListItem[]; total: number }> {
    return this.list(q, false);
  }

  async listAdmin(q: AdminListQuery): Promise<{ items: AdminProductListItem[]; total: number }> {
    const { items, total } = await this.list(q, true);
    // 管理端条目带 status（列表页需要状态徽标）
    const withStatus = await this.prisma.product.findMany({
      where: { id: { in: items.map((i) => i.id) } },
      select: { id: true, status: true },
    });
    const statusById = new Map(withStatus.map((r) => [r.id, r.status]));
    return { items: items.map((i) => ({ ...i, status: statusById.get(i.id) ?? 'DRAFT' })), total };
  }
  private async list(q: ListQuery, includeHidden: boolean): Promise<{ items: ProductListItem[]; total: number }> {
    const where = this.buildWhere(q, includeHidden);
    const orderBy =
      q.sort === 'price_asc'
        ? Prisma.sql`min_price ASC NULLS LAST`
        : q.sort === 'price_desc'
          ? Prisma.sql`min_price DESC NULLS LAST`
          : q.search
            ? Prisma.sql`GREATEST(similarity(p."nameI18n"->>'zh', ${q.search}), similarity(p."nameI18n"->>'en', ${q.search})) DESC, p."createdAt" DESC`
            : Prisma.sql`p."createdAt" DESC`;
    const offset = (q.page - 1) * q.limit;

    const countRows = await this.prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS total FROM "Product" p WHERE ${where}`;
    const total = countRows[0]?.total ?? 0;

    const idRows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p.id FROM "Product" p
      LEFT JOIN LATERAL (
        SELECT MIN(s.price)::float AS min_price FROM "ProductSku" s WHERE s."productId" = p.id
      ) mp ON true
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${q.limit} OFFSET ${offset}`;

    const items = await this.loadItems(idRows.map((r) => r.id));
    return { items, total };
  }

  async findBuyerDetail(id: string): Promise<ProductPublic | null> {
    const p = await this.prisma.product.findFirst({
      where: { id, status: 'ON_SALE' },
      include: { images: true, skus: true },
    });
    return p ? { ...toProductListItem(p), status: p.status } : null;
  }

  /** 管理端详情：任意状态（编辑器回填需要 OFF_SALE/DRAFT 商品）。 */
  async findAdminDetail(id: string): Promise<ProductPublic | null> {
    const p = await this.prisma.product.findFirst({
      where: { id },
      include: { images: true, skus: true },
    });
    return p ? { ...toProductListItem(p), status: p.status } : null;
  }

  private buildWhere(q: ListQuery, includeHidden: boolean): Prisma.Sql {
    const parts: Prisma.Sql[] = [];
    if (!includeHidden) parts.push(Prisma.sql`p."status" = 'ON_SALE'`);
    if (includeHidden && q.status) parts.push(Prisma.sql`p."status" = ${q.status}`);
    if (q.search) {
      // 字面匹配：转义 LIKE 元字符，否则用户输入的 % / _ 会被当通配符
      const like = `%${q.search.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      parts.push(Prisma.sql`((p."nameI18n"->>'zh') ILIKE ${like} OR (p."nameI18n"->>'en') ILIKE ${like}
        OR (p."descriptionI18n"->>'zh') ILIKE ${like} OR (p."descriptionI18n"->>'en') ILIKE ${like})`);
    }
    if (q.categoryId) parts.push(Prisma.sql`p."categoryId" = ${q.categoryId}`);
    // 契约语义：「存在 SKU 价格落在区间内」——双边界合并为单个 EXISTS（同一 SKU 满足两侧），
    // 否则 [50,1000] 的商品会被 [200,500] 跨界命中
    if (q.minPrice !== undefined && q.maxPrice !== undefined) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p.id AND s.price >= ${q.minPrice} AND s.price <= ${q.maxPrice})`);
    } else if (q.minPrice !== undefined) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p.id AND s.price >= ${q.minPrice})`);
    } else if (q.maxPrice !== undefined) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p.id AND s.price <= ${q.maxPrice})`);
    }
    return parts.length > 0 ? Prisma.join(parts, ' AND ') : Prisma.sql`TRUE`;
  }

  private async loadItems(ids: string[]): Promise<ProductListItem[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: { images: true, skus: true },
    });
    const byId = new Map(rows.map((r) => [r.id, toProductListItem(r)]));
    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }

  /** AI 导购工具：关键词（任一 token 模糊匹配）+ 价格区间 + 分类，仅 ON_SALE 且有库存；按相似度排序取 8 个。 */
  async searchForAssistant(input: AssistantSearchInput): Promise<AssistantProductHit[]> {
    const tokens = input.keywords
      .split(/\s+/)
      .map((token) => token.trim())
      .filter((token) => token.length > 0 && !/^\d+(\.\d+)?$/.test(token))
      .slice(0, 5);
    const tokenConds = tokens.map((token) => {
      const like = `%${token.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
      return Prisma.sql`((p."nameI18n"->>'zh') ILIKE ${like} OR (p."nameI18n"->>'en') ILIKE ${like} OR (p."descriptionI18n"->>'zh') ILIKE ${like} OR (p."descriptionI18n"->>'en') ILIKE ${like})`;
    });
    const skuConds: Prisma.Sql[] = [Prisma.sql`s."stock" > 0`];
    if (input.minPrice !== undefined) skuConds.push(Prisma.sql`s."price" >= ${input.minPrice}`);
    if (input.maxPrice !== undefined) skuConds.push(Prisma.sql`s."price" <= ${input.maxPrice}`);
    const skuClause = Prisma.sql`AND EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p."id" AND ${Prisma.join(skuConds, ' AND ')})`;
    const categoryClause = input.categoryId ? Prisma.sql`AND p."categoryId" = ${input.categoryId}` : Prisma.empty;
    const tokenClause = tokenConds.length > 0 ? Prisma.sql`AND (${Prisma.join(tokenConds, ' OR ')})` : Prisma.empty;
    const firstToken = tokens[0] ?? input.keywords.slice(0, 40);
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p."id" FROM "Product" p
      WHERE p."status" = 'ON_SALE' ${categoryClause} ${skuClause} ${tokenClause}
      ORDER BY GREATEST(
        similarity(p."nameI18n"->>'zh', ${firstToken}),
        similarity(p."nameI18n"->>'en', ${firstToken}),
        similarity(p."descriptionI18n"->>'zh', ${firstToken}),
        similarity(p."descriptionI18n"->>'en', ${firstToken})
      ) DESC, p."createdAt" DESC
      LIMIT 8`;
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) return [];
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: { images: { orderBy: { sort: 'asc' }, take: 1 }, skus: true },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    const hits: AssistantProductHit[] = [];
    for (const id of ids) {
      const product = byId.get(id);
      if (!product) continue;
      const affordable = product.skus.filter(
        (sku) =>
          sku.stock > 0 &&
          (input.minPrice === undefined || Number(sku.price) >= input.minPrice) &&
          (input.maxPrice === undefined || Number(sku.price) <= input.maxPrice),
      );
      if (affordable.length === 0) continue;
      const cheapest = affordable.reduce((min, sku) => (Number(sku.price) < Number(min.price) ? sku : min));
      const name = product.nameI18n as { zh?: string; en?: string };
      hits.push({
        productId: product.id,
        name: name.zh ?? name.en ?? product.id,
        price: Number(cheapest.price),
        imageUrl: product.images[0]?.url ?? null,
      });
    }
    return hits;
  }
}

export interface AssistantSearchInput {
  keywords: string;
  minPrice?: number;
  maxPrice?: number;
  categoryId?: string;
}

export interface AssistantProductHit {
  productId: string;
  name: string;
  price: number;
  imageUrl: string | null;
  /** AI 导购工具：关键词（多 token AND）+ 价格区间 + 分类，仅 ON_SALE、有库存，最多 8 个商品。 */

}