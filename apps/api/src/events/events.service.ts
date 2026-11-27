import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCodes, type TrackEventInput } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { sanitizeAnalyticsQuery } from '../common/pii.js';

const NEEDS_QUERY = new Set(['SEARCH', 'AI_QUERY']);
const NEEDS_PRODUCT = new Set(['PRODUCT_CLICK', 'PRODUCT_VIEW', 'ADD_TO_CART']);
const MAX_METADATA_BYTES = 2_000;
const PUBLIC_RATE_LIMIT = 120;
const PUBLIC_RATE_WINDOW_MS = 60_000;

@Injectable()
export class EventsService {
  private readonly publicBuckets = new Map<string, number[]>();

  constructor(private readonly prisma: PrismaService) {}

  /** 采集行为事件；userId 由鉴权层决定（公开端点传 null），不接受请求体自报。 */
  async track(input: TrackEventInput, userId: string | null, ip?: string): Promise<{ id: string }> {
    if (userId === null && ip) this.checkPublicRate(ip);
    if (userId === null && input.type === 'AI_QUERY') {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'AI_QUERY requires authentication' });
    }
    if (NEEDS_QUERY.has(input.type) && !input.query) {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'query is required for this event type' });
    }
    if (NEEDS_PRODUCT.has(input.type) && !input.productId) {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'productId is required for this event type' });
    }
    const metadata = input.metadata ?? {};
    if (Buffer.byteLength(JSON.stringify(metadata), 'utf8') > MAX_METADATA_BYTES) {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'metadata too large' });
    }
    const event = await this.prisma.analyticsEvent.create({
      data: {
        type: input.type,
        source: input.source,
        query: sanitizeAnalyticsQuery(input.query),
        productId: input.productId ?? null,
        userId,
        metadata: metadata as object,
      },
      select: { id: true },
    });
    return event;
  }

  private checkPublicRate(ip: string): void {
    const now = Date.now();
    const bucket = (this.publicBuckets.get(ip) ?? []).filter((timestamp) => now - timestamp < PUBLIC_RATE_WINDOW_MS);
    if (bucket.length >= PUBLIC_RATE_LIMIT) {
      throw new HttpException({ code: ErrorCodes.RATE_LIMITED, message: 'Too many events' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    bucket.push(now);
    this.publicBuckets.set(ip, bucket);
    if (this.publicBuckets.size > 10_000) this.publicBuckets.clear();
  }
}