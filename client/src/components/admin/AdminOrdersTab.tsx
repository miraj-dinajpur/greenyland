"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { formatBDT, formatDhakaDateTime } from "@greennest/shared";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";

interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  totalAmountPaisa: number;
  stockCommittedAt: string | null;
  placedAt: string;
  shippingName: string;
  shippingPhone: string;
  division: string;
  user: { name: string; email: string };
  items: Array<{
    id: string;
    productName: string;
    quantity: number;
  }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
  }>;
  returns: Array<{
    id: string;
    reason: string;
    items: Array<{
      id: string;
      orderItemId: string;
      quantityReturned: number;
      condition: "SALABLE" | "DAMAGED";
      restockedAt: string | null;
    }>;
  }>;
}

export function AdminOrdersTab({ onUpdated }: { onUpdated: () => Promise<void> }) {
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [cancelTarget, setCancelTarget] = useState<AdminOrderRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [restockPhysical, setRestockPhysical] = useState(false);

  const [returnTarget, setReturnTarget] = useState<AdminOrderRow | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnCondition, setReturnCondition] = useState<"SALABLE" | "DAMAGED">("SALABLE");

  const loadOrders = useCallback(async () => {
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const data = await apiFetch<AdminOrderRow[]>(`/admin/orders${q}`);
      setOrders(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  async function handleStatusUpdate(orderId: string, status: string) {
    try {
      await apiFetch(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success(`Order updated to ${status}.`);
      await loadOrders();
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Status update failed.");
    }
  }

  async function handleAdminCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await apiFetch(`/admin/orders/${cancelTarget.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          cancellationReason: cancelReason,
          restockPhysicalItems: restockPhysical,
        }),
      });
      toast.success("Order cancelled safely.");
      setCancelTarget(null);
      setCancelReason("");
      setRestockPhysical(false);
      await loadOrders();
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancellation failed.");
    }
  }

  async function handleCreateReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTarget || returnTarget.items.length === 0) return;
    try {
      await apiFetch(`/admin/orders/${returnTarget.id}/returns`, {
        method: "POST",
        body: JSON.stringify({
          reason: returnReason,
          items: returnTarget.items.map((item) => ({
            orderItemId: item.id,
            quantityReturned: item.quantity,
            condition: returnCondition,
          })),
        }),
      });
      toast.success("Return recorded for physical inspection/restocking.");
      setReturnTarget(null);
      setReturnReason("");
      await loadOrders();
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Return creation failed.");
    }
  }

  async function handleRestockReturnItem(returnId: string, returnItemId: string) {
    try {
      await apiFetch(`/admin/returns/${returnId}/items/${returnItemId}/restock`, {
        method: "POST",
      });
      toast.success("Return item processed in inventory ledger.");
      await loadOrders();
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Restock failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">Order Fulfillment &amp; Returns</h2>
        <div className="flex gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search GN-... or phone..."
            className="w-64"
          />
          <Button variant="secondary" onClick={loadOrders}>
            Search
          </Button>
        </div>
      </div>

      {cancelTarget && (
        <Card className="border-red-200 bg-red-50/70 p-5">
          <h3 className="font-display text-lg font-semibold text-red-900">
            Cancel Order {cancelTarget.orderNumber}
          </h3>
          <form onSubmit={handleAdminCancel} className="mt-3 space-y-3">
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Cancellation reason..."
              required
            />
            {cancelTarget.stockCommittedAt && (
              <label className="flex items-center gap-2 text-xs font-medium text-red-900">
                <input
                  type="checkbox"
                  checked={restockPhysical}
                  onChange={(e) => setRestockPhysical(e.target.checked)}
                  className="h-4 w-4"
                />
                I confirm the committed physical items are undamaged, available on shelf, and salable for restocking.
              </label>
            )}
            <div className="flex gap-2">
              <Button type="submit" variant="danger" size="sm">
                Confirm Cancellation
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCancelTarget(null)}
              >
                Close
              </Button>
            </div>
          </form>
        </Card>
      )}

      {returnTarget && (
        <Card className="border-amber-200 bg-amber-50/50 p-5">
          <h3 className="font-display text-lg font-semibold">
            Record Return for {returnTarget.orderNumber}
          </h3>
          <form onSubmit={handleCreateReturn} className="mt-3 grid gap-3 sm:grid-cols-3">
            <Input
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Return reason (e.g., Customer refused delivery)"
              required
            />
            <Select
              value={returnCondition}
              onChange={(e) => setReturnCondition(e.target.value as "SALABLE" | "DAMAGED")}
            >
              <option value="SALABLE">Inspected: Salable (Eligible for restock)</option>
              <option value="DAMAGED">Inspected: Damaged (Do not restock)</option>
            </Select>
            <div className="flex gap-2">
              <Button type="submit" size="sm">Create Return</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setReturnTarget(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <div className="py-10 text-center text-sm text-muted">Loading orders...</div>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => {
            const nextStatus =
              o.status === "PENDING" && o.payments.some((p) => p.method === "COD")
                ? "CONFIRMED"
                : o.status === "CONFIRMED"
                  ? "PROCESSING"
                  : o.status === "PROCESSING"
                    ? "SHIPPED"
                    : o.status === "SHIPPED"
                      ? "DELIVERED"
                      : null;

            return (
              <Card key={o.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{o.orderNumber}</span>
                      <Badge variant="sage">{o.status}</Badge>
                      {o.payments[0] && (
                        <Badge variant="default">
                          {o.payments[0].method} ({o.payments[0].status})
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {o.shippingName} ({o.shippingPhone}) • {o.division} •{" "}
                      {formatDhakaDateTime(o.placedAt)}
                    </p>
                    <p className="text-xs font-medium text-forest">
                      Total: {formatBDT(o.totalAmountPaisa)} • {o.items.length} item(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {nextStatus && (
                      <Button size="sm" onClick={() => handleStatusUpdate(o.id, nextStatus)}>
                        Mark {nextStatus}
                      </Button>
                    )}
                    {(o.status === "PENDING" ||
                      o.status === "CONFIRMED" ||
                      o.status === "PROCESSING") && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setCancelTarget(o)}
                      >
                        Cancel
                      </Button>
                    )}
                    {(o.status === "SHIPPED" || o.status === "DELIVERED") && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReturnTarget(o)}
                      >
                        Record Return
                      </Button>
                    )}
                  </div>
                </div>

                {o.returns.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-border pt-3">
                    {o.returns.map((ret) => (
                      <div key={ret.id} className="rounded-xl bg-cream p-3 text-xs">
                        <p className="font-semibold">Return: {ret.reason}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {ret.items.map((ri) => (
                            <div key={ri.id} className="flex items-center gap-2 rounded-lg border border-border bg-white px-2.5 py-1.5">
                              <span>
                                Qty {ri.quantityReturned} ({ri.condition})
                              </span>
                              {ri.restockedAt ? (
                                <Badge variant="sage">Processed</Badge>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handleRestockReturnItem(ret.id, ri.id)}
                                >
                                  Process Restock
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
