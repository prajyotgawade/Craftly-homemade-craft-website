export interface SiteConfig {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  url: string;
  announcement: {
    enabled: boolean;
    text: string;
    link?: string;
  };
  currency: {
    code: string;
    symbol: string;
    locale: string;
  };
  marketplace: {
    commissionRate: number; // e.g. 0.10 for 10%
    platformFeeLabel: string;
  };
  shipping: {
    freeDeliveryThreshold: number; // ₹999
    flatDeliveryFee: number; // ₹60
    estimatedDaysMin: number; // 3 days
    estimatedDaysMax: number; // 5 days
    returnWindowDays: number; // 7 days replacement / refund for damaged crafts
  };
  fees: {
    platformFee: number; // default 0
  };
  contact: {
    email: string;
    phone: string;
    whatsappNumber: string;
    whatsappUrl: string;
    supportHours: string;
  };
}

const defaultShippingConfig = {
  freeDeliveryThreshold: 999, // Free shipping above ₹999
  flatDeliveryFee: 60, // Flat ₹60 for orders under ₹999
  estimatedDaysMin: 3,
  estimatedDaysMax: 5,
  returnWindowDays: 7,
};

export const siteConfig: SiteConfig = {
  name: "Craftly",
  shortName: "Craftly",
  tagline: "Handcrafted Treasures from Local Artisans",
  description:
    "Discover authentic, artisan-made handcrafted goods. From floral arts and pottery to custom crochet and fine jewellery, lovingly made by independent creators.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://craftly.in",
  announcement: {
    enabled: true,
    text: `Free delivery on orders above ₹${defaultShippingConfig.freeDeliveryThreshold} | Handcrafted in India`,
    link: "/categories",
  },
  currency: {
    code: "INR",
    symbol: "₹",
    locale: "en-IN",
  },
  marketplace: {
    commissionRate: 0.10, // 10% platform commission on every order
    platformFeeLabel: "Platform Commission (10%)",
  },
  shipping: defaultShippingConfig,
  fees: {
    platformFee: 0,
  },
  contact: {
    email: "gawadeprajot64@gmail.com",
    phone: "+91 91670 59438",
    whatsappNumber: "919167059438",
    whatsappUrl: "https://wa.me/919167059438",
    supportHours: "Mon-Sat: 10:00 AM - 7:00 PM IST",
  },
};
