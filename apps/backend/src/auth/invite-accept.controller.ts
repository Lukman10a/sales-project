import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AllowWhenReadOnly } from '../billing/billing.decorators';
import { ZodValidationPipe } from '../common';
import {
  AUTH_RULE,
  RateLimit,
} from '../common/rate-limit/rate-limit.decorator';
import { AuthService } from './auth.service';
import {
  cookieSettingsFrom,
  writeSessionCookies,
  type CookieSettings,
} from './auth-cookies';
import { AcceptInviteDtoSchema } from './dto/account.dto';
import type { AcceptInviteDto } from './dto/account.dto';

/**
 * The public end of a staff invite (T41). The rest of /staff needs
 * `staff.manage`; this one is opened from the emailed link, before the
 * invitee has an account they can use.
 */
@Controller('staff/invites')
// Joining works even if the plan has lapsed: the seat was taken at invite.
@AllowWhenReadOnly()
export class InviteAcceptController {
  private readonly cookies: CookieSettings;

  constructor(
    private readonly authService: AuthService,
    config: ConfigService,
  ) {
    this.cookies = cookieSettingsFrom(config);
  }

  /** POST /staff/invites/accept { token, name, password } → { user } + cookies */
  @Post('accept')
  @RateLimit(AUTH_RULE)
  @HttpCode(200)
  async accept(
    @Body(new ZodValidationPipe(AcceptInviteDtoSchema)) body: AcceptInviteDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, ...rest } = await this.authService.acceptInvite(
      body.token,
      body.name,
      body.password,
      { userAgent: req.headers['user-agent'], ip: req.ip },
    );
    writeSessionCookies(res, session, this.cookies);
    return rest;
  }
}
