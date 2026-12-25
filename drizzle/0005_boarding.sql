CREATE TABLE "boarding_confirmations" (
	"stop_id" text NOT NULL,
	"route_number" text NOT NULL,
	"trip_key" text NOT NULL,
	"riders" integer DEFAULT 0 NOT NULL,
	"no_riders" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boarding_confirmations_stop_id_trip_key_pk" PRIMARY KEY("stop_id","trip_key")
);
--> statement-breakpoint
ALTER TABLE "boarding_confirmations" ADD CONSTRAINT "boarding_confirmations_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boarding_confirmations" ADD CONSTRAINT "boarding_confirmations_route_number_routes_number_fk" FOREIGN KEY ("route_number") REFERENCES "public"."routes"("number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boarding_route_idx" ON "boarding_confirmations" USING btree ("route_number","updated_at");