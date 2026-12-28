"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  LineChart,
  Line,
} from "recharts";
import {
  IconRefresh,
  IconCalendar,
  IconCurrencyRupee,
  IconReceipt,
  IconWallet,
  IconClock,
  IconUsers,
  IconTable,
  IconChartBar,
  IconActivity,
  IconArrowUpRight,
} from "@tabler/icons-react";
import DefaultSpinner from "@/components/ui-components/Spinner/DefaultSpinner";

type AnalyticsPayload = {
  period: { from: string; to: string };
  summary: {
    totalBilled: number;
    collected: number;
    outstanding: number;
    transactions: number;
    paidTransactions: number;
    pendingTransactions: number;
  };
  dailyTrend: Array<{ date: string; billed: number; collected: number }>;
  tableDailyTrend: Array<{ tableId: number; date: string; billed: number; collected: number }>;
  tableRevenue: Array<{ tableId: number; tableName: string; revenue: number; sessions: number; hours: number }>;
  activeSessions: Array<{
    id: number;
    tableId: number;
    tableName: string | null;
    customerName: string;
    startTime: string | null;
    totalCost: string | null;
    elapsedMinutes: number;
  }>;
  customerActivity: { uniqueCustomers: number; returningCustomers: number };
  recentTransactions: Array<{
    id: number;
    transactionNumber: string;
    customerName: string;
    totalAmount: number;
    status: string | null;
    amountReceived: number;
    sessionDate: string;
    tableNames: string[];
  }>;
};

type TabKey = "overview" | "revenue" | "tables" | "customers" | "sessions";
type Preset = "today" | "yesterday" | "7" | "30" | "90" | "month" | "custom";

const dateKey = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

const shiftDateKey = (key: string, days: number) => {
  const [year, month, day] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return [shifted.getUTCFullYear(), String(shifted.getUTCMonth() + 1).padStart(2, "0"), String(shifted.getUTCDate()).padStart(2, "0")].join("-");
};

const currency = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const shortCurrency = (value: number) => {
  const amount = Number(value) || 0;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
  return `₹${amount.toFixed(0)}`;
};

const dateLabel = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });

const dateTimeLabel = (value: string | null) => {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getRange = (preset: Preset, from: string, to: string) => {
  const today = new Date();
  const end = dateKey(today);
  if (preset === "custom") return { from, to };
  if (preset === "today") return { from: end, to: end };
  if (preset === "yesterday") {
    const yesterday = shiftDateKey(end, -1);
    return { from: yesterday, to: yesterday };
  }
  if (preset === "month") {
    return { from: dateKey(new Date(today.getFullYear(), today.getMonth(), 1)), to: end };
  }
  const days = Number(preset);
  return { from: shiftDateKey(end, -(days - 1)), to: end };
};

const StatCard = ({
  label,
  value,
  detail,
  icon: Icon,
  tone = "slate",
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ElementType;
  tone?: "slate" | "green" | "blue" | "amber";
}) => {
  const tones = {
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  };
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">{value}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{detail}</p>
        </div>
        <span className={`rounded-xl p-3 ${tones[tone]}`}><Icon size={21} /></span>
      </div>
    </div>
  );
};

const EmptyState = ({ message }: { message: string }) => (
  <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-dashed border-gray-300 px-5 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
    {message}
  </div>
);

export default function SnookerAnalyticsPage() {
  const { status } = useSession();
  const router = useRouter();
  const [preset, setPreset] = useState<Preset>("30");
  const [fromDate, setFromDate] = useState(() => shiftDateKey(dateKey(new Date()), -29));
  const [toDate, setToDate] = useState(() => dateKey(new Date()));
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const range = useMemo(() => getRange(preset, fromDate, toDate), [preset, fromDate, toDate]);

  const fetchAnalytics = useCallback(async () => {
    if (!range.from || !range.to || range.from > range.to) {
      setError("Choose a valid date range.");
      setLoading(false);
      return;
    }
    setRefreshing(true);
    setError("");
    try {
      const response = await fetch(`/api/dashboard/analytics?from=${range.from}&to=${range.to}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(response.status === 401 ? "Your session has expired. Please sign in again." : "Analytics could not be loaded.");
      }
      setData(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analytics could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [range.from, range.to]);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin");
  }, [status, router]);

  useEffect(() => {
    if (status === "authenticated") void fetchAnalytics();
  }, [status, fetchAnalytics]);

  const totalSessions = data?.tableRevenue.reduce((sum, table) => sum + table.sessions, 0) || 0;
  const totalPlayingHours = data?.tableRevenue.reduce((sum, table) => sum + table.hours, 0) || 0;
  const averageSessionMinutes = totalSessions ? Math.round((totalPlayingHours * 60) / totalSessions) : 0;
  const averageBill = data?.summary.transactions ? data.summary.totalBilled / data.summary.transactions : 0;
  const collectionRate = data?.summary.totalBilled
    ? (data.summary.collected / data.summary.totalBilled) * 100
    : 0;

  const tabs: Array<{ key: TabKey; label: string; icon: React.ElementType }> = [
    { key: "overview", label: "Overview", icon: IconChartBar },
    { key: "revenue", label: "Revenue", icon: IconCurrencyRupee },
    { key: "tables", label: "Tables", icon: IconTable },
    { key: "customers", label: "Customers", icon: IconUsers },
    { key: "sessions", label: "Sessions", icon: IconActivity },
  ];

  if (status === "loading" || (loading && !data)) {
    return <div className="flex h-72 items-center justify-center"><DefaultSpinner /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> THE HIT HUB · BUSINESS INTELLIGENCE
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Snooker Analytics</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Understand revenue, collections, table performance and customer activity.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40">
            <label className="mb-1 block text-xs font-medium text-gray-500">Reporting period</label>
            <select value={preset} onChange={(event) => setPreset(event.target.value as Preset)} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-emerald-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="month">This month</option>
              <option value="custom">Custom range</option>
            </select>
          </div>
          {preset === "custom" && (
            <>
              <div><label className="mb-1 block text-xs font-medium text-gray-500">From</label><input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" /></div>
              <div><label className="mb-1 block text-xs font-medium text-gray-500">To</label><input type="date" value={toDate} min={fromDate || undefined} max={dateKey(new Date())} onChange={(event) => setToDate(event.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" /></div>
            </>
          )}
          <button onClick={() => void fetchAnalytics()} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200">
            <IconRefresh size={17} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Billed" value={currency(data?.summary.totalBilled || 0)} detail={`${data?.summary.transactions || 0} invoices in selected period`} icon={IconReceipt} tone="blue" />
        <StatCard label="Collected" value={currency(data?.summary.collected || 0)} detail={`${collectionRate.toFixed(1)}% of billed amount collected`} icon={IconWallet} tone="green" />
        <StatCard label="Outstanding" value={currency(data?.summary.outstanding || 0)} detail="Uncollected invoice balance" icon={IconCurrencyRupee} tone="amber" />
        <StatCard label="Snooker sessions" value={totalSessions.toLocaleString("en-IN")} detail={`${totalPlayingHours.toFixed(1)} playing hours · ${averageSessionMinutes} min average`} icon={IconClock} />
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-900">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)} className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition ${activeTab === key ? "bg-white text-emerald-700 shadow-sm dark:bg-gray-800 dark:text-emerald-300" : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"}`}>
            <Icon size={17} /> {label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm xl:col-span-2 dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><h2 className="font-semibold text-gray-900 dark:text-white">Billed vs collected</h2><p className="mt-1 text-xs text-gray-500">Invoices counted once by their associated session business date.</p></div>
              <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><IconChartBar size={19} /></span>
            </div>
            {data?.dailyTrend.length ? <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs><linearGradient id="billedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0f766e" stopOpacity={0.22} /><stop offset="95%" stopColor="#0f766e" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="date" tickFormatter={dateLabel} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={shortCurrency} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={54} />
                  <Tooltip labelFormatter={(label) => dateLabel(String(label))} formatter={(value) => currency(Number(value || 0))} />
                  <Area type="monotone" dataKey="billed" name="Billed" stroke="#0f766e" strokeWidth={2.5} fill="url(#billedFill)" />
                  <Area type="monotone" dataKey="collected" name="Collected" stroke="#2563eb" strokeWidth={2} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            </div> : <EmptyState message="No invoice activity in this date range." />}
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Business snapshot</h2>
            <p className="mt-1 text-xs text-gray-500">Selected period · {range.from} to {range.to}</p>
            <div className="mt-6 space-y-5">
              <div><div className="mb-2 flex justify-between text-sm"><span className="text-gray-500">Collection rate</span><strong className="text-gray-900 dark:text-white">{collectionRate.toFixed(1)}%</strong></div><div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, Math.max(0, collectionRate))}%` }} /></div></div>
              <div className="flex justify-between border-b border-gray-100 pb-4 dark:border-gray-700"><span className="text-sm text-gray-500">Average invoice</span><strong className="text-gray-900 dark:text-white">{currency(averageBill)}</strong></div>
              <div className="flex justify-between border-b border-gray-100 pb-4 dark:border-gray-700"><span className="text-sm text-gray-500">Paid invoices</span><strong className="text-emerald-600">{data?.summary.paidTransactions || 0}</strong></div>
              <div className="flex justify-between border-b border-gray-100 pb-4 dark:border-gray-700"><span className="text-sm text-gray-500">Pending / partial</span><strong className="text-amber-600">{data?.summary.pendingTransactions || 0}</strong></div>
              <div className="flex justify-between"><span className="text-sm text-gray-500">Unique customers</span><strong className="text-gray-900 dark:text-white">{data?.customerActivity.uniqueCustomers || 0}</strong></div>
            </div>
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm xl:col-span-3 dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-gray-900 dark:text-white">Table performance</h2><p className="mt-1 text-xs text-gray-500">Session charges and playing time by table. Invoice collection is shown separately above.</p></div><button onClick={() => setActiveTab("tables")} className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-300">View details <IconArrowUpRight className="inline" size={15} /></button></div>
            {data?.tableRevenue.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.tableRevenue.map((table) => <div key={table.tableId} className="rounded-xl border border-gray-100 p-4 dark:border-gray-700"><div className="flex items-center justify-between"><span className="font-medium text-gray-900 dark:text-white">{table.tableName}</span><span className="text-xs text-gray-500">{table.sessions} sessions</span></div><p className="mt-3 text-xl font-semibold text-gray-900 dark:text-white">{currency(table.revenue)}</p><p className="mt-1 text-xs text-gray-500">{table.hours.toFixed(1)} playing hours</p></div>)}
            </div> : <EmptyState message="No table sessions in this date range." />}
          </section>
        </div>
      )}

      {activeTab === "revenue" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <StatCard label="Total billed" value={currency(data?.summary.totalBilled || 0)} detail="Invoice face value, excluding failed and cancelled invoices" icon={IconReceipt} tone="blue" />
            <StatCard label="Amount collected" value={currency(data?.summary.collected || 0)} detail="Receipt allocations and completed legacy payments" icon={IconWallet} tone="green" />
            <StatCard label="Pending balance" value={currency(data?.summary.outstanding || 0)} detail="Billed less collected" icon={IconCurrencyRupee} tone="amber" />
          </div>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Daily collection trend</h2><p className="mt-1 text-xs text-gray-500">Billed and collected amounts grouped by session date.</p>
            {data?.dailyTrend.length ? <div className="mt-4 h-80"><ResponsiveContainer width="100%" height="100%"><LineChart data={data.dailyTrend}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" /><XAxis dataKey="date" tickFormatter={dateLabel} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tickFormatter={shortCurrency} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={55} /><Tooltip labelFormatter={(label) => dateLabel(String(label))} formatter={(value) => currency(Number(value || 0))} /><Line type="monotone" dataKey="billed" name="Billed" stroke="#0f766e" strokeWidth={2.5} dot={false} /><Line type="monotone" dataKey="collected" name="Collected" stroke="#2563eb" strokeWidth={2.5} dot={false} /></LineChart></ResponsiveContainer></div> : <EmptyState message="No revenue data for this period." />}
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Recent invoices</h2>
            <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b text-xs uppercase text-gray-500"><tr><th className="py-3 pr-4">Date</th><th className="py-3 pr-4">Customer</th><th className="py-3 pr-4">Table(s)</th><th className="py-3 pr-4 text-right">Billed</th><th className="py-3 pr-4 text-right">Collected</th><th className="py-3 text-right">Status</th></tr></thead><tbody>{data?.recentTransactions.map((invoice) => <tr key={invoice.id} className="border-b border-gray-100 last:border-0 dark:border-gray-700"><td className="py-3 pr-4 whitespace-nowrap">{dateLabel(invoice.sessionDate)}</td><td className="py-3 pr-4 font-medium text-gray-900 dark:text-white">{invoice.customerName}</td><td className="py-3 pr-4 text-gray-500">{invoice.tableNames.join(", ") || "—"}</td><td className="py-3 pr-4 text-right">{currency(invoice.totalAmount)}</td><td className="py-3 pr-4 text-right">{currency(invoice.amountReceived)}</td><td className="py-3 text-right"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${invoice.status === "completed" ? "bg-emerald-50 text-emerald-700" : invoice.status === "partial" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>{invoice.status || "unknown"}</span></td></tr>)}</tbody></table>{!data?.recentTransactions.length && <EmptyState message="No invoices found." />}</div>
          </section>
        </div>
      )}

      {activeTab === "tables" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm xl:col-span-2 dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Session charges by table</h2><p className="mt-1 text-xs text-gray-500">Sum of non-cancelled session charges in the selected period; this is not cash collection.</p>
            {data?.tableRevenue.length ? <div className="mt-4 h-[360px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.tableRevenue} layout="vertical" margin={{ left: 12, right: 20 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" /><XAxis type="number" tickFormatter={shortCurrency} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="tableName" width={90} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value) => currency(Number(value || 0))} /><Bar dataKey="revenue" name="Session charges" fill="#0f766e" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer></div> : <EmptyState message="No table sessions in this date range." />}
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Table breakdown</h2>
            <div className="mt-4 space-y-4">{data?.tableRevenue.map((table) => <div key={table.tableId} className="border-b border-gray-100 pb-4 last:border-0 dark:border-gray-700"><div className="flex justify-between gap-3"><strong className="text-sm text-gray-900 dark:text-white">{table.tableName}</strong><strong className="text-sm">{currency(table.revenue)}</strong></div><div className="mt-2 grid grid-cols-2 gap-2 text-xs text-gray-500"><span>{table.sessions} sessions</span><span className="text-right">{table.hours.toFixed(1)} hours</span><span>{table.sessions ? currency(table.revenue / table.sessions) : currency(0)} / session</span><span className="text-right">{table.sessions ? Math.round((table.hours * 60) / table.sessions) : 0} min avg</span></div></div>)}{!data?.tableRevenue.length && <EmptyState message="No tables found." />}</div>
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm xl:col-span-3 dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Table-wise billed and collected</h2><p className="mt-1 text-xs text-gray-500">Invoice totals are distributed across linked sessions by each session's charge, avoiding duplicate counting when one invoice covers multiple tables.</p>
            {data?.tableDailyTrend.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead className="border-b text-xs uppercase text-gray-500"><tr><th className="py-3 text-left">Date</th><th className="py-3 text-left">Table</th><th className="py-3 text-right">Billed share</th><th className="py-3 text-right">Collected share</th></tr></thead><tbody>{data.tableDailyTrend.slice().sort((a,b)=>b.date.localeCompare(a.date)).map((row,index)=><tr key={`${row.tableId}-${row.date}-${index}`} className="border-b border-gray-100 dark:border-gray-700"><td className="py-3">{dateLabel(row.date)}</td><td className="py-3">{data.tableRevenue.find((table)=>table.tableId===row.tableId)?.tableName || `Table ${row.tableId}`}</td><td className="py-3 text-right">{currency(row.billed)}</td><td className="py-3 text-right">{currency(row.collected)}</td></tr>)}</tbody></table></div> : <EmptyState message="No linked invoice allocations for table-wise analysis." />}
          </section>
        </div>
      )}

      {activeTab === "customers" && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <StatCard label="Unique customers" value={(data?.customerActivity.uniqueCustomers || 0).toLocaleString("en-IN")} detail="Customers with sessions in this date range" icon={IconUsers} tone="blue" />
          <StatCard label="Returning customers" value={(data?.customerActivity.returningCustomers || 0).toLocaleString("en-IN")} detail="More than one session in this selected period" icon={IconActivity} tone="green" />
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:col-span-2 dark:border-gray-700 dark:bg-gray-800">
            <h2 className="font-semibold text-gray-900 dark:text-white">Customer activity</h2>
            <p className="mt-1 text-sm text-gray-500">These counts are based on snooker sessions recorded in the selected period. They are not lifetime customer totals.</p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900"><p className="text-xs text-gray-500">First-time / one-visit share</p><p className="mt-2 text-2xl font-semibold">{Math.max(0, (data?.customerActivity.uniqueCustomers || 0) - (data?.customerActivity.returningCustomers || 0))}</p></div>
              <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900"><p className="text-xs text-gray-500">Repeat customers</p><p className="mt-2 text-2xl font-semibold">{data?.customerActivity.returningCustomers || 0}</p></div>
              <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900"><p className="text-xs text-gray-500">Repeat customer share</p><p className="mt-2 text-2xl font-semibold">{data?.customerActivity.uniqueCustomers ? ((data.customerActivity.returningCustomers / data.customerActivity.uniqueCustomers) * 100).toFixed(1) : "0.0"}%</p></div>
            </div>
          </section>
        </div>
      )}

      {activeTab === "sessions" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <StatCard label="Sessions" value={totalSessions.toLocaleString("en-IN")} detail="Non-cancelled sessions in selected period" icon={IconActivity} />
            <StatCard label="Playing time" value={`${totalPlayingHours.toFixed(1)} hrs`} detail="Recorded actual duration; active sessions use elapsed time" icon={IconClock} tone="blue" />
            <StatCard label="Average session" value={`${averageSessionMinutes} min`} detail="Playing hours divided by session count" icon={IconCalendar} tone="green" />
          </div>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-gray-900 dark:text-white">Currently active sessions</h2><p className="mt-1 text-xs text-gray-500">Live snapshot, independent of the selected reporting period.</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{data?.activeSessions.length || 0} active</span></div>
            {data?.activeSessions.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{data.activeSessions.map((session) => <div key={session.id} className="rounded-xl border border-gray-100 p-4 dark:border-gray-700"><div className="flex items-center justify-between"><strong className="text-gray-900 dark:text-white">{session.tableName || `Table ${session.tableId}`}</strong><span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">In play</span></div><p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{session.customerName}</p><div className="mt-3 flex justify-between text-xs text-gray-500"><span>Started {dateTimeLabel(session.startTime)}</span><strong>{session.elapsedMinutes} min</strong></div></div>)}</div> : <EmptyState message="No active sessions right now." />}
          </section>
        </div>
      )}

      <p className="text-xs text-gray-400">Reporting timezone: Asia/Kolkata · Currency: INR · Data is loaded on demand; this page does not auto-refresh.</p>
    </div>
  );
}
