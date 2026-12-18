import { MigrationInterface, QueryRunner } from 'typeorm';

/** T42: the Ask LUXA daily brief and monthly model token usage. */
export class Assistant1795120000000 implements MigrationInterface {
  name = 'Assistant1795120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);
    await q(
      `CREATE TABLE "assistant_briefs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "businessId" uuid NOT NULL, "day" date NOT NULL, "insights" jsonb NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_assistant_briefs_id" PRIMARY KEY ("id"))`,
    );
    await q(
      `CREATE UNIQUE INDEX "UQ_assistant_briefs_business_day" ON "assistant_briefs" ("businessId", "day") `,
    );
    await q(
      `CREATE TABLE "ai_usage" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "businessId" uuid NOT NULL, "month" character varying(7) NOT NULL, "promptTokens" integer NOT NULL DEFAULT 0, "completionTokens" integer NOT NULL DEFAULT 0, "requests" integer NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ai_usage_id" PRIMARY KEY ("id"))`,
    );
    await q(
      `CREATE UNIQUE INDEX "UQ_ai_usage_business_month" ON "ai_usage" ("businessId", "month") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);
    await q(`DROP INDEX "public"."UQ_ai_usage_business_month"`);
    await q(`DROP TABLE "ai_usage"`);
    await q(`DROP INDEX "public"."UQ_assistant_briefs_business_day"`);
    await q(`DROP TABLE "assistant_briefs"`);
  }
}
