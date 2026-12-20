import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the optional merchant return URL, linked from the hosted checkout page
 * once an invoice is confirmed. Existing invoices have none.
 */
export class InvoiceReturnUrl1797724800000 implements MigrationInterface {
  name = 'InvoiceReturnUrl1797724800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "returnUrl" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "returnUrl"`);
  }
}
