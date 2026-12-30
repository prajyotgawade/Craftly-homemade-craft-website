"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Package,
  Box,
  Tag,
  Image as ImageIcon,
  Star,
  BarChart2,
  Users,
  Settings,
  LogOut,
  Store,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  ShieldAlert,
  ChevronDown,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { AdminRole, AdminUser } from "@/types/admin";
import { getAdminRole, getSellerConfigByEmail } from "@/config/admins";
import { getSellerAccountBySellerId } from "@/lib/repositories/sellerAccountRepository";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { Skeleton } from "@/components/ui/Skeleton";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "Orders", href: "/admin/orders", icon: Package },
  { label: "Products", href: "/admin/products", icon: Box },
  { label: "Categories", href: "/admin/categories", icon: Tag, adminOnly: true },
  { label: "Banners", href: "/admin/banners", icon: ImageIcon, adminOnly: true },
  { label: "Reviews", href: "/admin/reviews", icon: Star },
  { label: "Earnings", href: "/admin/earnings", icon: BarChart2 },
  { label: "Sellers", href: "/admin/sellers", icon: Users, adminOnly: true },
  { label: "Settings", href: "/admin/settings", icon: Settings, adminOnly: true },
];

const AdminContext = createContext<AdminUser | null>(null);

export function useAdminUser(): AdminUser {
  const user = useContext(AdminContext);
  if (!user) throw new Error("useAdminUser must be used inside the admin layout.");
  return user;
}

function getPageTitle(pathname: string): string {
  if (pathname === "/admin") return "Dashboard";
  const match = NAV_ITEMS.find(
    (item) => item.href !== "/admin" && pathname.startsWith(item.href)
  );
  if (match) return match.label;
  if (pathname.includes("/orders/")) return "Order details";
  if (pathname.includes("/products/")) return "Product details";
  return "Admin";
}

function isItemActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

const AccessDenied: React.FC<{ email?: string }> = ({ email }) => {
  const router = useRouter();
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-surface border border-border rounded-3xl p-8 text-center shadow-soft-md">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-status-error-subtle flex items-center justify-center mb-5">
          <ShieldAlert className="w-8 h-8 text-status-error" />
        </div>
        <h1 className="text-h2 font-bold text-text-primary">Access Denied</h1>
        <p className="mt-2 text-body-sm text-text-secondary leading-relaxed">
          This area is for Craftly administrators and registered sellers only.
          {email ? ` You are signed in as ${email}.` : ""}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button variant="primary" size="md" fullWidth onClick={() => router.push("/")}>
            Return to store
          </Button>
          <Button
            variant="ghost"
            size="md"
            fullWidth
            onClick={() => router.push("/login?next=/admin")}
          >
            Switch account
          </Button>
        </div>
      </div>
    </div>
  );
};

const AccessLoading: React.FC = () => (
  <div className="min-h-screen bg-background p-6" aria-busy="true" aria-label="Checking access">
    <div className="mx-auto max-w-6xl space-y-6">
      <Skeleton className="h-14 w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  </div>
);

const AdminLayout: React.FC<{ adminUser: AdminUser; children: React.ReactNode }> = ({
  adminUser,
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut, user } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const navItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => !item.adminOnly || adminUser.role === "admin"),
    [adminUser.role]
  );

  useEffect(() => {
    const saved = localStorage.getItem("craftly_admin_sidebar_collapsed");
    if (saved !== null) setCollapsed(saved === "true");
  }, []);

  useEffect(() => {
    localStorage.setItem("craftly_admin_sidebar_collapsed", String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    router.replace("/login");
  }, [router, signOut]);

  const displayName = adminUser.displayName || adminUser.name;
  const title = getPageTitle(pathname);

  const navContent = (compact: boolean) => (
    <>
      <div
        className={cn(
          "flex items-center h-16 px-4 border-b border-border shrink-0",
          compact && "justify-center px-2"
        )}
      >
        <Link
          href="/admin"
          className="flex items-center gap-2 min-w-0"
          aria-label="Craftly Admin dashboard"
        >
          <span className="text-xl font-bold tracking-tight text-text-primary">
            {compact ? "C" : "Craftly"}
          </span>
          {!compact && (
            <span className="text-caption font-semibold uppercase tracking-wider text-primary">
              Admin
            </span>
          )}
        </Link>
        {!compact && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse sidebar"
            className="ml-auto hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-xl text-text-secondary hover:bg-surface-soft hover:text-text-primary"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Admin navigation">
        {navItems.map((item) => {
          const active = isItemActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              title={compact ? item.label : undefined}
              className={cn(
                "flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium transition-colors",
                active
                  ? "bg-primary-subtle text-primary"
                  : "text-text-secondary hover:bg-surface-soft hover:text-text-primary",
                compact && "justify-center px-2"
              )}
            >
              <item.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              {!compact && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3 shrink-0">
        <Link
          href="/"
          target="_blank"
          rel="noreferrer"
          className={cn(
            "flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium text-text-secondary hover:bg-surface-soft hover:text-text-primary",
            compact && "justify-center px-2"
          )}
          title={compact ? "View store" : undefined}
        >
          <Store className="w-5 h-5 shrink-0" aria-hidden="true" />
          {!compact && (
            <>
              <span>View store</span>
              <ExternalLink className="w-3.5 h-3.5 ml-auto" aria-hidden="true" />
            </>
          )}
        </Link>
        <div
          className={cn(
            "flex items-center gap-3 px-3 py-2 mt-1",
            compact && "justify-center px-2"
          )}
        >
          <UserAvatar user={user} size="sm" />
          {!compact && (
            <div className="min-w-0">
              <p className="text-caption font-semibold text-text-primary truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-text-muted capitalize">{adminUser.role}</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className={cn(
            "w-full flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium text-text-secondary hover:bg-status-error-subtle hover:text-status-error",
            compact && "justify-center px-2"
          )}
          title={compact ? "Sign out" : undefined}
        >
          <LogOut className="w-5 h-5 shrink-0" aria-hidden="true" />
          {!compact && <span>Sign out</span>}
        </button>
      </div>
    </>
  );

  return (
    <AdminContext.Provider value={adminUser}>
      <div className="min-h-screen min-h-[100dvh] bg-background">
        <a
          href="#admin-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-surface focus:px-4 focus:py-2 focus:rounded-xl focus:shadow-soft-md"
        >
          Skip to content
        </a>

        {/* Desktop sidebar */}
        <aside
          className={cn(
            "hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col bg-surface border-r border-border transition-[width] duration-200",
            collapsed ? "w-20" : "w-64"
          )}
          aria-label="Admin sidebar"
        >
          {navContent(collapsed)}
          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="absolute top-4 -right-3 w-7 h-7 rounded-full bg-surface border border-border shadow-soft-sm flex items-center justify-center text-text-secondary hover:text-text-primary"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </aside>

        {/* Mobile drawer */}
        <AnimatePresence>
          {drawerOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawerOpen(false)}
                className="fixed inset-0 z-40 bg-text-primary/40 backdrop-blur-sm lg:hidden"
                aria-hidden="true"
              />
              <motion.aside
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ type: "spring", stiffness: 380, damping: 34 }}
                className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-surface border-r border-border flex flex-col lg:hidden"
                aria-label="Admin navigation drawer"
              >
                <div className="flex items-center justify-between h-16 px-4 border-b border-border">
                  <span className="text-h4 font-bold text-text-primary">Craftly Admin</span>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Close menu"
                    className="inline-flex items-center justify-center w-11 h-11 rounded-xl text-text-secondary hover:bg-surface-soft hover:text-text-primary"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Admin navigation">
                  {navItems.map((item) => {
                    const active = isItemActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setDrawerOpen(false)}
                        className={cn(
                          "flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium",
                          active
                            ? "bg-primary-subtle text-primary"
                            : "text-text-secondary hover:bg-surface-soft hover:text-text-primary"
                        )}
                      >
                        <item.icon className="w-5 h-5" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
                <div className="border-t border-border p-3">
                  <Link
                    href="/"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium text-text-secondary hover:bg-surface-soft"
                  >
                    <Store className="w-5 h-5" aria-hidden="true" />
                    <span>View store</span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-body-sm font-medium text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                  >
                    <LogOut className="w-5 h-5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <div
          className={cn(
            "transition-[padding] duration-200",
            collapsed ? "lg:pl-20" : "lg:pl-64"
          )}
        >
          <header className="sticky top-0 z-20 h-16 bg-surface/95 backdrop-blur border-b border-border">
            <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open admin menu"
                className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl text-text-secondary hover:bg-surface-soft hover:text-text-primary"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wider text-text-muted font-semibold">
                  {adminUser.role === "admin" ? "Platform admin" : "Seller studio"}
                </p>
                <h1 className="text-body font-semibold text-text-primary truncate">{title}</h1>
              </div>

              <Link
                href="/"
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-2 h-11 px-3 rounded-xl text-caption font-semibold text-text-secondary hover:bg-surface-soft hover:text-text-primary"
              >
                <Store className="w-4 h-4" aria-hidden="true" />
                View store
              </Link>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 h-11 pl-1.5 pr-2 rounded-xl hover:bg-surface-soft"
                >
                  <UserAvatar user={user} size="sm" />
                  <span className="hidden md:block max-w-[140px] truncate text-caption font-semibold text-text-primary">
                    {displayName}
                  </span>
                  <ChevronDown className="w-4 h-4 text-text-secondary" aria-hidden="true" />
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      role="menu"
                      className="absolute right-0 mt-2 w-60 bg-surface border border-border rounded-2xl shadow-soft-lg p-2"
                    >
                      <div className="px-3 py-2 border-b border-border/60 mb-1">
                        <p className="text-body-sm font-semibold text-text-primary truncate">
                          {displayName}
                        </p>
                        <p className="text-caption text-text-muted truncate">{adminUser.email}</p>
                        <p className="text-[11px] text-text-muted capitalize mt-0.5">
                          {adminUser.role} access
                        </p>
                      </div>
                      <Link
                        href="/"
                        target="_blank"
                        rel="noreferrer"
                        role="menuitem"
                        className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-body-sm text-text-secondary hover:bg-surface-soft hover:text-text-primary"
                      >
                        <Store className="w-4 h-4" aria-hidden="true" />
                        View store
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-body-sm text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                      >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                        Sign out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </header>

          <main id="admin-content" className="px-4 sm:px-6 lg:px-8 py-6 pb-16">
            <div className="mx-auto w-full max-w-7xl">{children}</div>
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
};

export const AdminLayoutProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [accessState, setAccessState] = useState<"loading" | "denied" | "ready">(
    "loading"
  );

  useEffect(() => {
    if (status === "loading") {
      setAccessState("loading");
      return;
    }

    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/admin")}`);
      setAccessState("loading");
      return;
    }

    if (isSupabaseMode()) {
      // Roles come from the profiles table via SupabaseAuthService. The
      // middleware has already re-verified the role server-side for /admin.
      if (user.role === "admin") {
        setAdminUser({
          id: user.id,
          email: user.email,
          name: user.name,
          role: "admin",
          displayName: user.name,
        });
        setAccessState("ready");
        return;
      }

      if (user.role === "seller" && user.sellerId) {
        setAdminUser({
          id: user.id,
          email: user.email,
          name: user.name,
          role: "seller",
          sellerId: user.sellerId,
          displayName: user.sellerName || user.name,
        });
        setAccessState("ready");
        return;
      }

      setAdminUser(null);
      setAccessState("denied");
      return;
    }

    const role = getAdminRole(user);
    if (!role) {
      setAdminUser(null);
      setAccessState("denied");
      return;
    }

    if (role === "seller") {
      const config = getSellerConfigByEmail(user.email);
      if (!config) {
        setAdminUser(null);
        setAccessState("denied");
        return;
      }
      const account = getSellerAccountBySellerId(config.sellerId);
      if (account && !account.isActive) {
        setAdminUser(null);
        setAccessState("denied");
        return;
      }
      setAdminUser({
        id: user.id,
        email: user.email,
        name: user.name,
        role,
        sellerId: config.sellerId,
        displayName: account?.displayName || config.displayName,
      });
    } else {
      setAdminUser({
        id: user.id,
        email: user.email,
        name: user.name,
        role,
        displayName: user.name,
      });
    }
    setAccessState("ready");
  }, [user, status, router, pathname]);

  if (accessState === "loading") return <AccessLoading />;
  if (accessState === "denied") return <AccessDenied email={user?.email} />;
  if (!adminUser) return <AccessDenied email={user?.email} />;

  return <AdminLayout adminUser={adminUser}>{children}</AdminLayout>;
};

export default AdminLayoutProvider;
