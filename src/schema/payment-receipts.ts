import { pgTable, serial, integer, varchar, decimal, timestamp, text, index, unique } from 'drizzle-orm/pg-core';
import { customers } from './customers';
import { payments } from './payments';

export const paymentReceipts = pgTable('payment_receipts', {
  id: serial('id').primaryKey(),
  receiptNumber: varchar('receipt_number', { length: 50 }).notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  method: varchar('method', { length: 40 }).notNull(),
  reference: varchar('reference', { length: 120 }),
  notes: text('notes'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentAllocations = pgTable('payment_allocations', {
  id: serial('id').primaryKey(),
  receiptId: integer('receipt_id').references(() => paymentReceipts.id).notNull(),
  paymentId: integer('payment_id').references(() => payments.id).notNull(),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  paymentIdIdx: index('payment_allocations_payment_id_idx').on(table.paymentId),
  receiptPaymentUnique: unique('payment_allocations_receipt_payment_unique').on(table.receiptId, table.paymentId),
}));

export type PaymentReceipt = typeof paymentReceipts.$inferSelect;
export type PaymentAllocation = typeof paymentAllocations.$inferSelect;
