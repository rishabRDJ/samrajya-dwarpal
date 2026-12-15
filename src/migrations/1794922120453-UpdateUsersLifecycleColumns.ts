import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateUsersLifecycleColumns1794922120453
  implements MigrationInterface
{
  name = 'UpdateUsersLifecycleColumns1794922120453';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" timestamp(6) with time zone NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "deletedAt" timestamp(6) with time zone NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "lastUpdatedBy" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "phoneNumber" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_users_lastUpdatedBy" FOREIGN KEY ("lastUpdatedBy") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ count: string }> = await queryRunner.query(
      'SELECT COUNT(*)::text AS count FROM "users" WHERE "phoneNumber" IS NULL',
    );
    const count = Number(rows[0]?.count ?? 0);
    if (count > 0) {
      throw new Error(
        `Cannot revert UpdateUsersLifecycleColumns: ${count} user(s) have no phoneNumber. ` +
          'Making the column NOT NULL would fail. Give them phone numbers first.',
      );
    }

    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "FK_users_lastUpdatedBy"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "phoneNumber" SET NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "lastUpdatedBy"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "deletedAt"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "emailVerifiedAt"`,
    );
  }
}
