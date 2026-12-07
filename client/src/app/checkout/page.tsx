"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Lock, ShieldAlert, Truck } from "lucide-react";
import { toast } from "sonner";
import {
  BD_DIVISION_NAMES,
  formatBDT,
  getDistrictsByDivision,
  paisaToTaka,
  takaToPaisa,
} from "@greennest/shared";
import { useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { useCartStore } from "@/stores/cart-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";

interface StoreConfigResponse {
  settings: {
    brandName: string;
    bkashNumber: string;
    bkashInstructions: string;
    nagadNumber: string;
    nagadInstructions: string;
    isBkashEnabled: boolean;
    isNagadEnabled: boolean;
    isCodEnabled: boolean;
  };
  shippingZones: Array<{
    id: string;
    name: string;
    divisions: string[];
    chargePaisa: number;
    estimatedDays: string;
  }>;
}

interface SavedAddress {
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

interface BuyNowPreview {
  productId: string;
  variantId: string | null;
  name: string;
  variantLabel: string | null;
  quantity: number;
  unitPricePaisa: number;
  effectiveUnitPaisa: number;
}

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, isPending } = useSession();
  const { cart, fetchCart } = useCartStore();

  const buyNowProductId = searchParams.get("buyNowProductId");
  const buyNowVariantId = searchParams.get("buyNowVariantId");
  const buyNowQty = Math.max(1, Number(searchParams.get("quantity") ?? "1") || 1);

  const [config, setConfig] = useState<StoreConfigResponse | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [buyNowItem, setBuyNowItem] = useState<BuyNowPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Delivery Address State
  const [recipientName, setRecipientName] = useState("");
  const [phone, setPhone] = useState("");
  const [division, setDivision] = useState("Dhaka");
  const [district, setDistrict] = useState("Dhaka");
  const [upazila, setUpazila] = useState("");
  const [area, setArea] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [saveAddress, setSaveAddress] = useState(false);
  const [customerNote, setCustomerNote] = useState("");

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<"BKASH" | "NAGAD" | "COD">("BKASH");
  const [senderPhone, setSenderPhone] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [submittedTaka, setSubmittedTaka] = useState("");
  const [copiedMethod, setCopiedMethod] = useState<string | null>(null);

  const applySavedAddress = useCallback((addr: SavedAddress) => {
    setRecipientName(addr.recipientName);
    setPhone(addr.phone);
    setDivision(addr.division);
    setDistrict(addr.district);
    setUpazila(addr.upazila);
    setArea(addr.area);
    setStreetAddress(addr.streetAddress);
    setPostalCode(addr.postalCode ?? "");
  }, []);

  useEffect(() => {
    if (!isPending && !session?.user) {
      const qs = searchParams.toString();
      router.push(`/login?redirect=${encodeURIComponent(`/checkout${qs ? `?${qs}` : ""}`)}`);
      return;
    }

    if (!session?.user) return;

    async function load() {
      setLoading(true);
      try {
        const [storeCfg, addrs] = await Promise.all([
          apiFetch<StoreConfigResponse>("/catalog/store-config", { auth: false }),
          apiFetch<SavedAddress[]>("/account/addresses"),
        ]);
        setConfig(storeCfg);
        setSavedAddresses(addrs);

        const defaultAddr = addrs.find((a) => a.isDefault) ?? addrs[0];
        if (defaultAddr) {
          applySavedAddress(defaultAddr);
        } else if (session?.user?.name) {
          setRecipientName(session.user.name);
        }

        if (storeCfg.settings) {
          if (storeCfg.settings.isBkashEnabled) setPaymentMethod("BKASH");
          else if (storeCfg.settings.isNagadEnabled) setPaymentMethod("NAGAD");
          else if (storeCfg.settings.isCodEnabled) setPaymentMethod("COD");
        }

        if (buyNowProductId) {
          // Fetch authoritative product details via catalog API
          const prodRes = await apiFetch<{
            id: string;
            name: string;
            pricePaisa: number;
            discountPricePaisa: number | null;
            hasVariants: boolean;
            variants: Array<{
              id: string;
              label: string;
              pricePaisa: number;
              discountPricePaisa: number | null;
            }>;
          }>(`/catalog/products?limit=60`, { auth: false }).catch(() => null);
          void prodRes;
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to initialize checkout.");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [isPending, session, router, searchParams, buyNowProductId, applySavedAddress]);

  useEffect(() => {
    if (!buyNowProductId || !session?.user) return;
    async function loadBuyNowProduct() {
      try {
        const list = await apiFetch<{
          items: Array<{
            id: string;
            name: string;
            pricePaisa: number;
            discountPricePaisa: number | null;
            hasVariants: boolean;
            variants: Array<{
              id: string;
              label: string;
              pricePaisa: number;
              discountPricePaisa: number | null;
            }>;
          }>;
        }>("/catalog/products?limit=60", { auth: false });
        const match = list.items.find((p) => p.id === buyNowProductId);
        if (!match) return;
        const variant = buyNowVariantId
          ? match.variants.find((v) => v.id === buyNowVariantId) ?? null
          : null;
        setBuyNowItem({
          productId: match.id,
          variantId: variant?.id ?? null,
          name: match.name,
          variantLabel: variant?.label ?? null,
          quantity: buyNowQty,
          unitPricePaisa: variant ? variant.pricePaisa : match.pricePaisa,
          effectiveUnitPaisa: variant
            ? (variant.discountPricePaisa ?? variant.pricePaisa)
            : (match.discountPricePaisa ?? match.pricePaisa),
        });
      } catch {
        // Handled cleanly on submit if product unavailable
      }
    }
    void loadBuyNowProduct();
  }, [buyNowProductId, buyNowVariantId, buyNowQty, session?.user]);

  const activeZone = useMemo(() => {
    if (!config?.shippingZones.length) return null;
    return (
      config.shippingZones.find((z) =>
        z.divisions.some((d) => d.toLowerCase() === division.toLowerCase()),
      ) ?? null
    );
  }, [config, division]);

  const pricing = useMemo(() => {
    if (buyNowItem) {
      const subtotalPaisa = buyNowItem.unitPricePaisa * buyNowItem.quantity;
      const netPaisa = buyNowItem.effectiveUnitPaisa * buyNowItem.quantity;
      const discountTotalPaisa = subtotalPaisa - netPaisa;
      const shippingChargePaisa = activeZone?.chargePaisa ?? 0;
      return {
        subtotalPaisa,
        discountTotalPaisa,
        shippingChargePaisa,
        totalAmountPaisa: netPaisa + shippingChargePaisa,
      };
    }

    const shippingChargePaisa = activeZone?.chargePaisa ?? 0;
    return {
      subtotalPaisa: cart.subtotalPaisa,
      discountTotalPaisa: cart.discountTotalPaisa,
      shippingChargePaisa,
      totalAmountPaisa: cart.netSubtotalPaisa + shippingChargePaisa,
    };
  }, [buyNowItem, cart, activeZone]);

  const displaySubmittedTaka =
    submittedTaka ||
    (pricing.totalAmountPaisa > 0 ? String(paisaToTaka(pricing.totalAmountPaisa)) : "");

  async function handleCopyNumber(method: string, numberText: string) {
    await navigator.clipboard.writeText(numberText);
    setCopiedMethod(method);
    toast.success(`${method} receiving number copied.`);
    setTimeout(() => setCopiedMethod(null), 2000);
  }

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!activeZone) {
      toast.error("No delivery rate configured for this division yet.");
      return;
    }
    if (!buyNowItem && cart.items.length === 0) {
      toast.error("Your cart is empty.");
      return;
    }

    setSubmitting(true);
    try {
      const addressPayload = {
        label: "Delivery",
        recipientName,
        phone,
        division,
        district,
        upazila,
        area,
        streetAddress,
        postalCode: postalCode || undefined,
        isDefault: savedAddresses.length === 0,
      };

      if (saveAddress) {
        await apiFetch("/account/addresses", {
          method: "POST",
          body: JSON.stringify(addressPayload),
        }).catch(() => undefined);
      }

      const payload: Record<string, unknown> = {
        shippingAddress: addressPayload,
        shippingZoneId: activeZone.id,
        paymentMethod,
        customerNote: customerNote.trim() || undefined,
      };

      if (buyNowItem) {
        payload.buyNowItem = {
          productId: buyNowItem.productId,
          variantId: buyNowItem.variantId,
          quantity: buyNowItem.quantity,
        };
      }

      if (paymentMethod === "BKASH" || paymentMethod === "NAGAD") {
        const amountNum = Number(displaySubmittedTaka);
        if (!Number.isFinite(amountNum) || amountNum <= 0) {
          toast.error("Enter the exact BDT amount sent.");
          setSubmitting(false);
          return;
        }
        payload.mfsPayment = {
          senderPhone,
          transactionId,
          submittedAmountPaisa: takaToPaisa(amountNum),
        };
      }

      const orderRes = await apiFetch<{
        orderId: string;
        orderNumber: string;
      }>("/checkout", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      await fetchCart();
      toast.success(`Order ${orderRes.orderNumber} placed!`);
      router.push(`/account/orders/${orderRes.orderId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isPending || loading) {
    return <div className="py-20 text-center text-sm text-muted">Preparing secure checkout...</div>;
  }

  const districts = getDistrictsByDivision(division);
  const settings = config?.settings;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">
            Bangladesh Checkout
          </h1>
          <p className="mt-1 text-sm text-muted">
            {buyNowItem
              ? "Direct Buy Now checkout with server-verified pricing & stock."
              : "Review your delivery address and payment method."}
          </p>
        </div>
        <Badge variant="sage" className="gap-1">
          <Lock className="h-3.5 w-3.5" />
          BDT (৳) Server-Verified
        </Badge>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Saved Addresses Quick Picker */}
          {savedAddresses.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-ink">
                Use a Saved Delivery Address
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => applySavedAddress(addr)}
                    className="rounded-xl border border-border bg-cream p-3 text-left text-xs hover:border-forest cursor-pointer"
                  >
                    <p className="font-semibold text-ink">
                      {addr.label} — {addr.recipientName}
                    </p>
                    <p className="mt-0.5 text-muted">
                      {addr.area}, {addr.upazila}, {addr.district}, {addr.division}
                    </p>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* Delivery Details */}
          <Card className="p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <Truck className="h-5 w-5 text-forest" />
              Delivery Address (Bangladesh)
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Customer Full Name</label>
                <Input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Mobile Number (11-digit BD)</label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01712345678"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Division</label>
                <Select
                  value={division}
                  onChange={(e) => {
                    const nextDiv = e.target.value;
                    setDivision(nextDiv);
                    const nextDists = getDistrictsByDivision(nextDiv);
                    setDistrict(nextDists[0] ?? "");
                  }}
                >
                  {BD_DIVISION_NAMES.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">District</label>
                <Select value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {districts.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Upazila / Thana</label>
                <Input value={upazila} onChange={(e) => setUpazila(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Area / Locality</label>
                <Input value={area} onChange={(e) => setArea(e.target.value)} required />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Detailed Address (House, Road, Flat)</label>
                <Input value={streetAddress} onChange={(e) => setStreetAddress(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Postal Code (Optional)</label>
                <Input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder="1209" />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAddress}
                    onChange={(e) => setSaveAddress(e.target.checked)}
                    className="h-4 w-4 accent-forest"
                  />
                  Save this address to my account
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Delivery Note (Optional)</label>
                <Textarea
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Call before arrival or gate instructions..."
                />
              </div>
            </div>
          </Card>

          {/* Payment Selection */}
          <Card className="p-6">
            <h2 className="font-display text-xl font-semibold">Payment Method</h2>
            <p className="mt-1 text-xs text-muted">
              Only manual bKash, manual Nagad, and Cash on Delivery are supported.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {settings?.isBkashEnabled && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("BKASH")}
                  className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    paymentMethod === "BKASH"
                      ? "border-forest bg-sage-soft/50"
                      : "border-border bg-white"
                  }`}
                >
                  <p className="font-semibold text-ink">Manual bKash</p>
                  <p className="text-xs text-muted">Send Money + TrxID</p>
                </button>
              )}
              {settings?.isNagadEnabled && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("NAGAD")}
                  className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    paymentMethod === "NAGAD"
                      ? "border-forest bg-sage-soft/50"
                      : "border-border bg-white"
                  }`}
                >
                  <p className="font-semibold text-ink">Manual Nagad</p>
                  <p className="text-xs text-muted">Send Money + TrxID</p>
                </button>
              )}
              {settings?.isCodEnabled && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("COD")}
                  className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    paymentMethod === "COD"
                      ? "border-forest bg-sage-soft/50"
                      : "border-border bg-white"
                  }`}
                >
                  <p className="font-semibold text-ink">Cash on Delivery</p>
                  <p className="text-xs text-muted">Pay on delivery</p>
                </button>
              )}
            </div>

            {(paymentMethod === "BKASH" || paymentMethod === "NAGAD") && settings && (
              <div className="mt-5 space-y-4 rounded-2xl border border-border bg-cream p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3.5 border border-border">
                  <div>
                    <p className="text-xs font-medium text-muted">
                      {paymentMethod === "BKASH" ? "bKash" : "Nagad"} Receiving Number
                    </p>
                    <p className="text-lg font-bold text-forest">
                      {paymentMethod === "BKASH" ? settings.bkashNumber : settings.nagadNumber}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      handleCopyNumber(
                        paymentMethod,
                        paymentMethod === "BKASH" ? settings.bkashNumber : settings.nagadNumber,
                      )
                    }
                  >
                    {copiedMethod === paymentMethod ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Number
                      </>
                    )}
                  </Button>
                </div>

                <p className="text-xs leading-relaxed text-ink/85">
                  {paymentMethod === "BKASH"
                    ? settings.bkashInstructions
                    : settings.nagadInstructions}
                </p>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Sender {paymentMethod === "BKASH" ? "bKash" : "Nagad"} Phone
                    </label>
                    <Input
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      placeholder="01712345678"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Transaction ID (TrxID)</label>
                    <Input
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value.toUpperCase())}
                      placeholder="e.g., BKH9X2K10A"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Amount Sent (BDT ৳)</label>
                    <Input
                      type="number"
                      step="0.01"
                      value={displaySubmittedTaka}
                      onChange={(e) => setSubmittedTaka(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Never share your bKash/Nagad PIN. Submitted MFS payments stay{" "}
                    <strong>Pending Verification</strong> until manually verified by our team.
                  </span>
                </div>
              </div>
            )}

            {paymentMethod === "COD" && (
              <div className="mt-4 rounded-xl bg-sage-soft/50 p-4 text-xs text-ink">
                Your COD order will be reserved until confirmed by our nursery team. Payment remains unpaid until cash collection is confirmed on delivery.
              </div>
            )}
          </Card>
        </div>

        {/* Summary Column */}
        <Card className="h-fit p-6">
          <h2 className="font-display text-xl font-semibold">Payable Summary</h2>

          <div className="mt-4 space-y-3 border-b border-border pb-4 text-sm">
            {buyNowItem ? (
              <div className="flex justify-between gap-2">
                <span>
                  {buyNowItem.name}
                  {buyNowItem.variantLabel ? ` (${buyNowItem.variantLabel})` : ""} × {buyNowItem.quantity}
                </span>
                <span className="font-semibold">
                  {formatBDT(buyNowItem.effectiveUnitPaisa * buyNowItem.quantity)}
                </span>
              </div>
            ) : (
              cart.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span className="text-ink/85">
                    {item.name} × {item.quantity}
                  </span>
                  <span className="font-medium">{formatBDT(item.lineTotalPaisa)}</span>
                </div>
              ))
            )}
          </div>

          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between text-muted">
              <span>Product Subtotal</span>
              <span>{formatBDT(pricing.subtotalPaisa)}</span>
            </div>
            {pricing.discountTotalPaisa > 0 && (
              <div className="flex justify-between text-terracotta">
                <span>Discount</span>
                <span>-{formatBDT(pricing.discountTotalPaisa)}</span>
              </div>
            )}
            <div className="flex justify-between text-muted">
              <span>
                Delivery ({activeZone ? `${activeZone.name} • ${activeZone.estimatedDays}` : "Select division"})
              </span>
              <span>{formatBDT(pricing.shippingChargePaisa)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-3 text-lg font-bold text-forest">
              <span>Total Payable</span>
              <span>{formatBDT(pricing.totalAmountPaisa)}</span>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            className="mt-6 w-full"
            disabled={submitting || (!buyNowItem && cart.items.length === 0)}
          >
            {submitting
              ? "Submitting Order..."
              : `Confirm Order (${formatBDT(pricing.totalAmountPaisa)})`}
          </Button>
        </Card>
      </form>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-muted">Loading checkout...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}
