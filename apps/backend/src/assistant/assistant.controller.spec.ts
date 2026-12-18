import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AssistantController } from './assistant.controller';
import { JwtAuthGuard, PermissionsGuard } from '../common';
import { PlanGuard } from '../billing/plan.guard';
import { RateLimitGuard } from '../common/guards/rate-limit.guard';
import { AskDtoSchema } from './dto/ask.dto';

describe('AssistantController', () => {
  const user = {
    id: 'u1',
    email: 'a@b.co',
    role: 'cashier' as const,
    businessName: 'Shop',
    businessId: 'b1',
    permissions: ['sales.record' as const],
    maxDiscountPercent: 0,
  };
  let assistant: { ask: jest.Mock };
  let briefs: { forToday: jest.Mock };
  let controller: AssistantController;

  beforeEach(() => {
    assistant = { ask: jest.fn().mockResolvedValue({ source: 'ai' }) };
    briefs = { forToday: jest.fn().mockResolvedValue({ insights: [] }) };
    controller = new AssistantController(assistant as never, briefs as never);
  });

  const guardsOf = (name: 'ask' | 'brief') =>
    Reflect.getMetadata(
      GUARDS_METADATA,
      Object.getOwnPropertyDescriptor(AssistantController.prototype, name)
        ?.value as object,
    ) as unknown[];

  it('asks with the signed-in caller, whose permissions shape the tools', async () => {
    await controller.ask(user, { question: 'What sold best?' });
    expect(assistant.ask).toHaveBeenCalledWith(user, 'What sold best?');
  });

  it('puts ask behind sign-in, the plan gate and the per-business rate limit', () => {
    expect(guardsOf('ask')).toEqual([JwtAuthGuard, PlanGuard, RateLimitGuard]);
  });

  it("serves the caller's business brief behind permissions and the plan", async () => {
    await controller.brief(user);
    expect(briefs.forToday).toHaveBeenCalledWith('b1');
    expect(guardsOf('brief')).toEqual([
      JwtAuthGuard,
      PermissionsGuard,
      PlanGuard,
    ]);
  });

  it('bounds the question', () => {
    expect(AskDtoSchema.safeParse({ question: '  ' }).success).toBe(false);
    expect(AskDtoSchema.safeParse({ question: 'x'.repeat(501) }).success).toBe(
      false,
    );
    expect(
      AskDtoSchema.safeParse({ question: 'Hi', businessId: 'b2' }).success,
    ).toBe(false);
  });
});
