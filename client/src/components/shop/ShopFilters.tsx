"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Filter, RotateCcw } from "lucide-react";
import { paisaToTaka, takaToPaisa } from "@greennest/shared";
import { Input, Select } from "@/components/ui/input";

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
}

export function ShopFilters({
  categories,
  hasRealSales,
}: {
  categories: CategoryOption[];
  hasRealSales: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [category, setCategory] = useState(searchParams.get("category") ?? "");
  const [minTaka, setMinTaka] = useState(() => {
    const p = Number(searchParams.get("minPricePaisa"));
    return Number.isFinite(p) && p > 0 ? String(paisaToTaka(p)) : "";
  });
  const [maxTaka, setMaxTaka] = useState(() => {
    const p = Number(searchParams.get("maxPricePaisa"));
    return Number.isFinite(p) && p > 0 ? String(paisaToTaka(p)) : "";
  });
  const [inStock, setInStock] = useState(searchParams.get("inStock") === "true");
  const [sort, setSort] = useState(searchParams.get("sort") ?? "newest");

  const isFirstRender = useRef(true);

  const pushFilters = useCallback(
    (next: {
      search: string;
      category: string;
      minTaka: string;
      maxTaka: string;
      inStock: boolean;
      sort: string;
    }) => {
      const params = new URLSearchParams();
      if (next.search.trim()) params.set("search", next.search.trim());
      if (next.category) params.set("category", next.category);
      if (next.minTaka && Number(next.minTaka) > 0) {
        params.set("minPricePaisa", String(takaToPaisa(Number(next.minTaka))));
      }
      if (next.maxTaka && Number(next.maxTaka) > 0) {
        params.set("maxPricePaisa", String(takaToPaisa(Number(next.maxTaka))));
      }
      if (next.inStock) params.set("inStock", "true");
      if (next.sort && next.sort !== "newest") params.set("sort", next.sort);

      const query = params.toString();
      router.replace(`/shop${query ? `?${query}` : ""}`, { scroll: false });
    },
    [router],
  );

  // Live debounced sync for text/price inputs (300ms)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      pushFilters({ search, category, minTaka, maxTaka, inStock, sort });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, minTaka, maxTaka, category, inStock, sort, pushFilters]);

  function handleImmediateChange(
    patch: Partial<{
      category: string;
      inStock: boolean;
      sort: string;
    }>,
  ) {
    const next = {
      search,
      category: patch.category ?? category,
      minTaka,
      maxTaka,
      inStock: patch.inStock ?? inStock,
      sort: patch.sort ?? sort,
    };
    if (patch.category !== undefined) setCategory(patch.category);
    if (patch.inStock !== undefined) setInStock(patch.inStock);
    if (patch.sort !== undefined) setSort(patch.sort);
    pushFilters(next);
  }

  function resetFilters() {
    setSearch("");
    setCategory("");
    setMinTaka("");
    setMaxTaka("");
    setInStock(false);
    setSort("newest");
    router.replace("/shop", { scroll: false });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        pushFilters({ search, category, minTaka, maxTaka, inStock, sort });
      }}
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Filter className="h-4 w-4 text-forest" />
          Filter Catalog
        </h2>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 text-xs text-muted hover:text-forest cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Search</label>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Type plant name or botanical..."
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Category</label>
        <Select
          value={category}
          onChange={(e) => handleImmediateChange({ category: e.target.value })}
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.slug}>
              {cat.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Min (৳)</label>
          <Input
            type="number"
            min={0}
            value={minTaka}
            onChange={(e) => setMinTaka(e.target.value)}
            placeholder="0"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Max (৳)</label>
          <Input
            type="number"
            min={0}
            value={maxTaka}
            onChange={(e) => setMaxTaka(e.target.value)}
            placeholder="5000"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Sort By</label>
        <Select
          value={sort}
          onChange={(e) => handleImmediateChange({ sort: e.target.value })}
        >
          <option value="newest">Newest Arrivals</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          {hasRealSales && <option value="bestselling">Best Selling</option>}
        </Select>
      </div>

      <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
        <input
          type="checkbox"
          checked={inStock}
          onChange={(e) => handleImmediateChange({ inStock: e.target.checked })}
          className="h-4 w-4 rounded border-border accent-forest"
        />
        In Stock Only
      </label>
    </form>
  );
}
