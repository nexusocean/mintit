import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Chain } from '@mintit/types';
import { FindOptionsWhere, ILike, IsNull, Not, Repository } from 'typeorm';
import { CHAIN_CONFIG } from '../invoices/invoices.service';
import { Category } from './schemas/category.entity';
import { Item } from './schemas/item.entity';
import {
  CategoryResponseDto,
  CreateItemDto,
  ItemListQueryDto,
  ItemResponseDto,
  UpdateItemDto,
} from './dto/catalog.dto';

export const CATALOG_FIAT_CURRENCY = 'USD';

const toItemResponse = (item: Item): ItemResponseDto => ({
  id: item.id,
  name: item.name,
  description: item.description,
  priceFiat: item.priceFiat,
  fiatCurrency: CATALOG_FIAT_CURRENCY,
  priceAtomic: item.priceAtomic,
  chain: item.chain,
  assetDecimals: item.chain ? CHAIN_CONFIG[item.chain].decimals : null,
  category: item.category
    ? { id: item.category.id, name: item.category.name }
    : null,
  active: item.active,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

// Escapes LIKE wildcards so a name is matched literally.
const literal = (s: string) => s.replace(/[\\%_]/g, '\\$&');

type Price = Pick<Item, 'priceFiat' | 'priceAtomic' | 'chain'>;

/**
 * The price a create or update sets, or undefined when it sets none. The DTOs
 * check each field; this checks they fit together.
 */
function priceOf(dto: {
  priceFiat?: number;
  priceAtomic?: string;
  chain?: Chain;
}): Price | undefined {
  const fiat = dto.priceFiat !== undefined;
  const atomic = dto.priceAtomic !== undefined;
  if (fiat && atomic) {
    throw new BadRequestException(
      'Exactly one of [priceFiat, priceAtomic] must be provided',
    );
  }
  if (atomic !== (dto.chain !== undefined)) {
    throw new BadRequestException(
      atomic
        ? 'chain is required with priceAtomic'
        : 'chain is only allowed with priceAtomic',
    );
  }
  if (fiat)
    return { priceFiat: dto.priceFiat!, priceAtomic: null, chain: null };
  if (atomic) {
    return {
      priceFiat: null,
      priceAtomic: dto.priceAtomic!,
      chain: dto.chain!,
    };
  }
  return undefined;
}

const isUniqueViolation = (err: unknown) =>
  (err as { code?: string } | null)?.code === '23505';

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Item) private readonly itemRepo: Repository<Item>,
  ) {}

  // ── Categories ─────────────────────────────────────────────────────────

  async listCategories(): Promise<CategoryResponseDto[]> {
    const [categories, counts] = await Promise.all([
      this.categoryRepo.find({ order: { name: 'ASC' } }),
      this.itemRepo
        .createQueryBuilder('item')
        .select('item.categoryId', 'categoryId')
        .addSelect('COUNT(*)::int', 'count')
        .where('item.categoryId IS NOT NULL')
        .groupBy('item.categoryId')
        .getRawMany<{ categoryId: string; count: number }>(),
    ]);
    const byId = new Map(counts.map((c) => [c.categoryId, Number(c.count)]));
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      itemCount: byId.get(c.id) ?? 0,
      createdAt: c.createdAt,
    }));
  }

  async createCategory(name: string): Promise<CategoryResponseDto> {
    await this.assertCategoryNameFree(name);
    try {
      const saved = await this.categoryRepo.save(
        this.categoryRepo.create({ name }),
      );
      return {
        id: saved.id,
        name: saved.name,
        itemCount: 0,
        createdAt: saved.createdAt,
      };
    } catch (err) {
      if (isUniqueViolation(err)) throw this.nameTaken();
      throw err;
    }
  }

  async renameCategory(id: string, name: string): Promise<CategoryResponseDto> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    await this.assertCategoryNameFree(name, id);
    try {
      await this.categoryRepo.update({ id }, { name });
    } catch (err) {
      if (isUniqueViolation(err)) throw this.nameTaken();
      throw err;
    }
    const itemCount = await this.itemRepo.count({ where: { categoryId: id } });
    return { id, name, itemCount, createdAt: category.createdAt };
  }

  /** Its items stay, uncategorized (ON DELETE SET NULL). */
  async deleteCategory(id: string): Promise<void> {
    const { affected } = await this.categoryRepo.delete({ id });
    if (!affected) throw new NotFoundException('Category not found');
  }

  // Case-insensitive, so "Stickers" and "stickers" can't both exist. The
  // unique constraint only catches exact duplicates.
  private async assertCategoryNameFree(name: string, exceptId?: string) {
    const where: FindOptionsWhere<Category> = { name: ILike(literal(name)) };
    if (exceptId) where.id = Not(exceptId);
    if (await this.categoryRepo.exists({ where })) throw this.nameTaken();
  }

  private nameTaken() {
    return new ConflictException('A category with this name already exists');
  }

  // ── Items ──────────────────────────────────────────────────────────────

  async listItems(query: ItemListQueryDto): Promise<ItemResponseDto[]> {
    const where: FindOptionsWhere<Item> = {};
    if (query.categoryId === 'none') where.categoryId = IsNull();
    else if (query.categoryId) where.categoryId = query.categoryId;

    const items = await this.itemRepo.find({
      where,
      relations: { category: true },
      order: { name: 'ASC' },
    });
    return items.map(toItemResponse);
  }

  async getItem(id: string): Promise<ItemResponseDto> {
    return toItemResponse(await this.findItem(id));
  }

  async createItem(dto: CreateItemDto): Promise<ItemResponseDto> {
    const price = priceOf(dto);
    if (!price) {
      throw new BadRequestException(
        'Exactly one of [priceFiat, priceAtomic] must be provided',
      );
    }
    const categoryId = dto.categoryId ?? null;
    await this.assertCategoryExists(categoryId);
    const saved = await this.itemRepo.save(
      this.itemRepo.create({
        name: dto.name,
        description: dto.description || null,
        ...price,
        categoryId,
        active: dto.active ?? true,
      }),
    );
    return this.getItem(saved.id);
  }

  async updateItem(id: string, dto: UpdateItemDto): Promise<ItemResponseDto> {
    const price = priceOf(dto);
    await this.findItem(id);
    if (dto.categoryId !== undefined) {
      await this.assertCategoryExists(dto.categoryId);
    }

    const changes: Partial<Item> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.description !== undefined) {
      changes.description = dto.description || null;
    }
    if (price) Object.assign(changes, price);
    if (dto.categoryId !== undefined) changes.categoryId = dto.categoryId;
    if (dto.active !== undefined) changes.active = dto.active;

    if (Object.keys(changes).length > 0) {
      await this.itemRepo.update({ id }, changes);
    }
    return this.getItem(id);
  }

  async deleteItem(id: string): Promise<void> {
    const { affected } = await this.itemRepo.delete({ id });
    if (!affected) throw new NotFoundException('Item not found');
  }

  private async findItem(id: string): Promise<Item> {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: { category: true },
    });
    if (!item) throw new NotFoundException('Item not found');
    return item;
  }

  private async assertCategoryExists(categoryId: string | null) {
    if (categoryId === null) return;
    if (!(await this.categoryRepo.exists({ where: { id: categoryId } }))) {
      throw new BadRequestException('Category not found');
    }
  }
}
