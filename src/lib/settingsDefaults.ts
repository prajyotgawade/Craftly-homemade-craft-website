import type { AdminSettings } from "@/types/admin";
import { siteConfig } from "@/config/site";

/** Launch defaults used by both the mock store and Supabase fallbacks. */
export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  announcement: {
    enabled: siteConfig.announcement.enabled,
    text: siteConfig.announcement.text,
    link: siteConfig.announcement.link,
  },
  freeDeliveryThreshold: siteConfig.shipping.freeDeliveryThreshold,
  flatDeliveryFee: siteConfig.shipping.flatDeliveryFee,
  platformFee: siteConfig.fees.platformFee,
  commissionRate: siteConfig.marketplace.commissionRate,
  payoutHoldDays: 7,
  supportEmail: siteConfig.contact.email,
  supportWhatsAppNumber: siteConfig.contact.whatsappNumber,
};

export function normalizeSettings(
  input: Partial<AdminSettings>
): AdminSettings {
  return {
    ...DEFAULT_ADMIN_SETTINGS,
    ...input,
    announcement: {
      ...DEFAULT_ADMIN_SETTINGS.announcement,
      ...(input.announcement || {}),
    },
  };
}
