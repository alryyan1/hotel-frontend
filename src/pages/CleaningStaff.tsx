import { useEffect, useState } from 'react'
import { Check, Loader2, Pencil, Phone, Plus, Power, Trash2, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import apiClient from '@/api/axios'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import type { CleaningStaffMember } from '@/components/cleaning/CleaningDoneDialog'
import CleaningSectionHeader, { StatTile } from '@/components/cleaning/CleaningSectionHeader'

/** النظافة → عمّال النظافة: the names offered when marking an apartment cleaned (managed by the supervisor). */
export default function CleaningStaff() {
  const [staff, setStaff] = useState<CleaningStaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [nameError, setNameError] = useState('')
  const [editing, setEditing] = useState<{ id: number; name: string; phone: string } | null>(null)
  const [removing, setRemoving] = useState<CleaningStaffMember | null>(null)

  const load = async () => {
    try {
      const { data } = await apiClient.get('/cleaning-staff')
      setStaff(Array.isArray(data) ? data : [])
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const run = async (key: string, request: () => Promise<unknown>, success: string) => {
    setBusy(key)
    try {
      await request()
      toast.success(success)
      await load()
      return true
    } catch {
      return false
    } finally {
      setBusy(null)
    }
  }

  const add = async () => {
    if (!name.trim()) {
      setNameError('يرجى إدخال اسم العامل')
      return
    }
    const ok = await run('add', () => apiClient.post('/cleaning-staff', { name: name.trim(), phone: phone.trim() || null }), 'تمت إضافة العامل')
    if (ok) {
      setName('')
      setPhone('')
    }
  }

  const saveEdit = async () => {
    if (!editing || !editing.name.trim()) return
    const ok = await run(
      `edit-${editing.id}`,
      () => apiClient.put(`/cleaning-staff/${editing.id}`, { name: editing.name.trim(), phone: editing.phone.trim() || null }),
      'تم حفظ التعديل',
    )
    if (ok) setEditing(null)
  }

  const remove = async () => {
    if (!removing) return
    setBusy(`del-${removing.id}`)
    try {
      const { data } = await apiClient.delete(`/cleaning-staff/${removing.id}`)
      toast.success(data?.message ?? 'تم الحذف')
      setRemoving(null)
      await load()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setBusy(null)
    }
  }

  const activeCount = staff.filter((m) => m.is_active).length

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <CleaningSectionHeader title="عمّال النظافة" description="إضافة وتعديل عمّال النظافة الذين يُختارون عند تسجيل النظافة" icon={<Users />} />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <StatTile label="عمّال نشطون" value={loading ? '—' : activeCount} />
        <StatTile label="موقوفون" value={loading ? '—' : staff.length - activeCount} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">إضافة عامل</CardTitle>
            <CardDescription>يظهر في قائمة "تمت النظافة" فور إضافته</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <div>
                <Label htmlFor="staff-name" className="mb-1.5 block">الاسم</Label>
                <Input
                  id="staff-name"
                  value={name}
                  placeholder="اسم العامل"
                  aria-invalid={!!nameError}
                  onChange={(e) => {
                    setName(e.target.value)
                    setNameError('')
                  }}
                />
                {nameError && <p className="text-destructive text-xs mt-1">{nameError}</p>}
              </div>
              <div>
                <Label htmlFor="staff-phone" className="mb-1.5 block">الهاتف (اختياري)</Label>
                <Input id="staff-phone" dir="ltr" value={phone} placeholder="09xxxxxxxx" onChange={(e) => setPhone(e.target.value)} />
              </div>
              <Button type="submit" disabled={busy !== null}>
                {busy === 'add' ? <Loader2 className="animate-spin" /> : <Plus />}
                إضافة
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">قائمة العمّال ({staff.length})</CardTitle>
            <CardDescription>العامل الذي له سجل نظافة يُوقَف بدل حذفه، ويمكن إعادة تفعيله لاحقاً.</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : staff.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                <Users className="size-10 mx-auto mb-3 opacity-40" />
                <p>لا يوجد عمّال نظافة بعد</p>
              </div>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {staff.map((member) =>
                  editing?.id === member.id ? (
                    <li key={member.id} className="flex flex-col sm:flex-row gap-2 py-3">
                      <Input className="flex-1" value={editing.name} aria-label="الاسم" onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                      <Input className="sm:w-40" dir="ltr" value={editing.phone} aria-label="الهاتف" onChange={(e) => setEditing({ ...editing, phone: e.target.value })} />
                      <div className="flex gap-1">
                        <Button size="icon" aria-label="حفظ" onClick={saveEdit} disabled={busy !== null || !editing.name.trim()}>
                          {busy === `edit-${member.id}` ? <Loader2 className="animate-spin" /> : <Check />}
                        </Button>
                        <Button size="icon" variant="outline" aria-label="إلغاء" onClick={() => setEditing(null)}>
                          <X />
                        </Button>
                      </div>
                    </li>
                  ) : (
                    <li key={member.id} className={cn('flex items-center gap-3 py-3', !member.is_active && 'opacity-60')}>
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold text-foreground">
                        {member.name.trim().charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground truncate">{member.name}</p>
                        {member.phone && (
                          <p className="flex items-center gap-1 text-muted-foreground text-xs">
                            <Phone className="size-3" />
                            <span dir="ltr">{member.phone}</span>
                          </p>
                        )}
                      </div>
                      <Badge variant={member.is_active ? 'success' : 'secondary'}>{member.is_active ? 'نشط' : 'موقوف'}</Badge>
                      <div className="flex">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`تعديل ${member.name}`}
                          onClick={() => setEditing({ id: member.id, name: member.name, phone: member.phone ?? '' })}
                        >
                          <Pencil />
                        </Button>
                        {member.is_active ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive"
                            aria-label={`حذف ${member.name}`}
                            disabled={busy !== null}
                            onClick={() => setRemoving(member)}
                          >
                            <Trash2 />
                          </Button>
                        ) : (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`تفعيل ${member.name}`}
                            disabled={busy !== null}
                            onClick={() => run(`on-${member.id}`, () => apiClient.put(`/cleaning-staff/${member.id}`, { is_active: true }), 'تم تفعيل العامل')}
                          >
                            {busy === `on-${member.id}` ? <Loader2 className="animate-spin" /> : <Power />}
                          </Button>
                        )}
                      </div>
                    </li>
                  ),
                )}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && busy === null && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف {removing?.name}</AlertDialogTitle>
            <AlertDialogDescription>
              إذا كان للعامل سجلات نظافة سابقة فسيُوقَف فقط ويبقى في السجل، وإلا سيُحذف نهائياً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>رجوع</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                remove()
              }}
              disabled={busy !== null}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {busy?.startsWith('del-') && <Loader2 className="animate-spin" />}
              حذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
