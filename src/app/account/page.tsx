"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  MapPin,
  Heart,
  HelpCircle,
  User,
  ChevronRight,
  LogOut,
  Edit2,
} from "lucide-react";
import { Address, Order } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { useWishlist } from "@/context/WishlistContext";
import { addressRepository } from "@/lib/repositories/addressRepository";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { legalLinks } from "@/content/legal";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

function AccountContent() {
  const { user, signOut } = useAuth();
  const { count: wishlistCount } = useWishlist();
  const { showToast } = useToast();
  const router = useRouter();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (user) {
      addressRepository.list(user.id).then(setAddresses).catch(() => {});
      orderRepository.getOrdersByUser(user.id).then(setOrders).catch(() => {});
    }
  }, [user]);

  const handleSignOutConfirm = async () => {
    setIsLoggingOut(true);
    try {
      await signOut();
      setIsLogoutConfirmOpen(false);
      showToast({
        type: "info",
        title: "Signed out",
        description: "You have been logged out of Craftly.",
      });
      router.replace("/");
    } catch {
      showToast({
        type: "error",
        title: "Error",
        description: "Failed to sign out. Please try again.",
      });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const ordersCount = orders.length;
  const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0];
  const latestOrder = orders[0];

  const menuItems = [
    {
      title: "My Orders",
      description: "Track dispatches and view past purchases",
      icon: Package,
      href: "/account/orders",
      badge: `${ordersCount}`,
    },
    {
      title: "Addresses",
      description: "Manage saved delivery locations",
      icon: MapPin,
      href: "/account/addresses",
      badge: `${addresses.length}`,
    },
    {
      title: "Wishlist",
      description: "Handcrafted items saved for later",
      icon: Heart,
      href: "/wishlist",
      badge: `${wishlistCount}`,
    },
    {
      title: "Account details",
      description: "Name, mobile number, and Google email",
      icon: User,
      href: "/account/details",
    },
    {
      title: "Help & Support",
      description: "FAQs, shipping info, and customer care",
      icon: HelpCircle,
      href: "/account/help",
    },
  ];

  return (
    <div className="space-y-6 py-2">
      {/* Page Title */}
      <div>
        <h1 className="text-display-sm font-bold text-text-primary">
          My Account
        </h1>
        <p className="text-caption text-text-secondary">
          Manage your profile, orders, and delivery addresses
        </p>
      </div>

      {/* Responsive Layout:
          Mobile: Profile card at top -> clean list (incl. Logout row)
          Desktop: Left menu (profile + nav + Logout), Right content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Profile Card + Navigation Menu */}
        <div className="lg:col-span-4 space-y-4">
          {/* Profile Card */}
          <Card variant="flat" className="p-5">
            <div className="flex items-center gap-4">
              <UserAvatar user={user} size="lg" />
              <div className="flex-1 min-w-0">
                <h2 className="text-h3 font-bold text-text-primary truncate">
                  {user?.name || "Craftly Customer"}
                </h2>
                <p className="text-caption text-text-secondary truncate">
                  {user?.email}
                </p>
                {user?.phone && (
                  <p className="text-caption text-text-muted mt-0.5">
                    +91 {user.phone}
                  </p>
                )}
              </div>
            </div>
          </Card>

          {/* Clean Account Menu List */}
          <nav
            aria-label="Account menu"
            className="bg-surface rounded-2xl border border-border/80 shadow-soft-xs divide-y divide-border/60 overflow-hidden"
          >
            {menuItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] hover:bg-surface-soft/70 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-surface-soft text-primary flex items-center justify-center shrink-0 group-hover:bg-primary-subtle transition-colors">
                    <item.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-body-sm font-semibold text-text-primary block truncate">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-text-muted block truncate lg:hidden">
                      {item.description}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.badge !== undefined && (
                    <Badge variant="muted" size="sm">
                      {item.badge}
                    </Badge>
                  )}
                  <ChevronRight className="w-4 h-4 text-text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                </div>
              </Link>
            ))}

            {/* Logout Row */}
            <button
              type="button"
              onClick={() => setIsLogoutConfirmOpen(true)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-status-error-subtle/60 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-status-error"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-status-error-subtle text-status-error flex items-center justify-center shrink-0">
                  <LogOut className="w-4 h-4" />
                </div>
                <span className="text-body-sm font-semibold text-status-error">
                  Logout
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-status-error/60" />
            </button>
          </nav>

          {/* About & policies */}
          <div className="bg-surface rounded-2xl border border-border/80 shadow-soft-xs overflow-hidden">
            <p className="px-4 pt-4 pb-1 text-caption font-semibold text-text-muted uppercase tracking-wide">
              About &amp; policies
            </p>
            <nav aria-label="About and policies">
              {legalLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="flex items-center justify-between gap-3 px-4 py-3 min-h-[48px] hover:bg-surface-soft/70 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span className="text-body-sm text-text-secondary group-hover:text-text-primary">
                    {link.label}
                  </span>
                  <ChevronRight className="w-4 h-4 text-text-muted group-hover:text-primary transition-colors" />
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Right Column: Desktop Content Overview */}
        <div className="hidden lg:block lg:col-span-8 space-y-6">
          {/* Quick Metrics */}
          <div className="grid grid-cols-3 gap-4">
            <Link
              href="/account/orders"
              className="p-5 rounded-2xl bg-surface border border-border/80 hover:border-primary/40 transition-all group shadow-soft-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-caption text-text-muted font-medium">Orders</span>
                <Package className="w-4 h-4 text-primary" />
              </div>
              <div className="text-display-sm font-bold text-text-primary mt-2 group-hover:text-primary transition-colors">
                {ordersCount}
              </div>
            </Link>

            <Link
              href="/account/addresses"
              className="p-5 rounded-2xl bg-surface border border-border/80 hover:border-primary/40 transition-all group shadow-soft-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-caption text-text-muted font-medium">Saved Addresses</span>
                <MapPin className="w-4 h-4 text-primary" />
              </div>
              <div className="text-display-sm font-bold text-text-primary mt-2 group-hover:text-primary transition-colors">
                {addresses.length}
              </div>
            </Link>

            <Link
              href="/wishlist"
              className="p-5 rounded-2xl bg-surface border border-border/80 hover:border-primary/40 transition-all group shadow-soft-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-caption text-text-muted font-medium">Wishlist Items</span>
                <Heart className="w-4 h-4 text-primary" />
              </div>
              <div className="text-display-sm font-bold text-text-primary mt-2 group-hover:text-primary transition-colors">
                {wishlistCount}
              </div>
            </Link>
          </div>

          {/* Account Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Profile Details Card */}
            <Card variant="default" className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-h4 font-semibold text-text-primary">
                  Profile Summary
                </h3>
                <Link href="/account/details">
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Edit2 className="w-3.5 h-3.5" />}
                    className="min-h-[44px]"
                  >
                    Edit
                  </Button>
                </Link>
              </div>
              <div className="space-y-1.5 text-body-sm text-text-secondary">
                <p>
                  <span className="text-text-muted">Name:</span>{" "}
                  <span className="font-medium text-text-primary">{user?.name}</span>
                </p>
                <p className="truncate">
                  <span className="text-text-muted">Email:</span>{" "}
                  <span className="font-medium text-text-primary">{user?.email}</span>
                </p>
                <p>
                  <span className="text-text-muted">Phone:</span>{" "}
                  <span className="font-medium text-text-primary">
                    {user?.phone ? `+91 ${user.phone}` : "Not added yet"}
                  </span>
                </p>
              </div>
            </Card>

            {/* Default Address Card */}
            <Card variant="default" className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-h4 font-semibold text-text-primary">
                  Default Address
                </h3>
                <Link href="/account/addresses">
                  <Button variant="ghost" size="sm" className="min-h-[44px]">
                    Manage
                  </Button>
                </Link>
              </div>
              {defaultAddress ? (
                <div className="space-y-1 text-body-sm text-text-secondary">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-text-primary">
                      {defaultAddress.fullName}
                    </span>
                    <Badge variant="primary" size="sm" className="capitalize">
                      {defaultAddress.type}
                    </Badge>
                  </div>
                  <p className="line-clamp-2">{defaultAddress.addressLine1}</p>
                  <p className="text-caption text-text-muted">
                    {defaultAddress.city}, {defaultAddress.state} - {defaultAddress.pincode}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 text-body-sm text-text-secondary">
                  <p>No delivery address saved yet.</p>
                  <Link href="/account/addresses" className="inline-block">
                    <Button variant="secondary" size="sm" className="min-h-[44px]">
                      Add Address
                    </Button>
                  </Link>
                </div>
              )}
            </Card>
          </div>

          {/* Latest Order Preview */}
          <Card variant="default" className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-h4 font-semibold text-text-primary">
                Recent Order
              </h3>
              <Link href="/account/orders">
                <Button variant="ghost" size="sm" className="min-h-[44px]">
                  View All Orders
                </Button>
              </Link>
            </div>
            {latestOrder ? (
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-surface-soft border border-border/60">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-body-sm text-text-primary">
                    {latestOrder.orderNumber}
                  </p>
                  <p className="text-caption text-text-secondary truncate">
                    {latestOrder.items[0]?.title}
                    {latestOrder.items.length > 1
                      ? ` + ${latestOrder.items.length - 1} more`
                      : ""}
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <p className="font-bold text-body-sm text-text-primary">
                    ₹{latestOrder.totalPayable.toLocaleString("en-IN")}
                  </p>
                  <StatusBadge status={latestOrder.orderStatus} size="sm" />
                </div>
              </div>
            ) : (
              <p className="text-body-sm text-text-secondary">
                No orders placed yet. Explore handcrafted pieces to get started.
              </p>
            )}
          </Card>
        </div>
      </div>

      {/* Logout Confirm Dialog */}
      <ConfirmDialog
        isOpen={isLogoutConfirmOpen}
        onClose={() => setIsLogoutConfirmOpen(false)}
        onConfirm={handleSignOutConfirm}
        title="Logout of Craftly?"
        description="You will be signed out of your account on this device. Your cart and wishlist will stay saved."
        confirmLabel="Logout"
        cancelLabel="Stay Signed In"
        variant="danger"
        isLoading={isLoggingOut}
      />
    </div>
  );
}

export default function AccountPage() {
  return (
    <AuthGuard>
      <AccountContent />
    </AuthGuard>
  );
}
