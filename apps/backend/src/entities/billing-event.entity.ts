import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A Paystack webhook we accepted. The unique `eventKey` makes a replay a
 * no-op; `processedAt` is set once the webhooks job has applied it.
 */
@Entity('billing_events')
@Index('UQ_billing_events_key', ['eventKey'], { unique: true })
export class BillingEvent {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_billing_events_id',
  })
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  eventKey!: string;

  @Column({ type: 'varchar', length: 100 })
  event!: string;

  @Column({ type: 'uuid', nullable: true })
  businessId!: string | null;

  /** The event's `data`, without card details. */
  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  receivedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt!: Date | null;
}
