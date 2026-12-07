"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Droplets,
  Heart,
  Leaf,
  Minus,
  Plus,
  ShoppingBag,
  Sprout,
  Sun,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { calculateDiscountPercent, formatBDT } from "@greennest/shared";
import { useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { useCartStore } from "@/stores/cart-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface ProductDetailData {
  id: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  pricePaisa: number;
  discountPricePaisa: number | null;
  stock: number;
  reservedStock: number;
  hasVariants: boolean;
  isLivePlant: boolean;
  botanicalName: string | null;
  sunlight: string | null;
  watering: string | null;
  soilType: string | null;
  fertilizer: string | null;
  careInstructions: string | null;
  category: { id: string; name: string; slug: string };
  images: Array<{ id: string; url: string; altText: string | null }>;
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    plantSize: string | null;
    height: string | null;
    potSize: string | null;
    potMaterial: string | null;
    pricePaisa: number;
    discountPricePaisa: number | null;
    stock: number;
    reservedStock: number;
  }>;
}

export function ProductDetailClient({
  product,
  initialWishlisted,
}: {
  product: ProductDetailData;
  initialWishlisted: boolean;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const { addItem } = useCartStore();

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    product.hasVariants && product.variants[0] ? product.variants[0].id : null,
  );
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [wishlisted, setWishlisted] = useState(initialWishlisted);

  const selectedVariant = product.hasVariants
    ? product.variants.find((v) => v.id === selectedVariantId) ?? null
    : null;

  const basePricePaisa = selectedVariant
    ? selectedVariant.pricePaisa
    : product.pricePaisa;
  const activePricePaisa = selectedVariant
    ? (selectedVariant.discountPricePaisa ?? selectedVariant.pricePaisa)
    : (product.discountPricePaisa ?? product.pricePaisa);
  const discountPercent = calculateDiscountPercent(
    basePricePaisa,
    selectedVariant ? selectedVariant.discountPricePaisa : product.discountPricePaisa,
  );

  const availableStock = selectedVariant
    ? Math.max(0, selectedVariant.stock - selectedVariant.reservedStock)
    : Math.max(0, product.stock - product.reservedStock);

  const activeSku = selectedVariant ? selectedVariant.sku : product.sku;
  const activeImage = product.images[selectedImageIdx]?.url;

  async function handleAddToCart() {
    if (product.hasVariants && !selectedVariant) {
      toast.error("Please choose an option first.");
      return;
    }
    setAdding(true);
    try {
      await addItem({
        productId: product.id,
        variantId: selectedVariant?.id ?? null,
        quantity,
      });
      toast.success("Added to your shopping cart.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add to cart.");
    } finally {
      setAdding(false);
    }
  }

  function handleBuyNow() {
    if (product.hasVariants && !selectedVariant) {
      toast.error("Please choose an option first.");
      return;
    }
    const params = new URLSearchParams({
      buyNowProductId: product.id,
      quantity: String(quantity),
    });
    if (selectedVariant) {
      params.set("buyNowVariantId", selectedVariant.id);
    }
    router.push(`/checkout?${params.toString()}`);
  }

  async function handleToggleWishlist() {
    if (!session?.user) {
      toast.info("Sign in to save items to your wishlist.");
      router.push(`/login?redirect=/products/${product.slug}`);
      return;
    }

    try {
      if (wishlisted) {
        await apiFetch(`/account/wishlist/${product.id}`, { method: "DELETE" });
        setWishlisted(false);
        toast.success("Removed from wishlist.");
      } else {
        await apiFetch(`/account/wishlist/${product.id}`, { method: "POST" });
        setWishlisted(true);
        toast.success("Saved to your wishlist.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Wishlist update failed.");
    }
  }

  const careAttributes = [
    { label: "Sunlight", value: product.sunlight, icon: Sun },
    { label: "Watering", value: product.watering, icon: Droplets },
    { label: "Soil Mix", value: product.soilType, icon: Sprout },
    { label: "Fertilizer", value: product.fertilizer, icon: Leaf },
  ].filter((c) => Boolean(c.value));

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      {/* Gallery */}
      <div className="space-y-4">
        <div className="aspect-[4/3] overflow-hidden rounded-3xl border border-border bg-sage-soft/60">
          {activeImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeImage}
              alt={product.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-forest/50">
              <Leaf className="h-14 w-14" />
              <span className="text-sm font-medium">{product.category.name}</span>
            </div>
          )}
        </div>
        {product.images.length > 1 && (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {product.images.map((img, idx) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setSelectedImageIdx(idx)}
                className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer ${
                  idx === selectedImageIdx ? "border-forest" : "border-border"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.altText ?? product.name}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Purchase & Botanical Info */}
      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="sage">{product.category.name}</Badge>
            {availableStock > 0 ? (
              <Badge variant="default">{availableStock} in stock</Badge>
            ) : (
              <Badge variant="danger">Out of stock</Badge>
            )}
            <span className="text-xs text-muted">SKU: {activeSku}</span>
          </div>

          <h1 className="mt-3 font-display text-3xl font-semibold text-ink sm:text-4xl">
            {product.name}
          </h1>
          {product.botanicalName && (
            <p className="mt-1 text-sm italic text-muted">
              Botanical Name: {product.botanicalName}
            </p>
          )}
        </div>

        <div className="flex items-baseline gap-3">
          <span className="text-3xl font-bold text-forest">
            {formatBDT(activePricePaisa)}
          </span>
          {discountPercent > 0 && (
            <>
              <span className="text-lg text-muted line-through">
                {formatBDT(basePricePaisa)}
              </span>
              <Badge variant="terracotta">Save {discountPercent}%</Badge>
            </>
          )}
        </div>

        <p className="text-sm leading-relaxed text-ink/85">
          {product.description}
        </p>

        {/* Variants */}
        {product.hasVariants && product.variants.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-ink">Select Size / Pot Option</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {product.variants.map((v) => {
                const vAvail = Math.max(0, v.stock - v.reservedStock);
                const isSelected = v.id === selectedVariantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setQuantity(1);
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "border-forest bg-sage-soft/50"
                        : "border-border bg-white hover:border-sage"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{v.label}</span>
                      <span className="text-sm font-bold text-forest">
                        {formatBDT(v.discountPricePaisa ?? v.pricePaisa)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {[v.height, v.potSize, v.potMaterial].filter(Boolean).join(" • ") ||
                        `${vAvail} available`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quantity & Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="inline-flex h-12 items-center rounded-xl border border-border bg-white px-2">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="p-2 text-ink hover:text-forest cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center text-sm font-semibold">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(Math.max(1, availableStock), q + 1))}
              aria-label="Increase quantity"
              className="p-2 text-ink hover:text-forest cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <Button
            size="lg"
            disabled={availableStock === 0 || adding}
            onClick={handleAddToCart}
            className="flex-1"
          >
            <ShoppingBag className="h-4 w-4" />
            {adding ? "Adding..." : "Add to Cart"}
          </Button>

          <Button
            size="lg"
            variant="secondary"
            disabled={availableStock === 0}
            onClick={handleBuyNow}
            className="flex-1"
          >
            <Zap className="h-4 w-4" />
            Buy Now
          </Button>

          <Button
            size="lg"
            variant="outline"
            onClick={handleToggleWishlist}
            aria-label="Toggle wishlist"
          >
            <Heart
              className={`h-4 w-4 ${wishlisted ? "fill-terracotta text-terracotta" : ""}`}
            />
          </Button>
        </div>

        {/* Flexible Botanical Care Grid */}
        {careAttributes.length > 0 && (
          <div className="grid gap-3 pt-4 sm:grid-cols-2">
            {careAttributes.map((attr) => {
              const Icon = attr.icon;
              return (
                <div
                  key={attr.label}
                  className="rounded-2xl border border-border bg-white p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-forest">
                    <Icon className="h-4 w-4" />
                    {attr.label}
                  </div>
                  <p className="mt-1.5 text-sm text-ink/85">{attr.value}</p>
                </div>
              );
            })}
          </div>
        )}

        {product.careInstructions && (
          <div className="rounded-2xl border border-border bg-sage-soft/50 p-5">
            <h2 className="font-display text-base font-semibold text-forest">
              Nursery Care Instructions
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink/85">
              {product.careInstructions}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
