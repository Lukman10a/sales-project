import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import {
  TransactionalRepository,
  runInTransaction,
} from '../common/transactions/transactions';
import { assertTenant } from '../common/tenancy/assert-tenant';
import { Subscription } from '../entities/subscription.entity';
import { Invoice } from '../entities/invoice.entity';
import { BillingEvent } from '../entities/billing-event.entity';

export interface OwnerContact {
  email: string;
  firstName: string;
}

/**
 * Subscriptions, invoices and received Paystack events. Tenant methods take
 * `businessId` first; the `by*Code` lookups are for webhooks, which arrive
 * without a business and must find one.
 */
@Injectable()
export class BillingRepository extends TransactionalRepository<Subscription> {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    super(Subscription, dataSource.createEntityManager());
  }

  transaction<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    return runInTransaction(this.dataSource, fn);
  }

  private get invoices() {
    return this.manager.getRepository(Invoice);
  }

  private get events() {
    return this.manager.getRepository(BillingEvent);
  }

  findForBusiness(businessId: string): Promise<Subscription | null> {
    return this.findOne({ where: { businessId } });
  }

  /** The row, locked for the rest of the transaction. */
  lockForBusiness(businessId: string): Promise<Subscription | null> {
    return this.createQueryBuilder('s')
      .setLock('pessimistic_write')
      .where('s.businessId = :businessId', { businessId })
      .getOne();
  }

  /** Creates the trial unless the business already has a subscription. */
  async startTrial(
    businessId: string,
    trialEndsAt: Date,
  ): Promise<Subscription> {
    await this.createQueryBuilder()
      .insert()
      .into(Subscription)
      .values({ businessId, plan: 'trial', status: 'trialing', trialEndsAt })
      .orIgnore()
      .execute();
    return this.findOneOrFail({ where: { businessId } });
  }

  async saveSubscription(
    businessId: string,
    subscription: Subscription,
  ): Promise<Subscription> {
    assertTenant(businessId, subscription);
    return this.save(subscription);
  }

  findByCustomerCode(code: string): Promise<Subscription | null> {
    return this.findOne({ where: { paystackCustomerCode: code } });
  }

  findBySubscriptionCode(code: string): Promise<Subscription | null> {
    return this.findOne({ where: { paystackSubscriptionCode: code } });
  }

  /** Subscriptions whose status can change with time alone. */
  findChangeable(): Promise<Subscription[]> {
    return this.find({
      where: { status: In(['trialing', 'past_due', 'active', 'cancelled']) },
    });
  }

  findInvoice(reference: string): Promise<Invoice | null> {
    return this.invoices.findOne({ where: { reference } });
  }

  async saveInvoice(
    businessId: string,
    invoice: Omit<Partial<Invoice>, 'businessId'> & { id?: string },
  ): Promise<Invoice> {
    return this.invoices.save(this.invoices.create({ ...invoice, businessId }));
  }

  recentInvoices(businessId: string, limit = 12): Promise<Invoice[]> {
    return this.invoices.find({
      where: { businessId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  /** Staff accounts that hold a seat: everyone not deactivated. */
  async countSeats(businessId: string): Promise<number> {
    const rows = await this.manager.query<Array<{ n: string }>>(
      `SELECT COUNT(*)::text AS "n" FROM "team_members"
       WHERE "businessId" = $1 AND "status" <> 'inactive'`,
      [businessId],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Who billing emails go to: the owner, whose id is the business id. */
  async ownerContact(businessId: string): Promise<OwnerContact | null> {
    const rows = await this.manager.query<OwnerContact[]>(
      `SELECT "email", "firstName" FROM "users" WHERE "id" = $1`,
      [businessId],
    );
    return rows[0] ?? null;
  }

  /**
   * Stores a received event, or returns null when its key was seen before
   * (a replay), in which case nothing is written.
   */
  async recordEvent(
    row: Pick<BillingEvent, 'eventKey' | 'event' | 'businessId' | 'payload'>,
  ): Promise<string | null> {
    const result = await this.createQueryBuilder()
      .insert()
      .into(BillingEvent)
      // TypeORM serialises jsonb itself; its deep-partial type cannot see that.
      .values(row as QueryDeepPartialEntity<BillingEvent>)
      .orIgnore()
      .returning(['id'])
      .execute();
    const inserted = result.raw as Array<{ id: string }>;
    return inserted[0]?.id ?? null;
  }

  findEvent(id: string): Promise<BillingEvent | null> {
    return this.events.findOne({ where: { id } });
  }

  async markProcessed(id: string, businessId: string | null): Promise<void> {
    await this.events.update({ id }, { processedAt: new Date(), businessId });
  }
}
