import { http, unwrapData } from '@/api/http'
import type { ApiEnvelope, Paginated } from '@/types/api'

export type InvoiceReturnSource = 'order' | 'purchase'
export type ReturnCondition = 'saleable' | 'damaged'

export interface ReturnItemInput {
  source_item_id: number
  warehouse_id: number
  quantity: number
  condition: ReturnCondition
}

export interface ReturnInput {
  notes: string
  settlement: 'account' | 'cash'
  treasury_id?: number
  preview_signature?: string
  items: ReturnItemInput[]
}

export interface ReturnAmounts {
  amount: string
  remaining_amount: string
  cash_amount: string
  on_account: string
}

export interface InvoiceReturn extends ReturnAmounts, Record<string, unknown> {
  id: number
  invoice_id: number
  notes: string
  created_at: string
  reversed_at: string | null
  reversal_notes: string | null
  items: Array<ReturnItemInput & Record<string, unknown> & { id: number; amount: string }>
}

export interface ReturnLine {
  id: number
  item_id: number
  name: string | null
  sku: string | null
  original_quantity: number
  returned_quantity: number
  warehouses: Array<{ id: number; branch_id: number; name: string; available_quantity: number }>
}

export interface InvoiceReturns {
  can_create: boolean
  can_reverse: boolean
  latest_active_id: number | null
  treasuries: Array<{ id: number; branch_id: number; name: string }>
  lines: ReturnLine[]
  returns: Paginated<InvoiceReturn>
}

function endpoint(source: InvoiceReturnSource, id: number) {
  return source === 'order' ? '/orders/' + id + '/returns' : '/purchases/' + id + '/returns'
}

export async function listInvoiceReturns(source: InvoiceReturnSource, id: number, page: number) {
  return unwrapData(await http.get<ApiEnvelope<InvoiceReturns>>(endpoint(source, id), { params: { page, per_page: 10 } }))
}

export async function previewInvoiceReturn(source: InvoiceReturnSource, id: number, input: ReturnInput) {
  return unwrapData(await http.post<ApiEnvelope<ReturnAmounts & { signature: string }>>(endpoint(source, id) + '/preview', input))
}

export async function storeInvoiceReturn(source: InvoiceReturnSource, id: number, input: ReturnInput, requestKey: string) {
  return unwrapData(await http.post<ApiEnvelope<InvoiceReturn>>(endpoint(source, id), { ...input, request_key: requestKey }))
}

export async function reverseInvoiceReturn(source: InvoiceReturnSource, id: number, returnId: number, notes: string) {
  return unwrapData(await http.post<ApiEnvelope<InvoiceReturn>>(endpoint(source, id) + '/' + returnId + '/reverse', { notes }))
}
