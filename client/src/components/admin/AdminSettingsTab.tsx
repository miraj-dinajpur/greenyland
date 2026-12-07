"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  formatDhakaDateTime,
  paisaToTaka,
  takaToPaisa,
} from "@greennest/shared";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";

interface StoreSettingsData {
  brandName: string;
  supportEmail: string;
  supportPhone: string;
  businessAddress: string;
  bkashNumber: string;
  bkashInstructions: string;
  nagadNumber: string;
  nagadInstructions: string;
  isBkashEnabled: boolean;
  isNagadEnabled: boolean;
  isCodEnabled: boolean;
  lowStockThreshold: number;
}

interface ShippingZoneRow {
  id: string;
  name: string;
  divisions: string[];
  chargePaisa: number;
  estimatedDays: string;
  isActive: boolean;
}

interface MovementRow {
  id: string;
  onHandDelta: number;
  reservedDelta: number;
  reason: string;
  note: string | null;
  createdAt: string;
  product: { name: string; sku: string };
}

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  actor: { name: string; email: string } | null;
}

export function AdminSettingsTab() {
  const [settings, setSettings] = useState<StoreSettingsData | null>(null);
  const [zones, setZones] = useState<ShippingZoneRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);

  const [adjustProductId, setAdjustProductId] = useState("");
  const [adjustDelta, setAdjustDelta] = useState("5");
  const [adjustReason, setAdjustReason] = useState<"RESTOCK" | "MANUAL_ADJUSTMENT">("RESTOCK");
  const [adjustNote, setAdjustNote] = useState("");

  const [zoneCharges, setZoneCharges] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    try {
      const [s, z, m, a, p] = await Promise.all([
        apiFetch<StoreSettingsData>("/admin/settings"),
        apiFetch<ShippingZoneRow[]>("/admin/shipping-zones"),
        apiFetch<MovementRow[]>("/admin/inventory/movements"),
        apiFetch<AuditLogRow[]>("/admin/audit-logs"),
        apiFetch<Array<{ id: string; name: string }>>("/admin/products"),
      ]);
      setSettings(s);
      setZones(z);
      setMovements(m);
      setAuditLogs(a);
      setProducts(p);
      if (p[0] && !adjustProductId) setAdjustProductId(p[0].id);

      const map: Record<string, string> = {};
      for (const zone of z) {
        map[zone.id] = String(paisaToTaka(zone.chargePaisa));
      }
      setZoneCharges(map);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load admin settings.");
    }
  }, [adjustProductId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiFetch("/admin/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      toast.success("Store and payment settings saved.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save settings.");
    }
  }

  async function handleUpdateZoneCharge(zoneId: string) {
    const taka = Number(zoneCharges[zoneId]);
    if (!Number.isFinite(taka) || taka < 0) {
      toast.error("Enter a valid non-negative delivery charge.");
      return;
    }
    try {
      await apiFetch(`/admin/shipping-zones/${zoneId}`, {
        method: "PATCH",
        body: JSON.stringify({ chargePaisa: takaToPaisa(taka) }),
      });
      toast.success("Delivery rate updated.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update shipping zone.");
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/admin/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          productId: adjustProductId,
          onHandDelta: Number(adjustDelta),
          reason: adjustReason,
          note: adjustNote,
        }),
      });
      toast.success("Inventory updated and movement logged.");
      setAdjustNote("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stock adjustment failed.");
    }
  }

  if (!settings) {
    return <div className="py-10 text-center text-sm text-muted">Loading settings...</div>;
  }

  return (
    <div className="space-y-8">
      {/* Store & MFS Payment Config */}
      <Card className="p-6">
        <h2 className="font-display text-xl font-semibold">
          Business &amp; Payment Configuration
        </h2>
        <form onSubmit={handleSaveSettings} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Brand Name</label>
            <Input
              value={settings.brandName}
              onChange={(e) => setSettings({ ...settings, brandName: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Support Email</label>
            <Input
              value={settings.supportEmail}
              onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Support Phone</label>
            <Input
              value={settings.supportPhone}
              onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Low Stock Threshold</label>
            <Input
              type="number"
              value={settings.lowStockThreshold}
              onChange={(e) =>
                setSettings({ ...settings, lowStockThreshold: Number(e.target.value) || 0 })
              }
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Business Address</label>
            <Input
              value={settings.businessAddress}
              onChange={(e) => setSettings({ ...settings, businessAddress: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">bKash Receiving Number</label>
            <Input
              value={settings.bkashNumber}
              onChange={(e) => setSettings({ ...settings, bkashNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Nagad Receiving Number</label>
            <Input
              value={settings.nagadNumber}
              onChange={(e) => setSettings({ ...settings, nagadNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">bKash Instructions</label>
            <Textarea
              value={settings.bkashInstructions}
              onChange={(e) => setSettings({ ...settings, bkashInstructions: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Nagad Instructions</label>
            <Textarea
              value={settings.nagadInstructions}
              onChange={(e) => setSettings({ ...settings, nagadInstructions: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-6 sm:col-span-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.isBkashEnabled}
                onChange={(e) => setSettings({ ...settings, isBkashEnabled: e.target.checked })}
              />
              Enable bKash
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.isNagadEnabled}
                onChange={(e) => setSettings({ ...settings, isNagadEnabled: e.target.checked })}
              />
              Enable Nagad
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.isCodEnabled}
                onChange={(e) => setSettings({ ...settings, isCodEnabled: e.target.checked })}
              />
              Enable Cash on Delivery
            </label>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit">Save Settings</Button>
          </div>
        </form>
      </Card>

      {/* Shipping Zones & Inventory Adjustment */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-display text-lg font-semibold">Shipping Zones (BDT ৳)</h2>
          <div className="mt-4 space-y-3">
            {zones.map((z) => (
              <div key={z.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                <div>
                  <p className="font-semibold text-ink">{z.name}</p>
                  <p className="text-muted">
                    {z.divisions.join(", ")} • {z.estimatedDays}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    className="w-24 h-8"
                    value={zoneCharges[z.id] ?? ""}
                    onChange={(e) => setZoneCharges({ ...zoneCharges, [z.id]: e.target.value })}
                  />
                  <Button size="sm" variant="secondary" onClick={() => handleUpdateZoneCharge(z.id)}>
                    Update ৳
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-lg font-semibold">Adjust Product Stock</h2>
          <form onSubmit={handleAdjustStock} className="mt-4 space-y-3">
            <Select value={adjustProductId} onChange={(e) => setAdjustProductId(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                placeholder="Delta (e.g. +10 or -2)"
                required
              />
              <Select
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value as "RESTOCK" | "MANUAL_ADJUSTMENT")}
              >
                <option value="RESTOCK">RESTOCK</option>
                <option value="MANUAL_ADJUSTMENT">MANUAL_ADJUSTMENT</option>
              </Select>
            </div>
            <Input
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="Reason note (required)"
              required
            />
            <Button type="submit" size="sm">Apply Stock Change</Button>
          </form>
        </Card>
      </div>

      {/* Stock Movement Ledger & Audit Logs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-3 font-display text-lg font-semibold">Recent Stock Movements</h2>
          <ul className="space-y-2 text-xs">
            {movements.slice(0, 15).map((m) => (
              <li key={m.id} className="flex items-center justify-between rounded-lg border border-border bg-cream px-3 py-2">
                <div>
                  <p className="font-semibold text-ink">{m.product.name}</p>
                  <p className="text-muted">
                    {m.reason} • {formatDhakaDateTime(m.createdAt)}
                  </p>
                </div>
                <span className="font-mono font-semibold text-forest">
                  onHand {m.onHandDelta >= 0 ? `+${m.onHandDelta}` : m.onHandDelta} / rsv{" "}
                  {m.reservedDelta >= 0 ? `+${m.reservedDelta}` : m.reservedDelta}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-6">
          <h2 className="mb-3 font-display text-lg font-semibold">Audit Log</h2>
          <ul className="space-y-2 text-xs">
            {auditLogs.slice(0, 15).map((log) => (
              <li key={log.id} className="flex items-center justify-between rounded-lg border border-border bg-cream px-3 py-2">
                <div>
                  <Badge variant="default">{log.action}</Badge>
                  <p className="mt-1 text-muted">
                    {log.entityType} ({log.entityId.slice(0, 8)}…) • {log.actor?.email ?? "SYSTEM"}
                  </p>
                </div>
                <span className="text-muted">{formatDhakaDateTime(log.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
