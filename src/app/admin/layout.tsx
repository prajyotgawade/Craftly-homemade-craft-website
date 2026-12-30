import type { Metadata } from "next";
import { AdminLayoutProvider } from "@/components/admin/AdminLayout";

/** Admin is never indexed: middleware also sends `x-robots-tag: noindex`. */
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminLayoutProvider>{children}</AdminLayoutProvider>;
}
