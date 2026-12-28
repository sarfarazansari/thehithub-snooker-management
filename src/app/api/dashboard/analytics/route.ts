import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { payments } from '@/schema/payments';
import { paymentAllocations } from '@/schema/payment-receipts';
import { tableSessions, tables } from '@/schema/tables';
import { and, eq, inArray, notExists, or, sql } from 'drizzle-orm';
import { auth } from '@/lib/auth';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const params = request.nextUrl.searchParams;
    const endDate = params.get('to') || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const startDate = params.get('from') || endDate;
    if (!datePattern.test(startDate) || !datePattern.test(endDate) || startDate > endDate) {
      return NextResponse.json({ error: 'Invalid date range' }, { status: 400 });
    }

    // Session dates are the business date used by the Transactions screen (Asia/Kolkata).
    const sessionConditions = [
      sql`DATE(${tableSessions.startTime}) BETWEEN ${startDate}::date AND ${endDate}::date`,
    ];

    const sessionRows = await db.select({
      id: tableSessions.id,
      tableId: tableSessions.tableId,
      tableName: tables.name,
      customerName: tableSessions.customerName,
      customerPhone: tableSessions.customerPhone,
      customerId: tableSessions.customerId,
      startTime: sql<string>`to_char(${tableSessions.startTime}, 'YYYY-MM-DD\"T\"HH24:MI:SS') || '+05:30'`,
      endTime: sql<string | null>`CASE WHEN ${tableSessions.endTime} IS NULL THEN NULL ELSE to_char(${tableSessions.endTime}, 'YYYY-MM-DD\"T\"HH24:MI:SS') || '+05:30' END`,
      actualDuration: tableSessions.actualDuration,
      totalCost: tableSessions.totalCost,
      paymentId: tableSessions.paymentId,
      status: tableSessions.status,
    }).from(tableSessions)
      .leftJoin(tables, eq(tableSessions.tableId, tables.id))
      .where(and(...sessionConditions))
      .orderBy(tableSessions.startTime);

    const linkedPaymentIds = Array.from(new Set(sessionRows.map(row => row.paymentId).filter((id): id is number => id !== null)));
    const invoiceConditions: any[] = [];
    if (linkedPaymentIds.length) invoiceConditions.push(inArray(payments.id, linkedPaymentIds));
    // Include standalone invoices only when no session is linked to them.
    invoiceConditions.push(and(
      sql`DATE(${payments.createdAt}) BETWEEN ${startDate}::date AND ${endDate}::date`,
      notExists(db.select({ id: tableSessions.id }).from(tableSessions).where(eq(tableSessions.paymentId, payments.id)))
    ));

    const invoiceRows = await db.select({
      id: payments.id,
      transactionNumber: payments.transactionNumber,
      customerName: payments.customerName,
      totalAmount: payments.totalAmount,
      status: payments.status,
      createdAt: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM-DD\"T\"HH24:MI:SS') || '+05:30'`,
      paymentMethod: payments.paymentMethod,
    }).from(payments).where(or(...invoiceConditions));

    const invoiceIds = invoiceRows.map(row => row.id);
    const allocationRows = invoiceIds.length
      ? await db.select({
          paymentId: paymentAllocations.paymentId,
          amount: sql<string>`COALESCE(SUM(CAST(${paymentAllocations.amount} AS NUMERIC)), 0)::text`,
        }).from(paymentAllocations)
          .where(inArray(paymentAllocations.paymentId, invoiceIds))
          .groupBy(paymentAllocations.paymentId)
      : [];
    const allocatedByPayment = new Map(allocationRows.map(row => [row.paymentId, Number(row.amount) || 0]));

    const sessionsByPayment = new Map<number, typeof sessionRows>();
    for (const row of sessionRows) {
      if (row.paymentId !== null) {
        const existing = sessionsByPayment.get(row.paymentId) || [];
        existing.push(row);
        sessionsByPayment.set(row.paymentId, existing);
      }
    }

    const invoices = invoiceRows.map(invoice => {
      const allocated = allocatedByPayment.get(invoice.id) || 0;
      const collected = allocated || (invoice.status === 'completed' || invoice.status === 'success' ? Number(invoice.totalAmount) : 0);
      const billed = Number(invoice.totalAmount) || 0;
      return {
        ...invoice,
        totalAmount: billed,
        amountReceived: collected,
        outstandingAmount: Math.max(0, billed - collected),
        sessionDate: sessionsByPayment.get(invoice.id)?.[0]?.startTime
          ? sessionsByPayment.get(invoice.id)![0].startTime.slice(0, 10)
          : (invoice.createdAt || new Date().toISOString()).slice(0, 10),
      };
    });

    const eligibleInvoices = invoices.filter(invoice => !['failed', 'cancelled'].includes(invoice.status || ''));
    const summary = {
      totalBilled: eligibleInvoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0),
      collected: eligibleInvoices.reduce((sum, invoice) => sum + invoice.amountReceived, 0),
      outstanding: eligibleInvoices.reduce((sum, invoice) => sum + invoice.outstandingAmount, 0),
      transactions: eligibleInvoices.length,
      paidTransactions: eligibleInvoices.filter(invoice => invoice.status === 'completed').length,
      pendingTransactions: eligibleInvoices.filter(invoice => invoice.status === 'pending' || invoice.status === 'partial').length,
    };

    const tableMap = new Map<number, { tableId: number; tableName: string; revenue: number; sessions: number; hours: number }>();
    const activeTables = await db.select({ id: tables.id, name: tables.name }).from(tables).where(eq(tables.isActive, true));
    activeTables.forEach(table => tableMap.set(table.id, { tableId: table.id, tableName: table.name, revenue: 0, sessions: 0, hours: 0 }));
    const dailyMap = new Map<string, { date: string; billed: number; collected: number }>();
    for (const row of sessionRows) {
      if (row.status === 'cancelled') continue;
      const name = row.tableName || `Table ${row.tableId}`;
      const table = tableMap.get(row.tableId) || { tableId: row.tableId, tableName: name, revenue: 0, sessions: 0, hours: 0 };
      table.revenue += Number(row.totalCost) || 0;
      table.sessions += 1;
      const elapsedMinutes = row.status === 'active' ? Math.max(0, Math.floor((Date.now() - new Date(row.startTime).getTime()) / 60000)) : 0;
      table.hours += (Number(row.actualDuration) || elapsedMinutes) / 60;
      tableMap.set(row.tableId, table);
    }
    // Club-wide trend counts each invoice once. Table trend allocates each invoice
    // across its linked sessions by session charge, so multi-table invoices are not duplicated.
    const tableDailyMap = new Map<string, { tableId: number; date: string; billed: number; collected: number }>();
    for (const invoice of eligibleInvoices) {
      const day = invoice.sessionDate;
      const bucket = dailyMap.get(day) || { date: day, billed: 0, collected: 0 };
      bucket.billed += invoice.totalAmount;
      bucket.collected += invoice.amountReceived;
      dailyMap.set(day, bucket);
    }

    const allLinkedSessions = linkedPaymentIds.length
      ? await db.select({
          paymentId: tableSessions.paymentId,
          tableId: tableSessions.tableId,
          startDate: sql<string>`to_char(${tableSessions.startTime}, 'YYYY-MM-DD')`,
          totalCost: tableSessions.totalCost,
          status: tableSessions.status,
        }).from(tableSessions).where(inArray(tableSessions.paymentId, linkedPaymentIds))
      : [];
    const allSessionsByPayment = new Map<number, typeof allLinkedSessions>();
    for (const row of allLinkedSessions) {
      if (row.paymentId === null || row.status === 'cancelled') continue;
      const rows = allSessionsByPayment.get(row.paymentId) || [];
      rows.push(row);
      allSessionsByPayment.set(row.paymentId, rows);
    }
    for (const invoice of eligibleInvoices) {
      const linked = allSessionsByPayment.get(invoice.id) || [];
      if (!linked.length) continue;
      const weights = linked.map(row => Math.max(0, Number(row.totalCost) || 0));
      const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
      linked.forEach((row, index) => {
        if (row.startDate < startDate || row.startDate > endDate) return;
        const share = totalWeight > 0 ? weights[index] / totalWeight : 1 / linked.length;
        const key = `${row.tableId}:${row.startDate}`;
        const bucket = tableDailyMap.get(key) || { tableId: row.tableId, date: row.startDate, billed: 0, collected: 0 };
        bucket.billed += invoice.totalAmount * share;
        bucket.collected += invoice.amountReceived * share;
        tableDailyMap.set(key, bucket);
      });
    }

    const activeSessions = await db.select({
      id: tableSessions.id,
      tableId: tableSessions.tableId,
      tableName: tables.name,
      customerName: tableSessions.customerName,
      startTime: sql<string>`to_char(${tableSessions.startTime}, 'YYYY-MM-DD\"T\"HH24:MI:SS') || '+05:30'`,
      totalCost: tableSessions.totalCost,
    }).from(tableSessions)
      .leftJoin(tables, eq(tableSessions.tableId, tables.id))
      .where(eq(tableSessions.status, 'active'));

    const customers = new Map<string, { name: string; visits: number }>();
    for (const row of sessionRows) {
      if (row.status === 'cancelled') continue;
      const key = row.customerId ? `id:${row.customerId}` : row.customerPhone ? `phone:${row.customerPhone}` : `name:${row.customerName.toLowerCase()}`;
      const current = customers.get(key) || { name: row.customerName, visits: 0 };
      current.visits += 1;
      customers.set(key, current);
    }

    const recentTransactions = [...eligibleInvoices]
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.id - a.id)
      .slice(0, 8)
      .map(invoice => ({
        id: invoice.id,
        transactionNumber: invoice.transactionNumber,
        customerName: invoice.customerName || 'Walk-in Customer',
        totalAmount: invoice.totalAmount,
        status: invoice.status,
        amountReceived: invoice.amountReceived,
        sessionDate: invoice.sessionDate,
        tableNames: Array.from(new Set((sessionsByPayment.get(invoice.id) || []).map(row => row.tableName).filter(Boolean))),
      }));

    return NextResponse.json({
      period: { from: startDate, to: endDate },
      summary,
      dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      tableDailyTrend: Array.from(tableDailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      tableRevenue: Array.from(tableMap.values()).sort((a, b) => b.revenue - a.revenue),
      activeSessions: activeSessions.map(row => ({
        ...row,
        startTime: row.startTime || null,
        elapsedMinutes: row.startTime ? Math.max(0, Math.floor((Date.now() - new Date(row.startTime).getTime()) / 60000)) : 0,
      })),
      customerActivity: {
        uniqueCustomers: customers.size,
        returningCustomers: Array.from(customers.values()).filter(customer => customer.visits > 1).length,
      },
      recentTransactions,
    });
  } catch (error) {
    console.error('Error fetching dashboard analytics:', error);
    return NextResponse.json({ error: 'Failed to fetch dashboard analytics' }, { status: 500 });
  }
}
