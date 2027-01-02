"use client";

import { useState } from "react";
import { Badge, Button, Label, Modal, Select, TextInput, Textarea } from "flowbite-react";
import { IconEdit } from "@tabler/icons-react";

export type EditableReceipt = {
  id: number;
  receiptNumber: string;
  amount: string;
  method: string;
  reference: string | null;
  notes: string | null;
  receivedAt: string;
  allocationCount: number;
  allocatedAmount: number;
};

const validMethods = ["cash", "upi", "card", "bank_transfer"] as const;

function normalizeMethod(value: string | null | undefined) {
  const normalized = (value ?? "").trim().toLowerCase();
  return validMethods.includes(normalized as (typeof validMethods)[number]) ? normalized : "cash";
}

function toLocalInput(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function money(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export default function SnookerReceiptEditor({
  receipts,
  onSaved,
}: {
  receipts: EditableReceipt[];
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState<EditableReceipt | null>(null);
  const [showReceipts, setShowReceipts] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [receivedAt, setReceivedAt] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function openEditor(receipt: EditableReceipt) {
    setShowReceipts(false);
    setSelected(receipt);
    setAmount(String(receipt.allocatedAmount));
    // Never pass an unsupported/blank persisted method into the controlled Select.
    setMethod(normalizeMethod(receipt.method));
    setReceivedAt(toLocalInput(receipt.receivedAt));
    setReference(receipt.reference || "");
    setNotes(receipt.notes || "");
    setError("");
  }

  async function save() {
    if (!selected) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0 || !receivedAt) {
      setError("Enter an amount of ₹0 or more and a valid payment date.");
      return;
    }

    const paymentMethod = normalizeMethod(method);
    setMethod(paymentMethod);

    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/payments/receipt/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: numericAmount,
          method: paymentMethod,
          receivedAt: new Date(receivedAt).toISOString(),
          reference: reference.trim(),
          notes: notes.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update receipt.");
      setSelected(null);
      onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to update receipt.");
    } finally {
      setSaving(false);
    }
  }

  if (!receipts.length) return null;

  return (
    <>
      <Button size="xs" color="light" onClick={() => setShowReceipts(true)}>
        <IconEdit className="w-3.5 h-3.5 mr-1" /> Payments ({receipts.length})
      </Button>

      <Modal show={showReceipts} onClose={() => setShowReceipts(false)} size="lg">
        <Modal.Header>Payment receipts</Modal.Header>
        <Modal.Body>
          <div className="divide-y dark:divide-gray-700">
            {receipts.map((receipt) => (
              <div key={receipt.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm break-words">{receipt.receiptNumber}</div>
                  <div className="text-sm font-semibold">{money(receipt.allocatedAmount)}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {normalizeMethod(receipt.method).toUpperCase()} · {new Date(receipt.receivedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                  </div>
                  {receipt.allocationCount > 1 && <div className="mt-1"><Badge color="warning" size="sm">Shared receipt · editing locked</Badge></div>}
                </div>
                <Button size="xs" color="light" disabled={receipt.allocationCount !== 1} onClick={() => openEditor(receipt)}>
                  <IconEdit className="w-3.5 h-3.5 mr-1" /> Edit
                </Button>
              </div>
            ))}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button color="light" onClick={() => setShowReceipts(false)}>Close</Button>
        </Modal.Footer>
      </Modal>

      <Modal show={!!selected} onClose={() => !saving && setSelected(null)} size="lg">
        <Modal.Header>Edit payment receipt</Modal.Header>
        <Modal.Body>
          {selected && (
            <div className="space-y-3">
              <div className="text-sm text-gray-500">{selected.receiptNumber}</div>
              <div>
                <Label htmlFor="edit-receipt-amount">Amount received (₹)</Label>
                <TextInput id="edit-receipt-amount" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
                <p className="mt-1 text-xs text-gray-500">Enter ₹0 if no payment was actually received. The invoice will become unpaid (or partially paid if other receipts exist).</p>
              </div>
              <div>
                <Label htmlFor="edit-receipt-method">Payment method</Label>
                <Select id="edit-receipt-method" value={normalizeMethod(method)} onChange={(event) => setMethod(normalizeMethod(event.target.value))}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank transfer</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="edit-receipt-date">Payment date and time</Label>
                <TextInput id="edit-receipt-date" type="datetime-local" value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-receipt-reference">Reference / UTR number</Label>
                <TextInput id="edit-receipt-reference" maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-receipt-notes">Notes</Label>
                <Textarea id="edit-receipt-notes" rows={3} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
              </div>
              <p className="text-xs text-gray-500">Changing the amount recalculates this invoice's received and due balance. Set it to ₹0 to reverse a payment that was incorrectly recorded; the receipt remains in the history as a correction record.</p>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button color="primary" onClick={save} disabled={saving}>{saving ? "Saving..." : "Save receipt"}</Button>
          <Button color="light" onClick={() => setSelected(null)} disabled={saving}>Cancel</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
