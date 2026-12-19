import { useEffect, useState } from 'react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import apiClient from '../api/axios'
import { openPdfBlob, saveBlob, XLSX_TYPE } from '@/lib/download'

export interface Summary {
  total_revenue: number
  total_revenue_usd_cash?: number
  total_service_revenue?: number
  total_service_revenue_usd?: number
  revenue_by_method?: Record<string, number>
  services_by_method?: Record<string, number>
  total_debits: number
  total_refunds?: number
  refunds_by_method?: Record<string, number>
  total_expenses: number
  expenses_by_method?: Record<string, number>
  net_profit: number
  date_from?: string
  date_to?: string
}

export interface Transaction {
  id: number
  customer_id: number
  reservation_id?: number
  type: 'debit' | 'credit' | 'refund'
  amount: number | string
  currency: string
  method?: 'cash' | 'bankak' | 'Ocash' | 'fawri'
  reference?: string
  transaction_date: string
  notes?: string
  customer?: { id: number; name: string; phone?: string }
}

export interface CustomerBalance {
  id: number
  name: string
  phone?: string
  national_id?: string
  total_debit: number
  total_credit: number
  balance: number
}

export interface TransactionUpdate {
  amount: string
  method: string
  reference: string
  notes: string
  transaction_date: string
}

/** Data for the الحسابات page: summary, transactions and customer balances for a date range. */
export function useAccounting() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [customerBalances, setCustomerBalances] = useState<CustomerBalance[]>([])
  const [loadingSummary, setLoadingSummary] = useState(true)
  const [loadingTransactions, setLoadingTransactions] = useState(true)
  const [loadingBalances, setLoadingBalances] = useState(true)
  const [exporting, setExporting] = useState<'pdf' | 'excel' | 'net' | null>(null)

  const [dateFrom, setDateFrom] = useState(dayjs().startOf('month').format('YYYY-MM-DD'))
  const [dateTo, setDateTo] = useState(dayjs().endOf('month').format('YYYY-MM-DD'))

  const [typeFilter, setTypeFilter] = useState('')
  const [methodFilter, setMethodFilter] = useState('')
  const [searchTerm, setSearchTerm] = useState('')

  const [transactionsPage, setTransactionsPage] = useState(1)
  const [transactionsTotalPages, setTransactionsTotalPages] = useState(1)
  const [transactionsTotal, setTransactionsTotal] = useState(0)
  const [balancesPage, setBalancesPage] = useState(1)
  const [balancesTotalPages, setBalancesTotalPages] = useState(1)
  const [balancesTotal, setBalancesTotal] = useState(0)

  const range = () => ({ date_from: dateFrom || undefined, date_to: dateTo || undefined })

  const fetchSummary = async () => {
    setLoadingSummary(true)
    try {
      const { data } = await apiClient.get('/accounting/summary', { params: range() })
      setSummary(data)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoadingSummary(false)
    }
  }

  const fetchTransactions = async () => {
    setLoadingTransactions(true)
    try {
      const { data } = await apiClient.get('/accounting/transactions', {
        params: {
          ...range(),
          type: typeFilter || undefined,
          method: methodFilter || undefined,
          search: searchTerm || undefined,
          per_page: 20,
          page: transactionsPage,
        },
      })
      setTransactions(data.data ?? [])
      setTransactionsTotalPages(data.last_page ?? 1)
      setTransactionsTotal(data.total ?? 0)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoadingTransactions(false)
    }
  }

  const fetchCustomerBalances = async () => {
    setLoadingBalances(true)
    try {
      const { data } = await apiClient.get('/accounting/customer-balances', {
        params: { per_page: 20, page: balancesPage },
      })
      setCustomerBalances(data.data ?? [])
      setBalancesTotalPages(data.last_page ?? 1)
      setBalancesTotal(data.total ?? 0)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoadingBalances(false)
    }
  }

  useEffect(() => {
    fetchSummary()
  }, [dateFrom, dateTo])

  useEffect(() => {
    fetchTransactions()
  }, [dateFrom, dateTo, typeFilter, methodFilter, searchTerm, transactionsPage])

  useEffect(() => {
    fetchCustomerBalances()
  }, [balancesPage])

  const exportFile = async (kind: 'pdf' | 'excel' | 'net') => {
    setExporting(kind)
    try {
      const url =
        kind === 'pdf' ? '/accounting/report/pdf' : kind === 'net' ? '/accounting/net-breakdown/pdf' : '/accounting/report/excel'
      const response = await apiClient.get(url, { params: range(), responseType: 'blob' })
      if (kind === 'excel') {
        saveBlob(response.data, `accounting_report_${dayjs().format('YYYY-MM-DD')}.xlsx`, XLSX_TYPE)
        toast.success('تم تحميل التقرير')
      } else {
        openPdfBlob(response.data)
      }
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setExporting(null)
    }
  }

  const refreshAll = () => {
    fetchSummary()
    fetchTransactions()
    fetchCustomerBalances()
  }

  const deleteTransaction = async (id: number) => {
    try {
      await apiClient.delete(`/transactions/${id}`)
      toast.success('تم حذف العملية')
      refreshAll()
      return true
    } catch {
      return false
    }
  }

  const updateTransaction = async (id: number, form: TransactionUpdate) => {
    try {
      await apiClient.put(`/transactions/${id}`, form)
      toast.success('تم تحديث العملية')
      refreshAll()
      return true
    } catch {
      return false
    }
  }

  return {
    summary,
    transactions,
    customerBalances,
    loadingSummary,
    loadingTransactions,
    loadingBalances,
    exporting,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    typeFilter,
    setTypeFilter,
    methodFilter,
    setMethodFilter,
    searchTerm,
    setSearchTerm,
    transactionsPage,
    setTransactionsPage,
    transactionsTotalPages,
    transactionsTotal,
    balancesPage,
    setBalancesPage,
    balancesTotalPages,
    balancesTotal,
    exportFile,
    deleteTransaction,
    updateTransaction,
    refreshAll,
  }
}
