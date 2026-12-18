import type { PaidPlan, Plan } from '../entities/subscription.entity';

/** Features a plan may unlock. */
export const FEATURES = ['ai_assistant', 'label_printing'] as const;
export type Feature = (typeof FEATURES)[number];

export const TRIAL_DAYS = 14;
/** How long a past-due business keeps full access. */
export const GRACE_DAYS = 7;

export interface PlanLimits {
  name: string;
  /** Monthly price in kobo; 0 for the trial. */
  amountKobo: number;
  /** Staff accounts allowed besides the owner; null is unlimited. */
  staffSeats: number | null;
  features: readonly Feature[];
}

export interface BillingConfig {
  PLAN_STANDARD_KOBO: number;
  PLAN_BUSINESS_KOBO: number;
  PAYSTACK_PLAN_STANDARD?: string;
  PAYSTACK_PLAN_BUSINESS?: string;
}

const PAID: readonly PaidPlan[] = ['standard', 'business'];

/**
 * The plans and what each allows. Prices and Paystack plan codes come from
 * config; only the shape of each plan lives here.
 */
export class PlanCatalog {
  private readonly limits: Record<Plan, PlanLimits>;
  private readonly codes: Record<PaidPlan, string | undefined>;

  constructor(config: BillingConfig) {
    this.limits = {
      trial: {
        name: 'Free trial',
        amountKobo: 0,
        staffSeats: null,
        features: FEATURES,
      },
      standard: {
        name: 'Standard',
        amountKobo: config.PLAN_STANDARD_KOBO,
        staffSeats: 5,
        features: [],
      },
      business: {
        name: 'Business',
        amountKobo: config.PLAN_BUSINESS_KOBO,
        staffSeats: null,
        features: FEATURES,
      },
    };
    this.codes = {
      standard: config.PAYSTACK_PLAN_STANDARD,
      business: config.PAYSTACK_PLAN_BUSINESS,
    };
  }

  get(plan: Plan): PlanLimits {
    return this.limits[plan];
  }

  paystackCode(plan: PaidPlan): string | undefined {
    return this.codes[plan];
  }

  /** The paid plan a Paystack plan code (or, failing that, an amount) is for. */
  planFor(code?: string, amountKobo?: number): PaidPlan | undefined {
    return (
      PAID.find((p) => code !== undefined && this.codes[p] === code) ??
      PAID.find(
        (p) =>
          amountKobo !== undefined && this.limits[p].amountKobo === amountKobo,
      )
    );
  }

  /** Paid plans with their prices in naira, for the billing screen. */
  offers() {
    return PAID.map((plan) => ({
      plan,
      name: this.limits[plan].name,
      amount: this.limits[plan].amountKobo / 100,
      staffSeats: this.limits[plan].staffSeats,
      features: [...this.limits[plan].features],
    }));
  }
}
