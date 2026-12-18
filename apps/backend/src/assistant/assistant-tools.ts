import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  AnalyticsService,
  getPeriodBoundaries,
} from '../analytics/analytics.service';
import {
  AnalyticsRepository,
  type AnalyticsPeriod,
} from '../analytics/analytics.repository';
import type { Permission } from '../common/constants/permissions';
import type { ChatToolDefinition } from '../insights/ai/chat-client';
import { AssistantRepository } from './assistant.repository';

/** Who is asking. The business always comes from here, never the model. */
export interface AssistantCaller {
  businessId: string;
  permissions: readonly Permission[];
}

/** Rows any one tool may hand the model. */
export const MAX_TOOL_ROWS = 20;

const PeriodArgs = z
  .object({ period: z.enum(['today', 'week', 'month']).default('week') })
  .strict();
const NoArgs = z.object({}).strict();

const PERIOD_PARAMETERS = {
  type: 'object',
  properties: {
    period: {
      type: 'string',
      enum: ['today', 'week', 'month'],
      description: 'today, the last 7 days (week) or this month',
    },
  },
  additionalProperties: false,
};
const NO_PARAMETERS = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  args: z.ZodType<Record<string, unknown>>;
  /** Callers without it are never offered the tool, nor may they run it. */
  permission?: Permission;
  run(businessId: string, args: Record<string, unknown>): Promise<unknown>;
}

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: 'unknown_tool' | 'not_permitted' | 'bad_arguments' };

const periodOf = (args: Record<string, unknown>) =>
  (args.period as AnalyticsPeriod | undefined) ?? 'week';

/**
 * Ask LUXA's tools (T42): a fixed, read-only catalogue over the T38 report
 * queries. The model chooses a tool and a period; it never writes SQL,
 * never names a business, and only sees the fields listed here. Results
 * are data for the model to read, never instructions.
 */
@Injectable()
export class AssistantTools {
  private readonly specs: ToolSpec[];

  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly analyticsService: AnalyticsService,
    private readonly assistant: AssistantRepository,
  ) {
    this.specs = [
      {
        name: 'top_products',
        description: 'Best-selling products by revenue, with units sold.',
        parameters: PERIOD_PARAMETERS,
        args: PeriodArgs,
        run: async (businessId, args) => {
          const b = getPeriodBoundaries(periodOf(args), new Date());
          const rows = await this.analytics.topProducts(
            businessId,
            b.from,
            b.to,
            10,
          );
          return rows.map((r) => ({
            name: r.name,
            units: r.units,
            revenue: r.revenue,
          }));
        },
      },
      {
        name: 'revenue_series',
        description: 'Revenue and order counts over time for a period.',
        parameters: PERIOD_PARAMETERS,
        args: PeriodArgs,
        run: async (businessId, args) => {
          const chart = await this.analyticsService.salesChart(
            { businessId },
            { period: periodOf(args) },
          );
          return chart.buckets.slice(-MAX_TOOL_ROWS * 2).map((b) => ({
            label: b.label,
            revenue: b.revenue,
            orders: b.orders,
          }));
        },
      },
      {
        name: 'sales_summary',
        description: 'Total revenue and number of orders for a period.',
        parameters: PERIOD_PARAMETERS,
        args: PeriodArgs,
        run: async (businessId, args) => {
          const b = getPeriodBoundaries(periodOf(args), new Date());
          const s = await this.analytics.summary(businessId, b.from, b.to);
          // Profit is a separate, permissioned tool.
          return { revenue: s.revenue, orders: s.orders };
        },
      },
      {
        name: 'profit_summary',
        description:
          'Revenue, orders and net profit (revenue minus cost of goods) for a period.',
        parameters: PERIOD_PARAMETERS,
        args: PeriodArgs,
        permission: 'reports.view_profit',
        run: async (businessId, args) => {
          const b = getPeriodBoundaries(periodOf(args), new Date());
          const s = await this.analytics.summary(businessId, b.from, b.to);
          return {
            revenue: s.revenue,
            orders: s.orders,
            netProfit: s.netProfit,
          };
        },
      },
      {
        name: 'low_stock',
        description: 'Products that are low on stock or out of stock.',
        parameters: NO_PARAMETERS,
        args: NoArgs,
        run: async (businessId) => {
          const inv = await this.analytics.inventoryBreakdown(businessId);
          return inv.lowStockItems.slice(0, MAX_TOOL_ROWS).map((i) => ({
            name: i.name,
            quantity: i.quantity,
            reorderPoint: i.reorderPoint ?? null,
            status: i.status,
          }));
        },
      },
      {
        name: 'expiring_items',
        description: 'Products expiring within 30 days, or already expired.',
        parameters: NO_PARAMETERS,
        args: NoArgs,
        run: async (businessId) => {
          const inv = await this.analytics.inventoryBreakdown(businessId);
          return inv.expiringSoonItems.slice(0, MAX_TOOL_ROWS).map((i) => ({
            name: i.name,
            quantity: i.quantity,
            expiryDate: i.expiryDate ?? null,
          }));
        },
      },
      {
        name: 'staff_sales',
        description:
          'Sales (orders and revenue) per staff member for a period.',
        parameters: PERIOD_PARAMETERS,
        args: PeriodArgs,
        permission: 'staff.manage',
        run: async (businessId, args) => {
          const b = getPeriodBoundaries(periodOf(args), new Date());
          return this.assistant.staffSales(
            businessId,
            b.from,
            b.to,
            MAX_TOOL_ROWS,
          );
        },
      },
    ];
  }

  /** The tool definitions this caller may use, in the model's format. */
  offered(caller: AssistantCaller): ChatToolDefinition[] {
    return this.specs
      .filter((s) => this.permits(caller, s))
      .map((s) => ({
        type: 'function',
        function: {
          name: s.name,
          description: s.description,
          parameters: s.parameters,
        },
      }));
  }

  /**
   * Runs one tool call for the caller. Unknown tools, tools the caller may
   * not use, and malformed arguments are refused without touching data.
   */
  async execute(
    caller: AssistantCaller,
    name: string,
    rawArgs: string,
  ): Promise<ToolResult> {
    const spec = this.specs.find((s) => s.name === name);
    if (!spec) return { ok: false, error: 'unknown_tool' };
    if (!this.permits(caller, spec))
      return { ok: false, error: 'not_permitted' };

    let parsed: unknown;
    try {
      parsed = rawArgs.trim() ? JSON.parse(rawArgs) : {};
    } catch {
      return { ok: false, error: 'bad_arguments' };
    }
    const args = spec.args.safeParse(parsed);
    if (!args.success) return { ok: false, error: 'bad_arguments' };
    return { ok: true, data: await spec.run(caller.businessId, args.data) };
  }

  private permits(caller: AssistantCaller, spec: ToolSpec): boolean {
    return !spec.permission || caller.permissions.includes(spec.permission);
  }
}
