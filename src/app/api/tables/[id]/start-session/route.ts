import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tables, tableSessions } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { systemSettings } from '@/schema/settings';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { MAX_SESSION_DURATION_MINUTES } from '@/lib/deferred-billing';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const tableId = parseInt(id);
    const body = await request.json();
    const { customerName, plannedDuration, mode = 'open', durationType = 'hourly', pricingPackageId } = body as { customerName: string; plannedDuration?: number; mode?: 'open' | 'planned'; durationType?: 'hourly' | 'per_minute'; pricingPackageId?: string };

    if (!customerName) {
      return NextResponse.json({ error: 'Customer name is required' }, { status: 400 });
    }
    if (mode === 'planned' && (plannedDuration == null || Number.isNaN(Number(plannedDuration)))) {
      return NextResponse.json({ error: 'Planned duration is required for planned mode' }, { status: 400 });
    }
    if (mode === 'planned' && (!Number.isInteger(Number(plannedDuration)) || Number(plannedDuration) <= 0 || Number(plannedDuration) > MAX_SESSION_DURATION_MINUTES)) {
      return NextResponse.json({ error: 'Planned session duration must be between 1 minute and 6 hours' }, { status: 400 });
    }
    if (!pricingPackageId) {
      return NextResponse.json({ error: 'Pricing package is required' }, { status: 400 });
    }

    // Fetch pricing package to determine duration type
    const pricingPackage = await db.select().from(pricingPackages)
      .where(eq(pricingPackages.id, pricingPackageId))
      .limit(1);

    if (pricingPackage.length === 0) {
      return NextResponse.json({ error: 'Pricing package not found' }, { status: 400 });
    }

    // Check if table exists and is available
    const table = await db.select().from(tables)
      .where(and(eq(tables.id, tableId), eq(tables.isActive, true)))
      .limit(1);

    if (table.length === 0) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    if (table[0].status !== 'available') {
      return NextResponse.json({ 
        error: 'Table is not available' 
      }, { status: 400 });
    }

    // Determine duration type based on pricing package category
    const sessionDurationType = pricingPackage[0].category === 'per_minute' ? 'per_minute' : 'hourly';

    // Get staff ID from session, then default staff setting, then fallback to 1
    let staffId = (session as any)?.staffId || (session?.user as any)?.staffId;
    if (!staffId) {
      const defaultStaffSetting = await db.select().from(systemSettings)
        .where(and(eq(systemSettings.key, 'default_staff_id'), eq(systemSettings.isActive, true)))
        .limit(1);
      const defaultId = defaultStaffSetting[0]?.value;
      staffId = (defaultId && defaultId !== '0') ? parseInt(defaultId) : 1;
    }
    
    // Claim the table and create its active session atomically. Pending billing
    // sessions do not affect the physical table's availability.
    const newSession = await db.transaction(async (tx) => {
      const [claimedTable] = await tx.update(tables)
        .set({ status: 'occupied', updatedAt: new Date() })
        .where(and(eq(tables.id, tableId), eq(tables.status, 'available'), eq(tables.isActive, true)))
        .returning();
      if (!claimedTable) throw new Error('TABLE_NOT_AVAILABLE');

      const [existingActive] = await tx.select().from(tableSessions)
        .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.status, 'active')))
        .limit(1);
      if (existingActive) throw new Error('ACTIVE_SESSION_EXISTS');

      const [created] = await tx.insert(tableSessions).values({
        tableId,
        customerName,
        startTime: new Date(),
        plannedDuration: mode === 'planned' ? parseInt(String(plannedDuration)) : 0,
        durationType: sessionDurationType,
        pricingPackageId,
        status: 'active',
        staffId,
      }).returning();
      return created;
    });

    return NextResponse.json(newSession, { status: 201 });
  } catch (error) {
    if (error instanceof Error && (error.message === 'TABLE_NOT_AVAILABLE' || error.message === 'ACTIVE_SESSION_EXISTS')) {
      return NextResponse.json({ error: 'Table is not available' }, { status: 409 });
    }
    console.error('Failed to start session:', error);
    return NextResponse.json({ error: 'Failed to start session' }, { status: 500 });
  }
} 