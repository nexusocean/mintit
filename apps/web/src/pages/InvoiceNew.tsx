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
import {
  Chain,
  Currency,
  CURRENCY_SYMBOLS,
  type InvoiceDto,
} from '@mintit/types';
import { useChain } from '@/src/context/ChainContext';
import { CARD_BORDER, HEADING, MUTED } from '@/src/lib/theme';
import { apiErrorMessage } from '@/src/lib/errors';
import { toAtomic } from '@/src/utils';

// The amount is in a fiat currency, or in the selected chain's coin.
type Unit = 'fiat' | 'coin';

interface CreateInvoiceForm {
  chain: Chain | null;
  unit: Unit;
  // Null until picked: the global setting applies.
  fiatCurrency: Currency | null;
  fiatAmount: number | '';
  // Coin amount as typed ("0.05"); text so no precision is lost.
  coinAmount: string;
  expiresInSeconds: number | '';
  confirmationsRequired: number | '';
  memo: string;
}

const EMPTY_FORM: CreateInvoiceForm = {
  chain: null,
  unit: 'fiat',
  fiatCurrency: null,
  fiatAmount: '',
  coinAmount: '',
  expiresInSeconds: '',
  confirmationsRequired: '',
  memo: '',
};

interface InvoiceDefaults {
  invoiceDefaultExpirySec: number;
  confirmationDepth: number;
  fiatCurrency: Currency;
}

// Not /admin/settings: that's admin-only, and managers create invoices too.
function fetchInvoiceDefaults(chain: Chain): Promise<InvoiceDefaults> {
  return api
    .get('/admin/invoices/defaults', { params: { chain } })
    .then((r) => r.data);
}

// Decimals per chain asset, to turn a coin amount into atomic units.
const CHAIN_DECIMALS: Record<Chain, number> = { [Chain.Xmr]: 12 };

/** The coin amount in atomic units, or null if it's invalid. */
function atomicAmount(form: CreateInvoiceForm): string | null {
  return form.chain
    ? toAtomic(form.coinAmount, CHAIN_DECIMALS[form.chain])
    : null;
}

function validate(form: CreateInvoiceForm): string | null {
  if (!form.chain) return 'Select a chain';
  if (form.unit === 'coin') {
    return atomicAmount(form)
      ? null
      : `Enter a ${form.chain.toUpperCase()} amount greater than 0, with at most ${CHAIN_DECIMALS[form.chain]} decimals`;
  }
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

  const { data: chainSettings } = useQuery({
    queryKey: ['invoice-defaults', form.chain],
    queryFn: () => fetchInvoiceDefaults(form.chain!),
    enabled: !!form.chain,
  });

  // A coin amount's fiat value is recorded in this currency too.
  const fiatCurrency = form.fiatCurrency ?? chainSettings?.fiatCurrency;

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
        ...(form.unit === 'coin'
          ? { amountAtomic: atomicAmount(form) }
          : {
              fiatAmount: form.fiatAmount === '' ? undefined : form.fiatAmount,
            }),
        // The currency shown on the form, even if the setting changed since.
        fiatCurrency,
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
              onChange={(v) => set('chain', (v as Chain) ?? null)}
            />
          )}

          <Group align="flex-start" gap="sm" wrap="nowrap">
            <Select
              label="Currency"
              data={[
                ...Object.values(Currency).map((c) => ({ value: c, label: c })),
                {
                  value: 'coin',
                  label: form.chain ? form.chain.toUpperCase() : 'Coin',
                  disabled: !form.chain,
                },
              ]}
              allowDeselect={false}
              value={form.unit === 'coin' ? 'coin' : (fiatCurrency ?? null)}
              onChange={(v) =>
                v === 'coin'
                  ? set('unit', 'coin')
                  : setForm((f) => ({
                      ...f,
                      unit: 'fiat',
                      fiatCurrency: (v as Currency) ?? f.fiatCurrency,
                    }))
              }
              w={110}
            />
            {form.unit === 'fiat' ? (
              <NumberInput
                label="Amount"
                description="Converted at the current rate"
                inputWrapperOrder={['label', 'input', 'description', 'error']}
                placeholder="19.99"
                leftSection={fiatCurrency && CURRENCY_SYMBOLS[fiatCurrency]}
                min={0.01}
                decimalScale={2}
                value={form.fiatAmount}
                onChange={(v) => set('fiatAmount', v === '' ? '' : Number(v))}
                style={{ flex: 1 }}
              />
            ) : (
              // Text, not a number input: a float would round off atomic units.
              <TextInput
                label="Amount"
                description="Fixed amount; the fiat value is set at the current rate"
                inputWrapperOrder={['label', 'input', 'description', 'error']}
                placeholder="0.05"
                inputMode="decimal"
                value={form.coinAmount}
                onChange={(e) => set('coinAmount', e.currentTarget.value)}
                style={{ flex: 1 }}
              />
            )}
          </Group>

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
