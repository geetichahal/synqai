CREATE TABLE "error_report" (
	"id" text PRIMARY KEY NOT NULL,
	"where" text NOT NULL,
	"name" text NOT NULL,
	"message" text NOT NULL,
	"stack" text DEFAULT '' NOT NULL,
	"path" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"release" text DEFAULT '' NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"first_seen" timestamp DEFAULT now() NOT NULL,
	"last_seen" timestamp DEFAULT now() NOT NULL,
	"last_emailed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "error_report_last_seen_idx" ON "error_report" USING btree ("last_seen");