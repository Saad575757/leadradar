CREATE SCHEMA "leadradar";
--> statement-breakpoint
CREATE TABLE "leadradar"."error_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"message" text NOT NULL,
	"context" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."job_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"stats" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "leadradar"."leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"url_hash" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"author" text,
	"source_id" integer,
	"source_kind" text NOT NULL,
	"source_name" text NOT NULL,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prefilter_score" integer DEFAULT 0 NOT NULL,
	"matched" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ai_state" text DEFAULT 'pending' NOT NULL,
	"ai_attempts" integer DEFAULT 0 NOT NULL,
	"ai_error" text,
	"next_attempt_at" timestamp with time zone,
	"classified_by" text,
	"is_lead" boolean,
	"service_type" text,
	"budget_hint" text,
	"urgency" text,
	"region" text,
	"score" integer,
	"reason" text,
	"suggested_reply" text,
	"status" text DEFAULT 'new' NOT NULL,
	"notes" text,
	"follow_up_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"telegram_message_id" integer
);
--> statement-breakpoint
CREATE TABLE "leadradar"."llm_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"purpose" text NOT NULL,
	"ok" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."outreach_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"prospect_id" integer NOT NULL,
	"kind" text NOT NULL,
	"variant" text NOT NULL,
	"body" text,
	"due_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."prospects" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"linkedin_url" text,
	"industry" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'csv' NOT NULL,
	"segment_id" integer,
	"stage" text DEFAULT 'not_contacted' NOT NULL,
	"variant" text DEFAULT 'A' NOT NULL,
	"connection_note" text,
	"angle" text,
	"recent_post" text,
	"comment_options" jsonb,
	"queued_on" text,
	"request_sent_at" timestamp with time zone,
	"connected_at" timestamp with time zone,
	"messaged_at" timestamp with time zone,
	"replied_at" timestamp with time zone,
	"meeting_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."segments" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"offer" text DEFAULT '' NOT NULL,
	"angle" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leadradar"."sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"last_error" text,
	"items_total" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leadradar"."outreach_tasks" ADD CONSTRAINT "outreach_tasks_prospect_id_prospects_id_fk" FOREIGN KEY ("prospect_id") REFERENCES "leadradar"."prospects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "error_logs_created_idx" ON "leadradar"."error_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "job_runs_started_idx" ON "leadradar"."job_runs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_url_hash_uq" ON "leadradar"."leads" USING btree ("url_hash");--> statement-breakpoint
CREATE INDEX "leads_ai_state_idx" ON "leadradar"."leads" USING btree ("ai_state");--> statement-breakpoint
CREATE INDEX "leads_score_idx" ON "leadradar"."leads" USING btree ("score");--> statement-breakpoint
CREATE INDEX "leads_created_idx" ON "leadradar"."leads" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_at_idx" ON "leadradar"."llm_calls" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_prospect_kind_uq" ON "leadradar"."outreach_tasks" USING btree ("prospect_id","kind");--> statement-breakpoint
CREATE INDEX "tasks_due_idx" ON "leadradar"."outreach_tasks" USING btree ("status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "prospects_linkedin_uq" ON "leadradar"."prospects" USING btree ("linkedin_url");--> statement-breakpoint
CREATE INDEX "prospects_stage_idx" ON "leadradar"."prospects" USING btree ("stage");--> statement-breakpoint
CREATE UNIQUE INDEX "segments_key_uq" ON "leadradar"."segments" USING btree ("key");