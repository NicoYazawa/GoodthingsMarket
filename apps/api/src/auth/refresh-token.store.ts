import { Injectable } from '@nestjs/common';
import type { RefreshTokenRecord, RefreshTokenStore } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(row: {
    id: string; familyId: string; userId: string; createdAt: Date; expiresAt: Date;
    familyExpiresAt: Date; usedAt: Date | null; claims: unknown;
  }): RefreshTokenRecord {
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims as Record<string, unknown> } : {}),
    };
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    return row ? this.toRecord(row) : undefined;
  }

  async saveRefreshToken(r: RefreshTokenRecord): Promise<void> {
    // 契约：纯插入。已用/过期记录也必须保留（getRefreshToken 由 TokenService 自行判定），
    // 任何隐式清理都会破坏契约（过期记录回读、并发轮换竞态）。
    await this.prisma.refreshToken.create({
      data: {
        id: r.id,
        familyId: r.familyId,
        userId: r.userId,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        familyExpiresAt: r.familyExpiresAt,
        usedAt: r.usedAt ?? null,
        claims: (r.claims ?? undefined) as object | undefined,
      },
    });
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // 契约要求：单条条件写，绝不能先读后写
    const res = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return res.count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    // createMany + skipDuplicates 是原子幂等写；并发 upsert 不是原子的（会抛 P2002）
    await this.prisma.revokedTokenFamily.createMany({
      data: [{ familyId, revokedAt: new Date() }],
      skipDuplicates: true,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.prisma.revokedTokenFamily.findUnique({ where: { familyId } })) !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.findMany({
      where: { userId },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    if (families.length === 0) return;
    await this.prisma.revokedTokenFamily.createMany({
      data: families.map((f) => ({ familyId: f.familyId, revokedAt: new Date() })),
      skipDuplicates: true,
    });
  }
}
