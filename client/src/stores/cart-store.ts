"use client";

import { create } from "zustand";
import { apiFetch } from "@/lib/client-api";

export interface CartItemView {
  id: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  name: string;
  slug: string;
  variantLabel: string | null;
  imageUrl: string | null;
  unitPricePaisa: number;
  effectiveUnitPaisa: number;
  lineTotalPaisa: number;
  availableStock: number;
}

export interface CartSummary {
  items: CartItemView[];
  itemCount: number;
  subtotalPaisa: number;
  discountTotalPaisa: number;
  netSubtotalPaisa: number;
}

interface CartStoreState {
  cart: CartSummary;
  isLoading: boolean;
  isOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  fetchCart: () => Promise<void>;
  addItem: (params: {
    productId: string;
    variantId?: string | null;
    quantity: number;
  }) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  mergeGuestCart: () => Promise<void>;
}

const EMPTY_CART: CartSummary = {
  items: [],
  itemCount: 0,
  subtotalPaisa: 0,
  discountTotalPaisa: 0,
  netSubtotalPaisa: 0,
};

export const useCartStore = create<CartStoreState>((set) => ({
  cart: EMPTY_CART,
  isLoading: false,
  isOpen: false,
  openDrawer: () => set({ isOpen: true }),
  closeDrawer: () => set({ isOpen: false }),

  fetchCart: async () => {
    set({ isLoading: true });
    try {
      const data = await apiFetch<CartSummary>("/cart");
      set({ cart: data, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  addItem: async (params) => {
    set({ isLoading: true });
    try {
      const data = await apiFetch<CartSummary>("/cart/items", {
        method: "POST",
        body: JSON.stringify(params),
      });
      set({ cart: data, isLoading: false, isOpen: true });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  updateQuantity: async (itemId, quantity) => {
    set({ isLoading: true });
    try {
      const data = await apiFetch<CartSummary>(`/cart/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      });
      set({ cart: data, isLoading: false });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  removeItem: async (itemId) => {
    set({ isLoading: true });
    try {
      const data = await apiFetch<CartSummary>(`/cart/items/${itemId}`, {
        method: "DELETE",
      });
      set({ cart: data, isLoading: false });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  mergeGuestCart: async () => {
    try {
      const data = await apiFetch<CartSummary>("/cart/merge", {
        method: "POST",
      });
      set({ cart: data });
    } catch {
      // Ignore merge failures if unauthenticated
    }
  },
}));
