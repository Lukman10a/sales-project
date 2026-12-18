import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Model tokens a business used in one month (T42), checked against
 * AI_MONTHLY_TOKEN_CAP before every assistant call.
 */
@Entity('ai_usage')
@Index('UQ_ai_usage_business_month', ['businessId', 'month'], {
  unique: true,
})
export class AiUsage {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_ai_usage_id',
  })
  id!: string;

  @Column({ type: 'uuid' })
  businessId!: string;

  /** YYYY-MM, Africa/Lagos. */
  @Column({ type: 'varchar', length: 7 })
  month!: string;

  @Column({ type: 'integer', default: 0 })
  promptTokens!: number;

  @Column({ type: 'integer', default: 0 })
  completionTokens!: number;

  @Column({ type: 'integer', default: 0 })
  requests!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
