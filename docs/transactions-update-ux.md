# Transactions update UX and performance

## Business rule
- Editing a snooker transaction must persist through the existing `PATCH /api/payments/[id]/edit-snooker-session` endpoint.
- The server response is authoritative for the invoice, session, amount received, and outstanding balance.
- Existing receipt records and allocations are not modified by a session edit.
- A successful session edit must update the current transactions list without refetching the entire payments collection.
- A failed PATCH must keep the editor open and display the API error; it must not apply local state changes.

## Implementation
- `SnookerTransactionEditor` now passes the PATCH response to its parent after a successful save.
- The transactions page merges the returned invoice and session into the existing payment object in `payments` state, including received and outstanding amounts.
- The selected payment detail state is patched as well, so an already-open detail view cannot show stale invoice values.
- The session-edit flow no longer calls `GET /api/payments` after a successful PATCH. The full collection refresh remains available for manual refresh and receipt edits.
- Editor option requests (tables, pricing packages, customers, tax settings) are shared across editor instances for 60 seconds to avoid repeating four GET requests when switching between transactions. Failed option requests are not cached.
- Receipt editing keeps its separate refresh callback and existing payment-history behavior.

## Files changed
- `src/app/[locale]/(DashboardLayout)/transactions/page.tsx`
- `src/components/transactions/SnookerTransactionEditor.tsx`

## Verification
- Reviewed the PATCH response shape against `src/app/api/payments/[id]/edit-snooker-session/route.ts`.
- Confirmed that the server returns `invoice`, `session`, `amountReceived`, and `outstandingAmount`, which are merged into the existing client state.
- Automated build, lint, and browser interaction tests have not been run in this environment. These must be checked before merge/deployment.

## PR and deployment
- Branch: `fix/transactions-update-ux-production`
- Base: `production`
- PR: pending
- Deployment: pending PR merge

## Reset an incorrectly recorded payment to zero

### Business rule
- A receipt recorded even though no money was received can be corrected to ₹0 from the transaction's Payments editor.
- ₹0 is a valid corrected receipt amount; negative amounts remain invalid.
- The receipt and its allocation are retained as an audit/correction record. No payment history row is deleted.
- The invoice's received total and status are recalculated from all allocations: zero received becomes `pending` with the full invoice amount due; remaining positive receipts keep it `partial` or `completed` as appropriate.
- Shared receipts allocated across multiple invoices remain locked in this editor because changing one shared receipt would affect multiple invoices.

### Implementation
- The receipt amount input accepts zero and explains the effect in the UI.
- `PATCH /api/payments/receipt/[id]` accepts zero and updates both the receipt amount and its single invoice allocation in one database transaction.
- The existing receipt edit response recalculates invoice status and outstanding amount; no database migration or data correction is performed by this feature.

### Verification
- Static review of the receipt editor and PATCH validation/update flow.
- Build, lint, and live browser tests have not been run in this environment.

### PR and deployment
- Branch: `feat/reset-payment-to-zero`
- Base: `production`
- PR: pending
- Deployment: pending PR merge
