"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ShieldCheck, Heart, PackageCheck, ArrowLeft, FlaskConical } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { fadeInUp } from "@/lib/motion";
import { ADMIN_EMAILS, SELLER_CONFIG } from "@/config/admins";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { sanitizeNextPath } from "@/lib/auth/redirect";

const DEMO_ACCOUNTS = [
  ...ADMIN_EMAILS.map((email) => ({
    value: email,
    label: `Admin · ${email}`,
  })),
  ...SELLER_CONFIG.map((seller) => ({
    value: seller.email,
    label: `Seller · ${seller.displayName}`,
  })),
];

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, isAuthenticated, signInWithMockEmail } = useAuth();
  const { showToast } = useToast();
  const [demoEmail, setDemoEmail] = useState(ADMIN_EMAILS[0] || "");
  const [demoLoading, setDemoLoading] = useState(false);
  const [redirectOverride, setRedirectOverride] = useState<string | null>(null);
  const showMockAccess = !isSupabaseMode();

  const nextUrl = sanitizeNextPath(searchParams.get("next"), "/account");
  const authError = searchParams.get("error");

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(redirectOverride || nextUrl);
    }
  }, [isAuthenticated, nextUrl, redirectOverride, router]);

  useEffect(() => {
    if (!authError) return;
    showToast({
      type: "error",
      title: "Sign-in could not be completed",
      description: "Please try again or contact support if it keeps happening.",
    });
  }, [authError, showToast]);

  const handleSuccess = () => {
    showToast({
      type: "success",
      title: "Signed in successfully",
      description: "Welcome to Craftly!",
    });
    router.replace(nextUrl);
  };

  const handleGoogleError = (error: unknown) => {
    showToast({
      type: "error",
      title: "Google sign-in failed",
      description:
        error instanceof Error
          ? error.message
          : "Please check your Supabase and Google OAuth configuration.",
    });
  };

  const handleDemoSignIn = async () => {
    setDemoLoading(true);
    setRedirectOverride(searchParams.get("next") ? nextUrl : "/admin");
    try {
      const demoUser = await signInWithMockEmail(demoEmail);
      showToast({
        type: "success",
        title: `Signed in as ${demoUser.name}`,
        description:
          demoUser.role === "admin"
            ? "Opening the platform admin panel."
            : "Opening your seller studio.",
      });
    } catch (error) {
      setRedirectOverride(null);
      showToast({
        type: "error",
        title: "Demo sign-in failed",
        description: error instanceof Error ? error.message : "Try again.",
      });
    } finally {
      setDemoLoading(false);
    }
  };

  if (status === "loading" || isAuthenticated) {
    return (
      <div className="w-full max-w-md mx-auto py-8 sm:py-12 space-y-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-[420px] w-full rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto py-6 sm:py-12">
      {/* Back button */}
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex items-center gap-1.5 min-h-[44px] px-1 text-caption font-medium text-text-secondary hover:text-text-primary mb-4 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="bg-surface rounded-3xl border border-border/80 shadow-soft-lg p-6 sm:p-8 space-y-6"
      >
        {/* Brand Logo & Headline */}
        <div className="text-center space-y-2.5">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg px-2 py-1"
          >
            <span className="text-2xl font-bold tracking-tight text-text-primary font-sans">
              Craftly
            </span>
            <span className="w-2 h-2 rounded-full bg-primary mb-1" />
          </Link>

          <h1 className="text-h2 font-bold text-text-primary tracking-tight">
            Sign in to Craftly
          </h1>
          <p className="text-body-sm text-text-secondary leading-relaxed">
            Save your delivery addresses, track handcrafted orders, and keep your favorites in one place.
          </p>
        </div>

        {/* Benefits summary */}
        <div className="bg-surface-soft/80 rounded-2xl p-4 border border-border/60 space-y-2.5 text-caption text-text-secondary">
          <div className="flex items-center gap-2.5">
            <PackageCheck className="w-4 h-4 text-primary shrink-0" />
            <span>Track your handcrafted orders and deliveries</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Heart className="w-4 h-4 text-primary shrink-0" />
            <span>Keep your wishlist and saved delivery addresses</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
            <span>One-tap sign-in with Google, no passwords needed</span>
          </div>
        </div>

        {/* Single Continue with Google Button */}
        <div className="pt-1 space-y-3">
          <GoogleSignInButton
            onSuccess={handleSuccess}
            onError={handleGoogleError}
            redirectTo={nextUrl}
            text={
              showMockAccess
                ? "Continue with demo Google account"
                : "Continue with Google"
            }
          />

          {showMockAccess && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-[12px] leading-relaxed text-amber-900">
              <p className="font-semibold">Demo mode is active</p>
              <p className="mt-0.5">
                This button simulates Google sign-in with the sample customer
                account. To use your real Google account, set{" "}
                <code className="font-mono">NEXT_PUBLIC_DATA_MODE=supabase</code>{" "}
                and add your Supabase URL and anon key to{" "}
                <code className="font-mono">.env.local</code>, then restart the
                dev server.
              </p>
            </div>
          )}
        </div>

        {showMockAccess && DEMO_ACCOUNTS.length > 0 && (
          <>
            {/* Phase 7 demo access — mock mode only */}
            <div className="rounded-2xl border border-dashed border-border bg-surface-soft/50 p-4 space-y-3">
              <div className="flex items-start gap-2">
                <FlaskConical className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-caption font-semibold text-text-primary">
                    Demo access (mock only)
                  </p>
                  <p className="text-[11px] text-text-muted leading-relaxed">
                    Jump into the admin panel as a platform admin or one of the artisan
                    sellers. This shortcut is unavailable when Supabase auth is enabled.
                  </p>
                </div>
              </div>
              <Select
                aria-label="Choose a demo admin or seller account"
                options={DEMO_ACCOUNTS}
                value={demoEmail}
                onChange={(event) => setDemoEmail(event.target.value)}
              />
              <Button
                variant="secondary"
                size="md"
                fullWidth
                isLoading={demoLoading}
                onClick={() => void handleDemoSignIn()}
              >
                Sign in as demo account
              </Button>
            </div>
          </>
        )}

        {/* Terms & Privacy notice */}
        <p className="pt-4 border-t border-border/60 text-center text-[12px] text-text-muted leading-relaxed">
          By continuing, you agree to Craftly&apos;s{" "}
          <Link
            href="/terms"
            className="text-text-primary font-medium underline underline-offset-2 hover:text-primary transition-colors"
          >
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link
            href="/privacy"
            className="text-text-primary font-medium underline underline-offset-2 hover:text-primary transition-colors"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </motion.div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-md mx-auto py-12 space-y-4">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-[420px] w-full rounded-3xl" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
