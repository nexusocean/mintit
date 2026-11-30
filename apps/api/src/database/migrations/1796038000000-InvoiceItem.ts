import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets an invoice be priced from a catalog item: invoices.itemId points at it
 * (cleared if the item is deleted) and itemName keeps its name as it was.
 */
export class InvoiceItem1796038000000 implements MigrationInterface {
  name = 'InvoiceItem1796038000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoices" ADD "itemId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "itemName" character varying(120)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_itemId" ON "invoices" ("itemId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "FK_invoices_itemId" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_itemId"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_invoices_itemId"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "itemName"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "itemId"`);
  }
}
