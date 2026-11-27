<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/http'
import BaseSelect from '@/components/forms/BaseSelect.vue'
import FormInput from '@/components/forms/FormInput.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import CrudDetailsModal from '@/components/ui/CrudDetailsModal.vue'
import DataTable from '@/components/ui/DataTable.vue'
import DetailsField from '@/components/ui/DetailsField.vue'
import DetailsSection from '@/components/ui/DetailsSection.vue'
import MoneyDisplay from '@/components/ui/MoneyDisplay.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { usePaymentRequestKey } from '@/modules/treasury/usePaymentRequestKey'
import { useToastStore } from '@/stores/toast'
import {
  listInvoiceReturns, previewInvoiceReturn, reverseInvoiceReturn, storeInvoiceReturn,
  type InvoiceReturn, type InvoiceReturns, type InvoiceReturnSource, type ReturnAmounts, type ReturnCondition, type ReturnInput,
} from '../invoiceReturns'

const props = defineProps<{ source: InvoiceReturnSource; invoiceId: number; paidAmount?: number | string | null }>()
const emit = defineEmits<{ changed: [] }>()
const { t, locale } = useI18n()
const toast = useToastStore()
const requestKey = usePaymentRequestKey()
const result = ref<InvoiceReturns>()
const loading = ref(false)
const busy = ref(false)
const creating = ref(false)
const selected = ref<InvoiceReturn>()
const reversing = ref(false)
const reverseNotes = ref('')
const preview = ref<ReturnAmounts & { signature: string }>()
const errors = ref<Record<string, string[]>>({})
const form = reactive({
  notes: '', settlement: 'account' as ReturnInput['settlement'], treasuryId: null as number | null,
  rows: {} as Record<number, { quantity: string; warehouse: number | null; condition: ReturnCondition }>,
})
const sale = computed(() => props.source === 'order')
const hasPayment = computed(() => Number(props.paidAmount ?? 0) > 0)
const canUseCash = computed(() => Boolean(result.value?.treasuries?.length))
const moneyKeys = ['amount', 'remaining_amount', 'cash_amount', 'on_account'] as const
const label = (key: string) => t('invoiceReturns.' + (key === 'cash_amount' ? sale.value ? 'cash_refund' : 'cash_received' : key))
const columns = computed(() => [
  { key: 'id', label: t('table.id') },
  { key: 'created_at', label: t('table.createdAt') },
  { key: 'amount', label: label('amount') },
  { key: 'status', label: t('table.status') },
])
const lineNames = computed(() => new Map(result.value?.lines.map(line =>
  [line.id, [line.name, line.sku].filter(Boolean).join(' · ') || '#' + line.item_id])))
const settlementOptions = computed(() => [
  { value: 'account', label: label(sale.value ? 'customerCredit' : 'supplierCredit') },
  ...(canUseCash.value ? [{ value: 'cash', label: label(sale.value ? 'customerCash' : 'supplierCash') }] : []),
])
const conditionOptions = computed(() => ['saleable', 'damaged'].map(value => ({ value, label: label(value) })))
const input = computed<ReturnInput>(() => ({
  notes: form.notes.trim(),
  settlement: form.settlement,
  ...(form.settlement === 'cash' && form.treasuryId ? { treasury_id: form.treasuryId } : {}),
  items: Object.entries(form.rows).flatMap(([id, row]) => Number(row.quantity) > 0 && row.warehouse
    ? [{ source_item_id: Number(id), warehouse_id: row.warehouse, quantity: Number(row.quantity), condition: row.condition }]
    : []),
}))
const treasuryOptions = computed(() => {
  const branches = new Set(input.value.items.map(item => result.value?.lines.find(line =>
    line.id === item.source_item_id)?.warehouses.find(warehouse => warehouse.id === item.warehouse_id)?.branch_id))
  return (result.value?.treasuries ?? []).filter(treasury => branches.size === 1 && branches.has(treasury.branch_id))
    .map(treasury => ({ value: treasury.id, label: treasury.name }))
})
const ready = computed(() => !!input.value.notes && input.value.items.length > 0
  && (form.settlement !== 'cash' || treasuryOptions.value.some(option => option.value === form.treasuryId)))
const amountError = (id: number) => errors.value['items.' + input.value.items.findIndex(row => row.source_item_id === id) + '.quantity']?.[0]
let sequence = 0

function errorMessage(error: unknown) {
  if (error instanceof ApiError) errors.value = error.errors ?? {}
  toast.error(error instanceof ApiError ? error.message : label('failure'))
}

async function load(page = 1) {
  const request = ++sequence
  loading.value = true
  try {
    const response = await listInvoiceReturns(props.source, props.invoiceId, page)
    if (request === sequence) result.value = response
  } catch (error) {
    if (request === sequence) errorMessage(error)
  } finally {
    if (request === sequence) loading.value = false
  }
}

function openForm() {
  form.notes = ''
  form.settlement = 'account'
  form.treasuryId = null
  form.rows = Object.fromEntries((result.value?.lines ?? []).map(line => [line.id, {
    quantity: '', warehouse: line.warehouses.find(warehouse => warehouse.available_quantity > 0)?.id ?? null, condition: 'saleable',
  }]))
  errors.value = {}
  preview.value = undefined
  requestKey.reset()
  creating.value = true
}
function openDocument(row: InvoiceReturn) {
  selected.value = row
  reversing.value = false
  reverseNotes.value = ''
  errors.value = {}
}

async function submit() {
  if (busy.value || !ready.value) return
  busy.value = true
  errors.value = {}
  const data = input.value
  try {
    if (!preview.value) {
      preview.value = await previewInvoiceReturn(props.source, props.invoiceId, data)
      return
    }
    const confirmed = { ...data, preview_signature: preview.value.signature }
    await storeInvoiceReturn(props.source, props.invoiceId, confirmed, requestKey.get(confirmed))
    creating.value = false
    toast.success(label('posted'))
    emit('changed')
  } catch (error) {
    if (error instanceof ApiError && error.errors?.preview_signature) preview.value = undefined
    errorMessage(error)
  } finally {
    busy.value = false
  }
}

async function reverse() {
  if (busy.value || !selected.value || !reverseNotes.value.trim()) return
  busy.value = true
  errors.value = {}
  try {
    await reverseInvoiceReturn(props.source, props.invoiceId, selected.value.id, reverseNotes.value.trim())
    selected.value = undefined
    toast.success(label('reversed'))
    emit('changed')
  } catch (error) {
    errorMessage(error)
  } finally {
    busy.value = false
  }
}

watch(input, () => { preview.value = undefined })
watch(() => props.invoiceId, () => { result.value = undefined; void load() }, { immediate: true })
</script>

<template>
  <DetailsSection :title="label('title')">
    <div v-if="result?.can_create" class="mb-3 flex justify-end">
      <BaseButton :disabled="loading || !result.lines.some(line => line.warehouses.some(warehouse => warehouse.available_quantity > 0))" @click="openForm">
        {{ label('create') }}
      </BaseButton>
    </div>
    <DataTable v-if="result || loading" :columns="columns" :rows="result?.returns.data ?? []" :loading="loading">
      <template #cell-id="{ row }">
        <BaseButton variant="link" @click="openDocument(row)">{{ t('invoiceReturns.document', { id: row.id }) }}</BaseButton>
      </template>
      <template #cell-created_at="{ value }">
        {{ value ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(String(value))) : '—' }}
      </template>
      <template #cell-amount="{ row }"><MoneyDisplay :value="row.amount" currency="EGP" /></template>
      <template #cell-status="{ row }"><BaseBadge>{{ label(row.reversed_at ? 'reversedStatus' : 'active') }}</BaseBadge></template>
    </DataTable>
    <Pagination v-if="result?.returns" :meta="result.returns" @change="load" />
    <BaseButton v-if="!result && !loading" variant="outline" @click="load()">{{ t('actions.refresh') }}</BaseButton>
  </DetailsSection>

  <Teleport to="body">
    <CrudDetailsModal :open="creating" :title="label('create')" @close="!busy && (creating = false)">
      <form class="grid gap-4" @submit.prevent="submit">
        <div v-for="line in result?.lines" :key="line.id" class="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
          <p class="font-semibold">{{ lineNames.get(line.id) }}</p>
          <div class="mt-2 flex flex-wrap gap-4 text-sm text-text-muted">
            <span>{{ label(sale ? 'sold' : 'supplied') }} · {{ line.original_quantity }}</span>
            <span>{{ label('returned') }} · {{ line.returned_quantity }}</span>
            <span>{{ label('available') }} · {{ line.warehouses.find(warehouse => warehouse.id === form.rows[line.id]?.warehouse)?.available_quantity ?? 0 }}</span>
          </div>
          <div v-if="form.rows[line.id] && line.warehouses.some(warehouse => warehouse.available_quantity > 0)" class="mt-3 grid gap-3 sm:grid-cols-3">
            <BaseSelect :id="'return-warehouse-' + line.id" v-model="form.rows[line.id]!.warehouse"
              :label="label('warehouse')" :options="line.warehouses.filter(warehouse => warehouse.available_quantity > 0).map(warehouse => ({ value: warehouse.id, label: warehouse.name }))" :disabled="busy" />
            <FormInput :id="'return-quantity-' + line.id" v-model="form.rows[line.id]!.quantity" type="number" min="0" step="1"
              :max="line.warehouses.find(warehouse => warehouse.id === form.rows[line.id]?.warehouse)?.available_quantity" :label="label('quantity')" :error="amountError(line.id)" :disabled="busy" />
            <BaseSelect :id="'return-condition-' + line.id" v-model="form.rows[line.id]!.condition"
              :label="label('condition')" :options="conditionOptions" :disabled="busy" />
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <FormInput id="return-notes" v-model="form.notes" :label="label('reason')" :error="errors.notes?.[0]" maxlength="1500" :disabled="busy" required />
          <BaseSelect v-if="hasPayment" id="return-settlement" v-model="form.settlement"
            :label="label(sale ? 'customerSettlement' : 'supplierSettlement')" :error="errors.settlement?.[0]"
            :options="settlementOptions" :disabled="busy" required />
          <p v-else class="self-end text-sm text-text-muted">{{ label('unpaid') }}</p>
          <BaseSelect v-if="hasPayment && form.settlement === 'cash'" id="return-treasury" v-model="form.treasuryId" required
            :label="label(sale ? 'payoutTreasury' : 'receiptTreasury')" :options="treasuryOptions"
            :error="errors.treasury_id?.[0]" :disabled="busy" />
        </div>
        <dl v-if="preview" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DetailsField v-for="key in moneyKeys" :key="key" :label="label(key)"><MoneyDisplay :value="preview[key]" currency="EGP" /></DetailsField>
        </dl>
        <div class="flex justify-end gap-2">
          <BaseButton type="button" variant="secondary" :disabled="busy" @click="creating = false">{{ t('actions.cancel') }}</BaseButton>
          <BaseButton type="submit" :loading="busy" :disabled="!ready">{{ label(preview ? 'confirm' : 'review') }}</BaseButton>
        </div>
      </form>
    </CrudDetailsModal>
    <CrudDetailsModal :open="!!selected" :title="selected ? t('invoiceReturns.document', { id: selected.id }) : label('title')" @close="!busy && (selected = undefined)">
      <div v-if="selected" class="grid gap-4">
        <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DetailsField v-for="key in moneyKeys" :key="key" :label="label(key)"><MoneyDisplay :value="selected[key]" currency="EGP" /></DetailsField>
          <DetailsField :label="label('reason')" :value="selected.notes" />
          <DetailsField v-if="selected.reversed_at" :label="label('reverseReason')" :value="selected.reversal_notes" />
        </dl>
        <DataTable :columns="[
          { key: 'source_item_id', label: t('table.productItem') }, { key: 'warehouse_id', label: label('warehouse') },
          { key: 'quantity', label: label('quantity') }, { key: 'condition', label: label('condition') }, { key: 'amount', label: label('amount') },
        ]" :rows="selected.items">
          <template #cell-source_item_id="{ row }">{{ lineNames.get(row.source_item_id) ?? '#' + row.source_item_id }}</template>
          <template #cell-warehouse_id="{ row }">{{ result?.lines.find(line => line.id === row.source_item_id)?.warehouses.find(warehouse => warehouse.id === row.warehouse_id)?.name ?? '#' + row.warehouse_id }}</template>
          <template #cell-condition="{ row }">{{ label(row.condition) }}</template>
          <template #cell-amount="{ row }"><MoneyDisplay :value="row.amount" currency="EGP" /></template>
        </DataTable>
        <form v-if="result?.can_reverse && result.latest_active_id === selected.id" class="grid justify-items-end gap-3" @submit.prevent="reverse">
          <FormInput v-if="reversing" id="return-reverse-notes" v-model="reverseNotes" :label="label('reverseReason')" :error="errors.notes?.[0]" class="w-full" maxlength="1500" :disabled="busy" required />
          <BaseButton v-if="!reversing" type="button" variant="outline" @click="reversing = true">{{ label('reverse') }}</BaseButton>
          <BaseButton v-else type="submit" variant="danger" :loading="busy" :disabled="!reverseNotes.trim()">{{ label('reverse') }}</BaseButton>
        </form>
      </div>
    </CrudDetailsModal>
  </Teleport>
</template>
