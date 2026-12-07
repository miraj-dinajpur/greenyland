import Link from "next/link";
import {
  ArrowRight,
  Droplets,
  Leaf,
  PackageCheck,
  ShieldCheck,
  Sprout,
  Star,
  Sun,
  Truck,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { enMessages } from "@/messages/en";
import { NewsletterForm } from "@/components/layout/NewsletterForm";
import { ProductCard } from "@/components/shop/ProductCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [categories, featuredProducts, newArrivals, realBestSellers, realReviews] =
    await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          _count: { select: { products: { where: { isPublished: true } } } },
        },
      }),
      prisma.product.findMany({
        where: { isPublished: true, isFeatured: true },
        orderBy: { createdAt: "desc" },
        take: 4,
        include: {
          category: { select: { name: true, slug: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
          variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
        },
      }),
      prisma.product.findMany({
        where: { isPublished: true },
        orderBy: { createdAt: "desc" },
        take: 4,
        include: {
          category: { select: { name: true, slug: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
          variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
        },
      }),
      prisma.product.findMany({
        where: {
          isPublished: true,
          orderItems: {
            some: {
              order: {
                status: { in: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] },
              },
            },
          },
        },
        orderBy: { orderItems: { _count: "desc" } },
        take: 4,
        include: {
          category: { select: { name: true, slug: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
          variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
        },
      }),
      prisma.review.findMany({
        where: { isApproved: true },
        orderBy: { createdAt: "desc" },
        take: 3,
        include: {
          user: { select: { name: true } },
          product: { select: { name: true, slug: true } },
        },
      }),
    ]);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border bg-gradient-to-br from-sage-soft via-cream to-sand">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div className="space-y-6">
            <Badge variant="sage" className="px-3 py-1 text-xs">
              {enMessages.hero.badge}
            </Badge>
            <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
              {enMessages.hero.title}
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              {enMessages.hero.subtitle}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/shop">
                <Button size="lg">
                  {enMessages.hero.primaryCta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/shop?category=indoor-plants">
                <Button variant="outline" size="lg">
                  {enMessages.hero.secondaryCta}
                </Button>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-4">
              <div className="rounded-3xl border border-border bg-white p-6 shadow-xs">
                <Sprout className="h-8 w-8 text-forest" />
                <h2 className="mt-4 font-display text-lg font-semibold">Acclimated Stock</h2>
                <p className="mt-1 text-sm text-muted">
                  Nurtured for Dhaka humidity, monsoon rain, and sunny balconies.
                </p>
              </div>
              <div className="rounded-3xl border border-border bg-forest p-6 text-cream">
                <Truck className="h-8 w-8 text-sage-soft" />
                <h2 className="mt-4 font-display text-lg font-semibold">8-Division Reach</h2>
                <p className="mt-1 text-sm text-cream/80">
                  Cushioned plant-safe cartons dispatched nationwide.
                </p>
              </div>
            </div>
            <div className="mt-6 space-y-4">
              <div className="rounded-3xl border border-border bg-terracotta/10 p-6">
                <Sun className="h-8 w-8 text-terracotta" />
                <h2 className="mt-4 font-display text-lg font-semibold">Honest Care Notes</h2>
                <p className="mt-1 text-sm text-muted">
                  Clear sunlight, soil, and watering notes on every live plant.
                </p>
              </div>
              <div className="rounded-3xl border border-border bg-white p-6 shadow-xs">
                <ShieldCheck className="h-8 w-8 text-forest" />
                <h2 className="mt-4 font-display text-lg font-semibold">Trusted Payments</h2>
                <p className="mt-1 text-sm text-muted">
                  Transparent bKash, Nagad &amp; Cash on Delivery options in BDT (৳).
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Categories */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sage">
              Curated Collections
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold">
              Shop by Category
            </h2>
          </div>
          <Link href="/shop" className="text-sm font-medium text-forest hover:underline">
            View full catalog →
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={`/shop?category=${cat.slug}`}
              className="group rounded-2xl border border-border bg-white p-5 transition-all hover:border-forest hover:shadow-sm"
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sage-soft text-forest group-hover:bg-forest group-hover:text-white transition-colors">
                <Leaf className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-semibold text-ink">
                {cat.name}
              </h3>
              <p className="mt-1 text-xs text-muted line-clamp-2">
                {cat.description}
              </p>
              <p className="mt-3 text-xs font-medium text-forest">
                {cat._count.products} items
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Products */}
      <section className="border-y border-border bg-white/70 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-8 flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
                Nursery Picks
              </p>
              <h2 className="mt-1 font-display text-3xl font-semibold">
                Featured Botanicals &amp; Essentials
              </h2>
            </div>
            <Link href="/shop?featured=true" className="text-sm font-medium text-forest hover:underline">
              See all featured →
            </Link>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      {/* New Arrivals */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sage">
              Fresh From Our Greenhouse
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold">
              New Arrivals
            </h2>
          </div>
          <Link href="/shop?sort=newest" className="text-sm font-medium text-forest hover:underline">
            Browse newest →
          </Link>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {newArrivals.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Real Best-Selling Products (only shown when confirmed sales exist) */}
      {realBestSellers.length > 0 && (
        <section className="border-t border-border bg-sand/60 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="mb-8 flex items-end justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
                  Community Favorites
                </p>
                <h2 className="mt-1 font-display text-3xl font-semibold">
                  Best-Selling Plants
                </h2>
              </div>
              <Link href="/shop?sort=bestselling" className="text-sm font-medium text-forest hover:underline">
                View best-sellers →
              </Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {realBestSellers.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Promotional Banner */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-forest px-8 py-10 text-cream md:flex-row md:items-center">
          <div className="max-w-xl space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-sage-soft">
              Rooftop &amp; Balcony Ready
            </span>
            <h2 className="font-display text-2xl font-semibold sm:text-3xl">
              Pair any indoor plant with breathable terracotta pots &amp; organic mix
            </h2>
            <p className="text-sm text-cream/80">
              Proper aeration prevents root rot during Bangladesh’s humid monsoon months.
            </p>
          </div>
          <Link href="/shop?category=pots-planters">
            <Button variant="secondary" size="lg">
              Shop Pots &amp; Soil
            </Button>
          </Link>
        </div>
      </section>

      {/* Why Choose Us & Plant Care Guide */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-sage">
              Why GreenNest
            </p>
            <h2 className="font-display text-3xl font-semibold">
              Built for real Bangladeshi homes, balconies &amp; rooftops
            </h2>
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-5">
                <PackageCheck className="h-6 w-6 text-forest" />
                <h3 className="mt-3 font-semibold">Root-Safe Packaging</h3>
                <p className="mt-1 text-sm text-muted">
                  Soil stabilized and stems cushioned so plants arrive fresh.
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-5">
                <Droplets className="h-6 w-6 text-forest" />
                <h3 className="mt-3 font-semibold">Local Care Guidance</h3>
                <p className="mt-1 text-sm text-muted">
                  Honest watering, sunlight, and fertilizer advice tailored to BD weather.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-border bg-sage-soft/60 p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-forest">
              Gardening Knowledge
            </p>
            <h3 className="mt-2 font-display text-2xl font-semibold">
              Three Essentials for Thriving Indoor Plants
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-ink/85">
              <li>
                <strong>1. Drainage First:</strong> Always choose pots with open drainage holes and airy cocopeat-perlite soil.
              </li>
              <li>
                <strong>2. Finger-Test Before Watering:</strong> Check the top 2 inches of soil rather than watering on a rigid schedule.
              </li>
              <li>
                <strong>3. Acclimate Slowly:</strong> Give newly delivered plants 3–5 days of bright indirect shade before moving to full balcony sun.
              </li>
            </ul>
            <Link href="/care-guide" className="mt-6 inline-block">
              <Button variant="outline">Read Full Plant Care Guide</Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Real Customer Reviews (only shown when verified reviews exist) */}
      {realReviews.length > 0 && (
        <section className="border-t border-border bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="mb-8 font-display text-3xl font-semibold">
              Verified Customer Reviews
            </h2>
            <div className="grid gap-6 md:grid-cols-3">
              {realReviews.map((rev) => (
                <div key={rev.id} className="rounded-2xl border border-border bg-cream p-6">
                  <div className="mb-3 flex items-center gap-1 text-terracotta">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="h-4 w-4 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm text-ink">“{rev.comment}”</p>
                  <p className="mt-4 text-xs font-semibold text-forest">
                    {rev.user.name} —{" "}
                    <Link href={`/products/${rev.product.slug}`} className="underline">
                      {rev.product.name}
                    </Link>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Newsletter Section */}
      <section className="border-t border-border bg-sand py-14">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-2xl font-semibold">
              Seasonal Planting &amp; Restock Alerts
            </h2>
            <p className="mt-1 text-sm text-muted">
              Get monsoon care checklists and notifications when rare saplings arrive.
            </p>
          </div>
          <NewsletterForm />
        </div>
      </section>
    </div>
  );
}
