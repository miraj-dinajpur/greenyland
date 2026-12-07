"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatBDT, formatDhakaDateTime, paisaToTaka, takaToPaisa } from "@greennest/shared";
import { authClient, useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";

interface OrderDetailView {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  status: string;
  placedAt: string;
  reservationExpiresAt: string | null;
  shippingName: string;
  shippingPhone: string;
  streetAddress: string;
  area: string;
  upazila: string;
  district: string;
  division: string;
  postalCode: string | null;
  subtotalPaisa: number;
  discountTotalPaisa: number;
  shippingChargePaisa: number;
  totalAmountPaisa: number;
  items: Array<{
    id: string;
    productId: string | null;
    productName: string;
    sku: string;
    variantLabel: string | null;
    quantity: number;
    unitPricePaisa: number;
    lineTotalPaisa: number;
  }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
    senderPhone: string | null;
    normalizedTransactionId: string | null;
    submittedAmountPaisa: number;
    expectedAmountPaisa: number;
    verificationNote: string | null;
    createdAt: string;
  }>;
}

const TRACKING_STEPS = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

export default function CustomerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const [order, setOrder] = useState<OrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  // Resubmission state after REJECTED payment
  const [resubmitMethod, setResubmitMethod] = useState<"BKASH" | "NAGAD">("BKASH");
  const [resubmitPhone, setResubmitPhone] = useState("");
  const [resubmitTrxId, setResubmitTrxId] = useState("");
  const [resubmitTaka, setResubmitTaka] = useState("");

  const loadOrder = useCallback(async () => {
    if (!params.id) return;
    try {
      const data = await apiFetch<OrderDetailView>(`/orders/${params.id}`);
      setOrder(data);
      setResubmitTaka(String(paisaToTaka(data.totalAmountPaisa)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Order could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push(`/login?redirect=/account/orders/${params.id}`);
      return;
    }
    if (session?.user) {
      const timer = setTimeout(() => {
        void loadOrder();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isPending, session, router, params.id, loadOrder]);

  async function handleDownloadInvoice() {
    if (!order) return;
    try {
      const { data } = await authClient.token();
      const res = await fetch(`/api/v1/orders/${order.id}/invoice`, {
        headers: data?.token ? { Authorization: `Bearer ${data.token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to download invoice.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${order.invoiceNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invoice download failed.");
    }
  }

  async function handleCancelOrder() {
    if (!order) return;
    try {
      await apiFetch(`/orders/${order.id}/cancel`, { method: "POST" });
      toast.success("Order cancelled and reserved stock released.");
      setConfirmCancelOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancellation failed.");
    }
  }

  async function handleResubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    try {
      await apiFetch(`/orders/${order.id}/payments/resubmit`, {
        method: "POST",
        body: JSON.stringify({
          method: resubmitMethod,
          senderPhone: resubmitPhone,
          transactionId: resubmitTrxId,
          submittedAmountPaisa: takaToPaisa(Number(resubmitTaka)),
        }),
      });
      toast.success("Corrected payment details submitted for verification.");
      setResubmitPhone("");
      setResubmitTrxId("");
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Resubmission failed.");
    }
  }

  if (isPending || loading || !order) {
    return <div className="py-20 text-center text-sm text-muted">Loading order details...</div>;
  }

  const activeIdx = TRACKING_STEPS.indexOf(order.status);
  const hasActivePayment = order.payments.some((p) =>
    ["PENDING", "PENDING_VERIFICATION", "VERIFIED"].includes(p.status),
  );
  const canResubmit = order.status === "PENDING" && !hasActivePayment;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-3xl font-semibold text-ink">
              {order.orderNumber}
            </h1>
            <Badge variant={order.status === "CANCELLED" ? "danger" : "sage"}>
              {order.status}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted">
            Invoice: {order.invoiceNumber} • Placed {formatDhakaDateTime(order.placedAt)}
          </p>
        </div>

        <div className="flex gap-2.5">
          <Button variant="outline" size="sm" onClick={handleDownloadInvoice}>
            <Download className="h-4 w-4" />
            Download PDF Invoice
          </Button>
          {order.status === "PENDING" && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setConfirmCancelOpen(true)}
            >
              Cancel Order
            </Button>
          )}
        </div>
      </div>

      {/* Inline Confirmation Dialog */}
      {confirmCancelOpen && (
        <Card className="border-red-200 bg-red-50/70 p-4">
          <p className="text-sm font-medium text-red-900">
            Are you sure you want to cancel pending order {order.orderNumber}? Reserved items will be released immediately.
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="danger" size="sm" onClick={handleCancelOrder}>
              Yes, Cancel Order
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmCancelOpen(false)}>
              Keep Order
            </Button>
          </div>
        </Card>
      )}

      {/* Order Tracking Progress */}
      {order.status !== "CANCELLED" && order.status !== "RETURNED" && (
        <Card className="p-6">
          <h2 className="mb-4 font-display text-lg font-semibold">Order Progress</h2>
          <div className="grid grid-cols-5 gap-2">
            {TRACKING_STEPS.map((step, idx) => {
              const reached = activeIdx >= idx;
              return (
                <div key={step} className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold ${
                      reached
                        ? "border-forest bg-forest text-white"
                        : "border-border bg-cream text-muted"
                    }`}
                  >
                    {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                  </div>
                  <span className="mt-1.5 text-[11px] font-medium text-ink">{step}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-display text-lg font-semibold">Delivery Address</h2>
          <p className="mt-2 text-sm font-medium">{order.shippingName}</p>
          <p className="text-sm text-muted">{order.shippingPhone}</p>
          <p className="mt-2 text-sm text-ink/85">
            {order.streetAddress}, {order.area}, {order.upazila}, {order.district}, {order.division}
            {order.postalCode ? ` - ${order.postalCode}` : ""}
          </p>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-lg font-semibold">Payment Attempt History</h2>
          <ul className="mt-3 space-y-3">
            {order.payments.map((p) => (
              <li key={p.id} className="rounded-xl border border-border bg-cream p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">{p.method}</span>
                  <Badge
                    variant={
                      p.status === "VERIFIED"
                        ? "sage"
                        : p.status === "REJECTED"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {p.status}
                  </Badge>
                </div>
                {p.senderPhone && <p className="mt-1 text-muted">Sender: {p.senderPhone}</p>}
                {p.normalizedTransactionId && (
                  <p className="text-muted">TrxID: {p.normalizedTransactionId}</p>
                )}
                {p.verificationNote && (
                  <p className="mt-1.5 flex items-center gap-1 text-red-700">
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    {p.verificationNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Resubmit Rejected MFS Payment */}
      {canResubmit && (
        <Card className="border-amber-200 bg-amber-50/50 p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <RefreshCw className="h-4 w-4 text-terracotta" />
            Submit Corrected Payment Attempt
          </h2>
          <p className="mt-1 text-xs text-muted">
            Your previous TrxID cannot be reused. Please enter a new, valid bKash or Nagad Transaction ID.
          </p>
          <form onSubmit={handleResubmitPayment} className="mt-4 grid gap-3 sm:grid-cols-4">
            <Select
              value={resubmitMethod}
              onChange={(e) => setResubmitMethod(e.target.value as "BKASH" | "NAGAD")}
            >
              <option value="BKASH">bKash</option>
              <option value="NAGAD">Nagad</option>
            </Select>
            <Input
              value={resubmitPhone}
              onChange={(e) => setResubmitPhone(e.target.value)}
              placeholder="Sender 017..."
              required
            />
            <Input
              value={resubmitTrxId}
              onChange={(e) => setResubmitTrxId(e.target.value.toUpperCase())}
              placeholder="New TrxID"
              required
            />
            <Button type="submit">Submit Payment</Button>
          </form>
        </Card>
      )}

      {/* Items */}
      <Card className="p-6">
        <h2 className="mb-4 font-display text-lg font-semibold">Order Items</h2>
        <div className="space-y-3">
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between border-b border-border pb-3 text-sm last:border-0 last:pb-0">
              <div>
                <p className="font-medium text-ink">
                  {item.productName}
                  {item.variantLabel ? ` (${item.variantLabel})` : ""}
                </p>
                <p className="text-xs text-muted">
                  SKU: {item.sku} • Qty: {item.quantity} × {formatBDT(item.unitPricePaisa)}
                </p>
              </div>
              <span className="font-semibold text-forest">{formatBDT(item.lineTotalPaisa)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted">
            <span>Subtotal</span>
            <span>{formatBDT(order.subtotalPaisa)}</span>
          </div>
          {order.discountTotalPaisa > 0 && (
            <div className="flex justify-between text-terracotta">
              <span>Discounts</span>
              <span>-{formatBDT(order.discountTotalPaisa)}</span>
            </div>
          )}
          <div className="flex justify-between text-muted">
            <span>Delivery Charge</span>
            <span>{formatBDT(order.shippingChargePaisa)}</span>
          </div>
          <div className="flex justify-between pt-2 text-base font-bold text-forest">
            <span>Total</span>
            <span>{formatBDT(order.totalAmountPaisa)}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
