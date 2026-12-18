import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  JwtAuthGuard,
  PermissionsGuard,
  RequirePermissions,
  ZodValidationPipe,
} from '../common';
import type { CurrentUserPayload } from '../common';
import { BillingService } from './billing.service';
import { BillingEventsService } from './billing-events.service';
import { AllowWhenReadOnly } from './billing.decorators';
import { CheckoutDtoSchema, type CheckoutDto } from './dto/checkout.dto';

/** Open when read-only: paying is how a business gets full access back. */
@Controller('billing')
@AllowWhenReadOnly()
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly events: BillingEventsService,
  ) {}

  /**
   * Plan, status, renewal or trial dates, seats and recent invoices.
   * Requires: billing.manage
   */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('billing.manage')
  overview(@CurrentUser() user: CurrentUserPayload) {
    return this.billing.overview(user.businessId);
  }

  /**
   * Starts a Paystack checkout for a plan; the client redirects to the
   * returned `authorizationUrl`. Requires: billing.manage
   */
  @Post('checkout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('billing.manage')
  checkout(
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(CheckoutDtoSchema)) dto: CheckoutDto,
  ) {
    return this.billing.checkout(user, dto.plan);
  }

  /**
   * Paystack webhooks. No session: the `x-paystack-signature` HMAC over the
   * raw body is the authentication.
   */
  @Post('paystack/webhook')
  @HttpCode(200)
  webhook(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-paystack-signature') signature: string | undefined,
    @Body() body: unknown,
  ) {
    return this.events.receive(req.rawBody, signature, body);
  }
}
