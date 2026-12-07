"use client";

import Link from "next/link";
import { Leaf, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { formatBDT } from "@greennest/shared";
import { useCartStore } from "@/stores/cart-store";
import { Button } from "@/components/ui/button";

export function CartDrawer() {
  const { cart, isOpen, closeDrawer, updateQuantity, removeItem, isLoading } =
    useCartStore();

  if (!isOpen) return null;

  async function handleQtyChange(itemId: string, nextQty: number) {
    try {
      await updateQuantity(itemId, nextQty);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update cart.");
    }
  }

  async function handleRemove(itemId: string) {
    try {
      await removeItem(itemId);
      toast.success("Item removed from cart.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove item.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-label="Shopping Cart"
        className="flex h-full w-full max-w-md flex-col bg-cream shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border bg-white px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-forest" />
            <h2 className="font-display text-lg font-semibold">
              Your Cart ({cart.itemCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close cart"
            className="rounded-lg p-1.5 text-muted hover:bg-sand cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-forest">
                <Leaf className="h-7 w-7" />
              </div>
              <p className="font-display text-lg font-medium">Your cart is empty</p>
              <p className="mt-1 max-w-xs text-sm text-muted">
                Browse indoor plants, balcony flowers, and clay planters to begin.
              </p>
              <Link href="/shop" onClick={closeDrawer} className="mt-5">
                <Button>Explore Plants</Button>
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {cart.items.map((item) => (
                <li
                  key={item.id}
                  className="flex gap-3.5 rounded-2xl border border-border bg-white p-3.5"
                >
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sage-soft">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Leaf className="h-7 w-7 text-forest/60" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/products/${item.slug}`}
                          onClick={closeDrawer}
                          className="text-sm font-semibold hover:text-forest"
                        >
                          {item.name}
                        </Link>
                        {item.variantLabel && (
                          <p className="text-xs text-muted">{item.variantLabel}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        disabled={isLoading}
                        aria-label={`Remove ${item.name}`}
                        className="text-muted hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-border bg-cream">
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.id, item.quantity - 1)}
                          disabled={isLoading}
                          aria-label="Decrease quantity"
                          className="px-2 py-1 text-ink hover:bg-sand cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.id, item.quantity + 1)}
                          disabled={isLoading || item.quantity >= item.availableStock}
                          aria-label="Increase quantity"
                          className="px-2 py-1 text-ink hover:bg-sand disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-semibold text-forest">
                        {formatBDT(item.lineTotalPaisa)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="border-t border-border bg-white p-5">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span>{formatBDT(cart.subtotalPaisa)}</span>
              </div>
              {cart.discountTotalPaisa > 0 && (
                <div className="flex justify-between text-terracotta">
                  <span>Discounts</span>
                  <span>-{formatBDT(cart.discountTotalPaisa)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold text-ink">
                <span>Estimated Subtotal</span>
                <span>{formatBDT(cart.netSubtotalPaisa)}</span>
              </div>
              <p className="text-xs text-muted">
                Delivery charge calculated by division at checkout.
              </p>
            </div>
            <div className="mt-4 flex gap-2.5">
              <Link href="/cart" onClick={closeDrawer} className="flex-1">
                <Button variant="outline" className="w-full">
                  View Cart
                </Button>
              </Link>
              <Link href="/checkout" onClick={closeDrawer} className="flex-1">
                <Button className="w-full">Checkout</Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
