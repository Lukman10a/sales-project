import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  AssistantBrief,
  type BriefInsight,
} from '../../entities/assistant-brief.entity';

/** Tenant-owned: every method takes `businessId` first. */
@Injectable()
export class BriefRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  find(businessId: string, day: string): Promise<AssistantBrief | null> {
    return this.dataSource
      .getRepository(AssistantBrief)
      .findOne({ where: { businessId, day } });
  }

  /**
   * Stores the day's brief unless one already exists (two requests racing
   * at 07:00 keep the first), then returns whichever is stored.
   */
  async saveOnce(
    businessId: string,
    day: string,
    insights: BriefInsight[],
  ): Promise<AssistantBrief> {
    await this.dataSource
      .createQueryBuilder()
      .insert()
      .into(AssistantBrief)
      .values({ businessId, day, insights })
      .orIgnore()
      .execute();
    const stored = await this.find(businessId, day);
    if (!stored) throw new Error('The daily brief was not stored');
    return stored;
  }
}
