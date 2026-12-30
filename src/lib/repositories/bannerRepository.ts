import type { BannerSlide } from "@/types";
import { initialBanners } from "@/data/banners";
import { STORAGE_KEYS, readCollection } from "./mockStore";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { lazyAsyncSingleton } from "@/lib/lazy";

export interface BannerRepository {
  getActive(): Promise<BannerSlide[]>;
  getAll(): Promise<BannerSlide[]>;
}

const delay = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

class MockBannerRepository implements BannerRepository {
  async getActive(): Promise<BannerSlide[]> {
    await delay();
    return readCollection<BannerSlide>(STORAGE_KEYS.banners, initialBanners)
      .filter((banner) => banner.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }

  async getAll(): Promise<BannerSlide[]> {
    await delay();
    return readCollection<BannerSlide>(STORAGE_KEYS.banners, initialBanners).sort(
      (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
    );
  }
}

export const bannerRepository: BannerRepository = isSupabaseMode()
  ? // Loaded on first use so supabase-js stays out of the initial bundle.
    lazyAsyncSingleton<BannerRepository>(() =>
      import("@/lib/supabase/catalogRepositories").then(
        (m) => new m.SupabaseBannerRepository()
      )
    )
  : new MockBannerRepository();
