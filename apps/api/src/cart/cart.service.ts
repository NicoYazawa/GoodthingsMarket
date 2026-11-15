import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AddItemInput, CartItemPublic, CartPublic, UpdateItemInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const ITEM_INCLUDE = {
  sku: { include: { product: { include: { images: { orderBy: { sort: 'asc' as const } } } } } },
} satisfies Prisma.CartItemInclude;

type ItemRow = Prisma.CartItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

function toItemPublic(row: ItemRow): CartItemPublic {
  const product = row.sku.product;
  return {
    id: row.id,
    skuId: row.skuId,
    quantity: row.quantity,
    specName: row.sku.specName,
    price: Number(row.sku.price),
    stock: row.sku.stock,
    productId: product.id,
    nameI18n: product.nameI18n as unknown as { zh: string; en: string },
    imageUrl: product.images[0]?.url ?? null,
  };
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartPublic> {
    return this.loadCart(userId);
  }

  async addItem(userId: string, input: AddItemInput): Promise<CartPublic> {
    const sku = await this.prisma.productSku.findUnique({
      where: { id: input.skuId },
      include: { product: { select: { status: true } } },
    });
    if (!sku || sku.product.status !== 'ON_SALE') {
      throw new BadRequestException({ code: ErrorCodes.SKU_UNAVAILABLE, message: 'SKU unavailable' });
    }
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_skuId: { cartId: cart.id, skuId: input.skuId } },
    });
    const newQty = (existing?.quantity ?? 0) + input.quantity;
    this.assertStock(sku.stock, newQty);
    if (existing) {
      await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: newQty } });
    } else {
      await this.prisma.cartItem.create({ data: { cartId: cart.id, skuId: input.skuId, quantity: input.quantity } });
    }
    return this.loadCart(userId);
  }

  async updateItem(userId: string, itemId: string, input: UpdateItemInput): Promise<CartPublic> {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      include: { sku: { select: { stock: true } } },
    });
    if (!item) throw this.itemNotFound();
    this.assertStock(item.sku.stock, input.quantity);
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity: input.quantity } });
    return this.loadCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<void> {
    const item = await this.prisma.cartItem.findFirst({ where: { id: itemId, cart: { userId } } });
    if (!item) throw this.itemNotFound();
    await this.prisma.cartItem.delete({ where: { id: itemId } });
  }

  private async loadCart(userId: string): Promise<CartPublic> {
    const items = await this.prisma.cartItem.findMany({
      where: { cart: { userId } },
      include: ITEM_INCLUDE,
      orderBy: { id: 'asc' },
    });
    const mapped = items.map(toItemPublic);
    return { items: mapped, totalAmount: mapped.reduce((sum, i) => sum + i.price * i.quantity, 0) };
  }

  private assertStock(stock: number, quantity: number): void {
    if (quantity > stock) {
      throw new BadRequestException({ code: ErrorCodes.INSUFFICIENT_STOCK, message: 'Insufficient stock' });
    }
  }

  private itemNotFound(): NotFoundException {
    return new NotFoundException({ code: ErrorCodes.CART_ITEM_NOT_FOUND, message: 'Cart item not found' });
  }
}
