# Billing Rules — Snooker Sessions

**Status:** Confirmed business rule  
**Last reviewed:** 2026-12-29  
**Scope:** Session billing for configured per-minute packages, including WIRAKA FRAME-P2.

## WIRAKA FRAME-P2

- Configured rate: **₹4.16 per minute**.
- Minimum billable duration: **30 minutes**.
- Fixed minimum charge: **₹100** for any session with an elapsed duration of **30 minutes or less**.
- For elapsed duration **greater than 30 minutes**, charge actual elapsed minutes multiplied by ₹4.16/minute.
- Do not calculate the first 30 minutes as 30 × ₹4.16. The fixed ₹100 minimum charge is intentional.

### Examples

| Actual elapsed time | Calculation | Table charge |
|---:|---|---:|
| 20 min | Fixed minimum | ₹100.00 |
| 30 min | Fixed minimum | ₹100.00 |
| 31 min | 31 × ₹4.16 | ₹128.96 |
| 35 min | 35 × ₹4.16 | ₹145.60 |
| 75 min | 75 × ₹4.16 | ₹312.00 |

## Adjustments and payment integrity

- Discounts, round-offs, and manual payable overrides are separate from the base table-charge calculation.
- A manual final payable override represents the final amount payable; it is not another discount to subtract afterwards.
- Existing receipts and payment allocations must remain unchanged when editing invoice/session details.
- Excess received money remains recorded; outstanding due must not become negative. Do not create refunds automatically.
- Never modify historical financial records unless the user explicitly authorizes the exact correction.

## Change-control requirements

Before changing billing code:
1. Read this document and inspect the current implementation and tests.
2. Confirm whether the requested change is a business-rule change or a bug fix. Do not infer a new rule from a calculation preference.
3. Update implementation, tests, and this document together when the approved rule changes.
4. Add boundary tests at 30 and 31 minutes, plus representative shorter/longer durations.
5. Record the affected files, test results, PR, merge SHA, and deployment verification in the work log.

## Incident record: incorrect minimum-charge change

- PR #28 removed the intentional ₹100 fixed minimum and changed a 30-minute minimum calculation to ₹124.80 (30 × ₹4.16).
- This contradicted the established business rule.
- PR #29 reverted that change and restored the original implementation and tests.
- Revert merge commit: `957280df1a65ac3cac443d2be6d7424a11065eac`.
- No historical transaction, receipt, or allocation data was changed as part of the revert.
- Any historical audit previously performed using ₹124.80 as the minimum is invalid and must be recalculated using the rule above before reporting mismatches.
