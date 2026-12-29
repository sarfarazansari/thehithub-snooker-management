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
