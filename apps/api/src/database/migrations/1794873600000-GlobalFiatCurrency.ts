import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the global fiat currency new invoices are priced in, seeded on the
 * existing global row with USD, the currency every invoice used until now.
 */
export class GlobalFiatCurrency1794873600000 implements MigrationInterface {
  name = 'GlobalFiatCurrency1794873600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" ADD "fiatCurrency" character varying`,
    );
    await queryRunner.query(
      `UPDATE "settings" SET "fiatCurrency" = 'USD' WHERE "key" = 'global'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" DROP COLUMN "fiatCurrency"`,
    );
  }
}
