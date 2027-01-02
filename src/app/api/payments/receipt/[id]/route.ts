import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { payments } from "@/schema/payments";
import { paymentAllocations, paymentReceipts } from "@/schema/payment-receipts";

const validMethods = new Set(["cash", "upi", "card", "bank_transfer"]);

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!await auth()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const receiptId = Number((await params).id);
    if (!Number.isInteger(receiptId) || receiptId <= 0) {
      return NextResponse.json({ error: "Invalid receipt ID" }, { status: 400 });
    }

    const body = await request.json();
    const rawAmount = Number(body.amount);
    const amount = Math.round(rawAmount * 100) / 100;

    if (!Number.isFinite(rawAmount) || !Number.isFinite(amount) || amount < 0) {
      return NextResponse.json({ error: "Enter an amount of ₹0 or more." }, { status: 400 });
    }

    const result = await db.transaction(async (tx) => {
      const [receipt] = await tx.select().from(paymentReceipts)
        .where(eq(paymentReceipts.id, receiptId)).for("update").limit(1);
      if (!receipt) throw new Error("RECEIPT_NOT_FOUND");

      // Normalize empty/whitespace form values before falling back to the
      // stored method. This keeps amount-only edits independent of the Select.
      const submittedMethod = String(body.method ?? "").trim().toLowerCase();
      const storedMethod = String(receipt.method ?? "").trim().toLowerCase();
      const method = submittedMethod || storedMethod || "cash";
      const reference = String(body.reference ?? receipt.reference ?? "").trim();
      const notes = String(body.notes ?? receipt.notes ?? "").trim();
      const receivedAt = body.receivedAt
        ? new Date(body.receivedAt)
        : new Date(receipt.receivedAt);
      const receivedAtChanged = body.receivedAt != null &&
        Number.isFinite(receivedAt.getTime()) &&
        receivedAt.getTime() !== new Date(receipt.receivedAt).getTime();

      if (!validMethods.has(method) || reference.length > 120 || notes.length > 2000 ||
        !Number.isFinite(receivedAt.getTime()) || (receivedAtChanged && receivedAt > new Date())) {
        throw new Error("INVALID_RECEIPT_DETAILS");
      }

      const allocations = await tx.select().from(paymentAllocations)
        .where(eq(paymentAllocations.receiptId, receiptId));
      if (allocations.length !== 1) throw new Error("SHARED_RECEIPT_LOCKED");

      const allocation = allocations[0];
      const [invoice] = await tx.select().from(payments)
        .where(eq(payments.id, allocation.paymentId)).for("update").limit(1);
      if (!invoice) throw new Error("INVOICE_NOT_FOUND");
      if (invoice.status === "cancelled" || invoice.status === "failed") throw new Error("INVOICE_NOT_EDITABLE");

      const invoiceAllocations = await tx.select().from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, invoice.id));
      const otherReceived = invoiceAllocations
        .filter((item) => item.id !== allocation.id)
        .reduce((sum, item) => sum + Number(item.amount), 0);
      if (amount + otherReceived > Number(invoice.totalAmount) + 0.01) {
        throw new Error("RECEIPT_EXCEEDS_DUE");
      }

      const [updatedReceipt] = await tx.update(paymentReceipts).set({
        amount: amount.toFixed(2),
        method,
        reference: reference || null,
        notes: notes || null,
        receivedAt,
      }).where(eq(paymentReceipts.id, receiptId)).returning();

      await tx.update(paymentAllocations).set({
        amount: amount.toFixed(2),
      }).where(eq(paymentAllocations.id, allocation.id));

      const totalReceived = otherReceived + amount;
      const nextStatus = totalReceived >= Number(invoice.totalAmount) - 0.01
        ? "completed"
        : totalReceived > 0 ? "partial" : "pending";

      const allInvoiceAllocations = await tx.select().from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, invoice.id));
      const receiptIds = allInvoiceAllocations.map((item) => item.receiptId);
      const invoiceReceipts = receiptIds.length
        ? await tx.select().from(paymentReceipts)
            .where(inArray(paymentReceipts.id, receiptIds))
        : [];
      const methods = [...new Set(invoiceReceipts.map((item) => item.id === receiptId ? method : item.method))];
      const paymentMethod = methods.length > 1 ? "multiple" : methods[0] || invoice.paymentMethod;

      const [updatedInvoice] = await tx.update(payments).set({
        status: nextStatus,
        paymentMethod,
        updatedAt: new Date(),
      }).where(eq(payments.id, invoice.id)).returning();

      return {
        receipt: updatedReceipt,
        invoice: updatedInvoice,
        amountReceived: totalReceived,
        outstandingAmount: Math.max(0, Number(invoice.totalAmount) - totalReceived),
      };
    });

    return NextResponse.json({ ...result, message: "Receipt updated successfully" });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const errors: Record<string, { message: string; status: number }> = {
      RECEIPT_NOT_FOUND: { message: "Receipt not found", status: 404 },
      SHARED_RECEIPT_LOCKED: { message: "This receipt is allocated across multiple invoices and cannot be edited here.", status: 400 },
      INVOICE_NOT_FOUND: { message: "Linked invoice not found", status: 404 },
      INVOICE_NOT_EDITABLE: { message: "Cancelled or failed invoices cannot have receipts edited", status: 400 },
      RECEIPT_EXCEEDS_DUE: { message: "Receipt amount cannot exceed this invoice's remaining balance after other receipts.", status: 400 },
      INVALID_RECEIPT_DETAILS: { message: "Payment method, date or reference details are invalid.", status: 400 },
    };
    if (errors[code]) return NextResponse.json({ error: errors[code].message }, { status: errors[code].status });
    console.error("Failed to edit payment receipt:", error);
    return NextResponse.json({ error: "Failed to update payment receipt" }, { status: 500 });
  }
}
