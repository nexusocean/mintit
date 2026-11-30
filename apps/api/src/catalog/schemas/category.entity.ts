import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { Item } from './item.entity';

@Entity({ name: 'categories' })
// Names match the migration that created them (Catalog).
@Unique('UQ_categories_name', ['name'])
export class Category {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_categories_id',
  })
  id!: string;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @OneToMany('Item', (item: Item) => item.category)
  items?: Item[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
