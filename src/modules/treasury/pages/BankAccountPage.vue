<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/http'
import BaseSelect from '@/components/forms/BaseSelect.vue'
import DateInput from '@/components/forms/DateInput.vue'
import FormInput from '@/components/forms/FormInput.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudDetailsModal from '@/components/ui/CrudDetailsModal.vue'
import CrudShowButton from '@/components/ui/CrudShowButton.vue'
import DataTable from '@/components/ui/DataTable.vue'
import MoneyDisplay from '@/components/ui/MoneyDisplay.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { usePermissions } from '@/composables/usePermissions'
import { useToastStore } from '@/stores/toast'
import type { Paginated } from '@/types/api'
import { bankAccountOptions, bankToday, getBankAccount, listBankDepositTreasuries, listBankEntries, postBankEntry, type BankAccount, type BankEntry } from '../bank'

const props = defineProps<{ id: string }>()
const { t, locale } = useI18n()
const { can } = usePermissions()
const toast = useToastStore()
const account = ref<BankAccount>()
const entries = ref<Paginated<BankEntry>>()
const selected = ref<BankEntry>()
const action = ref<'deposit' | 'transfer' | 'reverse'>()
const loading = ref(false)
const saving = ref(false)
const loadingOptions = ref(false)
const errors = ref<Record<string, string[]>>({})
const options = ref<Array<{ value: number; label: string }>>([])
const form = reactive({ target: null as number | null, amount: '', posted_on: '', notes: '', idempotency_key: '' })
const columns = computed(() => [
  { key: 'posted_on', label: t('bank.date') }, { key: 'type', label: t('bank.type') },
  { key: 'reference', label: t('bank.reference') }, { key: 'amount', label: t('bank.amount') },
  { key: 'actions', label: t('table.actions') },
])
const targetField = computed(() => action.value === 'deposit' ? 'treasury_id' : 'destination_id')
const canDeposit = computed(() => can('read-treasury') && can('transfer-treasury'))
let requestId = 0

async function load(page = 1) {
  const id = ++requestId
  loading.value = true
  try {
    const result = await Promise.all([getBankAccount(props.id), listBankEntries(props.id, page)])
    if (id === requestId) [account.value, entries.value] = result
  } catch (error) {
    if (id === requestId) {
      account.value = undefined
      entries.value = undefined
      toast.error(error instanceof Error ? error.message : t('bank.failed'))
    }
  } finally {
    if (id === requestId) loading.value = false
  }
}

function canReverse(entry: BankEntry) {
  return !entry.reversed_at && ['card_settlement', 'transfer_receipt'].includes(entry.type)
}

async function open(next: 'deposit' | 'transfer' | 'reverse') {
  action.value = next
  Object.assign(form, { target: null, amount: '', posted_on: bankToday(), notes: '', idempotency_key: crypto.randomUUID() })
  errors.value = {}
  options.value = []
  if (next === 'reverse') return
  loadingOptions.value = true
  try {
    if (next === 'deposit') {
      const result = await listBankDepositTreasuries()
      options.value = (Array.isArray(result) ? result : result.data)
        .filter(({ branch, branch_id }) => branch?.is_active && (!account.value?.branch_id || branch_id === account.value.branch_id))
        .map(row => ({ label: row.branch?.name ?? `#${row.id}`, value: row.id }))
    } else {
      options.value = (await bankAccountOptions()).filter(row => row.is_active && row.id !== account.value?.id)
        .map(row => ({ label: row.name, value: row.id }))
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    loadingOptions.value = false
  }
}

async function save() {
  if (!account.value || !action.value || saving.value) return
  const reversing = action.value === 'reverse'
  const path = reversing ? `matches/${selected.value?.id}/reverse` : action.value
  const common = { posted_on: form.posted_on, notes: form.notes.trim() || undefined }
  saving.value = true
  errors.value = {}
  try {
    await postBankEntry(account.value.id, path, reversing ? common : {
      ...common, [targetField.value]: form.target, amount: form.amount, idempotency_key: form.idempotency_key,
    })
    toast.success(t('bank.saved'))
    action.value = undefined
    selected.value = undefined
    await load()
  } catch (error) {
    if (error instanceof ApiError) errors.value = error.errors ?? {}
    if (!Object.keys(errors.value).length) toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    saving.value = false
  }
}

watch([() => props.id, locale], () => void load(), { immediate: true })
</script>

<template>
  <PageHeader :title="account?.name ?? t('bank.statement')" :description="t('bank.statement')">
    <template #actions>
      <BaseButton variant="outline" :to="{ name: 'bank-accounts.index' }">{{ t('actions.back') }}</BaseButton>
      <BaseButton variant="outline" :loading="loading" @click="load(entries?.current_page)">{{ t('actions.refresh') }}</BaseButton>
      <BaseButton v-if="account?.is_active" variant="outline" @click="open('transfer')">{{ t('bank.transfer') }}</BaseButton>
      <BaseButton v-if="account?.is_active && canDeposit" @click="open('deposit')">{{ t('bank.deposit') }}</BaseButton>
    </template>
  </PageHeader>
  <div v-if="account" class="panel mb-5 p-4">
    <p class="text-sm text-text-muted">{{ t('bank.balance') }}</p>
    <MoneyDisplay class="mt-1 text-lg font-bold" :value="account.balance" :currency="account.currency" />
  </div>
  <DataTable v-if="entries || loading" :rows="entries?.data ?? []" :columns="columns" :loading="loading">
    <template #cell-amount="{ row }"><MoneyDisplay :value="row.amount" currency="EGP" /></template>
    <template #cell-type="{ row }">
      {{ t(`bank.types.${row.type}`) }}
      <BaseBadge v-if="row.reversed_at" variant="neutral">{{ t('bank.types.match_reversal') }}</BaseBadge>
    </template>
    <template #cell-actions="{ row }"><CrudShowButton @click="selected = row" /></template>
  </DataTable>
  <Pagination v-if="entries?.total" :meta="entries" @change="load" />

  <Teleport to="body">
    <CrudDetailsModal :open="!!selected && !action" :title="selected ? t(`bank.types.${selected.type}`) : ''" @close="selected = undefined">
      <dl v-if="selected" class="grid gap-3 sm:grid-cols-2">
        <div><dt class="text-text-muted">{{ t('bank.reference') }}</dt><dd class="break-all">{{ selected.reference ?? '—' }}</dd></div>
        <div><dt class="text-text-muted">{{ t('bank.date') }}</dt><dd>{{ selected.posted_on }}</dd></div>
        <div><dt class="text-text-muted">{{ t('bank.gross') }}</dt><dd><MoneyDisplay :value="selected.gross_amount" currency="EGP" /></dd></div>
        <div><dt class="text-text-muted">{{ t('bank.fee') }}</dt><dd><MoneyDisplay :value="selected.fee" currency="EGP" /></dd></div>
        <div><dt class="text-text-muted">{{ t('bank.net') }}</dt><dd><MoneyDisplay :value="selected.amount" currency="EGP" /></dd></div>
        <div v-if="selected.notes"><dt class="text-text-muted">{{ t('bank.notes') }}</dt><dd>{{ selected.notes }}</dd></div>
        <div v-if="selected.receipts?.length" class="sm:col-span-2">
          <dt class="mb-1 text-text-muted">{{ t('bank.receipts') }}</dt>
          <dd v-for="receipt in selected.receipts" :key="receipt.id" class="flex justify-between gap-2 py-1">
            <span>#{{ receipt.id }} · {{ receipt.paid_on }}</span><MoneyDisplay :value="receipt.amount" currency="EGP" />
          </dd>
        </div>
      </dl>
      <BaseButton v-if="selected && canReverse(selected)" class="mt-4" variant="outline" @click="open('reverse')">{{ t('bank.reverse') }}</BaseButton>
    </CrudDetailsModal>
    <CrudDetailsModal :open="!!action" :title="action ? t(`bank.${action}`) : ''" @close="!saving && (action = undefined)">
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
        <BaseSelect v-if="action !== 'reverse'" id="bank-move-account" v-model="form.target" :label="t(action === 'deposit' ? 'bank.treasury' : 'bank.destination')"
          :options="options" :loading="loadingOptions" :error="errors[targetField]?.[0]" searchable required />
        <FormInput v-if="action !== 'reverse'" id="bank-move-amount" v-model="form.amount" :label="t('bank.amount')" type="number"
          min="0.01" step="0.01" :error="errors.amount?.[0]" required />
        <DateInput id="bank-move-date" v-model="form.posted_on" :label="t('bank.date')" :max="bankToday()" :error="errors.posted_on?.[0]" required />
        <FormInput id="bank-move-notes" v-model="form.notes" :label="t(action === 'reverse' ? 'bank.reversalReason' : 'bank.notes')"
          :error="errors.notes?.[0]" :required="action === 'reverse'" maxlength="1500" />
        <div class="flex justify-end gap-2 sm:col-span-2">
          <BaseButton type="button" variant="outline" :disabled="saving" @click="action = undefined">{{ t('actions.cancel') }}</BaseButton>
          <BaseButton type="submit" :loading="saving" :disabled="loadingOptions || !form.posted_on || (action === 'reverse' ? !form.notes.trim() : !form.target || !form.amount)">
            {{ t('actions.confirm') }}
          </BaseButton>
        </div>
      </form>
    </CrudDetailsModal>
  </Teleport>
</template>
