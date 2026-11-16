import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { CreatePaymentInput } from '@gm/shared';
import { createPaymentSchema } from '@gm/shared';
import { Public } from '@nestjs/authentication';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PaymentProviderRegistry } from './payment-provider.registry.js';
import { PaymentsService } from './payments.service.js';
import { PaymentSettlementService } from './payment-settlement.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly settlement: PaymentSettlementService,
    private readonly registry: PaymentProviderRegistry,
  ) {}

  @Post('orders/:id/payments')
  create(
    @Req() req: AuthedRequest,
    @Param('id') orderId: string,
    @Body({ schema: createPaymentSchema }) body: CreatePaymentInput,
  ) {
    return this.payments.create(req.user.id, orderId, body.provider);
  }

  @Post('payments/stripe/webhook')
  @Public()
  @HttpCode(HttpStatus.OK)
  async stripeWebhook(@Req() req: RawBodyRequest<Request>): Promise<{ received: true }> {
    const adapter = this.registry.get('STRIPE');
    const callback = await adapter.verifyCallback({
      headers: req.headers,
      rawBody: req.rawBody,
      body: req.body,
    });
    await this.settlement.applyCallback(callback);
    return { received: true };
  }

  @Post('payments/alipay/notify')
  @Public()
  @HttpCode(HttpStatus.OK)
  async alipayNotify(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<string> {
    try {
      const adapter = this.registry.get('ALIPAY');
      const callback = await adapter.verifyCallback({ headers: req.headers, body: req.body });
      await this.settlement.applyCallback(callback);
      return 'success';
    } catch (error) {
      // 支付宝约定：处理失败返回纯文本 failure（HTTP 200），由其重试与告警
      if (error instanceof BadRequestException) return 'failure';
      throw error;
    }
  }
}
