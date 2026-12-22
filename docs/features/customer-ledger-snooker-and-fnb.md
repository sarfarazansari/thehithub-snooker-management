# Customer Ledger — Snooker + F&B

## Purpose
Provide one customer view for THE HIT HUB covering snooker sessions, food & beverage orders, invoices, receipts, and outstanding balances.

## Route and navigation
- Dashboard routes: `/[locale]/customers` and `/[locale]/customers/[id]`
- Sidebar: Customers under Main.
- API: `GET /api/customers`, `GET /api/customers?customerId=<id>`, `POST /api/customers`.

## Customer list
- Search by customer name or phone.
- Add a customer with name and optional phone.
- Summary: billed, received, outstanding.
- Per-customer session count and account totals.
- The customer ledger opens as a dedicated page (`/customers/[id]`), not a modal, so long histories have room to grow.
- Period filters: this month, last month, last 3 months, last 6 months, calendar year, financial year (April–March), all time, and custom date range.
- Ledger sections are filtered by their own transaction dates: sessions, F&B orders, invoices, and receipts.

## Customer detail
- Snooker session history: date/time, table, status, session cost.
- F&B order history: order number, table/counter context, timestamp, status, total, and item-level quantities/subtotals.
- Invoice ledger: invoice number, date, billed, received, due, paid/partial/unpaid.
- Receipt history: receipt number, method, reference, timestamp, amount.

## Accounting rules
- Invoice totals are the source of billed amounts. The invoice's `totalAmount` already includes its table/F&B composition; do not add F&B order totals again.
- Receipts are applied through `payment_allocations`. Sum allocations per invoice to calculate received amount; a single combined receipt can be split across multiple invoices.
- When an invoice has no allocation rows but its status is `success`, retain the existing legacy fallback of treating the invoice total as received.
- Outstanding is `max(0, invoice total - allocated received)`.
- Exclude cancelled and failed invoices from customer account totals.
- F&B order details are attached only through an existing customer-linked invoice (`payment.customerId`) or a session already linked to that customer (`tableSession.customerId`). Do not infer customer ownership from name-only matches.
- F&B order detail is informational; its total must not be counted as a second bill where the linked invoice already includes it.

## Data and migration
- Reuses existing customers, table sessions, payments, payment receipts, payment allocations, F&B orders, and F&B order items.
- No schema migration or database reset is required.
- Existing historical F&B orders without a customer-linked invoice or customer-linked session cannot reliably be attributed to a customer. They remain outside that customer's ledger until explicitly linked through a supported workflow.

## Verification
- Run `bun run build` locally.
- Verify customer creation, search, session history, linked F&B item detail, split/combined receipt allocation totals, partial payments, and unpaid invoices.
- Confirm no duplicate counting of F&B amounts in invoice totals.
