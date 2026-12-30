import type { Category } from "@/types";
import { initialCategories } from "@/data/categories";
import { STORAGE_KEYS, readCollection } from "./mockStore";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { lazyAsyncSingleton } from "@/lib/lazy";

export interface ICategoryRepository {
  getAll(): Promise<Category[]>;
  getPopular(): Promise<Category[]>;
  getBySlug(slug: string): Promise<Category | null>;
  getById(id: string): Promise<Category | null>;
}

const simulateDelay = (ms = 100): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

class MockCategoryRepository implements ICategoryRepository {
  async getAll(): Promise<Category[]> {
    await simulateDelay();
    return readCollection<Category>(STORAGE_KEYS.categories, initialCategories)
      .filter((category) => category.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async getPopular(): Promise<Category[]> {
    await simulateDelay(80);
    return readCollection<Category>(STORAGE_KEYS.categories, initialCategories)
      .filter((category) => category.isActive && category.isPopular)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async getBySlug(slug: string): Promise<Category | null> {
    await simulateDelay(80);
    const category = readCollection<Category>(
      STORAGE_KEYS.categories,
      initialCategories
    ).find(
      (item) =>
        item.slug.toLowerCase() === slug.toLowerCase() && item.isActive
    );
    return category || null;
  }

  async getById(id: string): Promise<Category | null> {
    await simulateDelay(60);
    const category = readCollection<Category>(
      STORAGE_KEYS.categories,
      initialCategories
    ).find((item) => item.id === id);
    return category || null;
  }
}

export const categoryRepository: ICategoryRepository = isSupabaseMode()
  ? // Loaded on first use so supabase-js stays out of the initial bundle.
    lazyAsyncSingleton<ICategoryRepository>(() =>
      import("@/lib/supabase/catalogRepositories").then(
        (m) => new m.SupabaseCategoryRepository()
      )
    )
  : new MockCategoryRepository();
