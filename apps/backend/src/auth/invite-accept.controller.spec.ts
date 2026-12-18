import type { Request, Response } from 'express';
import { InviteAcceptController } from './invite-accept.controller';
import { AcceptInviteDtoSchema } from './dto/account.dto';

describe('InviteAcceptController', () => {
  const session = {
    accessToken: 'jwt',
    refreshToken: 'rt',
    persistent: false,
    familyId: 'sid-1',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
  };
  const user = { id: 'u2', email: 'cashier@luxa.test' };
  let authService: { acceptInvite: jest.Mock };
  let controller: InviteAcceptController;

  beforeEach(() => {
    authService = {
      acceptInvite: jest.fn().mockResolvedValue({ user, session }),
    };
    controller = new InviteAcceptController(
      authService as never,
      { get: () => undefined } as never,
    );
  });

  it('accepts the invite, sets session cookies and never returns tokens', async () => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    const body = await controller.accept(
      { token: 't'.repeat(43), name: 'Bola Ade', password: 'Correct-Horse-42' },
      { headers: { 'user-agent': 'UA' }, ip: '1.2.3.4' } as unknown as Request,
      res as unknown as Response,
    );

    expect(authService.acceptInvite).toHaveBeenCalledWith(
      't'.repeat(43),
      'Bola Ade',
      'Correct-Horse-42',
      { userAgent: 'UA', ip: '1.2.3.4' },
    );
    expect(body).toEqual({ user });
    expect(JSON.stringify(body)).not.toMatch(/jwt|"rt"|password/i);
    expect(res.cookie).toHaveBeenCalled();
  });

  it('validates the body with the T31 password rules', () => {
    const base = { token: 't'.repeat(43), name: 'Bola' };
    expect(
      AcceptInviteDtoSchema.safeParse({ ...base, password: 'short' }).success,
    ).toBe(false);
    expect(
      AcceptInviteDtoSchema.safeParse({ ...base, password: 'Correct-Horse-42' })
        .success,
    ).toBe(true);
    expect(
      AcceptInviteDtoSchema.safeParse({
        ...base,
        name: '   ',
        password: 'Correct-Horse-42',
      }).success,
    ).toBe(false);
  });
});
