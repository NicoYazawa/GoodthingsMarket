import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticationGuard, CurrentUser, Public } from '@nestjs/authentication';
import { trackEventSchema, type TrackEventInput } from '@gm/shared';
import { EventsService } from './events.service.js';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Post('track')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthenticationGuard)
  track(@CurrentUser('id') userId: string, @Body({ schema: trackEventSchema }) body: TrackEventInput) {
    return this.events.track(body, userId);
  }

  /** 游客行为（搜索/浏览）：允许匿名，userId 置空；登录用户应走 /track。 */
  @Post('track-public')
  @HttpCode(HttpStatus.CREATED)
  @Public()
  trackPublic(@Req() req: { ip?: string }, @Body({ schema: trackEventSchema }) body: TrackEventInput) {
    return this.events.track(body, null, req.ip);
  }
}
