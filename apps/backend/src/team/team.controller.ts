import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { TeamService } from './team.service';
import { InviteMemberDtoSchema } from './dto/invite-member.dto';
import { UpdateMemberDtoSchema } from './dto/update-member.dto';
import { UpdatePermissionsDtoSchema } from './dto/update-permissions.dto';
import { QueryTeamDtoSchema } from './dto/query-team.dto';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';
import type { UpdatePermissionsDto } from './dto/update-permissions.dto';
import type { QueryTeamDto } from './dto/query-team.dto';

/**
 * Staff (T41). Everything here needs `staff.manage`; accepting an invite is
 * public and lives in the auth module (POST /staff/invites/accept).
 */
@Controller('staff')
export class TeamController {
  constructor(private teamService: TeamService) {}

  /**
   * Current team members, each with today's sales
   * GET /staff?page=1&limit=20&role=manager&status=active
   * Requires: staff.manage
   */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  list(
    @CurrentUser() user: CurrentUserPayload,
    @Query(new ZodValidationPipe(QueryTeamDtoSchema)) query: QueryTeamDto,
  ) {
    return this.teamService.list(user, query);
  }

  /**
   * Get a single team member's details
   * GET /staff/:id
   * Requires: staff.manage
   */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  findOne(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.findOne(user, id);
  }

  /**
   * Invite a member by email: a single-use 7-day link, seat-checked.
   * POST /staff/invites
   */
  @Post('invites')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  @HttpCode(201)
  invite(
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(InviteMemberDtoSchema))
    inviteDto: InviteMemberDto,
  ) {
    return this.teamService.inviteMember(user, inviteDto);
  }

  /** POST /staff/invites/:id/resend: a fresh link; the old one dies. */
  @Post('invites/:id/resend')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  @HttpCode(200)
  resendInvite(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.resendInvite(user, id);
  }

  /** DELETE /staff/invites/:id: withdraws a pending invite. */
  @Delete('invites/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  cancelInvite(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.cancelInvite(user, id);
  }

  /**
   * Update a member's role (applies its preset), status, or department
   * PATCH /staff/:id
   * Requires: staff.manage
   */
  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  update(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateMemberDtoSchema))
    updateDto: UpdateMemberDto,
  ) {
    return this.teamService.updateMember(user, id, updateDto);
  }

  /**
   * Toggle a member's individual permissions and discount cap
   * PATCH /staff/:id/permissions
   * Requires: staff.manage
   */
  @Patch(':id/permissions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  updatePermissions(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdatePermissionsDtoSchema))
    updatePermissionsDto: UpdatePermissionsDto,
  ) {
    return this.teamService.updatePermissions(user, id, updatePermissionsDto);
  }

  /**
   * Remove a member: sessions end now, the seat frees, history stays.
   * DELETE /staff/:id
   */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  remove(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.removeMember(user, id);
  }

  /** GET /staff/:id/sessions: the member's signed-in devices. */
  @Get(':id/sessions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  sessions(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.listSessions(user, id);
  }

  /** DELETE /staff/:id/sessions: signs the member out everywhere. */
  @Delete(':id/sessions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  revokeAllSessions(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.revokeAllSessions(user, id);
  }

  /** DELETE /staff/:id/sessions/:sessionId: signs one device out. */
  @Delete(':id/sessions/:sessionId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff.manage')
  revokeSession(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.teamService.revokeSession(user, id, sessionId);
  }
}
