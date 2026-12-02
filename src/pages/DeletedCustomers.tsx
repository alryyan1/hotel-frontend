import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { toast } from "sonner";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import apiClient from "../api/axios";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DeletedCustomer {
  id: number;
  name: string;
  phone?: string;
  national_id?: string;
  type?: "individual" | "company";
  deleted_at: string;
  reservations_count?: number;
}

interface PaginationMeta {
  current_page: number;
  last_page: number;
  total: number;
}

type PendingAction = { customer: DeletedCustomer; kind: "restore" | "force" } | null;

export default function DeletedCustomers() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<DeletedCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta>({ current_page: 1, last_page: 1, total: 0 });
  const [pending, setPending] = useState<PendingAction>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchTrashed = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await apiClient.get("/customers/trashed", {
        params: { page: currentPage, per_page: 20, ...(searchTerm && { search: searchTerm }) },
      });
      setCustomers(data.data ?? []);
      setMeta({
        current_page: data.current_page || 1,
        last_page: data.last_page || 1,
        total: data.total || 0,
      });
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setLoading(false);
    }
  }, [currentPage, searchTerm]);

  useEffect(() => {
    const timeout = setTimeout(fetchTrashed, 400);
    return () => clearTimeout(timeout);
  }, [fetchTrashed]);

  const confirmPending = async () => {
    if (!pending) return;
    const { customer, kind } = pending;
    try {
      setSubmitting(true);
      if (kind === "restore") {
        await apiClient.post(`/customers/${customer.id}/restore`);
        toast.success(`تم استرجاع العميل "${customer.name}" مع قيوده`);
      } else {
        await apiClient.delete(`/customers/${customer.id}/force`);
        toast.success(`تم الحذف النهائي للعميل "${customer.name}"`);
      }
      setPending(null);
      fetchTrashed();
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setSubmitting(false);
    }
  };

  const rowActions = (customer: DeletedCustomer) => (
    <div className="flex items-center justify-center gap-1">
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setPending({ customer, kind: "restore" })}>
        <Undo2 className="size-4" />
        استرجاع
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        title="حذف نهائي"
        aria-label="حذف نهائي"
        onClick={() => setPending({ customer, kind: "force" })}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );

  const typeBadge = (customer: DeletedCustomer) => (
    <Badge variant="outline">{customer.type === "company" ? "شركة" : "عميل عادي"}</Badge>
  );

  return (
    <div className="flex flex-col gap-4 p-1 sm:p-2">
      <PageHeader
        title={`العملاء المحذوفون (${meta.total})`}
        description="العملاء المحذوفون مع قيودهم — يمكن استرجاعهم في أي وقت"
        icon="🗑️"
        action={
          <Button variant="secondary" className="gap-1" onClick={() => navigate("/customers")}>
            <ArrowRight className="size-4" />
            العودة للعملاء
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-4 p-3 sm:p-6">
          <div className="relative">
            <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pr-9"
              placeholder="البحث بالاسم، الهاتف، أو الرقم الوطني..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          {loading && customers.length === 0 ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : customers.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
              <Trash2 className="size-10 opacity-40" />
              <p>لا يوجد عملاء محذوفون</p>
            </div>
          ) : (
            <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              {/* Phones: one card per customer */}
              <ul className="flex flex-col gap-2 md:hidden">
                {customers.map((customer) => (
                  <li key={customer.id} className="rounded-lg border border-border bg-card p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{customer.name}</span>
                      {typeBadge(customer)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {customer.phone && <span dir="ltr">{customer.phone}</span>}
                      <span>حُذف: {dayjs(customer.deleted_at).format("DD/MM/YYYY HH:mm")}</span>
                    </div>
                    <div className="mt-2">{rowActions(customer)}</div>
                  </li>
                ))}
              </ul>

              {/* Tablet / desktop: table */}
              <div className="hidden rounded-md border border-border md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-center">الاسم</TableHead>
                      <TableHead className="text-center">النوع</TableHead>
                      <TableHead className="text-center">الهاتف</TableHead>
                      <TableHead className="text-center">الرقم الوطني</TableHead>
                      <TableHead className="text-center">تاريخ الحذف</TableHead>
                      <TableHead className="text-center">الإجراءات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((customer) => (
                      <TableRow key={customer.id}>
                        <TableCell className="text-center font-medium">{customer.name}</TableCell>
                        <TableCell className="text-center">{typeBadge(customer)}</TableCell>
                        <TableCell className="text-center" dir="ltr">
                          {customer.phone ?? <span className="text-muted-foreground">غير محدد</span>}
                        </TableCell>
                        <TableCell className="text-center">
                          {customer.national_id ?? <span className="text-muted-foreground">غير محدد</span>}
                        </TableCell>
                        <TableCell className="text-center text-destructive">
                          {dayjs(customer.deleted_at).format("DD/MM/YYYY HH:mm")}
                        </TableCell>
                        <TableCell>{rowActions(customer)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {meta.last_page > 1 && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Button
                size="icon"
                variant="outline"
                aria-label="الصفحة السابقة"
                disabled={meta.current_page <= 1}
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              >
                <ChevronRight className="size-4" />
              </Button>
              <span>
                صفحة {meta.current_page} من {meta.last_page}
              </span>
              <Button
                size="icon"
                variant="outline"
                aria-label="الصفحة التالية"
                disabled={meta.current_page >= meta.last_page}
                onClick={() => setCurrentPage((p) => Math.min(p + 1, meta.last_page))}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && !submitting && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "restore" ? "استرجاع العميل" : "حذف نهائي"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "restore"
                ? `سيعود العميل "${pending?.customer.name}" إلى قائمة العملاء مع جميع قيوده في كشف الحساب.`
                : `سيتم حذف العميل "${pending?.customer.name}" نهائياً. لا يمكن التراجع عن هذا الإجراء.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.kind === "force" && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <p className="font-semibold">تنبيه: سيتم حذف ما يلي أيضاً</p>
              <ul className="mt-1 list-inside list-disc">
                {!!pending.customer.reservations_count && (
                  <li>
                    {pending.customer.reservations_count} حجز سابق للعميل
                  </li>
                )}
                <li>جميع قيود العميل في كشف الحساب (المديونيات والدفعات)</li>
              </ul>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>تراجع</AlertDialogCancel>
            <Button
              variant={pending?.kind === "force" ? "destructive" : "default"}
              className="gap-1"
              disabled={submitting}
              onClick={confirmPending}
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {pending?.kind === "restore" ? "استرجاع" : "حذف نهائي"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
