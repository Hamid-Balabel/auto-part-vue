import { http, unwrapData } from '@/api/http'
import type { ApiEnvelope, Paginated } from '@/types/api'

export interface BankAccount extends Record<string, unknown> {
  id: number
  name: string
  branch_id: number | null
  branch_name?: string | null
  currency: string
  is_active: boolean
  balance: string
}

export interface BankEntry extends Record<string, unknown> {
  id: number
  type: 'opening' | 'bank_transfer' | 'cash_deposit' | 'card_settlement' | 'transfer_receipt' | 'match_reversal'
  amount: string
  gross_amount: string
  fee: string
  posted_on: string
  reference: string | null
  notes: string | null
  reversed_at: string | null
  reversal_of_id: number | null
  receipts?: Array<{ id: number; amount: string; paid_on: string }>
}

export interface BankReceipt extends Record<string, unknown> {
  id: number
  method: 'card' | 'transfer'
  amount: string
  remaining: string
  matched: string
  status: 'pending' | 'partial' | 'settled'
  paid_on: string
  branch_id: number | null
  branch_name: string | null
  reference: string | null
}

export interface BankAccountInput {
  name: string
  branch_id: number | null
  opening_balance: string
}

const endpoint = '/bank-accounts'

export async function listBankAccounts(page = 1, per_page = 10) {
  return unwrapData(await http.get<ApiEnvelope<Paginated<BankAccount>>>(endpoint, { params: { page, per_page } }))
}

export async function bankAccountOptions() {
  const first = await listBankAccounts(1, 100)
  const rows = [...first.data]
  for (let page = 2; page <= first.last_page; page++) {
    rows.push(...(await listBankAccounts(page, 100)).data)
  }
  return rows
}

export async function createBankAccount(data: BankAccountInput) {
  return unwrapData(await http.post<ApiEnvelope<BankAccount>>(endpoint, data))
}

export async function updateBankAccountActive(id: number, is_active: boolean) {
  return unwrapData(await http.put<ApiEnvelope<BankAccount>>(`${endpoint}/${id}/active`, { is_active }))
}

export async function getBankAccount(id: number | string) {
  return unwrapData(await http.get<ApiEnvelope<BankAccount>>(`${endpoint}/${id}`))
}

export async function listBankEntries(id: number | string, page: number) {
  return unwrapData(await http.get<ApiEnvelope<Paginated<BankEntry>>>(`${endpoint}/${id}/entries`, { params: { page, per_page: 10 } }))
}

export async function listBankReceipts(page: number, method: BankReceipt['method'] | null, status: BankReceipt['status'] | null) {
  return unwrapData(await http.get<ApiEnvelope<Paginated<BankReceipt>>>('/bank-receipts', {
    params: { page, per_page: 10, method: method ?? undefined, status: status ?? undefined },
  }))
}

export async function postBankEntry(id: number, action: string, data: Record<string, unknown>) {
  return unwrapData(await http.post<ApiEnvelope<BankEntry>>(`${endpoint}/${id}/${action}`, data))
}

export function bankToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())
}

interface BankDepositTreasury {
  id: number
  branch_id: number
  branch?: { name: string; is_active: boolean } | null
}

export async function listBankDepositTreasuries() {
  return unwrapData(await http.get<ApiEnvelope<Paginated<BankDepositTreasury> | BankDepositTreasury[]>>(
    '/treasuries',
    { params: { per_page: 100 } },
  ))
}
