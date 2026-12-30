import { Metadata } from "next";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { CategoriesGrid } from "@/components/category/CategoriesGrid";
import { Badge } from "@/components/ui/Badge";

export const metadata: Metadata = {
  title: "Categories",
  description: "Browse authentic handcrafted collections created by Indian artists.",
};

export default async function CategoriesPage() {
  const categories = await categoryRepository.getAll();

  return (
    <div className="space-y-6 py-2">
      <div className="flex flex-col gap-1">
        <div className="inline-flex items-center gap-2">
          <Badge variant="primary" size="sm">Artisan Collections</Badge>
        </div>
        <h1 className="text-display-sm font-bold text-text-primary">
          Explore by Craft
        </h1>
        <p className="text-body-sm text-text-secondary">
          Every piece tells a story. Discover items handmade by our curated community of artists.
        </p>
      </div>

      <CategoriesGrid initialCategories={categories} />
    </div>
  );
}
