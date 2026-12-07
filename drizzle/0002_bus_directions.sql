-- route_stops is reference data reloaded from data/bus/ on every start; clear it so the new keys apply cleanly.
DELETE FROM "route_stops";--> statement-breakpoint
CREATE TABLE "route_directions" (
	"route_number" text NOT NULL,
	"direction" integer NOT NULL,
	"headsign" text NOT NULL,
	"shape" jsonb,
	CONSTRAINT "route_directions_route_number_direction_pk" PRIMARY KEY("route_number","direction")
);--> statement-breakpoint
ALTER TABLE "route_stops" DROP CONSTRAINT "route_stops_route_number_routes_number_fk";--> statement-breakpoint
ALTER TABLE "route_stops" DROP CONSTRAINT "route_stops_route_number_stop_id_pk";--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "operator" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "first_departure" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "last_departure" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "headway_min_minutes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "headway_max_minutes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ALTER COLUMN "fare_vnd" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "route_stops" ADD COLUMN "direction" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_route_number_direction_sequence_pk" PRIMARY KEY("route_number","direction","sequence");--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "stops" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "stops" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "route_directions" ADD CONSTRAINT "route_directions_route_number_routes_number_fk" FOREIGN KEY ("route_number") REFERENCES "public"."routes"("number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_direction_fk" FOREIGN KEY ("route_number","direction") REFERENCES "public"."route_directions"("route_number","direction") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "route_stops_stop_idx" ON "route_stops" USING btree ("stop_id");
