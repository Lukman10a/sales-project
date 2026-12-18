import { AssistantRepository } from './assistant.repository';

describe('AssistantRepository', () => {
  let query: jest.Mock;
  let repo: AssistantRepository;

  beforeEach(() => {
    query = jest.fn();
    repo = new AssistantRepository({ query } as never);
  });

  const call = () => query.mock.calls[0] as [string, unknown[]];

  it("reads one business's tokens for the month", async () => {
    query.mockResolvedValue([{ total: '1234' }]);
    await expect(repo.monthTokens('b1', '2026-12')).resolves.toBe(1234);
    expect(call()[0]).toContain('"businessId" = $1');
    expect(call()[1]).toEqual(['b1', '2026-12']);
  });

  it('adds usage with an upsert on business and month', async () => {
    query.mockResolvedValue([]);
    await repo.addUsage('b1', '2026-12', 100, 20);
    expect(call()[0]).toContain('ON CONFLICT ("businessId", "month")');
    expect(call()[1]).toEqual(['b1', '2026-12', 100, 20]);
  });

  it('sums staff sales for the business only, in naira', async () => {
    query.mockResolvedValue([{ name: 'Kemi', orders: '4', revenue: '250050' }]);
    const from = new Date('2026-12-01');
    const to = new Date('2026-12-18');
    await expect(repo.staffSales('b1', from, to)).resolves.toEqual([
      { name: 'Kemi', orders: 4, revenue: 2500.5 },
    ]);
    const [sql, params] = call();
    expect(sql).toContain('s."businessId" = $1');
    expect(params).toEqual(['b1', from, to, 20]);
  });
});
