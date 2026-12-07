"use client";

import Link from "next/link";
import { Leaf, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatBDT } from "@greennest/shared";
import { useCartStore } from "@/stores/cart-store";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CartPage() {
  const { cart, updateQuantity, removeItem, isLoading } = useCartStore();

  async function handleQty(id: string, qty: number) {
    try {
      await updateQuantity(id, qty);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update quantity.");
    }
  }

  async function handleRemove(id: string) {
    try {
      await removeItem(id);
      toast.success("Item removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove item.");
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-ink">Shopping Cart</h1>

      {cart.items.length === 0 ? (
        <Card className="mt-8 flex flex-col items-center justify-center p-14 text-center">
          <Leaf className="h-12 w-12 text-forest/50" />
          <h2 className="mt-4 font-display text-xl font-semibold">Your cart is empty</h2>
          <p className="mt-1 text-sm text-muted">
            Add live plants, planters, or soil mixes to get started.
          </p>
          <Link href="/shop" className="mt-6">
            <Button>Browse Nursery Catalog</Button>
          </Link>
        </Card>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            {cart.items.map((item) => (
              <Card key={item.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sage-soft">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                  ) : (
                    <Leaf className="h-8 w-8 text-forest/60" />
                  )}
                </div>
                <div className="flex-1">
                  <Link href={`/products/${item.slug}`} className="font-display text-lg font-semibold hover:text-forest">
                    {item.name}
                  </Link>
                  {item.variantLabel && (
                    <p className="text-xs text-muted">{item.variantLabel}</p>
                  )}
                  <p className="mt-1 text-sm font-semibold text-forest">
                    {formatBDT(item.effectiveUnitPaisa)} each
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="inline-flex items-center rounded-xl border border-border bg-cream">
                    <button
                      type="button"
                      onClick={() => handleQty(item.id, item.quantity - 1)}
                      disabled={isLoading}
                      aria-label="Decrease quantity"
                      className="p-2 hover:bg-sand cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => handleQty(item.id, item.quantity + 1)}
                      disabled={isLoading || item.quantity >= item.availableStock}
                      aria-label="Increase quantity"
                      className="p-2 hover:bg-sand disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="w-24 text-right font-semibold">
                    {formatBDT(item.lineTotalPaisa)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="text-muted hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>

          <Card className="h-fit p-6">
            <h2 className="font-display text-xl font-semibold">Order Summary</h2>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-muted">
                <span>Product Subtotal</span>
                <span>{formatBDT(cart.subtotalPaisa)}</span>
              </div>
              {cart.discountTotalPaisa > 0 && (
                <div className="flex justify-between text-terracotta">
                  <span>Item Discounts</span>
                  <span>-{formatBDT(cart.discountTotalPaisa)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base font-bold text-ink">
                <span>Estimated Total</span>
                <span>{formatBDT(cart.netSubtotalPaisa)}</span>
              </div>
              <p className="text-xs text-muted">
                Delivery fee is calculated based on your Bangladesh division at checkout.
              </p>
            </div>
            <Link href="/checkout" className="mt-6 block">
              <Button size="lg" className="w-full">
                Proceed to Checkout
              </Button>
            </Link>
          </Card>
        </div>
      )}
    </div>
  );
}
