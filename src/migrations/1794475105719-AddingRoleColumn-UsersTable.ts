import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddingRoleColumnUsersTable1794475105719
  implements MigrationInterface
{
  name = 'AddingRoleColumnUsersTable1794475105719';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 'client' is the end-user role; 'admin' manages the system. A row with
    // emailAddress IS NULL is treated as a guest at the application layer —
    // no separate enum value needed.
    await queryRunner.query(
      `CREATE TYPE "users_role_enum" AS ENUM ('admin', 'client')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "role" "users_role_enum" NOT NULL DEFAULT 'client'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`);
    await queryRunner.query(`DROP TYPE "users_role_enum"`);
  }
}
