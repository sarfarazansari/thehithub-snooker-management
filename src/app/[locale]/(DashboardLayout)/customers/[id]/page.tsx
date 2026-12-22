"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Badge, Button, Select } from "flowbite-react";
import { IconArrowLeft, IconRefresh } from "@tabler/icons-react";
import CardBox from "@/components/shared/CardBox";
import DefaultSpinner from "@/components/ui-components/Spinner/DefaultSpinner";

type Customer = {
  id: number; name: string; phone: string | null; sessionCount: number;
  billed: number; received: number; outstanding: number;
  sessions: Array<{ id: number; tableName: string | null; startTime: string; endTime: string | null; totalCost: string | null; status: string }>;
  fnbOrders: Array<{ id: number; orderNumber: string; tableName: string | null; total: string; status: string; createdAt: string; items: Array<{ id: number; itemName: string | null; quantity: number; subtotal: string }> }>;
  invoices: Array<{ id: number; transactionNumber: string; totalAmount: string; received: number; outstanding: number; status: string; createdAt: string }>;
  receipts: Array<{ id: number; receiptNumber: string; amount: string; method: string; reference: string | null; receivedAt: string }>;
};
type Period = "this_month" | "last_month" | "3_months" | "6_months" | "this_year" | "financial_year" | "all" | "custom";
const money = (value: number | string) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value || 0));
const dateTime = (value: string) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const dateKey = (value: string) => new Date(value).getTime();

function getRange(period: Period, from: string, to: string) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  if (period === "this_month") return [start.getTime(), end.getTime()] as const;
  if (period === "last_month") return [new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), start.getTime()] as const;
  if (period === "3_months") return [new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime(), end.getTime()] as const;
  if (period === "6_months") return [new Date(now.getFullYear(), now.getMonth() - 5, 1).getTime(), end.getTime()] as const;
  if (period === "this_year") return [new Date(now.getFullYear(), 0, 1).getTime(), new Date(now.getFullYear() + 1, 0, 1).getTime()] as const;
  if (period === "financial_year") {
    const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return [new Date(year, 3, 1).getTime(), new Date(year + 1, 3, 1).getTime()] as const;
  }
  if (period === "custom") return [from ? new Date(from + "T00:00:00").getTime() : 0, to ? new Date(to + "T23:59:59").getTime() : Number.MAX_SAFE_INTEGER] as const;
  return [0, Number.MAX_SAFE_INTEGER] as const;
}

export default function CustomerLedgerPage() {
  const { id } = useParams<{ id: string }>();
  const { status } = useSession();
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<Period>("this_month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const loadCustomer = async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/customers?customerId=" + encodeURIComponent(id));
      if (response.status === 401) { router.push("/auth/signin"); return; }
      if (!response.ok) throw new Error("Could not load customer ledger.");
      const rows: Customer[] = await response.json();
      if (!rows.length) throw new Error("Customer not found.");
      setCustomer(rows[0]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load customer ledger."); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (status !== "loading" && id) loadCustomer(); }, [status, id]);

  const range = useMemo(() => getRange(period, from, to), [period, from, to]);
  const visible = useMemo(() => {
    if (!customer) return null;
    const inRange = (date: string) => dateKey(date) >= range[0] && dateKey(date) < range[1];
    const sessions = customer.sessions.filter((item) => inRange(item.startTime));
    const fnbOrders = customer.fnbOrders.filter((item) => inRange(item.createdAt));
    const invoices = customer.invoices.filter((item) => inRange(item.createdAt));
    const receipts = customer.receipts.filter((item) => inRange(item.receivedAt));
    return {
      sessions, fnbOrders, invoices, receipts,
      billed: invoices.reduce((sum, item) => sum + Number(item.totalAmount), 0),
      received: receipts.reduce((sum, item) => sum + Number(item.amount), 0),
      due: invoices.reduce((sum, item) => sum + Number(item.outstanding), 0),
    };
  }, [customer, range]);

  if (loading) return <div className="py-16"><DefaultSpinner /></div>;
  if (error || !customer || !visible) return <div className="space-y-4"><Button color="light" onClick={() => router.push("/customers")}><IconArrowLeft className="mr-2 h-4 w-4" />Customers</Button><p className="text-sm text-red-600">{error || "Customer not found."}</p></div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button color="light" size="sm" onClick={() => router.push("/customers")}><IconArrowLeft className="mr-1 h-4 w-4" />Back</Button>
          <div><h1 className="text-2xl font-bold text-gray-900 dark:text-white">{customer.name}</h1><p className="text-sm text-gray-500">{customer.phone || "No phone"} · Customer ledger</p></div>
        </div>
        <Button color="light" onClick={loadCustomer}><IconRefresh className="mr-2 h-4 w-4" />Refresh</Button>
      </div>

      <CardBox>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-52"><label className="mb-1 block text-sm font-medium">Period</label><Select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="this_month">This month</option><option value="last_month">Last month</option><option value="3_months">Last 3 months</option><option value="6_months">Last 6 months</option><option value="this_year">Calendar year</option><option value="financial_year">Financial year (Apr–Mar)</option><option value="all">All time</option><option value="custom">Custom date range</option>
          </Select></div>
          {period === "custom" && <><div><label className="mb-1 block text-sm font-medium">From</label><input type="date" className="rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-600" value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><label className="mb-1 block text-sm font-medium">To</label><input type="date" className="rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-600" value={to} onChange={(e) => setTo(e.target.value)} /></div></>}
        </div>
      </CardBox>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CardBox><p className="text-sm text-gray-500">Billed in period</p><p className="mt-1 text-2xl font-bold">{money(visible.billed)}</p></CardBox>
        <CardBox><p className="text-sm text-gray-500">Receipts in period</p><p className="mt-1 text-2xl font-bold text-green-600">{money(visible.received)}</p></CardBox>
        <CardBox><p className="text-sm text-gray-500">Invoice outstanding</p><p className="mt-1 text-2xl font-bold text-red-600">{money(visible.due)}</p></CardBox>
        <CardBox><p className="text-sm text-gray-500">Snooker sessions</p><p className="mt-1 text-2xl font-bold">{visible.sessions.length}</p></CardBox>
      </div>

      <CardBox><h2 className="mb-3 font-semibold">Snooker sessions ({visible.sessions.length})</h2>
        {visible.sessions.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">Date</th><th className="p-2">Table</th><th className="p-2">Status</th><th className="p-2 text-right">Session cost</th></tr></thead><tbody>{visible.sessions.map((s) => <tr key={s.id} className="border-b"><td className="p-2">{dateTime(s.startTime)}</td><td className="p-2">{s.tableName || "—"}</td><td className="p-2"><Badge color={s.status === "completed" ? "success" : "gray"}>{s.status}</Badge></td><td className="p-2 text-right">{money(s.totalCost || 0)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-gray-500">No sessions in this period.</p>}
      </CardBox>

      <CardBox><h2 className="mb-3 font-semibold">F&B orders ({visible.fnbOrders.length})</h2>
        {visible.fnbOrders.length ? <div className="space-y-3">{visible.fnbOrders.map((order) => <div key={order.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold">{order.orderNumber} · {order.tableName || "Counter order"}</p><p className="text-xs text-gray-500">{dateTime(order.createdAt)}</p></div><div className="text-right"><Badge color={order.status === "paid" ? "success" : "warning"}>{order.status}</Badge><p className="mt-1 font-semibold">{money(order.total)}</p></div></div><div className="mt-2 text-sm text-gray-600">{order.items.map((item) => <p key={item.id}>{item.itemName || "Item"} × {item.quantity} — {money(item.subtotal)}</p>)}</div></div>)}</div> : <p className="text-sm text-gray-500">No linked F&B orders in this period.</p>}
      </CardBox>

      <CardBox><h2 className="mb-3 font-semibold">Invoices ({visible.invoices.length})</h2>
        {visible.invoices.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-gray-500"><th className="p-2">Invoice</th><th className="p-2">Date</th><th className="p-2">Status</th><th className="p-2 text-right">Billed</th><th className="p-2 text-right">Received</th><th className="p-2 text-right">Due</th></tr></thead><tbody>{visible.invoices.map((invoice) => <tr key={invoice.id} className="border-b"><td className="p-2">{invoice.transactionNumber}</td><td className="p-2">{dateTime(invoice.createdAt)}</td><td className="p-2"><Badge color={invoice.outstanding <= 0 ? "success" : invoice.received > 0 ? "warning" : "failure"}>{invoice.outstanding <= 0 ? "Paid" : invoice.received > 0 ? "Partial" : "Unpaid"}</Badge></td><td className="p-2 text-right">{money(invoice.totalAmount)}</td><td className="p-2 text-right">{money(invoice.received)}</td><td className="p-2 text-right">{money(invoice.outstanding)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-gray-500">No invoices in this period.</p>}
      </CardBox>

      <CardBox><h2 className="mb-3 font-semibold">Payment receipts ({visible.receipts.length})</h2>
        {visible.receipts.length ? <div className="space-y-2">{visible.receipts.map((receipt) => <div key={receipt.id} className="flex flex-wrap justify-between gap-2 rounded border p-3 text-sm"><div><p className="font-medium">{receipt.receiptNumber} · {receipt.method}</p><p className="text-xs text-gray-500">{dateTime(receipt.receivedAt)}{receipt.reference ? " · " + receipt.reference : ""}</p></div><p className="font-semibold text-green-600">{money(receipt.amount)}</p></div>)}</div> : <p className="text-sm text-gray-500">No receipts in this period.</p>}
      </CardBox>
      <p className="text-xs text-gray-500">F&B order totals are shown for reference only. Invoice totals remain the source of billed amounts, so F&B is not added twice.</p>
    </div>
  );
}
