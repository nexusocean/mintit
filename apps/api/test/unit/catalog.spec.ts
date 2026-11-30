import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Chain, UserScope } from '@mintit/types';
import { CatalogService } from '../../src/catalog/catalog.service';
import { CatalogController } from '../../src/catalog/catalog.controller';
import { ROLES_KEY } from '../../src/auth/roles.decorator';
import {
  CreateItemDto,
  ItemListQueryDto,
  SaveCategoryDto,
  UpdateItemDto,
} from '../../src/catalog/dto/catalog.dto';

jest.mock('../../src/chains/chains.service', () => ({
  ChainsService: class {},
}));

const CAT_ID = '00000000-0000-4000-8000-0000000000c1';
const ITEM_ID = '00000000-0000-4000-8000-0000000000a1';

function errorsFor<T extends object>(
  cls: new () => T,
  body: Record<string, unknown>,
): string[] {
  const dto = plainToInstance(cls, body);
  return validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })
    .map((e) => e.property)
    .sort();
}

describe('catalog DTOs', () => {
  it('accepts a USD-priced item', () => {
    expect(errorsFor(CreateItemDto, { name: 'Pack', priceFiat: 4.99 })).toEqual(
      [],
    );
  });

  it('accepts an XMR-priced item with its chain', () => {
    expect(
      errorsFor(CreateItemDto, {
        name: 'Pack',
        priceAtomic: '1500000000000',
        chain: Chain.Xmr,
      }),
    ).toEqual([]);
  });

  it('needs exactly one price', () => {
    expect(errorsFor(CreateItemDto, { name: 'Pack' })).toEqual(['priceFiat']);
    expect(
      errorsFor(CreateItemDto, {
        name: 'Pack',
        priceFiat: 1,
        priceAtomic: '1',
        chain: Chain.Xmr,
      }),
    ).toEqual(['priceFiat']);
  });

  it('needs chain with priceAtomic, and only then', () => {
    expect(
      errorsFor(CreateItemDto, { name: 'Pack', priceAtomic: '1' }),
    ).toEqual(['chain']);
    expect(
      errorsFor(CreateItemDto, { name: 'Pack', priceFiat: 1, chain: 'btc' }),
    ).toEqual(['chain']);
  });

  it('rejects bad prices', () => {
    for (const priceFiat of [0, -1, 1.234, 1_000_001, '5']) {
      expect(errorsFor(CreateItemDto, { name: 'Pack', priceFiat })).toEqual([
        'priceFiat',
      ]);
    }
    for (const priceAtomic of ['0', '01', '1.5', '-1', 5, '1'.repeat(31)]) {
      expect(
        errorsFor(CreateItemDto, { name: 'Pack', priceAtomic, chain: 'xmr' }),
      ).toContain('priceAtomic');
    }
  });

  it('trims names and rejects blank ones', () => {
    const dto = plainToInstance(SaveCategoryDto, { name: '  Stickers ' });
    expect(dto.name).toBe('Stickers');
    expect(errorsFor(SaveCategoryDto, { name: '   ' })).toEqual(['name']);
    expect(errorsFor(SaveCategoryDto, { name: 'x'.repeat(81) })).toEqual([
      'name',
    ]);
  });

  it('allows an empty item update and null clears', () => {
    expect(errorsFor(UpdateItemDto, {})).toEqual([]);
    expect(
      errorsFor(UpdateItemDto, { categoryId: null, description: null }),
    ).toEqual([]);
  });

  it('filters items by category ID or "none"', () => {
    expect(errorsFor(ItemListQueryDto, { categoryId: 'none' })).toEqual([]);
    expect(errorsFor(ItemListQueryDto, { categoryId: CAT_ID })).toEqual([]);
    expect(errorsFor(ItemListQueryDto, { categoryId: 'nope' })).toEqual([
      'categoryId',
    ]);
  });
});

describe('CatalogController roles', () => {
  // The guard reads the route's roles, falling back to the class's.
  const rolesOf = (method: keyof CatalogController) =>
    (Reflect.getMetadata(ROLES_KEY, CatalogController.prototype[method]) ??
      Reflect.getMetadata(ROLES_KEY, CatalogController)) as UserScope[];

  it.each(['listCategories', 'listItems', 'getItem'] as const)(
    '%s is open to managers',
    (method) => {
      expect(rolesOf(method)).toEqual([UserScope.ADMIN, UserScope.MANAGER]);
    },
  );

  it.each([
    'createCategory',
    'renameCategory',
    'deleteCategory',
    'createItem',
    'updateItem',
    'deleteItem',
  ] as const)('%s is admin-only', (method) => {
    expect(rolesOf(method)).toEqual([UserScope.ADMIN]);
  });
});

function setup() {
  const categoryRepo = {
    find: jest.fn(async () => [] as unknown[]),
    findOne: jest.fn(async () => null),
    exists: jest.fn(async () => false),
    create: jest.fn((d: object) => d),
    save: jest.fn(async (d: object) => ({
      id: CAT_ID,
      createdAt: new Date(0),
      ...d,
    })),
    update: jest.fn(async () => ({ affected: 1 })),
    delete: jest.fn(async () => ({ affected: 1 })),
  };
  const counts: { categoryId: string; count: number }[] = [];
  const itemRepo = {
    find: jest.fn(async () => [] as unknown[]),
    findOne: jest.fn(async () => null),
    count: jest.fn(async () => 0),
    create: jest.fn((d: object) => d),
    save: jest.fn(async (d: object) => ({ id: ITEM_ID, ...d })),
    update: jest.fn(async () => ({ affected: 1 })),
    delete: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: () => {
      const qb = {
        select: () => qb,
        addSelect: () => qb,
        where: () => qb,
        groupBy: () => qb,
        getRawMany: async () => counts,
      };
      return qb;
    },
  };
  const service = new CatalogService(categoryRepo as never, itemRepo as never);
  return { service, categoryRepo, itemRepo, counts };
}

const storedItem = (over: Record<string, unknown> = {}) => ({
  id: ITEM_ID,
  name: 'Pack',
  description: null,
  priceFiat: 4.99,
  priceAtomic: null,
  chain: null,
  categoryId: null,
  category: null,
  active: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...over,
});

describe('CatalogService categories', () => {
  it('lists categories with item counts', async () => {
    const { service, categoryRepo, counts } = setup();
    categoryRepo.find.mockResolvedValue([
      { id: CAT_ID, name: 'A', createdAt: new Date(0) },
      { id: 'other', name: 'B', createdAt: new Date(0) },
    ]);
    counts.push({ categoryId: CAT_ID, count: 3 });
    const list = await service.listCategories();
    expect(list.map((c) => [c.name, c.itemCount])).toEqual([
      ['A', 3],
      ['B', 0],
    ]);
  });

  it('refuses a name that differs only in case', async () => {
    const { service, categoryRepo } = setup();
    categoryRepo.exists.mockResolvedValue(true);
    await expect(service.createCategory('stickers')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(categoryRepo.save).not.toHaveBeenCalled();
  });

  it('turns a unique-index race into a conflict', async () => {
    const { service, categoryRepo } = setup();
    categoryRepo.save.mockRejectedValue(
      Object.assign(new Error('dup'), { code: '23505' }),
    );
    await expect(service.createCategory('A')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('404s renaming or deleting a missing category', async () => {
    const { service, categoryRepo } = setup();
    await expect(service.renameCategory(CAT_ID, 'A')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    categoryRepo.delete.mockResolvedValue({ affected: 0 });
    await expect(service.deleteCategory(CAT_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('CatalogService items', () => {
  it('creates a USD-priced item', async () => {
    const { service, itemRepo } = setup();
    itemRepo.findOne.mockResolvedValue(storedItem());
    const item = await service.createItem({ name: 'Pack', priceFiat: 4.99 });
    expect(itemRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        priceFiat: 4.99,
        priceAtomic: null,
        chain: null,
        active: true,
        categoryId: null,
      }),
    );
    expect(item).toMatchObject({
      priceFiat: 4.99,
      fiatCurrency: 'USD',
      priceAtomic: null,
      assetDecimals: null,
    });
  });

  it('creates an XMR-priced item and reports its decimals', async () => {
    const { service, itemRepo } = setup();
    itemRepo.findOne.mockResolvedValue(
      storedItem({ priceFiat: null, priceAtomic: '15', chain: Chain.Xmr }),
    );
    const item = await service.createItem({
      name: 'Pack',
      priceAtomic: '15',
      chain: Chain.Xmr,
    });
    expect(itemRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        priceFiat: null,
        priceAtomic: '15',
        chain: Chain.Xmr,
      }),
    );
    expect(item).toMatchObject({ chain: Chain.Xmr, assetDecimals: 12 });
  });

  it('rejects an unknown category', async () => {
    const { service, itemRepo } = setup();
    await expect(
      service.createItem({ name: 'Pack', priceFiat: 1, categoryId: CAT_ID }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(itemRepo.save).not.toHaveBeenCalled();
  });

  it('switches an item from USD to XMR, clearing the USD price', async () => {
    const { service, itemRepo } = setup();
    itemRepo.findOne.mockResolvedValue(storedItem());
    await service.updateItem(ITEM_ID, { priceAtomic: '7', chain: Chain.Xmr });
    expect(itemRepo.update).toHaveBeenCalledWith(
      { id: ITEM_ID },
      { priceFiat: null, priceAtomic: '7', chain: Chain.Xmr },
    );
  });

  it('leaves the price alone when an update sets none', async () => {
    const { service, itemRepo } = setup();
    itemRepo.findOne.mockResolvedValue(storedItem());
    await service.updateItem(ITEM_ID, { active: false, categoryId: null });
    expect(itemRepo.update).toHaveBeenCalledWith(
      { id: ITEM_ID },
      { active: false, categoryId: null },
    );
  });

  it('rejects an update with both prices or a stray chain', async () => {
    const { service } = setup();
    await expect(
      service.updateItem(ITEM_ID, {
        priceFiat: 1,
        priceAtomic: '1',
        chain: Chain.Xmr,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.updateItem(ITEM_ID, { chain: Chain.Xmr }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('404s a missing item', async () => {
    const { service, itemRepo } = setup();
    await expect(service.getItem(ITEM_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.updateItem(ITEM_ID, { name: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    itemRepo.delete.mockResolvedValue({ affected: 0 });
    await expect(service.deleteItem(ITEM_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
