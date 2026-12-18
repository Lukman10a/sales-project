import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { moneyColumn } from '../common/money/money';

export const INVOICE_PLANS = ['standard', 'business'] as const;
export const INVOICE_STATUSES = ['paid', 'failed'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** One charge Paystack reported for a business, by its reference. */
@Entity('invoices')
@Index('UQ_invoices_reference', ['reference'], { unique: true })
@Index('IDX_invoices_business_created', ['businessId', 'createdAt'])
export class Invoice {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_invoices_id',
  })
  id!: string;

  @Column({ type: 'uuid' })
  businessId!: string;

  @Column({ type: 'varchar', length: 100 })
  reference!: string;

  @Column({ type: 'enum', enum: INVOICE_PLANS })
  plan!: (typeof INVOICE_PLANS)[number];

  /** Naira in the app, kobo in the database. */
  @Column(moneyColumn())
  amount!: number;

  @Column({ type: 'enum', enum: INVOICE_STATUSES })
  status!: InvoiceStatus;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  periodEnd!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
