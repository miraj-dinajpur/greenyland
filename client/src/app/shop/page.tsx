import type { Metadata } from "next";
import Link from "next/link";
import { Leaf } from "lucide-react";
import { productQuerySchema } from "@greennest/shared";
import { prisma } from "@/lib/prisma";
import { ProductCard } from "@/components/shop/ProductCard";
import { ShopFilters } from "@/components/shop/ShopFilters";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const catSlug = typeof sp.category === "string" ? sp.category : undefined;
  if (catSlug) {
    const category = await prisma.category.findUnique({ where: { slug: catSlug } });
    if (category) {
      return {
        title: category.name,
        description: category.description ?? `Shop ${category.name} at GreenNest Bangladesh.`,
        alternates: { canonical: `/shop?category=${category.slug}` },
      };
    }
  }
  return {
    title: "Shop Plants, Pots & Nursery Essentials",
    description:
      "Browse healthy indoor plants, balcony flowers, grafted fruit trees, clay pots, and organic potting mixes in Bangladesh.",
    alternates: { canonical: "/shop" },
  };
}

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawSp = await searchParams;
  const parsed = productQuerySchema.safeParse({
    page: rawSp.page,
    limit: rawSp.limit ?? 12,
    search: rawSp.search,
    category: rawSp.category,
    minPricePaisa: rawSp.minPricePaisa,
    maxPricePaisa: rawSp.maxPricePaisa,
    inStock: rawSp.inStock,
    featured: rawSp.featured,
    sort: rawSp.sort,
  });

  const q = parsed.success
    ? parsed.data
    : { page: 1, limit: 12, sort: "newest" as const };

  const andClauses: Array<Record<string, unknown>> = [{ isPublished: true }];

  if (q.search) {
    andClauses.push({
      OR: [
        { name: { contains: q.search, mode: "insensitive" } },
        { botanicalName: { contains: q.search, mode: "insensitive" } },
        { description: { contains: q.search, mode: "insensitive" } },
      ],
    });
  }
  if (q.category) {
    andClauses.push({ category: { slug: q.category, isActive: true } });
  }
  if (q.featured !== undefined) {
    andClauses.push({ isFeatured: q.featured });
  }
  if (q.minPricePaisa !== undefined || q.maxPricePaisa !== undefined) {
    andClauses.push({
      pricePaisa: {
        ...(q.minPricePaisa !== undefined ? { gte: q.minPricePaisa } : {}),
        ...(q.maxPricePaisa !== undefined ? { lte: q.maxPricePaisa } : {}),
      },
    });
  }
  if (q.inStock) {
    andClauses.push({
      OR: [
        { hasVariants: false, stock: { gt: 0 } },
        { hasVariants: true, variants: { some: { isActive: true, stock: { gt: 0 } } } },
      ],
    });
  }

  const where = { AND: andClauses };

  const orderBy =
    q.sort === "price_asc"
      ? [{ pricePaisa: "asc" as const }]
      : q.sort === "price_desc"
        ? [{ pricePaisa: "desc" as const }]
        : q.sort === "bestselling"
          ? [{ orderItems: { _count: "desc" as const } }, { createdAt: "desc" as const }]
          : [{ createdAt: "desc" as const }];

  const [categories, total, products, confirmedSalesCount] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, slug: true },
    }),
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      include: {
        category: { select: { name: true, slug: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
      },
    }),
    prisma.order.count({
      where: { status: { in: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] } },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / q.limit));

  function pageHref(nextPage: number) {
    const params = new URLSearchParams();
    if (q.search) params.set("search", q.search);
    if (q.category) params.set("category", q.category);
    if (q.minPricePaisa !== undefined) params.set("minPricePaisa", String(q.minPricePaisa));
    if (q.maxPricePaisa !== undefined) params.set("maxPricePaisa", String(q.maxPricePaisa));
    if (q.inStock) params.set("inStock", "true");
    if (q.sort !== "newest") params.set("sort", q.sort);
    if (nextPage > 1) params.set("page", String(nextPage));
    return `/shop${params.toString() ? `?${params.toString()}` : ""}`;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Nursery Catalog
        </h1>
        <p className="mt-1 text-sm text-muted">
          Showing {products.length} of {total} items available for delivery across Bangladesh.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[270px_1fr]">
        <aside>
          <ShopFilters
            categories={categories}
            hasRealSales={confirmedSalesCount > 0}
          />
        </aside>

        <div>
          {products.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-white p-12 text-center">
              <Leaf className="h-10 w-10 text-forest/50" />
              <h2 className="mt-4 font-display text-xl font-semibold">
                No matching plants or products found
              </h2>
              <p className="mt-1 text-sm text-muted">
                Try clearing some filters or searching for another plant variety.
              </p>
              <Link href="/shop" className="mt-5">
                <Button variant="outline">View All Products</Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2">
                  <Link href={pageHref(Math.max(1, q.page - 1))}>
                    <Button variant="outline" size="sm" disabled={q.page <= 1}>
                      Previous
                    </Button>
                  </Link>
                  <span className="px-3 text-sm text-muted">
                    Page {q.page} of {totalPages}
                  </span>
                  <Link href={pageHref(Math.min(totalPages, q.page + 1))}>
                    <Button variant="outline" size="sm" disabled={q.page >= totalPages}>
                      Next
                    </Button>
                  </Link>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
