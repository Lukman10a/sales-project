import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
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
import { RateLimitGuard } from '../common/guards/rate-limit.guard';
import {
  ASSISTANT_RULE,
  RateLimit,
} from '../common/rate-limit/rate-limit.decorator';
import { PlanGuard } from '../billing/plan.guard';
import { RequiresPlan } from '../billing/billing.decorators';
import { BriefService } from '../insights/ai/brief.service';
import { AssistantService } from './assistant.service';
import { AskDtoSchema } from './dto/ask.dto';
import type { AskDto } from './dto/ask.dto';

/** Ask LUXA (T42), on plans with the AI assistant. */
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly briefs: BriefService,
  ) {}

  /**
   * POST /assistant/ask { question }. Open to every role: what the model
   * can look up follows the caller's permissions.
   */
  @Post('ask')
  @HttpCode(200)
  // RateLimitGuard after JwtAuthGuard: the rule counts per business.
  @UseGuards(JwtAuthGuard, PlanGuard, RateLimitGuard)
  @RequiresPlan('ai_assistant')
  @RateLimit(ASSISTANT_RULE)
  ask(
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(AskDtoSchema)) body: AskDto,
  ) {
    return this.assistant.ask(user, body.question);
  }

  /** GET /assistant/brief: today's insights digest, like /insights. */
  @Get('brief')
  @UseGuards(JwtAuthGuard, PermissionsGuard, PlanGuard)
  @RequiresPlan('ai_assistant')
  @RequirePermissions('reports.view_profit')
  brief(@CurrentUser() user: CurrentUserPayload) {
    return this.briefs.forToday(user.businessId);
  }
}
