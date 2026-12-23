'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Label, Modal, Select, TextInput } from 'flowbite-react';

type TableOption = { id: number; name: string };
type PricingPackage = { id: string; name: string; category: string; hourlyRate: string | null; perMinuteRate: string | null; minimumBillableMinutes?: number | null };
type Customer = { id: number; name: string; phone: string | null };

function toLocalDateTime(value: Date) {
  const offset = value.getTimezoneOffset() * 60000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}

export default function ManualSessionEntry() {
  const [open, setOpen] = useState(false);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [packages, setPackages] = useState<PricingPackage[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tableId, setTableId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [startTime, setStartTime] = useState(() => toLocalDateTime(new Date(Date.now() - 60 * 60 * 1000)));
  const [endTime, setEndTime] = useState(() => toLocalDateTime(new Date()));
  const [amountReceived, setAmountReceived] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [roundOffAmount, setRoundOffAmount] = useState('0');
  const [manualOverrideAmount, setManualOverrideAmount] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadOptions = useCallback(async () => {
    const [tableResponse, packageResponse, customerResponse] = await Promise.all([
      fetch('/api/tables'),
      fetch('/api/pricing-packages?isActive=true'),
      fetch('/api/customers'),
    ]);
    if (tableResponse.ok) setTables(await tableResponse.json());
    if (packageResponse.ok) setPackages(await packageResponse.json());
    if (customerResponse.ok) setCustomers(await customerResponse.json());
  }, []);

  useEffect(() => { void loadOptions(); }, [loadOptions]);

  const resetForm = () => {
    setTableId('');
    setPackageId('');
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setPayerName('');
    setPayerPhone('');
    setStartTime(toLocalDateTime(new Date(Date.now() - 60 * 60 * 1000)));
    setEndTime(toLocalDateTime(new Date()));
    setAmountReceived('');
    setDiscountAmount('0'); setRoundOffAmount('0'); setManualOverrideAmount(''); setAdjustmentReason('');
    setPaymentMethod('cash');
    setError('');
  };

  const selectCustomer = (value: string) => {
    setCustomerId(value);
    const customer = customers.find((item) => String(item.id) === value);
    if (customer) {
      setCustomerName(customer.name);
      setCustomerPhone(customer.phone || '');
      setPayerName(customer.name);
      setPayerPhone(customer.phone || '');
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/table-sessions/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestKey: crypto.randomUUID(),
          tableId,
          pricingPackageId: packageId,
          customerId: customerId || null,
          customerName,
          customerPhone,
          payerName,
          payerPhone,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          amountReceived: amountReceived || 0,
          paymentMethod,
          discountAmount, roundOffAmount,
          manualOverrideAmount: manualOverrideAmount === '' ? null : manualOverrideAmount,
          adjustmentReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save offline session');
      setOpen(false);
      setSuccess(`Session recorded. Bill: ₹${Number(data.billing.totalAmount).toFixed(2)} · Received: ₹${Number(amountReceived || 0).toFixed(2)} · Due: ₹${Math.max(0, Number(data.billing.totalAmount) - Number(amountReceived || 0)).toFixed(2)}`);
      resetForm();
      await loadOptions();
      window.dispatchEvent(new Event('pending-sessions-refresh'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save offline session');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-lightborder bg-white p-4 shadow-sm dark:border-darkborder dark:bg-darkgray">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-dark dark:text-white">Offline session entry</h2>
          <p className="text-sm text-bodytext">Add snooker sessions that were recorded in the register while the system was unavailable.</p>
        </div>
        <Button onClick={() => { setError(''); setSuccess(''); setOpen(true); }}>Add offline session</Button>
      </div>
      {success && <Alert color="success" className="mt-3">{success}</Alert>}
      <Modal show={open} onClose={() => setOpen(false)} size="3xl">
        <Modal.Header>Record offline snooker session</Modal.Header>
        <Modal.Body>
          <div className="space-y-4">
            {error && <Alert color="failure">{error}</Alert>}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label value="Table" />
                <Select value={tableId} onChange={(e) => setTableId(e.target.value)} required>
                  <option value="">Select table</option>
                  {tables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
                </Select>
              </div>
              <div>
                <Label value="Pricing package" />
                <Select value={packageId} onChange={(e) => setPackageId(e.target.value)} required>
                  <option value="">Select pricing package</option>
                  {packages.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.category === 'per_minute' ? `₹${item.perMinuteRate}/min${Number(item.minimumBillableMinutes) > 0 ? ` · min ${item.minimumBillableMinutes} min` : ''}` : `₹${item.hourlyRate}/hour`}</option>)}
                </Select>
              </div>
              <div>
                <Label value="Registered customer (optional)" />
                <Select value={customerId} onChange={(e) => selectCustomer(e.target.value)}>
                  <option value="">Walk-in / not registered</option>
                  {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</option>)}
                </Select>
              </div>
              <div>
                <Label value="Player / customer name" />
                <TextInput value={customerName} onChange={(e) => setCustomerName(e.target.value)} required />
              </div>
              <div>
                <Label value="Player phone (optional)" />
                <TextInput value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
              </div>
              <div>
                <Label value="Payer name (optional)" />
                <TextInput value={payerName} onChange={(e) => setPayerName(e.target.value)} />
              </div>
              <div>
                <Label value="Payer phone (optional)" />
                <TextInput value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} />
              </div>
              <div>
                <Label value="Session start" />
                <TextInput type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
              </div>
              <div>
                <Label value="Session end" />
                <TextInput type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
              </div>
              <div>
                <Label value="Amount received (₹) · optional" />
                <TextInput type="number" min="0" step="0.01" value={amountReceived} onChange={(e) => setAmountReceived(e.target.value)} placeholder="0 if unpaid" />
              </div>
              <div>
                <Label value="Payment method" />
                <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank transfer</option>
                </Select>
              </div>
              <div>
                <Label value="Discount (₹)" />
                <TextInput type="number" min="0" step="0.01" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
              </div>
              <div>
                <Label value="Round-off (₹, +/-)" />
                <TextInput type="number" step="0.01" value={roundOffAmount} onChange={(e) => setRoundOffAmount(e.target.value)} />
              </div>
              <div>
                <Label value="Manual final amount (₹, optional)" />
                <TextInput type="number" min="0" step="0.01" value={manualOverrideAmount} onChange={(e) => setManualOverrideAmount(e.target.value)} placeholder="Leave blank to calculate" />
              </div>
              {(Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== '') && <div className="md:col-span-2">
                <Label value="Adjustment reason (required)" />
                <TextInput value={adjustmentReason} onChange={(e) => setAdjustmentReason(e.target.value)} placeholder="Reason for discount, round-off or override" />
              </div>}
            </div>
            <p className="text-xs text-bodytext">The bill is calculated using the selected package and current table-tax settings. This entry creates a completed session and does not occupy the table or include F&amp;B.</p>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button onClick={submit} disabled={busy || !tableId || !packageId || !customerName.trim() || !startTime || !endTime || ((Number(discountAmount) !== 0 || Number(roundOffAmount) !== 0 || manualOverrideAmount !== '') && !adjustmentReason.trim())}>{busy ? 'Saving…' : 'Save offline session'}</Button>
          <Button color="light" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
        </Modal.Footer>
      </Modal>
    </section>
  );
}
