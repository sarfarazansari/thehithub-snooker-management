import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tableSessions } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { fnbOrders } from '@/schema/fnb';
import { payments } from '@/schema/payments';
import { customers } from '@/schema/customers';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getTaxSettings } from '@/lib/tax-server';
import { calculateTax } from '@/lib/tax';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sessionId = Number((await params).id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) return NextResponse.json({ error: 'Invalid session id' }, { status: 400 });

  try {
    const body = await request.json();
    const startTime = new Date(body.startTime);
    const endTime = new Date(body.endTime);
    const customerId = body.customerId ? Number(body.customerId) : null;
    const customerName = String(body.customerName || 'Walk-in Customer').trim();
    const customerPhone = String(body.customerPhone || '').trim() || null;
    const payerName = String(body.payerName || customerName).trim();
    const payerPhone = String(body.payerPhone || customerPhone || '').trim() || null;
    const packageId = body.pricingPackageId || null;

    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) || endTime <= startTime) {
      return NextResponse.json({ error: 'End time must be after start time' }, { status: 400 });
    }
    if (!customerName) return NextResponse.json({ error: 'Player name is required' }, { status: 400 });

    const [target] = await db.select().from(tableSessions)
      .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'pending_review')))
      .limit(1);
    if (!target) return NextResponse.json({ error: 'Pending session not found or already finalized' }, { status: 404 });

    if (customerId) {
      const [customer] = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
      if (!customer) return NextResponse.json({ error: 'Selected customer does not exist' }, { status: 400 });
    }

    const duration = Math.max(1, Math.ceil((endTime.getTime() - startTime.getTime()) / 60000));
    let selectedPackage = null;
    if (packageId) {
      const [found] = await db.select().from(pricingPackages).where(eq(pricingPackages.id, packageId)).limit(1);
      if (!found) return NextResponse.json({ error: 'Selected pricing package does not exist' }, { status: 400 });
      selectedPackage = found;
    }

    const [orders, taxSettings] = await Promise.all([
      db.select().from(fnbOrders).where(and(eq(fnbOrders.sessionId, sessionId), eq(fnbOrders.status, 'pending'))),
      getTaxSettings(),
    ]);
    const fnbTotal = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const rateType = selectedPackage?.category || target.durationType || 'hourly';
    const rate = rateType === 'per_minute'
      ? Number(selectedPackage?.perMinuteRate || 0)
      : Number(selectedPackage?.hourlyRate || 0);
    if (rate <= 0) return NextResponse.json({ error: 'The selected package has no valid rate' }, { status: 400 });

    const elapsedMs = endTime.getTime() - startTime.getTime();
    const billableUnits = rateType === 'per_minute'
      ? Math.floor(elapsedMs / 60000) + (elapsedMs % 60000 > 30000 ? 1 : 0)
      : Math.ceil(duration / 60);
    const tableCost = billableUnits * rate;
    const tableTax = calculateTax(tableCost, taxSettings, true);
    const fnbTax = calculateTax(fnbTotal, taxSettings, false);
    const taxAmount = tableTax + fnbTax;
    const totalAmount = tableCost + fnbTotal + taxAmount;
    const transactionNumber = `TXN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const created = await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(tableSessions)
        .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'pending_review')))
        .limit(1);
      if (!locked) throw new Error('ALREADY_FINALIZED');

      const [invoice] = await tx.insert(payments).values({
        transactionNumber, customerName, customerPhone, customerId,
        tableAmount: tableCost.toFixed(2), fnbAmount: fnbTotal.toFixed(2),
        discountAmount: '0.00', taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2), paymentMethods: null,
        staffId: target.staffId, status: 'pending',
        amount: totalAmount.toFixed(2), currency: 'INR', paymentMethod: null,
        createdAt: new Date(), updatedAt: new Date(),
      }).returning();

      const [updated] = await tx.update(tableSessions).set({
        startTime, endTime, actualDuration: duration,
        originalDuration: target.originalDuration ?? duration,
        pricingPackageId: packageId, durationType: rateType,
        customerName, customerPhone, customerId, payerName, payerPhone,
        totalCost: totalAmount.toFixed(2), paymentId: invoice.id, status: 'completed',
      }).where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'pending_review'))).returning();
      if (!updated) throw new Error('ALREADY_FINALIZED');

      if (orders.length) {
        await tx.update(fnbOrders).set({ paymentId: invoice.id, status: 'billed' })
          .where(and(eq(fnbOrders.sessionId, sessionId), eq(fnbOrders.status, 'pending')));
      }
      return invoice;
    });

    return NextResponse.json({
      ...created,
      billing: { duration, tableCost, fnbTotal, tableTax, fnbTax, taxAmount, totalAmount, billableUnits, rate, rateType },
      message: 'Session finalized. Amount remains outstanding until a receipt is recorded.',
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'ALREADY_FINALIZED') {
      return NextResponse.json({ error: 'Session was already finalized' }, { status: 409 });
    }
    console.error('Failed to finalize session:', error);
    return NextResponse.json({ error: 'Failed to finalize session' }, { status: 500 });
  }
}
