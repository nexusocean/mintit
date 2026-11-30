import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconArrowDown,
  IconArrowUp,
  IconArrowsSort,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { Chain } from '@mintit/types';
import { api } from '@/src/lib/api';
import { apiErrorMessage } from '@/src/lib/errors';
import { formatDate, fromAtomic, toAtomic } from '@/src/utils';
import { HEADING, MUTED } from '@/src/lib/theme';
import { useChain } from '@/src/context/ChainContext';
import { useIsAdmin } from '@/src/lib/session';
import { PageLoader } from '@/src/components/PageLoader';
import { CopyIcon } from '@/src/components/CopyIcon';
import {
  categoriesKey,
  formatPrice,
  itemsKey,
  type CategoryRow,
  type ItemRow,
} from '@/src/lib/catalog';

// Decimals per chain asset, for entering a price before the item exists.
const CHAIN_DECIMALS: Record<Chain, number> = { [Chain.Xmr]: 12 };

const USD = 'usd';
const ALL = 'all';
const NONE = 'none';

const cellStyle = { padding: '14px 16px' };
const headStyle = {
  fontSize: 10,
  fontWeight: 600,
  letterSpacing: '0.08em',
  textTransform: 'uppercase' as const,
  color: MUTED,
  fontFamily: HEADING,
  padding: '12px 16px',
  borderBottom: 'none',
};
const tableStyle = {
  background: 'var(--mantine-color-dark-7)',
  border: `1px solid var(--mantine-color-dark-5)`,
  overflow: 'hidden',
};

// ── Sorting ──────────────────────────────────────────────────────────────

type SortField = 'name' | 'category' | 'price' | 'status';
type SortOrder = 'asc' | 'desc';
interface Sort {
  field: SortField;
  order: SortOrder;
}

const DEFAULT_SORT: Sort = { field: 'name', order: 'asc' };
// First click on a column: A→Z for text, priciest first, active first.
const FIRST_ORDER: Record<SortField, SortOrder> = {
  name: 'asc',
  category: 'asc',
  price: 'desc',
  status: 'asc',
};

const byText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

const byAmount = (a: ItemRow, b: ItemRow): number => {
  if (a.priceAtomic !== null && b.priceAtomic !== null) {
    // BigInt: atomic amounts can pass Number's exact range.
    const x = BigInt(a.priceAtomic);
    const y = BigInt(b.priceAtomic);
    return x === y ? 0 : x < y ? -1 : 1;
  }
  return (a.priceFiat ?? 0) - (b.priceFiat ?? 0);
};

// USD first, then each chain. Prices in different units can't be compared
// without a live rate, so they sort within their own unit.
const unitOf = (item: ItemRow) => (item.chain ? `1${item.chain}` : `0${USD}`);

/**
 * Sorted copy of the items. Ties fall back to the name, so the order is
 * stable, and the groups that have no value (uncategorized items, the
 * currency groups for price) keep their place whichever way the column sorts.
 */
function sortItems(items: ItemRow[], { field, order }: Sort): ItemRow[] {
  const dir = order === 'asc' ? 1 : -1;
  const compare = (a: ItemRow, b: ItemRow): number => {
    switch (field) {
      case 'name':
        return dir * byText(a.name, b.name);
      case 'category':
        if (!a.category || !b.category) {
          // Uncategorized always last.
          return Number(!a.category) - Number(!b.category);
        }
        return dir * byText(a.category.name, b.category.name);
      case 'price':
        return byText(unitOf(a), unitOf(b)) || dir * byAmount(a, b);
      case 'status':
        // Ascending puts active items first.
        return dir * (Number(b.active) - Number(a.active));
    }
  };
  return [...items].sort((a, b) => compare(a, b) || byText(a.name, b.name));
}

function SortHeader({
  label,
  field,
  sort,
  onSort,
}: {
  label: string;
  field: SortField;
  sort: Sort;
  onSort: (field: SortField) => void;
}) {
  const active = sort.field === field;
  const SortIcon = !active
    ? IconArrowsSort
    : sort.order === 'asc'
      ? IconArrowUp
      : IconArrowDown;
  return (
    <Table.Th
      style={headStyle}
      aria-sort={
        active ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined
      }
    >
      <UnstyledButton
        onClick={() => onSort(field)}
        style={{
          font: 'inherit',
          letterSpacing: 'inherit',
          textTransform: 'inherit',
          color: active ? 'var(--mantine-color-dark-0)' : MUTED,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        {label}
        <SortIcon size={12} style={{ opacity: active ? 1 : 0.5 }} />
      </UnstyledButton>
    </Table.Th>
  );
}

const SORT_COLUMNS: { label: string; field: SortField }[] = [
  { label: 'Name', field: 'name' },
  { label: 'Category', field: 'category' },
  { label: 'Price', field: 'price' },
  { label: 'Status', field: 'status' },
];

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  // Item counts live on categories, and category names on items.
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: categoriesKey }),
      queryClient.invalidateQueries({ queryKey: itemsKey }),
    ]);
}

// ── Items ────────────────────────────────────────────────────────────────

interface ItemForm {
  name: string;
  description: string;
  categoryId: string;
  // USD, or the chain the price is in.
  currency: string;
  fiat: number | '';
  atomic: string;
  active: boolean;
}

const emptyItemForm: ItemForm = {
  name: '',
  description: '',
  categoryId: NONE,
  currency: USD,
  fiat: '',
  atomic: '',
  active: true,
};

const itemFormOf = (item: ItemRow): ItemForm => ({
  name: item.name,
  description: item.description ?? '',
  categoryId: item.category?.id ?? NONE,
  currency: item.chain ?? USD,
  fiat: item.priceFiat ?? '',
  atomic:
    item.priceAtomic && item.assetDecimals !== null
      ? fromAtomic(item.priceAtomic, item.assetDecimals)
      : '',
  active: item.active,
});

type ItemBody = {
  name: string;
  description: string | null;
  categoryId: string | null;
  active: boolean;
} & ({ priceFiat: number } | { priceAtomic: string; chain: Chain });

/** The request body, or an error message for the form. */
function itemBodyOf(form: ItemForm): ItemBody | string {
  if (!form.name.trim()) return 'Name is required';
  const base = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    categoryId: form.categoryId === NONE ? null : form.categoryId,
    active: form.active,
  };
  if (form.currency === USD) {
    if (form.fiat === '' || form.fiat < 0.01) {
      return 'Price must be at least 0.01 USD';
    }
    return { ...base, priceFiat: form.fiat };
  }
  const chain = form.currency as Chain;
  const decimals = CHAIN_DECIMALS[chain];
  const priceAtomic = toAtomic(form.atomic, decimals);
  if (!priceAtomic) {
    return `Enter a positive ${chain.toUpperCase()} amount with at most ${decimals} decimals`;
  }
  return { ...base, priceAtomic, chain };
}

function ItemModal({
  opened,
  item,
  categories,
  onClose,
}: {
  opened: boolean;
  // Null when creating.
  item: ItemRow | null;
  categories: CategoryRow[];
  onClose: () => void;
}) {
  const invalidate = useInvalidateCatalog();
  const { enabledChains } = useChain();
  const [form, setForm] = useState<ItemForm>(emptyItemForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>();

  // Reset the form each time the modal opens for a different item.
  const key = opened ? (item?.id ?? null) : undefined;
  if (key !== loadedFor) {
    setLoadedFor(key);
    setForm(item ? itemFormOf(item) : emptyItemForm);
    setFormError(null);
  }

  const set = <K extends keyof ItemForm>(k: K, v: ItemForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: (body: ItemBody) =>
      item
        ? api.patch<ItemRow>(`/admin/items/${item.id}`, body)
        : api.post<ItemRow>('/admin/items', body),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  const close = () => {
    save.reset();
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = itemBodyOf(form);
    if (typeof body === 'string') {
      setFormError(body);
      return;
    }
    setFormError(null);
    save.mutate(body);
  };

  // Keep an item's chain selectable even if it has since been disabled.
  const chains = [
    ...new Set([...enabledChains, ...(item?.chain ? [item.chain] : [])]),
  ];
  const currencyOptions = [
    { value: USD, label: 'USD' },
    ...chains.map((c) => ({ value: c, label: c.toUpperCase() })),
  ];
  const categoryOptions = [
    { value: NONE, label: 'Uncategorized' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];
  const error =
    formError ??
    (save.isError ? apiErrorMessage(save.error, 'Could not save item') : null);

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={item ? 'Edit item' : 'New item'}
      centered
    >
      <form onSubmit={submit}>
        <Stack gap="md">
          {error && (
            <Alert color="red" radius="sm" p="sm">
              {error}
            </Alert>
          )}
          <TextInput
            label="Name"
            placeholder="Monero sticker pack"
            maxLength={120}
            value={form.name}
            onChange={(e) => set('name', e.currentTarget.value)}
          />
          <Textarea
            label="Description"
            placeholder="Optional"
            maxLength={500}
            autosize
            minRows={2}
            value={form.description}
            onChange={(e) => set('description', e.currentTarget.value)}
          />
          <Select
            label="Category"
            data={categoryOptions}
            allowDeselect={false}
            value={form.categoryId}
            onChange={(v) => set('categoryId', v ?? NONE)}
          />
          <Group align="flex-start" gap="sm" wrap="nowrap">
            <Select
              label="Currency"
              data={currencyOptions}
              allowDeselect={false}
              value={form.currency}
              onChange={(v) => set('currency', v ?? USD)}
              w={110}
            />
            {form.currency === USD ? (
              <NumberInput
                label="Price"
                description="Converted to crypto at checkout"
                placeholder="19.99"
                min={0.01}
                decimalScale={2}
                value={form.fiat}
                onChange={(v) => set('fiat', v === '' ? '' : Number(v))}
                style={{ flex: 1 }}
              />
            ) : (
              // Text, not a number input: a float would round off atomic units.
              <TextInput
                label="Price"
                description="Fixed amount; the USD value floats"
                placeholder="0.05"
                inputMode="decimal"
                value={form.atomic}
                onChange={(e) => set('atomic', e.currentTarget.value)}
                style={{ flex: 1 }}
              />
            )}
          </Group>
          <Switch
            label="Active"
            description="Inactive items are hidden from sale"
            checked={form.active}
            onChange={(e) => set('active', e.currentTarget.checked)}
          />
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {item ? 'Save' : 'Create item'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function ItemsTable({
  items,
  sort,
  onSort,
  onEdit,
  onDelete,
}: {
  items: ItemRow[];
  sort: Sort;
  onSort: (field: SortField) => void;
  // Omitted for a read-only view.
  onEdit?: (item: ItemRow) => void;
  onDelete?: (item: ItemRow) => void;
}) {
  const editable = !!onEdit && !!onDelete;
  if (items.length === 0) {
    return (
      <Text size="sm" c="dimmed" ta="center" py="xl">
        No items yet
      </Text>
    );
  }
  return (
    <Table.ScrollContainer minWidth={640} type="native">
      <Table highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            {SORT_COLUMNS.map((col) => (
              <SortHeader
                key={col.field}
                {...col}
                sort={sort}
                onSort={onSort}
              />
            ))}
            {editable && <Table.Th style={headStyle} />}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sortItems(items, sort).map((item) => (
            <Table.Tr key={item.id}>
              <Table.Td style={cellStyle}>
                <Group gap={4} wrap="nowrap">
                  <Text size="sm">{item.name}</Text>
                  {/* For API integrations, which create invoices by itemId. */}
                  <CopyIcon value={item.id} label="Copy item ID" size={12} />
                </Group>
                {item.description && (
                  <Text size="xs" c="dimmed" lineClamp={1}>
                    {item.description}
                  </Text>
                )}
              </Table.Td>
              <Table.Td style={cellStyle}>
                <Text size="sm" c={item.category ? undefined : 'dimmed'}>
                  {item.category?.name ?? 'Uncategorized'}
                </Text>
              </Table.Td>
              <Table.Td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>
                <Text size="sm" style={{ fontFamily: HEADING }}>
                  {formatPrice(item)}
                </Text>
              </Table.Td>
              <Table.Td style={cellStyle}>
                <Badge
                  size="sm"
                  variant="light"
                  color={item.active ? 'teal' : 'gray'}
                >
                  {item.active ? 'active' : 'hidden'}
                </Badge>
              </Table.Td>
              {editable && (
                <Table.Td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>
                  <Group gap={8} justify="flex-end" wrap="nowrap">
                    <Tooltip label="Edit">
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        onClick={() => onEdit(item)}
                        aria-label={`Edit ${item.name}`}
                      >
                        <IconPencil size={16} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Delete">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        onClick={() => onDelete(item)}
                        aria-label={`Delete ${item.name}`}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

// ── Categories ───────────────────────────────────────────────────────────

function CategoryModal({
  opened,
  category,
  onClose,
}: {
  opened: boolean;
  // Null when creating.
  category: CategoryRow | null;
  onClose: () => void;
}) {
  const invalidate = useInvalidateCatalog();
  const [name, setName] = useState('');
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>();

  const key = opened ? (category?.id ?? null) : undefined;
  if (key !== loadedFor) {
    setLoadedFor(key);
    setName(category?.name ?? '');
  }

  const save = useMutation({
    mutationFn: (value: string) =>
      category
        ? api.patch(`/admin/categories/${category.id}`, { name: value })
        : api.post('/admin/categories', { name: value }),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  const close = () => {
    save.reset();
    onClose();
  };

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={category ? 'Rename category' : 'New category'}
      centered
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save.mutate(name.trim());
        }}
      >
        <Stack gap="md">
          {save.isError && (
            <Alert color="red" radius="sm" p="sm">
              {apiErrorMessage(save.error, 'Could not save category')}
            </Alert>
          )}
          <TextInput
            label="Name"
            placeholder="Stickers"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={!name.trim()}
            >
              {category ? 'Save' : 'Create category'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function CategoriesTable({
  categories,
  onEdit,
  onDelete,
}: {
  categories: CategoryRow[];
  // Omitted for a read-only view.
  onEdit?: (category: CategoryRow) => void;
  onDelete?: (category: CategoryRow) => void;
}) {
  const editable = !!onEdit && !!onDelete;
  if (categories.length === 0) {
    return (
      <Text size="sm" c="dimmed" ta="center" py="xl">
        No categories yet
      </Text>
    );
  }
  return (
    <Table.ScrollContainer minWidth={480} type="native">
      <Table highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            {['Name', 'Items', 'Added', ...(editable ? [''] : [])].map(
              (h, i) => (
                <Table.Th key={i} style={headStyle}>
                  {h}
                </Table.Th>
              ),
            )}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {categories.map((category) => (
            <Table.Tr key={category.id}>
              <Table.Td style={cellStyle}>
                <Text size="sm">{category.name}</Text>
              </Table.Td>
              <Table.Td style={cellStyle}>
                <Text size="sm">{category.itemCount}</Text>
              </Table.Td>
              <Table.Td style={cellStyle}>
                <Text
                  style={{ fontSize: 12, color: MUTED, fontFamily: HEADING }}
                >
                  {formatDate(category.createdAt)}
                </Text>
              </Table.Td>
              {editable && (
                <Table.Td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>
                  <Group gap={8} justify="flex-end" wrap="nowrap">
                    <Tooltip label="Rename">
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        onClick={() => onEdit(category)}
                        aria-label={`Rename ${category.name}`}
                      >
                        <IconPencil size={16} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Delete">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        onClick={() => onDelete(category)}
                        aria-label={`Delete ${category.name}`}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

// ── Delete confirmation ──────────────────────────────────────────────────

type Deleting =
  { kind: 'item'; row: ItemRow } | { kind: 'category'; row: CategoryRow };

function DeleteModal({
  deleting,
  onClose,
}: {
  deleting: Deleting | null;
  onClose: () => void;
}) {
  const invalidate = useInvalidateCatalog();
  const remove = useMutation({
    mutationFn: (d: Deleting) =>
      api.delete(
        d.kind === 'item'
          ? `/admin/items/${d.row.id}`
          : `/admin/categories/${d.row.id}`,
      ),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  const close = () => {
    remove.reset();
    onClose();
  };

  const kind = deleting?.kind === 'category' ? 'category' : 'item';

  return (
    <Modal
      opened={!!deleting}
      onClose={close}
      title={`Delete ${kind}`}
      centered
    >
      {deleting && (
        <Stack gap="md">
          {remove.isError && (
            <Alert color="red" radius="sm" p="sm">
              {apiErrorMessage(remove.error, `Could not delete ${kind}`)}
            </Alert>
          )}
          <Text size="sm">
            Delete <b>{deleting.row.name}</b>?{' '}
            {deleting.kind === 'category'
              ? deleting.row.itemCount > 0
                ? `Its ${deleting.row.itemCount} item${deleting.row.itemCount === 1 ? '' : 's'} will be kept as uncategorized.`
                : 'It has no items.'
              : "This can't be undone. To stop selling it but keep it, mark it inactive instead."}
          </Text>
          <Group justify="flex-end">
            <Button variant="outline" color="green" onClick={close}>
              Keep {kind}
            </Button>
            <Button
              variant="filled"
              color="red"
              loading={remove.isPending}
              onClick={() => remove.mutate(deleting)}
            >
              Delete
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────

export default function Catalog() {
  // Managers see the catalog read-only; the API refuses their changes too.
  const isAdmin = useIsAdmin();
  const [tab, setTab] = useState<string>('items');
  const [filter, setFilter] = useState<string>(ALL);
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [itemModal, setItemModal] = useState<{ item: ItemRow | null } | null>(
    null,
  );
  const [categoryModal, setCategoryModal] = useState<{
    category: CategoryRow | null;
  } | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);

  const categories = useQuery({
    queryKey: categoriesKey,
    queryFn: () =>
      api.get<CategoryRow[]>('/admin/categories').then((r) => r.data),
  });
  const items = useQuery({
    queryKey: [...itemsKey, filter],
    queryFn: () =>
      api
        .get<ItemRow[]>('/admin/items', {
          params: filter === ALL ? {} : { categoryId: filter },
        })
        .then((r) => r.data),
  });

  if (categories.isLoading) return <PageLoader />;

  const categoryList = categories.data ?? [];
  // Fall back to all items if the filtered category was deleted.
  const activeFilter =
    filter === ALL ||
    filter === NONE ||
    categoryList.some((c) => c.id === filter)
      ? filter
      : ALL;
  if (activeFilter !== filter) setFilter(activeFilter);

  const handleSort = (field: SortField) =>
    setSort((prev) =>
      prev.field === field
        ? { field, order: prev.order === 'asc' ? 'desc' : 'asc' }
        : { field, order: FIRST_ORDER[field] },
    );

  const filterOptions = [
    { value: ALL, label: 'All categories' },
    { value: NONE, label: 'Uncategorized' },
    ...categoryList.map((c) => ({ value: c.id, label: c.name })),
  ];
  const loadError = categories.error ?? items.error;

  return (
    <Stack gap="xl">
      <ItemModal
        opened={!!itemModal}
        item={itemModal?.item ?? null}
        categories={categoryList}
        onClose={() => setItemModal(null)}
      />
      <CategoryModal
        opened={!!categoryModal}
        category={categoryModal?.category ?? null}
        onClose={() => setCategoryModal(null)}
      />
      <DeleteModal deleting={deleting} onClose={() => setDeleting(null)} />

      <Group justify="space-between" align="center">
        <Title
          order={2}
          style={{ fontFamily: HEADING, letterSpacing: '-0.02em' }}
        >
          Catalog
        </Title>
        {isAdmin && (
          <Button
            leftSection={<IconPlus size={16} />}
            size="xs"
            onClick={() =>
              tab === 'items'
                ? setItemModal({ item: null })
                : setCategoryModal({ category: null })
            }
          >
            {tab === 'items' ? 'New item' : 'New category'}
          </Button>
        )}
      </Group>

      <Text size="sm" c="dimmed">
        Price an item in USD to charge a fixed fiat amount, or in XMR to charge
        a fixed amount of coin, the same choice as when creating an invoice.
        {!isAdmin && ' Only admins can change the catalog.'}
      </Text>

      {loadError && (
        <Alert color="red" radius="sm" p="sm">
          {apiErrorMessage(loadError, 'Could not load the catalog')}
        </Alert>
      )}

      <Tabs value={tab} onChange={(v) => setTab(v ?? 'items')}>
        <Tabs.List mb="md">
          <Tabs.Tab value="items">Items</Tabs.Tab>
          <Tabs.Tab value="categories">
            Categories ({categoryList.length})
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="items">
          <Stack gap="md">
            <Select
              data={filterOptions}
              value={activeFilter}
              allowDeselect={false}
              onChange={(v) => setFilter(v ?? ALL)}
              size="xs"
              w={220}
              aria-label="Filter by category"
            />
            <Paper radius="sm" style={tableStyle}>
              {items.isLoading ? (
                <PageLoader />
              ) : (
                <ItemsTable
                  items={items.data ?? []}
                  sort={sort}
                  onSort={handleSort}
                  {...(isAdmin && {
                    onEdit: (item: ItemRow) => setItemModal({ item }),
                    onDelete: (row: ItemRow) =>
                      setDeleting({ kind: 'item', row }),
                  })}
                />
              )}
            </Paper>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="categories">
          <Paper radius="sm" style={tableStyle}>
            <CategoriesTable
              categories={categoryList}
              {...(isAdmin && {
                onEdit: (category: CategoryRow) =>
                  setCategoryModal({ category }),
                onDelete: (row: CategoryRow) =>
                  setDeleting({ kind: 'category', row }),
              })}
            />
          </Paper>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
