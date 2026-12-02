import { useState } from "react";
import { toast } from "sonner";
import { Info, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import apiClient from "@/api/axios";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { openShiftPdf, type CurrentShiftResponse } from "@/api/shifts";
import ShiftMethodTable from "./ShiftMethodTable";
import ShiftServicesTable from "./ShiftServicesTable";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: CurrentShiftResponse;
  onClosed: () => void;
}

export default function CloseShiftDialog({ open, onOpenChange, current, onClosed }: Props) {
  const { user } = useAuth();
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const handleClose = async () => {
    if (!current.shift) return;
    setSaving(true);
    try {
      await apiClient.post(`/shifts/${current.shift.id}/close`, { notes: notes || null });
      toast.success("تم إغلاق الوردية");
      const shiftId = current.shift.id;
      setNotes("");
      onOpenChange(false);
      onClosed();
      openShiftPdf(shiftId);
    } catch {
      // apiClient already shows an error toast
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-[calc(100%-2rem)] md:max-w-4xl">
        <DialogHeader>
          <DialogTitle>إغلاق الوردية #{current.shift?.id}</DialogTitle>
          <DialogDescription>
            تُحسب المبالغ المستلمة فعلاً فقط، وقيمة الحجوزات غير المدفوعة لا تدخل في الوردية.
          </DialogDescription>
        </DialogHeader>

        {/* Closing someone else's shift: make it clear the close is recorded under this user */}
        {current.shift && user && current.shift.opened_by !== user.id && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 p-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              هذه الوردية فتحها <b>{current.shift.opener?.name ?? "مستخدم آخر"}</b>، وسيتم تسجيل
              الإغلاق باسمك (<b>{user.name}</b>).
            </span>
          </div>
        )}

        {current.summary && (
          <>
            <ShiftMethodTable summary={current.summary} />
            {current.summary.services_breakdown && current.summary.services_breakdown.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">الخدمات</h3>
                <ShiftServicesTable services={current.summary.services_breakdown} />
              </section>
            )}
          </>
        )}

        <div className="space-y-1">
          <Label htmlFor="shift-notes">ملاحظات</Label>
          <Textarea id="shift-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={handleClose} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? "جارٍ الإغلاق..." : "إغلاق الوردية وطباعة التقرير"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
