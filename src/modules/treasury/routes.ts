import type { RouteRecordRaw } from 'vue-router'

export const treasuryRoutes: RouteRecordRaw[] = [
  {
    path: 'bank-accounts',
    name: 'bank-accounts.index',
    component: () => import('./pages/BankAccountsPage.vue'),
    meta: { rootOrAdminOnly: true, titleKey: 'bank.accounts' },
  },
  {
    path: 'bank-accounts/create',
    name: 'bank-accounts.create',
    component: () => import('./pages/BankAccountFormPage.vue'),
    meta: { rootOrAdminOnly: true, titleKey: 'bank.newAccount', sidebarRoute: 'bank-accounts.index' },
  },
  {
    path: 'bank-accounts/:id',
    name: 'bank-accounts.show',
    component: () => import('./pages/BankAccountPage.vue'),
    props: true,
    meta: { rootOrAdminOnly: true, titleKey: 'bank.statement', sidebarRoute: 'bank-accounts.index' },
  },
  {
    path: 'bank-receipts',
    name: 'bank-receipts.index',
    component: () => import('./pages/BankReceiptsPage.vue'),
    meta: { rootOrAdminOnly: true, titleKey: 'bank.receipts' },
  },
]
