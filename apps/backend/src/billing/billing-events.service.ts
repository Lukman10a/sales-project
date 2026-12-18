import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { PaidPlan, Subscription } from '../entities/subscription.entity';
import { AuditService } from '../audit/audit.service';
import { JobRegistry } from '../jobs/job-registry';
import { JOB_QUEUE, type JobQueue } from '../jobs/job-queue';
import { PermanentJobError } from '../jobs/queues';
import { MAILER, type Mailer, type MailMessage } from '../mail/mailer';
import {
  paymentFailedMail,
  paymentReceiptMail,
  trialEndingMail,
} from '../mail/templates';
import { BillingRepository } from './billing.repository';
import { BillingAccess } from './billing-access';
import { daysUntil, effectiveStatus } from './access';
import { GRACE_DAYS, PlanCatalog } from './plans';
import {
  asEvent,
  eventKey,
  str,
  verifySignature,
  withoutCard,
  type PaystackClient,
} from './paystack';
import {
  BILLING_CLOCK,
  BILLING_SETTINGS,
  PAYSTACK,
  type BillingSettings,
} from './billing.service';

const DAY_MS = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BILLING_SWEEP_CRON = '0 6 * * *';

type Data = Record<string, unknown>;

const obj = (v: unknown): Data =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : {};

/** Paystack sends metadata as an object, or as the JSON string we gave it. */
function metadataOf(data: Data): Data {
  const raw = data.metadata;
  if (typeof raw === 'string') {
    try {
      return obj(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return obj(raw);
}

/** The business named in the event metadata, if it is a real id. */
export function businessIdOf(data: Data): string | null {
  const id = str(metadataOf(data).businessId);
  return id && UUID.test(id) ? id : null;
}

const dateOf = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** One month on, in UTC (31 January becomes 3 March, as Paystack does). */
export function addMonth(at: Date): Date {
  const next = new Date(at);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

interface Outcome {
  businessId: string | null;
  mail: MailMessage[];
  after?: () => Promise<void>;
}

const nothing = (businessId: string | null = null): Outcome => ({
  businessId,
  mail: [],
});

/**
 * Paystack webhooks, end to end. The HTTP side only checks the signature,
 * stores the event once (by its key) and queues a `webhooks:paystack` job;
 * the job applies it to the subscription. A replayed delivery finds its key
 * taken and changes nothing. Also runs the nightly sweep that stores
 * time-based changes and sends reminders.
 */
@Injectable()
export class BillingEventsService implements OnModuleInit {
  private readonly logger = new Logger('Billing');

  constructor(
    private readonly repo: BillingRepository,
    private readonly access: BillingAccess,
    private readonly catalog: PlanCatalog,
    private readonly audit: AuditService,
    private readonly jobs: JobRegistry,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(PAYSTACK) private readonly paystack: PaystackClient | null,
    @Inject(BILLING_SETTINGS) private readonly settings: BillingSettings,
    @Optional() @Inject(BILLING_CLOCK) private readonly clock?: () => Date,
  ) {}

  onModuleInit(): void {
    this.jobs.handle('webhooks', 'paystack', (data) =>
      this.apply(str(obj(data).eventId) ?? ''),
    );
    this.jobs.handle('maintenance', 'billing-sweep', () => this.sweep());
    this.jobs.schedule(
      'maintenance',
      'billing-sweep',
      process.env.BILLING_SWEEP_CRON ?? BILLING_SWEEP_CRON,
    );
  }

  private now(): Date {
    return this.clock ? this.clock() : new Date();
  }

  /** POST /billing/paystack/webhook. Nothing is written for a bad signature. */
  async receive(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    body: unknown,
  ): Promise<{ received: true }> {
    if (!this.settings.paystackSecret) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    if (!verifySignature(rawBody, signature, this.settings.paystackSecret)) {
      throw new UnauthorizedException('Invalid signature');
    }
    const event = asEvent(body);
    if (!event || !rawBody) throw new BadRequestException('Not an event');

    const id = await this.repo.recordEvent({
      eventKey: eventKey(event, rawBody),
      event: event.event,
      businessId: businessIdOf(event.data),
      payload: withoutCard(event.data),
    });
    // null: seen before, so a replay. Paystack still gets a 200.
    if (id) await this.queue.add('webhooks', 'paystack', { eventId: id });
    return { received: true };
  }

  /** The `webhooks:paystack` job. Safe to run more than once. */
  async apply(eventId: string): Promise<void> {
    if (!UUID.test(eventId)) throw new PermanentJobError('Bad event id');
    const event = await this.repo.findEvent(eventId);
    if (!event) throw new PermanentJobError('Billing event not found');
    if (event.processedAt) return;

    const outcome = await this.repo.transaction(async () => {
      const result = await this.handle(event.event, event.payload);
      await this.repo.markProcessed(event.id, result.businessId);
      return result;
    });

    if (outcome.businessId) await this.access.invalidate(outcome.businessId);
    await this.deliver(outcome.mail);
    if (outcome.after) await outcome.after();
  }

  private handle(name: string, data: Data): Promise<Outcome> {
    switch (name) {
      case 'charge.success':
        return this.chargeSucceeded(data);
      case 'subscription.create':
        return this.subscriptionCreated(data);
      case 'subscription.not_renew':
        return this.subscriptionEnding(data, false);
      case 'subscription.disable':
        return this.subscriptionEnding(data, true);
      case 'invoice.payment_failed':
        return this.paymentFailed(data);
      default:
        return Promise.resolve(nothing());
    }
  }

  /**
   * The subscription an event is about, locked: by metadata, else by the
   * Paystack customer, else by the subscription code. Not found yet means
   * the event that links them has not arrived, so the job retries.
   */
  private async subscriptionFor(data: Data): Promise<Subscription> {
    const direct = businessIdOf(data);
    const customer = str(obj(data.customer).customer_code);
    const code =
      str(data.subscription_code) ??
      str(obj(data.subscription).subscription_code);

    let businessId = direct;
    if (!businessId && customer) {
      businessId =
        (await this.repo.findByCustomerCode(customer))?.businessId ?? null;
    }
    if (!businessId && code) {
      businessId =
        (await this.repo.findBySubscriptionCode(code))?.businessId ?? null;
    }
    const sub = businessId ? await this.repo.lockForBusiness(businessId) : null;
    if (!sub) throw new Error('No subscription matches this event yet');
    return sub;
  }

  private snapshot(sub: Subscription) {
    return {
      plan: sub.plan,
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd,
      graceEndsAt: sub.graceEndsAt,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    };
  }

  private async chargeSucceeded(data: Data): Promise<Outcome> {
    const reference = str(data.reference);
    if (!reference) throw new PermanentJobError('charge without a reference');
    const sub = await this.subscriptionFor(data);
    const existing = await this.repo.findInvoice(reference);
    if (existing?.status === 'paid') return nothing(sub.businessId);

    const amountKobo = Number(data.amount);
    const metaPlan = str(metadataOf(data).plan);
    const plan: PaidPlan | undefined =
      this.catalog.planFor(
        str(obj(data.plan).plan_code),
        Number.isFinite(amountKobo) ? amountKobo : undefined,
      ) ??
      (metaPlan === 'standard' || metaPlan === 'business'
        ? metaPlan
        : undefined) ??
      (sub.plan !== 'trial' ? sub.plan : undefined);
    if (!plan) throw new PermanentJobError('charge for an unknown plan');

    const paidAt = dateOf(data.paid_at) ?? dateOf(data.paidAt) ?? this.now();
    const periodEnd = addMonth(paidAt);
    const before = this.snapshot(sub);

    sub.plan = plan;
    sub.status = 'active';
    sub.currentPeriodEnd = periodEnd;
    sub.graceEndsAt = null;
    sub.cancelAtPeriodEnd = false;
    sub.noticesSent = [];
    sub.paystackCustomerCode =
      str(obj(data.customer).customer_code) ?? sub.paystackCustomerCode;
    await this.repo.saveSubscription(sub.businessId, sub);
    await this.repo.saveInvoice(sub.businessId, {
      ...(existing ? { id: existing.id } : {}),
      reference,
      plan,
      amount: amountKobo / 100,
      status: 'paid',
      paidAt,
      periodEnd,
    });
    await this.audit.record({
      businessId: sub.businessId,
      actor: null,
      action: 'billing.payment_succeeded',
      entityType: 'subscription',
      entityId: sub.businessId,
      before,
      after: { ...this.snapshot(sub), reference },
    });

    const owner = await this.repo.ownerContact(sub.businessId);
    return {
      businessId: sub.businessId,
      mail: owner
        ? [
            paymentReceiptMail(
              owner.email,
              owner.firstName,
              this.settings.frontendUrl,
              {
                amount: amountKobo / 100,
                plan: `${this.catalog.get(plan).name} (monthly)`,
                reference,
                paidAt,
              },
            ),
          ]
        : [],
    };
  }

  private async subscriptionCreated(data: Data): Promise<Outcome> {
    const code = str(data.subscription_code);
    if (!code) throw new PermanentJobError('subscription without a code');
    const sub = await this.subscriptionFor(data);
    if (sub.paystackSubscriptionCode === code) return nothing(sub.businessId);

    const previous =
      sub.paystackSubscriptionCode && sub.paystackEmailToken
        ? { code: sub.paystackSubscriptionCode, token: sub.paystackEmailToken }
        : null;
    const before = this.snapshot(sub);
    sub.paystackSubscriptionCode = code;
    sub.paystackEmailToken = str(data.email_token) ?? null;
    sub.paystackCustomerCode =
      str(obj(data.customer).customer_code) ?? sub.paystackCustomerCode;
    const plan = this.catalog.planFor(str(obj(data.plan).plan_code));
    if (plan) sub.plan = plan;
    sub.cancelAtPeriodEnd = false;
    await this.repo.saveSubscription(sub.businessId, sub);
    await this.audit.record({
      businessId: sub.businessId,
      actor: null,
      action: 'billing.subscription_changed',
      entityType: 'subscription',
      entityId: sub.businessId,
      before,
      after: { ...this.snapshot(sub), event: 'subscription.create' },
    });

    return {
      businessId: sub.businessId,
      mail: [],
      // A plan change starts a new Paystack subscription; stop the old one
      // renewing so the owner is never charged twice. Best effort: if it
      // fails it is logged, and the owner can cancel it from Paystack.
      after: previous
        ? async () => {
            try {
              await this.paystack?.disableSubscription(
                previous.code,
                previous.token,
              );
            } catch (err) {
              this.logger.error(
                `Could not stop the previous subscription for ${sub.businessId}: ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          }
        : undefined,
    };
  }

  /** not_renew: runs to the period end. disable: cancelled outright. */
  private async subscriptionEnding(
    data: Data,
    disabled: boolean,
  ): Promise<Outcome> {
    const code = str(data.subscription_code);
    const sub = await this.subscriptionFor(data);
    // An old subscription (replaced by a plan change) ending changes nothing.
    if (!code || sub.paystackSubscriptionCode !== code) {
      return nothing(sub.businessId);
    }
    if (disabled ? sub.status === 'cancelled' : sub.cancelAtPeriodEnd) {
      return nothing(sub.businessId);
    }
    const before = this.snapshot(sub);
    sub.cancelAtPeriodEnd = true;
    if (disabled) sub.status = 'cancelled';
    await this.repo.saveSubscription(sub.businessId, sub);
    await this.audit.record({
      businessId: sub.businessId,
      actor: null,
      action: 'billing.subscription_changed',
      entityType: 'subscription',
      entityId: sub.businessId,
      before,
      after: {
        ...this.snapshot(sub),
        event: disabled ? 'subscription.disable' : 'subscription.not_renew',
      },
    });
    return nothing(sub.businessId);
  }

  private async paymentFailed(data: Data): Promise<Outcome> {
    const sub = await this.subscriptionFor(data);
    const reference =
      str(obj(data.transaction).reference) ?? str(data.invoice_code);
    if (reference && (await this.repo.findInvoice(reference))) {
      return nothing(sub.businessId);
    }
    if (sub.status === 'past_due') {
      if (reference) await this.failedInvoice(sub, reference, data);
      return nothing(sub.businessId);
    }

    const before = this.snapshot(sub);
    sub.status = 'past_due';
    sub.graceEndsAt = new Date(this.now().getTime() + GRACE_DAYS * DAY_MS);
    await this.repo.saveSubscription(sub.businessId, sub);
    if (reference) await this.failedInvoice(sub, reference, data);
    await this.audit.record({
      businessId: sub.businessId,
      actor: null,
      action: 'billing.payment_failed',
      entityType: 'subscription',
      entityId: sub.businessId,
      before,
      after: { ...this.snapshot(sub), reference: reference ?? null },
    });

    const owner = await this.repo.ownerContact(sub.businessId);
    const plan = sub.plan === 'trial' ? 'standard' : sub.plan;
    const amount = Number(data.amount);
    return {
      businessId: sub.businessId,
      mail: owner
        ? [
            paymentFailedMail(
              owner.email,
              owner.firstName,
              this.settings.frontendUrl,
              {
                amount: Number.isFinite(amount)
                  ? amount / 100
                  : this.catalog.get(plan).amountKobo / 100,
                plan: this.catalog.get(plan).name,
              },
            ),
          ]
        : [],
    };
  }

  private async failedInvoice(sub: Subscription, reference: string, d: Data) {
    const plan = sub.plan === 'trial' ? 'standard' : sub.plan;
    const amount = Number(d.amount);
    await this.repo.saveInvoice(sub.businessId, {
      reference,
      plan,
      amount: Number.isFinite(amount)
        ? amount / 100
        : this.catalog.get(plan).amountKobo / 100,
      status: 'failed',
      paidAt: null,
      periodEnd: null,
    });
  }

  /**
   * `maintenance:billing-sweep`, daily: stores the status the dates already
   * imply (so reports and the audit trail show it) and sends the trial and
   * grace reminders, each once.
   */
  async sweep(): Promise<{ changed: number; reminded: number }> {
    let changed = 0;
    let reminded = 0;
    for (const row of await this.repo.findChangeable()) {
      try {
        const result = await this.sweepOne(row.businessId);
        if (result.changed) changed++;
        if (result.mail.length) reminded++;
        if (result.changed || result.mail.length) {
          await this.access.invalidate(row.businessId);
        }
        await this.deliver(result.mail);
      } catch (err) {
        this.logger.error(
          `Billing sweep failed for ${row.businessId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return { changed, reminded };
  }

  private sweepOne(
    businessId: string,
  ): Promise<{ changed: boolean; mail: MailMessage[] }> {
    return this.repo.transaction(async () => {
      const sub = await this.repo.lockForBusiness(businessId);
      if (!sub) return { changed: false, mail: [] };
      const now = this.now();
      const status = effectiveStatus(sub, now);
      const changed = status !== sub.status;
      const before = this.snapshot(sub);
      if (changed) sub.status = status;

      const notices = this.dueNotices(sub, now);
      const mail: MailMessage[] = [];
      if (notices.length) {
        const owner = await this.repo.ownerContact(businessId);
        if (owner) {
          for (const n of notices) mail.push(n.mail(owner));
          sub.noticesSent = [...sub.noticesSent, ...notices.map((n) => n.key)];
        }
      }
      if (!changed && !mail.length) return { changed: false, mail: [] };

      await this.repo.saveSubscription(businessId, sub);
      if (changed) {
        await this.audit.record({
          businessId,
          actor: null,
          action: 'billing.subscription_changed',
          entityType: 'subscription',
          entityId: businessId,
          before,
          after: { ...this.snapshot(sub), event: 'sweep' },
        });
      }
      return { changed, mail };
    });
  }

  private dueNotices(sub: Subscription, now: Date) {
    type Owner = { email: string; firstName: string };
    const notices: Array<{ key: string; mail: (o: Owner) => MailMessage }> = [];
    const sent = new Set(sub.noticesSent);
    const url = this.settings.frontendUrl;

    if (sub.status === 'trialing') {
      const left = daysUntil(sub.trialEndsAt, now) ?? 0;
      if (left === 1 && !sent.has('trial-1')) {
        notices.push({
          key: 'trial-1',
          mail: (o) =>
            trialEndingMail(o.email, o.firstName, url, 1, sub.trialEndsAt),
        });
      } else if (left >= 2 && left <= 3 && !sent.has('trial-3')) {
        notices.push({
          key: 'trial-3',
          mail: (o) =>
            trialEndingMail(o.email, o.firstName, url, 3, sub.trialEndsAt),
        });
      }
    }

    if (sub.status === 'past_due' && sub.graceEndsAt) {
      const left = daysUntil(sub.graceEndsAt, now) ?? 0;
      const key = `grace-${sub.graceEndsAt.toISOString().slice(0, 10)}`;
      if (left >= 1 && left <= 2 && !sent.has(key)) {
        const plan = sub.plan === 'trial' ? 'standard' : sub.plan;
        const limits = this.catalog.get(plan);
        notices.push({
          key,
          mail: (o) =>
            paymentFailedMail(o.email, o.firstName, url, {
              amount: limits.amountKobo / 100,
              plan: limits.name,
              reason: `your shop becomes read-only in ${left} day${left === 1 ? '' : 's'} unless it is paid`,
            }),
        });
      }
    }
    return notices;
  }

  /** Queues each email; a mail failure never undoes a billing change. */
  private async deliver(mail: MailMessage[]): Promise<void> {
    for (const m of mail) {
      try {
        await this.mailer.send(m);
      } catch (err) {
        this.logger.error(
          `Could not queue ${m.kind} email: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }
}
