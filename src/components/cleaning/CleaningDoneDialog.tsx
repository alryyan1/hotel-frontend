import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import apiClient from '@/api/axios'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import StarRating from './StarRating'

/** Permission (page path) that lets a supervisor rate cleaning staff */
export const CLEANING_RATE_PERMISSION = '/cleaning/rate'

export interface CleaningStaffMember {
  id: number
  name: string
  phone?: string | null
  is_active: boolean
}

interface CleaningDoneDialogProps {
  room: { id: number; number: string } | null
  onOpenChange: (open: boolean) => void
  /** Called after the cleaning is saved (the room is available again) */
  onDone?: () => void
}

/**
 * "تمت النظافة": pick who cleaned the room; a supervisor also rates each of them.
 * Saving marks the room available and closes its pending cleaning alerts.
 */
export default function CleaningDoneDialog({ room, onOpenChange, onDone }: CleaningDoneDialogProps) {
  const { hasPermission } = useAuth()
  const canRate = hasPermission(CLEANING_RATE_PERMISSION)
  const [staff, setStaff] = useState<CleaningStaffMember[]>([])
  const [loadingStaff, setLoadingStaff] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [ratings, setRatings] = useState<Record<number, number | null>>({})
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!room) return
    setSelected([])
    setRatings({})
    setNotes('')
    setError('')
    setLoadingStaff(true)
    apiClient
      .get('/cleaning-staff', { params: { active: 1 } })
      .then(({ data }) => setStaff(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoadingStaff(false))
  }, [room?.id])

  const toggle = (id: number, checked: boolean) => {
    setError('')
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((s) => s !== id)))
  }

  const save = async () => {
    if (!room) return
    if (selected.length === 0) {
      setError('يرجى اختيار من قام بالنظافة')
      return
    }
    setSaving(true)
    try {
      await apiClient.post('/cleaning-records', {
        room_id: room.id,
        staff_ids: selected,
        ratings: canRate ? Object.fromEntries(selected.map((id) => [id, ratings[id] ?? null])) : undefined,
        notes: notes.trim() || null,
      })
      toast.success(`تم تسجيل نظافة الغرفة ${room.number} وأصبحت متاحة`)
      onOpenChange(false)
      onDone?.()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={!!room} onOpenChange={(open) => !saving && onOpenChange(open)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>تمت نظافة الغرفة {room?.number}</DialogTitle>
          <DialogDescription>
            اختر من قام بالنظافة{canRate ? ' وقيّم كل عامل' : ''}. ستصبح الغرفة متاحة بعد الحفظ.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div>
            <Label className="mb-2 block">عمّال النظافة</Label>
            {loadingStaff ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : staff.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                لا يوجد عمّال نظافة — أضفهم من الإعدادات ← عمّال النظافة
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {staff.map((member) => {
                  const isSelected = selected.includes(member.id)
                  return (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2"
                    >
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Checkbox checked={isSelected} onCheckedChange={(c) => toggle(member.id, c === true)} />
                        <span className="text-sm text-foreground">{member.name}</span>
                      </label>
                      {canRate && isSelected && (
                        <StarRating
                          value={ratings[member.id]}
                          onChange={(v) => setRatings((prev) => ({ ...prev, [member.id]: v }))}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {error && <p className="text-destructive text-xs mt-1">{error}</p>}
          </div>

          <div>
            <Label htmlFor="cleaning-notes" className="mb-2 block">ملاحظات (اختياري)</Label>
            <Textarea id="cleaning-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={save} disabled={saving || staff.length === 0}>
            {saving ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            تمت النظافة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
