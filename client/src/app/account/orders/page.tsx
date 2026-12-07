"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Package } from "lucide-react";
import { toast } from "sonner";
import { formatBDT, formatDhakaDateTime } from "@greennest/shared";
import { useSession } from "@/lib/auth-client";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  totalAmountPaisa: number;
  placedAt: string;
  items: Array<{ id: string; productName: string; quantity: number }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
    normalizedTransactionId: string | null;
  }>;
}

export default function CustomerOrdersPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push("/login?redirect=/account/orders");
      return;
    }
    if (!session?.user) return;

    async function load() {
      setLoading(true);
      try {
        const data = await apiFetch<CustomerOrderSummary[]>("/orders");
        setOrders(data);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load orders.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [isPending, session, router]);

  if (isPending || loading) {
    return <div className="py-20 text-center text-sm text-muted">Loading your orders...</div>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">
            My Orders &amp; Tracking
          </h1>
          <p className="mt-1 text-sm text-muted">
            Track order status, download PDF invoices, and view payment verification updates.
          </p>
        </div>
        <Link href="/shop">
          <Button variant="outline">Continue Shopping</Button>
        </Link>
      </div>

      {orders.length === 0 ? (
        <Card className="flex flex-col items-center p-14 text-center">
          <Package className="h-12 w-12 text-forest/50" />
          <h2 className="mt-4 font-display text-xl font-semibold">No orders yet</h2>
          <p className="mt-1 text-sm text-muted">
            Once you place an order, you can track its progress and download invoices here.
          </p>
          <Link href="/shop" className="mt-6">
            <Button>Explore Plants</Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const latestPayment = order.payments[0];
            return (
              <Card key={order.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-semibold text-ink">
                        {order.orderNumber}
                      </span>
                      <Badge variant="sage">{order.status}</Badge>
                      {latestPayment && (
                        <Badge
                          variant={
                            latestPayment.status === "VERIFIED"
                              ? "sage"
                              : latestPayment.status === "REJECTED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {latestPayment.method}: {latestPayment.status}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Placed {formatDhakaDateTime(order.placedAt)} • {order.items.length} line item(s)
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-lg font-bold text-forest">
                      {formatBDT(order.totalAmountPaisa)}
                    </span>
                    <Link href={`/account/orders/${order.id}`}>
                      <Button variant="secondary" size="sm">
                        Details
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
