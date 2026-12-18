import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { fromKobo } from '../common/money/money';

export interface StaffSalesRow {
  name: string;
  orders: number;
  revenue: number;
}

/** Tenant-owned: every method takes `businessId` first. */
@Injectable()
export class AssistantRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Model tokens the business has used this month. */
  async monthTokens(businessId: string, month: string): Promise<number> {
    const rows: { total: string }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM("promptTokens" + "completionTokens"), 0) AS "total"
         FROM "ai_usage" WHERE "businessId" = $1 AND "month" = $2`,
      [businessId, month],
    );
    return Number(rows[0]?.total ?? 0);
  }

  /** Adds one model call's tokens to the month's tally. */
  async addUsage(
    businessId: string,
    month: string,
    promptTokens: number,
    completionTokens: number,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "ai_usage" ("businessId", "month", "promptTokens", "completionTokens", "requests")
       VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT ("businessId", "month") DO UPDATE SET
         "promptTokens" = "ai_usage"."promptTokens" + EXCLUDED."promptTokens",
         "completionTokens" = "ai_usage"."completionTokens" + EXCLUDED."completionTokens",
         "requests" = "ai_usage"."requests" + 1,
         "updatedAt" = now()`,
      [businessId, month, promptTokens, completionTokens],
    );
  }

  /** Completed sales per seller in the window, best first (naira). */
  async staffSales(
    businessId: string,
    from: Date,
    to: Date,
    limit = 20,
  ): Promise<StaffSalesRow[]> {
    const rows: { name: string | null; orders: string; revenue: string }[] =
      await this.dataSource.query(
        `SELECT COALESCE(tm."name", NULLIF(TRIM(CONCAT(u."firstName", ' ', u."lastName")), ''), 'Unknown') AS "name",
                COUNT(*) AS "orders",
                COALESCE(SUM(s."total" - COALESCE(s."refundAmount", 0)), 0) AS "revenue"
           FROM "sales" s
           LEFT JOIN "team_members" tm
             ON tm."userId" = s."soldBy" AND tm."businessId" = s."businessId"
           LEFT JOIN "users" u
             ON u."id" = s."soldBy" AND COALESCE(u."businessId", u."id") = s."businessId"
          WHERE s."businessId" = $1
            AND s."createdAt" BETWEEN $2 AND $3
            AND s."status" IN ('completed', 'partial-refund')
          GROUP BY s."soldBy", tm."name", u."firstName", u."lastName"
          ORDER BY "revenue" DESC
          LIMIT $4`,
        [businessId, from, to, limit],
      );
    return rows.map((r) => ({
      name: r.name ?? 'Unknown',
      orders: Number(r.orders),
      revenue: fromKobo(r.revenue),
    }));
  }
}
