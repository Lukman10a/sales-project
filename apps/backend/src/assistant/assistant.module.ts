import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { InsightsModule } from '../insights/insights.module';
import { AssistantController } from './assistant.controller';
import { AssistantRepository } from './assistant.repository';
import { AssistantService } from './assistant.service';
import { AssistantTools } from './assistant-tools';

/** Ask LUXA (T42): questions, daily brief, token caps. */
@Module({
  imports: [AnalyticsModule, InsightsModule],
  controllers: [AssistantController],
  providers: [AssistantService, AssistantRepository, AssistantTools],
})
export class AssistantModule {}
