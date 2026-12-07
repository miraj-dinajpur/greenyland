"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  ClipboardList,
  Package,
  Settings,
  ShieldCheck,
  Sprout,
} from "lucide-react";
import { toast } from "sonner";
import { formatBDT } from "@greennest/shared";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { AdminCatalogTab } from "@/components/admin/AdminCatalogTab";
import { AdminOrdersTab } from "@/components/admin/AdminOrdersTab";
import { AdminPaymentsTab } from "@/components/admin/AdminPaymentsTab";
import { AdminSettingsTab } from "@/components/admin/AdminSettingsTab";

interface DashboardSummary {
  totalOrders: number;
  totalProducts: number;
  totalCustomers: number;
  pendingOrdersCount: number;
  pendingVerificationCount: number;
  revenue: {
    grossVerifiedCollectionsPaisa: number;
    totalRefundsPaisa: number;
    netCollectedRevenuePaisa: number;
  };
  lowStockThreshold: number;
  lowStockProducts: Array<{
    id: string;
    name: string;
    sku: string;
    stock: number;
    reservedStock: number;
    hasVariants: boolean;
    variants: Array<{ id: string; label: string; stock: number; reservedStock: number }>;
  }>;
}

type AdminTab = "overview" | "payments" | "orders" | "catalog" | "settings";

export function AdminDashboardClient() {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    try {
      const data = await apiFetch<DashboardSummary>("/admin/dashboard");
      setSummary(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSummary();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSummary]);

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof ShieldCheck }> = [
    { id: "overview", label: "Overview", icon: ShieldCheck },
    { id: "payments", label: "Payment Verification", icon: Banknote },
    { id: "orders", label: "Orders & Returns", icon: Package },
    { id: "catalog", label: "Products & Categories", icon: Sprout },
    { id: "settings", label: "Inventory, Settings & Logs", icon: Settings },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">
            GreenNest Admin Dashboard
          </h1>
          <p className="text-sm text-muted">
            Verified revenue accounting, manual MFS verification, inventory ledger, and Bangladesh shipping controls.
          </p>
        </div>
        {summary && summary.pendingVerificationCount > 0 && (
          <Badge variant="warning" className="px-3 py-1 text-xs">
            {summary.pendingVerificationCount} Payment(s) Awaiting Verification
          </Badge>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-forest text-white"
                  : "border border-border bg-white text-ink hover:bg-sand"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && (
        <div className="space-y-6">
          {loading || !summary ? (
            <div className="py-12 text-center text-sm text-muted">Loading metrics...</div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-5">
                  <p className="text-xs font-medium text-muted">Net Collected Revenue</p>
                  <p className="mt-1 text-2xl font-bold text-forest">
                    {formatBDT(summary.revenue.netCollectedRevenuePaisa)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    Gross {formatBDT(summary.revenue.grossVerifiedCollectionsPaisa)} − Refunds{" "}
                    {formatBDT(summary.revenue.totalRefundsPaisa)}
                  </p>
                </Card>
                <Card className="p-5">
                  <p className="text-xs font-medium text-muted">Pending MFS Verifications</p>
                  <p className="mt-1 text-2xl font-bold text-terracotta">
                    {summary.pendingVerificationCount}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {summary.pendingOrdersCount} total pending orders
                  </p>
                </Card>
                <Card className="p-5">
                  <p className="text-xs font-medium text-muted">Total Orders</p>
                  <p className="mt-1 text-2xl font-bold text-ink">{summary.totalOrders}</p>
                  <p className="mt-1 text-[11px] text-muted">{summary.totalCustomers} registered customers</p>
                </Card>
                <Card className="p-5">
                  <p className="text-xs font-medium text-muted">Catalog Products</p>
                  <p className="mt-1 text-2xl font-bold text-ink">{summary.totalProducts}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Low stock alert ≤ {summary.lowStockThreshold} units
                  </p>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="p-6">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                    <AlertTriangle className="h-5 w-5 text-terracotta" />
                    Low-Stock Alerts (≤ {summary.lowStockThreshold})
                  </h2>
                  {summary.lowStockProducts.length === 0 ? (
                    <p className="mt-3 text-sm text-muted">All products are comfortably stocked.</p>
                  ) : (
                    <ul className="mt-4 space-y-2.5 text-sm">
                      {summary.lowStockProducts.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between rounded-xl border border-border bg-cream px-3.5 py-2.5"
                        >
                          <div>
                            <p className="font-medium text-ink">{p.name}</p>
                            <p className="text-xs text-muted">SKU: {p.sku}</p>
                          </div>
                          <Badge variant="warning">
                            {p.hasVariants
                              ? `${p.variants.map((v) => `${v.label}: ${v.stock}`).join(", ")}`
                              : `${p.stock} on hand (${p.reservedStock} reserved)`}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card className="p-6">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                    <ClipboardList className="h-5 w-5 text-forest" />
                    Revenue Accounting Breakdown
                  </h2>
                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between border-b border-border pb-2">
                      <span className="text-muted">Gross Verified Collections</span>
                      <span className="font-semibold">
                        {formatBDT(summary.revenue.grossVerifiedCollectionsPaisa)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-border pb-2">
                      <span className="text-muted">Total Refunds</span>
                      <span className="font-semibold text-red-700">
                        -{formatBDT(summary.revenue.totalRefundsPaisa)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 text-base font-bold text-forest">
                      <span>Net Collected Revenue</span>
                      <span>{formatBDT(summary.revenue.netCollectedRevenuePaisa)}</span>
                    </div>
                    <p className="pt-2 text-xs text-muted">
                      Pending, Pending Verification, Rejected, and Failed payments are excluded from revenue totals.
                    </p>
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "payments" && <AdminPaymentsTab onUpdated={loadSummary} />}
      {activeTab === "orders" && <AdminOrdersTab onUpdated={loadSummary} />}
      {activeTab === "catalog" && <AdminCatalogTab />}
      {activeTab === "settings" && <AdminSettingsTab />}
    </div>
  );
}
