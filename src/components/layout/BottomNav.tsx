"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { Home, Grid, Heart, ShoppingBag, User } from "lucide-react";
import { useScrollDirection } from "@/hooks/useScrollDirection";
import { useWishlist } from "@/context/WishlistContext";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: number;
  isAccount?: boolean;
}

export const BottomNav: React.FC = () => {
  const pathname = usePathname();
  const { scrollDirection } = useScrollDirection(12);
  const { count: wishlistCount } = useWishlist();
  const { itemCount: cartCount } = useCart();
  const { user, isAuthenticated } = useAuth();

  const navItems: NavItem[] = [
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

  const isHidden = scrollDirection === "down";

  return (
    <motion.nav
      aria-label="Mobile navigation"
      initial={{ y: 0 }}
      animate={{ y: isHidden ? "100%" : 0 }}
      transition={{ duration: 0.24, ease: [0.25, 1, 0.5, 1] }}
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-surface border-t border-border shadow-bottom-nav pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto px-1">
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
                "relative flex flex-col items-center justify-center h-full py-1 text-center transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl",
                isActive ? "text-primary font-semibold" : "text-text-secondary hover:text-text-primary"
              )}
            >
              {/* Active pill indicator */}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-1 bg-primary-subtle rounded-xl pointer-events-none"
                />
              )}

              {/* Icon Container with Badge */}
              <div className="relative z-10 flex items-center justify-center">
                {item.isAccount && isAuthenticated ? (
                  <UserAvatar
                    user={user}
                    size="sm"
                    className={cn(
                      "bg-primary text-white transition-transform",
                      isActive ? "scale-110 ring-2 ring-primary/30" : ""
                    )}
                  />
                ) : (
                  <item.icon
                    className={cn(
                      "w-5 h-5 transition-transform",
                      isActive ? "scale-110 stroke-[2.2]" : "stroke-[1.8]"
                    )}
                  />
                )}
                {item.badge ? (
                  <motion.span
                    key={item.badge}
                    initial={{ scale: 0.6 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 25 }}
                    className="absolute -top-1.5 -right-2 flex items-center justify-center min-w-[17px] h-[17px] px-1 text-[10px] font-bold text-white bg-primary rounded-full border border-surface shadow-soft-xs"
                  >
                    {item.badge}
                  </motion.span>
                ) : null}
              </div>

              {/* Label */}
              <span className="relative z-10 text-[11px] leading-tight mt-1 tracking-tight">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </motion.nav>
  );
};

