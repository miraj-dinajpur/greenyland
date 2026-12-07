"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Heart, MapPin, Package, Plus, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import {
  BD_DIVISION_NAMES,
  formatBDT,
  getDistrictsByDivision,
} from "@greennest/shared";
import { useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";

interface ProfileData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
}

interface AddressData {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  division: string;
  district: string;
  upazila: string;
  area: string;
  streetAddress: string;
  postalCode: string | null;
  isDefault: boolean;
}

interface WishlistEntry {
  id: string;
  productId: string;
  product: {
    id: string;
    name: string;
    slug: string;
    pricePaisa: number;
    discountPricePaisa: number | null;
    images: Array<{ url: string }>;
  };
}

export default function AccountPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [addresses, setAddresses] = useState<AddressData[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState("Home");
  const [addrRecipient, setAddrRecipient] = useState("");
  const [addrPhone, setAddrPhone] = useState("");
  const [addrDivision, setAddrDivision] = useState("Dhaka");
  const [addrDistrict, setAddrDistrict] = useState("Dhaka");
  const [addrUpazila, setAddrUpazila] = useState("");
  const [addrArea, setAddrArea] = useState("");
  const [addrStreet, setAddrStreet] = useState("");
  const [addrPostal, setAddrPostal] = useState("");
  const [addrDefault, setAddrDefault] = useState(false);

  const loadAccountData = useCallback(async () => {
    try {
      const [p, a, w] = await Promise.all([
        apiFetch<ProfileData>("/account/profile"),
        apiFetch<AddressData[]>("/account/addresses"),
        apiFetch<WishlistEntry[]>("/account/wishlist"),
      ]);
      setProfile(p);
      setNameInput(p.name);
      setPhoneInput(p.phone ?? "");
      setAddresses(a);
      setWishlist(w);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load account.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push("/login?redirect=/account");
      return;
    }
    if (session?.user) {
      const timer = setTimeout(() => {
        void loadAccountData();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isPending, session, router, loadAccountData]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await apiFetch<ProfileData>("/account/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: nameInput.trim(),
          phone: phoneInput.trim() || null,
        }),
      });
      setProfile(updated);
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/account/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: addrLabel,
          recipientName: addrRecipient,
          phone: addrPhone,
          division: addrDivision,
          district: addrDistrict,
          upazila: addrUpazila,
          area: addrArea,
          streetAddress: addrStreet,
          postalCode: addrPostal || undefined,
          isDefault: addrDefault,
        }),
      });
      toast.success("Delivery address saved.");
      setShowAddressForm(false);
      setAddrRecipient("");
      setAddrPhone("");
      setAddrUpazila("");
      setAddrArea("");
      setAddrStreet("");
      setAddrPostal("");
      await loadAccountData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save address.");
    }
  }

  async function handleDeleteAddress(id: string) {
    try {
      await apiFetch(`/account/addresses/${id}`, { method: "DELETE" });
      toast.success("Address removed.");
      await loadAccountData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete address.");
    }
  }

  async function handleRemoveWishlist(productId: string) {
    try {
      await apiFetch(`/account/wishlist/${productId}`, { method: "DELETE" });
      setWishlist((prev) => prev.filter((item) => item.productId !== productId));
      toast.success("Removed from wishlist.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update wishlist.");
    }
  }

  if (isPending || loading) {
    return <div className="py-20 text-center text-sm text-muted">Loading account...</div>;
  }

  const districts = getDistrictsByDivision(addrDivision);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">
            My Account
          </h1>
          <p className="text-sm text-muted">
            {profile?.email} • <Badge variant="sage">{profile?.role}</Badge>
          </p>
        </div>
        <Link href="/account/orders">
          <Button variant="secondary">
            <Package className="h-4 w-4" />
            View Order History
          </Button>
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Profile */}
        <Card className="p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
            <User className="h-5 w-5 text-forest" />
            Profile Details
          </h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Full Name</label>
              <Input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Bangladesh Mobile Number (e.g., 01712345678)
              </label>
              <Input
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="01712345678"
              />
            </div>
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save Profile"}
            </Button>
          </form>
        </Card>

        {/* Wishlist */}
        <Card className="p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
            <Heart className="h-5 w-5 text-terracotta" />
            Wishlist ({wishlist.length})
          </h2>
          {wishlist.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No saved plants yet. Tap the heart icon on any product to save it here.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {wishlist.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                >
                  <div>
                    <Link
                      href={`/products/${entry.product.slug}`}
                      className="text-sm font-semibold hover:text-forest"
                    >
                      {entry.product.name}
                    </Link>
                    <p className="text-xs font-medium text-forest">
                      {formatBDT(entry.product.discountPricePaisa ?? entry.product.pricePaisa)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveWishlist(entry.productId)}
                    aria-label="Remove from wishlist"
                    className="rounded-lg p-1.5 text-muted hover:bg-sand hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Saved Bangladesh Addresses */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
            <MapPin className="h-5 w-5 text-forest" />
            Saved Delivery Addresses ({addresses.length})
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowAddressForm((v) => !v)}
          >
            <Plus className="h-4 w-4" />
            {showAddressForm ? "Cancel" : "Add Bangladesh Address"}
          </Button>
        </div>

        {showAddressForm && (
          <form onSubmit={handleAddAddress} className="mt-5 grid gap-4 rounded-2xl border border-border bg-cream p-5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Label</label>
              <Input value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Recipient Name</label>
              <Input value={addrRecipient} onChange={(e) => setAddrRecipient(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone (BD 11-digit)</label>
              <Input
                value={addrPhone}
                onChange={(e) => setAddrPhone(e.target.value)}
                placeholder="01712345678"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Division</label>
              <Select
                value={addrDivision}
                onChange={(e) => {
                  const nextDiv = e.target.value;
                  setAddrDivision(nextDiv);
                  const nextDists = getDistrictsByDivision(nextDiv);
                  setAddrDistrict(nextDists[0] ?? "");
                }}
              >
                {BD_DIVISION_NAMES.map((div) => (
                  <option key={div} value={div}>{div}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">District</label>
              <Select value={addrDistrict} onChange={(e) => setAddrDistrict(e.target.value)}>
                {districts.map((dist) => (
                  <option key={dist} value={dist}>{dist}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Upazila / Thana</label>
              <Input value={addrUpazila} onChange={(e) => setAddrUpazila(e.target.value)} placeholder="e.g., Dhanmondi" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Area / Neighborhood</label>
              <Input value={addrArea} onChange={(e) => setAddrArea(e.target.value)} placeholder="e.g., Road 9A" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Postal Code (optional)</label>
              <Input value={addrPostal} onChange={(e) => setAddrPostal(e.target.value)} placeholder="1209" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Detailed Street / House Address</label>
              <Input value={addrStreet} onChange={(e) => setAddrStreet(e.target.value)} placeholder="House, Flat, Road details..." required />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={addrDefault}
                onChange={(e) => setAddrDefault(e.target.checked)}
                className="h-4 w-4 accent-forest"
              />
              Set as default delivery address
            </label>
            <div className="sm:col-span-2">
              <Button type="submit">Save Delivery Address</Button>
            </div>
          </form>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <div key={addr.id} className="rounded-xl border border-border p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{addr.label}</span>
                  {addr.isDefault && <Badge variant="sage">Default</Badge>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAddress(addr.id)}
                  aria-label="Delete address"
                  className="text-muted hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-sm font-medium">{addr.recipientName} • {addr.phone}</p>
              <p className="mt-1 text-xs text-muted">
                {addr.streetAddress}, {addr.area}, {addr.upazila}, {addr.district}, {addr.division}
                {addr.postalCode ? ` - ${addr.postalCode}` : ""}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
