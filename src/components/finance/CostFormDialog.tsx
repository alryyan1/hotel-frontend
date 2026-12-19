import { useEffect, useState } from 'react'
import dayjs from 'dayjs'
import { Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import apiClient from '@/api/axios'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { COST_METHODS, type Cost, type CostCategory } from './finance'

const NONE = 'none'

interface CostFormDialogProps {
  open: boolean
  /** The expense being edited; null/undefined to add a new one */
  cost?: Cost | null
  categories: CostCategory[]
  onOpenChange: (open: boolean) => void
  onSaved: () => void
  /** Called after a category is added from inside the form */
  onCategoryAdded?: (category: CostCategory) => void
}

const emptyForm = () => ({
  description: '',
  amount: '',
  date: dayjs().format('YYYY-MM-DD'),
  cost_category_id: NONE,
  payment_method: NONE,
  notes: '',
})

/** Add / edit an expense, with an inline "new category" shortcut. */
export default function CostFormDialog({ open, cost, categories, onOpenChange, onSaved, onCategoryAdded }: CostFormDialogProps) {
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [newCategory, setNewCategory] = useState<string | null>(null)
  const [addingCategory, setAddingCategory] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setNewCategory(null)
    setForm(
      cost
        ? {
            description: cost.description ?? '',
            amount: String(cost.amount ?? ''),
            date: cost.date ? dayjs(cost.date).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'),
            cost_category_id: cost.cost_category_id ? String(cost.cost_category_id) : NONE,
            payment_method: cost.payment_method ?? NONE,
            notes: cost.notes ?? '',
          }
        : emptyForm(),
    )
  }, [open, cost])

  const set = (key: keyof ReturnType<typeof emptyForm>, value: string) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: '' }))
  }

  const addCategory = async () => {
    const name = newCategory?.trim()
    if (!name) return
    setAddingCategory(true)
    try {
      const { data } = await apiClient.post('/cost-categories', { name })
      toast.success('تمت إضافة الفئة')
      onCategoryAdded?.(data)
      set('cost_category_id', String(data.id))
      setNewCategory(null)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setAddingCategory(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.description.trim()) next.description = 'يرجى إدخال الوصف'
    if (!form.amount || Number(form.amount) <= 0) next.amount = 'يرجى إدخال مبلغ صحيح'
    if (!form.date) next.date = 'يرجى اختيار التاريخ'
    if (Object.keys(next).length) {
      setErrors(next)
      return
    }

    const payload = {
      description: form.description.trim(),
      amount: Number(form.amount),
      date: form.date,
      cost_category_id: form.cost_category_id === NONE ? null : Number(form.cost_category_id),
      payment_method: form.payment_method === NONE ? null : form.payment_method,
      notes: form.notes.trim() || null,
    }

    setSaving(true)
    try {
      if (cost) {
        await apiClient.put(`/costs/${cost.id}`, payload)
        toast.success('تم تحديث المصروف')
      } else {
        await apiClient.post('/costs', payload)
        toast.success('تمت إضافة المصروف')
      }
      onOpenChange(false)
      onSaved()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{cost ? 'تعديل مصروف' : 'إضافة مصروف'}</DialogTitle>
          <DialogDescription>المصروفات تُخصم من صافي الحسابات والوردية الحالية</DialogDescription>
        </DialogHeader>

        <form id="cost-form" onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <Label htmlFor="cost-description" className="mb-1.5 block">الوصف</Label>
            <Input
              id="cost-description"
              value={form.description}
              placeholder="مثال: فاتورة كهرباء"
              aria-invalid={!!errors.description}
              onChange={(e) => set('description', e.target.value)}
            />
            {errors.description && <p className="text-destructive text-xs mt-1">{errors.description}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cost-amount" className="mb-1.5 block">المبلغ (ج.س)</Label>
              <Input
                id="cost-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                dir="ltr"
                value={form.amount}
                placeholder="0"
                aria-invalid={!!errors.amount}
                onChange={(e) => set('amount', e.target.value)}
              />
              {errors.amount && <p className="text-destructive text-xs mt-1">{errors.amount}</p>}
            </div>
            <div>
              <Label htmlFor="cost-date" className="mb-1.5 block">التاريخ</Label>
              <Input
                id="cost-date"
                type="date"
                value={form.date}
                aria-invalid={!!errors.date}
                onChange={(e) => set('date', e.target.value)}
              />
              {errors.date && <p className="text-destructive text-xs mt-1">{errors.date}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <Label>الفئة</Label>
                {newCategory === null && (
                  <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setNewCategory('')}>
                    + فئة جديدة
                  </button>
                )}
              </div>
              {newCategory === null ? (
                <Select value={form.cost_category_id} onValueChange={(v) => set('cost_category_id', v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>بدون فئة</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="flex gap-1">
                  <Input
                    autoFocus
                    value={newCategory}
                    placeholder="اسم الفئة"
                    aria-label="اسم الفئة الجديدة"
                    onChange={(e) => setNewCategory(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addCategory()
                      }
                    }}
                  />
                  <Button type="button" size="icon" aria-label="إضافة الفئة" onClick={addCategory} disabled={addingCategory || !newCategory.trim()}>
                    {addingCategory ? <Loader2 className="animate-spin" /> : <Plus />}
                  </Button>
                  <Button type="button" size="icon" variant="outline" aria-label="إلغاء" onClick={() => setNewCategory(null)}>
                    <X />
                  </Button>
                </div>
              )}
            </div>
            <div>
              <Label className="mb-1.5 block">طريقة الدفع</Label>
              <Select value={form.payment_method} onValueChange={(v) => set('payment_method', v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>غير محدد</SelectItem>
                  {COST_METHODS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="cost-notes" className="mb-1.5 block">ملاحظات (اختياري)</Label>
            <Textarea id="cost-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            إلغاء
          </Button>
          <Button type="submit" form="cost-form" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            {cost ? 'حفظ التعديل' : 'إضافة'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
