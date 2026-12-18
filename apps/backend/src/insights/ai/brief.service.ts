import { Injectable } from '@nestjs/common';
import { businessDay } from '../../common/time/business-day';
import type {
  AssistantBrief,
  BriefInsight,
} from '../../entities/assistant-brief.entity';
import { InsightsService } from '../insights.service';
import { BriefRepository } from './brief.repository';

/** How many insights the brief shows. */
export const BRIEF_SIZE = 5;

export interface BriefView {
  day: string;
  generatedAt: Date;
  insights: BriefInsight[];
}

/**
 * The Ask LUXA daily brief (T42): the insights digest for a business, built
 * once per Lagos day (by the 07:00 digest job, or by the first request) and
 * served from storage after that.
 */
@Injectable()
export class BriefService {
  constructor(
    private readonly briefs: BriefRepository,
    private readonly insights: InsightsService,
  ) {}

  async forToday(businessId: string, now = new Date()): Promise<BriefView> {
    const day = businessDay(now);
    const stored =
      (await this.briefs.find(businessId, day)) ??
      (await this.briefs.saveOnce(
        businessId,
        day,
        await this.build(businessId),
      ));
    return view(stored);
  }

  private async build(businessId: string): Promise<BriefInsight[]> {
    const insights = await this.insights.list({ businessId }, { limit: 10 });
    return insights.slice(0, BRIEF_SIZE).map((i) => ({
      id: i.id,
      type: i.type,
      priority: i.priority,
      title: i.title,
      description: i.description,
    }));
  }
}

const view = (b: AssistantBrief): BriefView => ({
  day: b.day,
  generatedAt: b.createdAt,
  insights: b.insights,
});
