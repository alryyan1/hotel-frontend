import { useEffect, useState } from 'react'
import dayjs from 'dayjs'
import { CalendarRange, ChevronLeft, ChevronRight, FileText, Loader2 } from 'lucide-react'
import apiClient from '@/api/axios'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SectionHeader, StatTile } from '@/components/ui/section-header'
import { formatMoney } from '@/components/finance/finance'
import { openPdfBlob } from '@/lib/download'
import { cn } from '@/lib/utils'

interface DailyData {
  date: string
  revenue_total: number
  revenue_cash: number
  revenue_bank: number
  service_revenue?: number
  expense_total: number
  expense_cash: number
  expense_bank: number
  refund_total: number
  net: number
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

const COLUMNS: { key: keyof DailyData; label: string; strong?: boolean; negative?: boolean }[] = [
  { key: 'revenue_total', label: 'إجمالي الإيرادات', strong: true },
  { key: 'revenue_cash', label: 'إيرادات نقدي' },
  { key: 'revenue_bank', label: 'إيرادات بنك' },
  { key: 'service_revenue', label: 'إيرادات الخدمات' },
  { key: 'refund_total', label: 'الاسترجاع' },
  { key: 'expense_total', label: 'إجمالي المصروفات', strong: true, negative: true },
  { key: 'expense_cash', label: 'مصروفات نقدي' },
  { key: 'expense_bank', label: 'مصروفات بنك' },
]

/** التقرير الشهري: revenue, expenses and net for each day of a month. */
export default function MonthlyReport() {
  const [year, setYear] = useState(() => dayjs().year())
  const [month, setMonth] = useState(() => dayjs().month() + 1)
  const [report, setReport] = useState<DailyData[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    setLoading(true)
    apiClient
      .get('/accounting/monthly-report', { params: { year, month } })
      .then(({ data }) => setReport(data?.report ?? []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [year, month])

  const shiftMonth = (delta: number) => {
    const d = dayjs(`${year}-${String(month).padStart(2, '0')}-01`).add(delta, 'month')
    setYear(d.year())
    setMonth(d.month() + 1)
  }

  const exportPdf = async () => {
    setExporting(true)
    try {
      const response = await apiClient.get('/accounting/monthly-report/pdf', { params: { year, month }, responseType: 'blob' })
      openPdfBlob(response.data)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setExporting(false)
    }
  }

  const sum = (key: keyof DailyData) => report.reduce((acc, day) => acc + Number(day[key] ?? 0), 0)
  const totalRevenue = sum('revenue_total') + sum('service_revenue')
  const totalExpenses = sum('expense_total')
  const totalNet = sum('net')
  const years = Array.from({ length: 8 }, (_, i) => dayjs().year() - 5 + i)

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <SectionHeader
        title="التقرير الشهري"
        description="الإيرادات والمصروفات والصافي لكل يوم في الشهر"
        icon={<CalendarRange />}
        actions={
          <Button variant="outline" onClick={exportPdf} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <FileText />}
            طباعة PDF
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" aria-label="الشهر السابق" onClick={() => shiftMonth(-1)}>
          <ChevronRight />
        </Button>
        <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
          <SelectTrigger className="w-32" aria-label="الشهر">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((m, i) => (
              <SelectItem key={m} value={String(i + 1)}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
          <SelectTrigger className="w-24" aria-label="السنة">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="icon" variant="outline" aria-label="الشهر التالي" onClick={() => shiftMonth(1)}>
          <ChevronLeft />
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatTile label="الإيرادات (مع الخدمات)" value={loading ? '—' : formatMoney(totalRevenue)} hint="ج.س" />
        <StatTile label="المصروفات" value={loading ? '—' : formatMoney(totalExpenses)} hint="ج.س" valueClassName="text-destructive" />
        <StatTile label="الصافي" value={loading ? '—' : formatMoney(totalNet)} hint="ج.س" valueClassName={totalNet < 0 ? 'text-destructive' : undefined} />
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex flex-col gap-2 p-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-[900px]">
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-start">التاريخ</TableHead>
                    {COLUMNS.map((c) => (
                      <TableHead key={c.key} className="text-start">
                        {c.label}
                      </TableHead>
                    ))}
                    <TableHead className="text-start">الصافي</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.map((day) => {
                    const empty = COLUMNS.every((c) => !Number(day[c.key] ?? 0))
                    return (
                      <TableRow key={day.date} className={cn(empty && 'text-muted-foreground')}>
                        <TableCell className="tabular-nums">{dayjs(day.date).format('DD/MM/YYYY')}</TableCell>
                        {COLUMNS.map((c) => (
                          <TableCell
                            key={c.key}
                            className={cn('tabular-nums', c.strong && 'font-semibold', c.negative && !empty && 'text-destructive')}
                          >
                            {formatMoney(day[c.key] as number)}
                          </TableCell>
                        ))}
                        <TableCell className={cn('font-bold tabular-nums', day.net < 0 && 'text-destructive')}>{formatMoney(day.net)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>الإجمالي</TableCell>
                    {COLUMNS.map((c) => (
                      <TableCell key={c.key} className={cn('tabular-nums', c.negative && 'text-destructive')}>
                        {formatMoney(sum(c.key))}
                      </TableCell>
                    ))}
                    <TableCell className={cn('tabular-nums', totalNet < 0 && 'text-destructive')}>{formatMoney(totalNet)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
