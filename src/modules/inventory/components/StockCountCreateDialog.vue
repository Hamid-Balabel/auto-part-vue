<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/http'
import BaseSelect, { type BaseSelectOption } from '@/components/forms/BaseSelect.vue'
import FormInput from '@/components/forms/FormInput.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudDetailsModal from '@/components/ui/CrudDetailsModal.vue'
import { useToastStore } from '@/stores/toast'
import { createCount, getCountOptions, type CountScope, type StockCount } from '../stockCounts'

const props = defineProps<{ open: boolean; correction?: StockCount }>()
const emit = defineEmits<{ close: []; created: [id: number] }>()
const { t } = useI18n()
const toast = useToastStore()
const warehouse = ref<number | null>(null)
const scope = ref<CountScope>('full')
const itemIds = ref<number[]>([])
const notes = ref('')
const warehouses = ref<BaseSelectOption<number>[]>([])
const found = ref<BaseSelectOption<number>[]>([])
const selected = ref<BaseSelectOption<number>[]>([])
const search = ref('')
const loading = ref(false)
const saving = ref(false)
const errors = ref<Record<string, string[]>>({})
let lookupId = 0
const label = (key: string) => t('stockCounts.' + key)
const scopes = computed(() => (['full', 'selected'] as const).map(value => ({ value, label: label(value) })))
const options = computed(() => [...new Map([...selected.value, ...found.value].map(option => [option.value, option])).values()])

async function lookup(id: number, warehouseId?: number, query?: string) {
  if (id !== lookupId) return
  try {
    const result = await getCountOptions(warehouseId, query)
    if (id !== lookupId || !props.open) return
    warehouses.value = result.warehouses.map(row => ({ value: row.id, label: row.name }))
    found.value = result.items.map(row => ({ value: row.id, label: [row.name, row.sku].filter(Boolean).join(' · ') }))
  } catch (error) {
    if (id === lookupId && props.open) toast.error(error instanceof ApiError ? error.message : label('error'))
  } finally {
    if (id === lookupId) loading.value = false
  }
}
const lookupAfterTyping = useDebounceFn(lookup, 250)

function searchItems(value: string) {
  if (!props.open || scope.value !== 'selected' || warehouse.value === null) return
  search.value = value.trim()
  found.value = []
  loading.value = true
  const id = ++lookupId
  if (search.value) void lookupAfterTyping(id, warehouse.value, search.value)
  else void lookup(id, warehouse.value)
}

function chooseItems(value: unknown) {
  itemIds.value = Array.isArray(value) ? value.map(Number) : []
  selected.value = options.value.filter(option => itemIds.value.includes(option.value))
}

watch(() => props.open, open => {
  lookupId++
  if (!open) return
  warehouse.value = props.correction?.warehouse_id ?? null
  scope.value = props.correction ? 'selected' : 'full'
  itemIds.value = []
  found.value = []
  selected.value = []
  search.value = ''
  notes.value = ''
  errors.value = {}
  if (!props.correction) {
    loading.value = true
    void lookup(lookupId)
  }
})

watch(warehouse, () => {
  itemIds.value = []
  selected.value = []
})

watch([warehouse, scope], () => {
  if (!props.open || props.correction) return
  found.value = []
  search.value = ''
  if (scope.value === 'selected') searchItems('')
  else if (warehouse.value !== null) {
    lookupId++
    loading.value = false
  }
})

async function save() {
  if (saving.value || warehouse.value === null) return
  saving.value = true
  errors.value = {}
  try {
    const session = await createCount({
      warehouse_id: warehouse.value,
      scope: scope.value,
      notes: notes.value.trim() || undefined,
      ...(props.correction ? { correction_of_id: props.correction.id }
        : scope.value === 'selected' ? { item_ids: itemIds.value } : {}),
    })
    toast.success(label('created'))
    emit('created', session.id)
  } catch (error) {
    if (error instanceof ApiError) errors.value = error.errors ?? {}
    toast.error(error instanceof ApiError ? error.message : label('error'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <CrudDetailsModal :open="open" :title="label(correction ? 'correct' : 'newCount')" @close="!saving && emit('close')">
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
        <template v-if="!correction">
          <BaseSelect id="count-warehouse" v-model="warehouse" :label="label('warehouse')" :options="warehouses"
            :loading="loading && !warehouses.length" :error="errors.warehouse_id?.[0]" searchable required />
          <BaseSelect id="count-scope" v-model="scope" :label="label('scope')" :options="scopes" :error="errors.scope?.[0]" required />
          <BaseSelect v-if="scope === 'selected'" :key="warehouse ?? 'no-warehouse'" id="count-products" class="sm:col-span-2" :model-value="itemIds"
            :label="label('products')" :search-placeholder="label('itemSearch')" :options="options"
            :disabled="warehouse === null" :help="warehouse === null ? label('selectWarehouseFirst') : undefined"
            :empty-text="label(search ? 'noMatchingItems' : 'noWarehouseItems')"
            :loading="loading" :error="errors.item_ids?.[0]" searchable remote-search multiple required
            @search="searchItems" @update:model-value="chooseItems" />
        </template>
        <FormInput id="count-notes" v-model="notes" class="sm:col-span-2"
          :label="correction ? label('correctionReason') : t('sales.notes')" :error="errors.notes?.[0]"
          :required="!!correction" maxlength="1500" :disabled="saving" />
        <div class="flex justify-end gap-2 sm:col-span-2">
          <BaseButton type="button" variant="secondary" :disabled="saving" @click="emit('close')">{{ t('actions.cancel') }}</BaseButton>
          <BaseButton type="submit" :loading="saving" :disabled="warehouse === null || (!!correction && !notes.trim()) || (!correction && scope === 'selected' && (!itemIds.length || itemIds.length > 300))">
            {{ t('actions.save') }}
          </BaseButton>
        </div>
      </form>
    </CrudDetailsModal>
  </Teleport>
</template>
