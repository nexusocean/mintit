import { Chain } from '@mintit/types';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Category } from './category.entity';

// Postgres returns numeric as a string so it can't lose precision. Prices are
// capped well inside a double's exact range, so a number is safe here.
const numericToNumber = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity({ name: 'items' })
// Names match the migration that created them (Catalog).
@Index('IDX_items_categoryId', ['categoryId'])
// Priced like an invoice: in USD, or in a chain's atomic units, never both.
@Check(
  'CHK_items_price',
  `("priceFiat" IS NULL) <> ("priceAtomic" IS NULL) AND ("priceAtomic" IS NULL) = ("chain" IS NULL)`,
)
export class Item {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_items_id' })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description!: string | null;

  // USD, the only fiat currency invoices are priced in.
  @Column('numeric', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: numericToNumber,
  })
  priceFiat!: number | null;

  // Atomic units of the chain's asset (piconero for XMR), BigInt-compatible.
  @Column({ type: 'varchar', nullable: true })
  priceAtomic!: string | null;

  // Set only with priceAtomic.
  @Column({ type: 'enum', enum: Chain, nullable: true })
  chain!: Chain | null;

  @Column({ type: 'uuid', nullable: true })
  categoryId!: string | null;

  // Deleting a category leaves its items uncategorized.
  @ManyToOne(() => Category, (category) => category.items, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'categoryId',
    foreignKeyConstraintName: 'FK_items_categoryId',
  })
  category?: Category | null;

  // Hidden from sale without losing the item.
  @Column({ default: true })
  active!: boolean;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
