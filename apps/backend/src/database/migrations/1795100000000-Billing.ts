import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T40: subscriptions, invoices and received Paystack events. Every existing
 * business starts a fresh 14-day trial, so nobody is locked out on release.
 */
export class Billing1795100000000 implements MigrationInterface {
  name = 'Billing1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);

    await q(
      `CREATE TYPE "public"."subscriptions_plan_enum" AS ENUM('trial', 'standard', 'business')`,
    );
    await q(
      `CREATE TYPE "public"."subscriptions_status_enum" AS ENUM('trialing', 'active', 'past_due', 'read_only', 'cancelled')`,
    );
    await q(
      `CREATE TABLE "subscriptions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "businessId" uuid NOT NULL, "plan" "public"."subscriptions_plan_enum" NOT NULL DEFAULT 'trial', "status" "public"."subscriptions_status_enum" NOT NULL DEFAULT 'trialing', "trialEndsAt" TIMESTAMP WITH TIME ZONE NOT NULL, "currentPeriodEnd" TIMESTAMP WITH TIME ZONE, "graceEndsAt" TIMESTAMP WITH TIME ZONE, "cancelAtPeriodEnd" boolean NOT NULL DEFAULT false, "paystackCustomerCode" character varying(100), "paystackSubscriptionCode" character varying(100), "paystackEmailToken" character varying(100), "noticesSent" text array NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_subscriptions_id" PRIMARY KEY ("id"))`,
    );
    await q(
      `CREATE UNIQUE INDEX "UQ_subscriptions_business" ON "subscriptions" ("businessId") `,
    );

    await q(
      `CREATE TYPE "public"."invoices_plan_enum" AS ENUM('standard', 'business')`,
    );
    await q(
      `CREATE TYPE "public"."invoices_status_enum" AS ENUM('paid', 'failed')`,
    );
    await q(
      `CREATE TABLE "invoices" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "businessId" uuid NOT NULL, "reference" character varying(100) NOT NULL, "plan" "public"."invoices_plan_enum" NOT NULL, "amount" bigint NOT NULL, "status" "public"."invoices_status_enum" NOT NULL, "paidAt" TIMESTAMP WITH TIME ZONE, "periodEnd" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_invoices_id" PRIMARY KEY ("id"))`,
    );
    await q(
      `CREATE UNIQUE INDEX "UQ_invoices_reference" ON "invoices" ("reference") `,
    );
    await q(
      `CREATE INDEX "IDX_invoices_business_created" ON "invoices" ("businessId", "createdAt") `,
    );

    await q(
      `CREATE TABLE "billing_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "eventKey" character varying(255) NOT NULL, "event" character varying(100) NOT NULL, "businessId" uuid, "payload" jsonb NOT NULL, "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "processedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_billing_events_id" PRIMARY KEY ("id"))`,
    );
    await q(
      `CREATE UNIQUE INDEX "UQ_billing_events_key" ON "billing_events" ("eventKey") `,
    );

    for (const action of [
      'billing.checkout_started',
      'billing.payment_succeeded',
      'billing.payment_failed',
      'billing.subscription_changed',
    ]) {
      await q(
        `ALTER TYPE "public"."audit_events_action_enum" ADD VALUE IF NOT EXISTS '${action}'`,
      );
    }

    // Existing businesses (owners are their own business) get a full trial.
    await q(`
      INSERT INTO "subscriptions" ("businessId", "plan", "status", "trialEndsAt")
      SELECT "id", 'trial', 'trialing', now() + interval '14 days'
      FROM "users"
      WHERE "role" = 'owner' AND COALESCE("businessId", "id") = "id"
      ON CONFLICT ("businessId") DO NOTHING`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);
    // The audit enum keeps its billing values: audit rows are append-only.
    await q(`DROP INDEX "public"."UQ_billing_events_key"`);
    await q(`DROP TABLE "billing_events"`);
    await q(`DROP INDEX "public"."IDX_invoices_business_created"`);
    await q(`DROP INDEX "public"."UQ_invoices_reference"`);
    await q(`DROP TABLE "invoices"`);
    await q(`DROP TYPE "public"."invoices_status_enum"`);
    await q(`DROP TYPE "public"."invoices_plan_enum"`);
    await q(`DROP INDEX "public"."UQ_subscriptions_business"`);
    await q(`DROP TABLE "subscriptions"`);
    await q(`DROP TYPE "public"."subscriptions_status_enum"`);
    await q(`DROP TYPE "public"."subscriptions_plan_enum"`);
  }
}
