import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { BRAND_CONFIG } from "@greennest/shared";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/server-api";
import { ProductDetailClient } from "@/components/shop/ProductDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await prisma.product.findFirst({
    where: { slug, isPublished: true },
    include: { images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 } },
  });
  if (!product) {
    return { title: "Product Not Found" };
  }
  return {
    title: product.name,
    description: product.description.slice(0, 160),
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: `${product.name} | ${BRAND_CONFIG.name}`,
      description: product.description.slice(0, 160),
      images: product.images[0]?.url ? [{ url: product.images[0].url }] : [],
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, session] = await Promise.all([
    prisma.product.findFirst({
      where: { slug, isPublished: true },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
        reviews: {
          where: { isApproved: true },
          orderBy: { createdAt: "desc" },
          include: { user: { select: { name: true } } },
        },
      },
    }),
    getServerSession(),
  ]);

  if (!product) {
    notFound();
  }

  let initialWishlisted = false;
  if (session?.user?.id) {
    const wish = await prisma.wishlistItem.findUnique({
      where: {
        userId_productId: {
          userId: session.user.id,
          productId: product.id,
        },
      },
    });
    initialWishlisted = Boolean(wish);
  }

  const activePriceBdt =
    (product.discountPricePaisa ?? product.pricePaisa) / 100;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.sku,
    description: product.description,
    image: product.images.map((i) => i.url),
    offers: {
      "@type": "Offer",
      priceCurrency: "BDT",
      price: activePriceBdt.toFixed(2),
      availability:
        product.stock - product.reservedStock > 0 ||
        product.variants.some((v) => v.stock - v.reservedStock > 0)
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav className="mb-6 flex items-center gap-2 text-xs text-muted">
        <Link href="/" className="hover:text-forest">Home</Link>
        <span>/</span>
        <Link href={`/shop?category=${product.category.slug}`} className="hover:text-forest">
          {product.category.name}
        </Link>
        <span>/</span>
        <span className="text-ink font-medium">{product.name}</span>
      </nav>

      <ProductDetailClient product={product} initialWishlisted={initialWishlisted} />

      {/* Verified Customer Reviews (real DB records only) */}
      <section className="mt-16 border-t border-border pt-10">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Verified Customer Reviews ({product.reviews.length})
        </h2>
        {product.reviews.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No customer reviews yet. Verified buyers can leave a review after delivery.
          </p>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {product.reviews.map((rev) => (
              <div key={rev.id} className="rounded-2xl border border-border bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{rev.user.name}</span>
                  <div className="flex gap-0.5 text-terracotta">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted">{rev.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
