import type { Metadata } from "next";
import Link from "next/link";
import { Droplets, Leaf, Sprout, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Plant Care Guide",
  description:
    "Practical indoor, balcony, and rooftop plant care guide tailored for Bangladesh climates.",
};

export default function CareGuidePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <span className="text-xs font-semibold uppercase tracking-wider text-sage">
          GreenNest Nursery Handbook
        </span>
        <h1 className="mt-2 font-display text-4xl font-semibold text-ink">
          Plant Care Guide for Bangladesh Climates
        </h1>
        <p className="mt-3 max-w-2xl text-base text-muted">
          From humid monsoon afternoons to dry winter mornings, use these foundational care practices to keep indoor foliage and terrace saplings healthy.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-white p-6">
          <Sun className="h-7 w-7 text-terracotta" />
          <h2 className="mt-4 font-display text-xl font-semibold">Sunlight &amp; Placement</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Most indoor plants (Monstera, Snake Plant, Pothos) prefer bright filtered light near east- or north-facing windows. Flowering balcony plants like Bougainvillea need 5+ hours of direct sun.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-white p-6">
          <Droplets className="h-7 w-7 text-forest" />
          <h2 className="mt-4 font-display text-xl font-semibold">Smart Watering</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Overwatering causes more root stress than brief dryness. Check the top 2 inches of potting mix first and ensure excess water drains freely out of the bottom hole.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-white p-6">
          <Sprout className="h-7 w-7 text-forest" />
          <h2 className="mt-4 font-display text-xl font-semibold">Soil &amp; Aeration</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Heavy clay garden soil compacts easily inside pots. Blend loamy soil with washed cocopeat, vermicompost, and perlite or coarse sand so roots breathe.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-white p-6">
          <Leaf className="h-7 w-7 text-sage" />
          <h2 className="mt-4 font-display text-xl font-semibold">Post-Delivery Acclimation</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            After unboxing, keep your new plant in shaded, ventilated shelter for 3 days before repotting or placing under strong rooftop sun.
          </p>
        </div>
      </div>

      <div className="mt-10 rounded-2xl border border-border bg-sage-soft/70 p-6 text-center">
        <p className="font-display text-lg font-medium">
          Ready to choose your next plant?
        </p>
        <Link href="/shop" className="mt-4 inline-block">
          <Button>Browse Our Nursery Catalog</Button>
        </Link>
      </div>
    </div>
  );
}
