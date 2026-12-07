export const enMessages = {
  brand: {
    name: "GreenNest",
    tagline: "Living Botanicals & Nursery Essentials Across Bangladesh",
  },
  nav: {
    home: "Home",
    shop: "Shop Plants",
    careGuide: "Plant Care",
    trackOrder: "Track Order",
    account: "Account",
    wishlist: "Wishlist",
    admin: "Admin",
    cart: "Cart",
    signIn: "Sign In",
    signUp: "Register",
  },
  hero: {
    badge: "Grown & Nurtured in Bangladesh",
    title: "Bring Calm Botanicals Into Your Home",
    subtitle:
      "Healthy indoor plants, balcony blooms, grafted terrace saplings, breathable clay pots, and organic potting blends delivered safely across all 8 divisions.",
    primaryCta: "Explore All Plants",
    secondaryCta: "Indoor Favorites",
  },
  checkout: {
    title: "Secure Checkout",
    bdNotice: "All prices and delivery rates are calculated in BDT (৳).",
    manualPaymentNotice:
      "Manual bKash & Nagad submissions remain Pending Verification until confirmed by our team. Never share your PIN.",
  },
} as const;

export type Messages = typeof enMessages;
