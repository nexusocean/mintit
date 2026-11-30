import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { Category } from './schemas/category.entity';
import { Item } from './schemas/item.entity';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Category, Item])],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
