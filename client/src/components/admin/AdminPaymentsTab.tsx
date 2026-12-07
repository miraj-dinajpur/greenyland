"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle, DollarSign, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatBDT, formatDhakaDateTime, paisaToTaka, takaToPaisa } from "@greennest/shared";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";

interface AdminPaymentRow {
  id: string;
  orderId: string;
  method: "BKASH" | "NAGAD" | "COD";
  status: string;
  senderPhone: string | null;
  normalizedTransactionId: string | null;
  submittedAmountPaisa: number;
  expectedAmountPaisa: number;
  receivedAmountPaisa: number | null;
  refundedAmountPaisa: number;
  verificationNote: string | null;
  submittedAt: string;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    totalAmountPaisa: number;
    reservationExpiresAt: string | null;
    shippingName: string;
    user: { name: string; email: string };
  };
}

export function AdminPaymentsTab({ onUpdated }: { onUpdated: () => Promise<void> }) {
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<AdminPaymentRow | null>(null);
  const [actionMode, setActionMode] = useState<
    "verify" | "reject" | "collect_cod" | "refund" | null
  >(null);

  const [confirmMethod, setConfirmMethod] = useState<"BKASH" | "NAGAD">("BKASH");
  const [confirmTrxId, setConfirmTrxId] = useState("");
  const [confirmPhone, setConfirmPhone] = useState("");
  const [confirmTaka, setConfirmTaka] = useState("");
  const [note, setNote] = useState("");

  const loadPayments = useCallback(async () => {
    try {
      const q = statusFilter !== "ALL" ? `?status=${statusFilter}` : "";
      const data = await apiFetch<AdminPaymentRow[]>(`/admin/payments${q}`);
      setPayments(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load payments.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPayments();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPayments]);

  function openAction(
    row: AdminPaymentRow,
    mode: "verify" | "reject" | "collect_cod" | "refund",
  ) {
    setSelected(row);
    setActionMode(mode);
    setConfirmMethod(row.method === "NAGAD" ? "NAGAD" : "BKASH");
    setConfirmTrxId(row.normalizedTransactionId ?? "");
    setConfirmPhone(row.senderPhone ?? "");
    setConfirmTaka(String(paisaToTaka(row.expectedAmountPaisa)));
    setNote("");
  }

  async function handleSubmitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !actionMode) return;

    try {
      if (actionMode === "verify") {
        await apiFetch(
          `/admin/orders/${selected.orderId}/payments/${selected.id}/verify`,
          {
            method: "POST",
            body: JSON.stringify({
              method: confirmMethod,
              transactionId: confirmTrxId,
              verifiedSenderPhone: confirmPhone,
              receivedAmountPaisa: takaToPaisa(Number(confirmTaka)),
              verificationNote: note.trim() || undefined,
            }),
          },
        );
        toast.success("Payment verified and order confirmed atomically.");
      } else if (actionMode === "reject") {
        await apiFetch(
          `/admin/orders/${selected.orderId}/payments/${selected.id}/reject`,
          {
            method: "POST",
            body: JSON.stringify({ verificationNote: note }),
          },
        );
        toast.success("Payment marked REJECTED.");
      } else if (actionMode === "collect_cod") {
        await apiFetch(
          `/admin/orders/${selected.orderId}/payments/${selected.id}/collect-cod`,
          {
            method: "POST",
            body: JSON.stringify({
              receivedAmountPaisa: takaToPaisa(Number(confirmTaka)),
              verificationNote: note.trim() || undefined,
            }),
          },
        );
        toast.success("COD cash collection confirmed.");
      } else if (actionMode === "refund") {
        await apiFetch(
          `/admin/orders/${selected.orderId}/payments/${selected.id}/refund`,
          {
            method: "POST",
            body: JSON.stringify({
              refundedAmountPaisa: takaToPaisa(Number(confirmTaka)),
              refundNote: note,
            }),
          },
        );
        toast.success("Refund recorded.");
      }

      setSelected(null);
      setActionMode(null);
      await loadPayments();
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">
          Manual bKash, Nagad &amp; COD Payment Queue
        </h2>
        <div className="w-56">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Payment Statuses</option>
            <option value="PENDING_VERIFICATION">Pending Verification (MFS)</option>
            <option value="PENDING">Pending Collection (COD)</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
            <option value="REFUNDED">Refunded</option>
          </Select>
        </div>
      </div>

      {selected && actionMode && (
        <Card className="border-forest/40 bg-sage-soft/40 p-5">
          <h3 className="font-display text-lg font-semibold">
            {actionMode === "verify" && `Verify MFS & Confirm ${selected.order.orderNumber}`}
            {actionMode === "reject" && `Reject MFS Submission (${selected.order.orderNumber})`}
            {actionMode === "collect_cod" && `Confirm COD Cash Collection (${selected.order.orderNumber})`}
            {actionMode === "refund" && `Record Refund (${selected.order.orderNumber})`}
          </h3>
          <form onSubmit={handleSubmitAction} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {actionMode === "verify" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium">Confirmed Method</label>
                  <Select
                    value={confirmMethod}
                    onChange={(e) => setConfirmMethod(e.target.value as "BKASH" | "NAGAD")}
                  >
                    <option value="BKASH">bKash</option>
                    <option value="NAGAD">Nagad</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Confirmed TrxID</label>
                  <Input
                    value={confirmTrxId}
                    onChange={(e) => setConfirmTrxId(e.target.value.toUpperCase())}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Verified Sender Phone</label>
                  <Input
                    value={confirmPhone}
                    onChange={(e) => setConfirmPhone(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {(actionMode === "verify" ||
              actionMode === "collect_cod" ||
              actionMode === "refund") && (
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {actionMode === "refund" ? "Refund Amount (৳)" : "Actual Received Amount (৳)"}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={confirmTaka}
                  onChange={(e) => setConfirmTaka(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">
                {actionMode === "reject" || actionMode === "refund"
                  ? "Reason / Note (Required)"
                  : "Internal Verification Note (Optional)"}
              </label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                required={actionMode === "reject" || actionMode === "refund"}
                placeholder="Statement match or rejection details..."
              />
            </div>

            <div className="flex items-end gap-2 sm:col-span-2">
              <Button type="submit">Confirm Action</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelected(null);
                  setActionMode(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <div className="py-10 text-center text-sm text-muted">Loading payments...</div>
      ) : (
        <div className="space-y-3">
          {payments.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{p.order.orderNumber}</span>
                    <Badge variant="default">{p.method}</Badge>
                    <Badge
                      variant={
                        p.status === "VERIFIED"
                          ? "sage"
                          : p.status === "REJECTED" || p.status === "REFUNDED"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {p.status}
                    </Badge>
                    <span className="text-xs text-muted">Order: {p.order.status}</span>
                  </div>
                  <p className="text-xs text-muted">
                    Customer: {p.order.user.name} ({p.order.user.email}) • Submitted{" "}
                    {formatDhakaDateTime(p.submittedAt)}
                  </p>
                  <p className="text-xs font-medium text-ink">
                    Expected: {formatBDT(p.expectedAmountPaisa)} • Submitted:{" "}
                    {formatBDT(p.submittedAmountPaisa)}
                    {p.senderPhone && ` • Sender: ${p.senderPhone}`}
                    {p.normalizedTransactionId && ` • TrxID: ${p.normalizedTransactionId}`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {p.status === "PENDING_VERIFICATION" && (
                    <>
                      <Button size="sm" onClick={() => openAction(p, "verify")}>
                        <CheckCircle className="h-3.5 w-3.5" />
                        Verify &amp; Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => openAction(p, "reject")}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </>
                  )}
                  {p.method === "COD" &&
                    p.status === "PENDING" &&
                    p.order.status !== "PENDING" &&
                    p.order.status !== "CANCELLED" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openAction(p, "collect_cod")}
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Confirm Cash Collected
                      </Button>
                    )}
                  {p.status === "VERIFIED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openAction(p, "refund")}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Record Refund
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
