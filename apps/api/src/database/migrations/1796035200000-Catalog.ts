import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the catalog: categories, and items with an optional category. An item
 * is priced like an invoice, in USD or in a chain's atomic units, never both.
 * Deleting a category leaves its items uncategorized.
 */
export class Catalog1796035200000 implements MigrationInterface {
  name = 'Catalog1796035200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."items_chain_enum" AS ENUM('xmr')`,
    );
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(80) NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_categories_name" UNIQUE ("name"), CONSTRAINT "PK_categories_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(120) NOT NULL, "description" character varying(500), "priceFiat" numeric(12,2), "priceAtomic" character varying, "chain" "public"."items_chain_enum", "categoryId" uuid, "active" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_items_price" CHECK (("priceFiat" IS NULL) <> ("priceAtomic" IS NULL) AND ("priceAtomic" IS NULL) = ("chain" IS NULL)), CONSTRAINT "PK_items_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_items_categoryId" ON "items" ("categoryId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "items" ADD CONSTRAINT "FK_items_categoryId" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "items"`);
    await queryRunner.query(`DROP TABLE "categories"`);
    await queryRunner.query(`DROP TYPE "public"."items_chain_enum"`);
  }
}
