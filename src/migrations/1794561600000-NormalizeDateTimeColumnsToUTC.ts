import type { MigrationInterface } from 'typeorm';

/**
 * No-op on Postgres. The MySQL version of this migration standardised every
 * temporal column on DATETIME(6) and pinned the session to UTC so stored
 * values were unambiguous. In Postgres every temporal column is already
 * TIMESTAMP(6) WITH TIME ZONE (see CreateUsersTable / CreateRefreshTokensTable),
 * which stores a true UTC instant; there is nothing to normalise.
 *
 * Kept so the migration history line-up (1..6) matches what has been shipped.
 */
export class NormalizeDateTimeColumnsToUTC1794561600000
  implements MigrationInterface
{
  name = 'NormalizeDateTimeColumnsToUTC1794561600000';

  public async up(): Promise<void> {}

  public async down(): Promise<void> {}
}
