import { useState } from 'react'
import { LogIn, LogOut, Loader2, Plus, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import apiClient from '@/api/axios'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export interface ReservationGuest {
  id: number
  reservation_id: number
  name: string
  phone?: string | null
  checked_in_at?: string | null
  checked_out_at?: string | null
  stay_status: 'not_arrived' | 'in_house' | 'departed'
}

interface GuestsReservation {
  id: number
  status: string
  customer?: { name: string; guests?: { name: string; phone?: string | null }[] } | null
  guests?: ReservationGuest[]
}

interface ReservationGuestsDialogProps<R extends GuestsReservation> {
  reservation: R | null
  onOpenChange: (open: boolean) => void
  /** Called with the reservation returned by the API after any change */
  onUpdated: (reservation: R) => void
  /** The last in-house guest leaves through the reservation's own check-out */
  onRequestReservationCheckout: (reservation: R) => void
}

const statusBadge: Record<ReservationGuest['stay_status'], { label: string; variant: 'outline' | 'success' | 'secondary' }> = {
  not_arrived: { label: 'لم يصل', variant: 'outline' },
  in_house: { label: 'مقيم', variant: 'success' },
  departed: { label: 'غادر', variant: 'secondary' },
}

const formatTime = (value?: string | null) => {
  if (!value) return null
  const d = dayjs(value)
  return `${d.format('DD/MM hh:mm')} ${d.hour() < 12 ? 'ص' : 'م'}`
}

export default function ReservationGuestsDialog<R extends GuestsReservation>({
  reservation,
  onOpenChange,
  onUpdated,
  onRequestReservationCheckout,
}: ReservationGuestsDialogProps<R>) {
  const [busy, setBusy] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [nameError, setNameError] = useState('')

  const guests = reservation?.guests ?? []
  const isActive = !!reservation && !['cancelled', 'checked_out'].includes(reservation.status)
  const isCheckedIn = reservation?.status === 'checked_in'
  const inHouseCount = guests.filter((g) => g.stay_status === 'in_house').length
  // The company's guest list, minus those already in this reservation
  const companyGuests = (reservation?.customer?.guests ?? []).filter(
    (cg) => !guests.some((g) => g.name.trim().toLowerCase() === cg.name.trim().toLowerCase()),
  )
  const datalistId = `company-guests-${reservation?.id ?? 0}`

  const run = async (key: string, request: () => Promise<{ data: R }>, success: string) => {
    setBusy(key)
    try {
      const { data } = await request()
      onUpdated(data)
      toast.success(success)
      return true
    } catch {
      // apiClient's interceptor already toasts the error
      return false
    } finally {
      setBusy(null)
    }
  }

  const addGuest = async () => {
    if (!reservation) return
    if (!newName.trim()) {
      setNameError('يرجى إدخال اسم النزيل')
      return
    }
    const ok = await run(
      'add',
      () => apiClient.post(`/reservations/${reservation.id}/guests`, { name: newName.trim(), phone: newPhone.trim() || null }),
      'تمت إضافة النزيل',
    )
    if (ok) {
      setNewName('')
      setNewPhone('')
    }
  }

  const checkOutGuest = (guest: ReservationGuest) => {
    if (!reservation) return
    if (inHouseCount <= 1) {
      onRequestReservationCheckout(reservation)
      return
    }
    run(`out-${guest.id}`, () => apiClient.post(`/reservations/${reservation.id}/guests/${guest.id}/check-out`), `تم تسجيل مغادرة ${guest.name}`)
  }

  return (
    <Dialog open={!!reservation} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>نزلاء الحجز #{reservation?.id}</DialogTitle>
          <DialogDescription>
            {reservation?.customer?.name}
            {guests.length > 1 && ' — كل نزيل يسجّل وصوله ومغادرته بشكل منفصل، والحساب موحّد على الشركة'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {guests.length === 0 && (
            <p className="text-muted-foreground text-sm text-center py-4">لا يوجد نزلاء مسجلون لهذا الحجز</p>
          )}

          {guests.map((guest) => {
            const badge = statusBadge[guest.stay_status]
            const isLastInHouse = guest.stay_status === 'in_house' && inHouseCount <= 1
            return (
              <div key={guest.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3">
                <UserRound className="size-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-[8rem]">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{guest.name}</span>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </div>
                  <div className="text-muted-foreground text-xs mt-0.5 flex flex-wrap gap-x-3">
                    {guest.phone && <span dir="ltr">{guest.phone}</span>}
                    {guest.checked_in_at && <span>وصول: {formatTime(guest.checked_in_at)}</span>}
                    {guest.checked_out_at && <span>مغادرة: {formatTime(guest.checked_out_at)}</span>}
                  </div>
                </div>

                {isCheckedIn && guest.stay_status === 'not_arrived' && (
                  <Button
                    size="xs"
                    variant="success"
                    disabled={busy !== null}
                    onClick={() =>
                      run(`in-${guest.id}`, () => apiClient.post(`/reservations/${reservation!.id}/guests/${guest.id}/check-in`), `تم تسجيل وصول ${guest.name}`)
                    }
                  >
                    {busy === `in-${guest.id}` ? <Loader2 className="animate-spin" /> : <LogIn />}
                    وصول
                  </Button>
                )}

                {isCheckedIn && guest.stay_status === 'in_house' && (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy !== null}
                    title={isLastInHouse ? 'آخر نزيل مقيم — سيتم تسجيل مغادرة الحجز' : undefined}
                    onClick={() => checkOutGuest(guest)}
                  >
                    {busy === `out-${guest.id}` ? <Loader2 className="animate-spin" /> : <LogOut />}
                    {isLastInHouse ? 'مغادرة الحجز' : 'مغادرة'}
                  </Button>
                )}

                {isActive && guest.stay_status === 'not_arrived' && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="text-destructive"
                    aria-label={`حذف ${guest.name}`}
                    disabled={busy !== null}
                    onClick={() =>
                      run(`del-${guest.id}`, () => apiClient.delete(`/reservations/${reservation!.id}/guests/${guest.id}`), 'تم حذف النزيل')
                    }
                  >
                    {busy === `del-${guest.id}` ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  </Button>
                )}
              </div>
            )
          })}

          {!isCheckedIn && isActive && guests.length > 1 && (
            <p className="text-muted-foreground text-xs">
              يتم تسجيل وصول أول النزلاء من زر "تسجيل الوصول" للحجز، ثم يسجّل الباقون وصولهم من هنا.
            </p>
          )}
        </div>

        {isActive && (
          <div className="border-t border-border pt-3">
            <p className="text-sm font-medium mb-2">إضافة نزيل</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                <Input
                  value={newName}
                  list={datalistId}
                  placeholder="اختر من نزلاء الشركة أو اكتب اسماً"
                  onChange={(e) => {
                    const name = e.target.value
                    setNewName(name)
                    setNameError('')
                    const match = companyGuests.find((cg) => cg.name === name)
                    if (match?.phone && !newPhone) setNewPhone(match.phone)
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && addGuest()}
                />
                <datalist id={datalistId}>
                  {companyGuests.map((cg) => (
                    <option key={cg.name} value={cg.name} />
                  ))}
                </datalist>
                {nameError && <p className="text-destructive text-xs mt-1">{nameError}</p>}
              </div>
              <Input
                className="sm:w-36"
                dir="ltr"
                value={newPhone}
                placeholder="الهاتف (اختياري)"
                onChange={(e) => setNewPhone(e.target.value)}
              />
              <Button onClick={addGuest} disabled={busy !== null}>
                {busy === 'add' ? <Loader2 className="animate-spin" /> : <Plus />}
                إضافة
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
