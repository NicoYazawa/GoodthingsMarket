import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import type { CreateAddressInput, UpdateAddressInput } from '@gm/shared';
import { createAddressSchema, updateAddressSchema } from '@gm/shared';
import type { Request } from 'express';
import { AddressesService } from './addresses.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller('addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.addresses.list(req.user.id);
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body({ schema: createAddressSchema }) body: CreateAddressInput) {
    return this.addresses.create(req.user.id, body);
  }

  @Patch(':id')
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body({ schema: updateAddressSchema }) body: UpdateAddressInput) {
    return this.addresses.update(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    return this.addresses.remove(req.user.id, id);
  }
}
