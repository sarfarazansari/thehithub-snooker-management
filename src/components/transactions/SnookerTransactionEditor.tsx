"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Label, Modal, Select, TextInput } from "flowbite-react";
import { IconEdit } from "@tabler/icons-react";
import SnookerReceiptEditor, { type EditableReceipt } from "@/components/transactions/SnookerReceiptEditor";
import { calculateAdjustedBill, calculateSessionCharge } from "@/lib/deferred-billing";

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

type EditorOptions = {
  tables: TableOption[];
  packages: PackageOption[];
  customers: CustomerOption[];
  tax: TaxSettings | null;
};

// Multiple transaction rows mount their own editor. Share the short-lived
// options request so opening several transactions does not fire 4 requests
// every time. Failed requests are not cached.
let editorOptionsCache: { promise: Promise<EditorOptions>; expiresAt: number } | null = null;

function getEditorOptions(): Promise<EditorOptions> {
  if (editorOptionsCache && editorOptionsCache.expiresAt > Date.now()) {
    return editorOptionsCache.promise;
  }

  const promise = (async () => {
    const [tableResponse, packageResponse, customerResponse, taxResponse] = await Promise.all([
      fetch("/api/tables"),
      fetch("/api/pricing-packages"),
      fetch("/api/customers"),
      fetch("/api/settings/tax/client"),
    ]);
    if (!tableResponse.ok || !packageResponse.ok || !customerResponse.ok) {
      throw new Error("Unable to load editing options.");
    }
    const [tables, packages, customers, tax] = await Promise.all([
      tableResponse.json(),
      packageResponse.json(),
      customerResponse.json(),
      taxResponse.ok ? taxResponse.json() : Promise.resolve(null),
    ]);
    return { tables, packages, customers, tax };
  })();

  editorOptionsCache = { promise, expiresAt: Date.now() + 60_000 };
  promise.catch(() => {
    if (editorOptionsCache?.promise === promise) editorOptionsCache = null;
  });
  return promise;
}

const APP_TIME_ZONE = "Asia/Kolkata";
const INDIA_UTC_OFFSET_MINUTES = 330;

// datetime-local values have no timezone. Interpret them in the app's configured
// timezone rather than the browser/device timezone, then persist the UTC instant.
function fromLocalInput(value: string) {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})$/.exec(value);
  if (!match) return new Date(Number.NaN);
  const [, year, month, day, hour, minute] = match;
  return new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
      - INDIA_UTC_OFFSET_MINUTES * 60_000,
  );
}

function toLocalInput(value: string | null) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

function calculatePreview(start: string, end: string, pricing: PackageOption | undefined, tax: TaxSettings, adjustments: { discountAmount: string; roundOffAmount: string; manualOverrideAmount: string; adjustmentReason: string }) {
  if (!start || !end || !pricing) return null;

  let charge;
  try {
    charge = calculateSessionCharge(
      fromLocalInput(start),
      fromLocalInput(end),
      pricing,
    );
  } catch (previewError) {
    const message = previewError instanceof Error ? previewError.message : "Invalid session times or pricing package";
    return {
      durationMinutes: 0,
      billableMinutes: 0,
      tableAmount: 0,
      taxAmount: 0,
      calculatedAmount: 0,
      discountAmount: Number(adjustments.discountAmount || 0),
      roundOffAmount: Number(adjustments.roundOffAmount || 0),
      manualOverrideAmount: adjustments.manualOverrideAmount === "" ? null : Number(adjustments.manualOverrideAmount),
      adjustmentReason: adjustments.adjustmentReason,
      totalAmount: 0,
      validationError: message,
    };
  }

  const taxAmount = tax.enabled && tax.applyToTables
    ? charge.tableCost * (tax.percentage / 100)
    : 0;
  const hasAdjustment = Number(adjustments.discountAmount || 0) !== 0 ||
    Number(adjustments.roundOffAmount || 0) !== 0 ||
    adjustments.manualOverrideAmount !== "";
  const reasonMissing = hasAdjustment && !adjustments.adjustmentReason.trim();

  try {
    // Keep the live amount preview useful while the user is still typing the
    // required reason. The real reason is still validated before saving.
    const adjusted = calculateAdjustedBill(charge.tableCost + taxAmount, {
      ...adjustments,
      adjustmentReason: reasonMissing ? "Preview only" : adjustments.adjustmentReason,
    });
    return {
      durationMinutes: charge.durationMinutes,
      billableMinutes: charge.billableDurationMinutes,
      tableAmount: charge.tableCost,
      taxAmount,
      ...adjusted,
      validationError: reasonMissing ? "A reason is required when applying billing adjustments" : null,
    };
  } catch (previewError) {
    const message = previewError instanceof Error ? previewError.message : "Invalid billing adjustments";
    return {
      durationMinutes: charge.durationMinutes,
      billableMinutes: charge.billableDurationMinutes,
      tableAmount: charge.tableCost,
      taxAmount,
      calculatedAmount: Math.round((charge.tableCost + taxAmount) * 100) / 100,
      discountAmount: Number(adjustments.discountAmount || 0),
      roundOffAmount: Number(adjustments.roundOffAmount || 0),
      manualOverrideAmount: adjustments.manualOverrideAmount === "" ? null : Number(adjustments.manualOverrideAmount),
      adjustmentReason: adjustments.adjustmentReason,
      totalAmount: 0,
      validationError: message,
    };
  }
}

type SnookerTransactionSaved = {
  invoice: Partial<TransactionData> & { id: number };
  session: Partial<SessionData> & { id: number };
  amountReceived: number;
  outstandingAmount: number;
};

export default function SnookerTransactionEditor({
  payment,
  onSaved,
  onReceiptSaved,
}: {
  payment: TransactionData;
  onSaved: (result: SnookerTransactionSaved) => void;
  onReceiptSaved: () => void;
}) {
  const session = payment.tableSessions[0]!;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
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
      setLoadingOptions(true);
      setError("");
      try {
        const options = await getEditorOptions();
        if (cancelled) return;
        setTables(
          options.tables.some((item) => item.id === session.tableId)
            ? options.tables
            : [...options.tables, { id: session.tableId, name: session.tableName || `Table ${session.tableId}` }],
        );
        setPackages(options.packages);
        setCustomers(options.customers);
        if (options.tax) setTax(options.tax);
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load editing options.");
      } finally {
        if (!cancelled) setLoadingOptions(false);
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
    setLoadingOptions(true);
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
    if (loadingOptions) return;
    if (!tableId || !packageId || !customerName.trim() || !startTime || !endTime || !preview) {
      setError("Complete all required fields and check the session times.");
      return;
    }
    if (preview.totalAmount < 0) {
      setError("Check discount, round-off, manual amount and adjustment reason.");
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
          startTime: fromLocalInput(startTime).toISOString(),
          endTime: fromLocalInput(endTime).toISOString(),
          discountAmount,
          roundOffAmount,
          manualOverrideAmount: manualOverrideAmount === "" ? null : manualOverrideAmount,
          adjustmentReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update snooker transaction.");
      // Apply the PATCH response directly to the existing transaction row. Avoid
      // refetching the full payments collection, which caused extra latency and
      // could remount the row/modal while the save flow was still settling.
      onSaved(data as SnookerTransactionSaved);
      setOpen(false);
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
        <SnookerReceiptEditor receipts={payment.receipts || []} onSaved={onReceiptSaved} />
      </div>
      <Modal show={open} dismissible={false} onClose={() => !saving && setOpen(false)} size="2xl">
        <Modal.Header>Edit snooker transaction</Modal.Header>
        <Modal.Body>
          <div className="space-y-4">
            {loadingOptions && <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 p-3 text-sm text-blue-700 dark:text-blue-200" role="status">Loading transaction editing options...</div>}
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-sm">
              <div className="flex justify-between"><span>Already received</span><strong>{money(received)}</strong></div>
              <div className="flex justify-between"><span>Current invoice total</span><strong>{money(Number(payment.totalAmount))}</strong></div>
              <div className="mt-2 text-xs text-gray-500">Receipts and allocations remain unchanged. You can manually reduce the bill below the amount received; any excess received remains recorded and the outstanding balance becomes ₹0.</div>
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
                {received > preview.totalAmount + 0.01 && <div className="flex justify-between text-amber-600"><span>Excess received (already recorded)</span><strong>{money(received - preview.totalAmount)}</strong></div>}
                {preview.validationError && <Badge color="failure">{preview.validationError}</Badge>}
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button color="primary" onClick={save} disabled={loadingOptions || saving || !preview || !!preview.validationError || preview.totalAmount < 0 || ((Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== "") && !adjustmentReason.trim())}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
          <Button color="light" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
