import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import { analyticsDaysSchema, type AnalyticsDaysQuery } from '@gm/shared';
import { AdminGuard } from '../common/admin.guard.js';
import { AnalyticsService } from './analytics.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  dashboard(@Query({ schema: analyticsDaysSchema }) query: AnalyticsDaysQuery) {
    return this.analytics.dashboard(query.days);
  }
}
