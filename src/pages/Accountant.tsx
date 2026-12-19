import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { Calculator, ChevronLeft, FileSpreadsheet, FileText, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import apiClient from '@/api/axios'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { SectionHeader, StatTile } from '@/components/ui/section-header'
import CostFormDialog from '@/components/finance/CostFormDialog'
import ConfirmDialog from '@/components/finance/ConfirmDialog'
import Pager from '@/components/finance/Pager'
import { formatMoney, methodLabels, type CostCategory } from '@/components/finance/finance'
import { useAccounting, type Summary, type Transaction, type TransactionUpdate } from '@/hooks/useAccounting'
import { cn } from '@/lib/utils'

const ALL = 'all'

const TYPE_LABELS: Record<Transaction['type'], { label: string; variant: 'secondary' | 'success' | 'outline' }> = {
  debit: { label: 'مدين', variant: 'secondary' },
  credit: { label: 'دائن', variant: 'success' },
  refund: { label: 'مسترجع', variant: 'outline' },
}

type Breakdown = 'revenue' | 'services' | 'expenses'

/** الحسابات: income, expenses and net for a period, plus all transactions and customer balances. */
export default function Accountant() {
  const navigate = useNavigate()
  const acc = useAccounting()
  const { summary } = acc

  const [breakdown, setBreakdown] = useState<Breakdown | null>(null)
  const [quickCostOpen, setQuickCostOpen] = useState(false)
  const [categories, setCategories] = useState<CostCategory[]>([])
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [searchDraft, setSearchDraft] = useState('')

  const fetchCategories = () =>
    apiClient
      .get('/cost-categories')
      .then(({ data }) => setCategories(data?.data ?? data ?? []))
      .catch(() => {})

  useEffect(() => {
    fetchCategories()
  }, [])

  // Search by reference once typing pauses
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchDraft !== acc.searchTerm) {
        acc.setTransactionsPage(1)
        acc.setSearchTerm(searchDraft)
      }
    }, 400)
    return () => clearTimeout(t)
  }, [searchDraft])

  const loadingValue = (value: number | undefined) => (acc.loadingSummary || !summary ? '—' : formatMoney(value))
  const usdCash = Number(summary?.total_revenue_usd_cash ?? 0) + Number(summary?.total_service_revenue_usd ?? 0)

  const setFilter = (setter: (v: string) => void) => (value: string) => {
    acc.setTransactionsPage(1)
    setter(value === ALL ? '' : value)
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    const ok = await acc.deleteTransaction(deleting.id)
    setDeleteBusy(false)
    if (ok) setDeleting(null)
  }

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <SectionHeader
        title="الحسابات"
        description="الإيرادات والمصروفات والصافي للفترة المحددة"
        icon={<Calculator />}
        actions={
          <>
            <Button variant="outline" onClick={() => acc.exportFile('pdf')} disabled={acc.exporting !== null}>
              {acc.exporting === 'pdf' ? <Loader2 className="animate-spin" /> : <FileText />}
              PDF
            </Button>
            <Button variant="outline" onClick={() => acc.exportFile('excel')} disabled={acc.exporting !== null}>
              {acc.exporting === 'excel' ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
              Excel
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div>
          <Label htmlFor="acc-from" className="mb-1.5 block text-xs text-muted-foreground">من تاريخ</Label>
          <Input id="acc-from" type="date" value={acc.dateFrom} onChange={(e) => acc.setDateFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="acc-to" className="mb-1.5 block text-xs text-muted-foreground">إلى تاريخ</Label>
          <Input id="acc-to" type="date" value={acc.dateTo} onChange={(e) => acc.setDateTo(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="إيرادات الحجوزات" value={loadingValue(summary?.total_revenue)} hint="ج.س — اضغط للتفصيل" onClick={() => setBreakdown('revenue')} />
        <StatTile label="إيرادات الخدمات" value={loadingValue(summary?.total_service_revenue)} hint="ج.س — اضغط للتفصيل" onClick={() => setBreakdown('services')} />
        <StatTile
          label="المصروفات"
          value={loadingValue(summary?.total_expenses)}
          hint="ج.س — اضغط للتفصيل"
          valueClassName="text-destructive"
          onClick={() => setBreakdown('expenses')}
          action={
            <Button
              size="icon"
              variant="outline"
              className="size-6"
              aria-label="إضافة مصروف سريع"
              onClick={(e) => {
                e.stopPropagation()
                setQuickCostOpen(true)
              }}
            >
              <Plus className="size-3.5" />
            </Button>
          }
        />
        <StatTile
          label="الصافي"
          value={loadingValue(summary?.net_profit)}
          hint={usdCash > 0 ? `ج.س — وبالدولار نقداً: $${formatMoney(usdCash)}` : 'ج.س'}
          valueClassName={summary && summary.net_profit < 0 ? 'text-destructive' : undefined}
        />
      </div>

      {summary && <NetBreakdown summary={summary} exporting={acc.exporting === 'net'} onExport={() => acc.exportFile('net')} />}

      <Tabs defaultValue="transactions" dir="rtl" className="gap-4">
        <TabsList>
          <TabsTrigger value="transactions">العمليات المالية ({acc.transactionsTotal})</TabsTrigger>
          <TabsTrigger value="balances">أرصدة العملاء ({acc.balancesTotal})</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 start-3 size-4 text-muted-foreground" />
              <Input className="ps-9" value={searchDraft} placeholder="بحث بالمرجع" aria-label="بحث بالمرجع" onChange={(e) => setSearchDraft(e.target.value)} />
            </div>
            <Select value={acc.typeFilter || ALL} onValueChange={setFilter(acc.setTypeFilter)}>
              <SelectTrigger className="w-full" aria-label="النوع">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>كل الأنواع</SelectItem>
                <SelectItem value="debit">مدين</SelectItem>
                <SelectItem value="credit">دائن</SelectItem>
                <SelectItem value="refund">مسترجع</SelectItem>
              </SelectContent>
            </Select>
            <Select value={acc.methodFilter || ALL} onValueChange={setFilter(acc.setMethodFilter)}>
              <SelectTrigger className="w-full" aria-label="طريقة الدفع">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>كل طرق الدفع</SelectItem>
                {['cash', 'bankak', 'Ocash', 'fawri'].map((m) => (
                  <SelectItem key={m} value={m}>
                    {methodLabels[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Card className="py-0">
            <CardContent className="p-0">
              {acc.loadingTransactions ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : acc.transactions.length === 0 ? (
                <p className="py-10 text-center text-muted-foreground">لا توجد عمليات مالية</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-start">التاريخ</TableHead>
                        <TableHead className="text-start">النوع</TableHead>
                        <TableHead className="text-start">العميل</TableHead>
                        <TableHead className="text-start">المبلغ</TableHead>
                        <TableHead className="text-start">طريقة الدفع</TableHead>
                        <TableHead className="text-start">المرجع</TableHead>
                        <TableHead className="w-24" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {acc.transactions.map((t) => {
                        const type = TYPE_LABELS[t.type] ?? TYPE_LABELS.credit
                        return (
                          <TableRow key={t.id}>
                            <TableCell className="tabular-nums">{dayjs(t.transaction_date).format('DD/MM/YYYY')}</TableCell>
                            <TableCell>
                              <Badge variant={type.variant}>{type.label}</Badge>
                            </TableCell>
                            <TableCell>{t.customer?.name ?? '—'}</TableCell>
                            <TableCell className="font-semibold tabular-nums">
                              {formatMoney(t.amount)} <span className="text-xs font-normal text-muted-foreground">{t.currency === 'USD' ? '$' : 'ج.س'}</span>
                            </TableCell>
                            <TableCell>{t.method ? methodLabels[t.method] ?? t.method : '—'}</TableCell>
                            <TableCell className="max-w-40 truncate text-muted-foreground">{t.reference || '—'}</TableCell>
                            <TableCell>
                              <div className="flex justify-end">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="تعديل العملية"
                                  title={t.type === 'debit' ? 'لا يمكن تعديل عمليات الحجز' : 'تعديل'}
                                  disabled={t.type === 'debit'}
                                  onClick={() => setEditing(t)}
                                >
                                  <Pencil />
                                </Button>
                                <Button size="icon" variant="ghost" className="text-destructive" aria-label="حذف العملية" onClick={() => setDeleting(t)}>
                                  <Trash2 />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
          <Pager page={acc.transactionsPage} lastPage={acc.transactionsTotalPages} disabled={acc.loadingTransactions} onChange={acc.setTransactionsPage} />
        </TabsContent>

        <TabsContent value="balances" className="flex flex-col gap-3">
          <Card className="py-0">
            <CardContent className="p-0">
              {acc.loadingBalances ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : acc.customerBalances.length === 0 ? (
                <p className="py-10 text-center text-muted-foreground">لا توجد أرصدة</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {acc.customerBalances.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/customers/${c.id}/ledger`)}
                        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start transition-colors hover:bg-muted/50"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground truncate">{c.name}</p>
                          {c.phone && <p className="text-muted-foreground text-xs" dir="ltr">{c.phone}</p>}
                        </div>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                          <span>مدين {formatMoney(c.total_debit)}</span>
                          <span>دائن {formatMoney(c.total_credit)}</span>
                        </div>
                        <span className={cn('min-w-24 text-end font-bold tabular-nums', c.balance > 0 ? 'text-destructive' : 'text-foreground')}>
                          {formatMoney(c.balance)}
                        </span>
                        <ChevronLeft className="size-4 text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-xs">الرصيد الموجب = مبلغ متبقٍ على العميل. اضغط على العميل لفتح كشف حسابه.</p>
          <Pager page={acc.balancesPage} lastPage={acc.balancesTotalPages} disabled={acc.loadingBalances} onChange={acc.setBalancesPage} />
        </TabsContent>
      </Tabs>

      <BreakdownDialog kind={breakdown} summary={summary} onClose={() => setBreakdown(null)} />

      <CostFormDialog
        open={quickCostOpen}
        categories={categories}
        onOpenChange={setQuickCostOpen}
        onSaved={acc.refreshAll}
        onCategoryAdded={fetchCategories}
      />

      <TransactionEditDialog transaction={editing} onClose={() => setEditing(null)} onSave={acc.updateTransaction} />

      <ConfirmDialog
        open={!!deleting}
        title="حذف العملية"
        description={`ستُحذف العملية #${deleting?.id ?? ''} بمبلغ ${formatMoney(deleting?.amount)} نهائياً، ويتغير رصيد العميل.`}
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}

/** Revenue, services, expenses and net per payment method (SDG). */
function NetBreakdown({ summary, exporting, onExport }: { summary: Summary; exporting: boolean; onExport: () => void }) {
  const methods = Array.from(
    new Set([
      ...Object.keys(summary.revenue_by_method ?? {}),
      ...Object.keys(summary.services_by_method ?? {}),
      ...Object.keys(summary.expenses_by_method ?? {}),
    ]),
  )

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">الصافي حسب طريقة الدفع</CardTitle>
          <CardDescription>بالجنيه السوداني — الإيرادات + الخدمات − المصروفات</CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={onExport} disabled={exporting}>
          {exporting ? <Loader2 className="animate-spin" /> : <FileText />}
          PDF
        </Button>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="text-start">طريقة الدفع</TableHead>
                <TableHead className="text-start">الإيرادات</TableHead>
                <TableHead className="text-start">الخدمات</TableHead>
                <TableHead className="text-start">المصروفات</TableHead>
                <TableHead className="text-start">الصافي</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {methods.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    لا توجد عمليات في هذه الفترة
                  </TableCell>
                </TableRow>
              )}
              {methods.map((m) => {
                const rev = summary.revenue_by_method?.[m] ?? 0
                const srv = summary.services_by_method?.[m] ?? 0
                const exp = summary.expenses_by_method?.[m] ?? 0
                const net = rev + srv - exp
                return (
                  <TableRow key={m}>
                    <TableCell className="font-medium">{methodLabels[m] ?? m}</TableCell>
                    <TableCell className="tabular-nums">{formatMoney(rev)}</TableCell>
                    <TableCell className="tabular-nums">{formatMoney(srv)}</TableCell>
                    <TableCell className="tabular-nums text-destructive">{formatMoney(exp)}</TableCell>
                    <TableCell className={cn('font-semibold tabular-nums', net < 0 && 'text-destructive')}>{formatMoney(net)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            {methods.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell>الإجمالي</TableCell>
                  <TableCell className="tabular-nums">{formatMoney(summary.total_revenue)}</TableCell>
                  <TableCell className="tabular-nums">{formatMoney(summary.total_service_revenue)}</TableCell>
                  <TableCell className="tabular-nums text-destructive">{formatMoney(summary.total_expenses)}</TableCell>
                  <TableCell className={cn('tabular-nums', summary.net_profit < 0 && 'text-destructive')}>{formatMoney(summary.net_profit)}</TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

const BREAKDOWNS: Record<Breakdown, { title: string; byMethod: keyof Summary; total: keyof Summary }> = {
  revenue: { title: 'إيرادات الحجوزات حسب طريقة الدفع', byMethod: 'revenue_by_method', total: 'total_revenue' },
  services: { title: 'إيرادات الخدمات حسب طريقة الدفع', byMethod: 'services_by_method', total: 'total_service_revenue' },
  expenses: { title: 'المصروفات حسب طريقة الدفع', byMethod: 'expenses_by_method', total: 'total_expenses' },
}

function BreakdownDialog({ kind, summary, onClose }: { kind: Breakdown | null; summary: Summary | null; onClose: () => void }) {
  const config = kind ? BREAKDOWNS[kind] : null
  const rows = config && summary ? Object.entries((summary[config.byMethod] as Record<string, number> | undefined) ?? {}) : []

  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{config?.title}</DialogTitle>
        </DialogHeader>
        <div className="rounded-lg border border-border">
          <Table>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={2} className="text-center text-muted-foreground">
                    لا توجد مبالغ
                  </TableCell>
                </TableRow>
              )}
              {rows.map(([method, amount]) => (
                <TableRow key={method}>
                  <TableCell>{methodLabels[method] ?? method}</TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">{formatMoney(amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>الإجمالي (ج.س)</TableCell>
                <TableCell className="text-end tabular-nums">{formatMoney(config && summary ? (summary[config.total] as number) : 0)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function TransactionEditDialog({
  transaction,
  onClose,
  onSave,
}: {
  transaction: Transaction | null
  onClose: () => void
  onSave: (id: number, form: TransactionUpdate) => Promise<boolean>
}) {
  const [form, setForm] = useState<TransactionUpdate>({ amount: '', method: 'cash', reference: '', notes: '', transaction_date: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (transaction) {
      setForm({
        amount: String(transaction.amount),
        method: transaction.method ?? 'cash',
        reference: transaction.reference ?? '',
        notes: transaction.notes ?? '',
        transaction_date: dayjs(transaction.transaction_date).format('YYYY-MM-DD'),
      })
    }
  }, [transaction])

  const invalid = !form.amount || Number(form.amount) <= 0
  // USD payments are cash only
  const methods = transaction?.currency === 'USD' ? ['cash'] : ['cash', 'bankak', 'Ocash', 'fawri']

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!transaction || invalid) return
    setSaving(true)
    const ok = await onSave(transaction.id, form)
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Dialog open={!!transaction} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>تعديل العملية #{transaction?.id}</DialogTitle>
        </DialogHeader>
        <form id="tx-form" onSubmit={save} className="flex flex-col gap-4">
          <div>
            <Label htmlFor="tx-date" className="mb-1.5 block">التاريخ</Label>
            <Input id="tx-date" type="date" value={form.transaction_date} onChange={(e) => setForm({ ...form, transaction_date: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tx-amount" className="mb-1.5 block">المبلغ ({transaction?.currency === 'USD' ? '$' : 'ج.س'})</Label>
              <Input
                id="tx-amount"
                type="number"
                min="0.01"
                step="0.01"
                dir="ltr"
                value={form.amount}
                aria-invalid={invalid}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
              {invalid && <p className="text-destructive text-xs mt-1">يرجى إدخال مبلغ أكبر من صفر</p>}
            </div>
            <div>
              <Label className="mb-1.5 block">طريقة الدفع</Label>
              <Select value={form.method} onValueChange={(v) => setForm({ ...form, method: v })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {methods.map((m) => (
                    <SelectItem key={m} value={m}>
                      {methodLabels[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="tx-ref" className="mb-1.5 block">الرقم المرجعي</Label>
            <Input id="tx-ref" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="tx-notes" className="mb-1.5 block">ملاحظات</Label>
            <Textarea id="tx-notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button type="submit" form="tx-form" disabled={saving || invalid}>
            {saving && <Loader2 className="animate-spin" />}
            حفظ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
