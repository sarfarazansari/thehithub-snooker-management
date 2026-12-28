import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tables, tableSessions } from '@/schema/tables';
import { fnbOrders } from '@/schema/fnb';
import { eq, and, gte, isNull } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { MAX_SESSION_DURATION_MINUTES } from '@/lib/deferred-billing';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!await auth()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const tableId = Number((await params).id);
  if (!Number.isInteger(tableId) || tableId <= 0) return NextResponse.json({ error: 'Invalid table id' }, { status: 400 });

  try {
    const endedSession = await db.transaction(async (tx) => {
      const [table] = await tx.select().from(tables)
        .where(and(eq(tables.id, tableId), eq(tables.status, 'occupied'))).limit(1);
      if (!table) throw new Error('NO_ACTIVE_SESSION');

      const [active] = await tx.select().from(tableSessions)
        .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.status, 'active'))).limit(1);
      if (!active) throw new Error('NO_ACTIVE_SESSION');

      const endTime = new Date();
      const calculatedDuration = Math.max(0, Math.floor((endTime.getTime() - new Date(active.startTime).getTime()) / 60000));
      if (calculatedDuration > MAX_SESSION_DURATION_MINUTES) throw new Error('SESSION_EXCEEDS_MAX_DURATION');
      const [updated] = await tx.update(tableSessions).set({
        endTime,
        actualDuration: active.actualDuration ?? calculatedDuration,
        originalDuration: active.originalDuration ?? calculatedDuration,
        status: 'pending_review',
      }).where(and(eq(tableSessions.id, active.id), eq(tableSessions.status, 'active'))).returning();
      if (!updated) throw new Error('SESSION_ALREADY_ENDED');

      await tx.update(fnbOrders).set({ sessionId: active.id }).where(and(
        eq(fnbOrders.tableId, tableId),
        eq(fnbOrders.status, 'pending'),
        isNull(fnbOrders.sessionId),
        gte(fnbOrders.createdAt, active.startTime)
      ));
      await tx.update(tables).set({ status: 'available', updatedAt: endTime }).where(eq(tables.id, tableId));
      return updated;
    });
    return NextResponse.json({ session: endedSession, message: 'Session ended. Table is available.' });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'SESSION_EXCEEDS_MAX_DURATION') {
      return NextResponse.json({ error: 'Session duration cannot exceed 6 hours. Correct the session start time before ending it.' }, { status: 400 });
    }
    if (code === 'NO_ACTIVE_SESSION' || code === 'SESSION_ALREADY_ENDED') {
      return NextResponse.json({ error: 'No active session found for this table' }, { status: 409 });
    }
    console.error('Failed to end session:', error);
    return NextResponse.json({ error: 'Failed to end session' }, { status: 500 });
  }
}
