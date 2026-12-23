"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Label, Modal, Select, TextInput } from "flowbite-react";
import { IconEdit } from "@tabler/icons-react";
import SnookerReceiptEditor, { type EditableReceipt } from "@/components/transactions/SnookerReceiptEditor";
import { calculateAdjustedBill } from "@/lib/deferred-billing";

type SessionData = {
  id: number;
  tableId: number;
  tableName: string | null;
  customerName: string;
  customerPhone: string | null;
  customerId: number | null;
  payerName: string | null;
  payerPhone: string | null;
  startTime: string;
  endTime: string | null;
  actualDuration: number | null;
  plannedDuration: number;
  totalCost: string | null;
  pricingPackageId: string | null;
};

type TransactionData = {
  id: number;
  totalAmount: string;
  discountAmount: string;
  roundOffAmount?: string;
  manualOverrideAmount?: string | null;
  adjustmentReason?: string | null;
  amountReceived?: number;
  outstandingAmount?: number;
  customerName: string | null;
  customerPhone: string | null;
  customerId?: number | null;
  status: string;
  tableSessions: SessionData[];
  fnbOrders: unknown[];
  receipts?: EditableReceipt[];
};

type TableOption = { id: number; name: string };
type PackageOption = {
  id: string;
  name: string;
  category: string;
  hourlyRate: string | null;
  perMinuteRate: string | null;
  minimumBillableMinutes?: number | null;
};
type CustomerOption = { id: number; name: string; phone: string | null };
type TaxSettings = {
  enabled: boolean;
  percentage: number;
  name: string;
  applyToTables: boolean;
};

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function calculatePreview(start: string, end: string, pricing: PackageOption | undefined, tax: TaxSettings, adjustments: { discountAmount: string; roundOffAmount: string; manualOverrideAmount: string; adjustmentReason: string }) {
  if (!start || !end || !pricing) return null;
  const elapsed = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(elapsed) || elapsed <= 0) return null;
  const durationMinutes = Math.max(1, Math.ceil(elapsed / 60000));
  const rateType = pricing.category === "per_minute" ? "per_minute" : "hourly";
  const rate = Number(rateType === "per_minute" ? pricing.perMinuteRate : pricing.hourlyRate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const billableMinutes = rateType === "per_minute" ? Math.max(durationMinutes, Number(pricing.minimumBillableMinutes || 0)) : durationMinutes;
  const units = rateType === "per_minute" ? billableMinutes : Math.ceil(durationMinutes / 60);
  const tableAmount = units * rate;
  const taxAmount = tax.enabled && tax.applyToTables ? tableAmount * (tax.percentage / 100) : 0;
  try {
    const adjusted = calculateAdjustedBill(tableAmount + taxAmount, adjustments);
    return { durationMinutes, billableMinutes, tableAmount, taxAmount, ...adjusted };
  } catch {
    return { durationMinutes, billableMinutes, tableAmount, taxAmount, calculatedAmount: tableAmount + taxAmount, discountAmount: Number(adjustments.discountAmount || 0), roundOffAmount: Number(adjustments.roundOffAmount || 0), manualOverrideAmount: adjustments.manualOverrideAmount === "" ? null : Number(adjustments.manualOverrideAmount), adjustmentReason: adjustments.adjustmentReason, totalAmount: -1 };
  }
}

export default function SnookerTransactionEditor({
  payment,
  onSaved,
}: {
  payment: TransactionData;
  onSaved: () => void;
}) {
  const session = payment.tableSessions[0]!;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tables, setTables] = useState<TableOption[]>([]);
  const [packages, setPackages] = useState<PackageOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [tax, setTax] = useState<TaxSettings>({ enabled: false, percentage: 0, name: "GST", applyToTables: false });
  const [tableId, setTableId] = useState(String(session?.tableId ?? ""));
  const [packageId, setPackageId] = useState(session?.pricingPackageId ?? "");
  const [customerId, setCustomerId] = useState(String(session?.customerId ?? ""));
  const [customerName, setCustomerName] = useState(session?.customerName ?? payment.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(session?.customerPhone ?? payment.customerPhone ?? "");
  const [payerName, setPayerName] = useState(session?.payerName ?? "");
  const [payerPhone, setPayerPhone] = useState(session?.payerPhone ?? "");
  const [startTime, setStartTime] = useState(toLocalInput(session?.startTime ?? null));
  const [endTime, setEndTime] = useState(toLocalInput(session?.endTime ?? null));
  const [discountAmount, setDiscountAmount] = useState(String(payment.discountAmount || "0"));
  const [roundOffAmount, setRoundOffAmount] = useState(String(payment.roundOffAmount || "0"));
  const [manualOverrideAmount, setManualOverrideAmount] = useState(payment.manualOverrideAmount == null ? "" : String(payment.manualOverrideAmount));
  const [adjustmentReason, setAdjustmentReason] = useState(payment.adjustmentReason || "");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function loadOptions() {
      try {
        const [tableResponse, packageResponse, customerResponse, taxResponse] = await Promise.all([
          fetch("/api/tables"),
          fetch("/api/pricing-packages"),
          fetch("/api/customers"),
          fetch("/api/settings/tax/client"),
        ]);
        if (!tableResponse.ok || !packageResponse.ok || !customerResponse.ok) {
          throw new Error("Unable to load editing options.");
        }
        const [tableRows, packageRows, customerRows, taxSettings] = await Promise.all([
          tableResponse.json(), packageResponse.json(), customerResponse.json(),
          taxResponse.ok ? taxResponse.json() : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setTables(
          tableRows.some((item: TableOption) => item.id === session.tableId)
            ? tableRows
            : [...tableRows, { id: session.tableId, name: session.tableName || `Table ${session.tableId}` }],
        );
        setPackages(packageRows);
        setCustomers(customerRows);
        if (taxSettings) setTax(taxSettings);
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load editing options.");
      }
    }
    void loadOptions();
    return () => { cancelled = true; };
  }, [open, session.tableId, session.tableName]);

  const selectedPackage = packages.find((item) => item.id === packageId);
  const preview = useMemo(
    () => calculatePreview(startTime, endTime, selectedPackage, tax, { discountAmount, roundOffAmount, manualOverrideAmount, adjustmentReason }),
    [startTime, endTime, selectedPackage, tax, discountAmount, roundOffAmount, manualOverrideAmount, adjustmentReason],
  );
  const received = Number(payment.amountReceived ?? (payment.status === "success" ? payment.totalAmount : 0));
  const money = (amount: number) => new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 2,
  }).format(amount);

  function openEditor() {
    setError("");
    setTableId(String(session.tableId));
    setPackageId(session.pricingPackageId ?? "");
    setCustomerId(String(session.customerId ?? ""));
    setCustomerName(session.customerName ?? payment.customerName ?? "");
    setCustomerPhone(session.customerPhone ?? payment.customerPhone ?? "");
    setPayerName(session.payerName ?? "");
    setPayerPhone(session.payerPhone ?? "");
    setStartTime(toLocalInput(session.startTime));
    setEndTime(toLocalInput(session.endTime));
    setDiscountAmount(String(payment.discountAmount || "0"));
    setRoundOffAmount(String(payment.roundOffAmount || "0"));
    setManualOverrideAmount(payment.manualOverrideAmount == null ? "" : String(payment.manualOverrideAmount));
    setAdjustmentReason(payment.adjustmentReason || "");
    setOpen(true);
  }

  async function save() {
    setError("");
    if (!tableId || !packageId || !customerName.trim() || !startTime || !endTime || !preview) {
      setError("Complete all required fields and check the session times.");
      return;
    }
    if (preview.totalAmount < 0) {
      setError("Check discount, round-off, manual amount and adjustment reason.");
      return;
    }
    if (preview.totalAmount + 0.01 < received) {
      setError("The revised bill cannot be lower than the amount already received. Record a refund/adjustment separately.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/payments/${payment.id}/edit-snooker-session`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.id,
          tableId: Number(tableId),
          pricingPackageId: packageId,
          customerId: customerId ? Number(customerId) : null,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          payerName: payerName.trim(),
          payerPhone: payerPhone.trim(),
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          discountAmount,
          roundOffAmount,
          manualOverrideAmount: manualOverrideAmount === "" ? null : manualOverrideAmount,
          adjustmentReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update snooker transaction.");
      setOpen(false);
      onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to update snooker transaction.");
    } finally {
      setSaving(false);
    }
  }

  if (!session || payment.fnbOrders.length > 0 || payment.tableSessions.length !== 1) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button color="light" size="xs" onClick={openEditor}>
          <IconEdit className="w-4 h-4 mr-2" /> Edit snooker session
        </Button>
        <SnookerReceiptEditor receipts={payment.receipts || []} onSaved={onSaved} />
      </div>
      <Modal show={open} onClose={() => !saving && setOpen(false)} size="2xl">
        <Modal.Header>Edit snooker transaction</Modal.Header>
        <Modal.Body>
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-sm">
              <div className="flex justify-between"><span>Already received</span><strong>{money(received)}</strong></div>
              <div className="flex justify-between"><span>Current invoice total</span><strong>{money(Number(payment.totalAmount))}</strong></div>
              <div className="mt-2 text-xs text-gray-500">Receipts and allocations remain unchanged. The revised invoice cannot be less than the amount already received.</div>
            </div>
            <div>
              <Label htmlFor="edit-session-table">Table</Label>
              <Select id="edit-session-table" value={tableId} onChange={(event) => setTableId(event.target.value)}>
                <option value="">Select table</option>
                {tables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-session-package">Pricing package</Label>
              <Select id="edit-session-package" value={packageId} onChange={(event) => setPackageId(event.target.value)}>
                <option value="">Select pricing package</option>
                {packages.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.category === "per_minute" ? `₹${item.perMinuteRate}/min` : `₹${item.hourlyRate}/hour`}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-session-customer">Registered customer (optional)</Label>
              <Select id="edit-session-customer" value={customerId} disabled={received > 0} onChange={(event) => {
                const value = event.target.value;
                setCustomerId(value);
                const customer = customers.find((item) => String(item.id) === value);
                if (customer) {
                  setCustomerName(customer.name);
                  setCustomerPhone(customer.phone ?? "");
                }
              }}>
                <option value="">Walk-in / no linked customer</option>
                {customers.map((item) => <option key={item.id} value={item.id}>{item.name}{item.phone ? ` · ${item.phone}` : ""}</option>)}
              </Select>
              {received > 0 && <p className="mt-1 text-xs text-gray-500">Customer link is locked after a receipt is recorded so payment history remains assigned correctly.</p>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="edit-session-player">Player name</Label><TextInput id="edit-session-player" value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={100} required /></div>
              <div><Label htmlFor="edit-session-player-phone">Player phone</Label><TextInput id="edit-session-player-phone" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={20} /></div>
              <div><Label htmlFor="edit-session-payer">Bill payer name</Label><TextInput id="edit-session-payer" value={payerName} onChange={(event) => setPayerName(event.target.value)} maxLength={100} /></div>
              <div><Label htmlFor="edit-session-payer-phone">Bill payer phone</Label><TextInput id="edit-session-payer-phone" value={payerPhone} onChange={(event) => setPayerPhone(event.target.value)} maxLength={20} /></div>
              <div><Label htmlFor="edit-session-start">Session start</Label><TextInput id="edit-session-start" type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></div>
              <div><Label htmlFor="edit-session-end">Session end</Label><TextInput id="edit-session-end" type="datetime-local" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="edit-session-discount">Discount (₹)</Label><TextInput id="edit-session-discount" type="number" min="0" step="0.01" value={discountAmount} onChange={(event) => setDiscountAmount(event.target.value)} /></div>
              <div><Label htmlFor="edit-session-roundoff">Round-off (₹, +/-)</Label><TextInput id="edit-session-roundoff" type="number" step="0.01" value={roundOffAmount} onChange={(event) => setRoundOffAmount(event.target.value)} /></div>
              <div><Label htmlFor="edit-session-override">Manual final amount (₹, optional)</Label><TextInput id="edit-session-override" type="number" min="0" step="0.01" value={manualOverrideAmount} onChange={(event) => setManualOverrideAmount(event.target.value)} placeholder="Leave blank to calculate" /></div>
              {(Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== "") && <div><Label htmlFor="edit-session-adjustment-reason">Adjustment reason (required)</Label><TextInput id="edit-session-adjustment-reason" value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} placeholder="Reason for discount, round-off or override" /></div>}
            </div>
            {preview && (
              <div className="rounded-lg border p-3 space-y-2 text-sm">
                <div className="flex justify-between"><span>Duration</span><strong>{preview.durationMinutes} minutes</strong></div>
                <div className="flex justify-between"><span>Billable duration</span><strong>{preview.billableMinutes} minutes</strong></div>
                <div className="flex justify-between"><span>Table amount</span><strong>{money(preview.tableAmount)}</strong></div>
                <div className="flex justify-between"><span>{tax.name} {tax.enabled && tax.applyToTables ? `(${tax.percentage}%)` : ""}</span><strong>{money(preview.taxAmount)}</strong></div>
                <div className="flex justify-between"><span>Discount</span><strong>-{money(preview.discountAmount)}</strong></div>
                <div className="flex justify-between"><span>Round-off</span><strong>{money(preview.roundOffAmount)}</strong></div>
                {preview.manualOverrideAmount !== null && <div className="flex justify-between"><span>Manual override</span><strong>{money(preview.manualOverrideAmount)}</strong></div>}
                <div className="flex justify-between border-t pt-2 text-base font-bold"><span>Revised total</span><strong>{money(preview.totalAmount)}</strong></div>
                <div className="flex justify-between"><span>Received</span><strong>{money(received)}</strong></div>
                <div className="flex justify-between"><span>Remaining due</span><strong>{money(Math.max(0, preview.totalAmount - received))}</strong></div>
                {preview.totalAmount < 0 && <Badge color="failure">Check adjustment values and reason</Badge>}
                {preview.totalAmount >= 0 && preview.totalAmount + 0.01 < received && <Badge color="failure">Bill cannot be below amount received</Badge>}
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button color="primary" onClick={save} disabled={saving || !preview || preview.totalAmount < 0 || preview.totalAmount + 0.01 < received || ((Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== "") && !adjustmentReason.trim())}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
          <Button color="light" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
