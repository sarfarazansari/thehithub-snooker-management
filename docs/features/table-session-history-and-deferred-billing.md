# Table Session History & Deferred Billing

**Project:** THE HIT HUB Snooker Club Management  
**Status:** Implementation committed; local database migration and runtime verification pending  
**Target branch:** `chore/english-india-defaults`  
**Last updated:** 19 December 2026

## 1. Purpose

Adapt Chalkboard's table-session and payment workflow to THE HIT HUB's real operating process.

The current start/end session and package-selection flow works. The problem begins when a session is ended: the application immediately enters a print/payment confirmation flow. THE HIT HUB needs to free the physical table immediately, while allowing staff to complete or correct the session details and settle the bill later.

The key separation is:

1. **Table occupancy lifecycle** — whether a table is currently being used.
2. **Session/billing lifecycle** — whether an ended session has been reviewed and finalized.
3. **Payment lifecycle** — whether, and how much, money has been collected.

These must not be treated as one status or one action.

## 2. Agreed operating workflow

### 2.1 Start a session

- Staff select the required table.
- Staff select the desired package.
- Start the session using the existing working flow.
- Do not regress or unnecessarily redesign the existing start-session/package-selection behaviour.

### 2.2 End a session — one-touch action

- Staff end the current session with one direct action.
- Ending a session records its end time and stops its timer.
- The physical table becomes available immediately.
- Do not require staff to complete customer details, edit billing, collect payment, confirm payment, or print anything before the table becomes available.
- Do not open a print window or payment confirmation modal as part of ending the session.

### 2.3 Pending Sessions queue

- Every ended session appears in a temporary/pending list on the table-management page.
- Pending sessions remain available until staff explicitly review and submit/finalize them.
- There is no automatic expiry or automatic deletion. A pending session may remain pending for hours or longer.
- Pending sessions must remain visible even when the same physical table has since hosted another session.
- The queue is a work queue, not a replacement for permanent transaction/session history.

### 2.4 Edit a pending session

Before finalizing, staff need a full edit flow for the session, including:

- Adjust session start time.
- Adjust session end time.
- Change the selected package.
- Associate a registered customer, or use a walk-in/unknown customer.
- Capture the relevant customer/payer details.
- Review the calculated bill.

The final UI and exact editable billing fields must be checked against the existing implementation during repository inspection. The requirement is that staff can correct session details before submission rather than being forced to accept an immediate payment/print dialog.

### 2.5 Submit/finalize

- Staff submit the reviewed session to create/finalize its transaction.
- Submission is **not proof of payment**.
- A submitted transaction can remain unpaid, be partially paid, or be fully paid.
- The session must move out of the Pending Sessions work queue into the appropriate transaction/history view after successful submission.
- Finalization must preserve the individual session record and its association with the table, package, timings, and customer where supplied.

## 3. Payment and settlement requirements

Payment is not mandatory at session end or at session submission.

Real operating scenarios to support:

- Customer pays the full amount immediately.
- Customer pays part of the amount.
- Customer takes the amount on credit / pays later.
- Customer says they will continue playing and settle the account when leaving later.
- Customer returns later and pays outstanding amounts from multiple sessions together.

Therefore:

- Support unpaid, partially paid, and paid transaction states.
- Support recording later payments against outstanding balances.
- Do not mark a transaction paid merely because staff clicked a generic Confirm/Submit action.
- Do not mark a transaction cancelled merely because payment was not collected.
- Preserve payment records separately from session records.
- Customer outstanding balance must account for all of that customer's unpaid/partially paid sessions, not only their latest session.
- The system must be able to accept one later payment that settles multiple sessions for the same customer, while retaining each session's individual history and amount. The payment allocation model and UI are implementation-design items to verify before coding.

## 4. Customer handling

- Add customer management/association; the current workflow does not provide the customer-level table/history capability required by THE HIT HUB.
- Support both:
  - A registered customer.
  - Walk-in / unknown customer when staff do not want to create or select a customer record.
- Store the customer association on each relevant session/transaction so that history and outstanding balances can be calculated customer-wise.
- Capture payer/bill-payer details as part of the deferred edit/finalization flow.
- The person playing and the person paying may be different. The data model should not assume they are always the same person.
- Customer-wise history should make it possible to review how many sessions a customer has had, the amounts charged, payments received, and outstanding balance.

## 5. Multiple sessions and table reuse

Each game/session is an independent record.

Example:

| Session | Physical table | Customer | State |
|---|---|---|---|
| Session A | Table 1 | Rahul | Pending billing |
| Session B | Table 2 | Rahul | Pending billing |
| Session C | Table 1 | Rahul | Active |

This is valid. Session A must not block Table 1 from starting Session C. Session B and Session C must also remain independent.

A customer may:
- End a game and move to another table.
- End a game, take a break, and later start another game.
- Accumulate multiple unpaid sessions and settle them together later.

Do not merge separate games into one session just because the customer is the same or because payment is combined. Keep individual session records and their individual charges intact.

## 6. Table-management page expectations

The table-management page should show two distinct operational areas:

### Active tables

Show tables currently in use and retain the existing working start/session controls.

### Pending sessions

Show ended sessions that still need review/finalization. Staff should be able to identify the session/table and open its edit flow, then submit/finalize it.

A table may simultaneously have:
- A newer active session, and
- One or more older pending sessions.

The UI and backend must not assume one current/pending session per physical table.

## 7. Existing behaviour to correct

| Current behaviour/problem | Required behaviour |
|---|---|
| End-session dialog has Cancel and Save & Print. Clicking Cancel can cancel the whole table/session. | Cancel must only dismiss/close the dialog; it must not cancel the table, session, or data. |
| Save & Print opens a print window. | Printing is not required for this workflow; remove it from the session-ending flow. |
| After print window closes, a modal shows Confirm and Cancel Payment. | Replace this immediate payment decision with the deferred edit/finalization workflow. |
| Confirm causes payment to appear completed. | Finalizing/submitting a session must not imply that money was received. |
| Cancel Payment marks the status cancelled. | Not collecting payment must leave the amount outstanding/unpaid, not cancel the session or transaction. |
| Billing details are forced at the end of a session. | End the session immediately; complete details later from Pending Sessions. |
| No customer-level session ledger is available. | Add customer association and customer-wise history/outstanding balance. |

## 8. Conceptual lifecycle and statuses

The implementation should keep the following concepts separate. These are functional concepts, not a mandate to add specific database enum values before inspecting the existing schema.

### Session lifecycle

- **Active** — session is currently running and occupies a physical table.
- **Pending review** — session ended, table is free, and session awaits staff edit/submission.
- **Finalized** — session details were submitted and the transaction/history record exists.

A pending session does not expire automatically.

### Payment lifecycle

- **Unpaid** — no payment has been collected.
- **Partially paid** — some amount has been collected and a balance remains.
- **Paid** — the full amount has been collected.

Do not use a payment-cancelled status to represent an ordinary unpaid/credit balance. Any true void/refund/cancellation workflow is separate and must be designed only after inspecting existing capabilities and discussing its rules.

## 9. Important scenarios to validate

1. End a session and immediately start another session on the same table.
2. Keep an old pending session while a new session on that same table is active.
3. One customer plays on multiple tables and accumulates separate pending sessions.
4. One customer ends a game, takes a break, and starts another game later.
5. Edit start/end times after the session has ended.
6. Change the package before finalization and recalculate the bill correctly.
7. Finalize a session with a registered customer.
8. Finalize a session as walk-in/unknown.
9. Finalize without collecting payment.
10. Record a partial payment and retain the remaining balance.
11. Record a later payment.
12. Settle multiple sessions for one customer with one payment while preserving per-session history.
13. Dismiss the end-session dialog without cancelling or losing the session.
14. Ensure no print window is required in the end-session flow.
15. Ensure a failed submission does not silently lose the pending session.

## 10. Non-goals and constraints

- Printing is not required for this feature at present.
- Do not redesign the already-working session start/package selection flow without a demonstrated need.
- Do not assume a restaurant workflow or force payment at checkout.
- Do not block table reuse because an earlier session on that table is awaiting billing.
- Do not combine separate games into one session record.
- Do not start implementation before inspecting the repository and finalizing the technical plan.

## 11. Repository and data-safety constraints

- Work only on `chore/english-india-defaults`.
- The application runs as a Docker web application. Do not introduce Tauri/desktop build or packaging work.
- Preserve the existing PostgreSQL database and all existing records.
- Do not reset, drop, recreate, or seed the database.
- Do not run Drizzle migrations or `db:push` until the existing schema and migration history have been inspected and reconciled. There is a known migration-history issue from prior work.
- Inspect the existing tables, sessions, payments, customers (if any), API routes, UI components, and transaction logic before deciding schema changes.
- Reuse existing structures where safe; avoid duplicate or parallel systems.
- No unrelated module changes without approval.
- The current manual SQL change setting `payments.currency` default to INR must not be accidentally overwritten or lost.

## 12. Implementation work to plan after this specification

The next implementation thread should begin by reading this document, then inspect the current code and database schema. Prepare a concrete plan before making changes, covering:

1. Existing session end flow and its current side effects.
2. Existing table/session/payment/customer schema and relations.
3. Existing transaction creation and payment allocation logic.
4. Pending-session persistence and queue query/UI.
5. Safe session editing and bill recalculation.
6. Customer selection/creation and walk-in handling.
7. Unpaid/partial/paid accounting and customer outstanding balance.
8. Multi-session payment allocation.
9. Data migration/backward compatibility, if required, without destructive operations.
10. Tests for the scenarios in Section 9.

Only begin coding after the implementation plan is reviewed and approved.

## 13. Acceptance criteria

The feature is acceptable when:

- Ending a session is a one-touch operation that immediately frees the table.
- Ending a session does not open a print window or force a payment decision.
- Dismissing a dialog cannot cancel the table/session.
- Ended sessions remain visible in Pending Sessions until explicitly submitted/finalized.
- Staff can edit session timings, package, customer/payer details, and review the bill before submission.
- A pending session does not prevent the same table from starting another session.
- Each game remains an independent historical record.
- Submission/finalization does not mark payment as received.
- Unpaid, partial, and paid balances are represented accurately.
- Later payment can settle one or multiple sessions without losing individual session history.
- Registered and walk-in/unknown customer flows both work.
- Customer-wise session/payment history and outstanding balance are available.
- Existing database data is preserved and no unrelated feature regresses.


## 14. Implementation notes

The first implementation pass is on `chore/english-india-defaults`.

### Session lifecycle

- `POST /api/tables/:id/end-session` now changes the active session to `pending_review` and makes the physical table available in one database transaction.
- The table page calls this endpoint directly from Stop; it no longer opens the old billing/print modal.
- Pending sessions are loaded independently through `GET /api/table-sessions/pending`. The queue is keyed by session ID, not table ID.
- Starting a session claims an available table and inserts the active session in one transaction. Pending review sessions do not block table reuse.
- Pending F&B orders are associated with the ended session using the new `fnb_orders.session_id` field, preventing an older session's pending orders from being charged to a later game on the same table.

### Review and finalization

- `POST /api/table-sessions/:id/preview` calculates the editable session's table charge, session-linked F&B amount and tax.
- `POST /api/table-sessions/:id/finalize` revalidates the session and creates one unpaid invoice. It stores corrected start/end times, selected package, player/customer association and separate payer details. The session moves from `pending_review` to `completed`.
- Closing the review dialog leaves the session pending. It does not cancel or delete it.
- Shared calculation logic lives in `src/lib/deferred-billing.ts`.

### Customer ledger and receipts

- Added `customers`, `payment_receipts` and `payment_allocations`.
- `GET/POST /api/customers` supports customer creation and returns session, bill, receipt and outstanding-balance history.
- `POST /api/payments/receipt` records money received and allocates it to one or more invoices. Invoice status becomes `pending`, `partial` or `success` based on allocated receipts.
- Customer ledger payment entry allocates a receipt against that customer's oldest outstanding sessions first. Each session invoice remains separate.
- The Transactions page now supports partial and full receipt recording. It no longer treats an ordinary Cancel action as the way to represent an unpaid bill.

### Database change

Migration: `drizzle/0002_deferred_billing_and_customer_ledger.sql`

The migration is additive: it adds nullable relationship/payer columns, creates customer and receipt tables, and adds indexes. It does not drop, truncate, reset, seed, or rewrite existing transaction/session rows. The existing INR currency default remains intact.

**Important:** Do not run `bun run db:migrate` or `db:push` until the previously reported Drizzle migration failure is diagnosed against the local Docker database. The migration and matching Drizzle snapshot/journal entry are committed, but the migration has not been executed as part of this implementation pass.

### Verification still required

- Run TypeScript/build checks in the local Docker-backed project environment.
- Diagnose the earlier `db:migrate` failure and inspect `__drizzle_migrations` before applying migration 0002.
- Verify all 15 scenarios in Section 9 against the existing local database, especially F&B association, table reuse, partial receipts and multi-session settlement.
