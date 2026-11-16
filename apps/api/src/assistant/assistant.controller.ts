import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthenticationGuard, CurrentUser } from '@nestjs/authentication';
import { assistantChatSchema, type AssistantChatInput } from '@gm/shared';
import { AssistantService } from './assistant.service.js';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthenticationGuard)
  chat(@CurrentUser('id') userId: string, @Body({ schema: assistantChatSchema }) body: AssistantChatInput) {
    return this.assistant.chat(userId, body);
  }
}
