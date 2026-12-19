export interface CostCategory {
  id: number
  name: string
}

export interface Cost {
  id: number
  description: string
  amount: string | number
  date: string
  cost_category_id: number | null
  cost_category?: CostCategory | null
  payment_method: 'cash' | 'bankak' | null
  notes: string | null
}

export const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  bankak: 'بنكك',
  Ocash: 'أوكاش',
  fawri: 'فوري',
  unknown: 'غير محدد',
}

/** Expenses can only be paid in cash or by bank (the API accepts these two). */
export const COST_METHODS = [
  { value: 'cash', label: 'نقدي' },
  { value: 'bankak', label: 'بنكك' },
] as const

export const formatMoney = (value: number | string | null | undefined) =>
  new Intl.NumberFormat('en-US').format(Number(value) || 0)
