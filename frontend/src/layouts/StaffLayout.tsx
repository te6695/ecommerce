import { useEffect, useState, useRef } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { usePermissions } from "../hooks/usePermissions";
import { useTheme } from "../context/ThemeContext";
import ConfirmModal from "../components/ConfirmModal";
import { useNotifications } from "../hooks/useNotifications";
import {
  LayoutDashboard,
  Users,
  Key,
  Mail,
  Settings,
  FolderOpen,
  Package,
  Tag,
  Truck,
  Receipt,
  CircleDollarSign,
  Clock,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  LogOut,
  MessageSquare,
  User,
  Menu,
  X,
  Bell,
} from "lucide-react";

type Item = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  perm?: string;
  group?: string;
};

const ALL_ITEMS: Item[] = [
  {
    to: "/staff/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    group: "Overview",
  },

  {
    to: "/staff/users",
    label: "Manage Users",
    icon: Users,
    perm: "manage_users",
    group: "Administration",
  },
  {
    to: "/staff/permissions",
    label: "Permissions & Roles",
    icon: Key,
    perm: "manage_permissions",
    group: "Administration",
  },
  {
    to: "/staff/appeals",
    label: "Appeals",
    icon: Mail,
    perm: "block_customer",
    group: "Administration",
  },
  {
    to: "/staff/settings",
    label: "System Settings",
    icon: Settings,
    perm: "manage_system_settings",
    group: "Administration",
  },

  {
    to: "/staff/categories",
    label: "Categories",
    icon: FolderOpen,
    perm: "manage_categories",
    group: "Store",
  },
  {
    to: "/staff/products",
    label: "Products",
    icon: Package,
    perm: "manage_products",
    group: "Store",
  },
  {
    to: "/staff/inventory",
    label: "Inventory",
    icon: Tag,
    perm: "manage_inventory",
    group: "Store",
  },
  {
    to: "/staff/supplier",
    label: "Supplier API",
    icon: Truck,
    perm: "buy_via_supplier_api",
    group: "Store",
  },

  {
    to: "/staff/orders",
    label: "Customer Orders",
    icon: Receipt,
    perm: "manage_orders",
    group: "Orders",
  },
  {
    to: "/staff/refunds",
    label: "Refunds",
    icon: CircleDollarSign,
    perm: "manage_refunds",
    group: "Orders",
  },
  {
    to: "/staff/chats",
    label: "Chat Queue",
    icon: MessageSquare,
    perm: "manage_refunds",
    group: "Orders",
  },
  {
    to: "/staff/shipping/review",
    label: "Review Shipping Delay",
    icon: Clock,
    perm: "manage_orders",
    group: "Orders",
  },

  {
    to: "/staff/reports",
    label: "View reports",
    icon: TrendingUp,
    perm: "view_reports",
    group: "Analytics",
  },

  {
    to: "/staff/profile",
    label: "My Profile",
    icon: User,
    group: "Account",
  },
];

export default function StaffLayout() {
  const { user, logout } = useAuth();
  const { hasPerm } = usePermissions();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const notificationRef = useRef<HTMLDivElement>(null);

  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    deleteNotification,
  } = useNotifications();

  const role = user?.role || "";
  const email = user?.email || "";

  const items = ALL_ITEMS.filter((it) =>
    !it.perm ? true : hasPerm(it.perm)
  );

  const grouped = items.reduce<Record<string, Item[]>>(
    (acc, it) => {
      const g = it.group || "Other";
      (acc[g] = acc[g] || []).push(it);
      return acc;
    },
    {}
  );

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(
          event.target as Node
        )
      ) {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );
    };
  }, []);

  const doLogout = () => {
    setConfirmLogout(false);
    setNotificationsOpen(false);
    logout();
    navigate("/login");
  };

  const SidebarInner = ({
    collapsed,
    onClose,
  }: {
    collapsed: boolean;
    onClose?: () => void;
  }) => (
    <>
      <div className="px-3 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between overflow-hidden h-[64px]">
        {!collapsed ? (
          <div className="min-w-0 flex items-center gap-2">
            <div className="min-w-0">
              <p className="text-sm italic text-gray-500 truncate flex items-center gap-1.5">
                <span>Role:</span>

                <span className="not-italic font-semibold bg-gradient-to-r from-indigo-500 to-purple-600 bg-clip-text text-transparent capitalize">
                  {role.replace(/_/g, " ")}
                </span>
              </p>

              <p className="text-[11px] text-gray-500 truncate">
                {email}
              </p>
            </div>
          </div>
        ) : (
          <div />
        )}

        {onClose ? (
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            onClick={() =>
              setIsCollapsed(!isCollapsed)
            }
            className={`p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 ${
              collapsed ? "mx-auto" : ""
            }`}
            title={
              collapsed
                ? "Expand Sidebar"
                : "Collapse Sidebar"
            }
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4 scrollbar-thin">
        {Object.entries(grouped).map(
          ([group, groupItems]) => (
            <div key={group}>
              {!collapsed && (
                <p className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  {group}
                </p>
              )}

              <div className="space-y-0.5">
                {groupItems.map((it) => {
                  const active =
                    location.pathname === it.to;

                  const IconComponent = it.icon;

                  return (
                    <Link
                      key={it.to}
                      to={it.to}
                      title={
                        collapsed
                          ? it.label
                          : ""
                      }
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${
                        collapsed
                          ? "justify-center"
                          : ""
                      } ${
                        active
                          ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium"
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100"
                      }`}
                    >
                      <IconComponent
                        className={`w-5 h-5 shrink-0 ${
                          active
                            ? "text-blue-600 dark:text-blue-400"
                            : ""
                        }`}
                      />

                      {!collapsed && (
                        <span className="truncate">
                          {it.label}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          )
        )}
      </nav>

      <div
        className={`border-t border-gray-100 dark:border-gray-800 p-2 flex ${
          collapsed
            ? "flex-col gap-2 items-center"
            : "items-center gap-2"
        }`}
      >
        <button
          onClick={() =>
            setConfirmLogout(true)
          }
          className={`flex items-center text-red-600 hover:text-red-700 transition-colors ${
            collapsed
              ? "w-9 h-9 justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20"
              : "flex-1 text-sm px-3 py-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 gap-2"
          }`}
          title="Logout"
        >
          <LogOut className="w-4 h-4 shrink-0" />

          {!collapsed && (
            <span>Logout</span>
          )}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen w-full flex bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">

      {/* DESKTOP SIDEBAR */}
      <aside
        className={`hidden md:flex ${
          isCollapsed ? "w-16" : "w-60"
        } shrink-0 bg-white dark:bg-gray-900 flex-col h-screen sticky top-0 transition-all duration-300 z-30 border-r border-gray-100 dark:border-gray-800`}
      >
        <SidebarInner
          collapsed={isCollapsed}
        />
      </aside>

      {/* MOBILE DRAWER */}
      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={() =>
              setMobileOpen(false)
            }
            aria-hidden="true"
          />

          <aside className="fixed left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-white dark:bg-gray-900 z-50 flex flex-col md:hidden shadow-2xl animate-in slide-in-from-left duration-200">
            <SidebarInner
              collapsed={false}
              onClose={() =>
                setMobileOpen(false)
              }
            />
          </aside>
        </>
      )}

      <div className="flex-1 flex flex-col min-w-0">

        {/* MOBILE TOP BAR */}
        <header className="md:hidden sticky top-0 z-30 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-3 py-2.5 flex items-center gap-2">

          <button
            onClick={() =>
              setMobileOpen(true)
            }
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* MOBILE NOTIFICATIONS */}
          <div
            className="relative"
            ref={notificationRef}
          >
            <button
              type="button"
              onClick={() =>
                setNotificationsOpen(
                  (v) => !v
                )
              }
              aria-label="Notifications"
              aria-expanded={
                notificationsOpen
              }
              className="relative w-9 h-9 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <Bell className="w-4 h-4" />

              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                  {unreadCount > 99
                    ? "99+"
                    : unreadCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <NotificationPanel
                notifications={notifications}
                unreadCount={unreadCount}
                markRead={markRead}
                markAllRead={markAllRead}
                deleteNotification={
                  deleteNotification
                }
                navigate={navigate}
                onClose={() =>
                  setNotificationsOpen(
                    false
                  )
                }
              />
            )}
          </div>
        </header>

        {/* DESKTOP TOP BAR */}
        <header className="hidden md:flex sticky top-0 z-20 h-16 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-4 lg:px-6 items-center justify-end">
          <div className="flex items-center gap-2">

            {/* NOTIFICATIONS */}
            <div
              className="relative"
              ref={notificationRef}
            >
              <button
                type="button"
                onClick={() =>
                  setNotificationsOpen(
                    (v) => !v
                  )
                }
                aria-label="Notifications"
                aria-expanded={
                  notificationsOpen
                }
                title="Notification"
                className="relative w-10 h-10 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <Bell className="w-5 h-5" />

                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">
                    {unreadCount > 99
                      ? "99+"
                      : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <NotificationPanel
                  notifications={notifications}
                  unreadCount={unreadCount}
                  markRead={markRead}
                  markAllRead={markAllRead}
                  deleteNotification={
                    deleteNotification
                  }
                  navigate={navigate}
                  onClose={() =>
                    setNotificationsOpen(
                      false
                    )
                  }
                />
              )}
            </div>

            {/* THEME */}
            <button
              onClick={toggle}
              className="w-10 h-10 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              title="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 md:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>

      <ConfirmModal
        open={confirmLogout}
        title="Log out?"
        message="Are you sure you want to log out of your account?"
        confirmLabel="Log out"
        cancelLabel="Cancel"
        danger
        onConfirm={doLogout}
        onCancel={() =>
          setConfirmLogout(false)
        }
      />
    </div>
  );
}

function NotificationPanel({
  notifications,
  unreadCount,
  markRead,
  markAllRead,
  deleteNotification,
  navigate,
  onClose,
}: {
  notifications: any[];
  unreadCount: number;
  markRead: (id: string) => void;
  markAllRead: () => void;
  deleteNotification: (id: string) => void;
  navigate: (path: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute right-0 top-full mt-2 w-80 max-w-[90vw] z-[100]">
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">

        {/* HEADER */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">

          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600" />

            <h3 className="font-semibold text-sm">
              Notifications
            </h3>

            {unreadCount > 0 && (
              <span className="text-[10px] font-semibold bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-1.5 py-0.5 rounded-full">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs text-blue-600 hover:text-blue-700"
              >
                Mark all read
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              title="Close"
              className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* NOTIFICATION LIST */}
        <div className="max-h-[420px] overflow-y-auto">

          {notifications.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Bell className="w-8 h-8 mx-auto text-gray-300 dark:text-gray-700 mb-2" />

              <p className="text-sm text-gray-500 dark:text-gray-400">
                No notifications
              </p>
            </div>
          ) : (
            notifications.map(
              (notification) => (
                <div
                  key={notification.id}
                  className={`w-full px-4 py-3 border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors ${
                    !notification.is_read
                      ? "bg-blue-50/50 dark:bg-blue-950/20"
                      : ""
                  }`}
                >
                  <div className="flex gap-3">

                    {/* NOTIFICATION CONTENT */}
                    <button
                      type="button"
                      onClick={() => {
                        markRead(
                          notification.id
                        );

                        onClose();

                        if (
                          notification.link
                        ) {
                          navigate(
                            notification.link
                          );
                        }
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex gap-3">

                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                            !notification.is_read
                              ? "bg-blue-100 dark:bg-blue-900/40"
                              : "bg-gray-100 dark:bg-gray-800"
                          }`}
                        >
                          <Bell
                            className={`w-4 h-4 ${
                              !notification.is_read
                                ? "text-blue-600"
                                : "text-gray-500"
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">

                          <div className="flex items-start justify-between gap-2">

                            <p
                              className={`text-sm ${
                                !notification.is_read
                                  ? "font-semibold text-gray-900 dark:text-gray-100"
                                  : "font-medium text-gray-700 dark:text-gray-300"
                              }`}
                            >
                              {
                                notification.title
                              }
                            </p>

                            {!notification.is_read && (
                              <span className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                            )}

                          </div>

                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-3">
                            {
                              notification.message
                            }
                          </p>

                          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                            {new Date(
                              notification.created_at
                            ).toLocaleString()}
                          </p>

                        </div>
                      </div>
                    </button>

                    {/* DELETE NOTIFICATION */}
                    <button
                      type="button"
                      onClick={() =>
                        deleteNotification(
                          notification.id
                        )
                      }
                      aria-label="Delete notification"
                      title="Delete notification"
                      className="shrink-0 self-start p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>

                  </div>
                </div>
              )
            )
          )}

        </div>
      </div>
    </div>
  );
}