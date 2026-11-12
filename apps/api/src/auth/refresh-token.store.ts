import { Injectable } from '@nestjs/common';
import type { RefreshTokenRecord, RefreshTokenStore } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  // 与官方 InMemoryRefreshTokenStore 同语义的清扫门限：写入攒到阈值才清过期家族，
  // 小样本（契约测试）永不触发，过期夹具可回读；长期运行则有界增长。
  private savesSinceSweep = 0;
  private sweepAt = 1_024;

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
    // 契约：纯插入。已用/过期记录必须保留到清扫门限（getRefreshToken 由 TokenService 自行判定）。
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
    this.savesSinceSweep += 1;
    if (this.savesSinceSweep >= this.sweepAt) {
      await this.sweep(r.createdAt.getTime());
    }
  }

  /** 清扫 familyExpiresAt 已过的家族及其吊销标记（官方 store 同款语义）。 */
  private async sweep(now: number): Promise<void> {
    this.savesSinceSweep = 0;
    const expired = await this.prisma.refreshToken.findMany({
      where: { familyExpiresAt: { lte: new Date(now) } },
      select: { id: true, familyId: true },
    });
    if (expired.length === 0) return;
    const familyIds = [...new Set(expired.map((e) => e.familyId))];
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { id: { in: expired.map((e) => e.id) } } }),
      this.prisma.revokedTokenFamily.deleteMany({ where: { familyId: { in: familyIds } } }),
    ]);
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
