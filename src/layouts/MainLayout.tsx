import { useState, useEffect } from "react";
import type React from "react";
import { Outlet, useNavigate, useLocation, NavLink } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Sidebar, Menu, MenuItem, SubMenu } from "react-pro-sidebar";
import {
  Home,
  BedDouble,
  Building2,
  Tags,
  CalendarCheck2,
  List,
  Users as UsersIcon,
  Shield,
  Settings,
  LogOut,
  Menu as MenuIcon,
  X,
  DollarSign,
  Package,
  ShoppingCart,
  ArrowDownCircle,
  ChevronRight,
  Clock,
  CircleUser,
  FileBarChart,
  Sparkles,
  BellRing,
  Receipt,
  Calculator,
  CalendarRange,
} from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import NotificationServiceStatus from "@/components/NotificationServiceStatus";
import ShiftAppBarControl from "@/components/shifts/ShiftAppBarControl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "../contexts/AuthContext";
import { ShiftProvider } from "../contexts/ShiftContext";
import apiClient from "../api/axios";

const drawerWidth = 250;

// Navigation groups structure
const navigationGroups = [
  {
    title: "الحجوزات",
    icon: <CalendarCheck2 className="size-5" />,
    items: [
      {
        to: "/reservations",
        label: "إنشاء حجز",
        icon: <CalendarCheck2 className="size-5" />,
      },
      {
        to: "/reservations-list",
        label: "قائمة الحجوزات",
        icon: <List className="size-5" />,
      },
    ],
  },
  {
    title: "العملاء",
    icon: <UsersIcon className="size-5" />,
    items: [
      {
        to: "/customers",
        label: "العملاء",
        icon: <UsersIcon className="size-5" />,
      },
    ],
  },
  {
    title: "إدارة الغرف",
    icon: <BedDouble className="size-5" />,
    items: [
      { to: "/rooms", label: "الغرف", icon: <BedDouble className="size-5" /> },
      {
        to: "/room-types",
        label: "أنواع الغرف",
        icon: <Tags className="size-5" />,
      },
      {
        to: "/floors",
        label: "الطوابق",
        icon: <Building2 className="size-5" />,
      },
    ],
  },
  {
    title: "المالية",
    icon: <DollarSign className="size-5" />,
    items: [
      {
        to: "/costs",
        label: "المصاريف",
        icon: <Receipt className="size-5" />,
      },
      {
        to: "/accountant",
        label: "الحسابات",
        icon: <Calculator className="size-5" />,
      },
      {
        to: "/monthly-report",
        label: "التقرير الشهري",
        icon: <CalendarRange className="size-5" />,
      },
      {
        to: "/shifts",
        label: "الورديات",
        icon: <Clock className="size-5" />,
      },
    ],
  },
  {
    title: "المخزون",
    icon: <Package className="size-5" />,
    items: [
      {
        to: "/inventory",
        label: "المخزون",
        icon: <Package className="size-5" />,
      },
      {
        to: "/inventory-orders",
        label: "طلبات المخزون",
        icon: <ShoppingCart className="size-5" />,
      },
      {
        to: "/inventory-receipts",
        label: "واردات المخزون",
        icon: <ArrowDownCircle className="size-5" />,
      },
    ],
  },
  {
    title: "النظافة",
    icon: <Sparkles className="size-5" />,
    items: [
      { to: "/cleaning-notifications", label: "تنبيهات النظافة", icon: <BellRing className="size-5" /> },
      { to: "/cleaning-records", label: "سجل النظافة", icon: <Sparkles className="size-5" /> },
      { to: "/cleaning-staff", label: "عمّال النظافة", icon: <UsersIcon className="size-5" /> },
    ],
  },
  // "الخدمات" group (خدمات اضافية) hidden from the sidebar for now; the route still
  // exists. Restore this entry to show it again:
  // {
  //   title: "الخدمات",
  //   icon: <Sparkles className="size-5" />,
  //   items: [
  //     { to: "/services", label: "خدمات اضافية", icon: <Sparkles className="size-5" /> },
  //   ],
  // },
];

export default function MainLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [branchName, setBranchName] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission, user } = useAuth();

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Branch name shown in the top bar, from hotel settings
  useEffect(() => {
    apiClient
      .get("/settings/hotel")
      .then(({ data }) => setBranchName(data?.branch_name || ""))
      .catch(() => {});
  }, []);

  // Responsive: handle mobile/desktop
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile) {
        setCollapsed(true);
        setMobileOpen(false);
      } else {
        setCollapsed(false);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  function handleLogout() {
    localStorage.removeItem("token");
    navigate("/login", { replace: true });
  }

  const toggleSidebar = () => {
    if (window.innerWidth < 768) {
      setMobileOpen(!mobileOpen);
    } else {
      setCollapsed(!collapsed);
    }
  };

  // Get current page label
  const getCurrentPageLabel = () => {
    for (const group of navigationGroups) {
      const item = group.items.find((item) => item.to === location.pathname);
      if (item) return item.label;
    }
    return "لوحة التحكم";
  };

  return (
    <ShiftProvider>
      <div
        className="min-h-screen bg-background"
        style={{ position: "relative", zIndex: 1 }}
      >
        {/* Top bar */}
        <header className="w-full top-0 inset-x-0 z-40 border-b border-border/40 bg-card/95 backdrop-blur-xl supports-[backdrop-filter]:bg-card/60 shadow-sm">
          <div className="flex items-center gap-1.5 sm:gap-3 px-2 sm:px-4 h-16">
            <Button
              variant="ghost"
              size="sm"
              className="h-10 w-10 p-0 hover:bg-accent transition-all duration-200"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar"
            >
              {mobileOpen || (!collapsed && !isMobile) ? (
                <X className="size-5" />
              ) : (
                <MenuIcon className="size-5" />
              )}
            </Button>
            <div
              className="flex min-w-0 items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => navigate("/")}
              title="الانتقال إلى لوحة التحكم"
            >
              <img
                src="/logo.png"
                alt="Logo"
                className="h-8 w-8 shrink-0 rounded-lg object-contain shadow-md"
              />
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  {/* App name hidden on phones — the bar is full with shift/notification controls */}
                  <span className="hidden sm:inline font-bold text-base leading-none">
                    نظام إدارة الفنادق
                  </span>
                  {branchName && (
                    <span className="truncate rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {branchName}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground hidden sm:block">
                  {getCurrentPageLabel()}
                </div>
              </div>
            </div>
            <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <ShiftAppBarControl />
              <NotificationServiceStatus />
              <NotificationBell />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-2 px-2 hover:bg-accent transition-all duration-200"
                    aria-label="حساب المستخدم"
                  >
                    {/* Name is hidden on phones, so show an icon there instead of an empty button */}
                    <CircleUser className="size-5 sm:hidden" />
                    <span className="hidden sm:inline text-sm font-medium">
                      {user?.name}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuLabel>
                    <div className="flex flex-col">
                      <span className="font-semibold">{user?.name}</span>
                      {user?.is_admin && (
                        <span className="text-xs font-normal text-primary">مدير</span>
                      )}
                    </div>
                  </DropdownMenuLabel>
                  {(hasPermission("/users") || hasPermission("/settings") || hasPermission("/monthly-reports")) && (
                    <>
                      <DropdownMenuSeparator />
                      {hasPermission("/users") && (
                        <DropdownMenuItem onClick={() => navigate("/users")}>
                          <Shield className="size-4" />
                          المستخدمين
                        </DropdownMenuItem>
                      )}
                      {hasPermission("/settings") && (
                        <DropdownMenuItem onClick={() => navigate("/settings")}>
                          <Settings className="size-4" />
                          الإعدادات
                        </DropdownMenuItem>
                      )}
                      {hasPermission("/monthly-reports") && (
                        <DropdownMenuItem onClick={() => navigate("/monthly-reports")}>
                          <FileBarChart className="size-4" />
                          التقارير الشهرية
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={handleLogout}>
                    <LogOut className="size-4" />
                    تسجيل الخروج
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        {/* Mobile Overlay */}
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-30 md:hidden backdrop-blur-sm transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Sidebar */}
        <div className="flex">
          <Sidebar
            collapsed={isMobile ? !mobileOpen : collapsed}
            toggled={isMobile ? mobileOpen : !collapsed}
            onToggle={toggleSidebar}
            breakPoint="md"
            width={`${drawerWidth}px`}
            rtl={true}
            rootStyles={{
              position: "fixed",
              top: "4rem",
              right: 0,
              height: "calc(100vh - 4rem)",
              zIndex: 30,
            }}
            className={isMobile && !mobileOpen ? "hidden" : ""}
          >
            <div
              style={{
                padding: "1rem",
                borderBottom: "1px solid hsl(var(--border))",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src="/logo.png"
                  alt="Logo"
                  className="h-10 w-10 rounded-lg object-contain"
                />
              </div>
            </div>
            <Menu
              menuItemStyles={{
                button: ({ active }) => ({
                  backgroundColor: active
                    ? "hsl(var(--primary))"
                    : "transparent",
                  color: active
                    ? "hsl(var(--primary-foreground))"
                    : "hsl(var(--foreground))",
                  "&:hover": {
                    backgroundColor: active
                      ? "hsl(var(--primary) / 0.9)"
                      : "hsl(var(--accent))",
                    color: active
                      ? "hsl(var(--primary-foreground))"
                      : "hsl(var(--accent-foreground))",
                  },
                }),
              }}
            >
              {hasPermission("/") && (
                <MenuItem
                  icon={<Home className="size-5" />}
                  component={<NavLink to="/" end />}
                  onClick={() => { if (isMobile) setMobileOpen(false); }}
                >
                  لوحة التحكم
                </MenuItem>
              )}
              {navigationGroups.map((group) => {
                // Filter items by permission
                const visibleItems = group.items.filter(
                  (item) => item && hasPermission(item.to)
                );
                if (visibleItems.length === 0) return null;

                // Single visible item → plain MenuItem
                if (visibleItems.length === 1) {
                  const item = visibleItems[0]!;
                  return (
                    <MenuItem
                      key={item.to}
                      icon={item.icon}
                      component={<NavLink to={item.to} />}
                      onClick={() => { if (isMobile) setMobileOpen(false); }}
                    >
                      {item.label}
                    </MenuItem>
                  );
                }
                // Multiple items → SubMenu
                return (
                  <SubMenu
                    key={group.title}
                    label={group.title}
                    icon={group.icon}
                    defaultOpen={visibleItems.some(
                      (item) => item && item.to === location.pathname,
                    )}
                  >
                    {visibleItems.map((item) => (
                      <MenuItem
                        key={item!.to}
                        icon={item!.icon}
                        component={<NavLink to={item!.to} />}
                        onClick={() => { if (isMobile) setMobileOpen(false); }}
                      >
                        {item!.label}
                      </MenuItem>
                    ))}
                  </SubMenu>
                );
              })}
            </Menu>
          </Sidebar>

          {/* Main content */}
          <main
            className="min-w-0 flex-1 transition-all duration-300 flex justify-center"
            style={{
              marginRight:
                window.innerWidth >= 768
                  ? collapsed
                    ? "80px"
                    : `${drawerWidth}px`
                  : 0,
            }}
          >
            <div className={`container min-w-0 p-1 mx-auto w-full ${location.pathname.startsWith('/reservations-list') ? '' : 'max-w-7xl'}`}>
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </ShiftProvider>
  );
}
