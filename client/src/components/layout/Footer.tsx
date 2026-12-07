import Link from "next/link";
import { Leaf, MapPin, Mail, Phone } from "lucide-react";
import { BRAND_CONFIG } from "@greennest/shared";

export function Footer() {
  return (
    <footer className="border-t border-border bg-forest-dark text-cream/90">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-white">
            <Leaf className="h-5 w-5 text-sage-soft" />
            <span className="font-display text-xl font-semibold">
              {BRAND_CONFIG.name}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-cream/75">
            {BRAND_CONFIG.tagline}. Nurturing healthy indoor botanicals, balcony blooms, and rooftop orchard saplings.
          </p>
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
            Shop
          </h3>
          <ul className="space-y-2 text-sm text-cream/80">
            <li><Link href="/shop" className="hover:text-white">All Plants &amp; Gear</Link></li>
            <li><Link href="/shop?category=indoor-plants" className="hover:text-white">Indoor Plants</Link></li>
            <li><Link href="/shop?category=flowering-balcony" className="hover:text-white">Flowering &amp; Balcony</Link></li>
            <li><Link href="/shop?category=pots-planters" className="hover:text-white">Pots &amp; Planters</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
            Customer Care
          </h3>
          <ul className="space-y-2 text-sm text-cream/80">
            <li><Link href="/care-guide" className="hover:text-white">Plant Care Guide</Link></li>
            <li><Link href="/account/orders" className="hover:text-white">Track Your Order</Link></li>
            <li><Link href="/account" className="hover:text-white">My Account &amp; Wishlist</Link></li>
            <li><Link href="/cart" className="hover:text-white">Shopping Cart</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
            Nursery Contact
          </h3>
          <ul className="space-y-2.5 text-sm text-cream/80">
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-sage-soft" />
              <span>{BRAND_CONFIG.defaultBusinessAddress}</span>
            </li>
            <li className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-sage-soft" />
              <span>{BRAND_CONFIG.defaultSupportPhone}</span>
            </li>
            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-sage-soft" />
              <span>{BRAND_CONFIG.defaultSupportEmail}</span>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-cream/65">
        © {new Date().getFullYear()} {BRAND_CONFIG.name}. Bangladesh Nursery Commerce Platform (BDT / Asia/Dhaka).
      </div>
    </footer>
  );
}
