import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ClipboardList, Loader2, Save, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import apiClient from '@/api/axios'
import { useAuth } from '@/contexts/AuthContext'
import CleaningSectionHeader, { StatTile } from '@/components/cleaning/CleaningSectionHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import StarRating from '@/components/cleaning/StarRating'
import { CLEANING_RATE_PERMISSION, type CleaningStaffMember } from '@/components/cleaning/CleaningDoneDialog'

interface CleaningRecord {
  id: number
  cleaned_at: string
  notes: string | null
  room: { id: number; number: string } | null
  recorder: { id: number; name: string } | null
  staff: Array<CleaningStaffMember & { pivot: { rating: number | null } }>
}

interface StaffSummary {
  staff_id: number
  name: string
  cleanings: number
  rated: number
  average_rating: number | null
}

const ALL = 'all'

const formatDateTime = (value: string) => {
  const d = dayjs(value)
  return `${d.format('DD/MM/YYYY hh:mm')} ${d.hour() < 12 ? 'ص' : 'م'}`
}

/** سجل النظافة: who cleaned which room, each worker's totals, and supervisor ratings. */
export default function CleaningRecords() {
  const { hasPermission } = useAuth()
  const canRate = hasPermission(CLEANING_RATE_PERMISSION)

  const [dateFrom, setDateFrom] = useState(() => dayjs().startOf('month').format('YYYY-MM-DD'))
  const [dateTo, setDateTo] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [staffId, setStaffId] = useState<string>(ALL)
  const [page, setPage] = useState(1)
  const [staff, setStaff] = useState<CleaningStaffMember[]>([])
  const [records, setRecords] = useState<CleaningRecord[]>([])
  const [lastPage, setLastPage] = useState(1)
  const [summary, setSummary] = useState<StaffSummary[]>([])
  const [loading, setLoading] = useState(true)
  // Unsaved rating edits, per record → per worker
  const [drafts, setDrafts] = useState<Record<number, Record<number, number | null>>>({})
  const [savingId, setSavingId] = useState<number | null>(null)

  useEffect(() => {
    apiClient
      .get('/cleaning-staff')
      .then(({ data }) => setStaff(Array.isArray(data) ? data : []))
      .catch(() => {})
  }, [])

  const load = async () => {
    setLoading(true)
    const params = {
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      staff_id: staffId === ALL ? undefined : staffId,
    }
    try {
      const [recordsRes, summaryRes] = await Promise.all([
        apiClient.get('/cleaning-records', { params: { ...params, page } }),
        apiClient.get('/cleaning-records/summary', { params }),
      ])
      setRecords(recordsRes.data?.data ?? [])
      setLastPage(recordsRes.data?.last_page ?? 1)
      setSummary(Array.isArray(summaryRes.data) ? summaryRes.data : [])
      setDrafts({})
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [dateFrom, dateTo, staffId, page])

  const ratingOf = (record: CleaningRecord, member: CleaningRecord['staff'][number]) =>
    drafts[record.id]?.[member.id] !== undefined ? drafts[record.id]![member.id]! : member.pivot.rating

  const saveRatings = async (record: CleaningRecord) => {
    setSavingId(record.id)
    try {
      await apiClient.put(`/cleaning-records/${record.id}/ratings`, {
        ratings: Object.fromEntries(record.staff.map((m) => [m.id, ratingOf(record, m)])),
      })
      toast.success('تم حفظ التقييم')
      await load()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setSavingId(null)
    }
  }

  const resetPageAnd = <T,>(setter: (v: T) => void) => (value: T) => {
    setPage(1)
    setter(value)
  }

  const totalCleanings = summary.reduce((sum, s) => sum + s.cleanings, 0)
  const ratedCount = summary.reduce((sum, s) => sum + s.rated, 0)
  const overallAverage =
    ratedCount > 0
      ? summary.reduce((sum, s) => sum + (s.average_rating ?? 0) * s.rated, 0) / ratedCount
      : null

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <CleaningSectionHeader
        title="سجل النظافة"
        description="من قام بنظافة كل شقة، وتقييم المشرف لكل عامل"
        icon={<ClipboardList />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <Label htmlFor="date-from" className="mb-1.5 block text-xs text-muted-foreground">من تاريخ</Label>
          <Input id="date-from" type="date" value={dateFrom} onChange={(e) => resetPageAnd(setDateFrom)(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="date-to" className="mb-1.5 block text-xs text-muted-foreground">إلى تاريخ</Label>
          <Input id="date-to" type="date" value={dateTo} onChange={(e) => resetPageAnd(setDateTo)(e.target.value)} />
        </div>
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">العامل</Label>
          <Select value={staffId} onValueChange={resetPageAnd(setStaffId)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>كل العمّال</SelectItem>
              {staff.map((m) => (
                <SelectItem key={m.id} value={String(m.id)}>
                  {m.name}
                  {!m.is_active && ' (موقوف)'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatTile label="عمليات النظافة" value={loading ? '—' : totalCleanings} hint="في الفترة المحددة" />
        <StatTile label="متوسط التقييم" value={loading || overallAverage == null ? '—' : overallAverage.toFixed(1)} hint={`${ratedCount} تقييم`} />
        <div className="col-span-2 lg:col-span-1">
          <StatTile label="عمّال شاركوا" value={loading ? '—' : summary.length} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">أداء العمّال</CardTitle>
            <CardDescription>عدد الشقق ومتوسط التقييم لكل عامل</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : summary.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-4">لا توجد عمليات نظافة في هذه الفترة</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {summary.map((s) => (
                  <li key={s.staff_id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{s.name}</p>
                      <p className="text-muted-foreground text-xs">{s.cleanings} شقة</p>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <StarRating value={s.average_rating ? Math.round(s.average_rating) : 0} size="sm" />
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {s.average_rating != null ? `${s.average_rating} (${s.rated})` : 'بدون تقييم'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">عمليات النظافة</CardTitle>
            {canRate && <CardDescription>اضغط على النجوم لتقييم كل عامل ثم احفظ</CardDescription>}
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loading ? (
              <>
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </>
            ) : records.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                <Sparkles className="size-10 mx-auto mb-3 opacity-40" />
                <p>لا توجد عمليات نظافة</p>
              </div>
            ) : (
              records.map((record) => {
                const dirty = !!drafts[record.id]
                return (
                  <div key={record.id} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-muted px-2 py-0.5 text-sm font-bold text-foreground">
                          شقة {record.room?.number ?? '-'}
                        </span>
                        {record.recorder && <span className="text-muted-foreground text-xs">سجّلها {record.recorder.name}</span>}
                      </div>
                      <span className="text-muted-foreground text-xs tabular-nums">{formatDateTime(record.cleaned_at)}</span>
                    </div>
                    <div className="mt-3 flex flex-col gap-1.5">
                      {record.staff.map((member) => (
                        <div key={member.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm text-foreground">{member.name}</span>
                          <StarRating
                            value={ratingOf(record, member)}
                            size="sm"
                            onChange={
                              canRate
                                ? (v) => setDrafts((prev) => ({ ...prev, [record.id]: { ...prev[record.id], [member.id]: v } }))
                                : undefined
                            }
                          />
                        </div>
                      ))}
                    </div>
                    {record.notes && <p className="text-muted-foreground text-xs mt-2 border-t border-border pt-2">{record.notes}</p>}
                    {canRate && dirty && (
                      <div className="mt-3 flex justify-end">
                        <Button size="sm" onClick={() => saveRatings(record)} disabled={savingId !== null}>
                          {savingId === record.id ? <Loader2 className="animate-spin" /> : <Save />}
                          حفظ التقييم
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })
            )}

            {lastPage > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                  <ChevronRight />
                  السابق
                </Button>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {page} / {lastPage}
                </span>
                <Button variant="outline" size="sm" disabled={page >= lastPage || loading} onClick={() => setPage((p) => p + 1)}>
                  التالي
                  <ChevronLeft />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
