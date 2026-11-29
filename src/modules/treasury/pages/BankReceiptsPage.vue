<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/http'
import BaseCheckbox from '@/components/forms/BaseCheckbox.vue'
import BaseSelect from '@/components/forms/BaseSelect.vue'
import DateInput from '@/components/forms/DateInput.vue'
import FormInput from '@/components/forms/FormInput.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudDetailsModal from '@/components/ui/CrudDetailsModal.vue'
import CrudFilterPanel from '@/components/ui/CrudFilterPanel.vue'
import DataTable from '@/components/ui/DataTable.vue'
import MoneyDisplay from '@/components/ui/MoneyDisplay.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { useToastStore } from '@/stores/toast'
import type { Paginated } from '@/types/api'
import { bankAccountOptions, bankToday, listBankReceipts, postBankEntry, type BankAccount, type BankReceipt } from '../bank'

const { t, locale } = useI18n()
const toast = useToastStore()
const data = ref<Paginated<BankReceipt>>()
const picked = ref<BankReceipt[]>([])
const accounts = ref<BankAccount[]>([])
const loading = ref(false)
const loadingAccounts = ref(false)
const saving = ref(false)
const open = ref(false)
const showDetails = ref(false)
const feeConfirmed = ref(false)
const errors = ref<Record<string, string[]>>({})
const filters = reactive({ method: null as BankReceipt['method'] | null, status: null as BankReceipt['status'] | null })
const applied = reactive({ ...filters })
const form = reactive({ bank: null as number | null, amount: '', posted_on: '', statement_reference: '', notes: '',
  receipts: [] as Array<{ id: number; amount: string }> })

const methodLabel = (method: BankReceipt['method']) => t(method === 'card' ? 'bank.card' : 'bank.bankTransfer')
const methods = computed(() => (['card', 'transfer'] as const).map(value => ({ value, label: methodLabel(value) })))
const statuses = computed(() => (['pending', 'partial', 'settled'] as const).map(value => ({ value, label: t(`bank.states.${value}`) })))
const columns = computed(() => [
  { key: 'select', label: t('bank.select') }, { key: 'reference', label: t('bank.reference') },
  { key: 'method', label: t('bank.method') }, { key: 'paid_on', label: t('bank.paidOn') },
  { key: 'branch_name', label: t('crud.branch') }, { key: 'amount', label: t('bank.gross') },
  { key: 'remaining', label: t('bank.remaining') }, { key: 'status', label: t('table.status') },
])
const isTransfer = computed(() => picked.value[0]?.method === 'transfer')
const accountOptions = computed(() => accounts.value.filter(account => account.is_active
  && (account.branch_id === null || picked.value.every(receipt => receipt.branch_id === account.branch_id)))
  .map(account => ({ value: account.id, label: account.name })))
const cents = (amount: string) => Math.round(Number(amount) * 100)
const isMoney = (amount: string) => /^\d{1,12}(?:\.\d{1,2})?$/.test(amount)
const gross = computed(() => form.receipts.reduce((total, row) => total + cents(row.amount), 0))
const difference = computed(() => isMoney(form.amount) ? gross.value - cents(form.amount) : null)
const canSave = computed(() => accountOptions.value.some(option => option.value === form.bank)
  && !!form.statement_reference.trim() && !!form.posted_on
  && difference.value !== null && (difference.value === 0 || (!isTransfer.value && difference.value > 0 && feeConfirmed.value))
  && form.receipts.length > 0 && form.receipts.every((row, index) =>
    isMoney(row.amount) && cents(row.amount) > 0 && cents(row.amount) <= cents(picked.value[index]?.remaining ?? '0')))
let requestId = 0

watch([() => form.amount, gross], () => { feeConfirmed.value = false })

async function load(page = 1) {
  const id = ++requestId
  loading.value = true
  try {
    const result = await listBankReceipts(page, applied.method, applied.status)
    if (id === requestId) data.value = result
  } catch (error) {
    if (id === requestId) {
      data.value = undefined
      toast.error(error instanceof Error ? error.message : t('bank.failed'))
    }
  } finally {
    if (id === requestId) loading.value = false
  }
}

function apply() {
  Object.assign(applied, filters)
  void load()
}

function reset() {
  Object.assign(filters, { method: null, status: null })
  apply()
}

function isPicked(row: BankReceipt) {
  return picked.value.some(receipt => receipt.id === row.id)
}

function canPick(row: BankReceipt) {
  if (isPicked(row)) return true
  return row.status !== 'settled' && picked.value.length < 50
    && (!picked.value.length || (row.method === 'card' && !isTransfer.value))
}

function pick(row: BankReceipt, checked: boolean) {
  if (checked && canPick(row) && !isPicked(row)) picked.value = [...picked.value, row]
  if (!checked) picked.value = picked.value.filter(receipt => receipt.id !== row.id)
}

async function start() {
  Object.assign(form, { bank: null, amount: isTransfer.value ? picked.value[0]?.remaining : '',
    posted_on: bankToday(), statement_reference: '', notes: '',
    receipts: picked.value.map(row => ({ id: row.id, amount: row.remaining })),
  })
  errors.value = {}
  feeConfirmed.value = false
  showDetails.value = false
  accounts.value = []
  open.value = true
  loadingAccounts.value = true
  try {
    accounts.value = await bankAccountOptions()
    if (accountOptions.value.length === 1) form.bank = accountOptions.value[0]?.value ?? null
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    loadingAccounts.value = false
  }
}

async function save() {
  if (!canSave.value || form.bank === null || difference.value === null || saving.value) return
  saving.value = true
  errors.value = {}
  try {
    const { bank, ...payload } = form
    await postBankEntry(bank, 'matches', {
      ...payload,
      fee: (difference.value / 100).toFixed(2),
      statement_reference: payload.statement_reference.trim(),
      notes: payload.notes.trim() || undefined,
    })
    toast.success(t('bank.saved'))
    open.value = false
    picked.value = []
    await load()
  } catch (error) {
    if (error instanceof ApiError) errors.value = error.errors ?? {}
    if (Object.keys(errors.value).some(key => key === 'notes' || key.startsWith('receipts.'))) showDetails.value = true
    if (!Object.keys(errors.value).length) toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    saving.value = false
  }
}

watch(locale, () => void load(data.value?.current_page), { immediate: true })
</script>

<template>
  <PageHeader :title="t('bank.receipts')" :description="t('bank.chooseSameMethod')">
    <template #actions>
      <BaseButton variant="outline" :to="{ name: 'bank-accounts.index' }">{{ t('bank.accounts') }}</BaseButton>
      <BaseButton variant="outline" :loading="loading" @click="load(data?.current_page)">{{ t('actions.refresh') }}</BaseButton>
      <BaseButton :disabled="!picked.length" @click="start">{{ t('bank.reconcile') }}</BaseButton>
    </template>
  </PageHeader>
  <CrudFilterPanel :active-count="Number(!!applied.method) + Number(!!applied.status)" :loading="loading" @apply="apply" @reset="reset">
    <BaseSelect id="bank-method-filter" v-model="filters.method" :label="t('bank.method')" :options="methods" clearable />
    <BaseSelect id="bank-status-filter" v-model="filters.status" :label="t('table.status')" :options="statuses" clearable />
  </CrudFilterPanel>
  <div v-if="picked.length" class="mb-4 flex items-center gap-3">
    <BaseBadge variant="neutral">{{ t('bank.selected', { count: picked.length }) }}</BaseBadge>
    <BaseButton variant="ghost" size="sm" @click="picked = []">{{ t('actions.clear') }}</BaseButton>
  </div>
  <DataTable v-if="data || loading" :columns="columns" :rows="data?.data ?? []" :loading="loading">
    <template #cell-select="{ row }">
      <BaseCheckbox :model-value="isPicked(row)" :disabled="!canPick(row)" @update:model-value="pick(row, $event)">
        <span class="sr-only">{{ t('bank.selectReceipt', { id: row.id }) }}</span>
      </BaseCheckbox>
    </template>
    <template #cell-reference="{ row }">{{ row.reference || `#${row.id}` }}</template>
    <template #cell-method="{ row }">{{ methodLabel(row.method) }}</template>
    <template #cell-branch_name="{ row }">{{ row.branch_name ?? '—' }}</template>
    <template #cell-amount="{ row }"><MoneyDisplay :value="row.amount" currency="EGP" /></template>
    <template #cell-remaining="{ row }"><MoneyDisplay :value="row.remaining" currency="EGP" /></template>
    <template #cell-status="{ row }">
      <BaseBadge :variant="row.status === 'settled' ? 'success' : row.status === 'partial' ? 'warning' : 'neutral'">{{ t(`bank.states.${row.status}`) }}</BaseBadge>
    </template>
  </DataTable>
  <Pagination v-if="data?.total" :meta="data" @change="load" />
  <Teleport to="body">
    <CrudDetailsModal :open="open" :title="t('bank.confirmDeposit')" @close="!saving && (open = false)">
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
        <div class="rounded-[var(--radius-lg)] bg-background p-4 sm:col-span-2">
          <p class="text-sm text-text-muted">{{ t('bank.selectedTotal') }}</p>
          <MoneyDisplay class="font-bold" :value="(gross / 100).toFixed(2)" currency="EGP" />
          <p class="mt-1 text-sm text-text-muted">{{ t('bank.depositHint') }}</p>
        </div>
        <BaseSelect id="bank-match-account" v-model="form.bank" :label="t('bank.account')" :loading="loadingAccounts"
          :options="accountOptions" :empty-text="t('bank.noAccounts')" searchable required />
        <FormInput id="bank-match-net" v-model="form.amount" :label="t('bank.receivedAmount')" type="number" min="0" step="0.01"
          :readonly="isTransfer" :error="errors.amount?.[0] || (difference !== null && difference < 0 ? t('bank.depositTooHigh') : undefined)" required />
        <FormInput id="bank-match-reference" v-model="form.statement_reference" :label="t('bank.depositReference')"
          :help="t('bank.depositReferenceHelp')" maxlength="80" :error="errors.statement_reference?.[0]" required />
        <DateInput id="bank-match-date" v-model="form.posted_on" :label="t('bank.depositDate')" :max="bankToday()" :error="errors.posted_on?.[0]" required />
        <div v-if="!isTransfer && difference !== null && difference > 0" class="grid gap-2 rounded-[var(--radius-lg)] bg-background p-3 sm:col-span-2">
          <p class="text-sm">{{ t('bank.depositDifference') }} <MoneyDisplay :value="(difference / 100).toFixed(2)" currency="EGP" /></p>
          <BaseCheckbox v-model="feeConfirmed" :label="t('bank.confirmFee')" />
        </div>
        <div class="sm:col-span-2">
          <BaseButton type="button" variant="ghost" size="sm" :aria-expanded="showDetails" aria-controls="bank-match-details"
            @click="showDetails = !showDetails">{{ t(isTransfer ? 'bank.notes' : 'bank.adjustReceiptAmounts') }}</BaseButton>
          <div v-show="showDetails" id="bank-match-details" class="mt-2 grid gap-3">
            <template v-if="!isTransfer">
              <FormInput v-for="(row, index) in form.receipts" :id="`bank-match-receipt-${row.id}`" :key="row.id" v-model="row.amount"
            :label="picked[index]?.reference || `#${row.id}`" type="number" step="0.01" min="0.01"
                :max="Number(picked[index]?.remaining)" :error="errors[`receipts.${index}.amount`]?.[0]" required />
            </template>
            <FormInput id="bank-match-notes" v-model="form.notes" :label="t('bank.notes')" maxlength="1500" :error="errors.notes?.[0]" />
          </div>
          <p v-if="errors.receipts?.[0] || errors.fee?.[0]" class="form-error">{{ errors.receipts?.[0] || errors.fee?.[0] }}</p>
        </div>
        <div class="flex justify-end gap-2 sm:col-span-2">
          <BaseButton type="button" variant="outline" :disabled="saving" @click="open = false">{{ t('actions.cancel') }}</BaseButton>
          <BaseButton type="submit" :loading="saving" :disabled="!canSave || loadingAccounts">{{ t('bank.confirmDeposit') }}</BaseButton>
        </div>
      </form>
    </CrudDetailsModal>
  </Teleport>
</template>
