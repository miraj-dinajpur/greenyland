export const BRAND_CONFIG = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "GreenNest",
  tagline: "Curated Live Plants, Pots & Nursery Care Across Bangladesh",
  currency: "BDT",
  currencySymbol: "৳",
  timezone: "Asia/Dhaka",
  locale: "en-BD",
  defaultSupportEmail: "support@greennest-placeholder.example",
  defaultSupportPhone: "+880 1700-000000 (Placeholder)",
  defaultBusinessAddress: "Nursery Hub Placeholder, Dhaka, Bangladesh",
  defaultBkashNumber: "01700-000000 (Configure in Admin)",
  defaultNagadNumber: "01800-000000 (Configure in Admin)",
  reservationDefaults: {
    mfsUnpaidMinutes: 30,
    mfsSubmittedHoldHours: 24,
    mfsRejectedGraceHours: 2,
    codHoldHours: 48,
  },
} as const;
