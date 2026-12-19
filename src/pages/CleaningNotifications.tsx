import { useEffect, useState } from 'react'
import { BellRing, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Sparkles, User, X } from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import apiClient from '@/api/axios'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import CleaningDoneDialog from '@/components/cleaning/CleaningDoneDialog'
import CleaningSectionHeader, { StatTile } from '@/components/cleaning/CleaningSectionHeader'

type Status = 'pending' | 'completed' | 'dismissed'
type Filter = Status | 'all'

interface CleaningNotification {
  id: number
  room_id: number
  reservation_id: number | null
  type: 'checkout' | 'periodic'
  status: Status
  notes: string | null
  notified_at: string | null
  completed_at: string | null
  created_at: string
  room?: { id: number; number: string; floor?: { name: string } }
  reservation?: { id: number; customer?: { name: string } }
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'pending', label: 'قيد الانتظار' },
  { key: 'completed', label: 'مكتملة' },
  { key: 'dismissed', label: 'ملغاة' },
  { key: 'all', label: 'الكل' },
]

const TYPE_LABEL: Record<CleaningNotification['type'], string> = {
  checkout: 'بعد المغادرة',
  periodic: 'دوري (كل يومين)',
}

const STATUS_BADGE: Record<Status, { label: string; variant: 'secondary' | 'success' | 'outline' }> = {
  pending: { label: 'قيد الانتظار', variant: 'secondary' },
  completed: { label: 'مكتملة', variant: 'success' },
  dismissed: { label: 'ملغاة', variant: 'outline' },
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = dayjs(value)
  return `${d.format('DD/MM/YYYY hh:mm')} ${d.hour() < 12 ? 'ص' : 'م'}`
}

/** تنبيهات النظافة: apartments waiting to be cleaned (after checkout / periodic). */
export default function CleaningNotifications() {
  const [filter, setFilter] = useState<Filter>('pending')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [notifications, setNotifications] = useState<CleaningNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState<{ pending: number; completedToday: number } | null>(null)
  const [cleaningRoom, setCleaningRoom] = useState<{ id: number; number: string } | null>(null)
  const [dismissing, setDismissing] = useState<CleaningNotification | null>(null)
  const [dismissBusy, setDismissBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [listRes, countRes] = await Promise.all([
        apiClient.get('/cleaning-notifications', { params: { status: filter, page } }),
        apiClient.get('/cleaning-notifications/count'),
      ])
      setNotifications(listRes.data?.data ?? [])
      setLastPage(listRes.data?.last_page ?? 1)
      setCounts({ pending: countRes.data?.count ?? 0, completedToday: countRes.data?.completed_today ?? 0 })
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [filter, page])

  const dismiss = async () => {
    if (!dismissing) return
    setDismissBusy(true)
    try {
      await apiClient.post(`/cleaning-notifications/${dismissing.id}/dismiss`)
      toast.success('تم إلغاء التنبيه')
      setDismissing(null)
      await load()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setDismissBusy(false)
    }
  }

  const roomLabel = (n: CleaningNotification) => n.room?.number ?? `#${n.room_id}`

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <CleaningSectionHeader
        title="تنبيهات النظافة"
        description="الشقق التي تنتظر النظافة بعد المغادرة أو النظافة الدورية"
        icon={<BellRing />}
      />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <StatTile label="بانتظار النظافة" value={counts ? counts.pending : '—'} />
        <StatTile label="تمت نظافتها اليوم" value={counts ? counts.completedToday : '—'} />
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1 w-fit max-w-full">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => {
              setFilter(f.key)
              setPage(1)
            }}
            className={cn(
              'shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              filter === f.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {f.label}
            {f.key === 'pending' && counts && counts.pending > 0 && (
              <span className="ms-1.5 rounded-full bg-destructive px-1.5 text-xs text-white tabular-nums">{counts.pending}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Sparkles className="size-10 mx-auto mb-3 opacity-40" />
            <p>{filter === 'pending' ? 'لا توجد شقق بانتظار النظافة' : 'لا توجد تنبيهات'}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {notifications.map((n) => {
            const status = STATUS_BADGE[n.status]
            return (
              <div key={n.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-muted-foreground text-xs">شقة</p>
                    <p className="text-2xl font-bold text-foreground leading-none mt-1">{roomLabel(n)}</p>
                    {n.room?.floor && <p className="text-muted-foreground text-xs mt-1">{n.room.floor.name}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={status.variant}>{status.label}</Badge>
                    <Badge variant="outline">{TYPE_LABEL[n.type] ?? n.type}</Badge>
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-sm">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <User className="size-3.5" />
                    {n.reservation?.customer?.name ?? 'بدون حجز'}
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <CalendarClock className="size-3.5" />
                    {formatDate(n.notified_at || n.created_at)}
                  </span>
                  {n.status === 'completed' && n.completed_at && (
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <CheckCircle2 className="size-3.5" />
                      اكتملت {formatDate(n.completed_at)}
                    </span>
                  )}
                  {n.notes && <p className="text-muted-foreground text-xs mt-1">{n.notes}</p>}
                </div>

                {n.status === 'pending' && (
                  <div className="mt-auto flex gap-2 pt-1">
                    <Button className="flex-1" size="sm" onClick={() => setCleaningRoom({ id: n.room_id, number: roomLabel(n) })}>
                      <CheckCircle2 />
                      تمت النظافة
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setDismissing(n)} aria-label={`إلغاء تنبيه الشقة ${roomLabel(n)}`}>
                      <X />
                      إلغاء
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-2">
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

      {/* Recording the cleaning (who cleaned, rating) also completes the room's pending alerts */}
      <CleaningDoneDialog room={cleaningRoom} onOpenChange={(open) => !open && setCleaningRoom(null)} onDone={load} />

      <AlertDialog open={!!dismissing} onOpenChange={(open) => !open && !dismissBusy && setDismissing(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>إلغاء تنبيه النظافة</AlertDialogTitle>
            <AlertDialogDescription>
              سيُلغى تنبيه الشقة {dismissing ? roomLabel(dismissing) : ''} دون تسجيل نظافة. هل تريد المتابعة؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dismissBusy}>رجوع</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                dismiss()
              }}
              disabled={dismissBusy}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {dismissBusy && <Loader2 className="animate-spin" />}
              إلغاء التنبيه
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
