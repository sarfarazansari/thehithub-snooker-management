# Engineering Work Log

This log records meaningful work performed on THE HIT HUB Snooker Management. Add an entry for each task as work progresses; do not wait until the end to reconstruct decisions from memory.

## Required entry format

For every task, record:

- **Date**
- **Request / objective**
- **Starting point:** branch and base commit; development branch must be cut from `production`
- **Decision / business rule:** link to the relevant decision document; explicitly record assumptions and user confirmations
- **Implementation:** files and behavior changed
- **Data impact:** state whether database records, receipts, allocations, or other persistent data were touched
- **Verification:** tests run, results, and any checks not run
- **PR:** number, URL, target branch
- **Merge:** status and merge commit SHA
- **Deployment:** production deployment status and evidence; never mark deployed based only on a merge
- **Known limitations / follow-up**

## Workflow rules

1. Inspect existing code, tests, documentation, and relevant history before changing behavior.
2. Preserve existing business rules unless the user explicitly approves a change.
3. Never silently replace a hardcoded business constant with a derived calculation; first establish why it exists.
4. Create a task branch from the latest `production` branch.
5. Keep changes and documentation in the same PR where practical. Update decision docs and this log with the implementation.
6. Run relevant tests and report exactly what passed or was not run.
7. Open a PR targeting `production`. Do not deploy development branches to Vercel; production deploys only from `production`.
8. Merge only after the change and documentation are reviewed. Verify the production deployment separately.
9. Protect customer, session, payment, receipt, and allocation data. No reset, reseed, destructive migration, or historical financial correction without explicit authorization.
10. If a mistake is made, record the cause, impact, and corrective PR clearly.

## 2026-12-29 — Billing minimum rule documentation and regression incident

- **Request / objective:** Preserve the correct WIRAKA FRAME-P2 minimum billing rule and prevent future undocumented behavior changes.
- **Starting point:** `production`; branch `docs/billing-rules-and-worklog`.
- **Decision / business rule:** ₹100 fixed minimum for elapsed sessions up to and including 30 minutes; above 30 minutes, actual elapsed minutes × ₹4.16/minute. See `docs/decisions/snooker-billing-rules.md`.
- **Incident:** PR #28 incorrectly replaced the fixed ₹100 minimum with ₹124.80 (30 × ₹4.16). PR #29 reverted it.
- **Corrective PR:** #29, https://github.com/sarfarazansari/thehithub-snooker-management/pull/29
- **Merge:** `957280df1a65ac3cac443d2be6d7424a11065eac`.
- **Data impact:** No historical transactions, receipts, or allocations were modified by the revert.
- **Deployment:** Not verified in this record; confirm Vercel production deployment separately.
- **Follow-up:** Re-audit the 11 Dec 2026 transactions using the documented ₹100 rule before reporting any mismatches.

## 2026-12-29 — Production correction of ₹124.80 minimum-billing invoices

- **Request / objective:** Correct historical WIRAKA FRAME-P2 invoices billed at ₹124.80 under the incorrect minimum-charge calculation.
- **Starting point:** Production Neon branch `br-rough-feather-birhsqpm`, database `neondb`, project `shy-wind-78455295`.
- **Decision / business rule:** Applied the confirmed rule in `docs/decisions/snooker-billing-rules.md`: fixed ₹100 for actual elapsed duration up to and including 30 minutes. Scope restricted to WIRAKA M1 + WIRAKA FRAME-P2 at ₹4.16/min with 30-minute minimum.
- **Audit before correction:** 138 matching payments; all had actual durations between 12 and 30 minutes, each invoice was ₹124.80, and each had ₹124.80 allocated from receipts.
- **Database changes:** Updated exactly 138 rows in `payments`: `table_amount`, `calculated_amount`, and `total_amount` from ₹124.80 to ₹100. Updated the corresponding 138 `table_sessions.total_cost` values to ₹100.
- **Data integrity:** No rows in `payment_receipts` or `payment_allocations` were updated. Verification confirmed all 138 corrected invoices still have the original ₹124.80 allocation. No refund was created.
- **Financial impact:** Invoice totals reduced by ₹3,422.40 in aggregate (138 × ₹24.80). The original received/allocated amounts remain recorded, so the difference is excess received, not a refund or deleted receipt.
- **Post-change verification:** 138 scoped records corrected; zero matching ₹124.80 invoices remain in the audited scope. The broader package/date query also includes pre-existing ₹100 invoices; those were not changed by this correction.
- **Execution:** Read-only audit followed by one database transaction containing the two targeted updates and a verification query.
- **PR / merge:** Documentation update pending in branch `docs/december-billing-data-correction`; PR not yet opened.
- **Deployment:** Not applicable to this data-only correction; no application code changed.
- **Known limitation:** This correction only targeted the exact ₹124.80 invoice pattern in the specified table/package and duration scope. It did not search for other incorrect amounts or other packages.


## 2026-12-29 — Correct production receipts and allocations to actual ₹100 collected

- **Request / objective:** The user confirmed that customers in the affected WIRAKA FRAME-P2 sessions actually paid ₹100, and explicitly authorized correcting the receipt and allocation records to ₹100 as well.
- **Starting point:** Git branch `production`; documentation branch `docs/receipt-allocation-correction-2026-12-29`. Production database: Neon project `shy-wind-78455295`, branch `br-rough-feather-birhsqpm`, database `neondb`.
- **Decision / business rule:** Keep invoice, receipt, and allocation consistent with the actual ₹100 collected for eligible sessions of 30 minutes or less. Do not invent a receipt for a payment without an existing receipt/allocation. Shared receipts must not be changed unless the receipt has exactly one allocation.
- **Implementation / data changes:** In one SQL transaction, updated 137 eligible `payment_receipts.amount` rows and their 137 matching `payment_allocations.amount` rows from ₹124.80 to ₹100.00. Eligibility required WIRAKA M1, WIRAKA FRAME-P2, ₹4.16/minute, actual duration <=30 minutes, invoice fields already corrected to ₹100, and a receipt with exactly one allocation. No payment or session rows were changed in this transaction.
- **Verification:** Transaction returned 137 receipt updates and 137 allocation updates. Post-transaction query found 142 matching receipt/allocation pairs at ₹100 (137 changed in this task; 5 were already ₹100) and zero remaining ₹124.80 receipt/allocation pairs in the scoped invoice set. The 137 changed receipts reduce recorded received totals by ₹3,397.60 in aggregate (137 × ₹24.80), matching the user's confirmation that actual collection was ₹100. No refund was created; no receipt was deleted; no allocation was removed; no shared receipt was changed.
- **Reconciliation note:** The prior invoice-correction log records 138 corrected invoices. The current strict receipt/allocation audit identified 137 eligible ₹124.80 pairs for correction, plus 5 pairs already at ₹100. The one-record difference from the earlier 138-invoice count is documented as an audit discrepancy; no missing receipt or allocation was fabricated, and no other record was changed to force the counts to match.
- **PR / merge:** Documentation-only PR pending; target branch `production`.
- **Deployment:** Not applicable. This was a direct production data correction; no application code changed and no Vercel deployment is required.
- **Known limitations / follow-up:** The one-record invoice-versus-receipt audit discrepancy remains to be reconciled against the original transaction-level audit. No remaining ₹124.80 receipt/allocation pair was found in the stated scope.
