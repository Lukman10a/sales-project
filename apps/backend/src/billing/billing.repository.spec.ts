import type { DataSource } from 'typeorm';
import { TenantMismatchError } from '../common/tenancy/assert-tenant';
import type { Subscription } from '../entities/subscription.entity';
import { BillingRepository } from './billing.repository';

describe('BillingRepository', () => {
  let manager: { query: jest.Mock };
  let repository: BillingRepository;

  beforeEach(() => {
    manager = { query: jest.fn() };
    repository = new BillingRepository({
      createEntityManager: () => manager,
    } as unknown as DataSource);
  });

  it('counts every staff seat that is not deactivated, per business', async () => {
    manager.query.mockResolvedValue([{ n: '4' }]);
    await expect(repository.countSeats('b1')).resolves.toBe(4);
    const [sql, params] = manager.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain(`"status" <> 'inactive'`);
    expect(sql).toContain('"businessId" = $1');
    expect(params).toEqual(['b1']);
  });

  it('emails the owner, whose user id is the business id', async () => {
    manager.query.mockResolvedValue([
      { email: 'ada@shop.ng', firstName: 'Ada' },
    ]);
    await expect(repository.ownerContact('b1')).resolves.toEqual({
      email: 'ada@shop.ng',
      firstName: 'Ada',
    });
    manager.query.mockResolvedValue([]);
    await expect(repository.ownerContact('b2')).resolves.toBeNull();
  });

  it('refuses to save another business subscription', async () => {
    await expect(
      repository.saveSubscription('b1', {
        businessId: 'b2',
      } as Subscription),
    ).rejects.toBeInstanceOf(TenantMismatchError);
  });
});
