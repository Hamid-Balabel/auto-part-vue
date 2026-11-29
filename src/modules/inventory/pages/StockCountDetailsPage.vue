<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ApiError } from '@/api/http'
import BaseSelect from '@/components/forms/BaseSelect.vue'
import FormInput from '@/components/forms/FormInput.vue'
import ConfirmDialog from '@/components/modals/ConfirmDialog.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudDetailsModal from '@/components/ui/CrudDetailsModal.vue'
import CrudFilterPanel from '@/components/ui/CrudFilterPanel.vue'
import CrudShowButton from '@/components/ui/CrudShowButton.vue'
import CrudToolbar from '@/components/ui/CrudToolbar.vue'
import DataTable from '@/components/ui/DataTable.vue'
import DetailsField from '@/components/ui/DetailsField.vue'
import DetailsSection from '@/components/ui/DetailsSection.vue'
import LoadingState from '@/components/ui/LoadingState.vue'
import MoneyDisplay from '@/components/ui/MoneyDisplay.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { useToastStore } from '@/stores/toast'
import StockCountCreateDialog from '../components/StockCountCreateDialog.vue'
import { getCount, getCountLines, saveCount, transitionCount,
  type CountDifference, type CountEdit, type CountLine, type CountLines, type CountReason, type StockCount } from '../stockCounts'

const props = defineProps<{ id: string }>()
const { t, locale } = useI18n()
const router = useRouter()
const toast = useToastStore()
const count = ref<StockCount>()
const data = ref<CountLines>()
const search = ref('')
const filter = ref<CountDifference | null>(null)
const appliedFilter = ref<CountDifference | null>(null)
const loading = ref(false)
const saving = ref(false)
const selected = ref<CountLine>()
const confirming = ref(false)
const correcting = ref(false)
const changes = reactive(new Map<number, CountEdit>())
const errors = ref<Record<number, string>>({})
let linesRequest = 0
const label = (key: string) => t('stockCounts.' + key)
const title = computed(() => t('stockCounts.details', { id: props.id }))
const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—'
const filterOptions = computed(() => ['uncounted', 'equal', 'shortage', 'surplus'].map(value => ({ value, label: label(value) })))
const reasons = computed(() => ['damage', 'missing', 'surplus', 'other'].map(value => ({ value, label: label(value) })))
const columns = computed(() => [
  { key: 'name', label: t('table.productItem') }, { key: 'expected_quantity', label: label('expected') },
  { key: 'counted_quantity', label: label('counted') }, { key: 'difference', label: label('difference') },
  { key: 'reason', label: label('reason') }, { key: 'value', label: label('value') },
  { key: 'actions', label: t('table.actions') },
])

function notify(error: unknown) {
  toast.error(error instanceof ApiError ? error.message : label('error'))
}
function editing(row: CountLine): CountEdit {
  return changes.get(row.id) ?? row
}
function difference(row: CountLine) {
  const value = editing(row).counted_quantity
  return value === null ? null : value - row.expected_quantity
}
function change(row: CountLine, quantity: number | null, reason: CountReason | null) {
  if (quantity === null || quantity === row.expected_quantity) reason = null
  if (quantity === row.counted_quantity && reason === row.reason) changes.delete(row.id)
  else changes.set(row.id, { id: row.id, counted_quantity: quantity, reason })
  delete errors.value[row.id]
}

async function loadLines(page = 1) {
  const request = ++linesRequest
  loading.value = true
  try {
    const result = await getCountLines(Number(props.id), page, search.value, appliedFilter.value)
    if (request === linesRequest) data.value = result
  } catch (error) {
    if (request === linesRequest) notify(error)
  } finally {
    if (request === linesRequest) loading.value = false
  }
}
async function load() {
  if (changes.size) {
    await loadLines(data.value?.items.current_page)
    return
  }
  const id = props.id
  try {
    const result = await getCount(Number(id))
    if (props.id !== id) return
    count.value = result
    await loadLines(data.value?.items.current_page)
  } catch (error) {
    if (props.id === id) notify(error)
  }
}
function applyFilters(value: CountDifference | null) {
  filter.value = value
  appliedFilter.value = value
  void loadLines()
}
function applySearch(value: string) {
  search.value = value.trim()
  void loadLines()
}

async function save() {
  if (!count.value || saving.value || !changes.size) return
  saving.value = true
  errors.value = {}
  let batch: CountEdit[] = []
  const id = props.id
  try {
    const edits = [...changes.values()]
    for (let start = 0; start < edits.length; start += 150) {
      batch = edits.slice(start, start + 150)
      const result = await saveCount(Number(id), count.value.version, batch)
      if (props.id !== id) return
      count.value = { ...count.value, ...result }
      batch.forEach(row => changes.delete(row.id))
    }
    toast.success(label('saved'))
  } catch (error) {
    if (props.id !== id) return
    if (error instanceof ApiError) {
      for (const [field, messages] of Object.entries(error.errors ?? {})) {
        const index = field.match(/^items\.(\d+)\./)?.[1]
        const row = index === undefined ? undefined : batch[Number(index)]
        if (row && messages[0]) errors.value[row.id] = messages[0]
      }
    }
    notify(error)
  } finally {
    saving.value = false
    if (props.id === id) await loadLines(data.value?.items.current_page)
  }
}
async function transition(action: 'submit' | 'approve') {
  if (!count.value || saving.value || changes.size) return
  saving.value = true
  const id = props.id
  try {
    await transitionCount(Number(id), count.value.version, action)
    if (props.id !== id) return
    confirming.value = false
    toast.success(label(action === 'submit' ? 'sent' : 'applied'))
    await load()
  } catch (error) {
    if (props.id === id) notify(error)
  } finally {
    saving.value = false
  }
}
function openCorrection(id: number) {
  correcting.value = false
  void router.push({ name: 'stock-counts.show', params: { id } })
}
watch(() => props.id, () => {
  ++linesRequest
  count.value = undefined
  data.value = undefined
  changes.clear()
  errors.value = {}
  search.value = ''
  filter.value = null
  appliedFilter.value = null
  selected.value = undefined
  confirming.value = false
  correcting.value = false
  void load()
}, { immediate: true })
</script>

<template>
  <PageHeader :title="title" :description="count?.warehouse ?? undefined">
    <template #actions>
      <BaseButton variant="outline" :to="{ name: 'stock-counts.index' }">{{ t('actions.back') }}</BaseButton>
      <BaseButton v-if="count?.can_count" variant="secondary" :disabled="saving || !!changes.size"
        :title="changes.size ? label('searchChanges') : undefined" @click="transition('submit')">{{ label('submit') }}</BaseButton>
      <BaseButton v-if="count?.can_count" :loading="saving" :disabled="!changes.size || loading" @click="save">{{ label('save') }}</BaseButton>
      <BaseButton v-if="count?.can_approve" :disabled="saving" @click="confirming = true">{{ label('approve') }}</BaseButton>
      <BaseButton v-if="count?.can_correct && data?.different" variant="secondary" @click="correcting = true">{{ label('correct') }}</BaseButton>
    </template>
  </PageHeader>

  <div v-if="count" class="grid gap-4">
    <DetailsSection :title="t('details.mainInformation')">
      <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DetailsField :label="t('table.status')"><BaseBadge>{{ label(count.status) }}</BaseBadge></DetailsField>
        <DetailsField :label="label('scope')" :value="label(count.scope)" />
        <DetailsField :label="label('snapshot')" :value="formatDate(count.snapshot_at)" />
        <DetailsField :label="label('creator')" :value="count.creator" />
        <DetailsField v-if="count.submitted_at" :label="label('submitter')" :value="[count.submitter, formatDate(count.submitted_at)].filter(Boolean).join(' · ')" />
        <DetailsField v-if="count.approved_at" :label="label('approver')" :value="[count.approver, formatDate(count.approved_at)].filter(Boolean).join(' · ')" />
        <DetailsField v-if="count.notes" :label="t('sales.notes')" :value="count.notes" />
        <BaseButton v-if="count.correction_of_id" variant="link" :to="{ name: 'stock-counts.show', params: { id: count.correction_of_id } }">
          {{ t('stockCounts.correctedFrom', { id: count.correction_of_id }) }}
        </BaseButton>
      </dl>
    </DetailsSection>
    <DetailsSection v-if="data" :title="label('difference')" :description="data.unknown_cost ? label('costHint') : undefined">
      <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DetailsField :label="label('differences')" :value="data.different" />
        <DetailsField :label="label('shortageValue')"><MoneyDisplay :value="data.shortage_value" currency="EGP" /></DetailsField>
        <DetailsField :label="label('surplusValue')"><MoneyDisplay :value="data.surplus_value" currency="EGP" /></DetailsField>
        <DetailsField :label="label('unknown')" :value="data.unknown_cost" />
      </dl>
    </DetailsSection>
    <div>
      <CrudToolbar :search="search" :search-placeholder="label('itemSearch')" :loading="loading" @search="applySearch" @refresh="load" />
      <CrudFilterPanel :active-count="appliedFilter ? 1 : 0" :loading="loading" @apply="applyFilters(filter)" @reset="applyFilters(null)">
        <BaseSelect id="count-difference" v-model="filter" :label="label('difference')" :options="filterOptions" clearable />
      </CrudFilterPanel>
      <DataTable :columns="columns" :rows="data?.items.data ?? []" :loading="loading">
        <template #cell-name="{ row }">
          <span>{{ row.name ?? '—' }}</span>
          <span v-if="row.sku" class="block text-xs text-text-muted" dir="ltr">{{ row.sku }}</span>
        </template>
        <template #cell-counted_quantity="{ row }">
          <FormInput v-if="count.can_count" :id="'count-quantity-' + row.id" class="min-w-36" :label="label('counted')"
            :model-value="editing(row).counted_quantity" type="number" min="0" step="1" :disabled="saving" :error="errors[row.id]"
            @update:model-value="change(row, $event === '' ? null : Number($event), editing(row).reason)" />
          <span v-else>{{ row.counted_quantity ?? label('uncounted') }}</span>
        </template>
        <template #cell-difference="{ row }">
          <BaseBadge :variant="difference(row) === null ? 'neutral' : difference(row)! < 0 ? 'danger' : difference(row)! > 0 ? 'info' : 'success'">
            <span v-if="difference(row) !== null">{{ difference(row) }}</span>
            <span v-else>{{ label('uncounted') }}</span>
          </BaseBadge>
        </template>
        <template #cell-reason="{ row }">
          <BaseSelect v-if="count.can_count && difference(row)" :id="'count-reason-' + row.id" class="min-w-40"
            :label="label('reason')" :model-value="editing(row).reason" :options="reasons" :disabled="saving"
            @update:model-value="change(row, editing(row).counted_quantity, $event as CountReason | null)" />
          <span v-else>{{ row.reason ? label(row.reason) : '—' }}</span>
        </template>
        <template #cell-value="{ row }">
          <MoneyDisplay v-if="row.value !== null" :value="row.value" currency="EGP" />
          <span v-else>{{ row.difference ? label('noCost') : '—' }}</span>
        </template>
        <template #cell-actions="{ row }"><CrudShowButton @click="selected = row" /></template>
      </DataTable>
      <Pagination v-if="data?.items.total" :meta="data.items" @change="loadLines" />
    </div>
  </div>
  <LoadingState v-else-if="loading" />
  <BaseButton v-else variant="outline" @click="load">{{ t('actions.refresh') }}</BaseButton>

  <StockCountCreateDialog :open="correcting" :correction="count" @close="correcting = false" @created="openCorrection" />
  <Teleport to="body">
    <ConfirmDialog :open="confirming" :title="label('approve')" :message="label('approveMessage')"
      :confirm-label="t('actions.confirm')" :loading="saving" @close="!saving && (confirming = false)" @confirm="transition('approve')" />
    <CrudDetailsModal :open="!!selected" :title="selected?.name ?? t('actions.view')" @close="selected = undefined">
      <template v-if="selected">
        <dl class="grid gap-3 sm:grid-cols-2">
          <DetailsField :label="label('expected')" :value="selected.expected_quantity" />
          <DetailsField :label="label('counted')" :value="selected.counted_quantity ?? label('uncounted')" />
          <DetailsField :label="label('counter')" :value="selected.counter" />
          <DetailsField :label="label('countedAt')" :value="formatDate(selected.counted_at)" />
        </dl>
        <DetailsSection v-if="selected.allocations?.length" class="mt-4" :title="label(count?.status === 'approved' ? 'movement' : 'previewBatches')">
          <DataTable :rows="selected.allocations" :columns="[
            { key: 'batch_id', label: label('batch') }, { key: 'quantity', label: t('table.quantity') }, { key: 'price', label: label('unitCost') },
          ]">
            <template #cell-price="{ row }"><MoneyDisplay v-if="row.price !== null" :value="row.price" currency="EGP" /><span v-else>{{ label('noCost') }}</span></template>
          </DataTable>
        </DetailsSection>
      </template>
    </CrudDetailsModal>
  </Teleport>
</template>
