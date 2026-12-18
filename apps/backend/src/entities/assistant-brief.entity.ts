import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** One insight as the daily brief shows it. */
export interface BriefInsight {
  id: string;
  type: string;
  priority: string;
  title: string;
  description: string;
}

/**
 * The Ask LUXA daily brief (T42): the insights digest for one business on
 * one Lagos business day, stored once and served all day.
 */
@Entity('assistant_briefs')
@Index('UQ_assistant_briefs_business_day', ['businessId', 'day'], {
  unique: true,
})
export class AssistantBrief {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_assistant_briefs_id',
  })
  id!: string;

  @Column({ type: 'uuid' })
  businessId!: string;

  /** YYYY-MM-DD, Africa/Lagos (pg returns date columns as strings). */
  @Column({ type: 'date' })
  day!: string;

  @Column({ type: 'jsonb' })
  insights!: BriefInsight[];

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
