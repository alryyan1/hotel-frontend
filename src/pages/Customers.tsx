import { useEffect, useState, useRef, useCallback } from "react";
import apiClient from "../api/axios";
import {
  Card,
  Table,
  Input,
  Button,
  Tag,
  Space,
  Typography,
  Modal,
  Select,
  DatePicker,
  Row,
  Col,
  Divider,
  Segmented,
  Empty,
  Pagination,
  Popconfirm,
} from "antd";
import { Skeleton } from "@/components/ui/skeleton";
import type { ColumnsType } from "antd/es/table";
import {
  SearchOutlined,
  PlusOutlined,
  EditOutlined,
  TeamOutlined,
  PhoneOutlined,
  CalendarOutlined,
  UserOutlined,
  BankOutlined,
  FileTextOutlined,
  IdcardOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import { toast } from "sonner";
import CreateCustomerDialog from "@/components/dialogs/CreateCustomerDialog";
import CustomerDocumentsDialog, {
  DOCUMENT_ACCEPT,
  uploadCustomerDocuments,
} from "@/components/dialogs/CustomerDocumentsDialog";
import { Eye, Loader2, Upload } from "lucide-react";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

const { Text, Title } = Typography;

interface Customer {
  id: number;
  name: string;
  phone?: string;
  national_id?: string;
  address?: string;
  date_of_birth?: string;
  gender?: "male" | "female";
  type?: "individual" | "company";
  email?: string;
  contact_name_1?: string;
  contact_name_2?: string;
  created_at: string;
  updated_at: string;
  total_debit_sdg?: number | string | null;
  total_credit_sdg?: number | string | null;
  total_debit_usd?: number | string | null;
  total_credit_usd?: number | string | null;
  documents_count?: number;
}

// Compact buttons for the actions column (antd "small" is 24px — this is 20px)
const ACTION_BTN = "h-5! px-1.5! text-[11px]! gap-1!";

type MoneyKind = "total" | "paid" | "remaining";

const toNum = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? parseFloat(v) : v ?? 0;
  return isNaN(n as number) ? 0 : (n as number);
};

const formatAmount = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });

// SDG and USD are shown on separate lines — never summed together.
const customerAmount = (c: Customer, kind: MoneyKind, cur: "sdg" | "usd") => {
  const debit = toNum(c[`total_debit_${cur}`]);
  const credit = toNum(c[`total_credit_${cur}`]);
  if (kind === "total") return debit;
  if (kind === "paid") return credit;
  return debit - credit;
};

const MONEY_LABELS: Record<MoneyKind, string> = {
  total: "الإجمالي",
  paid: "المدفوع",
  remaining: "المتبقي",
};

function MoneyCell({ customer, kind }: { customer: Customer; kind: MoneyKind }) {
  const sdg = customerAmount(customer, kind, "sdg");
  const usd = customerAmount(customer, kind, "usd");
  const tone = (n: number) =>
    kind === "remaining" && n > 0
      ? "text-destructive font-semibold"
      : kind === "remaining" && n < 0
        ? "text-primary font-semibold"
        : "text-foreground";
  return (
    <div className="flex flex-col items-center gap-0.5 whitespace-nowrap leading-tight">
      <span className={tone(sdg)}>
        {formatAmount(sdg)} <span className="text-muted-foreground text-xs">ج.س</span>
      </span>
      <span className={tone(usd)}>
        {formatAmount(usd)} <span className="text-muted-foreground text-xs">$</span>
      </span>
    </div>
  );
}

interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export default function Customers() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canDelete = hasPermission("/customers/delete");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [openCreate, setOpenCreate] = useState(false);
  const [openEdit, setOpenEdit] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [customerForm, setCustomerForm] = useState({
    name: "",
    phone: "",
    national_id: "",
    address: "",
    date_of_birth: "",
    gender: "",
    type: "individual",
    email: "",
    contact_name_1: "",
    contact_name_2: "",
  });
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Documents: one shared hidden file input; the row being uploaded to is kept in a ref
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<Customer | null>(null);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [docsCustomer, setDocsCustomer] = useState<Customer | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [paginationMeta, setPaginationMeta] = useState<PaginationMeta>({
    current_page: 1,
    last_page: 1,
    per_page: 20,
    total: 0,
  });

  // Debounce search term - wait 500ms after user stops typing
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    searchTimeoutRef.current = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 500);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchTerm]);

  // Reset to page 1 when debounced search term changes (but not on initial mount)
  const prevDebouncedSearchRef = useRef<string>("");
  useEffect(() => {
    if (
      prevDebouncedSearchRef.current !== "" &&
      prevDebouncedSearchRef.current !== debouncedSearchTerm &&
      currentPage !== 1
    ) {
      setCurrentPage(1);
    }
    prevDebouncedSearchRef.current = debouncedSearchTerm;
  }, [debouncedSearchTerm, currentPage]);

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await apiClient.get("/customers", {
        params: {
          page: currentPage,
          per_page: perPage,
          ...(debouncedSearchTerm && { search: debouncedSearchTerm }),
        },
      });

      // Handle Laravel pagination response
      if (data.data && Array.isArray(data.data)) {
        setCustomers(data.data);
        setPaginationMeta({
          current_page: data.current_page || 1,
          last_page: data.last_page || 1,
          per_page: data.per_page || 20,
          total: data.total || 0,
        });
      } else if (Array.isArray(data)) {
        // Fallback for non-paginated response
        setCustomers(data);
        setPaginationMeta({
          current_page: 1,
          last_page: 1,
          per_page: data.length,
          total: data.length,
        });
      }
    } catch (e) {
      console.error("Failed to fetch customers", e);
      toast.error("فشل في تحميل العملاء");
    } finally {
      setLoading(false);
    }
  }, [currentPage, perPage, debouncedSearchTerm]);

  // Fetch customers when page, perPage, or debounced search term changes
  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const handleCreateCustomer = async () => {
    try {
      setLoading(true);
      const payload = { ...customerForm };
      await apiClient.post("/customers", payload);
      setOpenCreate(false);
      setCustomerForm({
        name: "",
        phone: "",
        national_id: "",
        address: "",
        date_of_birth: "",
        gender: "",
        type: "individual",
        email: "",
        contact_name_1: "",
        contact_name_2: "",
      });
      toast.success("تم إنشاء العميل بنجاح");
      // Refresh the list - go to first page to show the new customer
      setCurrentPage(1);
      await fetchCustomers();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل إنشاء العميل");
    } finally {
      setLoading(false);
    }
  };

  const handleEditCustomer = async () => {
    if (!selectedCustomer) return;

    try {
      setLoading(true);
      const payload = { ...customerForm };
      const { data } = await apiClient.put(
        `/customers/${selectedCustomer.id}`,
        payload,
      );
      setCustomers((prev) =>
        prev.map((c) => (c.id === selectedCustomer.id ? data : c)),
      );
      setOpenEdit(false);
      setSelectedCustomer(null);
      setCustomerForm({
        name: "",
        phone: "",
        national_id: "",
        address: "",
        date_of_birth: "",
        gender: "",
        type: "individual",
        email: "",
        contact_name_1: "",
        contact_name_2: "",
      });
      toast.success("تم تحديث العميل بنجاح");
      // Refresh to ensure data is up to date
      await fetchCustomers();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل تحديث العميل");
    } finally {
      setLoading(false);
    }
  };

  // Soft delete: the customer and their statement entries move to "العملاء المحذوفون" and can be restored.
  const handleDeleteCustomer = async (customer: Customer) => {
    try {
      setDeletingId(customer.id);
      await apiClient.delete(`/customers/${customer.id}`);
      toast.success(`تم حذف العميل "${customer.name}" — يمكن استرجاعه من قائمة المحذوفين`);
      await fetchCustomers();
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setDeletingId(null);
    }
  };

  const deleteButton = (customer: Customer, compact: boolean) => (
    <Popconfirm
      title="حذف العميل"
      description="سيتم نقل العميل وقيوده إلى قائمة المحذوفين، ويمكن استرجاعه لاحقاً."
      okText="حذف"
      cancelText="تراجع"
      okButtonProps={{ danger: true }}
      onConfirm={() => handleDeleteCustomer(customer)}
    >
      <Button
        danger
        type="text"
        size={compact ? "small" : "middle"}
        icon={<DeleteOutlined />}
        loading={deletingId === customer.id}
        aria-label="حذف العميل"
        title="حذف العميل"
      />
    </Popconfirm>
  );

  const startUpload = (customer: Customer) => {
    uploadTargetRef.current = customer;
    uploadInputRef.current?.click();
  };

  const handleRowFilesSelected = async (files: FileList | null) => {
    const customer = uploadTargetRef.current;
    if (!customer || !files || files.length === 0) return;
    const count = files.length;
    setUploadingId(customer.id);
    const ok = await uploadCustomerDocuments(customer.id, files);
    setUploadingId(null);
    if (uploadInputRef.current) uploadInputRef.current.value = "";
    if (ok) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customer.id
            ? { ...c, documents_count: (c.documents_count ?? 0) + count }
            : c,
        ),
      );
    }
  };

  const openEditDialog = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerForm({
      name: customer.name,
      phone: customer.phone || "",
      national_id: customer.national_id || "",
      address: customer.address || "",
      date_of_birth: customer.date_of_birth || "",
      gender: customer.gender || "",
      type: customer.type || "individual",
      email: customer.email || "",
      contact_name_1: customer.contact_name_1 || "",
      contact_name_2: customer.contact_name_2 || "",
    });
    setOpenEdit(true);
  };

  const formatDate = (dateString: string) => {
    return dayjs(dateString).format("DD/MM/YYYY");
  };

  const isCompanyForm = customerForm.type === "company";

  const columns: ColumnsType<Customer> = [
    {
      title: "الاسم",
      dataIndex: "name",
      align: "center",
      render: (_, customer) => (
        <div>
          <Text strong>{customer.name}</Text>
          {customer.type === "company" &&
            (customer.contact_name_1 || customer.contact_name_2) && (
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {[customer.contact_name_1, customer.contact_name_2]
                    .filter(Boolean)
                    .join(" • ")}
                </Text>
              </div>
            )}
        </div>
      ),
    },
    {
      title: "النوع",
      dataIndex: "type",
      align: "center",
      render: (_, customer) => (
        <Tag color={customer.type === "company" ? "purple" : "blue"}>
          {customer.type === "company" ? "شركة" : "عميل عادي"}
        </Tag>
      ),
    },
    {
      title: "الهاتف",
      dataIndex: "phone",
      align: "center",
      render: (_, customer) =>
        customer.phone ? (
          <Space size={4}>
            <PhoneOutlined />
            {customer.phone}
          </Space>
        ) : (
          <Text type="secondary">غير محدد</Text>
        ),
    },
    {
      title: "الإجمالي",
      key: "total",
      align: "center",
      render: (_, customer) => <MoneyCell customer={customer} kind="total" />,
    },
    {
      title: "المدفوع",
      key: "paid",
      align: "center",
      render: (_, customer) => <MoneyCell customer={customer} kind="paid" />,
    },
    {
      title: "المتبقي",
      key: "remaining",
      align: "center",
      render: (_, customer) => <MoneyCell customer={customer} kind="remaining" />,
    },
    {
      title: "تاريخ الإنشاء",
      dataIndex: "created_at",
      align: "center",
      render: (_, customer) => (
        <Space size={4}>
          <CalendarOutlined />
          {formatDate(customer.created_at)}
        </Space>
      ),
    },
    {
      title: "الإجراءات",
      align: "center",
      render: (_, customer) => (
        <div className="inline-flex items-center gap-1">
          {/* كشف on top, documents directly under it — same width */}
          <div className="flex flex-col items-stretch gap-0.5">
          <Button
            size="small"
            className={ACTION_BTN}
            icon={<FileTextOutlined className="text-[11px]" />}
            onClick={() => navigate(`/customers/${customer.id}/ledger`)}
          >
            كشف
          </Button>
          <Space.Compact size="small" block>
            <Button
              size="small"
              title="رفع مستندات"
              className={`${ACTION_BTN} w-5! min-w-5! px-0!`}
              disabled={uploadingId === customer.id}
              icon={
                uploadingId === customer.id ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Upload className="size-3" />
                )
              }
              onClick={() => startUpload(customer)}
            />
            <Button
              size="small"
              title="عرض المستندات"
              className={`${ACTION_BTN} flex-1`}
              icon={<Eye className="size-3" />}
              onClick={() => setDocsCustomer(customer)}
            >
              <span className="inline-flex items-center gap-1">
                المستندات
                {!!customer.documents_count && (
                  <span className="min-w-3.5 rounded-full bg-primary px-1 text-[9px] leading-3.5 text-primary-foreground">
                    {customer.documents_count}
                  </span>
                )}
              </span>
            </Button>
          </Space.Compact>
          </div>
          <Button
            size="small"
            type="text"
            icon={<EditOutlined />}
            onClick={() => openEditDialog(customer)}
          />
          {canDelete && deleteButton(customer, true)}
        </div>
      ),
    },
  ];

  const handlePageChange = (page: number, pageSize: number) => {
    setCurrentPage(page);
    if (pageSize !== perPage) {
      setPerPage(pageSize);
      setCurrentPage(1);
    }
  };

  const emptyState = (
    <Empty
      description={searchTerm ? "لا توجد نتائج للبحث" : "ابدأ بإضافة عميل جديد"}
    />
  );

  return (
    <div className="flex flex-col gap-6 p-1 sm:p-2">
      <Card
        className="[&_.ant-card-body]:p-3 sm:[&_.ant-card-body]:p-6 [&_.ant-card-head]:px-3 sm:[&_.ant-card-head]:px-6"
        title={
          <Space>
            <TeamOutlined className="text-primary" />
            <Title level={5} style={{ margin: 0 }}>
              قائمة العملاء ({paginationMeta.total})
            </Title>
          </Space>
        }
        extra={
          <Space>
            {canDelete && (
              <Button
                icon={<DeleteOutlined />}
                onClick={() => navigate("/customers/deleted")}
                aria-label="العملاء المحذوفون"
              >
                <span className="hidden sm:inline">المحذوفون</span>
              </Button>
            )}
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setOpenCreate(true)}
              aria-label="عميل جديد"
            >
              <span className="hidden sm:inline">عميل جديد</span>
            </Button>
          </Space>
        }
      >
        <Input
          placeholder="البحث بالاسم، الهاتف، أو الرقم الوطني..."
          prefix={<SearchOutlined />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          allowClear
          style={{ marginBottom: 16 }}
        />

        {/* ── Phones: one card per customer ── */}
        <div className="md:hidden">
          {loading && customers.length === 0 ? (
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-44 w-full rounded-lg" />
              ))}
            </div>
          ) : customers.length === 0 ? (
            <div className="py-6">{emptyState}</div>
          ) : (
            <ul
              className={`flex flex-col gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}
            >
              {customers.map((customer) => (
                <li
                  key={customer.id}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  {/* Name / type / phone */}
                  <div className="flex items-start gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-semibold text-foreground">
                          {customer.name}
                        </span>
                        <Tag
                          className="m-0!"
                          color={customer.type === "company" ? "purple" : "blue"}
                        >
                          {customer.type === "company" ? "شركة" : "عميل عادي"}
                        </Tag>
                      </div>
                      {customer.type === "company" &&
                        (customer.contact_name_1 || customer.contact_name_2) && (
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {[customer.contact_name_1, customer.contact_name_2]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                        )}
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {customer.phone ? (
                          <a
                            href={`tel:${customer.phone}`}
                            className="inline-flex items-center gap-1 text-foreground"
                            dir="ltr"
                          >
                            <PhoneOutlined />
                            {customer.phone}
                          </a>
                        ) : (
                          <span>لا يوجد هاتف</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <CalendarOutlined />
                          {formatDate(customer.created_at)}
                        </span>
                      </div>
                    </div>
                    <Button
                      type="text"
                      icon={<EditOutlined />}
                      aria-label="تعديل"
                      onClick={() => openEditDialog(customer)}
                    />
                    {canDelete && deleteButton(customer, false)}
                  </div>

                  {/* Totals — SDG over USD */}
                  <div className="grid grid-cols-3 divide-x divide-x-reverse divide-border border-y border-border bg-muted/40 text-sm">
                    {(["total", "paid", "remaining"] as MoneyKind[]).map((kind) => (
                      <div key={kind} className="flex flex-col items-center gap-1 px-1 py-2">
                        <span className="text-[11px] text-muted-foreground">
                          {MONEY_LABELS[kind]}
                        </span>
                        <MoneyCell customer={customer} kind={kind} />
                      </div>
                    ))}
                  </div>

                  {/* Actions — full-size touch targets */}
                  <div className="flex items-center gap-2 p-2">
                    <Button
                      className="flex-1"
                      icon={<FileTextOutlined />}
                      onClick={() => navigate(`/customers/${customer.id}/ledger`)}
                    >
                      كشف
                    </Button>
                    <Button
                      className="flex-1"
                      icon={<Eye className="size-4" />}
                      onClick={() => setDocsCustomer(customer)}
                    >
                      <span className="inline-flex items-center gap-1">
                        المستندات
                        {!!customer.documents_count && (
                          <span className="min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
                            {customer.documents_count}
                          </span>
                        )}
                      </span>
                    </Button>
                    <Button
                      aria-label="رفع مستندات"
                      disabled={uploadingId === customer.id}
                      icon={
                        uploadingId === customer.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Upload className="size-4" />
                        )
                      }
                      onClick={() => startUpload(customer)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {paginationMeta.total > 0 && (
            <div className="mt-4 flex flex-col items-center gap-1">
              <Pagination
                size="small"
                simple
                current={paginationMeta.current_page}
                pageSize={paginationMeta.per_page}
                total={paginationMeta.total}
                onChange={handlePageChange}
              />
              <span className="text-xs text-muted-foreground">
                من أصل {paginationMeta.total}
              </span>
            </div>
          )}
        </div>

        {/* ── Tablet / desktop: table ── */}
        <div className="hidden md:block">
        <Table<Customer>
          columns={columns}
          dataSource={customers}
          rowKey="id"
          loading={loading}
          locale={{ emptyText: emptyState }}
          pagination={{
            current: paginationMeta.current_page,
            pageSize: paginationMeta.per_page,
            total: paginationMeta.total,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total) => `من أصل ${total}`,
            onChange: handlePageChange,
          }}
          scroll={{ x: "max-content" }}
        />
        </div>
      </Card>

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept={DOCUMENT_ACCEPT}
        className="hidden"
        onChange={(e) => handleRowFilesSelected(e.target.files)}
      />

      <CustomerDocumentsDialog
        open={!!docsCustomer}
        onOpenChange={(o) => !o && setDocsCustomer(null)}
        customer={docsCustomer}
        onChanged={fetchCustomers}
      />

      <CreateCustomerDialog
        open={openCreate}
        onOpenChange={setOpenCreate}
        customerForm={customerForm}
        onCustomerFormChange={setCustomerForm}
        onCreateCustomer={handleCreateCustomer}
        loading={loading}
      />

      <Modal
        open={openEdit}
        onCancel={() => setOpenEdit(false)}
        title="تعديل العميل"
        width={640}
        closable={!loading}
        maskClosable={!loading}
        footer={[
          <Button key="cancel" onClick={() => setOpenEdit(false)} disabled={loading}>
            إلغاء
          </Button>,
          <Button
            key="submit"
            type="primary"
            loading={loading}
            onClick={handleEditCustomer}
          >
            حفظ التغييرات
          </Button>,
        ]}
      >
        <Text type="secondary">تحديث بيانات العميل</Text>

        <Divider titlePlacement="end" plain style={{ margin: "16px 0" }}>
          فئة العميل
        </Divider>
        <Segmented
          value={customerForm.type}
          onChange={(value) =>
            setCustomerForm({ ...customerForm, type: value as string })
          }
          block
          options={[
            { label: "عميل عادي", value: "individual", icon: <UserOutlined /> },
            { label: "شركة", value: "company", icon: <BankOutlined /> },
          ]}
        />

        <Divider titlePlacement="end" plain style={{ margin: "20px 0 16px" }}>
          {isCompanyForm ? "بيانات الشركة" : "المعلومات الشخصية"}
        </Divider>
        <Row gutter={[16, 16]}>
          <Col span={24}>
            <Input
              placeholder={isCompanyForm ? "اسم الشركة" : "الاسم الكامل"}
              prefix={isCompanyForm ? <BankOutlined /> : <UserOutlined />}
              value={customerForm.name}
              onChange={(e) =>
                setCustomerForm({ ...customerForm, name: e.target.value })
              }
            />
          </Col>

          {isCompanyForm && (
            <>
              <Col xs={24} sm={12}>
                <Input
                  placeholder="اسم العميل 1"
                  prefix={<UserOutlined />}
                  value={customerForm.contact_name_1}
                  onChange={(e) =>
                    setCustomerForm({
                      ...customerForm,
                      contact_name_1: e.target.value,
                    })
                  }
                />
              </Col>
              <Col xs={24} sm={12}>
                <Input
                  placeholder="اسم العميل 2"
                  prefix={<UserOutlined />}
                  value={customerForm.contact_name_2}
                  onChange={(e) =>
                    setCustomerForm({
                      ...customerForm,
                      contact_name_2: e.target.value,
                    })
                  }
                />
              </Col>
            </>
          )}

          <Col xs={24} sm={12}>
            <Input
              placeholder="رقم الهاتف"
              prefix={<PhoneOutlined />}
              value={customerForm.phone}
              onChange={(e) =>
                setCustomerForm({ ...customerForm, phone: e.target.value })
              }
            />
          </Col>
          <Col xs={24} sm={12}>
            <Input
              placeholder={isCompanyForm ? "رقم السجل التجاري" : "الرقم الوطني"}
              prefix={<IdcardOutlined />}
              value={customerForm.national_id}
              onChange={(e) =>
                setCustomerForm({
                  ...customerForm,
                  national_id: e.target.value,
                })
              }
            />
          </Col>

          {isCompanyForm && (
            <Col span={24}>
              <Input
                type="email"
                placeholder="البريد الالكتروني"
                value={customerForm.email}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, email: e.target.value })
                }
              />
            </Col>
          )}
        </Row>

        {isCompanyForm && (
          <>
            <Divider titlePlacement="end" plain style={{ margin: "20px 0 16px" }}>
              العنوان
            </Divider>
            <Input.TextArea
              placeholder="العنوان الكامل"
              value={customerForm.address}
              onChange={(e) =>
                setCustomerForm({ ...customerForm, address: e.target.value })
              }
              rows={3}
            />
          </>
        )}

        {!isCompanyForm && (
          <>
            <Divider titlePlacement="end" plain style={{ margin: "20px 0 16px" }}>
              معلومات إضافية
            </Divider>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12}>
                <DatePicker
                  placeholder="تاريخ الميلاد"
                  suffixIcon={<CalendarOutlined />}
                  style={{ width: "100%" }}
                  value={
                    customerForm.date_of_birth
                      ? dayjs(customerForm.date_of_birth)
                      : null
                  }
                  onChange={(_, dateString) =>
                    setCustomerForm({
                      ...customerForm,
                      date_of_birth: (dateString as string) || "",
                    })
                  }
                />
              </Col>
              <Col xs={24} sm={12}>
                <Select
                  placeholder="النوع"
                  style={{ width: "100%" }}
                  value={customerForm.gender || undefined}
                  onChange={(value) =>
                    setCustomerForm({ ...customerForm, gender: value })
                  }
                  options={[
                    { value: "male", label: "ذكر" },
                    { value: "female", label: "أنثى" },
                  ]}
                />
              </Col>
            </Row>
          </>
        )}
      </Modal>
    </div>
  );
}
