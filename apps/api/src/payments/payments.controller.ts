import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { CreatePaymentInput } from '@gm/shared';
import { createPaymentSchema } from '@gm/shared';
import { Public } from '@nestjs/authentication';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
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
}
