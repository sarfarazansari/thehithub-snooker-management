# Snooker Billing Rules & Adjustments

**Target branch:** `feat/snooker-billing-rules` (cut from `production`)  
**Scope:** Snooker pricing packages, pending-session billing, manual/offline session entry, invoice adjustments.

## Findings from production

1. `pricing_packages` currently stores hourly/per-minute rates but has no minimum billable duration.
2. `calculateSessionCharge` rounds per-minute charges to the nearest minute after 30 seconds. This can undercharge a session and does not support the club's minimum-frame charge.
3. Preview and finalization calculate bills independently through the same helper, but neither supports minimum billable duration or a post-calculation adjustment layer.
4. `payments.discount_amount` exists, but there is no complete, explicit workflow for round-off or manual final-amount override.
5. Offline/manual session creation calculates and records the invoice separately. It must use the exact same billing and adjustment rules as pending-session finalization.
6. Existing payment receipts and allocations represent money received. They must remain separate from discounts/round-offs/overrides and from the final amount due.

## Agreed billing pipeline

`elapsed time -> billable duration -> package rate -> table charge -> F&B -> tax -> discount -> round-off -> optional final override -> amount due -> receipts/allocations`

### Package configuration

- Add optional `minimum_billable_minutes` to a pricing package.
- Show the field only for per-minute packages in the package editor.
- Empty/zero means no minimum.
- If elapsed time is below the configured minimum, charge the minimum; otherwise charge the elapsed time rounded **up** to a whole minute.
- Hourly packages retain the existing whole-hour billing behaviour unless a separate hourly minimum is explicitly configured later.
- Package settings affect new calculations; finalized invoices retain their stored amounts.

### Invoice adjustments

- **Discount:** non-negative fixed INR amount, applied before round-off.
- **Round-off:** signed INR adjustment (positive or negative), displayed separately.
- **Manual override:** optional absolute final payable amount. When supplied, it takes precedence over the calculated amount after discount/round-off.
- Require a reason for a manual override; reject negative final amounts and discounts larger than the pre-adjustment bill.
- Keep calculated amount, discount, round-off, override and final payable separately persisted. Never change receipt totals or allocations when an invoice is adjusted.
- Receipts continue to settle the final invoice amount, with unpaid/partial/paid status derived from allocations.

## UI changes

1. Pricing package modal: conditional minimum billable minutes input for per-minute packages; show configured minimum in package list.
2. Pending session review: show actual duration and billable duration; add adjustment controls (discount, round-off, override, reason); preview every adjustment before finalizing.
3. Manual/offline session entry: use the same adjustment controls and preview summary.
4. Invoice/transaction detail: show original calculation and each adjustment distinctly, plus final payable, received and due.
5. Do not mix adjustments into payment receipt entry. Payment received remains its own operation.

## Backend and data changes

- Extend Drizzle package/payment schemas.
- Add an additive migration only; do not reset, seed, drop, or rewrite existing data.
- Centralize duration and invoice-adjustment calculations in shared pure functions.
- Validate all adjustment inputs on the server; never trust client totals.
- Apply identical calculations in preview, finalize and manual/offline session endpoints.
- Store a pricing snapshot on each finalized invoice/session as needed so later package edits cannot alter historic billing.
- Keep currency INR and preserve the existing customer ledger/payment allocation model.

## Verification matrix

- 20-minute play on a 30-minute minimum package bills 30 minutes.
- 30-minute play bills 30 minutes.
- 31-minute play bills 31 minutes.
- Per-minute billing always rounds elapsed seconds up to the next whole minute.
- Existing hourly package calculation remains unchanged.
- Discount cannot be negative or exceed the calculated bill.
- Round-off can increase or decrease the due amount but cannot make it negative.
- Manual override sets the final payable amount and requires a reason.
- Partial/full/later receipts calculate outstanding against the adjusted final amount.
- Pending finalization and manual/offline entry return identical totals for identical inputs.
- Existing invoices and receipt allocations remain unchanged.
- Existing INR currency default and migration history remain intact.

## Safety

- All code changes are isolated to this feature branch.
- Do not apply migrations to production. Migration execution is left to the user's local verification/deployment workflow.
- Do not run database reset, seed, `db:push`, or destructive SQL.

## Implementation status

Implemented on `feat/snooker-billing-rules`:

- Added `minimum_billable_minutes` to pricing packages and exposed it in the package modal/list.
- Changed per-minute duration rounding to ceiling-to-minute and applied the configured minimum.
- Added one shared adjustment calculator for fixed discount, signed round-off and optional manual final payable.
- Require a reason whenever any billing adjustment is applied.
- Applied the same adjustment calculation to pending-session preview/finalization and manual/offline session entry.
- Persist calculated amount, discount, round-off, manual override and reason on the invoice.
- Exposed adjustment breakdown in transaction details and printed receipts.
- Added unit tests for minimum duration, minute rounding, hourly compatibility and adjustment validation.
- Added additive migration `0003_snooker_billing_rules.sql` and matching Drizzle journal/snapshot metadata.

### Verification status

The code and migration are committed to the feature branch. Automated tests/build have **not** been run in this remote-editing session. The migration has **not** been applied to any database. Run the test/build locally and inspect the migration against the local database before applying it. Do not run `db:push` or reset/seed the database.
