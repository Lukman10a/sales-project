import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { KEY_PREFIX } from '../common/redis/redis';
import type { Plan, SubscriptionStatus } from '../entities/subscription.entity';
import {
  accessLevel,
  effectiveStatus,
  type AccessLevel,
  type SubscriptionSnapshot,
} from './access';
import { TRIAL_DAYS, type Feature, type PlanCatalog } from './plans';
import type { BillingRepository } from './billing.repository';

export const BILLING_ACCESS_TTL_MS = 30_000;
const DAY_MS = 86_400_000;

/** What a business may do right now. */
export interface AccessState {
  plan: Plan;
  /** Worked out from the dates, so it may run ahead of the stored status. */
  status: SubscriptionStatus;
  level: AccessLevel;
  features: Feature[];
  staffSeats: number | null;
  trialEndsAt: Date;
  currentPeriodEnd: Date | null;
  graceEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
}

/** Short-lived cache of subscription snapshots, per business. */
export interface SnapshotStore {
  get(businessId: string): Promise<SubscriptionSnapshot | undefined>;
  set(businessId: string, snapshot: SubscriptionSnapshot): Promise<void>;
  delete(businessId: string): Promise<void>;
}

export class MemorySnapshotStore implements SnapshotStore {
  private readonly entries = new Map<
    string,
    { snapshot: SubscriptionSnapshot; expiresAt: number }
  >();

  constructor(
    private readonly ttlMs = BILLING_ACCESS_TTL_MS,
    private readonly now = () => Date.now(),
  ) {}

  get(businessId: string) {
    const hit = this.entries.get(businessId);
    if (hit && hit.expiresAt > this.now()) {
      return Promise.resolve(hit.snapshot);
    }
    this.entries.delete(businessId);
    return Promise.resolve(undefined);
  }

  set(businessId: string, snapshot: SubscriptionSnapshot) {
    this.entries.set(businessId, {
      snapshot,
      expiresAt: this.now() + this.ttlMs,
    });
    return Promise.resolve();
  }

  delete(businessId: string) {
    this.entries.delete(businessId);
    return Promise.resolve();
  }
}

const DATE_FIELDS = ['trialEndsAt', 'currentPeriodEnd', 'graceEndsAt'] as const;

/** Snapshots in Redis, shared by every API instance; fails soft. */
export class RedisSnapshotStore implements SnapshotStore {
  private readonly logger = new Logger('BillingAccess');

  constructor(
    private readonly redis: Pick<Redis, 'get' | 'set' | 'del'>,
    private readonly ttlMs = BILLING_ACCESS_TTL_MS,
  ) {}

  private key(businessId: string) {
    return `${KEY_PREFIX}billing:${businessId}`;
  }

  async get(businessId: string) {
    try {
      const raw = await this.redis.get(this.key(businessId));
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const f of DATE_FIELDS) {
        parsed[f] = parsed[f] ? new Date(parsed[f] as string) : null;
      }
      return parsed as unknown as SubscriptionSnapshot;
    } catch (err) {
      this.warn(err);
      return undefined;
    }
  }

  async set(businessId: string, snapshot: SubscriptionSnapshot) {
    try {
      await this.redis.set(
        this.key(businessId),
        JSON.stringify(snapshot),
        'PX',
        this.ttlMs,
      );
    } catch (err) {
      this.warn(err);
    }
  }

  async delete(businessId: string) {
    try {
      await this.redis.del(this.key(businessId));
    } catch (err) {
      this.logger.error(
        `Could not clear cached billing for ${businessId}; it expires within ${this.ttlMs / 1000}s: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private warn(err: unknown) {
    this.logger.warn(
      `Billing cache unavailable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

const snapshotOf = (s: SubscriptionSnapshot): SubscriptionSnapshot => ({
  plan: s.plan,
  status: s.status,
  trialEndsAt: s.trialEndsAt,
  currentPeriodEnd: s.currentPeriodEnd,
  graceEndsAt: s.graceEndsAt,
  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
});

/**
 * Answers "what may this business do now?" for guards and services. Reads go
 * through a 30 s cache; every change to a subscription calls `invalidate`.
 */
export class BillingAccess {
  constructor(
    private readonly repo: BillingRepository,
    private readonly catalog: PlanCatalog,
    private readonly store: SnapshotStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async for(businessId: string): Promise<AccessState> {
    return this.stateOf(await this.snapshot(businessId));
  }

  stateOf(snapshot: SubscriptionSnapshot): AccessState {
    const now = this.now();
    const limits = this.catalog.get(snapshot.plan);
    return {
      ...snapshot,
      status: effectiveStatus(snapshot, now),
      level: accessLevel(snapshot, now),
      features: [...limits.features],
      staffSeats: limits.staffSeats,
    };
  }

  invalidate(businessId: string): Promise<void> {
    return this.store.delete(businessId);
  }

  private async snapshot(businessId: string): Promise<SubscriptionSnapshot> {
    const cached = await this.store.get(businessId);
    if (cached) return cached;
    // Businesses from before billing, or created outside sign-up, start
    // their trial the first time anyone asks.
    const row =
      (await this.repo.findForBusiness(businessId)) ??
      (await this.repo.startTrial(
        businessId,
        new Date(this.now().getTime() + TRIAL_DAYS * DAY_MS),
      ));
    const snapshot = snapshotOf(row);
    await this.store.set(businessId, snapshot);
    return snapshot;
  }
}
