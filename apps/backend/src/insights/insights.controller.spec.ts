import { RateLimitGuard } from '../common/guards/rate-limit.guard';
import { Test } from '@nestjs/testing';
import { InsightsController } from './insights.controller';
import { InsightsService } from './insights.service';
import { Reflector } from '@nestjs/core';
import { PlanGuard } from '../billing/plan.guard';
import { REQUIRES_PLAN_KEY } from '../billing/billing.decorators';

describe('InsightsController', () => {
  let controller: InsightsController;
  let service: { list: jest.Mock; findOne: jest.Mock; generate: jest.Mock };

  beforeEach(async () => {
    service = {
      list: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue({}),
      generate: jest.fn().mockResolvedValue([]),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [InsightsController],
      providers: [{ provide: InsightsService, useValue: service }],
    })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PlanGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(InsightsController);
  });

  it('puts the AI assistant behind the Business plan', () => {
    const reflector = new Reflector();
    const plan = (name: keyof InsightsController) =>
      reflector.get<string | undefined>(
        REQUIRES_PLAN_KEY,
        Object.getOwnPropertyDescriptor(InsightsController.prototype, name)!
          .value as () => unknown,
      );
    expect(plan('generate')).toBe('ai_assistant');
    expect(plan('list')).toBeUndefined();
  });

  it('delegates list to service with business-scoped user and query', async () => {
    const user = { businessId: 'b1' } as never;
    const query = { limit: 10 } as never;
    service.list.mockResolvedValue([{ id: 'restock:p1' }]);
    await expect(controller.list(user, query)).resolves.toEqual([
      { id: 'restock:p1' },
    ]);
    expect(service.list).toHaveBeenCalledWith(user, query);
  });

  it('delegates generate to service', async () => {
    const user = { businessId: 'b1' } as never;
    const query = { limit: 10 } as never;
    service.generate.mockResolvedValue([
      { id: 'restock:p1', description: 'AI' },
    ]);
    await expect(controller.generate(user, query)).resolves.toEqual([
      { id: 'restock:p1', description: 'AI' },
    ]);
    expect(service.generate).toHaveBeenCalledWith(user, query);
  });

  it('delegates findOne to service', async () => {
    service.findOne.mockResolvedValue({ id: 'restock:p1' });
    await expect(
      controller.findOne({ businessId: 'b1' } as never, 'restock:p1'),
    ).resolves.toEqual({
      id: 'restock:p1',
    });
    expect(service.findOne).toHaveBeenCalledWith(
      { businessId: 'b1' },
      'restock:p1',
    );
  });
});
