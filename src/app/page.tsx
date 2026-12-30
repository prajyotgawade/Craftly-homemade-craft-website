import { bannerRepository } from "@/lib/repositories/bannerRepository";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { productRepository } from "@/lib/repositories/productRepository";
import { HomePageClient } from "@/components/home/HomePageClient";

// Public storefront: ISR for speed, busted automatically when admin edits
// call revalidatePath in src/lib/actions/catalogActions.ts.
export const revalidate = 300;

export default async function HomePage() {
  // Server seeds for first paint; the client refreshes from shared mock stores.
  const [banners, categories, newArrivals, bestsellers, allProductsRes] =
    await Promise.all([
      bannerRepository.getActive(),
      categoryRepository.getAll(),
      productRepository.getNewArrivals(6),
      productRepository.getBestsellers(6),
      productRepository.getProducts({ page: 1, limit: 8 }),
    ]);

  return (
    <HomePageClient
      initialBanners={banners}
      initialCategories={categories}
      initialNewArrivals={newArrivals}
      initialBestsellers={bestsellers}
      initialAllProducts={allProductsRes.products}
      initialAllTotal={allProductsRes.total}
    />
  );
}
