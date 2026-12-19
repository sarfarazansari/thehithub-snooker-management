import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tableSessions, tables } from '@/schema/tables';
import { pricingPackages } from '@/schema/pricing-packages';
import { customers } from '@/schema/customers';
import { eq, desc } from 'drizzle-orm';
import { auth } from '@/lib/auth';

export async function GET() {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const pending = await db.select({
      id: tableSessions.id,
      tableId: tableSessions.tableId,
      tableName: tables.name,
      customerName: tableSessions.customerName,
      customerPhone: tableSessions.customerPhone,
      customerId: tableSessions.customerId,
      payerName: tableSessions.payerName,
      payerPhone: tableSessions.payerPhone,
      startTime: tableSessions.startTime,
      endTime: tableSessions.endTime,
      actualDuration: tableSessions.actualDuration,
      originalDuration: tableSessions.originalDuration,
      durationType: tableSessions.durationType,
      pricingPackageId: tableSessions.pricingPackageId,
      packageName: pricingPackages.name,
      customerRecordName: customers.name,
    }).from(tableSessions)
      .leftJoin(tables, eq(tableSessions.tableId, tables.id))
      .leftJoin(pricingPackages, eq(tableSessions.pricingPackageId, pricingPackages.id))
      .leftJoin(customers, eq(tableSessions.customerId, customers.id))
      .where(eq(tableSessions.status, 'pending_review'))
      .orderBy(desc(tableSessions.endTime));
    return NextResponse.json(pending);
  } catch (error) {
    console.error('Failed to load pending sessions:', error);
    return NextResponse.json({ error: 'Failed to load pending sessions' }, { status: 500 });
  }
}
