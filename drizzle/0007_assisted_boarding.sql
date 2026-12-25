ALTER TABLE "boarding_confirmations" ADD COLUMN "assisted" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "boarding_confirmations" ADD COLUMN "departs_at" timestamp with time zone;