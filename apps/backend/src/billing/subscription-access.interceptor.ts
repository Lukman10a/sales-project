import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { BillingAccess } from './billing-access';
import { ALLOW_READ_ONLY_KEY } from './billing.decorators';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const READ_ONLY_MESSAGE =
  'Your LUXA plan has lapsed, so the shop is read-only. You can still sign in, look things up and export. Choose a plan to record sales again.';

/**
 * Global: once a business is read-only (trial over, grace period over, or
 * cancelled and past the paid period) every write is refused with 402,
 * except routes marked @AllowWhenReadOnly. Reads always work, so nothing is
 * ever out of reach. Runs after the guards, so the principal is known;
 * unauthenticated requests pass through untouched.
 */
@Injectable()
export class SubscriptionAccessInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: BillingAccess,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const req = context
      .switchToHttp()
      .getRequest<{ method: string; user?: { businessId?: string } }>();
    const businessId = req.user?.businessId;
    if (!businessId || SAFE_METHODS.has(req.method)) return next.handle();

    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_READ_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowed) return next.handle();

    const state = await this.access.for(businessId);
    if (state.level === 'read_only') {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          error: 'Payment Required',
          code: 'subscription_read_only',
          message: READ_ONLY_MESSAGE,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    return next.handle();
  }
}
