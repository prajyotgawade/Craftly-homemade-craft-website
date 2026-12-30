"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Search, Bell, ShoppingBag, Heart, Grid, Home, User, CheckCheck } from "lucide-react";
import { useScrollDirection } from "@/hooks/useScrollDirection";
import { useWishlist } from "@/context/WishlistContext";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { formatUnreadBadgeCount } from "@/lib/notifications";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { Container } from "./Container";
import { cn } from "@/lib/utils";

function formatShortTime(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const TopBar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { isScrolled } = useScrollDirection();
  const { count: wishlistCount } = useWishlist();
  const { itemCount: cartCount } = useCart();
  const { user, isAuthenticated } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();

  const [isBellOpen, setIsBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  const badgeText = isAuthenticated ? formatUnreadBadgeCount(unreadCount) : null;
  const latestFive = notifications.slice(0, 5);

  useEffect(() => {
    setIsBellOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isBellOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setIsBellOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsBellOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isBellOpen]);

  const navItems = [
    { label: "Home", href: "/", icon: Home },
    { label: "Categories", href: "/categories", icon: Grid },
    { label: "Wishlist", href: "/wishlist", icon: Heart, badge: wishlistCount > 0 ? wishlistCount : undefined },
    { label: "Cart", href: "/cart", icon: ShoppingBag, badge: cartCount > 0 ? cartCount : undefined },
    {
      label: isAuthenticated && user?.name ? user.name.split(" ")[0] : "Account",
      href: "/account",
      icon: User,
      isAccount: true,
    },
  ];

  const handleNotificationClick = async (notifId: string, orderId?: string) => {
    await markAsRead(notifId);
    setIsBellOpen(false);
    router.push(orderId ? `/account/orders/${encodeURIComponent(orderId)}` : "/notifications");
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-30 w-full transition-all duration-200 bg-surface border-b",
        isScrolled
          ? "border-border shadow-top-bar py-2.5"
          : "border-border/70 py-3.5"
      )}
    >
      <Container>
        <div className="flex items-center justify-between gap-4">
          {/* Logo Wordmark */}
          <Link
            href="/"
            className="flex items-center gap-1.5 min-h-[44px] group select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
          >
            <span className="text-2xl font-bold tracking-tight text-text-primary font-sans">
              Craftly
            </span>
            <span className="w-2 h-2 rounded-full bg-primary mb-1 group-hover:scale-125 transition-transform" />
          </Link>

          {/* Desktop Navigation Links (>=1024px) */}
          <nav
            aria-label="Desktop primary navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {navItems.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative px-4 min-h-[44px] rounded-xl text-body-sm font-medium transition-colors flex items-center gap-2",
                    isActive
                      ? "text-primary bg-primary-subtle font-semibold"
                      : "text-text-secondary hover:text-text-primary hover:bg-surface-soft"
                  )}
                >
                  {item.isAccount && isAuthenticated ? (
                    <UserAvatar
                      user={user}
                      size="xs"
                      className="bg-primary text-white"
                    />
                  ) : (
                    <item.icon className="w-4 h-4" />
                  )}
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="inline-flex items-center justify-center px-1.5 py-0.2 text-[11px] font-bold text-white bg-primary rounded-full">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right Action Icons */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Search Icon */}
            <Link
              href="/search"
              aria-label="Search catalog"
              className={cn(
                "min-w-[44px] min-h-[44px] flex items-center justify-center text-text-secondary hover:text-text-primary rounded-xl hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                pathname === "/search" && "text-primary bg-primary-subtle"
              )}
            >
              <Search className="w-5 h-5" />
            </Link>

            {/* Mobile Notification Bell -> Direct link to /notifications */}
            <Link
              href="/notifications"
              aria-label={
                badgeText
                  ? `Notifications (${unreadCount} unread)`
                  : "Notifications"
              }
              className={cn(
                "lg:hidden relative min-w-[44px] min-h-[44px] flex items-center justify-center text-text-secondary hover:text-text-primary rounded-xl hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                pathname === "/notifications" && "text-primary bg-primary-subtle"
              )}
            >
              <Bell className="w-5 h-5" />
              {badgeText && (
                <motion.span
                  key={badgeText}
                  initial={{ scale: 0.7 }}
                  animate={{ scale: [1, 1.25, 1] }}
                  transition={{ duration: 0.25 }}
                  className="absolute top-1.5 right-1.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-primary rounded-full ring-2 ring-surface"
                >
                  {badgeText}
                </motion.span>
              )}
            </Link>

            {/* Desktop Notification Bell -> Opens dropdown with latest 5 + View all */}
            <div ref={bellRef} className="hidden lg:block relative">
              <button
                type="button"
                aria-label={
                  badgeText
                    ? `Notifications (${unreadCount} unread)`
                    : "Notifications"
                }
                aria-expanded={isBellOpen}
                aria-haspopup="true"
                onClick={() => setIsBellOpen((prev) => !prev)}
                className={cn(
                  "relative min-w-[44px] min-h-[44px] flex items-center justify-center text-text-secondary hover:text-text-primary rounded-xl hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  (pathname === "/notifications" || isBellOpen) &&
                    "text-primary bg-primary-subtle"
                )}
              >
                <Bell className="w-5 h-5" />
                {badgeText && (
                  <motion.span
                    key={badgeText}
                    initial={{ scale: 0.7 }}
                    animate={{ scale: [1, 1.25, 1] }}
                    transition={{ duration: 0.25 }}
                    className="absolute top-1.5 right-1.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-primary rounded-full ring-2 ring-surface"
                  >
                    {badgeText}
                  </motion.span>
                )}
              </button>

              <AnimatePresence>
                {isBellOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    role="region"
                    aria-label="Recent notifications"
                    className="absolute right-0 mt-2 w-80 bg-surface rounded-2xl border border-border shadow-soft-xl overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-border/70 flex items-center justify-between gap-2 bg-surface-soft/50">
                      <span className="text-body-sm font-bold text-text-primary">
                        Notifications
                      </span>
                      {isAuthenticated && unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllAsRead}
                          className="inline-flex items-center gap-1 text-caption font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Mark all read</span>
                        </button>
                      )}
                    </div>

                    {!isAuthenticated ? (
                      <div className="p-5 text-center space-y-2">
                        <p className="text-caption text-text-secondary">
                          Sign in to see live updates for your orders and deliveries.
                        </p>
                        <Link
                          href="/login?next=/notifications"
                          onClick={() => setIsBellOpen(false)}
                          className="inline-block text-caption font-semibold text-primary hover:underline"
                        >
                          Sign in with Google
                        </Link>
                      </div>
                    ) : latestFive.length === 0 ? (
                      <div className="p-5 text-center text-caption text-text-muted">
                        You have no notifications yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-border/50 max-h-80 overflow-y-auto">
                        {latestFive.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n.id, n.orderId)}
                            className={cn(
                              "w-full text-left px-4 py-3 hover:bg-surface-soft/80 transition-colors flex items-start gap-2.5",
                              !n.isRead && "bg-primary-subtle/20"
                            )}
                          >
                            <span
                              className={cn(
                                "w-2 h-2 rounded-full shrink-0 mt-1.5",
                                n.isRead ? "bg-transparent" : "bg-primary"
                              )}
                              aria-hidden="true"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-caption font-semibold text-text-primary truncate">
                                  {n.title}
                                </span>
                                <span className="text-[11px] text-text-muted shrink-0">
                                  {formatShortTime(n.createdAt)}
                                </span>
                              </div>
                              <p className="text-[12px] text-text-secondary line-clamp-2 mt-0.5">
                                {n.message}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="px-4 py-2.5 border-t border-border/70 bg-surface-soft/40 text-center">
                      <Link
                        href="/notifications"
                        onClick={() => setIsBellOpen(false)}
                        className="text-caption font-semibold text-primary hover:underline inline-flex items-center justify-center min-h-[36px] px-2"
                      >
                        View all
                      </Link>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Mobile quick-cart icon on top bar */}
            <Link
              href="/cart"
              aria-label="Cart"
              className={cn(
                "relative min-w-[44px] min-h-[44px] flex items-center justify-center text-text-secondary hover:text-text-primary rounded-xl hover:bg-surface-soft transition-colors lg:hidden",
                pathname === "/cart" && "text-primary bg-primary-subtle"
              )}
            >
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex items-center justify-center min-w-[16px] h-[16px] px-1 text-[10px] font-bold text-white bg-primary rounded-full ring-2 ring-surface">
                  {cartCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </Container>
    </header>
  );
};
