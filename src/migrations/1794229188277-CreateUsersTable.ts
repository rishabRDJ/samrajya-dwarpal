import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersTable1794229188277 implements MigrationInterface {
  name = 'CreateUsersTable1794229188277';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "username" varchar(64) NOT NULL,
        "passwordHash" varchar(255) NOT NULL,
        "firstName" varchar(100) NOT NULL,
        "lastName" varchar(100) NOT NULL,
        "emailAddress" varchar(255) NULL,
        "phoneNumber" varchar(20) NOT NULL,
        "lastLoginAt" timestamp(6) with time zone NULL,
        "createdAt" timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_users" PRIMARY KEY ("id")
      )
    `);
    // Postgres treats each NULL as distinct in a UNIQUE index, so multiple
    // rows without an emailAddress (guests) coexist while real emails stay
    // unique. Same default holds for username and phoneNumber.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_users_username" ON "users" ("username")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_users_emailAddress" ON "users" ("emailAddress")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_users_phoneNumber" ON "users" ("phoneNumber")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // DROP TABLE cascades to the indexes it owns.
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
