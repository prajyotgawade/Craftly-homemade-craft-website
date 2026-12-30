"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AnnouncementBar } from "./AnnouncementBar";
import { Container } from "./Container";
import { TopBar } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { PageTransition } from "./PageTransition";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/context/AuthContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { CartProvider } from "@/context/CartContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { Footer } from "./Footer";
import { CookieNotice } from "@/components/legal/CookieNotice";

export interface AppShellProps {
  children: React.ReactNode;
}

/**
 * Global AppShell providing app-wide contexts. Storefront chrome (announcement,
 * header, bottom navigation) is deliberately skipped inside `/admin`, which has
 * its own responsive admin shell.
 */
export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");

  return (
    <ToastProvider>
      <AuthProvider>
        <WishlistProvider>
          <CartProvider>
            <NotificationProvider>
              {isAdmin ? (
                <div className="min-h-screen min-h-[100dvh] bg-background text-text-primary">
                  {children}
                </div>
              ) : (
                <div className="flex flex-col min-h-screen min-h-[100dvh] bg-background text-text-primary">
                  <AnnouncementBar />
                  <TopBar />
                  <main className="flex-1 w-full pb-24 lg:pb-12 pt-4">
                    <Container>
                      <PageTransition>{children}</PageTransition>
                    </Container>
                  </main>
                  <Footer />
                  <BottomNav />
                  <CookieNotice />
                </div>
              )}
              <ServiceWorkerRegister />
            </NotificationProvider>
          </CartProvider>
        </WishlistProvider>
      </AuthProvider>
    </ToastProvider>
  );
};
