import { customers } from './customers';
import { pgTable, serial, varchar, text, decimal, integer, timestamp, boolean, index } from 'drizzle-orm/pg-core';

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  // Remove orderId and sessionId - managed via reverse references
  transactionNumber: varchar('transaction_number', { length: 50 }).unique().notNull(),
  customerName: varchar('customer_name', { length: 100 }),
  customerPhone: varchar('customer_phone', { length: 20 }),
  customerId: integer('customer_id').references(() => customers.id),
  tableAmount: decimal('table_amount', { precision: 10, scale: 2 }).default('0'),
  fnbAmount: decimal('fnb_amount', { precision: 10, scale: 2 }).default('0'),
  discountAmount: decimal('discount_amount', { precision: 10, scale: 2 }).default('0'),
  calculatedAmount: decimal('calculated_amount', { precision: 10, scale: 2 }),
  roundOffAmount: decimal('round_off_amount', { precision: 10, scale: 2 }).default('0'),
  manualOverrideAmount: decimal('manual_override_amount', { precision: 10, scale: 2 }),
  adjustmentReason: text('adjustment_reason'),
  taxAmount: decimal('tax_amount', { precision: 10, scale: 2 }).default('0'),
  totalAmount: decimal('total_amount', { precision: 10, scale: 2 }).notNull(),
  paymentMethods: text('payment_methods'), // JSON array for multiple payment types
  staffId: integer('staff_id'), // Will reference staff.id
  status: varchar('status', { length: 20 }).default('pending'), // pending, partial, success, failed, cancelled
  
  // Legacy Midtrans fields (keeping for backward compatibility)
  transactionId: varchar('transaction_id', { length: 100 }).unique(),
  midtransOrderId: varchar('midtrans_order_id', { length: 100 }).unique(),
  amount: decimal('amount', { precision: 10, scale: 2 }),
  currency: varchar('currency', { length: 3 }).default('INR'),
  paymentMethod: varchar('payment_method', { length: 50 }),
  midtransResponse: text('midtrans_response'),
  
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => ({
  customerIdIdx: index('payments_customer_id_idx').on(table.customerId),
}));

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert; 