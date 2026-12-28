import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { calculateTax } from "@/lib/tax";
import { getTaxSettings } from "@/lib/tax-server";
import { calculateSessionCharge, calculateAdjustedBill } from "@/lib/deferred-billing";
import { customers } from "@/schema/customers";
import { payments } from "@/schema/payments";
import { paymentAllocations } from "@/schema/payment-receipts";
import { pricingPackages } from "@/schema/pricing-packages";
import { fnbOrders } from "@/schema/fnb";
import { tables, tableSessions } from "@/schema/tables";



// table_sessions uses PostgreSQL timestamp WITHOUT time zone columns and the
// existing data convention is India-local wall time. Convert the incoming ISO
// instant to an India wall-time string before writing; passing a JS Date here
// would persist UTC wall time and shift the displayed session by 5h30m.
function toIndiaWallTime(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!await auth()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const paymentId = Number(id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return NextResponse.json({ error: "Invalid transaction ID" }, { status: 400 });
    }

    const body = await request.json();
    const sessionId = Number(body.sessionId);
    const tableId = Number(body.tableId);
    const packageId = String(body.pricingPackageId || "");
    const customerId = body.customerId ? Number(body.customerId) : null;
    const customerName = String(body.customerName || "").trim();
    const customerPhone = String(body.customerPhone || "").trim() || null;
    const payerName = String(body.payerName || "").trim() || customerName;
    const payerPhone = String(body.payerPhone || "").trim() || customerPhone;
    const startTime = new Date(body.startTime);
    const endTime = new Date(body.endTime);
    const startTimeWall = Number.isFinite(startTime.getTime()) ? toIndiaWallTime(startTime) : null;
    const endTimeWall = Number.isFinite(endTime.getTime()) ? toIndiaWallTime(endTime) : null;

    if (!Number.isInteger(sessionId) || sessionId <= 0 || !Number.isInteger(tableId) || tableId <= 0 ||
      !packageId || !customerName) {
      return NextResponse.json({ error: "Table, package and player name are required" }, { status: 400 });
    }
    if (customerName.length > 100 || (customerPhone && customerPhone.length > 20) ||
      payerName.length > 100 || (payerPhone && payerPhone.length > 20)) {
      return NextResponse.json({ error: "Player or payer details exceed the allowed length" }, { status: 400 });
    }
    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) ||
      endTime <= startTime || endTime > new Date()) {
      return NextResponse.json({ error: "Enter valid session times. End time must be after start and cannot be in the future." }, { status: 400 });
    }
    if (body.customerId && (!Number.isInteger(customerId) || Number(customerId) <= 0)) {
      return NextResponse.json({ error: "Invalid customer selection" }, { status: 400 });
    }

    const result = await db.transaction(async (tx) => {
      const [invoice] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1);
      if (!invoice) throw new Error("INVOICE_NOT_FOUND");
      if (invoice.status === "cancelled" || invoice.status === "failed") throw new Error("INVOICE_NOT_EDITABLE");

      const sessions = await tx.select().from(tableSessions).where(
        and(eq(tableSessions.id, sessionId), eq(tableSessions.paymentId, paymentId)),
      ).limit(1);
      if (sessions.length !== 1) throw new Error("SESSION_NOT_FOUND");

      const orders = await tx.select({ id: fnbOrders.id }).from(fnbOrders).where(eq(fnbOrders.paymentId, paymentId)).limit(1);
      if (orders.length > 0 || Number(invoice.fnbAmount || 0) > 0) throw new Error("FNB_NOT_EDITABLE");
      const linkedSessions = await tx.select({ id: tableSessions.id }).from(tableSessions)
        .where(eq(tableSessions.paymentId, paymentId));
      if (linkedSessions.length !== 1) throw new Error("MULTIPLE_SESSIONS");

      const [table] = await tx.select().from(tables).where(eq(tables.id, tableId)).limit(1);
      if (!table) throw new Error("TABLE_NOT_FOUND");
      const [pricingPackage] = await tx.select().from(pricingPackages)
        .where(eq(pricingPackages.id, packageId)).limit(1);
      if (!pricingPackage) throw new Error("PACKAGE_NOT_FOUND");
      if (customerId) {
        const [customer] = await tx.select().from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.isActive, true))).limit(1);
        if (!customer) throw new Error("CUSTOMER_NOT_FOUND");
      }

      const charge = calculateSessionCharge(startTime, endTime, pricingPackage);
      const taxSettings = await getTaxSettings();
      const taxAmount = calculateTax(charge.tableCost, taxSettings, true);
      const adjustment = calculateAdjustedBill(charge.tableCost + taxAmount, body);
      const totalAmount = adjustment.totalAmount;

      const allocations = await tx.select().from(paymentAllocations).where(eq(paymentAllocations.paymentId, paymentId));
      const allocatedAmount = allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0);
      if (allocations.length === 0 && invoice.status === "partial") throw new Error("LEGACY_PARTIAL_LOCKED");
      const isLegacyFullyPaid = allocations.length === 0 && (invoice.status === "success" || invoice.status === "completed");
      const amountReceived = allocatedAmount || (isLegacyFullyPaid ? Number(invoice.totalAmount) : 0);
      if (isLegacyFullyPaid && Math.abs(totalAmount - Number(invoice.totalAmount)) > 0.01) {
        throw new Error("LEGACY_SUCCESS_TOTAL_LOCKED");
      }
      if (amountReceived > 0 && invoice.customerId !== customerId) throw new Error("CUSTOMER_LOCKED");
      const nextStatus = amountReceived >= totalAmount - 0.01 ? "completed" : amountReceived > 0 ? "partial" : "pending";
      const now = new Date();
      const [updatedInvoice] = await tx.update(payments).set({
        customerName,
        customerPhone,
        customerId,
        tableAmount: charge.tableCost.toFixed(2),
        discountAmount: adjustment.discountAmount.toFixed(2),
        calculatedAmount: adjustment.calculatedAmount.toFixed(2),
        roundOffAmount: adjustment.roundOffAmount.toFixed(2),
        manualOverrideAmount: adjustment.manualOverrideAmount === null ? null : adjustment.manualOverrideAmount.toFixed(2),
        adjustmentReason: adjustment.adjustmentReason,
        taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        amount: totalAmount.toFixed(2),
        status: nextStatus,
        updatedAt: now,
      }).where(eq(payments.id, paymentId)).returning();

      const [updatedSession] = await tx.update(tableSessions).set({
        tableId,
        customerName,
        customerPhone,
        customerId,
        payerName,
        payerPhone,
        startTime: sql`${startTimeWall}::timestamp`,
        endTime: sql`${endTimeWall}::timestamp`,
        actualDuration: charge.durationMinutes,
        durationType: charge.rateType,
        pricingPackageId: packageId,
        totalCost: totalAmount.toFixed(2),
      }).where(eq(tableSessions.id, sessionId)).returning();

      return {
        invoice: updatedInvoice,
        session: { ...updatedSession, startTime: startTime.toISOString(), endTime: endTime.toISOString() },
        amountReceived,
        outstandingAmount: Math.max(0, totalAmount - amountReceived),
      };
    });

    return NextResponse.json({ ...result, message: "Snooker transaction updated successfully" });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const errors: Record<string, { message: string; status: number }> = {
      INVOICE_NOT_FOUND: { message: "Transaction not found", status: 404 },
      INVOICE_NOT_EDITABLE: { message: "Cancelled or failed transactions cannot be edited", status: 400 },
      SESSION_NOT_FOUND: { message: "The selected snooker session does not belong to this transaction", status: 404 },
      FNB_NOT_EDITABLE: { message: "Transactions containing F&B cannot be edited here", status: 400 },
      MULTIPLE_SESSIONS: { message: "Transactions with multiple snooker sessions cannot be edited here", status: 400 },
      TABLE_NOT_FOUND: { message: "Selected table does not exist", status: 400 },
      PACKAGE_NOT_FOUND: { message: "Selected pricing package does not exist", status: 400 },
      CUSTOMER_NOT_FOUND: { message: "Selected customer does not exist", status: 400 },
      CUSTOMER_LOCKED: { message: "Registered customer cannot be changed after receipts have been recorded. You can still correct the player and payer details.", status: 400 },
      LEGACY_PARTIAL_LOCKED: { message: "This older partially paid transaction has no receipt allocations. It cannot be edited safely until its payment history is reconciled.", status: 400 },
      LEGACY_SUCCESS_TOTAL_LOCKED: { message: "This older paid transaction has no receipt allocations. Session details can only be edited if the invoice total stays unchanged.", status: 400 },
    };
    if (errors[code]) return NextResponse.json({ error: errors[code].message }, { status: errors[code].status });
    if (error instanceof Error && (error.message.includes("End time") || error.message.includes("Session duration") || error.message.includes("Discount") || error.message.includes("Round-off") || error.message.includes("override") || error.message.includes("reason is required") || error.message.includes("negative") || error.message.includes("Calculated amount"))) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to edit snooker transaction:", error);
    return NextResponse.json({ error: "Failed to update snooker transaction" }, { status: 500 });
  }
}
