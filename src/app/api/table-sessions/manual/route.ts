import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { calculateTax } from '@/lib/tax';
import { getTaxSettings } from '@/lib/tax-server';
import { customers } from '@/schema/customers';
import { payments } from '@/schema/payments';
import { paymentAllocations, paymentReceipts } from '@/schema/payment-receipts';
import { pricingPackages } from '@/schema/pricing-packages';
import { tables, tableSessions } from '@/schema/tables';
import { calculateSessionCharge, calculateAdjustedBill } from '@/lib/deferred-billing';

export async function POST(request: NextRequest) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    const tableId = Number(body.tableId);
    const customerId = body.customerId ? Number(body.customerId) : null;
    const customerName = String(body.customerName || '').trim();
    const customerPhone = String(body.customerPhone || '').trim() || null;
    const payerName = String(body.payerName || customerName).trim();
    const payerPhone = String(body.payerPhone || customerPhone || '').trim() || null;
    const packageId = String(body.pricingPackageId || '');
    const startTime = new Date(body.startTime);
    const endTime = new Date(body.endTime);
    const amountReceived = Number(body.amountReceived || 0);
    const method = String(body.paymentMethod || 'cash');
    const requestKey = String(body.requestKey || '');

    if (!Number.isInteger(tableId) || tableId <= 0 || !packageId || !customerName) {
      return NextResponse.json({ error: 'Table, pricing package and player name are required' }, { status: 400 });
    }
    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) || endTime <= startTime) {
      return NextResponse.json({ error: 'End time must be after start time' }, { status: 400 });
    }
    if (endTime > new Date()) return NextResponse.json({ error: 'Session end cannot be in the future' }, { status: 400 });
    if (customerName.length > 100 || (customerPhone && customerPhone.length > 20) ||
      payerName.length > 100 || (payerPhone && payerPhone.length > 20)) {
      return NextResponse.json({ error: 'Player or payer details exceed the allowed length' }, { status: 400 });
    }
    if (body.customerId && (!Number.isInteger(customerId) || Number(customerId) <= 0)) {
      return NextResponse.json({ error: 'Invalid customer selection' }, { status: 400 });
    }
    if (!Number.isFinite(amountReceived) || amountReceived < 0) {
      return NextResponse.json({ error: 'Received amount must be zero or greater' }, { status: 400 });
    }
    if (!['cash', 'upi', 'card', 'bank_transfer'].includes(method)) {
      return NextResponse.json({ error: 'Invalid payment method' }, { status: 400 });
    }
    if (!/^[a-zA-Z0-9-]{8,36}$/.test(requestKey)) {
      return NextResponse.json({ error: 'Invalid request key' }, { status: 400 });
    }

    const transactionNumber = `OFFLINE-${requestKey}`;
    const [existingInvoice] = await db.select().from(payments)
      .where(eq(payments.transactionNumber, transactionNumber)).limit(1);
    if (existingInvoice) {
      const [existingSession] = await db.select().from(tableSessions)
        .where(eq(tableSessions.paymentId, existingInvoice.id)).limit(1);
      return NextResponse.json({ invoice: existingInvoice, session: existingSession, duplicate: true });
    }

    const [table] = await db.select().from(tables)
      .where(and(eq(tables.id, tableId), eq(tables.isActive, true))).limit(1);
    if (!table) return NextResponse.json({ error: 'Selected table does not exist' }, { status: 400 });

    const [pricingPackage] = await db.select().from(pricingPackages)
      .where(and(eq(pricingPackages.id, packageId), eq(pricingPackages.isActive, true))).limit(1);
    if (!pricingPackage) return NextResponse.json({ error: 'Selected pricing package does not exist' }, { status: 400 });

    if (customerId) {
      const [customer] = await db.select().from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.isActive, true))).limit(1);
      if (!customer) return NextResponse.json({ error: 'Selected customer does not exist' }, { status: 400 });
    }

    const charge = calculateSessionCharge(startTime, endTime, pricingPackage);
    const taxSettings = await getTaxSettings();
    const taxAmount = calculateTax(charge.tableCost, taxSettings, true);
    const calculatedAmount = charge.tableCost + taxAmount;
    const adjustment = calculateAdjustedBill(calculatedAmount, body);
    const totalAmount = adjustment.totalAmount;
    if (amountReceived > totalAmount + 0.01) {
      return NextResponse.json({ error: 'Received amount cannot exceed the session bill' }, { status: 400 });
    }

    const now = new Date();
    const created = await db.transaction(async (tx) => {
      const [invoice] = await tx.insert(payments).values({
        transactionNumber,
        transactionId: transactionNumber,
        midtransOrderId: transactionNumber,
        customerName,
        customerPhone,
        customerId,
        tableAmount: charge.tableCost.toFixed(2),
        fnbAmount: '0.00',
        discountAmount: adjustment.discountAmount.toFixed(2),
        calculatedAmount: adjustment.calculatedAmount.toFixed(2),
        roundOffAmount: adjustment.roundOffAmount.toFixed(2),
        manualOverrideAmount: adjustment.manualOverrideAmount === null ? null : adjustment.manualOverrideAmount.toFixed(2),
        adjustmentReason: adjustment.adjustmentReason,
        taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        paymentMethods: amountReceived > 0 ? JSON.stringify([{ type: method, amount: amountReceived }]) : null,
        status: amountReceived >= totalAmount - 0.01 ? 'success' : amountReceived > 0 ? 'partial' : 'pending',
        amount: totalAmount.toFixed(2),
        currency: 'INR',
        paymentMethod: amountReceived > 0 ? method : null,
        createdAt: endTime,
        updatedAt: now,
      }).returning();

      const [session] = await tx.insert(tableSessions).values({
        tableId,
        customerName,
        customerPhone,
        customerId,
        payerName,
        payerPhone,
        startTime,
        endTime,
        plannedDuration: 0,
        actualDuration: charge.durationMinutes,
        originalDuration: charge.durationMinutes,
        durationType: charge.rateType,
        pricingPackageId: packageId,
        totalCost: totalAmount.toFixed(2),
        status: 'completed',
        paymentId: invoice.id,
        createdAt: endTime,
      }).returning();

      let receipt = null;
      if (amountReceived > 0) {
        const [newReceipt] = await tx.insert(paymentReceipts).values({
          receiptNumber: `RCP-OFF-${requestKey}`,
          customerId,
          amount: amountReceived.toFixed(2),
          method,
          notes: 'Payment recorded with offline session entry',
          receivedAt: endTime,
          createdAt: now,
        }).returning();
        await tx.insert(paymentAllocations).values({
          receiptId: newReceipt.id,
          paymentId: invoice.id,
          amount: amountReceived.toFixed(2),
        });
        receipt = newReceipt;
      }

      return { invoice, session, receipt };
    });

    return NextResponse.json({
      ...created,
      billing: { duration: charge.durationMinutes, billableDurationMinutes: charge.billableDurationMinutes, minimumBillableMinutes: charge.minimumBillableMinutes, tableCost: charge.tableCost, taxAmount, ...adjustment },
      message: 'Offline snooker session recorded successfully',
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('End time') || error.message.includes('Session duration') || error.message.includes('Discount') || error.message.includes('Round-off') || error.message.includes('overrid') || error.message.includes('reason is required') || error.message.includes('negative') || error.message.includes('Calculated amount'))) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Failed to record offline snooker session:', error);
    return NextResponse.json({ error: 'Failed to record offline session' }, { status: 500 });
  }
}
