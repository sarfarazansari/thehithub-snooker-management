import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { tables, tableSessions } from '@/schema/tables';
import { fnbOrders } from '@/schema/fnb';
import { sql, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedDate = searchParams.get('date');
    const requestedDays = Number.parseInt(searchParams.get('days') || '7', 10);
    const days = Number.isFinite(requestedDays) && requestedDays > 0
      ? Math.min(requestedDays, 366)
      : 7;

    // Database timestamps are stored as India-local wall-clock values. Compare
    // calendar dates directly so UTC midnight cannot exclude today's sessions.
    const endDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const start = new Date(`${endDate}T00:00:00.000Z`);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const startDate = start.toISOString().slice(0, 10);

    const sessionDateRange = sql`DATE(${tableSessions.createdAt}) BETWEEN ${startDate}::date AND ${endDate}::date`;
    const fnbDateRange = sql`DATE(${fnbOrders.createdAt}) BETWEEN ${startDate}::date AND ${endDate}::date`;

    const tableStats = await db.select({
      totalTables: sql<number>`COUNT(DISTINCT ${tables.id})`,
      activeTables: sql<number>`COUNT(DISTINCT CASE WHEN ${tables.status} = 'occupied' THEN ${tables.id} END)`,
      availableTables: sql<number>`COUNT(DISTINCT CASE WHEN ${tables.status} = 'available' THEN ${tables.id} END)`,
    }).from(tables).where(eq(tables.isActive, true));

    const sessionStats = await db.select({
      totalSessions: sql<number>`COUNT(*)`,
      completedSessions: sql<number>`COUNT(CASE WHEN ${tableSessions.status} = 'completed' THEN 1 END)`,
      activeSessions: sql<number>`COUNT(CASE WHEN ${tableSessions.status} = 'active' THEN 1 END)`,
      avgDuration: sql<number>`AVG(${tableSessions.actualDuration})`,
      totalRevenue: sql<number>`COALESCE(SUM(${tableSessions.totalCost}), 0)`,
    }).from(tableSessions).where(sessionDateRange);

    const dailyBreakdown = await db.select({
      date: sql<string>`DATE(${tableSessions.createdAt})`,
      sessions: sql<number>`COUNT(*)`,
      revenue: sql<number>`COALESCE(SUM(${tableSessions.totalCost}), 0)`,
      avgDuration: sql<number>`AVG(${tableSessions.actualDuration})`,
    }).from(tableSessions)
      .where(sessionDateRange)
      .groupBy(sql`DATE(${tableSessions.createdAt})`)
      .orderBy(sql`DATE(${tableSessions.createdAt})`);

    const fnbStats = await db.select({
      totalOrders: sql<number>`COUNT(*)`,
      totalRevenue: sql<number>`COALESCE(SUM(${fnbOrders.total}), 0)`,
      avgOrderValue: sql<number>`AVG(${fnbOrders.total})`,
    }).from(fnbOrders).where(fnbDateRange);

    return NextResponse.json({
      period: { startDate, endDate, days },
      tables: tableStats[0] || { totalTables: 0, activeTables: 0, availableTables: 0 },
      sessions: sessionStats[0] || { totalSessions: 0, completedSessions: 0, activeSessions: 0, avgDuration: 0, totalRevenue: 0 },
      fnb: fnbStats[0] || { totalOrders: 0, totalRevenue: 0, avgOrderValue: 0 },
      dailyBreakdown: dailyBreakdown || [],
    });
  } catch (error) {
    console.error('Error fetching daily stats:', error);
    return NextResponse.json({ error: 'Failed to fetch daily stats' }, { status: 500 });
  }
}
