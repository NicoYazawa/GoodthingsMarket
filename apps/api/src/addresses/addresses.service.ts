import { Injectable, NotFoundException } from '@nestjs/common';
import type { AddressPublic, CreateAddressInput, UpdateAddressInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Address } from '../generated/prisma/client.js';

function toPublic(a: Address): AddressPublic {
  return {
    id: a.id,
    receiverName: a.receiverName,
    phone: a.phone,
    province: a.province,
    city: a.city,
    district: a.district,
    detail: a.detail,
    isDefault: a.isDefault,
  };
}

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<AddressPublic[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toPublic);
  }

  async create(userId: string, input: CreateAddressInput): Promise<AddressPublic> {
    const a = await this.prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      }
      return tx.address.create({ data: { ...input, userId } });
    });
    return toPublic(a);
  }

  async update(userId: string, id: string, input: UpdateAddressInput): Promise<AddressPublic> {
    const a = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, userId } });
      if (!existing) throw this.notFound();
      if (input.isDefault === true) {
        await tx.address.updateMany({ where: { userId, isDefault: true, id: { not: id } }, data: { isDefault: false } });
      }
      return tx.address.update({ where: { id }, data: input });
    });
    return toPublic(a);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!existing) throw this.notFound();
    await this.prisma.address.delete({ where: { id } });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ErrorCodes.ADDRESS_NOT_FOUND, message: 'Address not found' });
  }
}
