import { http, unwrapData } from '@/api/http'
import type { ApiEnvelope, Paginated } from '@/types/api'

export type CountScope = 'full' | 'selected'
export type CountStatus = 'draft' | 'submitted' | 'approved'
export type CountDifference = 'uncounted' | 'equal' | 'shortage' | 'surplus'
export type CountReason = 'damage' | 'missing' | 'surplus' | 'other'

export interface StockCount extends Record<string, unknown> {
  id: number
  warehouse_id: number
  warehouse?: string | null
  scope: CountScope
  status: CountStatus
  version: number
  notes: string | null
  snapshot_at: string
  submitted_at: string | null
  approved_at: string | null
  creator?: string | null
  submitter?: string | null
  approver?: string | null
  correction_of_id: number | null
  items_count?: number
  can_count: boolean
  can_approve: boolean
  can_correct: boolean
}

export interface CountInput {
  warehouse_id: number
  scope: CountScope
  item_ids?: number[]
  notes?: string
  correction_of_id?: number
}

export interface CountEdit {
  id: number
  counted_quantity: number | null
  reason: CountReason | null
}

export interface CountLine extends CountEdit, Record<string, unknown> {
  product_item_id: number
  sku?: string | null
  name?: string | null
  expected_quantity: number
  difference: number | null
  counter?: string | null
  counted_at: string | null
  value: string | null
  allocations: Array<{ batch_id: number; quantity: number; price: string | null }> | null
}

export interface CountLines {
  items: Paginated<CountLine>
  different: number
  unknown_cost: number
  shortage_value: string
  surplus_value: string
}

interface CountOptions {
  warehouses: Array<{ id: number; name: string }>
  items: Array<{ id: number; name: string | null; sku: string }>
}

const endpoint = '/stocks/counts'

export async function listCounts(page: number) {
  return unwrapData(await http.get<ApiEnvelope<Paginated<StockCount>>>(endpoint, { params: { page, per_page: 10 } }))
}

export async function getCountOptions(warehouseId?: number, search?: string) {
  return unwrapData(await http.get<ApiEnvelope<CountOptions>>(endpoint + '/options', { params: { warehouse_id: warehouseId, search } }))
}

export async function createCount(input: CountInput) {
  return unwrapData(await http.post<ApiEnvelope<StockCount>>(endpoint, input))
}

export async function getCount(id: number) {
  return unwrapData(await http.get<ApiEnvelope<StockCount>>(`${endpoint}/${id}`))
}

export async function getCountLines(id: number, page: number, search: string, difference: CountDifference | null) {
  return unwrapData(await http.get<ApiEnvelope<CountLines>>(`${endpoint}/${id}/items`, {
    params: { page, per_page: 10, search: search || undefined, difference: difference ?? undefined },
  }))
}

export async function saveCount(id: number, version: number, items: CountEdit[]) {
  return unwrapData(await http.put<ApiEnvelope<StockCount>>(`${endpoint}/${id}`, { version, items }))
}

export async function transitionCount(id: number, version: number, action: 'submit' | 'approve') {
  return unwrapData(await http.post<ApiEnvelope<StockCount>>(`${endpoint}/${id}/${action}`, { version }))
}
