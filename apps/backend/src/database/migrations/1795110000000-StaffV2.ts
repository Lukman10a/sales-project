import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T41: removing a team member keeps the row (and so their sales history),
 * stamped with `removedAt`. New audit actions for the invite flow.
 */
export class StaffV21795110000000 implements MigrationInterface {
  name = 'StaffV21795110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);

    await q(
      `ALTER TABLE "team_members" ADD "removedAt" TIMESTAMP WITH TIME ZONE`,
    );
    // The T12 flow never moved anyone out of 'invited'. Staff who have
    // already signed in with a temporary password are active members; the
    // rest can be sent a fresh invite link.
    await q(`
      UPDATE "team_members" m SET "status" = 'active'
      FROM "users" u
      WHERE u."id" = m."userId" AND m."status" = 'invited'
        AND u."lastLogin" IS NOT NULL`);
    await q(`
      UPDATE "users" SET "status" = 'active'
      WHERE "status" = 'invited' AND "lastLogin" IS NOT NULL`);

    for (const action of [
      'staff.invite_resent',
      'staff.invite_cancelled',
      'staff.joined',
    ]) {
      await q(
        `ALTER TYPE "public"."audit_events_action_enum" ADD VALUE IF NOT EXISTS '${action}'`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The audit enum keeps its values: audit rows are append-only.
    await queryRunner.query(
      `ALTER TABLE "team_members" DROP COLUMN "removedAt"`,
    );
  }
}
