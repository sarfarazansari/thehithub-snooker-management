# Manual Offline Snooker Session Entry

## Purpose

Record snooker sessions from the paper register after the application or network was unavailable. This feature is available from the Tables page and writes into the existing session, invoice, customer and receipt workflow.

## Scope

- Snooker table sessions only.
- F&B orders are not included or attached.
- No new database table or migration is required.
- Existing live start/end session and pending-review workflows are unchanged.

## User workflow

1. Open **Tables** and choose **Add offline session**.
2. Select the table and the pricing package used for that session.
3. Optionally link a registered customer. Leave the customer unselected for a walk-in; enter the player's name either way.
4. Enter the original session start and end date/time from the paper register.
5. Optionally enter the amount received and payment method.
6. Save the entry.

## Data and billing behavior

- The API calculates duration and table charges with the existing `calculateSessionCharge` helper.
- Existing table-tax settings are applied through the shared tax helpers.
- A completed row is inserted into `table_sessions`, linked to its invoice through `payment_id`.
- The table's current status is never changed. Historical entry does not occupy a table.
- An invoice is inserted into `payments` with an `OFFLINE-` transaction number.
- If no money was received, the invoice remains pending and fully outstanding.
- If a partial amount was received, a receipt and allocation are inserted and the invoice is marked partial.
- If the full amount was received, a receipt and allocation are inserted and the invoice is marked successful.
- The receipt's received date is set to the historical session end time because the form records the payment collected for that register entry.
- The entry is included in existing customer session history and invoice/receipt balances when linked to a registered customer.

## Duplicate request protection

The form sends a request key. The API uses it as the unique offline invoice transaction number and returns the already-created invoice/session if the same request is submitted again. This protects retries using the same request key; it is not a business-level duplicate detector for two separately submitted register rows.

## Validation

- Table, active pricing package and player name are required.
- End time must be after start time and cannot be in the future.
- Received amount must be between zero and the calculated bill total.
- Payment method must be cash, UPI, card or bank transfer.
- Existing customer selection is validated before records are inserted.

## Testing checklist

- Add a historical session for a registered customer with no payment; verify pending invoice and full outstanding balance.
- Add a historical walk-in session with a partial payment; verify receipt allocation and remaining due.
- Add a historical session with full payment; verify invoice is successful and customer receipt history is updated.
- Verify the selected table remains in its previous available/occupied/maintenance state.
- Verify no F&B order is created or linked.
- Retry the same API request with the same request key and verify it returns the existing record instead of creating another invoice.
- Verify the existing live session start/end and pending-review finalization flows still work.
