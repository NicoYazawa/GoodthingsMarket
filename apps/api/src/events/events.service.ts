import { BadRequestException, Injectable } from '@nestjs/common';
import { ErrorCodes, type TrackEventInput } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const NEEDS_QUERY = new Set(['SEARCH', 'AI_QUERY']);
const NEEDS_PRODUCT = new Set(['PRODUCT_CLICK', 'PRODUCT_VIEW', 'ADD_TO_CART']);

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 采集行为事件；userId 由鉴权层决定（公开端点传 null），不接受请求体自报。 */
  async track(input: TrackEventInput, userId: string | null): Promise<{ id: string }> {
    if (NEEDS_QUERY.has(input.type) && !input.query) {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'query is required for this event type' });
    }
    if (NEEDS_PRODUCT.has(input.type) && !input.productId) {
      throw new BadRequestException({ code: ErrorCodes.VALIDATION_FAILED, message: 'productId is required for this event type' });
    }
    const event = await this.prisma.analyticsEvent.create({
      data: {
        type: input.type,
        source: input.source,
        query: input.query ?? null,
        productId: input.productId ?? null,
        userId,
        metadata: (input.metadata ?? {}) as object,
      },
      select: { id: true },
    });
    return event;
  }
}
