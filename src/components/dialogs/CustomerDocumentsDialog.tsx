import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  CloudUpload,
  Download,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileImage,
  FileText,
  FolderOpen,
  Loader2,
  Trash2,
} from "lucide-react";
import apiClient from "@/api/axios";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface CustomerDocument {
  id: number;
  customer_id: number;
  original_name: string;
  mime_type?: string | null;
  size?: number | null;
  created_at: string;
  uploader?: { id: number; name: string } | null;
}

export const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx";

/** Upload several files for a customer in one request. Returns true on success. */
export async function uploadCustomerDocuments(
  customerId: number,
  files: FileList | File[],
): Promise<boolean> {
  const list = Array.from(files);
  if (list.length === 0) return false;
  const form = new FormData();
  list.forEach((f) => form.append("documents[]", f));
  try {
    await apiClient.post(`/customers/${customerId}/documents`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    toast.success(
      list.length === 1 ? "تم رفع المستند" : `تم رفع ${list.length} مستندات`,
    );
    return true;
  } catch {
    // apiClient's interceptor already shows the error toast
    return false;
  }
}

const formatSize = (bytes?: number | null) => {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB");
};

type DocKind = "pdf" | "image" | "word" | "other";

const kindOf = (d: CustomerDocument): DocKind => {
  const mime = d.mime_type ?? "";
  const ext = d.original_name.split(".").pop()?.toLowerCase() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (["doc", "docx"].includes(ext) || mime.includes("word")) return "word";
  return "other";
};

const KIND_STYLE: Record<
  DocKind,
  { label: string; icon: typeof FileText; tile: string }
> = {
  pdf: { label: "PDF", icon: FileText, tile: "bg-destructive/10 text-destructive" },
  image: { label: "صورة", icon: FileImage, tile: "bg-chart-2/15 text-chart-2" },
  word: { label: "Word", icon: FileText, tile: "bg-chart-3/15 text-chart-3" },
  other: { label: "ملف", icon: FileIcon, tile: "bg-muted text-muted-foreground" },
};

const canPreview = (d: CustomerDocument) => {
  const k = kindOf(d);
  return k === "pdf" || k === "image";
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: { id: number; name: string } | null;
  /** Called after an upload/delete so the list page can refresh its counts */
  onChanged?: () => void;
}

export default function CustomerDocumentsDialog({
  open,
  onOpenChange,
  customer,
  onChanged,
}: Props) {
  const [documents, setDocuments] = useState<CustomerDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    doc: CustomerDocument;
    url: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = async () => {
    if (!customer) return;
    try {
      setLoading(true);
      const { data } = await apiClient.get(
        `/customers/${customer.id}/documents`,
      );
      setDocuments(Array.isArray(data) ? data : []);
    } catch {
      // interceptor toasts
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && customer) {
      fetchDocuments();
    }
    if (!open) {
      setConfirmDeleteId(null);
      setPreview(null);
      setDragOver(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer?.id]);

  // Revoke the object URL when the preview changes/unmounts
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  /** Files are served through the authenticated API, so fetch as a blob. */
  const fetchBlobUrl = async (doc: CustomerDocument) => {
    const { data } = await apiClient.get(
      `/customers/${doc.customer_id}/documents/${doc.id}/file`,
      { responseType: "blob" },
    );
    const blob =
      data instanceof Blob && data.type
        ? data
        : new Blob([data], { type: doc.mime_type || "application/octet-stream" });
    return URL.createObjectURL(blob);
  };

  const triggerDownload = (url: string, name: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownload = async (doc: CustomerDocument) => {
    try {
      setBusyId(doc.id);
      const url = await fetchBlobUrl(doc);
      triggerDownload(url, doc.original_name);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // interceptor toasts
    } finally {
      setBusyId(null);
    }
  };

  const handleView = async (doc: CustomerDocument) => {
    if (!canPreview(doc)) {
      // Word files etc. can't render in the browser — download instead
      return handleDownload(doc);
    }
    try {
      setBusyId(doc.id);
      const url = await fetchBlobUrl(doc);
      setPreview({ doc, url });
    } catch {
      // interceptor toasts
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: CustomerDocument) => {
    try {
      setBusyId(doc.id);
      await apiClient.delete(`/customers/${doc.customer_id}/documents/${doc.id}`);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      toast.success("تم حذف المستند");
      onChanged?.();
    } catch {
      // interceptor toasts
    } finally {
      setBusyId(null);
      setConfirmDeleteId(null);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!customer || !files || files.length === 0 || uploading) return;
    setUploading(true);
    const ok = await uploadCustomerDocuments(customer.id, files);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (ok) {
      await fetchDocuments();
      onChanged?.();
    }
  };

  const header = (
    // pr-8 keeps clear of the dialog's close (X) button, which sits at the physical top-right
    <DialogHeader className="pr-8 text-right sm:text-right">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
          <FolderOpen className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <DialogTitle className="flex items-center gap-2">
            مستندات العميل
            {!loading && documents.length > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                {documents.length}
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="truncate">
            {customer?.name}
          </DialogDescription>
        </div>
      </div>
    </DialogHeader>
  );

  // ── Preview view ─────────────────────────────────────────────
  if (preview) {
    const { doc, url } = preview;
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[95vh] flex-col gap-3 p-4 sm:max-w-4xl sm:p-6 md:max-w-4xl">
          {header}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            <Button size="sm" variant="outline" onClick={() => setPreview(null)}>
              <ArrowRight />
              رجوع للمستندات
            </Button>
            <span
              className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
              dir="auto"
              title={doc.original_name}
            >
              {doc.original_name}
            </span>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              {/* Phone browsers (Android Chrome) often can't render a PDF inside an
                  iframe — opening it in its own tab uses the native viewer instead. */}
              <Button
                size="sm"
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => window.open(url, "_blank", "noopener")}
              >
                <ExternalLink />
                فتح في تبويب
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => triggerDownload(url, doc.original_name)}
              >
                <Download />
                تنزيل
              </Button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-lg bg-muted">
            {kindOf(doc) === "image" ? (
              <img
                src={url}
                alt={doc.original_name}
                className="max-h-[60vh] w-auto object-contain sm:max-h-[70vh]"
              />
            ) : (
              <iframe
                src={url}
                title={doc.original_name}
                className="h-[60vh] w-full rounded-lg sm:h-[70vh]"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // ── List view ────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 p-4 sm:max-w-3xl sm:p-6 md:max-w-3xl">
        {header}

        {/* Drop zone */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={DOCUMENT_ACCEPT}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <button
          type="button"
          disabled={uploading || !customer}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors",
            "border-border hover:border-ring hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-70",
            dragOver && "border-ring bg-muted",
          )}
        >
          {uploading ? (
            <Loader2 className="size-7 animate-spin text-muted-foreground" />
          ) : (
            <CloudUpload className="size-7 text-muted-foreground" />
          )}
          <span className="text-sm font-medium text-foreground">
            {uploading
              ? "جاري الرفع..."
              : "اسحب الملفات هنا أو اضغط لاختيار مستندات"}
          </span>
          <span className="text-xs text-muted-foreground">
            PDF، صور، Word — يمكن اختيار أكثر من ملف، حتى 10MB للملف
          </span>
        </button>

        {/* Documents */}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[116px] w-full rounded-lg" />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <FolderOpen className="size-10 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">
                لا توجد مستندات مرفوعة لهذا العميل بعد
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {documents.map((doc) => {
                const kind = kindOf(doc);
                const style = KIND_STYLE[kind];
                const Icon = style.icon;
                const busy = busyId === doc.id;
                const confirming = confirmDeleteId === doc.id;
                return (
                  <li
                    key={doc.id}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-lg border bg-card transition-shadow hover:shadow-sm",
                      confirming ? "border-destructive/50" : "border-border",
                    )}
                  >
                    <div className="flex items-center gap-3 p-3">
                      <div
                        className={cn(
                          "flex size-11 shrink-0 flex-col items-center justify-center rounded-md",
                          style.tile,
                        )}
                      >
                        <Icon className="size-5" />
                        <span className="text-[9px] font-bold leading-none">
                          {style.label}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-medium text-foreground"
                          dir="auto"
                          title={doc.original_name}
                        >
                          {doc.original_name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[
                            formatDate(doc.created_at),
                            formatSize(doc.size),
                            doc.uploader?.name,
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-border bg-muted/40 px-3 py-2">
                      {confirming ? (
                        <>
                          <span className="flex-1 text-xs font-medium text-destructive">
                            حذف هذا المستند نهائياً؟
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            إلغاء
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7"
                            disabled={busy}
                            onClick={() => handleDelete(doc)}
                          >
                            {busy ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Trash2 />
                            )}
                            حذف
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 flex-1 bg-background"
                            disabled={busy}
                            onClick={() => handleView(doc)}
                          >
                            {busy ? <Loader2 className="animate-spin" /> : <Eye />}
                            {canPreview(doc) ? "عرض" : "فتح"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 flex-1 bg-background"
                            disabled={busy}
                            onClick={() => handleDownload(doc)}
                          >
                            <Download />
                            تنزيل
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="حذف"
                            className="size-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(doc.id)}
                          >
                            <Trash2 />
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
