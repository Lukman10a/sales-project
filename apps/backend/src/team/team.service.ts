import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { hashPassword } from '../auth/passwords/password-hasher';
import type { TeamMember } from '../entities/team-member.entity';
import type { CurrentUserPayload } from '../common';
import { ROLE_PRESETS, type Permission } from '../common/constants/permissions';
import { TeamRepository } from './team.repository';
import type { TeamMemberUpdateData } from './team.repository';
import { UsersRepository } from '../auth/users.repository';
import { PrincipalService } from '../auth/principal.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { MAILER, type Mailer } from '../mail/mailer';
import { staffInviteMail } from '../mail/templates';
import {
  AuthTokensService,
  INVITE_TOKEN_TTL_MS,
} from '../auth/auth-tokens.service';
import { SessionsService } from '../auth/sessions.service';
import { businessDay } from '../common/time/business-day';
import type { AuditAction } from '../entities/audit-event.entity';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';
import type { UpdatePermissionsDto } from './dto/update-permissions.dto';
import type { QueryTeamDto } from './dto/query-team.dto';

type Actor = Pick<
  CurrentUserPayload,
  'id' | 'role' | 'businessId' | 'businessName' | 'permissions'
> &
  Partial<
    Pick<
      CurrentUserPayload,
      'maxDiscountPercent' | 'name' | 'email' | 'sessionId'
    >
  >;

const accessOf = (m: TeamMember) => ({
  role: m.role,
  status: m.status,
  department: m.department ?? null,
  permissions: [...m.permissions],
  maxDiscountPercent: m.maxDiscountPercent,
});

/**
 * Team members and what they may do. Every change that affects access
 * invalidates the member's cached principal, so it applies on their next
 * request.
 */
@Injectable()
export class TeamService {
  constructor(
    private teamRepository: TeamRepository,
    private usersRepository: UsersRepository,
    private principals: PrincipalService,
    private audit: AuditService,
    @Inject(MAILER) private mailer: Mailer,
    config: ConfigService,
    private billing: BillingService,
    private tokens: AuthTokensService,
    private sessions: SessionsService,
  ) {
    this.frontendUrl = config.getOrThrow<string>('FRONTEND_URL');
  }

  private readonly logger = new Logger(TeamService.name);
  private readonly frontendUrl: string;

  /** Current members (removed ones hidden), each with today's sales. */
  async list(actor: Pick<Actor, 'businessId'>, query: QueryTeamDto) {
    const page = await this.teamRepository.list(actor.businessId, {
      page: query.page,
      limit: query.limit,
      role: query.role,
      status: query.status,
    });
    const sales = await this.teamRepository.daySales(
      actor.businessId,
      page.data.map((m) => m.userId),
      businessDay(),
    );
    return {
      ...page,
      data: page.data.map((m) => ({
        ...m,
        todaySales: sales.get(m.userId) ?? { count: 0, total: 0 },
      })),
    };
  }

  async findOne(
    actor: Pick<Actor, 'businessId'>,
    id: string,
  ): Promise<TeamMember> {
    const member = await this.teamRepository.findById(actor.businessId, id);
    if (!member) throw new NotFoundException('Team member not found');
    return member;
  }

  /**
   * Invites a member by email (T41). The account starts `invited` with a
   * password nobody knows; the emailed link (single use, 7 days) is the only
   * way in, and the invitee chooses their own password. No password is ever
   * returned or emailed.
   */
  async inviteMember(actor: Actor, inviteDto: InviteMemberDto) {
    const preset = ROLE_PRESETS[inviteDto.role];
    const permissions = inviteDto.permissions ?? [...preset.permissions];
    const maxDiscountPercent =
      inviteDto.maxDiscountPercent ?? preset.maxDiscountPercent;
    this.assertMayGrant(actor, permissions, maxDiscountPercent);
    await this.billing.assertSeatAvailable(actor.businessId);

    const businessId = actor.businessId;
    const existing = await this.usersRepository.findByEmail(inviteDto.email);
    // Someone removed from this business can be invited back; their old row
    // (and history) is reopened rather than duplicated.
    const returning =
      existing && existing.businessId === businessId
        ? await this.teamRepository.findByUser(businessId, existing.id)
        : null;
    if (existing && !returning?.removedAt) {
      throw new BadRequestException('A user with this email already exists');
    }

    const unusablePassword = await hashPassword(
      randomBytes(32).toString('base64url'),
    );
    const [firstName, ...rest] = inviteDto.name.trim().split(/\s+/);
    const lastName = rest.join(' ');

    const saved = await this.teamRepository.transaction(async (manager) => {
      let member: TeamMember;
      if (existing && returning) {
        await this.teamRepository.updateUser(businessId, existing.id, {
          role: inviteDto.role,
          status: 'invited',
          password: unusablePassword,
          firstName,
          lastName,
        });
        member = await this.teamRepository.updateMember(businessId, returning, {
          name: inviteDto.name,
          role: inviteDto.role,
          permissions,
          maxDiscountPercent,
          department: inviteDto.department ?? null,
          status: 'invited',
          removedAt: null,
          joinedDate: new Date(),
        });
      } else {
        const user = await this.teamRepository.saveUser(
          businessId,
          manager,
          this.teamRepository.createUser(businessId, manager, {
            email: inviteDto.email,
            password: unusablePassword,
            firstName,
            lastName,
            businessName: actor.businessName,
            role: inviteDto.role,
            status: 'invited',
          }),
        );
        member = await this.teamRepository.saveMember(
          businessId,
          manager,
          this.teamRepository.createMember(businessId, manager, {
            userId: user.id,
            name: inviteDto.name,
            role: inviteDto.role,
            permissions,
            maxDiscountPercent,
            department: inviteDto.department,
            status: 'invited',
            joinedDate: new Date(),
          }),
        );
      }
      await this.audit.record({
        businessId,
        actor,
        action: 'staff.invited',
        entityType: 'team_member',
        entityId: member.id,
        after: {
          name: member.name,
          email: inviteDto.email,
          ...accessOf(member),
        },
      });
      return member;
    });

    // After the commit, so a rolled-back invite never emails anyone.
    const inviteExpiresAt = await this.sendInvite(
      actor,
      saved.userId,
      inviteDto.email,
      saved.name,
    );
    return {
      id: saved.id,
      email: inviteDto.email,
      name: saved.name,
      role: saved.role,
      permissions: saved.permissions,
      maxDiscountPercent: saved.maxDiscountPercent,
      status: saved.status,
      inviteExpiresAt,
      message: 'Invitation sent',
    };
  }

  /** A fresh link for a pending invite; the previous link stops working. */
  async resendInvite(actor: Actor, id: string) {
    const member = await this.findPendingInvite(actor, id);
    const user = await this.usersRepository.findById(member.userId);
    if (!user) throw new NotFoundException('Team member not found');
    await this.audit.record({
      businessId: actor.businessId,
      actor,
      action: 'staff.invite_resent',
      entityType: 'team_member',
      entityId: member.id,
      after: { email: user.email },
    });
    const inviteExpiresAt = await this.sendInvite(
      actor,
      user.id,
      user.email,
      member.name,
    );
    return { message: 'Invitation sent', inviteExpiresAt };
  }

  /** Withdraws a pending invite: the link dies and the seat frees up. */
  async cancelInvite(actor: Actor, id: string): Promise<{ message: string }> {
    const member = await this.findPendingInvite(actor, id);
    await this.teamRepository.transaction(async () => {
      await this.tokens.revoke(member.userId, 'staff_invite');
      await this.teamRepository.deleteInvited(actor.businessId, member);
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action: 'staff.invite_cancelled',
        entityType: 'team_member',
        entityId: member.id,
        before: { name: member.name, ...accessOf(member) },
      });
    });
    await this.principals.invalidate(member.userId);
    return { message: 'Invitation cancelled' };
  }

  /**
   * Role, status or department. A role change resets permissions to that
   * role's preset; fine-tune them afterwards with `updatePermissions`.
   */
  async updateMember(
    actor: Actor,
    id: string,
    updateDto: UpdateMemberDto,
  ): Promise<TeamMember> {
    const member = await this.findOther(actor, id);
    const data: TeamMemberUpdateData = {};

    if (updateDto.role && updateDto.role !== member.role) {
      const preset = ROLE_PRESETS[updateDto.role];
      this.assertMayGrant(actor, preset.permissions, preset.maxDiscountPercent);
      data.role = updateDto.role;
      data.permissions = [...preset.permissions];
      data.maxDiscountPercent = preset.maxDiscountPercent;
    }
    if (updateDto.status && updateDto.status !== member.status) {
      // Only accepting the emailed link makes an invitee active.
      if (member.status === 'invited' || updateDto.status === 'invited') {
        throw new BadRequestException(
          'A pending invite can only be accepted from its link, resent or cancelled',
        );
      }
      data.status = updateDto.status;
    }
    // Bringing a deactivated member back takes a seat again.
    if (
      member.status === 'inactive' &&
      data.status &&
      data.status !== 'inactive'
    ) {
      await this.billing.assertSeatAvailable(actor.businessId);
    }
    if (updateDto.department !== undefined) {
      data.department = updateDto.department;
    }

    const before = accessOf(member);
    const action: AuditAction = data.role
      ? 'staff.role_changed'
      : data.status && data.status !== member.status
        ? 'staff.status_changed'
        : 'staff.updated';
    const saved = await this.teamRepository.transaction(async () => {
      const saved = await this.teamRepository.updateMember(
        actor.businessId,
        member,
        data,
      );
      if (data.role || data.status) {
        await this.teamRepository.updateUser(actor.businessId, member.userId, {
          ...(data.role ? { role: data.role } : {}),
          ...(data.status === 'inactive' ? { status: 'inactive' } : {}),
          ...(data.status === 'active' ? { status: 'active' } : {}),
        });
      }
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action,
        entityType: 'team_member',
        entityId: member.id,
        before,
        after: accessOf(saved),
      });
      return saved;
    });
    await this.principals.invalidate(member.userId);
    return saved;
  }

  /**
   * Removes a member (T41): every session ends at once, so their next
   * request gets 401; the seat frees up; the row stays, so sales and audit
   * history keep their name. They can be invited back later.
   */
  async removeMember(actor: Actor, id: string): Promise<{ message: string }> {
    const member = await this.findOther(actor, id);
    const before = { name: member.name, ...accessOf(member) };
    await this.teamRepository.transaction(async () => {
      await this.teamRepository.updateMember(actor.businessId, member, {
        status: 'inactive',
        removedAt: new Date(),
      });
      await this.teamRepository.updateUser(actor.businessId, member.userId, {
        status: 'inactive',
      });
      await this.tokens.revoke(member.userId, 'staff_invite');
      await this.sessions.revokeAll(member.userId);
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action: 'staff.removed',
        entityType: 'team_member',
        entityId: id,
        before,
      });
    });
    await this.principals.invalidate(member.userId);
    return { message: 'Team member removed successfully' };
  }

  /** The member's signed-in devices. */
  async listSessions(actor: Actor, id: string) {
    const member = await this.findOther(actor, id);
    return this.sessions.list(member.userId);
  }

  /** Signs one of the member's devices out. */
  async revokeSession(
    actor: Actor,
    id: string,
    sessionId: string,
  ): Promise<{ message: string }> {
    const member = await this.findOther(actor, id);
    await this.teamRepository.transaction(async () => {
      await this.sessions.revokeOne(member.userId, sessionId);
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action: 'session.revoked',
        entityType: 'team_member',
        entityId: member.id,
        after: { sessionId },
      });
    });
    return { message: 'Device signed out' };
  }

  /** Signs the member out everywhere. */
  async revokeAllSessions(
    actor: Actor,
    id: string,
  ): Promise<{ revoked: number }> {
    const member = await this.findOther(actor, id);
    const revoked = await this.teamRepository.transaction(async () => {
      const revoked = await this.sessions.revokeAll(member.userId);
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action: 'session.revoked_all',
        entityType: 'team_member',
        entityId: member.id,
        after: { revoked },
      });
      return revoked;
    });
    return { revoked };
  }

  async updatePermissions(
    actor: Actor,
    id: string,
    dto: UpdatePermissionsDto,
  ): Promise<TeamMember> {
    const member = await this.findOther(actor, id);
    const maxDiscountPercent =
      dto.maxDiscountPercent ?? member.maxDiscountPercent;
    this.assertMayGrant(actor, dto.permissions, maxDiscountPercent);

    const before = accessOf(member);
    const saved = await this.teamRepository.transaction(async () => {
      const saved = await this.teamRepository.updateMember(
        actor.businessId,
        member,
        { permissions: [...new Set(dto.permissions)], maxDiscountPercent },
      );
      await this.audit.record({
        businessId: actor.businessId,
        actor,
        action: 'staff.permissions_changed',
        entityType: 'team_member',
        entityId: member.id,
        before,
        after: accessOf(saved),
      });
      return saved;
    });
    await this.principals.invalidate(member.userId);
    return saved;
  }

  /** A member of this business other than the actor themselves. */
  private async findOther(actor: Actor, id: string): Promise<TeamMember> {
    const member = await this.findOne(actor, id);
    if (member.userId === actor.id) {
      throw new ForbiddenException('You cannot change your own access');
    }
    return member;
  }

  private async findPendingInvite(
    actor: Actor,
    id: string,
  ): Promise<TeamMember> {
    const member = await this.findOther(actor, id);
    if (member.status !== 'invited') {
      throw new BadRequestException('This member has already joined');
    }
    return member;
  }

  /** Issues a 7-day invite link and emails it. Returns when it expires. */
  private async sendInvite(
    actor: Actor,
    userId: string,
    email: string,
    name: string,
  ): Promise<Date> {
    const token = await this.tokens.issue(
      userId,
      'staff_invite',
      INVITE_TOKEN_TTL_MS,
    );
    const expiresAt = new Date(Date.now() + INVITE_TOKEN_TTL_MS);
    this.mailer
      .send(
        staffInviteMail(
          email,
          name,
          actor.businessName,
          actor.name || actor.businessName,
          this.frontendUrl,
          token,
        ),
      )
      .catch((err: unknown) =>
        this.logger.error(
          `Could not queue the invite email: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    return expiresAt;
  }

  /** Non-owners may only hand out what they hold themselves. */
  private assertMayGrant(
    actor: Actor,
    permissions: readonly Permission[],
    maxDiscountPercent: number,
  ): void {
    if (actor.role === 'owner') return;
    const missing = permissions.filter((p) => !actor.permissions.includes(p));
    if (
      missing.length > 0 ||
      maxDiscountPercent > (actor.maxDiscountPercent ?? 0)
    ) {
      throw new ForbiddenException(
        'You can only grant permissions you hold yourself',
      );
    }
  }
}
