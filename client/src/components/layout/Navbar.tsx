"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Leaf,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  ShoppingBag,
  X,
} from "lucide-react";
import { formatBDT } from "@greennest/shared";
import { signOut, useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { enMessages } from "@/messages/en";
import { useCartStore } from "@/stores/cart-store";
import { Button } from "@/components/ui/button";

interface SearchSuggestion {
  id: string;
  name: string;
  slug: string;
  pricePaisa: number;
  discountPricePaisa: number | null;
  category?: { name: string };
  images?: Array<{ url: string }>;
}

export function Navbar() {
  const router = useRouter();
  const { data: session } = useSession();
  const { cart, fetchCart, openDrawer, mergeGuestCart } = useCartStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const user = session?.user as
    | { id: string; name: string; email: string; image?: string | null; role?: string }
    | undefined;

  const userInitials = (user?.name || user?.email || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  useEffect(() => {
    void fetchCart();
  }, [fetchCart]);

  useEffect(() => {
    if (user?.id) {
      void mergeGuestCart();
    }
  }, [user?.id, mergeGuestCart]);

  // Close search dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live debounced search suggestions
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<{ items: SearchSuggestion[] }>(
          `/catalog/products?search=${encodeURIComponent(trimmed)}&limit=6`,
          { auth: false },
        );
        if (!cancelled) {
          setSuggestions(res.items);
          setShowDropdown(true);
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    if (!value.trim()) {
      setSuggestions([]);
      setShowDropdown(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    setShowDropdown(false);
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : "/shop");
    setMobileMenuOpen(false);
  }

  async function handleSignOut() {
    await signOut();
    await fetchCart();
    router.push("/");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-cream/95 backdrop-blur-md">
      <div className="bg-forest px-4 py-1.5 text-center text-xs text-cream">
        Safe Nursery Delivery Across All 8 Divisions of Bangladesh • BDT (৳) • Cash on Delivery &amp; bKash / Nagad
      </div>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 text-forest">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest text-cream">
              <Leaf className="h-5 w-5" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">
              {enMessages.brand.name}
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium text-ink/85 md:flex">
            <Link href="/shop" className="hover:text-forest transition-colors">
              {enMessages.nav.shop}
            </Link>
            <Link href="/care-guide" className="hover:text-forest transition-colors">
              {enMessages.nav.careGuide}
            </Link>
            <Link href="/account/orders" className="hover:text-forest transition-colors">
              {enMessages.nav.trackOrder}
            </Link>
            {user?.role === "ADMIN" && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-forest"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {enMessages.nav.admin}
              </Link>
            )}
          </nav>
        </div>

        <div ref={searchContainerRef} className="relative hidden max-w-sm flex-1 lg:block">
          <form onSubmit={handleSearch}>
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => {
                  if (searchQuery.trim()) setShowDropdown(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setShowDropdown(false);
                }}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search indoor plants, pots, soil..."
                aria-label="Search products"
                className="h-10 w-full rounded-xl border border-border bg-white pl-9 pr-4 text-sm text-ink placeholder:text-muted/70 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/25"
              />
            </div>
          </form>

          {showDropdown && searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-2xl border border-border bg-white shadow-lg">
              {searching ? (
                <div className="px-4 py-3 text-xs text-muted">Searching nursery catalog...</div>
              ) : suggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-muted">
                  No plants found for &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {suggestions.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/products/${item.slug}`}
                        onClick={() => {
                          setShowDropdown(false);
                          setSearchQuery("");
                        }}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-cream transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sage-soft">
                            {item.images?.[0]?.url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.images[0].url}
                                alt={item.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Leaf className="h-4 w-4 text-forest/60" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                            {item.category && (
                              <p className="text-[11px] text-muted">{item.category.name}</p>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-forest">
                          {formatBDT(item.discountPricePaisa ?? item.pricePaisa)}
                        </span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        const q = searchQuery.trim();
                        setShowDropdown(false);
                        router.push(`/shop?search=${encodeURIComponent(q)}`);
                      }}
                      className="w-full bg-cream px-4 py-2 text-center text-xs font-semibold text-forest hover:bg-sand cursor-pointer"
                    >
                      View all results for &ldquo;{searchQuery.trim()}&rdquo; →
                    </button>
                  </li>
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link
                href="/account"
                title={user.name}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-2 sm:px-3 text-sm font-medium text-ink hover:bg-sand transition-colors"
              >
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.image}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full object-cover ring-1 ring-forest/20"
                  />
                ) : (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-semibold text-cream">
                    {userInitials}
                  </span>
                )}
                <span className="hidden max-w-[150px] truncate sm:inline">
                  {user.name}
                </span>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="hidden sm:inline-flex"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <Link href="/login" className="sm:hidden">
                <Button variant="secondary" size="sm" className="h-9 px-3 text-xs">
                  {enMessages.nav.signIn}
                </Button>
              </Link>
              <div className="hidden items-center gap-2 sm:flex">
                <Link href="/login">
                  <Button variant="ghost" size="sm">
                    {enMessages.nav.signIn}
                  </Button>
                </Link>
                <Link href="/register">
                  <Button variant="secondary" size="sm">
                    {enMessages.nav.signUp}
                  </Button>
                </Link>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open shopping cart"
            className="relative inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-3 text-sm font-medium text-ink hover:bg-sand transition-colors cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 text-forest" />
            <span className="hidden sm:inline">{enMessages.nav.cart}</span>
            {cart.itemCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1.5 text-xs font-semibold text-white">
                {cart.itemCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet always-visible Search Bar */}
      <div className="border-t border-border/60 bg-cream/90 px-4 py-2 lg:hidden">
        <form onSubmit={handleSearch} className="relative mx-auto max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => {
              if (searchQuery.trim()) setShowDropdown(true);
            }}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search indoor plants, pots, soil..."
            aria-label="Search products on mobile"
            className="h-10 w-full rounded-xl border border-border bg-white pl-9 pr-4 text-sm text-ink placeholder:text-muted/70 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/25"
          />
          {showDropdown && searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-2xl border border-border bg-white shadow-lg">
              {searching ? (
                <div className="px-4 py-3 text-xs text-muted">Searching nursery catalog...</div>
              ) : suggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-muted">
                  No plants found for &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {suggestions.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/products/${item.slug}`}
                        onClick={() => {
                          setShowDropdown(false);
                          setSearchQuery("");
                        }}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-cream"
                      >
                        <span className="truncate text-sm font-medium text-ink">{item.name}</span>
                        <span className="shrink-0 text-xs font-semibold text-forest">
                          {formatBDT(item.discountPricePaisa ?? item.pricePaisa)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-border bg-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2 text-sm font-medium">
            <Link href="/shop" onClick={() => setMobileMenuOpen(false)} className="py-1.5">
              {enMessages.nav.shop}
            </Link>
            <Link href="/care-guide" onClick={() => setMobileMenuOpen(false)} className="py-1.5">
              {enMessages.nav.careGuide}
            </Link>
            <Link href="/account/orders" onClick={() => setMobileMenuOpen(false)} className="py-1.5">
              {enMessages.nav.trackOrder}
            </Link>
            {user ? (
              <>
                <Link href="/account" onClick={() => setMobileMenuOpen(false)} className="py-1.5">
                  Account ({user.name})
                </Link>
                {user.role === "ADMIN" && (
                  <Link href="/admin" onClick={() => setMobileMenuOpen(false)} className="py-1.5 text-forest font-semibold">
                    Admin Dashboard
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="py-1.5 text-left text-red-700"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <div className="flex gap-2 pt-2">
                <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="flex-1">
                  <Button variant="outline" className="w-full">Sign In</Button>
                </Link>
                <Link href="/register" onClick={() => setMobileMenuOpen(false)} className="flex-1">
                  <Button className="w-full">Register</Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
