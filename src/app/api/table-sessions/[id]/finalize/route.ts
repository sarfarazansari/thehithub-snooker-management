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
import { calculateSessionCharge, calculateAdjustedBill } from '@/lib/deferred-billing';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sessionId = Number((await params).id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) return NextResponse.json({ error: 'Invalid session id' }, { status: 400 });

  try {
    const body = await request.json();
    const startTime = new Date(body.startTime);
    const endTime = new Date(body.endTime);
    const customerId = body.customerId ? Number(body.customerId) : null;
    const customerName = String(body.customerName || '').trim();
    const customerPhone = String(body.customerPhone || '').trim() || null;
    const payerName = String(body.payerName || customerName).trim();
    const payerPhone = String(body.payerPhone || customerPhone || '').trim() || null;
    const packageId = String(body.pricingPackageId || '');

    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) || endTime <= startTime) {
      return NextResponse.json({ error: 'End time must be after start time' }, { status: 400 });
    }
    if (!customerName) return NextResponse.json({ error: 'Player name is required' }, { status: 400 });
    if (customerName.length > 100 || (customerPhone && customerPhone.length > 20) || payerName.length > 100 || (payerPhone && payerPhone.length > 20)) {
      return NextResponse.json({ error: 'Player and payer details exceed the allowed length' }, { status: 400 });
    }
    if (endTime > new Date()) return NextResponse.json({ error: 'End time cannot be in the future' }, { status: 400 });
    if (body.customerId && (!Number.isInteger(customerId) || Number(customerId) <= 0)) {
      return NextResponse.json({ error: 'Invalid customer selection' }, { status: 400 });
    }
    if (!packageId) return NextResponse.json({ error: 'Pricing package is required' }, { status: 400 });

    const [target] = await db.select().from(tableSessions)
      .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'pending_review')))
      .limit(1);
    if (!target) return NextResponse.json({ error: 'Pending session not found or already finalized' }, { status: 404 });

    if (customerId) {
      const [customer] = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
      if (!customer) return NextResponse.json({ error: 'Selected customer does not exist' }, { status: 400 });
    }

    const [selectedPackage] = await db.select().from(pricingPackages).where(eq(pricingPackages.id, packageId)).limit(1);
    if (!selectedPackage) return NextResponse.json({ error: 'Selected pricing package does not exist' }, { status: 400 });

    const [orders, taxSettings] = await Promise.all([
      db.select().from(fnbOrders).where(and(eq(fnbOrders.sessionId, sessionId), eq(fnbOrders.status, 'pending'))),
      getTaxSettings(),
    ]);
    const fnbTotal = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const charge = calculateSessionCharge(startTime, endTime, selectedPackage);
    const duration = charge.durationMinutes;
    const tableCost = charge.tableCost;
    const tableTax = calculateTax(tableCost, taxSettings, true);
    const fnbTax = calculateTax(fnbTotal, taxSettings, false);
    const taxAmount = tableTax + fnbTax;
    const calculatedAmount = tableCost + fnbTotal + taxAmount;
    const adjustment = calculateAdjustedBill(calculatedAmount, body);
    const totalAmount = adjustment.totalAmount;
    const transactionNumber = `TXN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const transactionId = `TXN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const midtransOrderId = `ORDER-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const created = await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(tableSessions)
        .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'pending_review')))
        .limit(1);
      if (!locked) throw new Error('ALREADY_FINALIZED');

      const [invoice] = await tx.insert(payments).values({
        transactionNumber, transactionId, midtransOrderId, customerName, customerPhone, customerId,
        tableAmount: tableCost.toFixed(2), fnbAmount: fnbTotal.toFixed(2),
        discountAmount: adjustment.discountAmount.toFixed(2),
        calculatedAmount: adjustment.calculatedAmount.toFixed(2),
        roundOffAmount: adjustment.roundOffAmount.toFixed(2),
        manualOverrideAmount: adjustment.manualOverrideAmount === null ? null : adjustment.manualOverrideAmount.toFixed(2),
        adjustmentReason: adjustment.adjustmentReason,
        taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2), paymentMethods: null,
        staffId: target.staffId, status: 'pending',
        amount: totalAmount.toFixed(2), currency: 'INR', paymentMethod: null,
        createdAt: new Date(), updatedAt: new Date(),
      }).returning();

      const [updated] = await tx.update(tableSessions).set({
        startTime, endTime, actualDuration: duration,
        originalDuration: target.originalDuration ?? duration,
        pricingPackageId: packageId, durationType: selectedPackage.category,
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
      billing: {
        duration, billableDurationMinutes: charge.billableDurationMinutes,
        minimumBillableMinutes: charge.minimumBillableMinutes,
        tableCost, fnbTotal, tableTax, fnbTax, taxAmount,
        ...adjustment, billableUnits: charge.billableUnits, rate: charge.rate, rateType: charge.rateType,
      },
      message: 'Session finalized. Amount remains outstanding until a receipt is recorded.',
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Pricing package') || error.message.includes('Session duration') || error.message.includes('Discount') || error.message.includes('Round-off') || error.message.includes('overrid') || error.message.includes('reason is required') || error.message.includes('negative') || error.message.includes('Calculated amount'))) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'ALREADY_FINALIZED') {
      return NextResponse.json({ error: 'Session was already finalized' }, { status: 409 });
    }
    console.error('Failed to finalize session:', error);
    return NextResponse.json({ error: 'Failed to finalize session' }, { status: 500 });
  }
}
