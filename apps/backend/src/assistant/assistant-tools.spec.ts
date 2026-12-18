import { AssistantTools, type AssistantCaller } from './assistant-tools';
import { PERMISSIONS } from '../common/constants/permissions';

describe('AssistantTools', () => {
  const owner: AssistantCaller = { businessId: 'b1', permissions: PERMISSIONS };
  const cashier: AssistantCaller = {
    businessId: 'b1',
    permissions: ['sales.record'],
  };
  let analytics: {
    topProducts: jest.Mock;
    summary: jest.Mock;
    inventoryBreakdown: jest.Mock;
  };
  let analyticsService: { salesChart: jest.Mock };
  let assistant: { staffSales: jest.Mock };
  let tools: AssistantTools;

  beforeEach(() => {
    analytics = {
      topProducts: jest
        .fn()
        .mockResolvedValue([
          { productId: 'p1', name: 'Rice', units: 3, revenue: 300 },
        ]),
      summary: jest
        .fn()
        .mockResolvedValue({ revenue: 1000, orders: 4, netProfit: 250 }),
      inventoryBreakdown: jest.fn().mockResolvedValue({
        lowStockItems: [
          {
            id: 'p2',
            businessId: 'b1',
            name: 'Beans',
            quantity: 1,
            reorderPoint: 5,
            status: 'low-stock',
            costPrice: 80,
          },
        ],
        expiringSoonItems: [
          { name: 'Milk', quantity: 2, expiryDate: '2026-12-20', costPrice: 9 },
        ],
      }),
    };
    analyticsService = {
      salesChart: jest.fn().mockResolvedValue({
        buckets: [
          { label: '2026-12-18', from: 0, to: 0, revenue: 5, orders: 1 },
        ],
      }),
    };
    assistant = {
      staffSales: jest
        .fn()
        .mockResolvedValue([{ name: 'Kemi', orders: 2, revenue: 400 }]),
    };
    tools = new AssistantTools(
      analytics as never,
      analyticsService as never,
      assistant as never,
    );
  });

  const names = (caller: AssistantCaller) =>
    tools.offered(caller).map((t) => t.function.name);

  it('offers profit and staff tools only to callers who hold those permissions', () => {
    expect(names(owner)).toEqual(
      expect.arrayContaining(['profit_summary', 'staff_sales']),
    );
    expect(names(cashier)).not.toContain('profit_summary');
    expect(names(cashier)).not.toContain('staff_sales');
    expect(names(cashier)).toEqual(
      expect.arrayContaining(['top_products', 'low_stock', 'sales_summary']),
    );
  });

  it('refuses a cashier who calls profit_summary anyway, without querying', async () => {
    await expect(
      tools.execute(cashier, 'profit_summary', '{"period":"week"}'),
    ).resolves.toEqual({ ok: false, error: 'not_permitted' });
    await expect(tools.execute(cashier, 'staff_sales', '{}')).resolves.toEqual({
      ok: false,
      error: 'not_permitted',
    });
    expect(analytics.summary).not.toHaveBeenCalled();
    expect(assistant.staffSales).not.toHaveBeenCalled();
  });

  it('keeps profit out of sales_summary', async () => {
    const result = await tools.execute(cashier, 'sales_summary', '{}');
    expect(result).toEqual({ ok: true, data: { revenue: 1000, orders: 4 } });
    expect(JSON.stringify(result)).not.toMatch(/profit/i);
  });

  it('gives profit to those allowed to see it', async () => {
    await expect(
      tools.execute(owner, 'profit_summary', '{"period":"month"}'),
    ).resolves.toEqual({
      ok: true,
      data: { revenue: 1000, orders: 4, netProfit: 250 },
    });
  });

  it("always queries the caller's business, never one the model names", async () => {
    await expect(
      tools.execute(owner, 'top_products', '{"businessId":"b2"}'),
    ).resolves.toEqual({ ok: false, error: 'bad_arguments' });
    await expect(
      tools.execute(owner, 'low_stock', '{"business":"b2"}'),
    ).resolves.toEqual({ ok: false, error: 'bad_arguments' });
    expect(analytics.topProducts).not.toHaveBeenCalled();

    await tools.execute(owner, 'top_products', '{"period":"today"}');
    await tools.execute(owner, 'low_stock', '');
    await tools.execute(owner, 'staff_sales', '{"period":"week"}');
    expect((analytics.topProducts.mock.calls as unknown[][])[0][0]).toBe('b1');
    expect(analytics.inventoryBreakdown).toHaveBeenCalledWith('b1');
    expect((assistant.staffSales.mock.calls as unknown[][])[0][0]).toBe('b1');
  });

  it('rejects unknown tools, bad JSON and out-of-range periods', async () => {
    await expect(tools.execute(owner, 'run_sql', '{}')).resolves.toEqual({
      ok: false,
      error: 'unknown_tool',
    });
    await expect(
      tools.execute(owner, 'top_products', '{oops'),
    ).resolves.toEqual({ ok: false, error: 'bad_arguments' });
    await expect(
      tools.execute(owner, 'top_products', '{"period":"year"}'),
    ).resolves.toEqual({ ok: false, error: 'bad_arguments' });
  });

  it('hands the model whitelisted fields only', async () => {
    const low = await tools.execute(owner, 'low_stock', '{}');
    expect(low).toEqual({
      ok: true,
      data: [
        { name: 'Beans', quantity: 1, reorderPoint: 5, status: 'low-stock' },
      ],
    });
    const expiring = await tools.execute(owner, 'expiring_items', '{}');
    expect(JSON.stringify(expiring)).not.toMatch(/costPrice|businessId/);
    const top = await tools.execute(owner, 'top_products', '{}');
    expect(JSON.stringify(top)).not.toContain('productId');
    const series = await tools.execute(owner, 'revenue_series', '{}');
    expect(series).toEqual({
      ok: true,
      data: [{ label: '2026-12-18', revenue: 5, orders: 1 }],
    });
  });
});
