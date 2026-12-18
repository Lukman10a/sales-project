import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** What a business pays for (T40). Every business starts on the trial. */
export const PLANS = ['trial', 'standard', 'business'] as const;
export type Plan = (typeof PLANS)[number];
export type PaidPlan = Exclude<Plan, 'trial'>;

/**
 * Where the subscription stands. Read-only and cancelled businesses keep
 * every record and can sign in and export; they cannot record new work.
 */
export const SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'past_due',
  'read_only',
  'cancelled',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** One per business (the owner's user id), changed by Paystack events. */
@Entity('subscriptions')
@Index('UQ_subscriptions_business', ['businessId'], { unique: true })
export class Subscription {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_subscriptions_id',
  })
  id!: string;

  @Column({ type: 'uuid' })
  businessId!: string;

  @Column({ type: 'enum', enum: PLANS, default: 'trial' })
  plan!: Plan;

  @Column({ type: 'enum', enum: SUBSCRIPTION_STATUSES, default: 'trialing' })
  status!: SubscriptionStatus;

  @Column({ type: 'timestamptz' })
  trialEndsAt!: Date;

  /** Paid up to here; the renewal date. */
  @Column({ type: 'timestamptz', nullable: true })
  currentPeriodEnd!: Date | null;

  /** Past due: full access until here, then read-only. */
  @Column({ type: 'timestamptz', nullable: true })
  graceEndsAt!: Date | null;

  /** The owner turned renewal off; access lasts to the period end. */
  @Column({ type: 'boolean', default: false })
  cancelAtPeriodEnd!: boolean;

  @Column({ type: 'varchar', length: 100, nullable: true })
  paystackCustomerCode!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  paystackSubscriptionCode!: string | null;

  /** Paystack needs it to disable a subscription for the customer. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  paystackEmailToken!: string | null;

  /** Reminder emails already sent (e.g. `trial-3`), so each goes once. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  noticesSent!: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
