"use client";

import React, { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { User } from "@/types";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export interface GoogleSignInButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  onSuccess?: (user: User | null) => void;
  onError?: (error: unknown) => void;
  /** Safe relative path to open after the OAuth callback. */
  redirectTo?: string;
  text?: string;
}

export const GoogleLogoIcon: React.FC<{ className?: string }> = ({
  className = "w-5 h-5",
}) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    width="20"
    height="20"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
    />
  </svg>
);

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  onSuccess,
  onError,
  redirectTo,
  text = "Continue with Google",
  className,
  disabled,
  ...props
}) => {
  const { signIn } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    props.onClick?.(e);
    if (e.defaultPrevented) return;

    try {
      setLoading(true);
      const user = await signIn({ next: redirectTo });
      if (user) onSuccess?.(user);
    } catch (err) {
      console.error("[GoogleSignInButton] Failed to sign in:", err);
      onError?.(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || loading}
      className={cn(
        "relative flex items-center justify-center gap-3 w-full min-h-[48px] px-6 py-3",
        "bg-surface text-text-primary font-medium text-body rounded-2xl",
        "border border-border/80 shadow-soft-sm",
        "hover:bg-surface-soft hover:border-border hover:shadow-soft-md",
        "active:scale-[0.99] transition-all duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
        "disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100",
        className
      )}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="w-5 h-5 text-primary animate-spin" />
          <span>Signing in...</span>
        </>
      ) : (
        <>
          <GoogleLogoIcon />
          <span>{text}</span>
        </>
      )}
    </button>
  );
};

