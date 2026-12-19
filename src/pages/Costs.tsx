import { useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { Check, Download, Loader2, Pencil, Plus, Receipt, Search, Tags, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import apiClient from '@/api/axios'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SectionHeader, StatTile } from '@/components/ui/section-header'
import CostFormDialog from '@/components/finance/CostFormDialog'
import ConfirmDialog from '@/components/finance/ConfirmDialog'
import { formatMoney, methodLabels, type Cost, type CostCategory } from '@/components/finance/finance'
import { saveBlob, XLSX_TYPE } from '@/lib/download'

const ALL = 'all'

/** المصاريف: hotel expenses with categories, filters and Excel export. */
export default function Costs() {
  const [costs, setCosts] = useState<Cost[]>([])
  const [categories, setCategories] = useState<CostCategory[]>([])
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState(ALL)
  // No date range by default: every expense is listed until a range is picked
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Cost | null>(null)
  const [deleting, setDeleting] = useState<Cost | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [exporting, setExporting] = useState(false)

  const fetchCosts = async () => {
    try {
      const { data } = await apiClient.get('/costs')
      setCosts(data?.data ?? data ?? [])
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoading(false)
    }
  }

  const fetchCategories = async () => {
    try {
      const { data } = await apiClient.get('/cost-categories')
      setCategories(data?.data ?? data ?? [])
    } catch {
      // apiClient's interceptor already toasts the error
    }
  }

  useEffect(() => {
    fetchCosts()
    fetchCategories()
  }, [])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return costs
      .filter((c) => {
        const day = dayjs(c.date).format('YYYY-MM-DD')
        if (dateFrom && day < dateFrom) return false
        if (dateTo && day > dateTo) return false
        if (categoryId !== ALL && String(c.cost_category_id) !== categoryId) return false
        if (!term) return true
        return [c.description, c.cost_category?.name, c.notes].some((v) => (v ?? '').toLowerCase().includes(term))
      })
      .sort((a, b) => dayjs(b.date).valueOf() - dayjs(a.date).valueOf() || b.id - a.id)
  }, [costs, search, categoryId, dateFrom, dateTo])

  const total = filtered.reduce((sum, c) => sum + Number(c.amount || 0), 0)
  const byMethod = (method: string) =>
    filtered.filter((c) => c.payment_method === method).reduce((sum, c) => sum + Number(c.amount || 0), 0)
  const hasFilters = !!search || categoryId !== ALL || !!dateFrom || !!dateTo

  const openForm = (cost: Cost | null) => {
    setEditing(cost)
    setFormOpen(true)
  }

  const remove = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiClient.delete(`/costs/${deleting.id}`)
      toast.success('تم حذف المصروف')
      setDeleting(null)
      fetchCosts()
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setDeleteBusy(false)
    }
  }

  const exportExcel = async () => {
    setExporting(true)
    try {
      const response = await apiClient.get('/costs/export/excel', {
        params: { date_from: dateFrom || undefined, date_to: dateTo || undefined },
        responseType: 'blob',
      })
      saveBlob(response.data, `costs_${dateFrom || 'all'}_${dateTo || dayjs().format('YYYY-MM-DD')}.xlsx`, XLSX_TYPE)
      toast.success('تم تصدير المصروفات')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 p-2 sm:p-4">
      <SectionHeader
        title="المصاريف"
        description="تسجيل مصروفات الفندق وتصنيفها"
        icon={<Receipt />}
        actions={
          <>
            <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
              <Tags />
              الفئات
            </Button>
            <Button variant="outline" onClick={exportExcel} disabled={exporting}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />}
              Excel
            </Button>
            <Button onClick={() => openForm(null)}>
              <Plus />
              مصروف جديد
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="إجمالي المصروفات" value={loading ? '—' : formatMoney(total)} hint="ج.س — حسب الفلاتر" />
        <StatTile label="عدد المصروفات" value={loading ? '—' : filtered.length} hint={`من أصل ${costs.length}`} />
        <StatTile label="نقدي" value={loading ? '—' : formatMoney(byMethod('cash'))} hint="ج.س" />
        <StatTile label="بنكك" value={loading ? '—' : formatMoney(byMethod('bankak'))} hint="ج.س" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Label htmlFor="cost-search" className="mb-1.5 block text-xs text-muted-foreground">بحث</Label>
          <Search className="pointer-events-none absolute bottom-2.5 start-3 size-4 text-muted-foreground" />
          <Input
            id="cost-search"
            className="ps-9"
            value={search}
            placeholder="الوصف، الفئة، الملاحظات"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">الفئة</Label>
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>كل الفئات</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="cost-from" className="mb-1.5 block text-xs text-muted-foreground">من تاريخ</Label>
          <Input id="cost-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="cost-to" className="mb-1.5 block text-xs text-muted-foreground">إلى تاريخ</Label>
          <Input id="cost-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <Receipt className="size-10 mx-auto mb-3 opacity-40" />
              <p>{hasFilters ? 'لا توجد مصروفات تطابق البحث أو الفترة المحددة' : 'لا توجد مصروفات بعد'}</p>
              {hasFilters && (
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => {
                    setSearch('')
                    setCategoryId(ALL)
                    setDateFrom('')
                    setDateTo('')
                  }}
                >
                  مسح الفلاتر
                </Button>
              )}
              {!hasFilters && (
                <Button className="mt-4" onClick={() => openForm(null)}>
                  <Plus />
                  إضافة مصروف
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Phones: one card per expense */}
              <ul className="flex flex-col divide-y divide-border md:hidden">
                {filtered.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground">{c.description}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="tabular-nums">{dayjs(c.date).format('DD/MM/YYYY')}</span>
                        {c.cost_category && <Badge variant="secondary">{c.cost_category.name}</Badge>}
                        {c.payment_method && <Badge variant="outline">{methodLabels[c.payment_method]}</Badge>}
                      </div>
                      {c.notes && <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{c.notes}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-bold tabular-nums">{formatMoney(c.amount)}</span>
                      <div className="flex">
                        <Button size="icon" variant="ghost" aria-label={`تعديل ${c.description}`} onClick={() => openForm(c)}>
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" className="text-destructive" aria-label={`حذف ${c.description}`} onClick={() => setDeleting(c)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Tablets and up: table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-start">التاريخ</TableHead>
                      <TableHead className="text-start">الوصف</TableHead>
                      <TableHead className="text-start">الفئة</TableHead>
                      <TableHead className="text-start">طريقة الدفع</TableHead>
                      <TableHead className="text-start">المبلغ (ج.س)</TableHead>
                      <TableHead className="text-start">ملاحظات</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="tabular-nums">{dayjs(c.date).format('DD/MM/YYYY')}</TableCell>
                        <TableCell className="font-medium">{c.description}</TableCell>
                        <TableCell>{c.cost_category ? <Badge variant="secondary">{c.cost_category.name}</Badge> : '—'}</TableCell>
                        <TableCell>{c.payment_method ? methodLabels[c.payment_method] : '—'}</TableCell>
                        <TableCell className="font-semibold tabular-nums">{formatMoney(c.amount)}</TableCell>
                        <TableCell className="max-w-48 truncate text-muted-foreground">{c.notes || '—'}</TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <Button size="icon" variant="ghost" aria-label={`تعديل ${c.description}`} onClick={() => openForm(c)}>
                              <Pencil />
                            </Button>
                            <Button size="icon" variant="ghost" className="text-destructive" aria-label={`حذف ${c.description}`} onClick={() => setDeleting(c)}>
                              <Trash2 />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <CostFormDialog
        open={formOpen}
        cost={editing}
        categories={categories}
        onOpenChange={setFormOpen}
        onSaved={fetchCosts}
        onCategoryAdded={fetchCategories}
      />

      <ConfirmDialog
        open={!!deleting}
        title="حذف المصروف"
        description={`سيُحذف "${deleting?.description ?? ''}" بمبلغ ${formatMoney(deleting?.amount)} ج.س نهائياً.`}
        busy={deleteBusy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />

      <CategoriesDialog
        open={categoriesOpen}
        categories={categories}
        onOpenChange={setCategoriesOpen}
        onChanged={() => {
          fetchCategories()
          fetchCosts()
        }}
      />
    </div>
  )
}

/** Add, rename and delete expense categories. */
function CategoriesDialog({
  open,
  categories,
  onOpenChange,
  onChanged,
}: {
  open: boolean
  categories: CostCategory[]
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null)
  const [deleting, setDeleting] = useState<CostCategory | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (key: string, request: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await request()
      toast.success(message)
      onChanged()
      return true
    } catch {
      return false
    } finally {
      setBusy(null)
    }
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (await run('add', () => apiClient.post('/cost-categories', { name: name.trim() }), 'تمت إضافة الفئة')) setName('')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>فئات المصروفات</DialogTitle>
          <DialogDescription>تُستخدم لتصنيف المصروفات وتصفيتها</DialogDescription>
        </DialogHeader>

        <form onSubmit={add} className="flex gap-2">
          <Input value={name} placeholder="اسم الفئة" aria-label="اسم الفئة" onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={busy !== null || !name.trim()}>
            {busy === 'add' ? <Loader2 className="animate-spin" /> : <Plus />}
            إضافة
          </Button>
        </form>

        {categories.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">لا توجد فئات بعد</p>
        ) : (
          <ul className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {categories.map((c) =>
              editing?.id === c.id ? (
                <li key={c.id} className="flex gap-1 p-2">
                  <Input value={editing.name} aria-label="اسم الفئة" onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  <Button
                    size="icon"
                    aria-label="حفظ"
                    disabled={busy !== null || !editing.name.trim()}
                    onClick={async () => {
                      if (await run(`edit-${c.id}`, () => apiClient.put(`/cost-categories/${c.id}`, { name: editing.name.trim() }), 'تم حفظ الفئة')) {
                        setEditing(null)
                      }
                    }}
                  >
                    {busy === `edit-${c.id}` ? <Loader2 className="animate-spin" /> : <Check />}
                  </Button>
                  <Button size="icon" variant="outline" aria-label="إلغاء" onClick={() => setEditing(null)}>
                    <X />
                  </Button>
                </li>
              ) : (
                <li key={c.id} className="flex items-center gap-1 px-3 py-1.5">
                  <span className="flex-1 text-sm text-foreground">{c.name}</span>
                  <Button size="icon" variant="ghost" aria-label={`تعديل ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}>
                    <Pencil />
                  </Button>
                  <Button size="icon" variant="ghost" className="text-destructive" aria-label={`حذف ${c.name}`} onClick={() => setDeleting(c)}>
                    <Trash2 />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}

        <ConfirmDialog
          open={!!deleting}
          title="حذف الفئة"
          description={`ستُحذف الفئة "${deleting?.name ?? ''}". المصروفات التابعة لها تبقى بدون فئة.`}
          busy={busy === 'del'}
          onConfirm={async () => {
            if (deleting && (await run('del', () => apiClient.delete(`/cost-categories/${deleting.id}`), 'تم حذف الفئة'))) {
              setDeleting(null)
            }
          }}
          onCancel={() => setDeleting(null)}
        />
      </DialogContent>
    </Dialog>
  )
}
