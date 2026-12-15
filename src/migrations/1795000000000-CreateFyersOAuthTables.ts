import type { MigrationInterface, QueryRunner } from 'typeorm';

// Written by hand to match the repo's naming convention
// (UQ_/IDX_/FK_<table>_<column>) and to pin the FK cascade behaviour the
// spec requires: CASCADE on fyers_oauth_states.userId (a pending login is
// meaningless without its initiator) and SET NULL on
// fyers_credentials.connectedByUserId (the token belongs to the environment,
// not to the admin who performed the login).
export class CreateFyersOAuthTables1795000000000 implements MigrationInterface {
  name = 'CreateFyersOAuthTables1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "fyers_oauth_states" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "stateHash" char(64) NOT NULL,
        "userId" uuid NOT NULL,
        "expiresAt" timestamp(6) with time zone NOT NULL,
        "usedAt" timestamp(6) with time zone NULL,
        "createdAt" timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_fyers_oauth_states" PRIMARY KEY ("id"),
        CONSTRAINT "FK_fyers_oauth_states_userId" FOREIGN KEY ("userId")
          REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_fyers_oauth_states_stateHash" ON "fyers_oauth_states" ("stateHash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fyers_oauth_states_userId" ON "fyers_oauth_states" ("userId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "fyers_credentials" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "singletonKey" varchar(32) NOT NULL DEFAULT 'active',
        "connectedByUserId" uuid NULL,
        "encryptedToken" text NOT NULL,
        "iv" varchar(64) NOT NULL,
        "authTag" varchar(64) NOT NULL,
        "keyVersion" integer NOT NULL DEFAULT 1,
        "expiresAt" timestamp(6) with time zone NOT NULL,
        "createdAt" timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_fyers_credentials" PRIMARY KEY ("id"),
        CONSTRAINT "FK_fyers_credentials_connectedByUserId"
          FOREIGN KEY ("connectedByUserId")
          REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_fyers_credentials_singletonKey" ON "fyers_credentials" ("singletonKey")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "fyers_credentials"`);
    await queryRunner.query(`DROP TABLE "fyers_oauth_states"`);
  }
}
