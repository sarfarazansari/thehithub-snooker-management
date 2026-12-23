ALTER TABLE "pricing_packages"
  ADD COLUMN IF NOT EXISTS "minimum_billable_minutes" integer;
--> statement-breakpoint
ALTER TABLE "payments"
  ADD COLUMN IF NOT EXISTS "calculated_amount" numeric(10,2),
  ADD COLUMN IF NOT EXISTS "round_off_amount" numeric(10,2) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS "manual_override_amount" numeric(10,2),
  ADD COLUMN IF NOT EXISTS "adjustment_reason" text;
--> statement-breakpoint
ALTER TABLE "pricing_packages"
  ADD CONSTRAINT "pricing_packages_minimum_billable_minutes_nonnegative"
  CHECK ("minimum_billable_minutes" IS NULL OR "minimum_billable_minutes" >= 0);
