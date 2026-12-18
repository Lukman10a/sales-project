import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PaidPlan } from '../entities/subscription.entity';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { BillingRepository } from './billing.repository';
import { BillingAccess } from './billing-access';
import { daysUntil } from './access';
import { PlanCatalog, TRIAL_DAYS } from './plans';
import { PaystackError, type PaystackClient } from './paystack';

export const PAYSTACK = Symbol('PAYSTACK');
export const BILLING_SETTINGS = Symbol('BILLING_SETTINGS');
/** Optional `() => Date`, for tests. */
export const BILLING_CLOCK = Symbol('BILLING_CLOCK');

export interface BillingSettings {
  frontendUrl: string;
  /** Verifies webhook signatures; unset means billing is off. */
  paystackSecret?: string;
}

export interface BillingActor extends AuditActor {
  businessId: string;
}

const DAY_MS = 86_400_000;

@Injectable()
export class BillingService {
  constructor(
    private readonly repo: BillingRepository,
    private readonly access: BillingAccess,
    private readonly catalog: PlanCatalog,
    private readonly audit: AuditService,
    @Inject(PAYSTACK) private readonly paystack: PaystackClient | null,
    @Inject(BILLING_SETTINGS) private readonly settings: BillingSettings,
    @Optional() @Inject(BILLING_CLOCK) private readonly clock?: () => Date,
  ) {}

  private now(): Date {
    return this.clock ? this.clock() : new Date();
  }

  /** A new business: the 14-day trial with everything. */
  async startTrial(businessId: string): Promise<void> {
    await this.repo.startTrial(
      businessId,
      new Date(this.now().getTime() + TRIAL_DAYS * DAY_MS),
    );
  }

  /** GET /billing: plan, dates, seats, invoices and what can be bought. */
  async overview(businessId: string) {
    const [state, used, invoices] = await Promise.all([
      this.access.for(businessId),
      this.repo.countSeats(businessId),
      this.repo.recentInvoices(businessId),
    ]);
    const now = this.now();
    const limits = this.catalog.get(state.plan);
    return {
      plan: state.plan,
      planName: limits.name,
      status: state.status,
      access: state.level,
      features: state.features,
      trialEndsAt: state.trialEndsAt,
      trialDaysLeft:
        state.status === 'trialing' ? daysUntil(state.trialEndsAt, now) : null,
      renewsOn:
        state.status === 'active' && !state.cancelAtPeriodEnd
          ? state.currentPeriodEnd
          : null,
      currentPeriodEnd: state.currentPeriodEnd,
      cancelAtPeriodEnd: state.cancelAtPeriodEnd,
      graceEndsAt: state.status === 'past_due' ? state.graceEndsAt : null,
      graceDaysLeft:
        state.status === 'past_due' ? daysUntil(state.graceEndsAt, now) : null,
      seats: { used, limit: state.staffSeats },
      invoices: invoices.map((i) => ({
        id: i.id,
        reference: i.reference,
        plan: i.plan,
        amount: i.amount,
        status: i.status,
        paidAt: i.paidAt,
        periodEnd: i.periodEnd,
        createdAt: i.createdAt,
      })),
      plans: this.catalog.offers(),
      billingConfigured: this.paystack !== null,
    };
  }

  /** POST /billing/checkout: a Paystack payment page for the plan. */
  async checkout(actor: BillingActor, plan: PaidPlan) {
    const planCode = this.catalog.paystackCode(plan);
    if (!this.paystack || !planCode) {
      throw new ServiceUnavailableException('Billing is not configured yet');
    }
    const state = await this.access.for(actor.businessId);
    if (
      state.status === 'active' &&
      state.plan === plan &&
      !state.cancelAtPeriodEnd
    ) {
      throw new ConflictException(`You are already on ${plan}`);
    }
    // Paystack keys customers by email: always the owner, so one business is
    // one customer whoever on the team pays.
    const owner = await this.repo.ownerContact(actor.businessId);
    if (!owner) throw new ServiceUnavailableException('Business not found');

    let session: { authorizationUrl: string; reference: string };
    try {
      session = await this.paystack.initialize({
        email: owner.email,
        amountKobo: this.catalog.get(plan).amountKobo,
        planCode,
        callbackUrl: new URL(
          '/settings?billing=return',
          this.settings.frontendUrl,
        ).toString(),
        metadata: { businessId: actor.businessId, plan },
      });
    } catch (err) {
      if (err instanceof PaystackError) {
        throw new ServiceUnavailableException(
          'Could not reach Paystack. Try again in a moment.',
        );
      }
      throw err;
    }

    await this.audit.record({
      businessId: actor.businessId,
      actor,
      action: 'billing.checkout_started',
      entityType: 'subscription',
      entityId: actor.businessId,
      after: { plan, reference: session.reference },
    });
    return session;
  }

  /** Staff invites: refuses once the plan has no seat left. */
  async assertSeatAvailable(businessId: string): Promise<void> {
    const state = await this.access.for(businessId);
    if (state.staffSeats === null) return;
    const used = await this.repo.countSeats(businessId);
    if (used < state.staffSeats) return;
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'seat_limit',
      limit: state.staffSeats,
      message: `Your plan includes ${state.staffSeats} staff accounts and all are in use. Remove someone or upgrade to Business for unlimited staff.`,
    });
  }
}
