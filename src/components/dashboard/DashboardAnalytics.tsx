"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Select, TextInput } from 'flowbite-react';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

type DashboardData = {
  period: { from: string; to: string };
  summary: {
    totalBilled: number; collected: number; outstanding: number;
    transactions: number; paidTransactions: number; pendingTransactions: number;
  };
  dailyTrend: Array<{ date: string; billed: number; collected: number }>;
  tableDailyTrend: Array<{ tableId: number; date: string; billed: number; collected: number }>;
  tableRevenue: Array<{ tableId: number; tableName: string; revenue: number; sessions: number; hours: number }>;
  activeSessions: Array<{ id: number; tableId: number; tableName: string | null; customerName: string; startTime: string | null; elapsedMinutes: number }>;
  customerActivity: { uniqueCustomers: number; returningCustomers: number };
  recentTransactions: Array<{
    id: number; transactionNumber: string; customerName: string; totalAmount: number;
    status: string; amountReceived: number; sessionDate: string; tableNames: string[];
  }>;
};

const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const shiftDay = (date: string, amount: number) => {
  const value = new Date(`${date}T12:00:00+05:30`);
  value.setDate(value.getDate() + amount);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(value);
};
const money = (value: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format(value || 0);
const dateLabel = (value: string) => new Date(`${value}T12:00:00+05:30`).toLocaleDateString('en-IN', {
  day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata',
});

export default function DashboardAnalytics() {
  const today = todayKey();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [tableId, setTableId] = useState('all');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/dashboard/analytics?from=${from}&to=${to}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to load dashboard analytics');
      setData(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const refreshInterval = window.setInterval(() => { fetchData(); }, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [from, to]);

  const selectedTable = useMemo(
    () => data?.tableRevenue.find(table => String(table.tableId) === tableId),
    [data, tableId],
  );
  const tableOptions = data?.tableRevenue || [];
  const chartTrend = useMemo(
    () => tableId === 'all'
      ? data?.dailyTrend || []
      : (data?.tableDailyTrend || []).filter(row => String(row.tableId) === tableId),
    [data, tableId],
  );
  const setPreset = (preset: string) => {
    const end = todayKey();
    setTo(end);
    if (preset === 'today') setFrom(end);
    if (preset === 'yesterday') { setFrom(shiftDay(end, -1)); setTo(shiftDay(end, -1)); }
    if (preset === '7') setFrom(shiftDay(end, -6));
    if (preset === '30') setFrom(shiftDay(end, -29));
    if (preset === 'month') setFrom(`${end.slice(0, 7)}-01`);
  };

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours ? `${hours}h ${mins}m` : `${mins}m`;
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Business overview</h2>
          <p className="text-sm text-gray-500">Invoice-based financials and session activity · Asia/Kolkata</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              ['Today', 'today'], ['Yesterday', 'yesterday'], ['Last 7 days', '7'],
              ['Last 30 days', '30'], ['This month', 'month'],
            ].map(([label, value]) => (
              <Button key={value} size="xs" color="light" onClick={() => setPreset(value)}>{label}</Button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
          <div><label className="mb-1 block text-xs text-gray-500">From</label><TextInput type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></div>
          <div><label className="mb-1 block text-xs text-gray-500">To</label><TextInput type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} /></div>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="py-8 text-center text-sm text-gray-500">Loading dashboard…</div>}

      {!loading && data && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Total billed', value: money(data.summary.totalBilled), note: `${data.summary.transactions} valid invoices`, tone: 'text-gray-900 dark:text-white' },
              { label: 'Collected', value: money(data.summary.collected), note: `${data.summary.paidTransactions} paid invoices`, tone: 'text-green-600' },
              { label: 'Outstanding', value: money(data.summary.outstanding), note: `${data.summary.pendingTransactions} pending / partial`, tone: 'text-amber-600' },
              { label: 'Transactions', value: String(data.summary.transactions), note: `${data.summary.paidTransactions} paid · ${data.summary.pendingTransactions} due`, tone: 'text-blue-600' },
            ].map(card => (
              <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
                <p className="text-sm text-gray-500">{card.label}</p>
                <p className={`mt-2 text-2xl font-bold ${card.tone}`}>{card.value}</p>
                <p className="mt-1 text-xs text-gray-500">{card.note}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 xl:col-span-2">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Billed vs collected</h3>
                  <p className="text-xs text-gray-500">
                    {tableId === 'all'
                      ? 'Club-wide invoices counted once by their associated session business date.'
                      : `Invoice billed and collected amounts allocated to ${selectedTable?.tableName || 'the selected table'} by linked session charges.`}
                  </p>
                </div>
                <Select sizing="sm" value={tableId} onChange={e => setTableId(e.target.value)} className="sm:max-w-48">
                  <option value="all">All tables</option>
                  {tableOptions.map(table => <option key={table.tableId} value={table.tableId}>{table.tableName}</option>)}
                </Select>
              </div>
              {chartTrend.length ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartTrend} margin={{ top: 8, right: 8, left: 4, bottom: 4 }} barGap={5}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={dateLabel}
                        tick={{ fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={18}
                      />
                      <YAxis
                        tickFormatter={value => Number(value) >= 1000 ? `₹${(Number(value) / 1000).toFixed(Number(value) % 1000 === 0 ? 0 : 1)}k` : `₹${Number(value)}`}
                        tick={{ fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={58}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                        formatter={(value, name) => [money(Number(value)), name]}
                        labelFormatter={label => dateLabel(String(label))}
                      />
                      <Legend verticalAlign="top" height={32} iconType="circle" />
                      <Bar dataKey="billed" name="Billed" fill="#64748b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="collected" name="Collected" fill="#16a34a" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="py-12 text-center text-sm text-gray-500">No invoice activity for this table in the selected period.</p>}
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <h3 className="font-semibold text-gray-900 dark:text-white">Customer activity</h3>
              <p className="mt-1 text-xs text-gray-500">Based on snooker sessions; repeat visitors have 2+ sessions in this period.</p>
              <div className="mt-5">
                <p className="text-sm text-gray-500">Unique customers</p>
                <p className="text-3xl font-bold text-gray-900 dark:text-white">{data.customerActivity.uniqueCustomers}</p>
              </div>
              <div className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-700">
                <p className="text-sm text-gray-500">Repeat visitors</p>
                <p className="text-2xl font-semibold text-green-600">{data.customerActivity.returningCustomers}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Table-wise revenue</h3>
                  <p className="text-xs text-gray-500">Table-session charges before invoice-level discounts; this is billed usage, not cash collected.</p>
                </div>
                <Select sizing="sm" value={tableId} onChange={e => setTableId(e.target.value)} className="sm:max-w-48">
                  <option value="all">All tables</option>
                  {tableOptions.map(table => <option key={table.tableId} value={table.tableId}>{table.tableName}</option>)}
                </Select>
              </div>
              {selectedTable ? (
                <div className="mb-3 rounded-lg bg-blue-50 p-3 dark:bg-blue-900/20">
                  <p className="text-sm text-blue-700 dark:text-blue-300">{selectedTable.tableName} revenue</p>
                  <p className="text-2xl font-bold text-blue-800 dark:text-blue-200">{money(selectedTable.revenue)}</p>
                  <p className="text-xs text-blue-700 dark:text-blue-300">{selectedTable.sessions} sessions · {selectedTable.hours.toFixed(1)} hours</p>
                </div>
              ) : null}
              <div className="space-y-3">
                {(tableId === 'all' ? tableOptions : tableOptions.filter(table => String(table.tableId) === tableId)).map(table => (
                  <div key={table.tableId}>
                    <div className="mb-1 flex justify-between gap-3 text-sm">
                      <span className="font-medium text-gray-800 dark:text-gray-200">{table.tableName}</span>
                      <span className="font-semibold text-gray-900 dark:text-white">{money(table.revenue)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                      <div className="h-full rounded-full bg-blue-500" style={{ width: `${data.tableRevenue[0]?.revenue ? table.revenue / data.tableRevenue[0].revenue * 100 : 0}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">{table.sessions} sessions · {table.hours.toFixed(1)} hrs</p>
                  </div>
                ))}
                {!tableOptions.length && <p className="py-8 text-center text-sm text-gray-500">No table sessions in this period.</p>}
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <div className="mb-3 flex items-center justify-between">
                <div><h3 className="font-semibold text-gray-900 dark:text-white">Active sessions</h3><p className="text-xs text-gray-500">Live occupancy · not limited by date filter</p></div>
                <Badge color="info">{data.activeSessions.length} active</Badge>
              </div>
              <div className="space-y-3">
                {data.activeSessions.map(active => (
                  <div key={active.id} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3 last:border-0 dark:border-gray-700">
                    <div className="min-w-0"><p className="font-medium text-gray-900 dark:text-white">{active.tableName || `Table ${active.tableId}`}</p><p className="truncate text-xs text-gray-500">{active.customerName}</p></div>
                    <div className="shrink-0 text-right"><p className="font-semibold text-gray-900 dark:text-white">{formatDuration(active.elapsedMinutes)}</p><p className="text-xs text-gray-500">elapsed</p></div>
                  </div>
                ))}
                {!data.activeSessions.length && <p className="py-8 text-center text-sm text-gray-500">No active sessions right now.</p>}
              </div>
              <div className="mt-3"><Link href="/tables" className="text-sm font-medium text-primary hover:underline">Manage tables →</Link></div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-center justify-between p-4">
              <div><h3 className="font-semibold text-gray-900 dark:text-white">Recent transactions</h3><p className="text-xs text-gray-500">Latest invoices in the selected period</p></div>
              <Link href="/transactions" className="text-sm font-medium text-primary hover:underline">View all →</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-700 dark:text-gray-300"><tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Table</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Billed</th><th className="px-4 py-3">Status</th></tr></thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {data.recentTransactions.map(transaction => (
                    <tr key={transaction.id}>
                      <td className="px-4 py-3"><p className="font-medium text-gray-900 dark:text-white">{transaction.customerName}</p><p className="text-xs text-gray-500">{transaction.transactionNumber}</p></td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{transaction.tableNames.join(', ') || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{dateLabel(transaction.sessionDate)}</td>
                      <td className="px-4 py-3 text-right font-medium text-gray-900 dark:text-white">{money(transaction.totalAmount)}</td>
                      <td className="px-4 py-3"><Badge color={transaction.status === 'completed' ? 'success' : transaction.status === 'partial' ? 'info' : 'warning'}>{transaction.status === 'completed' ? 'Paid' : transaction.status}</Badge></td>
                    </tr>
                  ))}
                  {!data.recentTransactions.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-500">No transactions in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
