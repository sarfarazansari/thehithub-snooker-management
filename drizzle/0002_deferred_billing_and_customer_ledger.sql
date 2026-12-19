ALTER TABLE "table_sessions"
  ADD COLUMN IF NOT EXISTS "customer_id" integer,
  ADD COLUMN IF NOT EXISTS "payer_name" varchar(100),
  ADD COLUMN IF NOT EXISTS "payer_phone" varchar(20);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "customer_id" integer;
--> statement-breakpoint
ALTER TABLE "fnb_orders" ADD COLUMN IF NOT EXISTS "session_id" integer;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customers" (
  "id" serial PRIMARY KEY,
  "name" varchar(120) NOT NULL,
  "phone" varchar(20),
  "notes" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_receipts" (
  "id" serial PRIMARY KEY,
  "receipt_number" varchar(50) NOT NULL,
  "customer_id" integer,
  "amount" numeric(10,2) NOT NULL,
  "method" varchar(40) NOT NULL,
  "reference" varchar(120),
  "notes" text,
  "received_at" timestamp NOT NULL DEFAULT now(),
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "payment_receipts_receipt_number_unique" UNIQUE ("receipt_number")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_allocations" (
  "id" serial PRIMARY KEY,
  "receipt_id" integer NOT NULL,
  "payment_id" integer NOT NULL,
  "amount" numeric(10,2) NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "payment_allocations_receipt_payment_unique" UNIQUE ("receipt_id", "payment_id")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "table_sessions" ADD CONSTRAINT "table_sessions_customer_id_customers_id_fk"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "payments" ADD CONSTRAINT "payments_customer_id_customers_id_fk"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "fnb_orders" ADD CONSTRAINT "fnb_orders_session_id_table_sessions_id_fk"
    FOREIGN KEY ("session_id") REFERENCES "table_sessions"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $deferred$ BEGIN
  ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_customer_id_customers_id_fk"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $deferred$;
--> statement-breakpoint
DO $deferred$ BEGIN
  ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_receipt_id_payment_receipts_id_fk"
    FOREIGN KEY ("receipt_id") REFERENCES "payment_receipts"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $deferred$;
--> statement-breakpoint
DO $deferred$ BEGIN
  ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_payments_id_fk"
    FOREIGN KEY ("payment_id") REFERENCES "payments"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $deferred$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "table_sessions_pending_review_idx" ON "table_sessions" ("status", "end_time");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "table_sessions_customer_id_idx" ON "table_sessions" ("customer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_customer_id_idx" ON "payments" ("customer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_allocations_payment_id_idx" ON "payment_allocations" ("payment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fnb_orders_session_id_idx" ON "fnb_orders" ("session_id");
