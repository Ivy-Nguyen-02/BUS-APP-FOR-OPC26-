CREATE TABLE "assistance_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"stop_id" text NOT NULL,
	"route_number" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"acknowledged_by" integer,
	"acknowledged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cameras" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"vehicle_id" text,
	"stop_id" text,
	"key_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	CONSTRAINT "cameras_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "driver_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"ticket" text NOT NULL,
	"kind" text NOT NULL,
	"driver_id" integer NOT NULL,
	"vehicle_id" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_reports_ticket_unique" UNIQUE("ticket")
);
--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"vehicle_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drivers_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "route_stops" (
	"route_number" text NOT NULL,
	"stop_id" text NOT NULL,
	"sequence" integer NOT NULL,
	CONSTRAINT "route_stops_route_number_stop_id_pk" PRIMARY KEY("route_number","stop_id")
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"number" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"operator" text NOT NULL,
	"first_departure" text NOT NULL,
	"last_departure" text NOT NULL,
	"headway_min_minutes" integer NOT NULL,
	"headway_max_minutes" integer NOT NULL,
	"fare_vnd" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stops" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"street" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telemetry" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"camera_id" text NOT NULL,
	"vehicle_id" text,
	"stop_id" text,
	"passenger_count" integer NOT NULL,
	"level" text NOT NULL,
	"raw_status" text,
	"camera_blocked" boolean DEFAULT false NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"plate" text NOT NULL,
	"route_number" text NOT NULL,
	"seats" integer NOT NULL,
	"standing" integer NOT NULL,
	CONSTRAINT "vehicles_plate_unique" UNIQUE("plate")
);
--> statement-breakpoint
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_route_number_routes_number_fk" FOREIGN KEY ("route_number") REFERENCES "public"."routes"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_acknowledged_by_drivers_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cameras" ADD CONSTRAINT "cameras_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cameras" ADD CONSTRAINT "cameras_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_reports" ADD CONSTRAINT "driver_reports_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_reports" ADD CONSTRAINT "driver_reports_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_route_number_routes_number_fk" FOREIGN KEY ("route_number") REFERENCES "public"."routes"("number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry" ADD CONSTRAINT "telemetry_camera_id_cameras_id_fk" FOREIGN KEY ("camera_id") REFERENCES "public"."cameras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry" ADD CONSTRAINT "telemetry_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry" ADD CONSTRAINT "telemetry_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_route_number_routes_number_fk" FOREIGN KEY ("route_number") REFERENCES "public"."routes"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistance_route_idx" ON "assistance_requests" USING btree ("route_number","status","created_at");--> statement-breakpoint
CREATE INDEX "driver_reports_created_idx" ON "driver_reports" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "telemetry_vehicle_idx" ON "telemetry" USING btree ("vehicle_id","recorded_at");--> statement-breakpoint
CREATE INDEX "telemetry_stop_idx" ON "telemetry" USING btree ("stop_id","recorded_at");