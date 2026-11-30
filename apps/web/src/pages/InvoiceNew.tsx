import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import { api } from '@/src/lib/api';
import { Chain, type InvoiceDto } from '@mintit/types';
import { useChain } from '@/src/context/ChainContext';
import { CARD_BORDER, HEADING, MUTED } from '@/src/lib/theme';
import { apiErrorMessage } from '@/src/lib/errors';
import { formatPrice, itemsKey, type ItemRow } from '@/src/lib/catalog';

interface CreateInvoiceForm {
  chain: Chain | null;
  // Prices the invoice from a catalog item instead of fiatAmount.
  itemId: string | null;
  fiatAmount: number | '';
  expiresInSeconds: number | '';
  confirmationsRequired: number | '';
  memo: string;
}

const EMPTY_FORM: CreateInvoiceForm = {
  chain: null,
  itemId: null,
  fiatAmount: '',
  expiresInSeconds: '',
  confirmationsRequired: '',
  memo: '',
};

interface InvoiceDefaults {
  invoiceDefaultExpirySec: number;
  confirmationDepth: number;
}

// Not /admin/settings: that's admin-only, and managers create invoices too.
function fetchInvoiceDefaults(chain: Chain): Promise<InvoiceDefaults> {
  return api
    .get('/admin/invoices/defaults', { params: { chain } })
    .then((r) => r.data);
}

// Same key as the Catalog page's unfiltered list, so they share a cache.
const allItemsKey = [...itemsKey, 'all'];

/**
 * Items that can be sold on this chain, grouped by category for the picker:
 * active, and priced in USD or in this chain's coin.
 */
function itemOptions(items: ItemRow[], chain: Chain | null) {
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const item of items) {
    if (!item.active || (item.chain && item.chain !== chain)) continue;
    const group = item.category?.name ?? 'Uncategorized';
    const list = groups.get(group) ?? [];
    list.push({ value: item.id, label: `${item.name} · ${formatPrice(item)}` });
    groups.set(group, list);
  }
  return [...groups]
    .sort(([a], [b]) =>
      a === 'Uncategorized'
        ? 1
        : b === 'Uncategorized'
          ? -1
          : a.localeCompare(b),
    )
    .map(([group, options]) => ({ group, items: options }));
}

function validate(form: CreateInvoiceForm): string | null {
  if (!form.chain) return 'Select a chain';
  if (form.itemId) return null;
  if (form.fiatAmount === '' || form.fiatAmount <= 0)
    return 'Enter an amount greater than 0';
  return null;
}

export default function InvoiceNew() {
  const navigate = useNavigate();
  const { enabledChains, multiChain } = useChain();
  const chainOptions = enabledChains.map((c) => ({
    value: c,
    label: c.toUpperCase(),
  }));
  // With a single chain there's nothing to pick, so preselect it (which also
  // loads its defaults right away). DashboardLayout only renders pages once
  // the chain list has loaded, so enabledChains is final here.
  const [form, setForm] = useState<CreateInvoiceForm>(() => ({
    ...EMPTY_FORM,
    chain: multiChain ? null : (enabledChains[0] ?? null),
  }));
  const [formError, setFormError] = useState<string | null>(null);

  function set<K extends keyof CreateInvoiceForm>(
    key: K,
    value: CreateInvoiceForm[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const { data: items = [] } = useQuery({
    queryKey: allItemsKey,
    queryFn: () => api.get<ItemRow[]>('/admin/items').then((r) => r.data),
  });
  const item = items.find((i) => i.id === form.itemId) ?? null;

  function selectItem(id: string | null) {
    const picked = items.find((i) => i.id === id) ?? null;
    setForm((f) => ({
      ...f,
      itemId: picked?.id ?? null,
      // An item priced in coin decides the chain.
      chain: picked?.chain ?? f.chain,
      // Start the memo from the item's name; the payer sees the memo, not
      // the item. Left alone if something's already typed.
      memo: picked && !f.memo.trim() ? picked.name : f.memo,
    }));
  }

  function selectChain(chain: Chain | null) {
    setForm((f) => ({
      ...f,
      chain,
      // Drop an item that's priced in another chain's coin.
      itemId: item?.chain && item.chain !== chain ? null : f.itemId,
    }));
  }

  const { data: chainSettings } = useQuery({
    queryKey: ['invoice-defaults', form.chain],
    queryFn: () => fetchInvoiceDefaults(form.chain!),
    enabled: !!form.chain,
  });

  useEffect(() => {
    if (!chainSettings) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm((f) => ({
      ...f,
      expiresInSeconds: chainSettings.invoiceDefaultExpirySec,
      confirmationsRequired: chainSettings.confirmationDepth,
    }));
  }, [chainSettings]);

  const mutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/admin/invoices', {
        chain: form.chain,
        ...(form.itemId
          ? { itemId: form.itemId }
          : {
              fiatAmount: form.fiatAmount === '' ? undefined : form.fiatAmount,
            }),
        expiresInSeconds:
          form.expiresInSeconds === '' ? undefined : form.expiresInSeconds,
        confirmationsRequired:
          form.confirmationsRequired === ''
            ? undefined
            : form.confirmationsRequired,
        memo: form.memo.trim() || undefined,
      });
      return data as InvoiceDto;
    },
    onSuccess: (invoice) => {
      navigate(`/invoices/${invoice.publicId}`);
    },
  });

  function handleSubmit() {
    const error = validate(form);
    setFormError(error);
    if (error) return;
    mutation.mutate();
  }

  return (
    <Stack gap="xl">
      <Anchor
        component={Link}
        to="/invoices"
        style={{
          color: MUTED,
          fontSize: 12,
          fontFamily: HEADING,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          width: 'fit-content',
        }}
      >
        <IconArrowLeft size={14} />
        Back to invoices
      </Anchor>

      <Title
        order={2}
        style={{ fontFamily: HEADING, letterSpacing: '-0.02em' }}
      >
        New Invoice
      </Title>

      <Paper
        radius="sm"
        p="md"
        maw={520}
        style={{
          background: 'var(--mantine-color-dark-7)',
          border: `1px solid ${CARD_BORDER}`,
        }}
      >
        <Stack gap="sm">
          {(mutation.isError || formError) && (
            <Alert color="red" radius="sm" p="sm">
              {formError ??
                apiErrorMessage(mutation.error, 'Failed to create invoice')}
            </Alert>
          )}

          {multiChain && (
            <Select
              label="Chain"
              placeholder="Select a chain"
              data={chainOptions}
              value={form.chain}
              onChange={(v) => selectChain((v as Chain) ?? null)}
            />
          )}

          <Select
            label="Item"
            description="Optional; prices the invoice from the catalog"
            placeholder={
              items.length ? 'None, enter an amount' : 'No items in the catalog'
            }
            data={itemOptions(items, form.chain)}
            value={form.itemId}
            onChange={selectItem}
            searchable
            clearable
            nothingFoundMessage="No matching items"
            disabled={items.length === 0}
          />

          {item ? (
            <TextInput
              label="Amount"
              description={
                item.chain
                  ? 'From the item; the fiat value is set at the current rate'
                  : 'From the item; converted at the current rate'
              }
              value={formatPrice(item)}
              readOnly
              disabled
            />
          ) : (
            <NumberInput
              label="Amount"
              description="Fiat value"
              placeholder="19.99"
              min={0.01}
              decimalScale={2}
              value={form.fiatAmount}
              onChange={(v) => set('fiatAmount', v === '' ? '' : Number(v))}
            />
          )}

          <NumberInput
            label="Expiry (minutes)"
            description={
              form.chain
                ? 'Defaults to the chain setting; edit to override'
                : 'Select a chain to load the default'
            }
            min={1}
            value={
              form.expiresInSeconds === '' ? '' : form.expiresInSeconds / 60
            }
            onChange={(v) =>
              set(
                'expiresInSeconds',
                v === '' ? '' : Math.round(Number(v) * 60),
              )
            }
          />

          <NumberInput
            label="Confirmations"
            description={
              form.chain
                ? 'Defaults to the chain setting; edit to override'
                : 'Select a chain to load the default'
            }
            min={1}
            value={form.confirmationsRequired}
            onChange={(v) =>
              set('confirmationsRequired', v === '' ? '' : Number(v))
            }
          />

          <Textarea
            label="Memo"
            description="Optional"
            placeholder="Invoice for consulting services"
            maxLength={280}
            autosize
            minRows={2}
            value={form.memo}
            onChange={(e) => set('memo', e.currentTarget.value)}
          />

          <Group justify="flex-end" mt="sm">
            <Button
              component={Link}
              to="/invoices"
              variant="subtle"
              color="gray"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              loading={mutation.isPending}
              color="brand"
              style={{ fontFamily: HEADING }}
            >
              Create
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  );
}
