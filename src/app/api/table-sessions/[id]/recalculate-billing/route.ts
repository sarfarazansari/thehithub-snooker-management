import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tables, tableSessions } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { fnbOrders, fnbOrderItems, fnbItems } from '@/schema/fnb';
import { payments } from '@/schema/payments';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getTaxSettings } from '@/lib/tax-server';
import { calculateTax } from '@/lib/tax';
import { calculateSessionCharge } from '@/lib/deferred-billing';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const sessionId = parseInt(id);
    const body = await request.json();
    const { actualDuration } = body;

    if (!Number.isInteger(actualDuration) || actualDuration <= 0 || actualDuration > 360) {
      return NextResponse.json({ error: 'Session duration must be between 1 minute and 6 hours' }, { status: 400 });
    }

    if (typeof actualDuration !== 'number') {
      return NextResponse.json({
        error: 'Actual duration is required'
      }, { status: 400 });
    }

    // Find the completed session
    const targetSession = await db.select().from(tableSessions)
      .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.status, 'completed')))
      .limit(1);

    if (targetSession.length === 0) {
      return NextResponse.json({
        error: 'Completed session not found'
      }, { status: 404 });
    }

    const sessionData = targetSession[0];
    const tableId = sessionData.tableId;

    // Get pricing package for rates (mirrors end-session logic)
    let pricingPackage;
    if (sessionData.pricingPackageId) {
      const packageResult = await db.select().from(pricingPackages)
        .where(eq(pricingPackages.id, sessionData.pricingPackageId))
        .limit(1);
      pricingPackage = packageResult[0];
    }

    // Fallback to table rates
    const table = await db.select().from(tables).where(eq(tables.id, tableId)).limit(1);
    const tableData = table[0];

    // Derive billing type from package (locked to package)
    let durationType: string;
    if (pricingPackage) {
      durationType = pricingPackage.category;
    } else {
      durationType = sessionData.durationType || (tableData.perMinuteRate ? 'per_minute' : 'hourly');
    }

    const effectiveDurationType = durationType === 'per_minute' ? 'per_minute' : 'hourly';
    const sessionStart = new Date(sessionData.startTime);
    const sessionEnd = new Date(sessionStart.getTime() + Math.max(1, Math.ceil(actualDuration)) * 60_000);
    const sessionCharge = calculateSessionCharge(sessionStart, sessionEnd, {
      category: effectiveDurationType,
      hourlyRate: pricingPackage?.hourlyRate ?? tableData.hourlyRate,
      perMinuteRate: pricingPackage?.perMinuteRate ?? tableData.perMinuteRate,
      minimumBillableMinutes: pricingPackage?.minimumBillableMinutes ?? 0,
    });
    const tableCost = sessionCharge.tableCost;
    const billingDetails = {
      type: effectiveDurationType,
      rate: sessionCharge.rate,
      actualMinutes: sessionCharge.durationMinutes,
      billableMinutes: sessionCharge.billableDurationMinutes,
      billableHours: effectiveDurationType === 'hourly' ? sessionCharge.billableUnits : undefined,
      packageName: pricingPackage?.name,
    };

    // Get F&B orders for this table (pending or already linked to session's payment)
    let fnbOrdersForTable;
    if (sessionData.paymentId) {
      fnbOrdersForTable = await db.select().from(fnbOrders)
        .where(and(
          eq(fnbOrders.tableId, tableId),
          eq(fnbOrders.paymentId, sessionData.paymentId)
        ));
    } else {
      fnbOrdersForTable = await db.select().from(fnbOrders)
        .where(and(
          eq(fnbOrders.tableId, tableId),
          eq(fnbOrders.status, 'pending')
        ));
    }

    // Fetch item details for each F&B order
    const fnbOrdersWithItems = await Promise.all(
      fnbOrdersForTable.map(async (order) => {
        const items = await db
          .select({
            id: fnbOrderItems.id,
            itemName: fnbItems.name,
            quantity: fnbOrderItems.quantity,
            unitPrice: fnbOrderItems.unitPrice,
            subtotal: fnbOrderItems.subtotal,
          })
          .from(fnbOrderItems)
          .leftJoin(fnbItems, eq(fnbOrderItems.itemId, fnbItems.id))
          .where(eq(fnbOrderItems.orderId, order.id));
        return { ...order, items };
      })
    );

    // Calculate total F&B cost
    const fnbTotalCost = fnbOrdersForTable.reduce((total, order) => {
      return total + parseFloat(order.total);
    }, 0);

    // Calculate tax
    const taxSettings = await getTaxSettings();
    const tableTax = calculateTax(tableCost, taxSettings, true);
    const fnbTax = calculateTax(fnbTotalCost, taxSettings, false);
    const totalTaxAmount = tableTax + fnbTax;
    const subtotal = tableCost + fnbTotalCost;
    const totalCost = subtotal + totalTaxAmount;

    // Update the session with new duration and cost
    const updatedSession = await db.update(tableSessions)
      .set({
        actualDuration,
        durationType,
        totalCost: totalCost.toFixed(2),
      })
      .where(eq(tableSessions.id, sessionId))
      .returning();

    // Update the associated payment record if it exists
    if (sessionData.paymentId) {
      await db.update(payments)
        .set({
          totalAmount: totalCost.toFixed(2),
          tableAmount: tableCost.toFixed(2),
          fnbAmount: fnbTotalCost.toFixed(2),
          taxAmount: totalTaxAmount.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(payments.id, sessionData.paymentId));
    }

    return NextResponse.json({
      session: updatedSession[0],
      billing: {
        actualDuration,
        originalDuration: sessionData.originalDuration,
        billingDetails,
        tableCost,
        fnbTotalCost,
        subtotal,
        tableTax,
        fnbTax,
        totalTaxAmount,
        totalCost,
        fnbOrders: fnbOrdersWithItems,
        taxSettings
      },
      message: 'Billing recalculated successfully'
    });
  } catch (error) {
    console.error('Error recalculating billing:', error);
    return NextResponse.json({ error: 'Failed to recalculate billing' }, { status: 500 });
  }
}
