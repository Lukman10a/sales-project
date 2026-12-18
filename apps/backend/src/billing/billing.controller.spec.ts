import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard, PermissionsGuard, PERMISSIONS_KEY } from '../common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { BillingEventsService } from './billing-events.service';
import { ALLOW_READ_ONLY_KEY } from './billing.decorators';
import { CheckoutDtoSchema } from './dto/checkout.dto';

describe('BillingController', () => {
  let controller: BillingController;
  const billing = { overview: jest.fn(), checkout: jest.fn() };
  const events = { receive: jest.fn() };
  const user = {
    id: 'u1',
    email: 'owner@luxa.com',
    role: 'owner' as const,
    permissions: [],
    maxDiscountPercent: 100,
    businessName: 'LUXA',
    businessId: 'b1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      controllers: [BillingController],
      providers: [
        { provide: BillingService, useValue: billing },
        { provide: BillingEventsService, useValue: events },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get(BillingController);
  });

  it('delegates to the services with the business', async () => {
    await controller.overview(user);
    expect(billing.overview).toHaveBeenCalledWith('b1');
    await controller.checkout(user, { plan: 'business' });
    expect(billing.checkout).toHaveBeenCalledWith(user, 'business');
  });

  it('hands the webhook the raw body and signature', async () => {
    const raw = Buffer.from('{}');
    await controller.webhook({ rawBody: raw }, 'sig', {});
    expect(events.receive).toHaveBeenCalledWith(raw, 'sig', {});
  });

  it('needs billing.manage, except the signed webhook', () => {
    const reflector = new Reflector();
    const needs = (name: keyof BillingController) =>
      reflector.get<string[] | undefined>(
        PERMISSIONS_KEY,
        Object.getOwnPropertyDescriptor(BillingController.prototype, name)!
          .value as () => unknown,
      );
    expect(needs('overview')).toEqual(['billing.manage']);
    expect(needs('checkout')).toEqual(['billing.manage']);
    expect(needs('webhook')).toBeUndefined();
  });

  it('stays open when the business is read-only', () => {
    expect(new Reflector().get(ALLOW_READ_ONLY_KEY, BillingController)).toBe(
      true,
    );
  });

  it('only checks out paid plans', () => {
    expect(CheckoutDtoSchema.safeParse({ plan: 'standard' }).success).toBe(
      true,
    );
    expect(CheckoutDtoSchema.safeParse({ plan: 'trial' }).success).toBe(false);
  });
});
