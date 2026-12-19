import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tableSessions } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { fnbOrders } from '@/schema/fnb';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getTaxSettings } from '@/lib/tax-server';
import { calculateTax } from '@/lib/tax';
import { calculateSessionCharge } from '@/lib/deferred-billing';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const id = Number((await params).id);
    const body = await request.json();
    const start = new Date(body.startTime);
    const end = new Date(body.endTime);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      return NextResponse.json({ error: 'End time must be after start time' }, { status: 400 });
    }
    if (end > new Date()) return NextResponse.json({ error: 'End time cannot be in the future' }, { status: 400 });
    const [session] = await db.select().from(tableSessions)
      .where(and(eq(tableSessions.id, id), eq(tableSessions.status, 'pending_review'))).limit(1);
    if (!session) return NextResponse.json({ error: 'Pending session not found' }, { status: 404 });
    const packageId = body.pricingPackageId || session.pricingPackageId;
    const [pkg] = packageId ? await db.select().from(pricingPackages).where(eq(pricingPackages.id, packageId)).limit(1) : [];
    if (!pkg) return NextResponse.json({ error: 'Select a valid pricing package' }, { status: 400 });
    const orders = await db.select().from(fnbOrders)
      .where(and(eq(fnbOrders.sessionId, id), eq(fnbOrders.status, 'pending')));
    const fnbTotal = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const charge = calculateSessionCharge(start, end, pkg);
    const tableCost = charge.tableCost;
    const taxSettings = await getTaxSettings();
    const tableTax = calculateTax(tableCost, taxSettings, true);
    const fnbTax = calculateTax(fnbTotal, taxSettings, false);
    const taxAmount = tableTax + fnbTax;
    return NextResponse.json({
      duration: charge.durationMinutes, packageName: pkg.name, rate: charge.rate, rateType: charge.rateType, billableUnits: charge.billableUnits,
      tableCost, fnbTotal, subtotal: tableCost + fnbTotal, tableTax, fnbTax,
      taxAmount, totalAmount: tableCost + fnbTotal + taxAmount,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Pricing package')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Failed to preview session bill:', error);
    return NextResponse.json({ error: 'Failed to calculate bill preview' }, { status: 500 });
  }
}
