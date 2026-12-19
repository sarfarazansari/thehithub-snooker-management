import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tableSessions } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { fnbOrders } from '@/schema/fnb';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getTaxSettings } from '@/lib/tax-server';
import { calculateTax } from '@/lib/tax';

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
    const [session] = await db.select().from(tableSessions)
      .where(and(eq(tableSessions.id, id), eq(tableSessions.status, 'pending_review'))).limit(1);
    if (!session) return NextResponse.json({ error: 'Pending session not found' }, { status: 404 });
    const packageId = body.pricingPackageId || session.pricingPackageId;
    const [pkg] = packageId ? await db.select().from(pricingPackages).where(eq(pricingPackages.id, packageId)).limit(1) : [];
    if (!pkg) return NextResponse.json({ error: 'Select a valid pricing package' }, { status: 400 });
    const orders = await db.select().from(fnbOrders)
      .where(and(eq(fnbOrders.sessionId, id), eq(fnbOrders.status, 'pending')));
    const fnbTotal = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const elapsed = end.getTime() - start.getTime();
    const minutes = Math.max(1, Math.ceil(elapsed / 60000));
    const perMinute = pkg.category === 'per_minute';
    const rate = Number(perMinute ? pkg.perMinuteRate : pkg.hourlyRate);
    const units = perMinute
      ? Math.floor(elapsed / 60000) + (elapsed % 60000 > 30000 ? 1 : 0)
      : Math.ceil(minutes / 60);
    const tableCost = units * rate;
    const taxSettings = await getTaxSettings();
    const tableTax = calculateTax(tableCost, taxSettings, true);
    const fnbTax = calculateTax(fnbTotal, taxSettings, false);
    const taxAmount = tableTax + fnbTax;
    return NextResponse.json({
      duration: minutes, packageName: pkg.name, rate, rateType: pkg.category, billableUnits: units,
      tableCost, fnbTotal, subtotal: tableCost + fnbTotal, tableTax, fnbTax,
      taxAmount, totalAmount: tableCost + fnbTotal + taxAmount,
    });
  } catch (error) {
    console.error('Failed to preview session bill:', error);
    return NextResponse.json({ error: 'Failed to calculate bill preview' }, { status: 500 });
  }
}
