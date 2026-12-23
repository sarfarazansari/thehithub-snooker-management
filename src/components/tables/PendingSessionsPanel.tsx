'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Label, Modal, Select, TextInput } from 'flowbite-react';

type PendingSession = {
  id: number; tableId: number; tableName: string | null; customerName: string; customerPhone: string | null;
  customerId: number | null; payerName: string | null; payerPhone: string | null;
  startTime: string; endTime: string; actualDuration: number | null; pricingPackageId: string | null;
};
type PricingPackage = { id: string; name: string; category: string; hourlyRate: string | null; perMinuteRate: string | null; minimumBillableMinutes?: number | null };
type Invoice = { id: number; transactionNumber: string; totalAmount: string; status: string; createdAt: string; received: number; outstanding: number };
type Customer = { id: number; name: string; phone: string | null; sessionCount: number; billed: number; received: number; outstanding: number; invoices: Invoice[]; sessions: { id: number; tableName: string | null; startTime: string; endTime: string | null; totalCost: string | null; payerName: string | null; payerPhone: string | null }[]; receipts: { id: number; receiptNumber: string; amount: string; method: string; receivedAt: string }[] };
type Preview = { duration: number; billableDurationMinutes: number; minimumBillableMinutes: number; packageName: string; rate: number; rateType: string; billableUnits: number; tableCost: number; fnbTotal: number; subtotal: number; tableTax: number; fnbTax: number; taxAmount: number; calculatedAmount: number; discountAmount: number; roundOffAmount: number; manualOverrideAmount: number | null; adjustmentReason: string | null; totalAmount: number };

const localDateTime = (value: string) => {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);

export default function PendingSessionsPanel() {
  const [pending, setPending] = useState<PendingSession[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [packages, setPackages] = useState<PricingPackage[]>([]);
  const [selected, setSelected] = useState<PendingSession | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [playerPhone, setPlayerPhone] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [packageId, setPackageId] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [roundOffAmount, setRoundOffAmount] = useState('0');
  const [manualOverrideAmount, setManualOverrideAmount] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [paymentCustomer, setPaymentCustomer] = useState<Customer | null>(null);
  const [expandedCustomerId, setExpandedCustomerId] = useState<number | null>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptMethod, setReceiptMethod] = useState('cash');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [pendingResponse, customerResponse, packageResponse] = await Promise.all([
      fetch('/api/table-sessions/pending'), fetch('/api/customers'), fetch('/api/pricing-packages?isActive=true'),
    ]);
    if (pendingResponse.ok) setPending(await pendingResponse.json());
    if (customerResponse.ok) setCustomers(await customerResponse.json());
    if (packageResponse.ok) setPackages(await packageResponse.json());
  }, []);

  useEffect(() => {
    refresh();
    const listener = () => refresh();
    window.addEventListener('pending-sessions-refresh', listener);
    return () => window.removeEventListener('pending-sessions-refresh', listener);
  }, [refresh]);

  const openEditor = (item: PendingSession) => {
    setSelected(item);
    setPlayerName(item.customerName || '');
    setPlayerPhone(item.customerPhone || '');
    setCustomerId(item.customerId ? String(item.customerId) : '');
    setPayerName(item.payerName || item.customerName || '');
    setPayerPhone(item.payerPhone || item.customerPhone || '');
    setStartTime(localDateTime(item.startTime));
    setEndTime(localDateTime(item.endTime));
    setPackageId(item.pricingPackageId || '');
    setDiscountAmount('0'); setRoundOffAmount('0'); setManualOverrideAmount(''); setAdjustmentReason('');
    setPreview(null);
    setError('');
  };

  const chooseCustomer = (value: string) => {
    setCustomerId(value);
    const customer = customers.find((item) => String(item.id) === value);
    if (customer) {
      setPlayerName(customer.name);
      setPlayerPhone(customer.phone || '');
      setPayerName(customer.name);
      setPayerPhone(customer.phone || '');
    }
  };

  const createCustomer = async () => {
    if (!newCustomerName.trim()) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/customers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCustomerName, phone: newCustomerPhone }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create customer');
      await refresh();
      setCustomerId(String(data.id));
      setPlayerName(data.name);
      setPlayerPhone(data.phone || '');
      setNewCustomerName(''); setNewCustomerPhone('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create customer'); }
    finally { setBusy(false); }
  };

  const calculatePreview = async () => {
    if (!selected) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/table-sessions/${selected.id}/preview`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString(), pricingPackageId: packageId, discountAmount, roundOffAmount, manualOverrideAmount: manualOverrideAmount === '' ? null : manualOverrideAmount, adjustmentReason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not calculate bill');
      setPreview(data);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not calculate bill'); }
    finally { setBusy(false); }
  };

  const finalize = async () => {
    if (!selected) return;
    if (!playerName.trim() || !packageId) { setError('Player name and pricing package are required.'); return; }
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/table-sessions/${selected.id}/finalize`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString(),
          customerId: customerId || null, customerName: playerName, customerPhone: playerPhone,
          payerName, payerPhone, pricingPackageId: packageId,
          discountAmount, roundOffAmount, manualOverrideAmount: manualOverrideAmount === '' ? null : manualOverrideAmount, adjustmentReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not finalize session');
      setSelected(null);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not finalize session'); }
    finally { setSaving(false); }
  };

  const recordReceipt = async () => {
    if (!paymentCustomer) return;
    const amount = Number(receiptAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentCustomer.outstanding + 0.01) {
      setError('Enter an amount within this customer’s outstanding balance.'); return;
    }
    let remaining = amount;
    const allocations: { paymentId: number; amount: number }[] = [];
    for (const invoice of [...paymentCustomer.invoices].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())) {
      if (remaining <= 0.009) break;
      const allocation = Math.min(invoice.outstanding, remaining);
      if (allocation > 0) allocations.push({ paymentId: invoice.id, amount: Number(allocation.toFixed(2)) });
      remaining = Number((remaining - allocation).toFixed(2));
    }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/payments/receipt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: paymentCustomer.id, amount, method: receiptMethod, allocations }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not record receipt');
      setPaymentCustomer(null); setReceiptAmount('');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not record receipt'); }
    finally { setBusy(false); }
  };

  const totalPending = pending.length;
  const customersWithHistory = useMemo(() => customers.filter((customer) => customer.sessionCount > 0), [customers]);

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:bg-amber-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-lg font-semibold text-dark dark:text-white">Pending Sessions</h2>
            <p className="text-sm text-bodytext">Ended games waiting for billing review. They do not occupy a table.</p>
          </div>
          <Badge color="warning">{totalPending} pending</Badge>
        </div>
        {pending.length === 0 ? <p className="text-sm text-bodytext py-3">No sessions waiting for review.</p> : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {pending.map((item) => (
              <div key={item.id} className="rounded-lg bg-white p-3 shadow-sm dark:bg-darkgray">
                <div className="flex justify-between gap-2">
                  <strong>{item.tableName || `Table ${item.tableId}`}</strong>
                  <span className="text-xs text-bodytext">Session #{item.id}</span>
                </div>
                <p className="mt-1 text-sm">{item.customerName}</p>
                <p className="text-xs text-bodytext">{new Date(item.startTime).toLocaleString('en-IN')} – {new Date(item.endTime).toLocaleTimeString('en-IN')}</p>
                <Button size="xs" className="mt-3 w-full" onClick={() => openEditor(item)}>Review & finalize</Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-lightborder bg-white p-4 dark:border-darkborder dark:bg-darkgray">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
          <div><h2 className="text-lg font-semibold">Customer ledger</h2><p className="text-sm text-bodytext">Session bills, receipts and outstanding balances.</p></div>
          <Badge color="info">{customersWithHistory.length} customers with history</Badge>
        </div>
        {customersWithHistory.length === 0 ? <p className="text-sm text-bodytext">No registered customer transactions yet.</p> : (
          <div className="space-y-2">
            {customersWithHistory.map((customer) => (
              <div key={customer.id} className="rounded-lg border border-lightborder p-3 dark:border-darkborder">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><strong>{customer.name}</strong><p className="text-xs text-bodytext">{customer.phone || 'No phone'} · {customer.sessionCount} sessions · Billed {money(customer.billed)} · Received {money(customer.received)}</p></div>
                  <div className="flex items-center gap-3">
                    <strong>{money(customer.outstanding)} due</strong>
                    {customer.outstanding > 0 && <Button size="xs" onClick={() => { setPaymentCustomer(customer); setReceiptAmount(String(customer.outstanding)); setError(''); }}>Receive payment</Button>}
                    <Button size="xs" color="light" onClick={() => setExpandedCustomerId(expandedCustomerId === customer.id ? null : customer.id)}>{expandedCustomerId === customer.id ? 'Hide history' : 'View history'}</Button>
                  </div>
                </div>
                {expandedCustomerId === customer.id && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 border-t pt-3">
                    <div><p className="text-sm font-semibold mb-2">Session history</p>
                      {customer.sessions.map((session) => <div key={session.id} className="flex justify-between gap-2 text-xs py-1 border-b border-lightborder dark:border-darkborder"><span>#{session.id} · {session.tableName || 'Table'} · {new Date(session.startTime).toLocaleString('en-IN')} · Payer: {session.payerName || customer.name}</span><strong>{money(Number(session.totalCost || 0))}</strong></div>)}
                      <p className="text-sm font-semibold mt-3 mb-2">Bills</p>
                      {customer.invoices.map((invoice) => <div key={invoice.id} className="flex justify-between text-xs py-1 border-b border-lightborder dark:border-darkborder"><span>{invoice.transactionNumber} · {new Date(invoice.createdAt).toLocaleDateString('en-IN')}</span><span>{money(Number(invoice.totalAmount))} · Due {money(invoice.outstanding)}</span></div>)}
                    </div>
                    <div><p className="text-sm font-semibold mb-2">Receipts</p>
                      {customer.receipts.length === 0 ? <p className="text-xs text-bodytext">No receipts recorded.</p> : customer.receipts.map((receipt) => <div key={receipt.id} className="flex justify-between text-xs py-1 border-b border-lightborder dark:border-darkborder"><span>{receipt.receiptNumber} · {new Date(receipt.receivedAt).toLocaleDateString('en-IN')} · {receipt.method}</span><strong>{money(Number(receipt.amount))}</strong></div>)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal show={!!selected} onClose={() => setSelected(null)} size="4xl">
        <Modal.Header>Review session #{selected?.id} · {selected?.tableName}</Modal.Header>
        <Modal.Body>
          <div className="space-y-4">
            {error && <Alert color="failure">{error}</Alert>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div><Label>Player / customer name</Label><TextInput value={playerName} onChange={(e) => setPlayerName(e.target.value)} /></div>
              <div><Label>Player phone</Label><TextInput value={playerPhone} onChange={(e) => setPlayerPhone(e.target.value)} /></div>
              <div><Label>Registered customer (optional)</Label><Select value={customerId} onChange={(e) => chooseCustomer(e.target.value)}><option value="">Walk-in / unknown</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</option>)}</Select></div>
              <div><Label>Pricing package</Label><Select value={packageId} onChange={(e) => { setPackageId(e.target.value); setPreview(null); }}><option value="">Select package</option>{packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name}{pkg.category === 'per_minute' && Number(pkg.minimumBillableMinutes) > 0 ? ` · min ${pkg.minimumBillableMinutes} min` : ''}</option>)}</Select></div>
              <div><Label>Session start</Label><TextInput type="datetime-local" value={startTime} onChange={(e) => { setStartTime(e.target.value); setPreview(null); }} /></div>
              <div><Label>Session end</Label><TextInput type="datetime-local" value={endTime} onChange={(e) => { setEndTime(e.target.value); setPreview(null); }} /></div>
              <div><Label>Payer name (can differ from player)</Label><TextInput value={payerName} onChange={(e) => setPayerName(e.target.value)} /></div>
              <div><Label>Payer phone</Label><TextInput value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} /></div>
            </div>
            <div className="rounded-lg border border-dashed border-lightborder p-3 dark:border-darkborder">
              <p className="text-sm font-medium mb-2">Add a registered customer</p>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2">
                <TextInput placeholder="Customer name" value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} />
                <TextInput placeholder="Phone (optional)" value={newCustomerPhone} onChange={(e) => setNewCustomerPhone(e.target.value)} />
                <Button size="sm" color="light" disabled={busy || !newCustomerName.trim()} onClick={createCustomer}>Create customer</Button>
              </div>
            </div>
            <div className="rounded-lg border border-lightborder p-3 dark:border-darkborder">
              <p className="font-semibold text-sm mb-3">Bill adjustments</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div><Label>Discount (₹)</Label><TextInput type="number" min="0" step="0.01" value={discountAmount} onChange={(e) => { setDiscountAmount(e.target.value); setPreview(null); }} /></div>
                <div><Label>Round-off (₹, +/-)</Label><TextInput type="number" step="0.01" value={roundOffAmount} onChange={(e) => { setRoundOffAmount(e.target.value); setPreview(null); }} /></div>
                <div><Label>Manual final amount (₹, optional)</Label><TextInput type="number" min="0" step="0.01" value={manualOverrideAmount} onChange={(e) => { setManualOverrideAmount(e.target.value); setPreview(null); }} placeholder="Leave blank to calculate" /></div>
              </div>
              {(Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== '') && <div className="mt-3"><Label>Adjustment reason (required)</Label><TextInput value={adjustmentReason} onChange={(e) => { setAdjustmentReason(e.target.value); setPreview(null); }} placeholder="Reason for discount, round-off or override" /></div>}
              <p className="text-xs text-bodytext mt-2">Discount is subtracted, round-off is added/subtracted, and manual amount replaces the final payable. Money received is recorded separately.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button color="light" onClick={calculatePreview} disabled={busy || !packageId}>Calculate bill</Button>
              {preview && <Badge color="success">Bill preview ready</Badge>}
            </div>
            {preview && (
              <div className="rounded-lg bg-lightgray p-4 dark:bg-dark">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div><p className="text-bodytext">Actual duration</p><strong>{preview.duration} min</strong></div>
                  <div><p className="text-bodytext">Billable duration</p><strong>{preview.billableDurationMinutes} min</strong></div>
                  <div><p className="text-bodytext">Table charge</p><strong>{money(preview.tableCost)}</strong></div>
                  <div><p className="text-bodytext">F&B</p><strong>{money(preview.fnbTotal)}</strong></div>
                  <div><p className="text-bodytext">Tax</p><strong>{money(preview.taxAmount)}</strong></div>
                </div>
                <div className="mt-3 space-y-1 border-t pt-3 text-sm">
                  <div className="flex justify-between"><span>Calculated bill</span><span>{money(preview.calculatedAmount)}</span></div>
                  <div className="flex justify-between"><span>Discount</span><span>-{money(preview.discountAmount)}</span></div>
                  <div className="flex justify-between"><span>Round-off</span><span>{money(preview.roundOffAmount)}</span></div>
                  {preview.manualOverrideAmount !== null && <div className="flex justify-between"><span>Manual override</span><span>{money(preview.manualOverrideAmount)}</span></div>}
                  <div className="mt-2 flex justify-between border-t pt-2 text-lg font-bold"><span>Final payable</span><span>{money(preview.totalAmount)}</span></div>
                </div>
              </div>
            )}
            <p className="text-xs text-bodytext">Finalizing creates an unpaid bill. It does not record money received or print a receipt.</p>
          </div>
        </Modal.Body>
        <Modal.Footer><Button onClick={finalize} disabled={saving || !preview}>{saving ? 'Submitting…' : 'Submit / finalize session'}</Button><Button color="light" onClick={() => setSelected(null)}>Close</Button></Modal.Footer>
      </Modal>

      <Modal show={!!paymentCustomer} onClose={() => setPaymentCustomer(null)} size="md">
        <Modal.Header>Receive payment · {paymentCustomer?.name}</Modal.Header>
        <Modal.Body>
          <div className="space-y-3">
            {error && <Alert color="failure">{error}</Alert>}
            <p className="text-sm">Outstanding across {paymentCustomer?.invoices.filter((invoice) => invoice.outstanding > 0).length || 0} sessions: <strong>{money(paymentCustomer?.outstanding || 0)}</strong></p>
            <div><Label>Amount received (INR)</Label><TextInput type="number" min="0.01" max={paymentCustomer?.outstanding} step="0.01" value={receiptAmount} onChange={(e) => setReceiptAmount(e.target.value)} /></div>
            <div><Label>Payment method</Label><Select value={receiptMethod} onChange={(e) => setReceiptMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option></Select></div>
            <p className="text-xs text-bodytext">The receipt will be allocated oldest outstanding session first. Each session keeps its own bill and payment history.</p>
          </div>
        </Modal.Body>
        <Modal.Footer><Button onClick={recordReceipt} disabled={busy}>Record receipt</Button><Button color="light" onClick={() => setPaymentCustomer(null)}>Cancel</Button></Modal.Footer>
      </Modal>
    </section>
  );
}
