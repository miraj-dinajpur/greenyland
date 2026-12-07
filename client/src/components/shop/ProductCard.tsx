"use client";

import Link from "next/link";
import { useState } from "react";
import { Leaf, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { calculateDiscountPercent, formatBDT } from "@greennest/shared";
import { useCartStore } from "@/stores/cart-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface ProductCardData {
  id: string;
  name: string;
  slug: string;
  botanicalName?: string | null;
  pricePaisa: number;
  discountPricePaisa: number | null;
  stock: number;
  reservedStock: number;
  hasVariants: boolean;
  category?: { name: string; slug: string };
  images?: Array<{ url: string; altText?: string | null }>;
  variants?: Array<{
    id: string;
    pricePaisa: number;
    discountPricePaisa: number | null;
    stock: number;
    reservedStock: number;
  }>;
}

export function ProductCard({ product }: { product: ProductCardData }) {
  const { addItem } = useCartStore();
  const [adding, setAdding] = useState(false);

  const displayPricePaisa = product.hasVariants && product.variants?.length
    ? Math.min(...product.variants.map((v) => v.discountPricePaisa ?? v.pricePaisa))
    : (product.discountPricePaisa ?? product.pricePaisa);

  const basePricePaisa = product.hasVariants && product.variants?.length
    ? product.variants[0]!.pricePaisa
    : product.pricePaisa;

  const availableStock = product.hasVariants && product.variants?.length
    ? product.variants.reduce((acc, v) => acc + Math.max(0, v.stock - v.reservedStock), 0)
    : Math.max(0, product.stock - product.reservedStock);

  const discountPercent = calculateDiscountPercent(
    basePricePaisa,
    product.hasVariants ? null : product.discountPricePaisa,
  );

  const imageUrl = product.images?.[0]?.url;

  async function handleQuickAdd() {
    setAdding(true);
    try {
      await addItem({ productId: product.id, quantity: 1 });
      toast.success(`${product.name} added to cart.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add to cart.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-white transition-shadow hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        className="relative aspect-[4/3] w-full overflow-hidden bg-sage-soft/70"
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-103"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-forest/55">
            <Leaf className="h-10 w-10" />
            <span className="text-xs font-medium">{product.category?.name ?? "GreenNest Nursery"}</span>
          </div>
        )}

        <div className="absolute left-3 top-3 flex gap-1.5">
          {discountPercent > 0 && (
            <Badge variant="terracotta">-{discountPercent}%</Badge>
          )}
          {availableStock === 0 && (
            <Badge variant="danger">Out of Stock</Badge>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        {product.category && (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-sage">
            {product.category.name}
          </span>
        )}
        <Link
          href={`/products/${product.slug}`}
          className="mt-1 font-display text-base font-semibold text-ink hover:text-forest line-clamp-1"
        >
          {product.name}
        </Link>
        {product.botanicalName && (
          <p className="text-xs italic text-muted line-clamp-1">
            {product.botanicalName}
          </p>
        )}

        <div className="mt-auto pt-4">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold text-forest">
              {product.hasVariants ? "From " : ""}
              {formatBDT(displayPricePaisa)}
            </span>
            {!product.hasVariants && product.discountPricePaisa && (
              <span className="text-xs text-muted line-through">
                {formatBDT(product.pricePaisa)}
              </span>
            )}
          </div>

          <div className="mt-3">
            {product.hasVariants ? (
              <Link href={`/products/${product.slug}`} className="block">
                <Button variant="secondary" className="w-full" size="sm">
                  Select Size / Pot
                </Button>
              </Link>
            ) : (
              <Button
                className="w-full"
                size="sm"
                disabled={availableStock === 0 || adding}
                onClick={handleQuickAdd}
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                {availableStock === 0
                  ? "Out of Stock"
                  : adding
                    ? "Adding..."
                    : "Add to Cart"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
