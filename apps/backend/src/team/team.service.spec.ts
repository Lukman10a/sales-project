import type { ConfigService } from '@nestjs/config';
import type { BillingService } from '../billing/billing.service';
import { RecordingMailer } from '../mail/mailer';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { TeamService } from './team.service';
import { TeamRepository } from './team.repository';
import { UsersRepository } from '../auth/users.repository';
import type { PrincipalService } from '../auth/principal.service';
import type { TeamMember } from '../entities/team-member.entity';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { QueryTeamDto } from './dto/query-team.dto';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuditService } from '../audit/audit.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
}));

describe('TeamService', () => {
  let mailer: RecordingMailer;
  let audit: { record: jest.Mock };
  let billing: { assertSeatAvailable: jest.Mock };
  let service: TeamService;
  let teamRepository: {
    transaction: jest.Mock;
    createUser: jest.Mock;
    saveUser: jest.Mock;
    createMember: jest.Mock;
    saveMember: jest.Mock;
    list: jest.Mock;
    findById: jest.Mock;
    updateMember: jest.Mock;
    updateUser: jest.Mock;
    findByUser: jest.Mock;
    daySales: jest.Mock;
    deleteInvited: jest.Mock;
  };
  let usersRepository: { findByEmail: jest.Mock; findById: jest.Mock };
  let tokens: { issue: jest.Mock; revoke: jest.Mock };
  let sessions: { list: jest.Mock; revokeOne: jest.Mock; revokeAll: jest.Mock };
  let principals: { invalidate: jest.Mock };

  const owner = {
    id: 'u1',
    role: 'owner' as const,
    businessName: 'LUXA',
    businessId: 'b1',
    permissions: [...PERMISSIONS],
    maxDiscountPercent: 100,
  };
  const manager = {
    ...owner,
    id: 'u9',
    role: 'manager' as const,
    permissions: [
      'sales.record' as const,
      'sales.discount' as const,
      'sales.refund' as const,
      'products.restock' as const,
      'staff.manage' as const,
    ],
    maxDiscountPercent: 10,
  };
  const member = () =>
    ({
      id: 'm1',
      businessId: 'b1',
      userId: 'u2',
      name: 'Jane Doe',
      role: 'cashier',
      permissions: ['sales.record'],
      maxDiscountPercent: 0,
      status: 'active',
    }) as unknown as TeamMember;

  const dto: InviteMemberDto = {
    email: 'staff@luxa.com',
    name: 'Jane Doe',
    role: 'cashier',
  };

  beforeEach(() => {
    teamRepository = {
      transaction: jest.fn(async (fn: (m: never) => Promise<unknown>) =>
        fn({} as never),
      ),
      createUser: jest.fn(
        (_b: string, _m: never, data: Record<string, unknown>) => ({
          id: 'u2',
          ...data,
        }),
      ),
      saveUser: jest.fn((_b: string, _m: never, u: unknown) =>
        Promise.resolve(u),
      ),
      createMember: jest.fn(
        (_b: string, _m: never, data: Record<string, unknown>) => ({
          id: 'm1',
          ...data,
        }),
      ),
      saveMember: jest.fn((_b: string, _m: never, m: unknown) =>
        Promise.resolve(m),
      ),
      list: jest.fn(),
      findById: jest.fn().mockResolvedValue(member()),
      updateMember: jest.fn(
        (_b: string, m: TeamMember, data: Partial<TeamMember>) =>
          Promise.resolve({ ...m, ...data }),
      ),
      updateUser: jest.fn(),
      findByUser: jest.fn().mockResolvedValue(null),
      daySales: jest.fn().mockResolvedValue(new Map()),
      deleteInvited: jest.fn(),
    };
    usersRepository = {
      findByEmail: jest.fn().mockResolvedValue(null),
      findById: jest
        .fn()
        .mockResolvedValue({ id: 'u2', email: 'staff@luxa.com' }),
    };
    tokens = {
      issue: jest.fn().mockResolvedValue('invite-token-123'),
      revoke: jest.fn().mockResolvedValue(undefined),
    };
    sessions = {
      list: jest.fn().mockResolvedValue([{ id: 's1' }]),
      revokeOne: jest.fn().mockResolvedValue(undefined),
      revokeAll: jest.fn().mockResolvedValue(2),
    };
    principals = { invalidate: jest.fn() };
    (bcrypt.hash as jest.Mock).mockImplementation(
      (value: string) => `hashed:${value}`,
    );

    audit = { record: jest.fn().mockResolvedValue(undefined) };
    billing = { assertSeatAvailable: jest.fn().mockResolvedValue(undefined) };
    mailer = new RecordingMailer();
    service = new TeamService(
      teamRepository as unknown as TeamRepository,
      usersRepository as unknown as UsersRepository,
      principals as unknown as PrincipalService,
      audit as unknown as AuditService,
      mailer,
      { getOrThrow: () => 'https://app.luxa.app' } as unknown as ConfigService,
      billing as unknown as BillingService,
      tokens as never,
      sessions as never,
    );
  });

  afterEach(() => jest.clearAllMocks());

  describe('list and findOne', () => {
    it("lists the business members with today's sales", async () => {
      teamRepository.list.mockResolvedValue({
        data: [
          { id: 'm1', userId: 'u2' },
          { id: 'm2', userId: 'u3' },
        ],
        pagination: { page: 1, limit: 20, total: 2, pages: 1 },
      });
      teamRepository.daySales.mockResolvedValue(
        new Map([['u2', { count: 3, total: 4500 }]]),
      );
      const query: QueryTeamDto = { page: 1, limit: 20, role: 'manager' };
      const result = await service.list(owner, query);
      expect(teamRepository.list).toHaveBeenCalledWith('b1', {
        page: 1,
        limit: 20,
        role: 'manager',
        status: undefined,
      });
      expect(teamRepository.daySales).toHaveBeenCalledWith(
        'b1',
        ['u2', 'u3'],
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(result.data).toEqual([
        { id: 'm1', userId: 'u2', todaySales: { count: 3, total: 4500 } },
        { id: 'm2', userId: 'u3', todaySales: { count: 0, total: 0 } },
      ]);
    });

    it('throws NotFoundException for a member of another business', async () => {
      teamRepository.findById.mockResolvedValue(null);
      await expect(service.findOne(owner, 'x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(teamRepository.findById).toHaveBeenCalledWith('b1', 'x');
    });
  });

  describe('inviteMember', () => {
    it('emails a 7-day accept link and returns no password', async () => {
      const result = await service.inviteMember(
        { ...owner, name: 'Ada Obi' },
        dto,
      );

      expect(tokens.issue).toHaveBeenCalledWith(
        'u2',
        'staff_invite',
        7 * 24 * 60 * 60_000,
      );
      expect(mailer.sent).toHaveLength(1);
      const [mail] = mailer.sent;
      expect(mail).toMatchObject({ to: result.email, kind: 'staff-invite' });
      expect(mail.text).toContain('Ada Obi invited you');
      expect(mail.text).toContain(
        'https://app.luxa.app/auth/accept-invite?token=invite-token-123',
      );
      expect(Object.keys(result).some((k) => /password/i.test(k))).toBe(false);
      expect(result.inviteExpiresAt).toBeInstanceOf(Date);
    });

    it('sends nothing when the invite fails', async () => {
      usersRepository.findByEmail.mockResolvedValue({ id: 'other' });
      await expect(service.inviteMember(owner, dto)).rejects.toThrow();
      expect(mailer.sent).toHaveLength(0);
    });

    it('checks the plan has a seat before inviting', async () => {
      billing.assertSeatAvailable.mockRejectedValue(new ForbiddenException());
      await expect(service.inviteMember(owner, dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(billing.assertSeatAvailable).toHaveBeenCalledWith('b1');
      expect(teamRepository.createUser).not.toHaveBeenCalled();
    });

    it('refuses an email that already has an account', async () => {
      usersRepository.findByEmail.mockResolvedValue({ id: 'other' });
      await expect(service.inviteMember(owner, dto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("gives a new member the role's preset and a matching login role", async () => {
      const result = await service.inviteMember(owner, dto);

      expect(teamRepository.createUser).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        expect.objectContaining({ role: 'cashier', status: 'invited' }),
      );
      expect(teamRepository.createMember).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        expect.objectContaining({
          role: 'cashier',
          permissions: ['sales.record'],
          maxDiscountPercent: 0,
        }),
      );
      expect(result).toMatchObject({
        role: 'cashier',
        permissions: ['sales.record'],
        status: 'invited',
      });
    });

    it('uses the manager preset for a manager', async () => {
      await service.inviteMember(owner, { ...dto, role: 'manager' });
      expect(teamRepository.createMember).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        expect.objectContaining({
          permissions: [
            'sales.record',
            'sales.discount',
            'sales.refund',
            'products.restock',
            'expenses.manage',
          ],
          maxDiscountPercent: 10,
        }),
      );
    });

    it('stores the hash of a random password nobody is ever told', async () => {
      await service.inviteMember(owner, dto);
      const [secret] = (bcrypt.hash as jest.Mock).mock.calls[0] as [string];
      expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(teamRepository.createUser).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        expect.objectContaining({ password: `hashed:${secret}` }),
      );
      expect(JSON.stringify(mailer.sent)).not.toContain(secret);
    });

    it('reopens the row of a member who was removed earlier', async () => {
      usersRepository.findByEmail.mockResolvedValue({
        id: 'u2',
        businessId: 'b1',
      });
      teamRepository.findByUser.mockResolvedValue({
        ...member(),
        status: 'inactive',
        removedAt: new Date(),
      });
      const result = await service.inviteMember(owner, dto);
      expect(teamRepository.createUser).not.toHaveBeenCalled();
      expect(teamRepository.updateUser).toHaveBeenCalledWith(
        'b1',
        'u2',
        expect.objectContaining({ status: 'invited' }),
      );
      expect(teamRepository.updateMember).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ id: 'm1' }),
        expect.objectContaining({ status: 'invited', removedAt: null }),
      );
      expect(result).toMatchObject({ id: 'm1', status: 'invited' });
    });

    it('refuses an email that belongs to a current member', async () => {
      usersRepository.findByEmail.mockResolvedValue({
        id: 'u2',
        businessId: 'b1',
      });
      teamRepository.findByUser.mockResolvedValue(member());
      await expect(service.inviteMember(owner, dto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('stops a manager granting permissions they do not hold', async () => {
      await expect(
        service.inviteMember(manager, {
          ...dto,
          permissions: ['sales.record', 'billing.manage'],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.inviteMember(manager, { ...dto, maxDiscountPercent: 20 }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(teamRepository.transaction).not.toHaveBeenCalled();
    });

    it('lets a manager invite within what they hold', async () => {
      await expect(
        service.inviteMember(manager, { ...dto, maxDiscountPercent: 5 }),
      ).resolves.toMatchObject({ maxDiscountPercent: 5 });
    });
  });

  describe('updateMember', () => {
    it('resets permissions to the new role preset and syncs the login', async () => {
      const saved = await service.updateMember(owner, 'm1', {
        role: 'manager',
      });

      expect(saved).toMatchObject({ role: 'manager', maxDiscountPercent: 10 });
      expect(teamRepository.updateUser).toHaveBeenCalledWith('b1', 'u2', {
        role: 'manager',
      });
      expect(principals.invalidate).toHaveBeenCalledWith('u2');
    });

    it('deactivates the login along with the member', async () => {
      await service.updateMember(owner, 'm1', { status: 'inactive' });
      expect(teamRepository.updateUser).toHaveBeenCalledWith('b1', 'u2', {
        status: 'inactive',
      });
      expect(principals.invalidate).toHaveBeenCalledWith('u2');
    });

    it('checks for a seat only when bringing a member back', async () => {
      await service.updateMember(owner, 'm1', { status: 'inactive' });
      expect(billing.assertSeatAvailable).not.toHaveBeenCalled();

      teamRepository.findById.mockResolvedValue({
        ...member(),
        status: 'inactive',
      });
      await service.updateMember(owner, 'm1', { status: 'active' });
      expect(billing.assertSeatAvailable).toHaveBeenCalledWith('b1');
    });

    it('leaves the login alone for a department change', async () => {
      await service.updateMember(owner, 'm1', { department: 'Front' });
      expect(teamRepository.updateUser).not.toHaveBeenCalled();
    });

    it('does not let anyone change their own access', async () => {
      teamRepository.findById.mockResolvedValue({ ...member(), userId: 'u1' });
      await expect(
        service.updateMember(owner, 'm1', { role: 'cashier' }),
      ).rejects.toThrow('cannot change your own access');
    });

    it('stops a manager promoting someone beyond their own access', async () => {
      const limited = { ...manager, permissions: ['staff.manage' as const] };
      await expect(
        service.updateMember(limited, 'm1', { role: 'manager' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('updatePermissions', () => {
    it('saves the switches and discount cap, then invalidates', async () => {
      await service.updatePermissions(owner, 'm1', {
        permissions: ['sales.record', 'sales.refund', 'sales.record'],
        maxDiscountPercent: 15,
      });

      expect(teamRepository.updateMember).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ id: 'm1' }),
        {
          permissions: ['sales.record', 'sales.refund'],
          maxDiscountPercent: 15,
        },
      );
      expect(principals.invalidate).toHaveBeenCalledWith('u2');
    });

    it('keeps the current cap when none is sent', async () => {
      await service.updatePermissions(owner, 'm1', {
        permissions: ['sales.record'],
      });
      expect(teamRepository.updateMember).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        expect.objectContaining({ maxDiscountPercent: 0 }),
      );
    });

    it('throws NotFoundException for an unknown member', async () => {
      teamRepository.findById.mockResolvedValue(null);
      await expect(
        service.updatePermissions(owner, 'x', { permissions: [] }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('removeMember', () => {
    it('keeps the row, ends every session and frees the seat', async () => {
      await expect(service.removeMember(owner, 'm1')).resolves.toEqual({
        message: 'Team member removed successfully',
      });
      expect(teamRepository.updateMember).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ id: 'm1' }),
        { status: 'inactive', removedAt: expect.any(Date) as Date },
      );
      expect(teamRepository.updateUser).toHaveBeenCalledWith('b1', 'u2', {
        status: 'inactive',
      });
      expect(sessions.revokeAll).toHaveBeenCalledWith('u2');
      expect(tokens.revoke).toHaveBeenCalledWith('u2', 'staff_invite');
      expect(principals.invalidate).toHaveBeenCalledWith('u2');
    });

    it('does not let anyone remove themselves', async () => {
      teamRepository.findById.mockResolvedValue({ ...member(), userId: 'u1' });
      await expect(service.removeMember(owner, 'm1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(sessions.revokeAll).not.toHaveBeenCalled();
    });
  });

  describe('pending invites', () => {
    const pending = () => ({ ...member(), status: 'invited' });

    it('resends with a fresh link', async () => {
      teamRepository.findById.mockResolvedValue(pending());
      const result = await service.resendInvite(owner, 'm1');
      expect(tokens.issue).toHaveBeenCalledWith(
        'u2',
        'staff_invite',
        7 * 24 * 60 * 60_000,
      );
      expect(mailer.sent).toHaveLength(1);
      expect(result.inviteExpiresAt).toBeInstanceOf(Date);
      expect((audit.record.mock.lastCall as unknown[])[0]).toMatchObject({
        action: 'staff.invite_resent',
      });
    });

    it('cancels: the link dies and the rows go', async () => {
      teamRepository.findById.mockResolvedValue(pending());
      await service.cancelInvite(owner, 'm1');
      expect(tokens.revoke).toHaveBeenCalledWith('u2', 'staff_invite');
      expect(teamRepository.deleteInvited).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ id: 'm1' }),
      );
      expect((audit.record.mock.lastCall as unknown[])[0]).toMatchObject({
        action: 'staff.invite_cancelled',
      });
    });

    it('refuses to resend or cancel for someone who already joined', async () => {
      await expect(service.resendInvite(owner, 'm1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.cancelInvite(owner, 'm1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(teamRepository.deleteInvited).not.toHaveBeenCalled();
    });

    it('will not activate an invitee by hand', async () => {
      teamRepository.findById.mockResolvedValue(pending());
      await expect(
        service.updateMember(owner, 'm1', { status: 'active' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      // Nor push a joined member back to pending.
      teamRepository.findById.mockResolvedValue(member());
      await expect(
        service.updateMember(owner, 'm1', { status: 'invited' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('sessions', () => {
    it("lists the member's devices", async () => {
      await expect(service.listSessions(owner, 'm1')).resolves.toEqual([
        { id: 's1' },
      ]);
      expect(sessions.list).toHaveBeenCalledWith('u2');
    });

    it('signs out one device, audited', async () => {
      await service.revokeSession(owner, 'm1', 's1');
      expect(sessions.revokeOne).toHaveBeenCalledWith('u2', 's1');
      expect((audit.record.mock.lastCall as unknown[])[0]).toMatchObject({
        action: 'session.revoked',
        entityId: 'm1',
      });
    });

    it('signs out everywhere, audited', async () => {
      await expect(service.revokeAllSessions(owner, 'm1')).resolves.toEqual({
        revoked: 2,
      });
      expect(sessions.revokeAll).toHaveBeenCalledWith('u2');
      expect((audit.record.mock.lastCall as unknown[])[0]).toMatchObject({
        action: 'session.revoked_all',
      });
    });
  });

  describe('audit trail', () => {
    const lastEvent = () =>
      (audit.record.mock.lastCall as unknown[])[0] as Record<string, unknown>;

    it('records an invitation without any password', async () => {
      await service.inviteMember(owner, dto);
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(lastEvent()).toMatchObject({
        businessId: 'b1',
        action: 'staff.invited',
        entityType: 'team_member',
        after: { role: 'cashier', permissions: ['sales.record'] },
      });
      expect(JSON.stringify(lastEvent())).not.toMatch(/password/i);
    });

    it.each([
      [{ role: 'manager' as const }, 'staff.role_changed'],
      [{ status: 'inactive' as const }, 'staff.status_changed'],
      [{ department: 'Front desk' }, 'staff.updated'],
    ])('records %o as %s', async (update, action) => {
      await service.updateMember(owner, 'm1', update);
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(lastEvent()).toMatchObject({ action, entityId: 'm1' });
    });

    it('records permission changes with before and after', async () => {
      await service.updatePermissions(owner, 'm1', {
        permissions: ['sales.record', 'sales.refund'],
        maxDiscountPercent: 5,
      });
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(lastEvent()).toMatchObject({
        action: 'staff.permissions_changed',
        before: { permissions: ['sales.record'], maxDiscountPercent: 0 },
        after: {
          permissions: ['sales.record', 'sales.refund'],
          maxDiscountPercent: 5,
        },
      });
    });

    it('records a removal', async () => {
      await service.removeMember(owner, 'm1');
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(lastEvent()).toMatchObject({
        action: 'staff.removed',
        before: { name: 'Jane Doe' },
      });
    });

    it('records nothing when the change is refused', async () => {
      await expect(
        service.updatePermissions(manager, 'm1', {
          permissions: ['billing.manage'],
        }),
      ).rejects.toThrow();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
