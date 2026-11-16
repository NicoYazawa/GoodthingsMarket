import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import type { CreatePaymentInput } from '@gm/shared';
import { createPaymentSchema } from '@gm/shared';
import type { Request } from 'express';
import { PaymentsService } from './payments.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('orders/:id/payments')
  create(
    @Req() req: AuthedRequest,
    @Param('id') orderId: string,
    @Body({ schema: createPaymentSchema }) body: CreatePaymentInput,
  ) {
    return this.payments.create(req.user.id, orderId, body.provider);
  }
}
