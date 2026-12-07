import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import dayjs from 'dayjs'
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  FileSpreadsheet,
  Hourglass,
  Loader2,
  Percent,
  Receipt,
  Wallet,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import apiClient from '../api/axios'

type Money = { SDG: number; USD: number }
type Currency = keyof Money

interface ReportRow {
  date?: string
  occupied: number
  vacant: number
  occupancy_rate: number
  total: Money
  paid: Money
  remaining: Money
}

interface MonthlyReport {
  month: string
  total_rooms: number
  days: ReportRow[]
  totals: ReportRow
}

const CURRENCIES: Currency[] = ['SDG', 'USD']
const CURRENCY_LABEL: Record<Currency, string> = { SDG: 'جنيه', USD: 'دولار' }

// Series colors from the theme's chart tokens (checked for colorblind separation on the light surface)
const PAID_COLOR = 'var(--chart-2)'
const REMAINING_COLOR = 'var(--chart-1)'

const fmt = (n: number) =>
  n ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-'

const fmtFull = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

const fmtCompact = (n: number) =>
  n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })

function StatCard({
  title,
  icon,
  tone = 'primary',
  children,
}: {
  title: string
  icon: ReactNode
  tone?: 'primary' | 'paid' | 'remaining'
  children: ReactNode
}) {
  const chip = {
    primary: 'bg-primary/10 text-primary',
    paid: 'bg-chart-2/15 text-chart-2',
    remaining: 'bg-chart-1/15 text-chart-1',
  }[tone]
  return (
    <Card className="gap-2 py-3 shadow-sm">
      <CardHeader className="flex flex-row items-center gap-2 px-3">
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${chip}`}>{icon}</span>
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-0.5 px-3">{children}</CardContent>
    </Card>
  )
}

const weekday = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('ar', { weekday: 'long' })

function MoneyLines({ value, highlight }: { value: Money; highlight?: boolean }) {
  return (
    <>
      {CURRENCIES.map((c) => (
        <div key={c} className="flex items-baseline justify-between gap-2">
          <span
            className={`text-base font-bold tabular-nums ${
              highlight && value[c] > 0 ? 'text-destructive' : 'text-foreground'
            }`}
          >
            {fmtFull(value[c])}
          </span>
          <span className="text-xs text-muted-foreground">{CURRENCY_LABEL[c]}</span>
        </div>
      ))}
    </>
  )
}

function ChartTooltip({ active, payload, currency }: any) {
  if (!active || !payload?.length) return null
  return (
    <div dir="rtl" className="rounded-md border border-border bg-card px-3 py-2 text-sm shadow-md">
      <div className="mb-1 font-semibold text-foreground">{payload[0]?.payload?.date}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-medium tabular-nums text-foreground">
            {fmtFull(Number(p.value))} {CURRENCY_LABEL[currency as Currency]}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function MonthlyReports() {
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'))
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [chartCurrency, setChartCurrency] = useState<Currency>('SDG')

  useEffect(() => {
    if (!month) return
    let cancelled = false
    setLoading(true)
    apiClient
      .get<MonthlyReport>('/reports/monthly', { params: { month } })
      .then(({ data }) => { if (!cancelled) setReport(data) })
      .catch(() => { if (!cancelled) setReport(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [month])

  const handleExport = async () => {
    setExporting(true)
    try {
      const response = await apiClient.get('/reports/monthly/excel', {
        params: { month },
        responseType: 'blob',
      })
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `monthly_report_${month}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => window.URL.revokeObjectURL(url), 100)
      toast.success('تم تصدير الملف بنجاح')
    } catch {
      // apiClient's interceptor already shows the error
    } finally {
      setExporting(false)
    }
  }

  const chartData = (report?.days ?? []).map((d) => ({
    day: Number(d.date!.slice(8)),
    date: d.date,
    paid: d.paid[chartCurrency],
    remaining: d.remaining[chartCurrency],
  }))

  const renderCells = (row: ReportRow) => (
    <>
      <TableCell className="text-center">{row.occupied}</TableCell>
      <TableCell className="text-center">{row.vacant}</TableCell>
      <TableCell className="text-center tabular-nums">{row.occupancy_rate}%</TableCell>
      <TableCell className="text-center tabular-nums">{fmt(row.total.SDG)}</TableCell>
      <TableCell className="text-center tabular-nums">{fmt(row.total.USD)}</TableCell>
      <TableCell className="text-center tabular-nums">{fmt(row.paid.SDG)}</TableCell>
      <TableCell className="text-center tabular-nums">{fmt(row.paid.USD)}</TableCell>
      <TableCell className={`text-center tabular-nums ${row.remaining.SDG > 0 ? 'text-destructive font-semibold' : ''}`}>
        {fmt(row.remaining.SDG)}
      </TableCell>
      <TableCell className={`text-center tabular-nums ${row.remaining.USD > 0 ? 'text-destructive font-semibold' : ''}`}>
        {fmt(row.remaining.USD)}
      </TableCell>
    </>
  )

  return (
    <div className="space-y-4 p-2 sm:p-3">
      {/* Page title — plain, no dark banner */}
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarRange className="size-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-foreground sm:text-2xl">التقارير الشهرية</h1>
            <p className="text-sm text-muted-foreground">
              الإشغال اليومي وإجمالي الحجوزات والمدفوع والمتبقي
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="report-month" className="text-xs text-muted-foreground">الشهر</Label>
            <Input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-44"
            />
          </div>
          <Button onClick={handleExport} disabled={exporting || !month}>
            {exporting ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
            تصدير Excel
          </Button>
        </div>
      </div>

      {/* Month totals */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {loading || !report ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
        ) : (
          <>
            <StatCard title="متوسط نسبة الإشغال" icon={<Percent className="size-4" />}>
              <div className="text-xl font-bold tabular-nums text-foreground">{report.totals.occupancy_rate}%</div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(report.totals.occupancy_rate, 100)}%` }}
                />
              </div>
            </StatCard>
            <StatCard title="إجمالي الحجوزات" icon={<Receipt className="size-4" />}>
              <MoneyLines value={report.totals.total} />
            </StatCard>
            <StatCard title="إجمالي المدفوع" icon={<Wallet className="size-4" />} tone="paid">
              <MoneyLines value={report.totals.paid} />
            </StatCard>
            <StatCard title="إجمالي المتبقي" icon={<Hourglass className="size-4" />} tone="remaining">
              <MoneyLines value={report.totals.remaining} highlight />
            </StatCard>
          </>
        )}
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="size-5 text-primary" />
            تقرير الحجوزات الشهري
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : !report || report.days.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">لا توجد بيانات</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <Table className="min-w-[900px]">
                <TableHeader className="bg-muted/60 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-center">التاريخ</TableHead>
                    <TableHead className="text-center">الشقق المشغولة</TableHead>
                    <TableHead className="text-center">الشقق الشاغرة</TableHead>
                    <TableHead className="text-center">نسبة الإشغال</TableHead>
                    <TableHead className="text-center">إجمالي الحجوزات (جنيه)</TableHead>
                    <TableHead className="text-center">إجمالي الحجوزات (دولار)</TableHead>
                    <TableHead className="text-center">المدفوع (جنيه)</TableHead>
                    <TableHead className="text-center">المدفوع (دولار)</TableHead>
                    <TableHead className="text-center">المتبقي (جنيه)</TableHead>
                    <TableHead className="text-center">المتبقي (دولار)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.days.map((row) => (
                    <TableRow key={row.date} className="even:bg-muted/25">
                      <TableCell className="text-center whitespace-nowrap">
                        <div className="font-medium tabular-nums">{row.date}</div>
                        <div className="text-[11px] text-muted-foreground">{weekday(row.date!)}</div>
                      </TableCell>
                      {renderCells(row)}
                    </TableRow>
                  ))}
                  <TableRow className="border-t-2 border-border bg-primary/5 font-bold hover:bg-primary/5">
                    <TableCell className="text-center">الإجمالي</TableCell>
                    {renderCells(report.totals)}
                  </TableRow>
                </TableBody>
              </Table>
              <p className="mt-2 text-xs text-muted-foreground">
                إجمالي الحجوزات موزع على ليالي الإقامة الفعلية، والمدفوع حسب تاريخ الدفع، والمتبقي = إجمالي اليوم − مدفوع اليوم (السالب يعني دفعًا مقدمًا). صف الإجمالي: مجموع ليالي الإشغال ومتوسط نسبة الإشغال للشهر.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Daily paid vs remaining — one currency at a time (they don't share a scale) */}
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="size-5 text-primary" />
            المدفوعات والمتبقي اليومي
          </CardTitle>
          <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="عملة المخطط">
            {CURRENCIES.map((c) => (
              <Button
                key={c}
                size="sm"
                variant={chartCurrency === c ? 'default' : 'ghost'}
                onClick={() => setChartCurrency(c)}
                aria-pressed={chartCurrency === c}
              >
                {CURRENCY_LABEL[c]}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-72 w-full" />
          ) : chartData.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">لا توجد بيانات</p>
          ) : (
            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barGap={2} barCategoryGap="20%">
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="day"
                    reversed
                    tickLine={false}
                    axisLine={{ stroke: 'var(--border)' }}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                    interval="preserveStartEnd"
                    minTickGap={8}
                  />
                  <YAxis
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                    tickFormatter={fmtCompact}
                  />
                  <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
                  <Tooltip
                    content={<ChartTooltip currency={chartCurrency} />}
                    cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
                  />
                  <Legend
                    verticalAlign="top"
                    height={28}
                    iconType="square"
                    formatter={(value) => <span className="text-sm text-foreground">{value}</span>}
                  />
                  <Bar dataKey="paid" name="المدفوع" fill={PAID_COLOR} radius={[4, 4, 0, 0]} maxBarSize={14} />
                  <Bar dataKey="remaining" name="المتبقي" fill={REMAINING_COLOR} radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
