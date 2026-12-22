"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import CardBox from "@/components/shared/CardBox";
import { Badge, Button, Modal, TextInput, Label } from "flowbite-react";
import { IconUsers, IconSearch, IconPlus, IconRefresh, IconReceipt } from "@tabler/icons-react";
import DefaultSpinner from "@/components/ui-components/Spinner/DefaultSpinner";

type Customer = {
  id: number; name: string; phone: string | null; notes: string | null;
  sessionCount: number; billed: number; received: number; outstanding: number;
  sessions: Array<{ id: number; tableName: string | null; startTime: string; endTime: string | null; totalCost: string | null; status: string }>;
  fnbOrders: Array<{ id: number; orderNumber: string; tableName: string | null; total: string; status: string; createdAt: string; items: Array<{ id: number; itemName: string | null; quantity: number; subtotal: string }> }>;
  invoices: Array<{ id: number; transactionNumber: string; totalAmount: string; received: number; outstanding: number; status: string; createdAt: string }>;
  receipts: Array<{ id: number; receiptNumber: string; amount: string; method: string; reference: string | null; receivedAt: string }>;
};

const money = (value: number | string) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value || 0));
const dateTime = (value: string) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export default function CustomersPage() {
  const { status } = useSession();
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/customers");
      if (response.status === 401) { router.push("/auth/signin"); return; }
      if (!response.ok) throw new Error("Could not load customers.");
      setCustomers(await response.json());
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load customers."); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (status !== "loading") loadCustomers(); }, [status]);

  const filtered = useMemo(() => customers.filter((customer) =>
    customer.name.toLowerCase().includes(query.toLowerCase()) || (customer.phone || "").includes(query)
  ), [customers, query]);

  const totals = useMemo(() => customers.reduce((sum, customer) => ({
    billed: sum.billed + customer.billed, received: sum.received + customer.received,
    due: sum.due + customer.outstanding,
  }), { billed: 0, received: 0, due: 0 }), [customers]);

  const addCustomer = async () => {
    if (!name.trim()) return;
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, phone }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not add customer.");
      setShowAdd(false); setName(""); setPhone(""); await loadCustomers();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add customer."); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-white">Customers</h1><p className="text-sm text-gray-500">Customer accounts, snooker sessions and F&B expenses</p></div>
        <div className="flex gap-2">
          <Button color="light" onClick={loadCustomers}><IconRefresh className="mr-2 h-4 w-4" />Refresh</Button>
          <Button color="primary" onClick={() => setShowAdd(true)}><IconPlus className="mr-2 h-4 w-4" />Add customer</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <CardBox><p className="text-sm text-gray-500">Total billed</p><p className="mt-1 text-2xl font-bold">{money(totals.billed)}</p></CardBox>
        <CardBox><p className="text-sm text-gray-500">Total received</p><p className="mt-1 text-2xl font-bold text-green-600">{money(totals.received)}</p></CardBox>
        <CardBox><p className="text-sm text-gray-500">Outstanding</p><p className="mt-1 text-2xl font-bold text-red-600">{money(totals.due)}</p></CardBox>
      </div>

      <CardBox>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">Customer list</h2><p className="text-xs text-gray-500">{filtered.length} customers</p></div>
          <div className="relative w-full sm:w-72"><IconSearch className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><TextInput className="pl-8" placeholder="Search name or phone" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        </div>
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {loading ? <div className="py-12"><DefaultSpinner /></div> : filtered.length === 0 ? <div className="py-12 text-center text-sm text-gray-500"><IconUsers className="mx-auto mb-2 h-8 w-8" />No customers found.</div> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b text-xs uppercase text-gray-500"><tr><th className="px-3 py-3">Customer</th><th className="px-3 py-3">Sessions</th><th className="px-3 py-3 text-right">Billed</th><th className="px-3 py-3 text-right">Received</th><th className="px-3 py-3 text-right">Due</th><th className="px-3 py-3"> </th></tr></thead>
            <tbody className="divide-y">{filtered.map((customer) => <tr key={customer.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
              <td className="px-3 py-3"><p className="font-semibold">{customer.name}</p><p className="text-xs text-gray-500">{customer.phone || "No phone"}</p></td>
              <td className="px-3 py-3">{customer.sessionCount}</td><td className="px-3 py-3 text-right">{money(customer.billed)}</td><td className="px-3 py-3 text-right text-green-600">{money(customer.received)}</td><td className="px-3 py-3 text-right font-semibold">{money(customer.outstanding)}</td>
              <td className="px-3 py-3 text-right"><Button size="xs" color="light" onClick={() => setSelected(customer)}>View ledger</Button></td>
            </tr>)}</tbody>
          </table></div>
        )}
      </CardBox>

      <Modal show={showAdd} onClose={() => setShowAdd(false)} size="md">
        <Modal.Header>Add customer</Modal.Header><Modal.Body><div className="space-y-4"><div><Label value="Customer name *" /><TextInput value={name} onChange={(e) => setName(e.target.value)} required /></div><div><Label value="Phone number" /><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></div></div></Modal.Body>
        <Modal.Footer><Button onClick={addCustomer} disabled={!name.trim() || saving}>{saving ? "Saving..." : "Save customer"}</Button><Button color="light" onClick={() => setShowAdd(false)}>Cancel</Button></Modal.Footer>
      </Modal>

      <Modal show={!!selected} onClose={() => setSelected(null)} size="7xl">
        <Modal.Header>{selected?.name} — Customer ledger</Modal.Header>
        <Modal.Body>{selected && <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><p className="text-xs text-gray-500">Billed</p><p className="text-lg font-bold">{money(selected.billed)}</p></div>
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><p className="text-xs text-gray-500">Received</p><p className="text-lg font-bold text-green-600">{money(selected.received)}</p></div>
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><p className="text-xs text-gray-500">Outstanding</p><p className="text-lg font-bold text-red-600">{money(selected.outstanding)}</p></div>
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><p className="text-xs text-gray-500">Snooker sessions</p><p className="text-lg font-bold">{selected.sessionCount}</p></div>
          </div>
          <section><h3 className="mb-3 font-semibold">Snooker session history</h3>{selected.sessions.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Date</th><th className="p-2">Table</th><th className="p-2">Status</th><th className="p-2 text-right">Session cost</th></tr></thead><tbody>{selected.sessions.map((s) => <tr key={s.id} className="border-b"><td className="p-2">{dateTime(s.startTime)}</td><td className="p-2">{s.tableName || "—"}</td><td className="p-2"><Badge color={s.status === "completed" ? "success" : "gray"}>{s.status}</Badge></td><td className="p-2 text-right">{money(s.totalCost || 0)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-gray-500">No linked snooker sessions.</p>}</section>
          <section><h3 className="mb-3 font-semibold">F&B order history</h3>{selected.fnbOrders.length ? <div className="space-y-3">{selected.fnbOrders.map((order) => <div key={order.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold">{order.orderNumber} · {order.tableName || "Counter order"}</p><p className="text-xs text-gray-500">{dateTime(order.createdAt)}</p></div><div className="text-right"><Badge color={order.status === "paid" ? "success" : "warning"}>{order.status}</Badge><p className="mt-1 font-semibold">{money(order.total)}</p></div></div><div className="mt-2 text-sm text-gray-600">{order.items.map((item) => <p key={item.id}>{item.itemName || "Item"} × {item.quantity} — {money(item.subtotal)}</p>)}</div></div>)}</div> : <p className="text-sm text-gray-500">No linked F&B orders.</p>}</section>
          <section><h3 className="mb-3 font-semibold">Bills & payment status</h3>{selected.invoices.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Invoice</th><th className="p-2">Date</th><th className="p-2">Status</th><th className="p-2 text-right">Billed</th><th className="p-2 text-right">Received</th><th className="p-2 text-right">Due</th></tr></thead><tbody>{selected.invoices.map((invoice) => <tr key={invoice.id} className="border-b"><td className="p-2">{invoice.transactionNumber}</td><td className="p-2">{dateTime(invoice.createdAt)}</td><td className="p-2"><Badge color={invoice.outstanding <= 0 ? "success" : invoice.received > 0 ? "warning" : "failure"}>{invoice.outstanding <= 0 ? "Paid" : invoice.received > 0 ? "Partial" : "Unpaid"}</Badge></td><td className="p-2 text-right">{money(invoice.totalAmount)}</td><td className="p-2 text-right">{money(invoice.received)}</td><td className="p-2 text-right">{money(invoice.outstanding)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-gray-500">No linked invoices. Session/F&B entries without a customer-linked invoice are not included in account totals.</p>}</section>
          <section><h3 className="mb-3 font-semibold">Payment receipts</h3>{selected.receipts.length ? <div className="space-y-2">{selected.receipts.map((receipt) => <div key={receipt.id} className="flex flex-wrap justify-between gap-2 rounded border p-3 text-sm"><div><p className="font-medium">{receipt.receiptNumber} · {receipt.method}</p><p className="text-xs text-gray-500">{dateTime(receipt.receivedAt)}{receipt.reference ? " · " + receipt.reference : ""}</p></div><p className="font-semibold text-green-600">{money(receipt.amount)}</p></div>)}</div> : <p className="text-sm text-gray-500">No receipts recorded.</p>}</section>
        </div>}</Modal.Body><Modal.Footer><Button color="light" onClick={() => setSelected(null)}>Close</Button></Modal.Footer>
      </Modal>
    </div>
  );
}
