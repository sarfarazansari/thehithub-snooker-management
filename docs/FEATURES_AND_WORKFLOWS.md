# Chalkboard.id — Feature & Codebase Guide

Repository: sarfarazansari/thehithub-snooker-management  
Branch reviewed: chore/english-india-defaults  
Baseline commit: 3af6e79e1bec19ae52d7547ed63e311edba4c705

This guide documents the behavior found in the code at the reviewed commit. It explains the main features, their data flow, business rules, API surface, and known gaps. It is based on source inspection; it is not a claim that every workflow has been manually acceptance-tested.

## 1. Product overview

Chalkboard.id is a club-management web application built with Next.js App Router, React, TypeScript, PostgreSQL and Drizzle ORM. The core operational workflow is:

1. Configure physical tables and reusable pricing packages.
2. Start a customer session on a table.
3. Record food-and-beverage (F&B) orders as table orders, counter sales or waiting-customer drafts.
4. End the table session and calculate a bill preview.
5. Create a consolidated payment record for table charges and F&B charges.
6. Mark payment success, failure or cancellation.
7. Review operational, revenue, customer, stock and utilization analytics.

The repository also contains a large generic dashboard/template library (widgets, charts, ecommerce, blog, chat, etc.). Those generic template components are not equivalent to complete club-management features. The actual operational screens are Dashboard, Tables, POS, F&B, Stock, Pricing Packages, Transactions, Users/Staff, Admin and Analytics.

## 2. Technology and architecture

### Frontend
- Next.js 15 App Router and React 19.
- TypeScript.
- Tailwind CSS, Flowbite React, Radix UI and Shadcn-style components.
- next-intl for locale-aware routes and translation dictionaries.
- React pages commonly keep state locally and call the API with fetch.
- Recharts/ApexCharts and reusable chart/table components support reports.

### Backend
- Next.js Route Handlers live under src/app/api.
- Drizzle ORM is the database access layer.
- NextAuth credentials authentication uses bcrypt password comparison and JWT-backed sessions.
- Most business API handlers call auth() and return HTTP 401 if no session exists.

### Database providers
The database factory supports:
- Standard PostgreSQL through postgres-js + Drizzle.
- Neon serverless PostgreSQL.
- PGlite embedded database for desktop mode.

Deployment configuration selects the provider/runtime. The current local Docker setup uses PostgreSQL; PGlite/desktop is a separate supported deployment path.

Important files:
- src/lib/deployment-config.ts — deployment mode/provider selection.
- src/lib/db.ts — creates the Drizzle connection and exports db.
- src/schema/*.ts — database models.
- drizzle/ — generated migration history.
- src/lib/seed.ts — demo/sample data.

### Request flow

Browser page → fetch('/api/...') → Next.js Route Handler → auth() session check → Drizzle query/mutation → PostgreSQL → JSON response → React state refresh.

The API is part of the Next.js application, not a separate backend service.

## 3. Screens and routes

| Screen | Route | Purpose |
|---|---|---|
| Dashboard | /[locale]/dashboard | Table board, active sessions and daily totals |
| Tables | /[locale]/tables | Table CRUD, session start/end, live billing and table orders |
| POS | /[locale]/pos | Counter/table orders, waiting drafts, checkout and assignment |
| F&B | /[locale]/fnb | Categories, menu items, order list and draft assignment |
| Stock | /[locale]/stock | F&B stock levels, low-stock alerts and consumption analytics |
| Pricing Packages | /[locale]/pricing-packages | Hourly/per-minute packages and defaults |
| Transactions | /[locale]/transactions | Payment history, status processing, detail and receipts |
| Users | /[locale]/users | Staff roster management, not login-account management |
| Admin | /[locale]/admin | Tax, store metadata, default staff and billing preferences |
| Analytics | /[locale]/analytics | Revenue, peak hours, utilization, F&B, customers and operations |

The route group named (DashboardLayout) provides the shared sidebar/header/customizer shell.

## 4. Feature-by-feature behavior

### 4.1 Dashboard

Shows total active tables, occupied and available counts, today's revenue, table cards, customer/session information and elapsed time. It links quickly to POS and table management.

How it loads:
- GET /api/tables returns active tables.
- For occupied tables, GET /api/tables/:id/current-session returns the active session and pricing package.
- GET /api/analytics/daily-stats loads daily summary values.
- Browser clock updates every second; table/stat data refreshes about every 30 seconds.

**Known issue:** the dashboard's start-session form state does not visibly include pricingPackageId, but POST /api/tables/:id/start-session requires it. Starting a session from this dashboard shortcut may fail. The dedicated Tables screen has pricing-package selection.

### 4.2 Table management and sessions

**Table record**
The tables table stores name, status, hourly/per-minute legacy rates, optional pricing-package reference, active flag and timestamps. Status values in code include available, occupied, maintenance and reserved.

**Session record**
The table_sessions table stores:
- Table ID, customer name and phone.
- Start/end timestamps.
- Planned, actual and original duration in minutes.
- Billing duration type.
- Pricing package used at session start.
- Total cost and active/completed/cancelled status.
- Optional payment and staff references, customer rating and F&B order count.

**Start session**
1. Operator chooses a table, customer, open/planned mode and pricing package.
2. UI calls POST /api/tables/:id/start-session.
3. API requires customer name and pricingPackageId; planned mode also requires plannedDuration.
4. API verifies the package exists and the table is active and available.
5. Session billing type is derived from package category (hourly or per_minute).
6. Session is inserted and table status becomes occupied.

Open mode stores planned duration as zero. Planned mode stores the requested minutes. The selected package ID is saved on the session so later billing can use the same rate context.

**Current session**
GET /api/tables/:id/current-session returns the active session and pricing package. The browser calculates elapsed time for display.

**End session and bill preview**
1. UI calls POST /api/tables/:id/end-session.
2. API finds the active session and calculates elapsed time.
3. It loads the saved pricing package; legacy table rates are fallback behavior.
4. Hourly billing rounds up to the next full hour.
5. Per-minute billing rounds up only when remaining seconds are greater than 30.
6. Pending F&B orders for the table are loaded with line items.
7. Tax settings are loaded; table and F&B tax are calculated separately using the applyToTables/applyToFnb switches.
8. Session is marked completed, total cost is saved and table becomes available.
9. API returns a bill preview. Payment creation is deliberately deferred until checkout confirmation.

**Session adjustments**
- PUT /api/table-sessions/:id/update-duration updates duration/billing information and recalculates the bill. If a payment is already linked, payment totals are also updated.
- PUT /api/table-sessions/:id/move-table moves an active session to an available table, changes both table statuses and moves pending F&B orders.
- POST /api/table-sessions/:id/recalculate-billing recalculates using the saved package/rates, pending F&B orders and tax settings.

**Reliability concern:** move-table and end-session perform multiple database writes without an explicit transaction. A failure midway can leave session/table/order state inconsistent. Simultaneous operators can also race to start the same table because no locking/atomic status transition is apparent in the handler.

### 4.3 Pricing packages

Pricing packages are reusable rate definitions independent of physical tables.

Fields:
- Name and description.
- Category: hourly or per_minute.
- Hourly rate or per-minute rate.
- Default flag, active flag and sort order.

API/UI flow:
- GET /api/pricing-packages lists packages.
- POST /api/pricing-packages creates one; Zod validates fields.
- PUT /api/pricing-packages/:id updates one.
- DELETE /api/pricing-packages/:id deletes one.
- Making a package default unsets other defaults in the same category.
- A package referenced by a table cannot be deleted.

The table and session records store package IDs. The session stores the package selected at start, which is important for preserving the rate context.

**Caution:** default uniqueness is maintained in application code, not a database unique constraint. The API does not visibly prevent deactivating a package already attached to a table/session. Confirm inactive-package behavior before relying on it.

### 4.4 POS

POS loads categories, active menu items, tables, staff, draft orders, pending transactions and tax settings. The cart is held in browser state until submission.

Four order contexts exist:

**Standalone / counter sale**
- No table session is required.
- Creates an F&B order.
- API automatically creates a pending payment record and links the order.
- Payment method defaults to cash, but payment status remains pending until processed.

**Waiting customer / draft**
- Creates an order with status draft.
- Not immediately linked to a table.
- Draft creation does not reduce stock.
- Later it can be assigned to an active table session or pending transaction.

**Table session**
- Requires a table ID.
- Creates an order with status pending.
- Included in the table checkout bill when the session ends.
- Stock is reduced when the order is created.

**Existing pending transaction**
- A draft can be assigned to a pending payment.
- The order becomes billed, gets the payment reference and increases the payment's F&B and total amounts.

**Order creation**
POST /api/fnb/orders requires customer name, subtotal, total, at least one item and staff ID. It writes an order header and line-item rows. For non-draft orders, it reduces stock immediately. It also writes an order_analytics row with order date, weekday, hour, value and item count.

**Draft assignment**
- To table: PUT /api/fnb/orders/:id/assign. Requires a draft, table ID, staff ID and an active session on that table. Stock is reduced at assignment; order status becomes pending.
- To transaction: PUT /api/fnb/orders/:id/assign-transaction. Requires a draft and pending payment. Stock is reduced; order becomes billed; payment F&B and total amounts increase.

**Order/payment status flow**
Draft → assigned to table → pending → billed at checkout → paid after payment success.

Standalone order → linked to pending payment as billed → paid after payment success.

Payment failed/cancelled → linked F&B orders return to billed.

There is no inspected general-purpose PUT /api/fnb/orders/:id route for arbitrary order editing or status transitions. Lifecycle is handled through specific creation, assignment and payment endpoints.

### 4.5 F&B menu management

Categories support create/list/update/delete. Items support create/list/update/delete with name, description, category, selling price, optional cost, stock quantity, minimum stock, unit and active flag.

The item cost field can support basic margin reporting, but this is not a complete purchasing/inventory ledger. No supplier, purchase order, goods-received, stock-adjustment history or stock-transfer workflow was found. Current stock is stored directly on each item and sales reduce it.

### 4.6 Stock and inventory reporting

Stock screen calls GET /api/analytics/stock?days=N. It returns current active-item quantities, categories/units, stock status, estimated stock value, sales-derived stock movement, reorder alerts, suggested reorder quantity and category/overall summaries.

Thresholds in the current query:
- out_of_stock: quantity equals zero.
- low_stock: quantity is less than or equal to minimum stock.
- medium_stock: above minimum and no more than twice minimum.
- high_stock: above twice minimum.

Suggested reorder quantity is three times minimum stock minus current stock for items at/below minimum.

Limitations:
- daysUntilReorder is not a time estimate; it returns the stock buffer above minimum.
- Average daily consumption is total sold divided by requested days, not a forecast based on actual selling days.
- Stock deduction is clamped at zero, so overselling is hidden rather than rejected.
- No purchase/restock workflow was found.

### 4.7 Transactions and payments

The payments table is the consolidated transaction record. It stores table amount, F&B amount, discount, tax, total, payment method(s) as JSON text, staff reference, status and legacy Midtrans compatibility fields.

**Create**
POST /api/payments creates a pending payment. It supports the newer consolidated amount format and older compatibility fields. It can link a session and/or order. If tableId is supplied, pending F&B orders on that table are linked and changed to billed.

**List/detail**
- GET /api/payments lists all payments or filters by status, session ID or order ID.
- GET /api/payments/:id returns payment details plus linked sessions, orders and line items.

**Process**
PUT /api/payments/:id accepts pending, success, failed or cancelled.
- success changes linked F&B orders to paid.
- failed/cancelled changes linked F&B orders back to billed.

Transactions screen provides list, detail, processing and receipt printing. Current UI offers Indonesian or English receipt output.

**Payment integration status**
GET /api/payments/:id/qr constructs a Midtrans-shaped URL/string and returns demo data. Its source comment explicitly says a real Midtrans integration would be needed. This endpoint is not proof of a live gateway integration. No verified Indian UPI/UPI QR/provider integration was found in the inspected code.

### 4.8 Staff roster versus login users

Two separate entities exist:
- staff: club employees used for order/session attribution and staff-performance analytics.
- users: application accounts used to sign in.

The Users screen manages the staff roster through /api/staff. It does not manage login credentials or application roles.

Staff API supports list, create, update and soft-deactivate. Staff rows contain name, role and active flag. Orders/sessions store staff IDs for attribution.

Login users have email, password hash, role and active flag. Registration assigns the first created account admin and later accounts staff.

### 4.9 Authentication and authorization

NextAuth credentials authentication:
- Email/password login.
- bcrypt password comparison.
- JWT session strategy.
- Role copied into JWT and exposed on the session.

Most operational handlers call auth() and reject unauthenticated requests with 401. Middleware treats API routes as self-authenticated and lets route handlers perform their own checks.

**Authorization gap:** roles (admin, manager, staff) are stored and CASL dependencies are installed, but inspected business handlers generally check only for a session. They do not consistently enforce role-specific permissions. A signed-in staff account may be able to call endpoints the UI presents as administrative. Do not treat the role field as a complete security boundary.

**Registration gap:** POST /api/auth/register has no existing-session check in the inspected handler. It allows public account creation; first user becomes admin and later users become staff. This must be reviewed before public deployment.

Other security work:
- Enforce permissions server-side on every privileged endpoint.
- Decide whether registration should be disabled after initial setup.
- Review default environment credentials and desktop fallback secrets.
- Add rate limiting and stronger password policy.
- Validate IDs and ownership of referenced records.

### 4.10 Admin settings and tax

Admin screen exposes store/business metadata, default staff, tax configuration, billing preference and system information.

Generic settings are stored in system_settings as unique key/value rows.

Tax settings are JSON under key tax_settings:
- enabled
- percentage
- name
- applyToTables
- applyToFnb

Tax helper returns zero when disabled or when the relevant apply switch is off. Otherwise it calculates amount × percentage / 100.

Default fallback currently has tax disabled, percentage 11, name PPN, table tax off and F&B tax on. PPN is Indonesian terminology; this is a legacy default, not an India-ready GST configuration.

Billing preference billing_rate_type can be hourly or per_minute. The helper defaults to hourly if no setting exists. Actual session billing is also driven by the pricing package selected at session start.

### 4.11 Analytics and reports

Analytics screen loads seven endpoints:
- /api/analytics/daily-stats
- /api/analytics/peak-hours
- /api/analytics/table-utilization
- /api/analytics/revenue
- /api/analytics/fnb
- /api/analytics/customers
- /api/analytics/operations

**Daily stats:** table counts, session counts, completed/active sessions, average duration, session revenue, F&B order count/revenue and daily breakdown.

**Revenue:** daily/weekly/monthly trend, table breakdown, payment-method breakdown, top-selling F&B items and hourly revenue distribution.

**Peak hours:** sessions/revenue by hour, F&B orders/revenue by hour, day-of-week distribution and peak session/revenue hour.

**Table utilization:** session count, revenue, hours and utilization rate per active table, overall totals and hourly pattern.

**F&B analytics:** top-selling items, category performance, average order value and draft/conversion metrics.

**Customer analytics:** groups sessions and F&B orders by phone, calculates customer count, returning-customer count, spend per customer, visit-frequency buckets and satisfaction estimate.

**Operations:** staff-attributed sessions/orders/revenue, table occupancy/utilization, average session duration and peak hours.

**Mock/fallback data warning:** Operations inserts sample staff performance when no real metrics exist, returns a fixed inventory-alert count and fallback peak-hour values. F&B analytics returns a fixed average wait time. Customer analytics uses a default satisfaction value when no ratings exist. These values are not measured business facts.

**Potential revenue double-counting:** ending a session stores tableCost + F&B total + tax in table_sessions.totalCost. Daily stats and revenue analytics aggregate that session total as table/session revenue and also separately aggregate F&B orders. This can count F&B revenue twice in combined revenue. Reports should be corrected to use separate components or payment records before being trusted for accounting.

## 5. Database model and relationships

| Table | Responsibility | Main relationships |
|---|---|---|
| tables | Physical playing tables and status | Optional pricing package |
| table_sessions | Customer's timed table visit | Table, pricing package, optional payment/staff IDs |
| pricing_packages | Hourly/per-minute rate definitions | Referenced by tables and sessions |
| fnb_categories | Menu categories | Parent of F&B items |
| fnb_items | Menu products and current stock | Category |
| fnb_orders | Order header and lifecycle status | Optional table, payment and staff |
| fnb_order_items | Order line items | Order and menu item |
| order_analytics | Order-time aggregates | Order |
| payments | Consolidated transaction | Reverse-linked from sessions/orders |
| staff | Employee roster | Referenced by orders/sessions/payments |
| system_settings | Configurable key/value settings | No business foreign keys |
| users | Application login accounts | NextAuth account/session tables |

Some references (for example paymentId on sessions/orders and staffId on sessions/payments) are integer fields without declared Drizzle foreign keys, as schema comments note. Referential integrity is therefore not fully enforced by the database.

## 6. API route reference

Unless noted, the inspected business handlers require a logged-in NextAuth session.

| Method | Endpoint | Purpose |
|---|---|---|
| GET, POST | /api/tables | List active tables / create table |
| GET, PUT, DELETE | /api/tables/:id | Read, update or deactivate table |
| GET | /api/tables/:id/current-session | Active session and package |
| POST | /api/tables/:id/start-session | Start session and occupy table |
| POST | /api/tables/:id/end-session | End session and return bill preview |
| GET | /api/tables/:id/orders | Pending orders for table |
| PUT | /api/table-sessions/:id/move-table | Move active session |
| PUT | /api/table-sessions/:id/update-duration | Update duration/billing |
| POST | /api/table-sessions/:id/recalculate-billing | Recalculate bill |
| GET, POST | /api/pricing-packages | List/create pricing packages |
| GET, PUT, DELETE | /api/pricing-packages/:id | Read/update/delete package |
| GET, POST | /api/fnb/categories | List/create categories |
| PUT, DELETE | /api/fnb/categories/:id | Update/delete category |
| GET, POST | /api/fnb/items | List/create menu items |
| PUT, DELETE | /api/fnb/items/:id | Update/delete menu item |
| GET, POST | /api/fnb/orders | List/create orders |
| GET | /api/fnb/orders/drafts | Search/list draft orders |
| GET | /api/fnb/orders/pending-transactions | Pending transactions for assignment |
| PUT | /api/fnb/orders/:id/assign | Assign draft to active table |
| PUT | /api/fnb/orders/:id/assign-transaction | Assign draft to pending transaction |
| GET, POST | /api/payments | List/create payment |
| GET, PUT | /api/payments/:id | Read payment / update payment status |
| GET | /api/payments/:id/qr | Demo Midtrans-style QR payload |
| GET, POST, PUT, DELETE | /api/staff | Manage staff roster |
| GET, POST | /api/admin/settings | Read/save generic settings |
| GET, POST | /api/admin/billing-settings | Read/save billing preference |
| GET, PUT | /api/settings/tax | Read/save tax configuration |
| GET | /api/settings/tax/client | Client tax-settings read |
| GET | /api/analytics/daily-stats | Daily summary |
| GET | /api/analytics/revenue | Revenue trends and breakdown |
| GET | /api/analytics/peak-hours | Peak-hour analysis |
| GET | /api/analytics/table-utilization | Table usage analysis |
| GET | /api/analytics/fnb | F&B performance |
| GET | /api/analytics/customers | Customer metrics |
| GET | /api/analytics/operations | Staff and operations metrics |
| GET | /api/analytics/stock | Stock levels and movement |
| POST | /api/auth/register | Create login account; currently public |
| NextAuth handler | /api/auth/[...nextauth] | Sign-in/session endpoints |
| GET | /api/health | Health check |
| POST | /api/seed and /api/seed/test-transactions | Seed/demo data; review before production |

## 7. Localization, currency and India readiness

The current THE HIT HUB branch is configured for one application language and Indian currency:
- Supported locale: `en` only.
- Default UI language: English.
- Locale formatting: `en-IN`.
- Currency code: `INR`; display symbol: ₹.
- Receipt date/time formatting uses Indian locale; updated receipt output uses `Asia/Kolkata`.
- The Indonesian translation dictionary and visible language selector have been removed. next-intl remains as the internal message lookup mechanism for the single English dictionary; this does not expose language switching to users.

New payment creation paths, the payment schema default, test transaction seed path and initial schema migration use INR. Core operational screens and the billing modal format values in INR.

Tax fallback is disabled and uses a neutral GST label with a 0% placeholder. No GST rate is assumed or automatically enabled. Confirm the business's applicable GST treatment before enabling tax.

**Existing-data warning:** changing defaults and display formatting does not convert existing database values. Existing payment records may still say IDR; previously entered prices may reflect Indonesian demo values; and saved tax settings may still contain PPN/11%. Review and correct these records/settings before live use. Do not assume an INR label converts an IDR amount.

## 8. Known gaps and risks

1. **Role-based access is incomplete.** Roles are stored, but API handlers mostly check only for a session.
2. **Public registration is enabled.** The register route has no authentication check. First-user-admin logic is not a safe long-term public onboarding process.
3. **Existing financial data needs review.** The new code defaults to INR, but old payment rows and saved prices are not automatically converted.
4. **Payment QR is not a live gateway integration.** It is mock Midtrans-shaped data; no verified Indian UPI integration was found.
5. **Revenue analytics can double count F&B.** Session total cost includes F&B, while analytics separately sums F&B orders.
6. **Some analytics use mock values.** Sample staff, fixed inventory alerts and average wait time must not be treated as KPIs.
7. **Inventory is basic.** No purchase/restock ledger; stock deduction can clamp to zero instead of rejecting insufficient stock.
8. **Multi-step writes are not transactional.** Session end/move, stock deductions and payment linking can partially complete.
9. **Dashboard start-session payload appears incomplete.** API requires pricingPackageId; dashboard form state does not visibly supply it.
10. **Saved tax settings may be legacy values.** The new fallback is disabled GST, but an existing stored PPN configuration is not overwritten automatically.
11. **Staff and login users are separate.** Managing a roster member does not create/disable that person's login.
12. **Data-integrity gaps exist.** Some integer references have no database foreign keys; package defaults lack a unique DB constraint.
13. **F&B hard deletes exist.** Historical order lines reference menu items; deletion may fail due to FK restrictions or undermine historical display. Deactivation/archive is safer.
14. **Legacy Midtrans fields remain.** New payment logic and legacy gateway fields coexist; define authoritative fields before adding a provider.
15. **Locale routing is inconsistent.** Some components use plain paths such as /auth/signin; verify middleware, NextAuth and locale-aware navigation together.

## 9. Tests and verification

The repository includes Jest configuration and tests for some API routes, including:
- src/app/api/analytics/revenue/route.test.ts
- src/app/api/fnb/orders/route.test.ts
- src/app/api/payments/route.test.ts
- src/app/api/tables/route.test.ts
- src/app/api/tables/[id]/start-session/route.test.ts

Useful package scripts:
- bun run dev — development server.
- bun run build — production build.
- bun run test — Jest tests.
- bun run test:coverage — coverage run.
- bun run db:generate — generate Drizzle migration.
- bun run db:push — push schema to database.
- bun run db:migrate — apply migrations.
- bun run db:seed — seed sample data.

The lint script currently prints that linting is skipped. lint:check runs ESLint but ends with || true, so it does not reliably fail on lint errors. A green lint command is not proof of clean lint.

Suggested acceptance test: login; create table; configure/select package; start open and planned sessions; add table F&B; move table; end session; verify hourly/per-minute calculations; test tax on/off; create counter sale; create/assign draft to table and transaction; mark payment success/failure/cancelled; verify stock deductions; print receipt; reconcile analytics totals against successful payments.

## 10. Suggested implementation order for THE HIT HUB

This is a recommended sequence based on dependencies and risk; these changes have not yet been implemented.

### Phase 1 — Correct defaults and club identity
- English default locale and consistent locale-aware routing.
- INR currency and en-IN formatting from one shared helper.
- Remove Indonesian/IDR defaults from new payment records and demo configuration.
- Club name, address, receipt header and default staff settings.
- Configurable GST setup; confirm tax treatment/rate before enabling it.

### Phase 2 — Protect operational data
- Enforce roles server-side.
- Lock down registration and seed endpoints.
- Validate request payloads and referenced IDs.
- Add transactions/atomic updates around session start/end/move, stock deduction and payment assignment.
- Prevent duplicate active sessions and insufficient-stock sales.

### Phase 3 — Make financial reports trustworthy
- Separate table revenue, F&B revenue, tax, discount and collected amount consistently.
- Fix revenue double counting.
- Remove mock analytics values or label them as demo/unavailable.
- Reconcile analytics totals against successful payment records.

### Phase 4 — Club-specific workflows
Decide whether snooker operations need table reservations/bookings, hourly blocks, open walk-in sessions, membership/customer history, discounts, tournament records or cue/consumable inventory. Add a real Indian payment integration only if required; otherwise record cash/UPI/card as manually confirmed tender types. Add purchasing/restock history if stock management must go beyond simple item quantities.

## 11. Key source files

| Area | Files |
|---|---|
| Locale | src/middleware.ts, src/utils/i18n.ts, src/navigation.ts, messages/*.json |
| Authentication | src/lib/auth.ts, src/schema/auth.ts, src/app/api/auth/register/route.ts |
| Database | src/lib/db.ts, src/lib/deployment-config.ts, src/schema/index.ts |
| Tables/sessions | src/schema/tables.ts, src/app/api/tables/**, src/app/api/table-sessions/** |
| Pricing | src/schema/pricing-packages.ts, src/app/api/pricing-packages/** |
| F&B/staff | src/schema/fnb.ts, src/app/api/fnb/**, src/app/api/staff/route.ts |
| Payments | src/schema/payments.ts, src/app/api/payments/** |
| Tax/settings | src/schema/settings.ts, src/lib/tax.ts, src/lib/tax-server.ts, src/app/api/settings/**, src/app/api/admin/** |
| Analytics | src/app/api/analytics/**, src/lib/analytics-types.ts, src/lib/stock-analytics-type.ts |
| Main UI | src/app/[locale]/(DashboardLayout)/**/page.tsx |
| Tests | src/app/api/**/route.test.ts, TESTING.md |

---

## Bottom line

The repository already has a foundation for table sessions, package-based billing, F&B orders, basic stock quantities, consolidated payment records and analytics. The branch now has English-only UI and INR defaults, but existing data still needs review and some reporting/security behavior is not production-safe. The India/THE HIT HUB adaptation should be a coherent configuration and workflow pass, not merely a translation-file edit.


---

## 12. THE HIT HUB India configuration — implementation update

The branch now targets a single English-language deployment for THE HIT HUB:

- Supported locale: `en` only; the Indonesian dictionary has been removed.
- Locale formatting: `en-IN`.
- Payment currency: `INR`.
- Currency symbol: Indian Rupee (`₹`).
- Default HTML language: English.
- Timezone used in updated receipt/billing displays: `Asia/Kolkata`.
- Language dropdowns have been removed from the application header; legacy switcher components return no UI.
- New payment API records, F&B standalone payments, test transaction records and the payment schema default use INR.
- The initial Drizzle schema migration and snapshot now declare INR as the currency default.
- Updated operational screens and the table billing modal format monetary values using INR.
- Receipt output is English-only.
- Tax fallback is disabled with a neutral GST label and 0% placeholder. This is deliberate: no GST rate is assumed or automatically enabled.

### Important data migration warning

Changing the currency code/default does not convert existing database amounts. Existing payment rows may still contain `IDR`, and existing numeric prices may have been entered using Indonesian sample values. Review existing tables, pricing packages, F&B item prices, payment history and saved tax settings before using the database for live HitHub operations. Do not treat a display-format change as an exchange-rate conversion.

The existing database must also be synchronized with the updated schema/migration before relying on its column default. The API now explicitly creates new payments as INR, but previously persisted records are intentionally not rewritten automatically.

### Remaining work before production

- Replace/demo-seed cleanup: the original seed script still contains Indonesian sample names, menu items and demo prices. Do not run it against a live HitHub database.
- Review existing saved `tax_settings`; a previously persisted PPN configuration is not overwritten automatically. Configure the correct GST treatment only after confirming it.
- Run install/typecheck/build/test against the local checkout after pulling this branch. The GitHub file edits have not been executed against the user's local Docker database in this documentation pass.
- Confirm the actual HitHub table names, hourly/per-minute prices, menu and staff records from the club before production setup.
