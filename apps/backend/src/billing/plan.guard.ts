import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BillingAccess } from './billing-access';
import { REQUIRES_PLAN_KEY } from './billing.decorators';
import type { Feature } from './plans';

/**
 * Checks @RequiresPlan against the business's current plan. Use after
 * JwtAuthGuard, so the principal is known.
 */
@Injectable()
export class PlanGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: BillingAccess,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<Feature | undefined>(
      REQUIRES_PLAN_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!feature) return true;

    const user = context
      .switchToHttp()
      .getRequest<{ user?: { businessId?: string } }>().user;
    if (!user?.businessId) return false;

    const state = await this.access.for(user.businessId);
    if (state.features.includes(feature)) return true;
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'plan_required',
      feature,
      message:
        'Your plan does not include this. Upgrade to Business to use it.',
    });
  }
}
