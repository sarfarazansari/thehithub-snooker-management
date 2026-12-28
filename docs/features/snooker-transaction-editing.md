# Snooker Transaction Editing

## Scope
The Transactions page supports editing invoices that contain exactly one snooker table session and no F&B items. This covers regular table-session invoices and manually entered offline snooker sessions. F&B invoices and mixed F&B/table invoices remain view-only in this workflow.

## Editable fields
- Table
- Pricing package
- Registered customer link (only before any receipt has been recorded)
- Player name and phone
- Bill payer name and phone
- Session start and end time

## Billing behavior
- The server recalculates elapsed duration, pricing-package charge, and table tax using the existing deferred-billing and tax helpers.
- Existing invoice discount is retained.
- The preview shows revised table amount, tax, discount, total, amount received, and outstanding balance.
- Discounts, round-off and manual final-amount overrides may reduce the revised bill below the amount already received.
- Receipt rows and allocations remain unchanged. If received exceeds the revised bill, outstanding is zero and the excess remains visible as already received; this edit does not create a refund or erase receipt history.
- Invoice status is recalculated as pending, partial, or completed from the preserved receipt allocations and revised total.
- Payment receipt rows and payment allocations are never overwritten or deleted.
- Registered-customer reassignment is blocked once receipts exist so receipt ownership and customer-ledger history do not become inconsistent. Player and payer text details remain editable.
- Older partially paid invoices without receipt allocations are blocked because their received amount cannot be reconstructed safely. Older fully paid invoices without allocations can have metadata corrected only when the invoice total remains unchanged.

## Payment receipt editing
- Eligible snooker transactions show their recorded receipts and provide an Edit receipt action for receipts allocated to exactly one invoice.
- Editable receipt fields: received amount, payment method, received date/time, reference/UTR, and notes.
- The receipt amount and its invoice allocation are updated atomically; the invoice's received amount, due balance, and paid/partial status are recalculated.
- A receipt allocated across multiple invoices is displayed as shared and cannot be edited from this screen, preventing unintended changes to other invoices.
- Receipt amounts must remain positive and cannot exceed the invoice balance after all other receipts. Receipt deletion, refunds, and allocation reassignment are not supported.

## Safety
- The API verifies that the session belongs to the invoice and that it is the only linked session.
- The API rejects cancelled/failed invoices, F&B invoices, mixed invoices, invalid tables/packages/customers, and invalid dates. It does not reject a discounted or manually overridden bill merely because receipts exceed the revised total.
- Invoice and session changes are written in one database transaction.
- The table's current operational status is not changed by editing historical session data.
- No database migration is required.

## Transactions page improvements
- Adds an Edit snooker session action for eligible invoices.
- Shows received and outstanding amounts in the transaction amount cell.
- Search includes transaction number, customer/player name and phone, payer name and phone, and payment method.

## Verification checklist
- Edit a fully unpaid offline session and verify pending status and full due.
- Edit a partially paid session without reducing total below received; verify receipt and allocation rows remain unchanged and due is recalculated.
- Edit a fully paid session without reducing total below received; verify it remains fully paid.
- Reduce a bill below amount received using a discount and using manual final amount; verify save succeeds, receipts remain unchanged, outstanding is zero, and excess received is visible.
- Attempt to change registered customer after a receipt exists; verify it is blocked.
- Verify F&B-only and mixed transactions do not show the editor and cannot be edited through the endpoint.
- Verify table status is unchanged after editing.
- Verify regular session start/end and receipt collection workflows still work.
- Edit a single-invoice receipt's amount, method, date, reference, and notes; verify receipt history, invoice status, received amount, and due balance.
- Verify a receipt allocated to multiple invoices is locked and cannot be edited.
- Attempt to increase a receipt beyond the invoice's available balance; verify the API rejects it.
