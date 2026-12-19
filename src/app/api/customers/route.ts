import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { customers } from '@/schema/customers';
import { tableSessions, tables } from '@/schema/tables';
import { payments } from '@/schema/payments';
import { paymentAllocations, paymentReceipts } from '@/schema/payment-receipts';
import { eq, desc } from 'drizzle-orm';
import { auth } from '@/lib/auth';

export async function GET() {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const rows = await db.select().from(customers).where(eq(customers.isActive, true)).orderBy(customers.name);
    const invoices = await db.select({
      customerId: payments.customerId, id: payments.id,
      transactionNumber: payments.transactionNumber, totalAmount: payments.totalAmount,
      status: payments.status, createdAt: payments.createdAt,
    }).from(payments).orderBy(desc(payments.createdAt));
    const allocations = await db.select().from(paymentAllocations);
    const receipts = await db.select().from(paymentReceipts).orderBy(desc(paymentReceipts.receivedAt));
    const sessions = await db.select({
      id: tableSessions.id, customerId: tableSessions.customerId, tableName: tables.name,
      startTime: tableSessions.startTime, endTime: tableSessions.endTime,
      totalCost: tableSessions.totalCost, payerName: tableSessions.payerName,
      payerPhone: tableSessions.payerPhone, status: tableSessions.status,
    }).from(tableSessions).leftJoin(tables, eq(tableSessions.tableId, tables.id));
    return NextResponse.json(rows.map((customer) => {
      const invoiceRows = invoices.filter((invoice) => invoice.customerId === customer.id && invoice.status !== 'cancelled' && invoice.status !== 'failed').map((invoice) => {
        const allocated = allocations.filter((allocation) => allocation.paymentId === invoice.id)
          .reduce((sum, allocation) => sum + Number(allocation.amount), 0);
        const received = allocated || (invoice.status === 'success' ? Number(invoice.totalAmount) : 0);
        return { ...invoice, received, outstanding: Math.max(0, Number(invoice.totalAmount) - received) };
      });
      return {
        ...customer,
        sessionCount: sessions.filter((item) => item.customerId === customer.id).length,
        sessions: sessions.filter((item) => item.customerId === customer.id),
        billed: invoiceRows.reduce((sum, invoice) => sum + Number(invoice.totalAmount), 0),
        received: invoiceRows.reduce((sum, invoice) => sum + invoice.received, 0),
        outstanding: invoiceRows.reduce((sum, invoice) => sum + invoice.outstanding, 0),
        invoices: invoiceRows,
        receipts: receipts.filter((receipt) => receipt.customerId === customer.id).map((receipt) => ({
          ...receipt,
          allocations: allocations.filter((allocation) => allocation.receiptId === receipt.id),
        })),
      };
    }));
  } catch (error) {
    console.error('Failed to load customer ledger:', error);
    return NextResponse.json({ error: 'Failed to load customer ledger' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim() || null;
    if (!name) return NextResponse.json({ error: 'Customer name is required' }, { status: 400 });
    const [customer] = await db.insert(customers).values({ name, phone, notes: body.notes || null }).returning();
    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    console.error('Failed to create customer:', error);
    return NextResponse.json({ error: 'Failed to create customer' }, { status: 500 });
  }
}
