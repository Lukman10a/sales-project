import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RedisConnection } from '../common/redis/redis';
import { Subscription } from '../entities/subscription.entity';
import { Invoice } from '../entities/invoice.entity';
import { BillingEvent } from '../entities/billing-event.entity';
import { BillingController } from './billing.controller';
import { BillingRepository } from './billing.repository';
import {
  BILLING_SETTINGS,
  BillingService,
  PAYSTACK,
  type BillingSettings,
} from './billing.service';
import { BillingEventsService } from './billing-events.service';
import {
  BillingAccess,
  MemorySnapshotStore,
  RedisSnapshotStore,
} from './billing-access';
import { PlanCatalog } from './plans';
import { PaystackClient } from './paystack';
import { PlanGuard } from './plan.guard';
import { SubscriptionAccessInterceptor } from './subscription-access.interceptor';

/**
 * Subscriptions and plan limits (T40). Global: sign-up starts trials, staff
 * invites check seats, and PlanGuard can sit on any route.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Subscription, Invoice, BillingEvent])],
  controllers: [BillingController],
  providers: [
    BillingRepository,
    {
      provide: PlanCatalog,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new PlanCatalog({
          PLAN_STANDARD_KOBO:
            config.get<number>('PLAN_STANDARD_KOBO') ?? 600_000,
          PLAN_BUSINESS_KOBO:
            config.get<number>('PLAN_BUSINESS_KOBO') ?? 1_200_000,
          PAYSTACK_PLAN_STANDARD: config.get<string>('PAYSTACK_PLAN_STANDARD'),
          PAYSTACK_PLAN_BUSINESS: config.get<string>('PAYSTACK_PLAN_BUSINESS'),
        }),
    },
    {
      provide: PAYSTACK,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const key = config.get<string>('PAYSTACK_SECRET_KEY');
        return key ? new PaystackClient(key) : null;
      },
    },
    {
      provide: BILLING_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): BillingSettings => ({
        frontendUrl: config.getOrThrow<string>('FRONTEND_URL'),
        paystackSecret: config.get<string>('PAYSTACK_SECRET_KEY'),
      }),
    },
    {
      provide: BillingAccess,
      inject: [BillingRepository, PlanCatalog, RedisConnection],
      useFactory: (
        repo: BillingRepository,
        catalog: PlanCatalog,
        redis: RedisConnection,
      ) =>
        new BillingAccess(
          repo,
          catalog,
          redis.client
            ? new RedisSnapshotStore(redis.client)
            : new MemorySnapshotStore(),
        ),
    },
    BillingService,
    BillingEventsService,
    PlanGuard,
    { provide: APP_INTERCEPTOR, useClass: SubscriptionAccessInterceptor },
  ],
  exports: [BillingService, BillingAccess, PlanCatalog, PlanGuard],
})
export class BillingModule {}
