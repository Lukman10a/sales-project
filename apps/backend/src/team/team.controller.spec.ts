import { Test, TestingModule } from '@nestjs/testing';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { JwtAuthGuard, PermissionsGuard } from '../common';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';
import type { UpdatePermissionsDto } from './dto/update-permissions.dto';

describe('TeamController', () => {
  let controller: TeamController;
  let teamService: {
    list: jest.Mock;
    findOne: jest.Mock;
    inviteMember: jest.Mock;
    updateMember: jest.Mock;
    removeMember: jest.Mock;
    updatePermissions: jest.Mock;
    resendInvite: jest.Mock;
    cancelInvite: jest.Mock;
    listSessions: jest.Mock;
    revokeSession: jest.Mock;
    revokeAllSessions: jest.Mock;
  };

  const currentUser = {
    id: 'u1',
    email: 'owner@luxa.com',
    role: 'owner' as const,
    permissions: [],
    maxDiscountPercent: 100,
    businessName: 'LUXA',
    businessId: 'b1',
  };

  beforeEach(async () => {
    teamService = {
      list: jest.fn(),
      findOne: jest.fn(),
      inviteMember: jest.fn(),
      updateMember: jest.fn(),
      removeMember: jest.fn(),
      updatePermissions: jest.fn(),
      resendInvite: jest.fn().mockResolvedValue({ message: 'Invitation sent' }),
      cancelInvite: jest
        .fn()
        .mockResolvedValue({ message: 'Invitation cancelled' }),
      listSessions: jest.fn().mockResolvedValue([{ id: 's1' }]),
      revokeSession: jest
        .fn()
        .mockResolvedValue({ message: 'Device signed out' }),
      revokeAllSessions: jest.fn().mockResolvedValue({ revoked: 2 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TeamController],
      providers: [{ provide: TeamService, useValue: teamService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(TeamController);
  });

  it('delegates list to the service', async () => {
    const query = { page: 1, limit: 20 };
    teamService.list.mockResolvedValue({ data: [], pagination: {} });

    await expect(controller.list(currentUser, query)).resolves.toEqual({
      data: [],
      pagination: {},
    });
    expect(teamService.list).toHaveBeenCalledWith(currentUser, query);
  });

  it('delegates findOne to the service', async () => {
    teamService.findOne.mockResolvedValue({ id: 'm1' });

    await expect(controller.findOne(currentUser, 'm1')).resolves.toEqual({
      id: 'm1',
    });
    expect(teamService.findOne).toHaveBeenCalledWith(currentUser, 'm1');
  });

  it('delegates invite to the service', async () => {
    const dto: InviteMemberDto = {
      email: 'a@b.com',
      name: 'Jane',
      role: 'manager',
    };
    teamService.inviteMember.mockResolvedValue({ id: 'm1' });

    await expect(controller.invite(currentUser, dto)).resolves.toEqual({
      id: 'm1',
    });
    expect(teamService.inviteMember).toHaveBeenCalledWith(currentUser, dto);
  });

  it('delegates update to the service', async () => {
    const dto: UpdateMemberDto = { role: 'manager' };
    teamService.updateMember.mockResolvedValue({ id: 'm1' });

    await expect(controller.update(currentUser, 'm1', dto)).resolves.toEqual({
      id: 'm1',
    });
    expect(teamService.updateMember).toHaveBeenCalledWith(
      currentUser,
      'm1',
      dto,
    );
  });

  it('delegates updatePermissions to the service', async () => {
    const dto: UpdatePermissionsDto = { permissions: ['sales.record'] };
    teamService.updatePermissions.mockResolvedValue({ id: 'm1' });

    await expect(
      controller.updatePermissions(currentUser, 'm1', dto),
    ).resolves.toEqual({ id: 'm1' });
    expect(teamService.updatePermissions).toHaveBeenCalledWith(
      currentUser,
      'm1',
      dto,
    );
  });

  it('delegates remove to the service', async () => {
    teamService.removeMember.mockResolvedValue({
      message: 'Team member removed successfully',
    });

    await expect(controller.remove(currentUser, 'm1')).resolves.toEqual({
      message: 'Team member removed successfully',
    });
    expect(teamService.removeMember).toHaveBeenCalledWith(currentUser, 'm1');
  });

  it('serves everything under /staff, invites under /staff/invites', () => {
    expect(Reflect.getMetadata('path', TeamController)).toBe('staff');
    const pathOf = (name: keyof TeamController) =>
      Reflect.getMetadata(
        'path',
        Object.getOwnPropertyDescriptor(TeamController.prototype, name)
          ?.value as object,
      ) as string;
    expect(pathOf('invite')).toBe('invites');
    expect(pathOf('resendInvite')).toBe('invites/:id/resend');
    expect(pathOf('cancelInvite')).toBe('invites/:id');
    expect(pathOf('sessions')).toBe(':id/sessions');
    expect(pathOf('revokeSession')).toBe(':id/sessions/:sessionId');
  });

  it('delegates resend and cancel of an invite', async () => {
    await controller.resendInvite(currentUser, 'm1');
    expect(teamService.resendInvite).toHaveBeenCalledWith(currentUser, 'm1');
    await controller.cancelInvite(currentUser, 'm1');
    expect(teamService.cancelInvite).toHaveBeenCalledWith(currentUser, 'm1');
  });

  it("delegates a member's sessions and sign-outs", async () => {
    await expect(controller.sessions(currentUser, 'm1')).resolves.toEqual([
      { id: 's1' },
    ]);
    await controller.revokeSession(currentUser, 'm1', 's1');
    expect(teamService.revokeSession).toHaveBeenCalledWith(
      currentUser,
      'm1',
      's1',
    );
    await expect(
      controller.revokeAllSessions(currentUser, 'm1'),
    ).resolves.toEqual({ revoked: 2 });
  });
});
