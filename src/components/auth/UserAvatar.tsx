"use client";

import React, { useState } from "react";
import { User } from "@/types";
import { cn } from "@/lib/utils";

export interface UserAvatarProps {
  user?: Pick<User, "name" | "avatarUrl"> | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

export function getUserInitials(name?: string): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "U";
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  user,
  size = "sm",
  className,
}) => {
  const [imgError, setImgError] = useState(false);

  const sizeStyles = {
    xs: "w-5 h-5 text-[10px] rounded-full",
    sm: "w-6 h-6 text-[11px] rounded-full",
    md: "w-10 h-10 text-xs rounded-xl",
    lg: "w-16 h-16 text-xl rounded-2xl",
  };

  const initials = getUserInitials(user?.name);
  const showImage = Boolean(user?.avatarUrl) && !imgError;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user!.avatarUrl}
        alt={user?.name ? `${user.name}'s avatar` : "User avatar"}
        onError={() => setImgError(true)}
        className={cn(
          "object-cover shrink-0 bg-primary-subtle",
          sizeStyles[size],
          className
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-primary-subtle text-primary font-bold flex items-center justify-center shrink-0 select-none",
        sizeStyles[size],
        className
      )}
    >
      {initials}
    </span>
  );
};
