import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { payments } from '@/schema/payments';
import { paymentAllocations, paymentReceipts } from '@/schema/payment-receipts';
import { eq, inArray } from 'drizzle-orm';
import { auth } from '@/lib/auth';

export async function POST(request: NextRequest) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    const amount = Number(body.amount);
    const method = String(body.method || 'cash');
    const allocations = (Array.isArray(body.allocations) ? body.allocations : [])
      .map((item: any) => ({ paymentId: Number(item.paymentId), amount: Number(item.amount) }));
    if (!Number.isFinite(amount) || amount <= 0 || !allocations.length ||
      allocations.some((item: any) => !Number.isInteger(item.paymentId) || !Number.isFinite(item.amount) || item.amount <= 0)) {
      return NextResponse.json({ error: 'A positive amount and valid invoice allocations are required' }, { status: 400 });
    }
    if (new Set(allocations.map((item: any) => item.paymentId)).size !== allocations.length) {
      return NextResponse.json({ error: 'Each invoice can appear only once in an allocation' }, { status: 400 });
    }
    const allocatedTotal = allocations.reduce((sum: number, item: any) => sum + item.amount, 0);
    if (Math.abs(allocatedTotal - amount) > 0.01) return NextResponse.json({ error: 'Allocated amounts must equal the receipt amount' }, { status: 400 });

    const receipt = await db.transaction(async (tx) => {
      const invoiceIds = allocations.map((item: any) => item.paymentId);
      const invoices = await tx.select().from(payments).where(inArray(payments.id, invoiceIds)).for('update');
      if (invoices.length !== invoiceIds.length) throw new Error('INVOICE_NOT_FOUND');
      const customerIds = new Set(invoices.map((invoice) => invoice.customerId).filter((id): id is number => id !== null));
      if (customerIds.size > 1 || (body.customerId && [...customerIds].some((id) => id !== Number(body.customerId)))) {
        throw new Error('CUSTOMER_MISMATCH');
      }
      const existing = await tx.select().from(paymentAllocations).where(inArray(paymentAllocations.paymentId, invoiceIds));
      for (const allocation of allocations) {
        const invoice = invoices.find((item) => item.id === allocation.paymentId)!;
        const allocated = existing.filter((item) => item.paymentId === allocation.paymentId).reduce((sum, item) => sum + Number(item.amount), 0);
        const received = allocated || (invoice.status === 'success' ? Number(invoice.totalAmount) : 0);
        if (invoice.status === 'cancelled' || invoice.status === 'failed' || allocation.amount > Number(invoice.totalAmount) - received + 0.01) throw new Error('ALLOCATION_EXCEEDS_DUE');
      }
      const [newReceipt] = await tx.insert(paymentReceipts).values({
        receiptNumber: `RCP-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        customerId: body.customerId ? Number(body.customerId) : [...customerIds][0] || null,
        amount: amount.toFixed(2), method,
        reference: body.reference || null, notes: body.notes || null,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
      }).returning();
      for (const allocation of allocations) {
        await tx.insert(paymentAllocations).values({
          receiptId: newReceipt.id, paymentId: allocation.paymentId, amount: allocation.amount.toFixed(2),
        });
        const invoice = invoices.find((item) => item.id === allocation.paymentId)!;
        const prior = existing.filter((item) => item.paymentId === allocation.paymentId).reduce((sum, item) => sum + Number(item.amount), 0);
        await tx.update(payments).set({
          status: prior + allocation.amount >= Number(invoice.totalAmount) - 0.01 ? 'success' : 'partial',
          paymentMethod: invoice.paymentMethod && invoice.paymentMethod !== method ? 'multiple' : method,
          updatedAt: new Date(),
        }).where(eq(payments.id, allocation.paymentId));
      }
      return newReceipt;
    });
    return NextResponse.json(receipt, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'INVOICE_NOT_FOUND') return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    if (code === 'CUSTOMER_MISMATCH') return NextResponse.json({ error: 'A receipt can settle invoices for only one customer' }, { status: 400 });
    if (code === 'ALLOCATION_EXCEEDS_DUE') return NextResponse.json({ error: 'Allocation exceeds the outstanding balance' }, { status: 400 });
    console.error('Failed to record receipt:', error);
    return NextResponse.json({ error: 'Failed to record receipt' }, { status: 500 });
  }
}
